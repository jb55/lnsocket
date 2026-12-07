// lnsocket: talk to Lightning nodes from JS. Pure JS, no wasm.
//
// The default export is the lnsocket 0.3 factory, kept for compatibility:
//   const ln = await lnsocket(); ln.genkey(); await ln.connect_and_init(...)
//
// The named exports are the lnsocket-rs style API:
//   LNSocket, CommandoClient, the BOLT 1 messages and the Noise encryptor.

export { default, lnsocket_init, LNSocket as LegacyLNSocket } from './legacy.js'
export { LNSocket } from './lnsocket.js'
export {
	CommandoClient,
	CommandoCommand,
	DEFAULT_CONFIG,
	COMMANDO_COMMAND,
	COMMANDO_REPLY_CONT,
	COMMANDO_REPLY_TERM,
	readCommandoReply,
	parseCommandoResponse,
} from './commando.js'
export { Init, ErrorMessage, WarningMessage, Ping, Pong, UnknownMessage, CustomMessage, encodeMessage, decodeMessage } from './msgs.js'
export { PeerChannelEncryptor, generateSecretKey, getPublicKey, isValidSecretKey, isValidPublicKey } from './noise.js'
export { LNSocketError, RpcError } from './errors.js'
export { parseAddress, DEFAULT_PORT } from './addr.js'
export { DEFAULT_TOR } from './transport.js'
export { hexToBytes, bytesToHex, Reader, Writer } from './bytes.js'
