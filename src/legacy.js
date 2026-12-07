// The lnsocket 0.3 JS API (the emscripten build's lnsocket_lib.js), kept
// working on top of the pure JS core so existing callers don't change:
//
//   const LNSocket = require('lnsocket')        // or: await lnsocket_init()
//   const ln = await LNSocket()
//   ln.genkey()
//   await ln.connect_and_init(nodeid, 'host[:port]' | 'ws://proxy')
//   const res = await ln.rpc({ method: 'getinfo', rune })   // { result } | { error }
//   ln.destroy()
//
// rpc() keeps its old meaning: one request at a time on this connection,
// never resent. New code should use LNSocket + CommandoClient.

import { concatBytes, hexToBytes, utf8Decode, utf8Encode, Writer } from './bytes.js'
import { LNSocket as Socket } from './lnsocket.js'
import { parseAddress } from './addr.js'
import { openTransport } from './transport.js'
import { ACT_TWO_SIZE, PeerChannelEncryptor, generateSecretKey, isValidSecretKey } from './noise.js'
import { Init, Ping, Pong, encodeMessage } from './msgs.js'
import { COMMANDO_COMMAND, COMMANDO_REPLY_CONT, COMMANDO_REPLY_TERM } from './commando.js'

const DEFAULT_TIMEOUT = 15000

function parse_msgtype(buf) {
	return (buf[0] << 8) | buf[1]
}

export function LNSocket(opts) {
	if (!(this instanceof LNSocket)) return new LNSocket(opts)
	this.opts = opts || { timeout: DEFAULT_TIMEOUT }
	this.connected = false
	this.key = null
	this.channel = null
	this.errors = []
}

LNSocket.prototype._error = function (msg) {
	this.errors.push(msg)
	return null
}

LNSocket.prototype.print_errors = function () {
	for (const e of this.errors) console.error(e)
	this.errors = []
}

LNSocket.prototype.genkey = function () {
	this.key = generateSecretKey()
}

// Returns 1 on success, 0 for an invalid key, like the C function.
LNSocket.prototype.setkeyraw = function (rawkey) {
	const key = rawkey instanceof Uint8Array ? rawkey : new Uint8Array(rawkey)
	if (!isValidSecretKey(key)) return 0
	this.key = key.slice()
	return 1
}

LNSocket.prototype.setkey = function (key) {
	let raw
	try {
		raw = hexToBytes(key)
	} catch {
		return 0
	}
	return this.setkeyraw(raw)
}

LNSocket.prototype.act_one_data = function (node_id) {
	if (!this.key) this.genkey()
	try {
		this.channel = PeerChannelEncryptor.newOutbound(hexToBytes(node_id))
		return this.channel.getActOne()
	} catch (e) {
		return this._error(e.message)
	}
}

LNSocket.prototype.act_two = function (act2) {
	try {
		return this.channel.processActTwo(new Uint8Array(act2), this.key)
	} catch (e) {
		return this._error(e.message)
	}
}

LNSocket.prototype.connect = async function (node_id, host) {
	const timeout = this.opts.timeout || DEFAULT_TIMEOUT
	const transport = await openTransport(parseAddress(host), { timeout })
	this.transport = transport
	this.connected = true
	transport.stream.whenEnded.then(() => {
		this.connected = false
	})
	try {
		const act1 = this.act_one_data(node_id)
		if (!act1) throw new Error('act one failed: ' + this.errors.join('; '))
		await transport.write(act1)
		const act2 = await this.read_all(ACT_TWO_SIZE)
		const act3 = this.act_two(act2)
		if (!act3) throw new Error('act two failed: ' + this.errors.join('; '))
		await transport.write(act3)
	} catch (e) {
		transport.close()
		throw e
	}
	this.sock = new Socket(transport, this.channel, {
		ourKey: this.key,
		theirNodeId: hexToBytes(node_id),
		addr: host,
		opts: { timeout },
	})
}

LNSocket.prototype.connect_and_init = async function (node_id, host) {
	await this.connect(node_id, host)
	await this.perform_init()
}

LNSocket.prototype.read_all = function (n) {
	if (!this.transport) return Promise.reject(new Error('read_all: not connected'))
	return this.transport.readExact(n)
}

LNSocket.prototype.read_header = async function () {
	const header = await this.read_all(18)
	return this.channel.decryptLengthHeader(header)
}

LNSocket.prototype.encrypt = function (dat) {
	return this.channel.encryptMessage(dat)
}

LNSocket.prototype.decrypt = function (dat) {
	return this.channel.decryptMessage(dat)
}

LNSocket.prototype.write = function (dat) {
	this.sock.writeRaw(dat).catch((e) => this._error(e.message))
}

// Decrypted message: 2-byte type then payload.
LNSocket.prototype.read = function () {
	return this.sock.readRaw()
}

