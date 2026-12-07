import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseAddress } from '../src/addr.js'

test('parseAddress', () => {
	assert.deepEqual(parseAddress('ln.damus.io:9735'), { kind: 'tcp', host: 'ln.damus.io', port: 9735 })
	assert.deepEqual(parseAddress('24.84.152.187'), { kind: 'tcp', host: '24.84.152.187', port: 9735 })
	assert.deepEqual(parseAddress('[::1]:1234'), { kind: 'tcp', host: '::1', port: 1234 })
	assert.deepEqual(parseAddress('[::1]'), { kind: 'tcp', host: '::1', port: 9735 })
	assert.deepEqual(parseAddress('fe80::1'), { kind: 'tcp', host: 'fe80::1', port: 9735 })
	assert.deepEqual(parseAddress('wss://proxy.example/ln'), { kind: 'ws', url: 'wss://proxy.example/ln' })
	const onion = 'vww6ybal4bd7szmgncyruucpgfkqahzddi37ktceo3ah7ngmcopnpyyd.onion'
	assert.deepEqual(parseAddress(`${onion}:9735`), { kind: 'onion', host: onion, port: 9735 })
	assert.throws(() => parseAddress('bad.onion:9735'), { kind: 'AddrParse', reason: 'InvalidOnionV3' })
	assert.throws(() => parseAddress('host:99999'), { kind: 'AddrParse', reason: 'InvalidPort' })
	assert.throws(() => parseAddress('host:'), { kind: 'AddrParse' })
	assert.throws(() => parseAddress(''), { kind: 'AddrParse' })
})
