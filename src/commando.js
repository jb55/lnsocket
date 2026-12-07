// Core Lightning Commando over an LNSocket. Port of lnsocket-rs's
// CommandoClient: one background read loop (the "pump") owns the socket and
// demuxes reply chunks by request id, and the client can reconnect and resend
// in-flight calls when the connection breaks.
//
//   const sock = await LNSocket.connectAndInit(key, nodeId, 'ln.example.com:9735')
//   const commando = CommandoClient.spawn(sock, rune)
//   const info = await commando.call('getinfo')
//   const chans = await commando.call('listpeerchannels', {}, { timeout: 5000, retries: 0 })
//
// Config (client-wide defaults, all optional):
//   timeout    ms per call, null for none                     (30000)
//   reconnect  { maxAttempts, baseBackoff, maxBackoff } in ms,
//              or false to never reconnect                    ({ 10, 200, 5000 })
//   retries    how many times a call may be resent after the
//              connection drops; 0 means never                (3)
//
// Per-call opts override timeout and retries, and add rune and filter.
//
// Retries resend the command, so a call that was in flight when the
// connection broke may run twice on the node. Use { retries: 0 } for anything
// that isn't safe to repeat, like `pay`.
//
// Errors are LNSocketErrors: kind Rpc (an RpcError with code) when the node
// answered with an error, Io/TimedOut, Io/BrokenPipe when the call was lost
// with the connection, Json for an unparseable reply.

import { Writer, utf8Decode, utf8Encode } from './bytes.js'
import { LNSocketError, RpcError, brokenPipe, ioError, timedOut } from './errors.js'
import { LN_MAX_MSG_LEN } from './noise.js'
import { Ping, Pong } from './msgs.js'

export const COMMANDO_COMMAND = 0x4c4f
export const COMMANDO_REPLY_CONT = 0x594b
export const COMMANDO_REPLY_TERM = 0x594d

export const DEFAULT_CONFIG = Object.freeze({
	timeout: 30_000,
	reconnect: Object.freeze({ maxAttempts: 10, baseBackoff: 200, maxBackoff: 5_000 }),
	retries: 3,
})

// The commando request message: u64 request id, then the JSON request.
export class CommandoCommand {
	type = COMMANDO_COMMAND
	name = 'commando'

	constructor(id, method, rune, params = {}, filter) {
		this.id = id
		this.method = method
		this.rune = rune
		this.params = params
		this.filter = filter
	}

	toJSON() {
		const o = { id: this.id, method: this.method, params: this.params }
		if (this.filter !== undefined) o.filter = this.filter
		o.rune = this.rune
		return o
	}

	encode() {
		return new Writer().u64(this.id).bytes(utf8Encode(JSON.stringify(this))).finish()
	}
}

// Custom reader for LNSocket.readCustom: turns commando reply types into
// { reqId, chunk, done }, leaves everything else alone.
export function readCommandoReply(type, r) {
	if (type !== COMMANDO_REPLY_CONT && type !== COMMANDO_REPLY_TERM) return null
	return { reqId: r.u64(), chunk: r.rest(), done: type === COMMANDO_REPLY_TERM }
}

