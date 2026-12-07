// The lnsocket 0.3 API, driven exactly as the old test/connection.js and
// examples did, through the CommonJS build (require('lnsocket')).
const { test } = require('node:test')
const assert = require('node:assert/strict')
const LNSocket = require('../dist/lnsocket.cjs')

let fake
const startFakeNode = (...args) => (fake ??= import('./fakenode.js')).then((m) => m.startFakeNode(...args))

test('require("lnsocket") is still the async factory', async () => {
	assert.equal(typeof LNSocket, 'function')
	const ln = await LNSocket()
	assert.equal(typeof ln.connect_and_init, 'function')
	assert.equal(typeof ln.rpc, 'function')
	// new API rides along
	assert.equal(typeof LNSocket.CommandoClient, 'function')
	assert.equal(typeof (await LNSocket.lnsocket_init()), 'function')
})

test('setkey accepts good keys and rejects bad ones', async () => {
	const ln = await LNSocket()
	ln.genkey()
	assert.ok(!ln.setkey('0000000000000000000000000000000000000000000000000000000000000000'))
	assert.ok(ln.setkey('9a5419eacf204a917cf06d5f830e48bc1fcb3e33bb60932e837697c8b7718f6f'))
	assert.ok(!ln.setkey('zz'))
})

test('connect_and_init + rpc + ping_pong + destroy', async () => {
	const node = await startFakeNode((req) => {
		if (req.method === 'bad') return { jsonrpc: '2.0', id: req.id, error: { code: 19537, message: 'nope' } }
		return { jsonrpc: '2.0', id: req.id, result: { id: 'theid', echo: req } }
	}, { chunkSize: 100 })

	const ln = await LNSocket()
	ln.genkey()
	await ln.connect_and_init(node.nodeId, node.addr)
	assert.ok(ln.connected)

	const res = await ln.rpc({ method: 'getinfo', rune: 'r', params: { x: 'y' } })
	assert.equal(res.result.id, 'theid')
	// the request carries the same JSON the C commando_make_rpc_msg built
	assert.deepEqual(res.result.echo, { method: 'getinfo', params: { x: 'y' }, rune: 'r', id: 'd0', jsonrpc: '2.0' })
	assert.equal(node.requests[0].reqId, 0)

	// rpc errors come back as data, not exceptions
	const bad = await ln.rpc({ method: 'bad', rune: 'r' })
	assert.equal(bad.error.code, 19537)

	const pong = await ln.ping_pong()
	assert.equal((pong[0] << 8) | pong[1], 19)

	const [typ] = await (async () => {
		ln.write(ln.make_ping_msg(2, 0))
		return ln.recv()
	})()
	assert.equal(typ, 19)

	ln.destroy()
	assert.ok(!ln.connected)
	await node.close()
})

test('the byte-level methods still line up: make_commando_msg is the C bytes', async () => {
	const ln = await LNSocket()
	const msg = ln.make_commando_msg({ method: 'getinfo', rune: 'abc' })
	const want = Buffer.concat([
		Buffer.from('4c4f0000000000000000', 'hex'),
		Buffer.from('{"method":"getinfo","params":{},"rune":"abc","id":"d0","jsonrpc":"2.0"}'),
	])
	assert.deepEqual(Buffer.from(msg), want)
	assert.equal(Buffer.from(ln.make_ping_msg()).toString('hex'), '0012000100010' + '0')
	assert.equal(Buffer.from(ln.make_default_initmsg()).toString('hex'), '0010000200000005' + '0000000000')
})

test('the browser build defines lnsocket_init', async () => {
	const vm = require('node:vm')
	const fs = require('node:fs')
	const ctx = { TextEncoder, TextDecoder, crypto: globalThis.crypto, setTimeout, clearTimeout, console }
	ctx.globalThis = ctx
	vm.createContext(ctx)
	vm.runInContext(fs.readFileSync(require.resolve('../dist/js/lnsocket.js'), 'utf8'), ctx)
	const L = await ctx.lnsocket_init()
	const ln = L()
	ln.genkey()
	assert.equal(typeof ln.connect_and_init, 'function')
	assert.equal(typeof ctx.lnsocket.CommandoClient, 'function')
})
