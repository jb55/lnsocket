// Errors surfaced by lnsocket. Mirrors lnsocket-rs's `Error` enum: every
// failure is an `LNSocketError` whose `kind` says which variant it is, so
// callers branch on `err.kind` instead of parsing messages.
//
//   kind               extra fields
//   ----------------   --------------------------------------------
//   NotConnected
//   FirstMessageNotInit
//   Dns
//   Io                 io: 'BrokenPipe' | 'TimedOut' | 'UnexpectedEof' | ...
//   Json
//   Lightning          (handshake / MAC failures)
//   Decode             decode: 'ShortRead' | 'InvalidValue' | ...
//   AddrParse
//   Rpc                code, rpcMessage (see RpcError)
//   ProxyConnection

export class LNSocketError extends Error {
	constructor(kind, message, extra = {}) {
		super(message ?? kind)
		this.name = 'LNSocketError'
		this.kind = kind
		Object.assign(this, extra)
	}
}

// A commando call reached the node and the node answered with an error.
export class RpcError extends LNSocketError {
	constructor(code, message, data) {
		super('Rpc', `commando rpc error ${code}: ${message}`, { code, rpcMessage: message })
		this.name = 'RpcError'
		if (data !== undefined) this.data = data
	}
}

export const ioError = (io, message) =>
	new LNSocketError('Io', message ?? `I/O error: ${io}`, { io })

export const decodeError = (decode, message) =>
	new LNSocketError('Decode', message ?? `decoding error: ${decode}`, { decode })

export const lightningError = (message) => new LNSocketError('Lightning', message)

export const brokenPipe = (message) => ioError('BrokenPipe', message)
export const timedOut = (message) => ioError('TimedOut', message)

// Wrap anything thrown by a transport (Node's errno errors, WebSocket events)
// into an Io error, keeping our own errors as they are.
export function toIoError(err) {
	if (err instanceof LNSocketError) return err
	const code = err?.code
	if (code === 'ENOTFOUND' || code === 'EAI_AGAIN')
		return new LNSocketError('Dns', 'Failed to resolve hostname', { cause: err })
	const map = {
		ECONNREFUSED: 'ConnectionRefused',
		ECONNRESET: 'ConnectionReset',
		EPIPE: 'BrokenPipe',
		ETIMEDOUT: 'TimedOut',
		EHOSTUNREACH: 'HostUnreachable',
		ENETUNREACH: 'NetworkUnreachable',
	}
	const io = map[code] ?? 'Other'
	return ioError(io, `I/O error: ${io}${err?.message ? ` (${err.message})` : ''}`)
}
