import { decodeError } from './errors.js'

export function hexToBytes(hex) {
	if (hex instanceof Uint8Array) return hex
	if (typeof hex !== 'string' || hex.length % 2 !== 0 || /[^0-9a-fA-F]/.test(hex))
		throw new TypeError('expected an even-length hex string')
	const out = new Uint8Array(hex.length / 2)
	for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16)
	return out
}

export function bytesToHex(bytes) {
	let s = ''
	for (const b of bytes) s += b.toString(16).padStart(2, '0')
	return s
}

export function concatBytes(...arrays) {
	let len = 0
	for (const a of arrays) len += a.length
	const out = new Uint8Array(len)
	let off = 0
	for (const a of arrays) {
		out.set(a, off)
		off += a.length
	}
	return out
}

const enc = new TextEncoder()
const dec = new TextDecoder('utf-8', { fatal: true })
export const utf8Encode = (s) => enc.encode(s)
export function utf8Decode(bytes) {
	try {
		return dec.decode(bytes)
	} catch {
		throw decodeError('InvalidValue', 'invalid utf-8')
	}
}

// Big-endian writer for wire messages.
export class Writer {
	constructor() {
		this.parts = []
	}
	u8(v) {
		this.parts.push(Uint8Array.of(v & 0xff))
		return this
	}
	u16(v) {
		this.parts.push(Uint8Array.of((v >> 8) & 0xff, v & 0xff))
		return this
	}
	u64(v) {
		const b = new Uint8Array(8)
		new DataView(b.buffer).setBigUint64(0, BigInt(v))
		this.parts.push(b)
		return this
	}
	bytes(b) {
		this.parts.push(b)
		return this
	}
	// u16 length-prefixed bytes, the wire's Vec<u8>
	varBytes(b) {
		return this.u16(b.length).bytes(b)
	}
	finish() {
		return concatBytes(...this.parts)
	}
}

// Big-endian reader over a fixed-length buffer. Running off the end throws a
// Decode/ShortRead error, like LDK's LengthLimitedRead.
export class Reader {
	constructor(buf) {
		this.buf = buf
		this.pos = 0
	}
	remaining() {
		return this.buf.length - this.pos
	}
	take(n) {
		if (this.remaining() < n) throw decodeError('ShortRead')
		const out = this.buf.subarray(this.pos, this.pos + n)
		this.pos += n
		return out
	}
	u8() {
		return this.take(1)[0]
	}
	u16() {
		const b = this.take(2)
		return (b[0] << 8) | b[1]
	}
	// u64 as a JS number. Commando request ids are ours and stay far below 2^53.
	u64() {
		const b = this.take(8)
		return Number(new DataView(b.buffer, b.byteOffset, 8).getBigUint64(0))
	}
	varBytes() {
		return this.take(this.u16())
	}
	rest() {
		return this.take(this.remaining())
	}
}
