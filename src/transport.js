// Byte transports under LNSocket: plain TCP and Tor SOCKS5 (Node), and
// WebSocket (browsers, or Node 22+, through a ws->tcp proxy).
//
// Every transport is the same small shape:
//
//   readExact(n) -> Promise<Uint8Array>   exactly n bytes, or an Io error
//   write(bytes) -> Promise<void>
//   close()
//   closed                                true once the stream ended
//
// Incoming chunks land in a ByteStream, which hands out exact-length reads
// to whoever is waiting. Nothing polls: a read either completes from the
// buffer or parks until the next chunk or the end of the stream.

import { concatBytes } from './bytes.js'
import { LNSocketError, brokenPipe, ioError, timedOut, toIoError } from './errors.js'

export class ByteStream {
	#chunks = []
	#buffered = 0
	#waiter = null // { n, resolve, reject }
	#error = null
	#onEnd
	// resolves (never rejects) once the stream has ended
	whenEnded = new Promise((resolve) => {
		this.#onEnd = resolve
	})

	get ended() {
		return this.#error !== null
	}

	push(chunk) {
		if (this.#error || chunk.length === 0) return
		this.#chunks.push(chunk)
		this.#buffered += chunk.length
		this.#wake()
	}

	// End the stream. Pending and future reads fail with `err`; bytes already
	// buffered can still be read.
	end(err = ioError('UnexpectedEof', 'connection closed')) {
		if (this.#error) return
		this.#error = err
		this.#onEnd()
		this.#wake()
	}

	readExact(n) {
		if (this.#waiter) return Promise.reject(new Error('ByteStream: concurrent reads'))
		if (this.#buffered >= n) return Promise.resolve(this.#take(n))
		if (this.#error) return Promise.reject(this.#error)
		return new Promise((resolve, reject) => {
			this.#waiter = { n, resolve, reject }
		})
	}

	#wake() {
		const w = this.#waiter
		if (!w) return
		if (this.#buffered >= w.n) {
			this.#waiter = null
			w.resolve(this.#take(w.n))
		} else if (this.#error) {
			this.#waiter = null
			w.reject(this.#error)
		}
	}

	#take(n) {
		const out = []
		let need = n
		while (need > 0) {
			const c = this.#chunks[0]
			if (c.length <= need) {
				out.push(c)
				this.#chunks.shift()
				need -= c.length
			} else {
				out.push(c.subarray(0, need))
				this.#chunks[0] = c.subarray(need)
				need = 0
			}
		}
		this.#buffered -= n
		return out.length === 1 ? out[0] : concatBytes(...out)
	}
}

// Reject `promise` with TimedOut after `ms`, running `onTimeout` to clean up.
export function withTimeout(promise, ms, onTimeout) {
	if (!ms) return promise
	let timer
	const t = new Promise((_, reject) => {
		timer = setTimeout(() => {
			onTimeout?.()
			reject(timedOut('connection timed out'))
		}, ms)
	})
	return Promise.race([promise, t]).finally(() => clearTimeout(timer))
}

async function loadNet() {
	try {
		return await import('node:net')
	} catch {
		throw new LNSocketError('NotConnected',
			'TCP connections need Node.js; in a browser connect to a ws:// or wss:// proxy')
	}
}

class NodeTransport {
	constructor(socket) {
		this.socket = socket
		this.stream = new ByteStream()
		socket.on('data', (d) => this.stream.push(new Uint8Array(d.buffer, d.byteOffset, d.length)))
		socket.on('error', (e) => this.stream.end(toIoError(e)))
		socket.on('close', () => this.stream.end(brokenPipe('connection closed')))
	}
	get closed() {
		return this.stream.ended
	}
	readExact(n) {
		return this.stream.readExact(n)
	}
	write(bytes) {
		if (this.socket.destroyed || this.socket.writableEnded)
			return Promise.reject(brokenPipe('write on closed connection'))
		return new Promise((resolve, reject) => {
			this.socket.write(bytes, (err) => (err ? reject(toIoError(err)) : resolve()))
		})
	}
	close() {
		this.stream.end(brokenPipe('connection closed'))
		this.socket.destroy()
	}
}

async function tcpConnect(host, port, timeout) {
	const net = await loadNet()
	const socket = net.connect({ host, port })
	socket.setNoDelay(true)
	const t = new NodeTransport(socket)
	const connected = new Promise((resolve, reject) => {
		socket.once('connect', resolve)
		socket.once('error', (e) => reject(toIoError(e)))
	})
	await withTimeout(connected, timeout, () => socket.destroy())
	return t
}

// SOCKS5 CONNECT with a domain name (RFC 1928), no auth. Tor resolves the
// .onion itself, so we never touch DNS.
async function socks5Connect({ host: proxyHost, port: proxyPort }, host, port, timeout) {
	let t
	try {
		t = await tcpConnect(proxyHost, proxyPort, timeout)
	} catch (e) {
		throw new LNSocketError('ProxyConnection', `TOR connection error: ${e.message}`, { cause: e })
	}
	const fail = (why) => {
		t.close()
		return new LNSocketError('ProxyConnection', `TOR connection error: ${why}`)
	}
	const handshake = async () => {
		await t.write(Uint8Array.of(5, 1, 0))
		const hello = await t.readExact(2)
		if (hello[0] !== 5 || hello[1] !== 0) throw fail('proxy refused no-auth')
		const name = new TextEncoder().encode(host)
		if (name.length > 255) throw fail('hostname too long')
		await t.write(Uint8Array.of(5, 1, 0, 3, name.length, ...name, port >> 8, port & 0xff))
		const head = await t.readExact(4)
		if (head[1] !== 0) throw fail(`proxy reply ${head[1]}`)
		const atyp = head[3]
		const addrLen = atyp === 1 ? 4 : atyp === 4 ? 16 : atyp === 3 ? (await t.readExact(1))[0] : -1
		if (addrLen < 0) throw fail('bad address type in proxy reply')
		await t.readExact(addrLen + 2)
	}
	try {
		await withTimeout(handshake(), timeout, () => t.close())
	} catch (e) {
		if (e.kind === 'ProxyConnection' || e.kind === 'Io' && e.io === 'TimedOut') throw e
		throw new LNSocketError('ProxyConnection', `TOR connection error: ${e.message}`, { cause: e })
	}
	return t
}

class WebSocketTransport {
	constructor(ws) {
		this.ws = ws
		this.stream = new ByteStream()
		ws.binaryType = 'arraybuffer'
		ws.addEventListener('message', (ev) => {
			if (ev.data instanceof ArrayBuffer) this.stream.push(new Uint8Array(ev.data))
		})
		ws.addEventListener('close', () => this.stream.end(brokenPipe('websocket closed')))
		ws.addEventListener('error', () => this.stream.end(brokenPipe('websocket error')))
	}
	get closed() {
		return this.stream.ended
	}
	readExact(n) {
		return this.stream.readExact(n)
	}
	write(bytes) {
		if (this.ws.readyState !== 1) return Promise.reject(brokenPipe('write on closed websocket'))
		this.ws.send(bytes)
		return Promise.resolve()
	}
	close() {
		this.stream.end(brokenPipe('connection closed'))
		try {
			this.ws.close()
		} catch {}
	}
}

async function wsConnect(url, timeout) {
	const WS = globalThis.WebSocket
	if (!WS) throw new LNSocketError('NotConnected', 'no WebSocket implementation available')
	const ws = new WS(url)
	const t = new WebSocketTransport(ws)
	const open = new Promise((resolve, reject) => {
		ws.addEventListener('open', resolve, { once: true })
		ws.addEventListener('close', () => reject(brokenPipe('websocket closed before open')), { once: true })
	})
	await withTimeout(open, timeout, () => t.close())
	return t
}

export const DEFAULT_TOR = Object.freeze({ host: '127.0.0.1', port: 9050 })

// Open the transport a parsed address calls for.
export function openTransport(parsed, { tor, timeout } = {}) {
	switch (parsed.kind) {
		case 'ws':
			return wsConnect(parsed.url, timeout)
		case 'onion':
			return socks5Connect(tor ?? DEFAULT_TOR, parsed.host, parsed.port, timeout)
		case 'tcp':
			return tcpConnect(parsed.host, parsed.port, timeout)
	}
	throw new Error(`unknown address kind ${parsed.kind}`)
}
