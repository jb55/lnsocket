// Address parsing, the counterpart of lnsocket-rs's socket_addr. One string
// picks the transport:
//
//   ws://host:port, wss://host/path    WebSocket (a ws->tcp proxy, or browsers)
//   <56 base32 chars>.onion[:port]     TCP through a Tor SOCKS5 proxy
//   host[:port], 1.2.3.4[:port]        plain TCP
//   [::1][:port], ::1                  plain TCP over IPv6
//
// The port defaults to 9735, as in the C lnsocket JS API.

import { LNSocketError } from './errors.js'

export const DEFAULT_PORT = 9735

const addrError = (why) => new LNSocketError('AddrParse', `Address parse error: ${why}`, { reason: why })

function parsePort(s) {
	if (!/^\d{1,5}$/.test(s) || +s > 65535) throw addrError('InvalidPort')
	return +s
}

export function parseAddress(addr) {
	if (typeof addr !== 'string' || addr.length === 0) throw addrError('InvalidInput')

	if (/^wss?:\/\//i.test(addr)) return { kind: 'ws', url: addr }

	let host, port = DEFAULT_PORT
	if (addr.startsWith('[')) {
		const end = addr.indexOf(']')
		if (end < 0) throw addrError('InvalidInput')
		host = addr.slice(1, end)
		const rest = addr.slice(end + 1)
		if (rest) {
			if (!rest.startsWith(':')) throw addrError('InvalidInput')
			port = parsePort(rest.slice(1))
		}
	} else if (addr.indexOf(':') !== addr.lastIndexOf(':')) {
		host = addr // bare IPv6, no port
	} else {
		const i = addr.indexOf(':')
		host = i < 0 ? addr : addr.slice(0, i)
		if (i >= 0) port = parsePort(addr.slice(i + 1))
	}
	if (!host) throw addrError('InvalidInput')

	if (host.toLowerCase().endsWith('.onion')) {
		if (!/^[a-z2-7]{56}\.onion$/i.test(host)) throw addrError('InvalidOnionV3')
		return { kind: 'onion', host, port }
	}
	return { kind: 'tcp', host, port }
}
