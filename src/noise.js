// BOLT 8 Noise_XK transport, ported from lnsocket-rs's PeerChannelEncryptor
// (itself from LDK). Outbound is what LNSocket uses; inbound exists so tests
// (and anyone writing a toy node) can stand up the other end.
//
// https://github.com/lightning/bolts/blob/master/08-transport.md

import { secp256k1 } from '@noble/curves/secp256k1.js'
import { chacha20poly1305 } from '@noble/ciphers/chacha.js'
import { sha256 } from '@noble/hashes/sha2.js'
import { hkdf } from '@noble/hashes/hkdf.js'
import { concatBytes, utf8Encode } from './bytes.js'
import { lightningError } from './errors.js'

export const ACT_ONE_SIZE = 50
export const ACT_TWO_SIZE = 50
export const ACT_THREE_SIZE = 66
export const LN_MAX_MSG_LEN = 65535
const EMPTY = new Uint8Array(0)

// h = SHA256("Noise_XK_secp256k1_ChaChaPoly_SHA256"), ck = h, then h mixed with
// the "lightning" prologue. Both are constants, so compute them once.
const NOISE_CK = sha256(utf8Encode('Noise_XK_secp256k1_ChaChaPoly_SHA256'))
const NOISE_H = sha256(concatBytes(NOISE_CK, utf8Encode('lightning')))

export function generateSecretKey() {
	return secp256k1.utils.randomSecretKey()
}

export function getPublicKey(secretKey) {
	return secp256k1.getPublicKey(secretKey, true)
}

export function isValidSecretKey(secretKey) {
	return secretKey instanceof Uint8Array && secp256k1.utils.isValidSecretKey(secretKey)
}

export function isValidPublicKey(pubkey) {
	return pubkey instanceof Uint8Array && pubkey.length === 33 &&
		secp256k1.utils.isValidPublicKey(pubkey, true)
}

// BOLT 8 ECDH: SHA256 of the compressed shared point.
function ecdh(secretKey, pubkey) {
	let point
	try {
		point = secp256k1.getSharedSecret(secretKey, pubkey, true)
	} catch {
		throw lightningError('Invalid public key')
	}
	return sha256(point)
}

// HKDF-SHA256 with salt=ck, empty info, 64 bytes split into two 32-byte keys.
function hkdf2(ck, ikm) {
	const out = hkdf(sha256, ikm, ck, EMPTY, 64)
	return [out.subarray(0, 32), out.subarray(32, 64)]
}

// 96-bit nonce: 32 zero bits then the 64-bit little-endian counter.
function nonce(n) {
	const b = new Uint8Array(12)
	new DataView(b.buffer).setBigUint64(4, BigInt(n), true)
	return b
}

const encryptWithAd = (key, n, ad, plaintext) =>
	chacha20poly1305(key, nonce(n), ad).encrypt(plaintext)

function decryptWithAd(key, n, ad, ciphertext) {
	try {
		return chacha20poly1305(key, nonce(n), ad).decrypt(ciphertext)
	} catch {
		throw lightningError('Bad MAC')
	}
}

const mixHash = (h, data) => sha256(concatBytes(h, data))

// One direction of the finished transport: key, nonce, chaining key, with
// the key rotation every 1000 nonces from BOLT 8.
class CipherState {
	constructor(k, ck) {
		this.k = k
		this.ck = ck
		this.n = 0
	}
	rotateIfNeeded() {
		if (this.n >= 1000) {
			const [ck, k] = hkdf2(this.ck, this.k)
			this.ck = ck
			this.k = k
			this.n = 0
		}
	}
	encrypt(plaintext) {
		return encryptWithAd(this.k, this.n++, EMPTY, plaintext)
	}
	decrypt(ciphertext) {
		return decryptWithAd(this.k, this.n++, EMPTY, ciphertext)
	}
}

export class PeerChannelEncryptor {
	// `ephemeral` is only passed by tests (the BOLT 8 vectors fix it).
	static newOutbound(theirNodeId, ephemeral = generateSecretKey()) {
		if (!isValidPublicKey(theirNodeId)) throw lightningError('Invalid node id')
		const enc = new PeerChannelEncryptor()
		enc.outbound = true
		enc.theirNodeId = theirNodeId
		enc.ephemeral = ephemeral
		enc.h = mixHash(NOISE_H, theirNodeId)
		enc.ck = NOISE_CK
		return enc
	}

	static newInbound(ourKey, ephemeral = generateSecretKey()) {
		const enc = new PeerChannelEncryptor()
		enc.outbound = false
		enc.ourKey = ourKey
		enc.ephemeral = ephemeral
		enc.h = mixHash(NOISE_H, getPublicKey(ourKey))
		enc.ck = NOISE_CK
		return enc
	}

	isReadyForEncryption() {
		return !!this.send
	}

	// --- outbound ---------------------------------------------------------

