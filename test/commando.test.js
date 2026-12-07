import { test } from 'node:test'
import assert from 'node:assert/strict'
import net from 'node:net'
import { startFakeNode } from './fakenode.js'
import { LNSocket, CommandoClient, Ping, Pong, generateSecretKey, getPublicKey, CommandoCommand, parseCommandoResponse } from '../src/index.js'
import { utf8Encode } from '../src/bytes.js'

const fastReconnect = { maxAttempts: 3, baseBackoff: 10, maxBackoff: 20 }

async function client(node, config) {
	const sock = await LNSocket.connectAndInit(generateSecretKey(), node.nodeId, node.addr)
	return CommandoClient.spawn(sock, 'test-rune', config)
}

test('LNSocket ping/pong and init', async () => {
	const node = await startFakeNode(() => ({ result: {} }))
	const sock = await LNSocket.connectAndInit(generateSecretKey(), node.nodeId, node.addr)
	await sock.write(new Ping({ ponglen: 4, byteslen: 8 }))
	const msg = await sock.read()
	assert.ok(msg instanceof Pong)
	assert.equal(msg.byteslen, 4)
	sock.close()
	await node.close()
})

test('connectAndInit fails with FirstMessageNotInit', async () => {
	const node = await startFakeNode(() => ({ result: {} }), { sendInit: false })
	await assert.rejects(
		LNSocket.connectAndInit(generateSecretKey(), node.nodeId, node.addr),
		{ kind: 'FirstMessageNotInit' },
	)
	await node.close()
})

test('wrong node id fails the handshake', async () => {
	const node = await startFakeNode(() => ({ result: {} }))
	const other = getPublicKey(generateSecretKey())
	await assert.rejects(LNSocket.connect(generateSecretKey(), other, node.addr, { timeout: 1000 }))
	await node.close()
})

test('commando request wire format matches lnsocket-rs', () => {
	const cmd = new CommandoCommand(7, 'getinfo', 'r', {}, { id: true })
	const bytes = cmd.encode()
	assert.deepEqual([...bytes.subarray(0, 8)], [0, 0, 0, 0, 0, 0, 0, 7])
	assert.equal(new TextDecoder().decode(bytes.subarray(8)),
		'{"id":7,"method":"getinfo","params":{},"filter":{"id":true},"rune":"r"}')
})

test('parseCommandoResponse', () => {
	assert.deepEqual(parseCommandoResponse(utf8Encode('{"result":{"a":1}}')), { a: 1 })
	assert.throws(() => parseCommandoResponse(utf8Encode('{"error":{"code":19537,"message":"nope"}}')),
		{ kind: 'Rpc', code: 19537, rpcMessage: 'nope' })
	assert.throws(() => parseCommandoResponse(utf8Encode('{"error":"weird"}')), { kind: 'Rpc', code: -1 })
	assert.throws(() => parseCommandoResponse(utf8Encode('{"nope":1}')), { kind: 'Json' })
	assert.throws(() => parseCommandoResponse(utf8Encode('not json')), { kind: 'Json' })
})

test('concurrent calls are demuxed, big replies are reassembled', async () => {
	const big = 'x'.repeat(200_000)
	const node = await startFakeNode(async (req) => {
		// answer out of order
		await new Promise((r) => setTimeout(r, req.method === 'slow' ? 50 : 0))
		if (req.method === 'big') return { result: { big } }
		if (req.method === 'bad') return { error: { code: 19537, message: 'Not permitted' } }
		return { result: { method: req.method, params: req.params, rune: req.rune, filter: req.filter } }
	}, { chunkSize: 1000 })
	const c = await client(node)
	const [slow, fast, bigRes, bad, opts] = await Promise.allSettled([
		c.call('slow', { a: 1 }),
		c.call('fast'),
		c.call('big'),
		c.call('bad'),
		c.call('withopts', {}, { rune: 'other', filter: { id: true } }),
	])
	assert.deepEqual(slow.value, { method: 'slow', params: { a: 1 }, rune: 'test-rune' })
	assert.equal(fast.value.method, 'fast')
	assert.equal(bigRes.value.big.length, big.length)
	assert.equal(bad.reason.kind, 'Rpc')
	assert.equal(bad.reason.code, 19537)
	assert.equal(opts.value.rune, 'other')
	assert.deepEqual(opts.value.filter, { id: true })
	c.close()
	await node.close()
})

test('per-call timeout, and a late reply is ignored', async () => {
	const node = await startFakeNode(async (req) => {
		if (req.method === 'hang') {
			await new Promise((r) => setTimeout(r, 100))
			return { result: 'late' }
		}
		return { result: 'ok' }
	})
	const c = await client(node, { timeout: 5000 })
	await assert.rejects(c.call('hang', {}, { timeout: 20 }), { kind: 'Io', io: 'TimedOut' })
	await new Promise((r) => setTimeout(r, 150))
	assert.equal(await c.call('next'), 'ok')
	c.close()
	await node.close()
})

