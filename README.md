# lnsocket

Talk to Lightning Network nodes from JavaScript: the BOLT 8 Noise handshake,
encrypted BOLT 1 messages, and Core Lightning [commando][commando] RPC.

Pure JS, in Node and the browser. There is no wasm or native code, and the
crypto comes from the audited [`@noble`][noble] libraries. The design follows
[lnsocket-rs][rs].

    $ npm install lnsocket

## Commando RPC

```js
import { LNSocket, CommandoClient, generateSecretKey } from 'lnsocket'

const sock = await LNSocket.connectAndInit(generateSecretKey(), nodeId, 'ln.example.com:9735')
const commando = CommandoClient.spawn(sock, rune)

const info = await commando.call('getinfo')
const funds = await commando.call('listfunds', {}, { timeout: 5000 })
commando.close()
```

`CommandoClient` runs one read loop that owns the socket and matches replies to
calls by commando request id, so many calls can share one connection at
once, and replies that come back out of order or in chunks still reach the
right call. If the
connection drops it reconnects with exponential backoff and resends the calls
that were in flight.

Client defaults, all overridable in `spawn(sock, rune, config)`:

| option      | default                                                     |
| ----------- | ----------------------------------------------------------- |
| `timeout`   | `30000` ms per call (`null` for none)                       |
| `reconnect` | `{ maxAttempts: 10, baseBackoff: 200, maxBackoff: 5000 }`, or `false` |
| `retries`   | `3` resends of a call after its connection drops            |

Per call, `call(method, params, opts)` takes `timeout`, `retries`, `rune` and
`filter`.

A resend can run a call twice on the node. Pass `{ retries: 0 }` for anything
that isn't safe to repeat, like `pay`; such a call fails with a `BrokenPipe`
error saying it may or may not have run.

## Lightning socket

```js
import { LNSocket, Ping, Pong } from 'lnsocket'

const sock = await LNSocket.connectAndInit(ourKey, nodeId, 'node.example.com:9735')
await sock.write(new Ping({ ponglen: 4, byteslen: 8 }))
const msg = await sock.read() // a Pong, Init, ErrorMessage, ..., or UnknownMessage
sock.close()
```

`LNSocket.connect` does only the handshake, and `connectAndInit` also does the
`init` exchange. `readCustom(handler)` decodes your own message types, and
`writeRaw`/`readRaw` work with serialized bytes. Keys can be `Uint8Array`s or
hex strings. `LNSocket` itself never retries or sends keepalives; reconnecting
is `CommandoClient`'s job.

## Addresses

| address                          | transport                                   |
| -------------------------------- | ------------------------------------------- |
| `host[:port]`, `[::1]:port`      | TCP (Node)                                  |
| `<v3>.onion[:port]`              | TCP through Tor's SOCKS5 proxy (Node)       |
| `ws://host:port`, `wss://...`    | WebSocket to a ws→tcp proxy (browsers, Node 22+) |

The port defaults to 9735. Tor uses `127.0.0.1:9050` unless you pass
`{ tor: { host, port } }`. Browsers can't open TCP sockets, so a web page needs
a WebSocket proxy in front of the node.

## Errors

Every error is an `LNSocketError`. Branch on `err.kind` rather than the
message text:

- `Io`, with `err.io` set to `'TimedOut'`, `'BrokenPipe'` or `'ConnectionRefused'`
- `Rpc`, an `RpcError` carrying `code` and `rpcMessage`
- `Dns`
- `Json`
- `Decode`
- `Lightning` (handshake or MAC failures)
- `FirstMessageNotInit`
- `AddrParse`
- `ProxyConnection`
- `NotConnected`

## The 0.3 API still works

Code written against the old emscripten build keeps working without changes:

```js
const LNSocket = require('lnsocket')

const ln = await LNSocket()
ln.genkey()
await ln.connect_and_init(nodeId, 'ws://proxy:8324') // or host[:port] in Node
const res = await ln.rpc({ method: 'getinfo', rune }) // { result } or { error }
ln.destroy()
```

The same goes for `<script src="dist/js/lnsocket.js">` and `lnsocket_init()`,
along with the byte-level methods (`write`, `read`, `recv`, `make_commando_msg`,
`encrypt`, ...). `rpc()` now multiplexes like `CommandoClient`: each call
gets its own commando request id, so many can be in flight on one
connection, and each reply reaches its own call. It still returns the raw
`{ result }` or `{ error }` JSON and never resends. In CommonJS the new API hangs off the same export
(`require('lnsocket').CommandoClient`).

## Development

    $ npm test          # BOLT 8 vectors, a fake CLN node, the old API, both builds
    $ npm run test:live # against ln.damus.io

`npm run build` regenerates `dist/` (the CommonJS build and the browser
`<script>` build) with esbuild.

## License

MIT

[commando]: https://docs.corelightning.org/reference/commando
[noble]: https://paulmillr.com/noble/
[rs]: https://github.com/jb55/lnsocket-rs