	getActOne() {
		const e = getPublicKey(this.ephemeral)
		this.h = mixHash(this.h, e)
		const [ck, tempK1] = hkdf2(this.ck, ecdh(this.ephemeral, this.theirNodeId))
		this.ck = ck
		const c = encryptWithAd(tempK1, 0, this.h, EMPTY)
		this.h = mixHash(this.h, c)
		return concatBytes(Uint8Array.of(0), e, c)
	}

	// Takes the peer's act two and our static key, returns act three. After
	// this the encryptor is ready for messages.
	processActTwo(actTwo, ourKey) {
		const re = this.#readAct(actTwo, ACT_TWO_SIZE)
		this.h = mixHash(this.h, re)
		const [ck, tempK2] = hkdf2(this.ck, ecdh(this.ephemeral, re))
		decryptWithAd(tempK2, 0, this.h, actTwo.subarray(34))
		this.h = mixHash(this.h, actTwo.subarray(34))

		const c = encryptWithAd(tempK2, 1, this.h, getPublicKey(ourKey))
		this.h = mixHash(this.h, c)
		const [ck2, tempK3] = hkdf2(ck, ecdh(ourKey, re))
		const t = encryptWithAd(tempK3, 0, this.h, EMPTY)
		const [sk, rk] = hkdf2(ck2, EMPTY)
		this.#finish(sk, rk, ck2)
		return concatBytes(Uint8Array.of(0), c, t)
	}

	// --- inbound ----------------------------------------------------------

	// Takes the peer's act one, returns our act two.
	processActOne(actOne) {
		const re = this.#readAct(actOne, ACT_ONE_SIZE)
		this.h = mixHash(this.h, re)
		const [ck, tempK1] = hkdf2(this.ck, ecdh(this.ourKey, re))
		decryptWithAd(tempK1, 0, this.h, actOne.subarray(34))
		this.h = mixHash(this.h, actOne.subarray(34))

		const e = getPublicKey(this.ephemeral)
		this.h = mixHash(this.h, e)
		const [ck2, tempK2] = hkdf2(ck, ecdh(this.ephemeral, re))
		const c = encryptWithAd(tempK2, 0, this.h, EMPTY)
		this.h = mixHash(this.h, c)
		this.ck = ck2
		this.tempK2 = tempK2
		return concatBytes(Uint8Array.of(0), e, c)
	}

	// Takes the peer's act three, returns their node id.
	processActThree(actThree) {
		if (actThree.length !== ACT_THREE_SIZE) throw lightningError('Bad act three length')
		if (actThree[0] !== 0) throw lightningError('Unknown handshake version number')
		const c = actThree.subarray(1, 50)
		const rs = decryptWithAd(this.tempK2, 1, this.h, c)
		if (!isValidPublicKey(rs)) throw lightningError('Bad node_id from peer')
		this.h = mixHash(this.h, c)
		const [ck, tempK3] = hkdf2(this.ck, ecdh(this.ephemeral, rs))
		decryptWithAd(tempK3, 0, this.h, actThree.subarray(50))
		const [rk, sk] = hkdf2(ck, EMPTY)
		this.#finish(sk, rk, ck)
		this.theirNodeId = rs
		return rs
	}

	// --- transport --------------------------------------------------------

	// Encrypt a serialized message (2-byte type + payload): an encrypted
	// length header with its MAC, then the encrypted body with its MAC.
	encryptMessage(msg) {
		if (!this.send) throw lightningError('Tried to encrypt a message prior to noise handshake completion')
		if (msg.length > LN_MAX_MSG_LEN)
			throw lightningError(`Attempted to encrypt message longer than ${LN_MAX_MSG_LEN} bytes`)
		this.send.rotateIfNeeded()
		const len = Uint8Array.of((msg.length >> 8) & 0xff, msg.length & 0xff)
		return concatBytes(this.send.encrypt(len), this.send.encrypt(msg))
	}

	// Decrypt the 18-byte length header, returning the body length (without
	// its 16-byte MAC).
	decryptLengthHeader(header) {
		if (!this.recv) throw lightningError('Tried to decrypt a message prior to noise handshake completion')
		if (header.length !== 18) throw lightningError('Bad length header size')
		this.recv.rotateIfNeeded()
		const len = this.recv.decrypt(header)
		return (len[0] << 8) | len[1]
	}

	// Decrypt a body (length + 16 bytes of MAC), returning the plaintext.
	decryptMessage(body) {
		if (!this.recv) throw lightningError('Tried to decrypt a message prior to noise handshake completion')
		if (body.length > LN_MAX_MSG_LEN + 16)
			throw lightningError('Attempted to decrypt message longer than 65535 + 16 bytes')
		return this.recv.decrypt(body)
	}

	#readAct(act, size) {
		if (act.length !== size) throw lightningError(`Bad act length ${act.length}, expected ${size}`)
		if (act[0] !== 0) throw lightningError('Unknown handshake version number')
		const re = act.subarray(1, 34)
		if (!isValidPublicKey(re)) throw lightningError('Invalid public key')
		return re
	}

	#finish(sk, rk, ck) {
		this.send = new CipherState(sk, ck)
		this.recv = new CipherState(rk, ck)
		this.h = this.ck = this.tempK2 = this.ephemeral = null
	}
}
