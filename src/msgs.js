// BOLT 1 messages and wire framing, ported from lnsocket-rs's ln::msgs and
// ln::wire. A message is anything with a numeric `type` and an `encode()`
// that returns its payload; `encodeMessage` prepends the 2-byte type.
//
// Decoded messages come back as instances of the classes below, each with a
// `type` and a `name` ('init', 'error', 'warning', 'ping', 'pong'), as an
// `UnknownMessage`, or as whatever a custom reader returned, wrapped in a
// `CustomMessage` (name 'custom').

import { Reader, Writer, utf8Decode, utf8Encode } from './bytes.js'
import { decodeError } from './errors.js'

// BigSize, from BOLT 1, for TLV streams.
function readBigSize(r) {
	const b = r.u8()
	if (b < 0xfd) return b
	if (b === 0xfd) {
		const v = r.u16()
		if (v < 0xfd) throw decodeError('InvalidValue', 'non-canonical bigsize')
		return v
	}
	const n = b === 0xfe ? 4 : 8
	let v = 0
	for (const x of r.take(n)) v = v * 256 + x
	if (v < (n === 4 ? 0x10000 : 0x100000000)) throw decodeError('InvalidValue', 'non-canonical bigsize')
	return v
}

export class Init {
	static TYPE = 16
	type = Init.TYPE
	name = 'init'

	constructor({ globalFeatures = new Uint8Array(2), features = new Uint8Array(5), networks = null } = {}) {
		this.globalFeatures = globalFeatures
		this.features = features
		// array of 32-byte chain hashes, or null when the peer didn't say
		this.networks = networks
	}

	encode() {
		const w = new Writer().varBytes(this.globalFeatures).varBytes(this.features)
		if (this.networks) {
			const len = 32 * this.networks.length
			w.u8(1) // TLV type 1: networks
			if (len < 0xfd) w.u8(len)
			else w.u8(0xfd).u16(len)
			for (const chain of this.networks) w.bytes(chain)
		}
		return w.finish()
	}

	static decode(r) {
		const globalFeatures = r.varBytes()
		const features = r.varBytes()
		let networks = null
		// TLV stream; we only care about networks, skip everything else
		while (r.remaining() > 0) {
			const typ = readBigSize(r)
			const val = r.take(readBigSize(r))
			if (typ === 1) {
				if (val.length % 32 !== 0) throw decodeError('InvalidValue', 'bad networks tlv')
				networks = []
				for (let i = 0; i < val.length; i += 32) networks.push(val.slice(i, i + 32))
			}
		}
		return new Init({ globalFeatures, features, networks })
	}
}

class ChannelMessage {
	constructor({ channelId = new Uint8Array(32), data = '' } = {}) {
		this.channelId = channelId
		this.data = data
	}
	encode() {
		return new Writer().bytes(this.channelId).varBytes(utf8Encode(this.data)).finish()
	}
	static decodeFields(r) {
		return { channelId: r.take(32), data: utf8Decode(r.varBytes()) }
	}
}

export class ErrorMessage extends ChannelMessage {
	static TYPE = 17
	type = ErrorMessage.TYPE
	name = 'error'
	static decode(r) {
		return new ErrorMessage(ChannelMessage.decodeFields(r))
	}
}

export class WarningMessage extends ChannelMessage {
	static TYPE = 1
	type = WarningMessage.TYPE
	name = 'warning'
	static decode(r) {
		return new WarningMessage(ChannelMessage.decodeFields(r))
	}
}

export class Ping {
	static TYPE = 18
	type = Ping.TYPE
	name = 'ping'

	constructor({ ponglen = 0, byteslen = 0 } = {}) {
		this.ponglen = ponglen
		this.byteslen = byteslen
	}
	encode() {
		return new Writer().u16(this.ponglen).varBytes(new Uint8Array(this.byteslen)).finish()
	}
	static decode(r) {
		const ponglen = r.u16()
		const byteslen = r.varBytes().length
		return new Ping({ ponglen, byteslen })
	}
}

export class Pong {
	static TYPE = 19
	type = Pong.TYPE
	name = 'pong'

	constructor({ byteslen = 0 } = {}) {
		this.byteslen = byteslen
	}
	encode() {
		return new Writer().varBytes(new Uint8Array(this.byteslen)).finish()
	}
	static decode(r) {
		return new Pong({ byteslen: r.varBytes().length })
	}
}

export class UnknownMessage {
	name = 'unknown'
	constructor(type, payload) {
		this.type = type
		this.payload = payload
	}
	// BOLT 1: an unknown even message means the peer expects us to understand it.
	isEven() {
		return (this.type & 1) === 0
	}
}

export class CustomMessage {
	name = 'custom'
	constructor(type, value) {
		this.type = type
		this.value = value
	}
}

const KNOWN = new Map([Init, ErrorMessage, WarningMessage, Ping, Pong].map((c) => [c.TYPE, c]))

// Serialize a message as it goes on the wire: 2-byte type, then payload.
export function encodeMessage(msg) {
	return new Writer().u16(msg.type).bytes(msg.encode()).finish()
}

// Decode a plaintext message. `customReader(type, reader)` is offered every
// type we don't know; returning null/undefined makes it an UnknownMessage.
export function decodeMessage(buf, customReader) {
	const r = new Reader(buf)
	const type = r.u16()
	const known = KNOWN.get(type)
	if (known) return known.decode(r)
	if (customReader) {
		const custom = customReader(type, r)
		if (custom != null) return new CustomMessage(type, custom)
	}
	return new UnknownMessage(type, r.rest())
}
