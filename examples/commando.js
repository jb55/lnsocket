// node examples/commando.js <nodeid> <host[:port]> <rune> [method] [params-json]
import { LNSocket, CommandoClient, generateSecretKey } from 'lnsocket'

const [nodeId, host, rune, method = 'getinfo', params = '{}'] = process.argv.slice(2)
if (!rune) {
	console.error('usage: node examples/commando.js <nodeid> <host[:port]> <rune> [method] [params-json]')
	process.exit(1)
}

const sock = await LNSocket.connectAndInit(generateSecretKey(), nodeId, host, { timeout: 15000 })
// retries: 0 so a dropped connection never resends the call
const commando = CommandoClient.spawn(sock, rune, { retries: 0 })
try {
	console.log(JSON.stringify(await commando.call(method, JSON.parse(params)), null, 2))
} catch (e) {
	console.error(e.kind === 'Rpc' ? `rpc error ${e.code}: ${e.rpcMessage}` : e.message)
	process.exitCode = 1
} finally {
	commando.close()
}