// A full reply's bytes -> the result, or throws the node's RpcError.
export function parseCommandoResponse(bytes) {
	let obj
	try {
		obj = JSON.parse(utf8Decode(bytes))
	} catch {
		throw new LNSocketError('Json', 'json error')
	}
	if (obj === null || typeof obj !== 'object' || Array.isArray(obj))
		throw new LNSocketError('Json', 'json error: reply is not an object')
	if ('error' in obj) {
		const e = obj.error
		if (e && typeof e.code === 'number' && typeof e.message === 'string')
			throw new RpcError(e.code, e.message, e.data)
		throw new RpcError(-1, JSON.stringify(e))
	}
	if (!('result' in obj)) throw new LNSocketError('Json', 'json error: reply has no result')
	return obj.result
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const lostCall = () =>
	brokenPipe('connection lost during the call; it may or may not have run on the node')

export class CommandoClient {
	#sock
	#rune
	#config
	#nextId = 1
	#pending = new Map() // id -> call, in send order
	#queue = [] // calls waiting for a connection, FIFO
	#state = 'up' // 'up' | 'reconnecting' | 'closed'
	#done

	constructor(sock, rune, config = {}) {
		this.#sock = sock
		this.#rune = rune
		this.#config = {
			...DEFAULT_CONFIG,
			...config,
			reconnect: config.reconnect === false || config.reconnect === null
				? null
				: { ...DEFAULT_CONFIG.reconnect, ...config.reconnect },
		}
		this.#done = this.#pump()
	}

	// Start the pump over `sock` and return the client.
	static spawn(sock, rune, config) {
		return new CommandoClient(sock, rune, config)
	}

	// Whether the pump has stopped, eg. after giving up on reconnecting or
	// close(). Every call on a closed client fails without being sent.
	isClosed() {
		return this.#state === 'closed'
	}

	// The current socket (it changes after a reconnect).
	get socket() {
		return this.#sock
	}

	// Resolves once the pump has stopped.
	get done() {
		return this.#done
	}

	call(method, params = {}, opts = {}) {
		if (this.#state === 'closed')
			return Promise.reject(new LNSocketError('NotConnected', 'commando client is closed'))

		const id = this.#nextId++
		const cmd = new CommandoCommand(id, method, opts.rune ?? this.#rune, params, opts.filter)
		// 2-byte type + payload must fit one Lightning message; failing here
		// keeps it from looking like a dead connection.
		if (cmd.encode().length + 2 > LN_MAX_MSG_LEN)
			return Promise.reject(ioError('InvalidInput', `commando request '${method}' is too large for one message`))

		return new Promise((resolve, reject) => {
			const c = {
				cmd,
				retries: opts.retries ?? this.#config.retries,
				attempts: 0,
				chunks: [],
				resolve,
				reject,
				timer: null,
			}
			const timeout = opts.timeout === undefined ? this.#config.timeout : opts.timeout
			if (timeout) {
				c.timer = setTimeout(() => {
					this.#pending.delete(id)
					const i = this.#queue.indexOf(c)
					if (i >= 0) this.#queue.splice(i, 1)
					reject(timedOut(`commando call '${method}' timed out after ${timeout}ms`))
				}, timeout)
			}
			if (this.#state === 'up') this.#send(c)
			else this.#queue.push(c)
		})
	}

	// Stop the pump, close the socket and fail anything outstanding.
	close() {
		if (this.#state === 'closed') return
		this.#state = 'closed'
		this.#failAll(() => new LNSocketError('NotConnected', 'commando client closed'))
		this.#sock.close()
	}

	#settle(c, err, value) {
		clearTimeout(c.timer)
		if (err) c.reject(err)
		else c.resolve(value)
	}

	#failAll(mkErr) {
		for (const c of this.#pending.values()) this.#settle(c, mkErr())
		for (const c of this.#queue) this.#settle(c, mkErr())
		this.#pending.clear()
		this.#queue = []
	}

	#send(c) {
		const sock = this.#sock
		this.#pending.set(c.cmd.id, c)
		// A failed write means the socket is gone; closing it makes the pump's
		// read fail, which is the one place reconnects start.
		sock.write(c.cmd).catch(() => sock.close())
	}

	async #pump() {
		while (this.#state !== 'closed') {
			let msg
			try {
				msg = await this.#sock.readCustom(readCommandoReply)
			} catch {
				if (this.#state === 'closed') break
				await this.#handleBrokenPipe()
				continue
			}

			if (msg instanceof Ping) {
				const sock = this.#sock
				sock.write(new Pong({ byteslen: msg.ponglen })).catch(() => sock.close())
			} else if (msg.name === 'custom') {
				const { reqId, chunk, done } = msg.value
				const c = this.#pending.get(reqId)
				if (!c) continue // timed out, or not ours
				c.chunks.push(chunk)
				if (!done) continue
				this.#pending.delete(reqId)
				let len = 0
				for (const ch of c.chunks) len += ch.length
				const buf = new Uint8Array(len)
				let off = 0
				for (const ch of c.chunks) {
					buf.set(ch, off)
					off += ch.length
				}
				try {
					this.#settle(c, null, parseCommandoResponse(buf))
				} catch (e) {
					this.#settle(c, e)
				}
			}
		}
	}

	async #handleBrokenPipe() {
		this.#sock.close()
		this.#state = 'reconnecting'

		// In-flight calls: resend the ones their retry budget allows, in the
		// order they were first sent; fail the rest.
		const retry = []
		for (const c of this.#pending.values()) {
			if (c.attempts < c.retries) {
				c.attempts++
				c.chunks = []
				retry.push(c)
			} else {
				this.#settle(c, lostCall())
			}
		}
		this.#pending.clear()
		this.#queue = [...retry, ...this.#queue]

		const rc = this.#config.reconnect
		if (!rc) {
			this.#state = 'closed'
			this.#failAll(lostCall)
			return
		}

		let delay = Math.min(rc.baseBackoff, rc.maxBackoff)
		for (let attempt = 1; ; attempt++) {
			try {
				const sock = await this.#sock.reconnectFresh()
				if (this.#state === 'closed') {
					sock.close()
					return
				}
				this.#sock = sock
				break
			} catch (err) {
				if (this.#state === 'closed') return
				if (attempt >= rc.maxAttempts) {
					this.#state = 'closed'
					this.#failAll(() => brokenPipe(`reconnect gave up after ${attempt} attempts: ${err.message}`))
					return
				}
				await sleep(delay)
				if (this.#state === 'closed') return
				delay = Math.min(delay * 2, rc.maxBackoff)
			}
		}

		this.#state = 'up'
		const queued = this.#queue
		this.#queue = []
		for (const c of queued) this.#send(c)
	}
}
