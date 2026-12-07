// Against a real node (ln.damus.io), the same checks as lnsocket-rs's tests.
// Run with: npm run test:live
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { LNSocket, CommandoClient, Ping, Pong, generateSecretKey } from '../src/index.js'

const skip = !process.env.LNSOCKET_LIVE && 'set LNSOCKET_LIVE=1 to run'
const NODE_ID = '03f3c108ccd536b8526841f0a5c58212bb9e6584a1eb493080e7c1cc34f82dad71'
const ADDR = 'ln.damus.io:9735'
// getinfo-only rune
const RUNE = 'hfYByx-RDwdBfAK-vOWeOCDJVYlvKSioVKU_y7jccZU9MjkmbWV0aG9kPWdldGluZm8='

test('ping pong', { skip, timeout: 20000 }, async () => {
	const sock = await LNSocket.connectAndInit(generateSecretKey(), NODE_ID, ADDR, { timeout: 15000 })
	await sock.write(new Ping({ ponglen: 4, byteslen: 8 }))
	for (;;) if ((await sock.read()) instanceof Pong) break
	sock.close()
})

test('commando: filter and rune errors', { skip, timeout: 20000 }, async () => {
	const sock = await LNSocket.connectAndInit(generateSecretKey(), NODE_ID, ADDR, { timeout: 15000 })
	const commando = CommandoClient.spawn(sock, RUNE)
	const [resp, bad] = await Promise.allSettled([
		commando.call('getinfo', {}, { filter: { id: true } }),
		commando.call('invoice', { msatoshi: 'any' }),
	])
	assert.equal(resp.value.id, NODE_ID)
	assert.equal(resp.value.alias, undefined)
	assert.equal(bad.reason.kind, 'Rpc')
	assert.equal(bad.reason.code, 19537)
	assert.equal(bad.reason.rpcMessage, 'Invalid rune: Not permitted: method is not equal to getinfo')
	commando.close()
})

test('legacy API: connect_and_init + rpc', { skip, timeout: 20000 }, async () => {
	const LegacyLNSocket = createRequire(import.meta.url)('../dist/lnsocket.cjs')
	const ln = await LegacyLNSocket()
	ln.genkey()
	await ln.connect_and_init(NODE_ID, ADDR)
	const res = await ln.rpc({ method: 'getinfo', rune: RUNE })
	assert.equal(res.result.id, NODE_ID)
	ln.destroy()
})
