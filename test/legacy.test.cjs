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

test('rpc() multiplexes: concurrent calls, replies out of order and chunked', async () => {
	const node = await startFakeNode(async (req) => {
		// later requests answer first
		await new Promise((r) => setTimeout(r, 100 - req.params.n * 10))
		return { jsonrpc: '2.0', id: req.id, result: { n: req.params.n, pad: 'x'.repeat(req.params.n * 500) } }
	}, { chunkSize: 64 })
	const ln = await LNSocket()
	ln.genkey()
	await ln.connect_and_init(node.nodeId, node.addr)

	const ns = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
	const results = await Promise.all(ns.map((n) => ln.rpc({ method: 'echo', rune: 'r', params: { n } })))
	assert.deepEqual(results.map((r) => r.result.n), ns)
	assert.deepEqual(results.map((r) => r.result.pad.length), ns.map((n) => n * 500))
	// each call went out with its own request id
	assert.deepEqual(node.requests.map((r) => r.reqId).sort((a, b) => a - b), ns)

	// after the replies are in, plain recv() owns the connection again
	ln.write(ln.make_ping_msg(2, 0))
	const [typ] = await ln.recv()
	assert.equal(typ, 19)

	ln.destroy()
	await node.close()
})

test('rpc() calls in flight fail when the connection drops', async () => {
	const node = await startFakeNode((req, conn) => {
		if (req.params.drop) conn.drop()
	})
	const ln = await LNSocket()
	ln.genkey()
	await ln.connect_and_init(node.nodeId, node.addr)
	const a = ln.rpc({ method: 'hang', rune: 'r', params: {} })
	const b = ln.rpc({ method: 'drop', rune: 'r', params: { drop: true } })
	await assert.rejects(a)
	await assert.rejects(b)
	await node.close()
})
