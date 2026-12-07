// A tiny Lightning "node" for tests: accepts TCP, does the responder side of
// BOLT 8, sends init, answers pings, and answers commando requests with
// `handler(req, conn)`. The handler returns a reply object, or undefined to
// leave the request hanging; it can also call conn.drop() to kill the socket.

import net from 'node:net'
import { PeerChannelEncryptor, generateSecretKey, getPublicKey } from '../src/noise.js'
import { ByteStream } from '../src/transport.js'
import { Init, Ping, Pong, decodeMessage, encodeMessage } from '../src/msgs.js'
import { Writer, bytesToHex, utf8Decode, utf8Encode } from '../src/bytes.js'
import { COMMANDO_REPLY_CONT, COMMANDO_REPLY_TERM, COMMANDO_COMMAND } from '../src/commando.js'

export async function startFakeNode(handler, { chunkSize = 1000, sendInit = true } = {}) {
	const key = generateSecretKey()
	const conns = new Set()
	const node = {
		nodeId: bytesToHex(getPublicKey(key)),
		connections: 0,
		requests: [],
		conns,
	}

	const server = net.createServer(async (socket) => {
		node.connections++
		const stream = new ByteStream()
		socket.on('data', (d) => stream.push(new Uint8Array(d)))
		socket.on('close', () => stream.end())
		socket.on('error', () => {})
		const enc = PeerChannelEncryptor.newInbound(key)
		const conn = {
			socket,
			drop: () => socket.destroy(),
			send: (bytes) => socket.write(enc.encryptMessage(bytes)),
			reply(reqId, obj) {
				const json = utf8Encode(JSON.stringify(obj))
				for (let off = 0; ; off += chunkSize) {
					const last = off + chunkSize >= json.length
					const typ = last ? COMMANDO_REPLY_TERM : COMMANDO_REPLY_CONT
					conn.send(new Writer().u16(typ).u64(reqId).bytes(json.subarray(off, off + chunkSize)).finish())
					if (last) break
				}
			},
		}
		conns.add(conn)
		socket.on('close', () => conns.delete(conn))
		try {
			socket.write(enc.processActOne(await stream.readExact(50)))
			enc.processActThree(await stream.readExact(66))
			if (sendInit) conn.send(encodeMessage(new Init()))
			else conn.send(encodeMessage(new Ping({ ponglen: 1 })))
			for (;;) {
				const len = enc.decryptLengthHeader(await stream.readExact(18))
				const msg = enc.decryptMessage(await stream.readExact(len + 16))
				const typ = (msg[0] << 8) | msg[1]
				if (typ === COMMANDO_COMMAND) {
					const reqId = Number(new DataView(msg.buffer, msg.byteOffset + 2, 8).getBigUint64(0))
					const req = JSON.parse(utf8Decode(msg.subarray(10)))
					node.requests.push({ reqId, req })
					const res = await handler(req, conn, reqId)
					if (res !== undefined && !socket.destroyed) conn.reply(reqId, res)
				} else {
					const m = decodeMessage(msg)
					if (m instanceof Ping) conn.send(encodeMessage(new Pong({ byteslen: m.ponglen })))
				}
			}
		} catch {
			socket.destroy()
		}
	})

	await new Promise((r) => server.listen(0, '127.0.0.1', r))
	node.addr = `127.0.0.1:${server.address().port}`
	node.dropAll = () => {
		for (const c of conns) c.drop()
	}
	node.close = () => {
		node.dropAll()
		return new Promise((r) => server.close(r))
	}
	return node
}