test('dropped connection: retried call is resent after reconnect', async () => {
	let dropped = false
	const node = await startFakeNode((req, conn) => {
		if (req.method === 'flaky' && !dropped) {
			dropped = true
			conn.drop()
			return
		}
		return { result: req.method }
	})
	const c = await client(node, { reconnect: fastReconnect })
	assert.equal(await c.call('flaky'), 'flaky')
	assert.equal(node.connections, 2)
	assert.equal(node.requests.filter((r) => r.req.method === 'flaky').length, 2)
	assert.equal(await c.call('after'), 'after')
	c.close()
	await node.close()
})

test('dropped connection: retries 0 fails instead of resending', async () => {
	const node = await startFakeNode((req, conn) => {
		if (req.method === 'pay') {
			conn.drop()
			return
		}
		return { result: req.method }
	})
	const c = await client(node, { reconnect: fastReconnect })
	await assert.rejects(c.call('pay', {}, { retries: 0 }), { kind: 'Io', io: 'BrokenPipe' })
	assert.equal(node.requests.filter((r) => r.req.method === 'pay').length, 1)
	// the client reconnected and still works
	assert.equal(await c.call('getinfo'), 'getinfo')
	c.close()
	await node.close()
})

test('retry budget runs out', async () => {
	const node = await startFakeNode((req, conn) => {
		conn.drop()
	})
	const c = await client(node, { reconnect: fastReconnect, retries: 2 })
	await assert.rejects(c.call('always-drops'), { kind: 'Io', io: 'BrokenPipe' })
	// first send + 2 retries
	assert.equal(node.requests.length, 3)
	c.close()
	await node.close()
})

test('no reconnect: client closes and calls fail', async () => {
	const node = await startFakeNode((req, conn) => {
		conn.drop()
	})
	const c = await client(node, { reconnect: false })
	await assert.rejects(c.call('x'), { kind: 'Io', io: 'BrokenPipe' })
	await c.done
	assert.ok(c.isClosed())
	await assert.rejects(c.call('y'), { kind: 'NotConnected' })
	await node.close()
})

test('reconnect gives up when the node is gone', async () => {
	const node = await startFakeNode((req, conn) => {
		conn.drop()
	})
	const c = await client(node, { reconnect: fastReconnect })
	const p = c.call('x')
	await node.close() // stop listening and drop
	await assert.rejects(p, { kind: 'Io', io: 'BrokenPipe' })
	await c.done
	assert.ok(c.isClosed())
})

test('calls made while reconnecting are queued and sent after', async () => {
	let first = true
	const node = await startFakeNode((req, conn) => {
		if (first) {
			first = false
			conn.drop()
			return
		}
		return { result: req.method }
	})
	const c = await client(node, { reconnect: { maxAttempts: 5, baseBackoff: 30, maxBackoff: 30 } })
	const a = c.call('a')
	await new Promise((r) => setTimeout(r, 5))
	const b = c.call('b')
	assert.deepEqual(await Promise.all([a, b]), ['a', 'b'])
	c.close()
	await node.close()
})

test('the client answers pings', async () => {
	const node = await startFakeNode(() => ({ result: 1 }))
	const c = await client(node)
	// send a ping from the node side and wait for the pong
	const conn = [...node.conns][0]
	const gotPong = new Promise((resolve) => {
		conn.socket.on('data', resolve)
	})
	const { encodeMessage } = await import('../src/msgs.js')
	conn.send(encodeMessage(new Ping({ ponglen: 3 })))
	await gotPong
	assert.equal(await c.call('x'), 1)
	c.close()
	await node.close()
})

test('connect timeout', async () => {
	// a server that accepts and never answers the handshake
	const server = net.createServer(() => {})
	await new Promise((r) => server.listen(0, '127.0.0.1', r))
	const nodeId = getPublicKey(generateSecretKey())
	await assert.rejects(
		LNSocket.connect(generateSecretKey(), nodeId, `127.0.0.1:${server.address().port}`, { timeout: 50 }),
		{ kind: 'Io', io: 'TimedOut' },
	)
	server.close()
})

test('an oversized request fails alone, the connection stays up', async () => {
	const node = await startFakeNode((req) => ({ result: req.method }))
	const c = await client(node)
	await assert.rejects(c.call('huge', { blob: 'x'.repeat(70_000) }), { kind: 'Io', io: 'InvalidInput' })
	assert.equal(await c.call('small'), 'small')
	assert.equal(node.connections, 1)
	c.close()
	await node.close()
})
