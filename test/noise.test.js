// BOLT 8 Appendix A test vectors.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PeerChannelEncryptor, getPublicKey } from '../src/noise.js'
import { hexToBytes as h, bytesToHex as hex, utf8Encode } from '../src/bytes.js'

const LS_PRIV = h('1111111111111111111111111111111111111111111111111111111111111111')
const RS_PRIV = h('2121212121212121212121212121212121212121212121212121212121212121')
const INIT_E = h('1212121212121212121212121212121212121212121212121212121212121212')
const RESP_E = h('2222222222222222222222222222222222222222222222222222222222222222')
const RS_PUB = '028d7500dd4c12685d1f568b4c2b5048e8534b873319f3a8daa612b469132ec7f7'

const ACT_ONE = '00036360e856310ce5d294e8be33fc807077dc56ac80d95d9cd4ddbd21325eff73f70df6086551151f58b8afe6c195782c6a'
const ACT_TWO = '0002466d7fcae563e5cb09a0d1870bb580344804617879a14949cf22285f1bae3f276e2470b93aac583c9ef6eafca3f730ae'
const ACT_THREE = '00b9e3a702e93e3a9948c2ed6e5fd7590a6e1c3a0344cfc9d5b57357049aa22355361aa02e55a8fc28fef5bd6d71ad0c38228dc68b1c466263b47fdf31e560e139ba'

test('responder static key matches the vector', () => {
	assert.equal(hex(getPublicKey(RS_PRIV)), RS_PUB)
})

test('initiator handshake and message vectors', () => {
	const enc = PeerChannelEncryptor.newOutbound(h(RS_PUB), INIT_E)
	assert.equal(hex(enc.getActOne()), ACT_ONE)
	assert.equal(hex(enc.processActTwo(h(ACT_TWO), LS_PRIV)), ACT_THREE)
	assert.equal(hex(enc.send.k), '969ab31b4d288cedf6218839b27a3e2140827047f2c0f01bf5c04435d43511a9')
	assert.equal(hex(enc.recv.k), 'bb9020b8965f4df047e07f955f3c4b88418984aadc5cdb35096b9ea8fa5c3442')

	const want = {
		0: 'cf2b30ddf0cf3f80e7c35a6e6730b59fe802473180f396d88a8fb0db8cbcf25d2f214cf9ea1d95',
		1: '72887022101f0b6753e0c7de21657d35a4cb2a1f5cde2650528bbc8f837d0f0d7ad833b1a256a1',
		500: '178cb9d7387190fa34db9c2d50027d21793c9bc2d40b1e14dcf30ebeeeb220f48364f7a4c68bf8',
		501: '1b186c57d44eb6de4c057c49940d79bb838a145cb528d6e8fd26dbe50a60ca2c104b56b60e45bd',
		1000: '4a2f3cc3b5e78ddb83dcb426d9863d9d9a723b0337c89dd0b005d89f8d3c05c52b76b29b740f09',
		1001: '2ecd8c8a5629d0d02ab457a0fdd0f7b90a192cd46be5ecb6ca570bfc5e268338b1a16cf4ef2d36',
	}
	const hello = utf8Encode('hello')
	for (let i = 0; i <= 1001; i++) {
		const out = enc.encryptMessage(hello)
		if (want[i]) assert.equal(hex(out), want[i], `message ${i}`)
	}
})

test('responder handshake vectors, and both sides talk', () => {
	const resp = PeerChannelEncryptor.newInbound(RS_PRIV, RESP_E)
	assert.equal(hex(resp.processActOne(h(ACT_ONE))), ACT_TWO)
	assert.equal(hex(resp.processActThree(h(ACT_THREE))), hex(getPublicKey(LS_PRIV)))

	const init = PeerChannelEncryptor.newOutbound(h(RS_PUB), INIT_E)
	init.getActOne()
	init.processActTwo(h(ACT_TWO), LS_PRIV)

	// past a key rotation in both directions
	for (let i = 0; i < 1200; i++) {
		const msg = utf8Encode(`msg ${i}`)
		for (const [a, b] of [[init, resp], [resp, init]]) {
			const ct = a.encryptMessage(msg)
			const len = b.decryptLengthHeader(ct.subarray(0, 18))
			assert.equal(len, msg.length)
			assert.deepEqual(b.decryptMessage(ct.subarray(18)), msg)
		}
	}
})

test('bad act two MAC is a Lightning error', () => {
	const enc = PeerChannelEncryptor.newOutbound(h(RS_PUB), INIT_E)
	enc.getActOne()
	const bad = h(ACT_TWO)
	bad[49] ^= 1
	assert.throws(() => enc.processActTwo(bad, LS_PRIV), { kind: 'Lightning' })
})