LNSocket.prototype.recv = async function () {
	const msg = await this.read()
	return [parse_msgtype(msg), msg.slice(2)]
}

LNSocket.prototype.make_default_initmsg = function () {
	return encodeMessage(new Init())
}

LNSocket.prototype.perform_init = async function () {
	await this.read()
	this.write(this.make_default_initmsg())
}

LNSocket.prototype.make_ping_msg = function (num_pong_bytes = 1, ignored_bytes = 1) {
	return encodeMessage(new Ping({ ponglen: num_pong_bytes, byteslen: ignored_bytes }))
}

LNSocket.prototype.ping_pong = async function () {
	this.write(this.make_ping_msg())
	return await this.read()
}

// Same bytes as the C commando_make_rpc_msg(..., req_id, ...): with the
// default req_id 0 that's request id 0 and
// {"method","params","rune","id":"d0","jsonrpc":"2.0"}.
LNSocket.prototype.make_commando_msg = function (opts, req_id = 0) {
	const json = '{"method":' + JSON.stringify(opts.method) +
		',"params":' + JSON.stringify(opts.params || {}) +
		',"rune":' + JSON.stringify(opts.rune) +
		',"id":' + JSON.stringify('d' + req_id) + ',"jsonrpc":"2.0"}'
	return new Writer().u16(COMMANDO_COMMAND).u64(req_id).bytes(utf8Encode(json)).finish()
}

// Read one reply off the wire with no demuxing: whatever chunks arrive until
// the first terminal one. Kept for callers that used it directly; rpc() no
// longer does.
LNSocket.prototype.read_all_rpc = async function () {
	const chunks = []
	while (true) {
		const [typ, msg] = await this.recv()
		switch (typ) {
			case COMMANDO_REPLY_TERM:
				chunks.push(msg.slice(8))
				return utf8Decode(concatBytes(...chunks))
			case COMMANDO_REPLY_CONT:
				chunks.push(msg.slice(8))
				break
			case Ping.TYPE:
				// answer pings so a slow reply doesn't get us disconnected
				this.write(encodeMessage(new Pong({ byteslen: (msg[0] << 8) | msg[1] })))
				break
			default:
				continue
		}
	}
}

// rpc() multiplexes: each call gets its own commando request id, and replies
// are matched back to their call by that id, as lnsocket-rs's CommandoClient
// does. So many rpc() calls can be in flight on one connection at once. The
// result is still the raw { result } / { error } JSON, and nothing is resent.
LNSocket.prototype.rpc = function (opts) {
	if (!this._rpc) this._rpc = { next_id: 0, waiting: new Map(), pumping: false }
	const req_id = this._rpc.next_id++
	const reply = new Promise((resolve, reject) => {
		this._rpc.waiting.set(req_id, { chunks: [], resolve, reject })
	})
	this.write(this.make_commando_msg(opts, req_id))
	this._rpc_pump()
	return reply.then((text) => JSON.parse(text))
}

// One reader for every outstanding rpc(). It runs only while some rpc() is
// waiting, so plain read()/recv() calls see the connection again once the
// replies are in.
LNSocket.prototype._rpc_pump = async function () {
	const rpc = this._rpc
	if (rpc.pumping) return
	rpc.pumping = true
	try {
		while (rpc.waiting.size > 0) {
			const [typ, msg] = await this.recv()
			if (typ === COMMANDO_REPLY_CONT || typ === COMMANDO_REPLY_TERM) {
				const id = Number(new DataView(msg.buffer, msg.byteOffset, 8).getBigUint64(0))
				const w = rpc.waiting.get(id)
				if (!w) continue
				w.chunks.push(msg.subarray(8))
				if (typ === COMMANDO_REPLY_TERM) {
					rpc.waiting.delete(id)
					try {
						w.resolve(utf8Decode(concatBytes(...w.chunks)))
					} catch (e) {
						w.reject(e)
					}
				}
			} else if (typ === Ping.TYPE) {
				// answer pings so a slow reply doesn't get us disconnected
				this.write(encodeMessage(new Pong({ byteslen: (msg[0] << 8) | msg[1] })))
			}
		}
	} catch (e) {
		for (const w of rpc.waiting.values()) w.reject(e)
		rpc.waiting.clear()
	} finally {
		rpc.pumping = false
	}
}

LNSocket.prototype.disconnect = function () {
	if (this.connected === true && this.transport) {
		this.transport.close()
		this.connected = false
		return true
	}
	return false
}

LNSocket.prototype.destroy = function () {
	this.disconnect()
}

// lnsocket_init() resolves to the LNSocket constructor (the old dist/js API).
export async function lnsocket_init() {
	return LNSocket
}

// require('lnsocket')(opts) resolves to a new LNSocket (the old index.js API).
export default async function load_lnsocket(opts) {
	return new LNSocket(opts)
}
