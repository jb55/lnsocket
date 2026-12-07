// LNSocket: a Lightning peer connection that has done the BOLT 8 handshake
// and reads and writes typed BOLT 1 messages. Port of lnsocket-rs's
// `LNSocket`.
//
//   const sock = await LNSocket.connectAndInit(ourKey, theirNodeId, 'node.example.com:9735')
//   await sock.write(new Ping({ ponglen: 4, byteslen: 8 }))
//   const msg = await sock.read()   // e.g. a Pong
//
// It does no retries or keepalives; CommandoClient owns reconnecting.

import { hexToBytes } from './bytes.js'
import { LNSocketError } from './errors.js'
import { parseAddress } from './addr.js'
import { openTransport, withTimeout } from './transport.js'
import { ACT_TWO_SIZE, PeerChannelEncryptor, isValidPublicKey, isValidSecretKey } from './noise.js'
import { Init, decodeMessage, encodeMessage } from './msgs.js'

function secretKeyBytes(key) {
	const b = typeof key === 'string' ? hexToBytes(key) : key
	if (!isValidSecretKey(b)) throw new TypeError('invalid secret key')
	return b
}

function nodeIdBytes(key) {
	const b = typeof key === 'string' ? hexToBytes(key) : key
	if (!isValidPublicKey(b)) throw new TypeError('invalid node id')
	return b
}

export class LNSocket {
	#reading = Promise.resolve()

	constructor(transport, channel, reconnect) {
		this.transport = transport
		this.channel = channel
		this.reconnectData = reconnect
	}

	// Connect and do the Noise handshake (acts one to three). Does not send or
	// expect `init`; see connectAndInit.
	//
	// ourKey and theirNodeId are Uint8Arrays or hex strings. opts:
	//   tor      { host, port } SOCKS5 proxy for .onion (default 127.0.0.1:9050)
	//   timeout  ms for the connect + handshake (default: none)
	static async connect(ourKey, theirNodeId, addr, opts = {}) {
		ourKey = secretKeyBytes(ourKey)
		theirNodeId = nodeIdBytes(theirNodeId)
		const parsed = parseAddress(addr)
		const transport = await openTransport(parsed, opts)
		try {
			const channel = PeerChannelEncryptor.newOutbound(theirNodeId)
			await withTimeout((async () => {
				await transport.write(channel.getActOne())
				const actTwo = await transport.readExact(ACT_TWO_SIZE)
				await transport.write(channel.processActTwo(actTwo, ourKey))
			})(), opts.timeout, () => transport.close())
			return new LNSocket(transport, channel, { ourKey, theirNodeId, addr, opts })
		} catch (e) {
			transport.close()
			throw e
		}
	}

	// connect, then the minimal `init` exchange. Fails with kind
	// FirstMessageNotInit if the peer's first message isn't init.
	static async connectAndInit(ourKey, theirNodeId, addr, opts = {}) {
		const sock = await LNSocket.connect(ourKey, theirNodeId, addr, opts)
		try {
			await withTimeout(sock.performInit(), opts.timeout, () => sock.close())
		} catch (e) {
			sock.close()
			throw e
		}
		return sock
	}

	// A brand-new connected and initialized socket to the same peer, with the
	// same key, address and options.
	reconnectFresh() {
		const { ourKey, theirNodeId, addr, opts } = this.reconnectData
		return LNSocket.connectAndInit(ourKey, theirNodeId, addr, opts)
	}

	get theirNodeId() {
		return this.reconnectData.theirNodeId
	}

	get closed() {
		return this.transport.closed
	}

	// Read the peer's init and answer with ours. Returns the peer's Init.
	async performInit() {
		const msg = await this.read()
		if (!(msg instanceof Init))
			throw new LNSocketError('FirstMessageNotInit', 'First message was not init', { message: msg })
		await this.write(new Init())
		return msg
	}

	// Write a typed message (anything with `type` and `encode()`).
	write(msg) {
		return this.writeRaw(encodeMessage(msg))
	}

	// Write an already serialized message: 2-byte type then payload.
	// Encryption happens now, so writes reach the wire in call order.
	writeRaw(bytes) {
		let ct
		try {
			ct = this.channel.encryptMessage(bytes)
		} catch (e) {
			return Promise.reject(e)
		}
		return this.transport.write(ct)
	}

	// Read and decode the next message.
	async read() {
		return decodeMessage(await this.readRaw())
	}

	// Like read, but `handler(type, reader)` gets the first look at types we
	// don't know; what it returns comes back as a CustomMessage.
	async readCustom(handler) {
		return decodeMessage(await this.readRaw(), handler)
	}

	// Read the next message's plaintext: 2-byte type then payload. Reads are
	// queued, so concurrent callers each get a whole message.
	readRaw() {
		const next = this.#reading.then(() => this.#readOne())
		this.#reading = next.catch(() => {})
		return next
	}

	async #readOne() {
		const header = await this.transport.readExact(18)
		const len = this.channel.decryptLengthHeader(header)
		const body = await this.transport.readExact(len + 16)
		return this.channel.decryptMessage(body)
	}

	close() {
		this.transport.close()
	}
}
