var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __esm = (fn, res) => function __init() {
  return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod2, isNodeMode, target) => (target = mod2 != null ? __create(__getProtoOf(mod2)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod2 || !mod2.__esModule ? __defProp(target, "default", { value: mod2, enumerable: true }) : target,
  mod2
));
var __toCommonJS = (mod2) => __copyProps(__defProp({}, "__esModule", { value: true }), mod2);

// src/errors.js
function toIoError(err) {
  if (err instanceof LNSocketError) return err;
  const code = err?.code;
  if (code === "ENOTFOUND" || code === "EAI_AGAIN")
    return new LNSocketError("Dns", "Failed to resolve hostname", { cause: err });
  const map = {
    ECONNREFUSED: "ConnectionRefused",
    ECONNRESET: "ConnectionReset",
    EPIPE: "BrokenPipe",
    ETIMEDOUT: "TimedOut",
    EHOSTUNREACH: "HostUnreachable",
    ENETUNREACH: "NetworkUnreachable"
  };
  const io = map[code] ?? "Other";
  return ioError(io, `I/O error: ${io}${err?.message ? ` (${err.message})` : ""}`);
}
var LNSocketError, RpcError, ioError, decodeError, lightningError, brokenPipe, timedOut;
var init_errors = __esm({
  "src/errors.js"() {
    LNSocketError = class extends Error {
      constructor(kind, message, extra = {}) {
        super(message ?? kind);
        this.name = "LNSocketError";
        this.kind = kind;
        Object.assign(this, extra);
      }
    };
    RpcError = class extends LNSocketError {
      constructor(code, message, data) {
        super("Rpc", `commando rpc error ${code}: ${message}`, { code, rpcMessage: message });
        this.name = "RpcError";
        if (data !== void 0) this.data = data;
      }
    };
    ioError = (io, message) => new LNSocketError("Io", message ?? `I/O error: ${io}`, { io });
    decodeError = (decode, message) => new LNSocketError("Decode", message ?? `decoding error: ${decode}`, { decode });
    lightningError = (message) => new LNSocketError("Lightning", message);
    brokenPipe = (message) => ioError("BrokenPipe", message);
    timedOut = (message) => ioError("TimedOut", message);
  }
});

// src/bytes.js
function hexToBytes(hex) {
  if (hex instanceof Uint8Array) return hex;
  if (typeof hex !== "string" || hex.length % 2 !== 0 || /[^0-9a-fA-F]/.test(hex))
    throw new TypeError("expected an even-length hex string");
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}
function bytesToHex(bytes) {
  let s = "";
  for (const b of bytes) s += b.toString(16).padStart(2, "0");
  return s;
}
function concatBytes(...arrays) {
  let len = 0;
  for (const a of arrays) len += a.length;
  const out = new Uint8Array(len);
  let off = 0;
  for (const a of arrays) {
    out.set(a, off);
    off += a.length;
  }
  return out;
}
function utf8Decode(bytes) {
  try {
    return dec.decode(bytes);
  } catch {
    throw decodeError("InvalidValue", "invalid utf-8");
  }
}
var enc, dec, utf8Encode, Writer, Reader;
var init_bytes = __esm({
  "src/bytes.js"() {
    init_errors();
    enc = new TextEncoder();
    dec = new TextDecoder("utf-8", { fatal: true });
    utf8Encode = (s) => enc.encode(s);
    Writer = class {
      constructor() {
        this.parts = [];
      }
      u8(v) {
        this.parts.push(Uint8Array.of(v & 255));
        return this;
      }
      u16(v) {
        this.parts.push(Uint8Array.of(v >> 8 & 255, v & 255));
        return this;
      }
      u64(v) {
        const b = new Uint8Array(8);
        new DataView(b.buffer).setBigUint64(0, BigInt(v));
        this.parts.push(b);
        return this;
      }
      bytes(b) {
        this.parts.push(b);
        return this;
      }
      // u16 length-prefixed bytes, the wire's Vec<u8>
      varBytes(b) {
        return this.u16(b.length).bytes(b);
      }
      finish() {
        return concatBytes(...this.parts);
      }
    };
    Reader = class {
      constructor(buf) {
        this.buf = buf;
        this.pos = 0;
      }
      remaining() {
        return this.buf.length - this.pos;
      }
      take(n) {
        if (this.remaining() < n) throw decodeError("ShortRead");
        const out = this.buf.subarray(this.pos, this.pos + n);
        this.pos += n;
        return out;
      }
      u8() {
        return this.take(1)[0];
      }
      u16() {
        const b = this.take(2);
        return b[0] << 8 | b[1];
      }
      // u64 as a JS number. Commando request ids are ours and stay far below 2^53.
      u64() {
        const b = this.take(8);
        return Number(new DataView(b.buffer, b.byteOffset, 8).getBigUint64(0));
      }
      varBytes() {
        return this.take(this.u16());
      }
      rest() {
        return this.take(this.remaining());
      }
    };
  }
});

// src/addr.js
function parsePort(s) {
  if (!/^\d{1,5}$/.test(s) || +s > 65535) throw addrError("InvalidPort");
  return +s;
}
function parseAddress(addr) {
  if (typeof addr !== "string" || addr.length === 0) throw addrError("InvalidInput");
  if (/^wss?:\/\//i.test(addr)) return { kind: "ws", url: addr };
  let host, port = DEFAULT_PORT;
  if (addr.startsWith("[")) {
    const end = addr.indexOf("]");
    if (end < 0) throw addrError("InvalidInput");
    host = addr.slice(1, end);
    const rest = addr.slice(end + 1);
    if (rest) {
      if (!rest.startsWith(":")) throw addrError("InvalidInput");
      port = parsePort(rest.slice(1));
    }
  } else if (addr.indexOf(":") !== addr.lastIndexOf(":")) {
    host = addr;
  } else {
    const i = addr.indexOf(":");
    host = i < 0 ? addr : addr.slice(0, i);
    if (i >= 0) port = parsePort(addr.slice(i + 1));
  }
  if (!host) throw addrError("InvalidInput");
  if (host.toLowerCase().endsWith(".onion")) {
    if (!/^[a-z2-7]{56}\.onion$/i.test(host)) throw addrError("InvalidOnionV3");
    return { kind: "onion", host, port };
  }
  return { kind: "tcp", host, port };
}
var DEFAULT_PORT, addrError;
var init_addr = __esm({
  "src/addr.js"() {
    init_errors();
    DEFAULT_PORT = 9735;
    addrError = (why) => new LNSocketError("AddrParse", `Address parse error: ${why}`, { reason: why });
  }
});

// src/transport.js
function withTimeout(promise, ms, onTimeout) {
  if (!ms) return promise;
  let timer;
  const t = new Promise((_, reject) => {
    timer = setTimeout(() => {
      onTimeout?.();
      reject(timedOut("connection timed out"));
    }, ms);
  });
  return Promise.race([promise, t]).finally(() => clearTimeout(timer));
}
async function loadNet() {
  try {
    return await import("node:net");
  } catch {
    throw new LNSocketError(
      "NotConnected",
      "TCP connections need Node.js; in a browser connect to a ws:// or wss:// proxy"
    );
  }
}
async function tcpConnect(host, port, timeout) {
  const net = await loadNet();
  const socket = net.connect({ host, port });
  socket.setNoDelay(true);
  const t = new NodeTransport(socket);
  const connected = new Promise((resolve, reject) => {
    socket.once("connect", resolve);
    socket.once("error", (e) => reject(toIoError(e)));
  });
  await withTimeout(connected, timeout, () => socket.destroy());
  return t;
}
async function socks5Connect({ host: proxyHost, port: proxyPort }, host, port, timeout) {
  let t;
  try {
    t = await tcpConnect(proxyHost, proxyPort, timeout);
  } catch (e) {
    throw new LNSocketError("ProxyConnection", `TOR connection error: ${e.message}`, { cause: e });
  }
  const fail = (why) => {
    t.close();
    return new LNSocketError("ProxyConnection", `TOR connection error: ${why}`);
  };
  const handshake = async () => {
    await t.write(Uint8Array.of(5, 1, 0));
    const hello = await t.readExact(2);
    if (hello[0] !== 5 || hello[1] !== 0) throw fail("proxy refused no-auth");
    const name = new TextEncoder().encode(host);
    if (name.length > 255) throw fail("hostname too long");
    await t.write(Uint8Array.of(5, 1, 0, 3, name.length, ...name, port >> 8, port & 255));
    const head = await t.readExact(4);
    if (head[1] !== 0) throw fail(`proxy reply ${head[1]}`);
    const atyp = head[3];
    const addrLen = atyp === 1 ? 4 : atyp === 4 ? 16 : atyp === 3 ? (await t.readExact(1))[0] : -1;
    if (addrLen < 0) throw fail("bad address type in proxy reply");
    await t.readExact(addrLen + 2);
  };
  try {
    await withTimeout(handshake(), timeout, () => t.close());
  } catch (e) {
    if (e.kind === "ProxyConnection" || e.kind === "Io" && e.io === "TimedOut") throw e;
    throw new LNSocketError("ProxyConnection", `TOR connection error: ${e.message}`, { cause: e });
  }
  return t;
}
async function wsConnect(url, timeout) {
  const WS = globalThis.WebSocket;
  if (!WS) throw new LNSocketError("NotConnected", "no WebSocket implementation available");
  const ws = new WS(url);
  const t = new WebSocketTransport(ws);
  const open = new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("close", () => reject(brokenPipe("websocket closed before open")), { once: true });
  });
  await withTimeout(open, timeout, () => t.close());
  return t;
}
function openTransport(parsed, { tor, timeout } = {}) {
  switch (parsed.kind) {
    case "ws":
      return wsConnect(parsed.url, timeout);
    case "onion":
      return socks5Connect(tor ?? DEFAULT_TOR, parsed.host, parsed.port, timeout);
    case "tcp":
      return tcpConnect(parsed.host, parsed.port, timeout);
  }
  throw new Error(`unknown address kind ${parsed.kind}`);
}
var ByteStream, NodeTransport, WebSocketTransport, DEFAULT_TOR;
var init_transport = __esm({
  "src/transport.js"() {
    init_bytes();
    init_errors();
    ByteStream = class {
      #chunks = [];
      #buffered = 0;
      #waiter = null;
      // { n, resolve, reject }
      #error = null;
      #onEnd;
      // resolves (never rejects) once the stream has ended
      whenEnded = new Promise((resolve) => {
        this.#onEnd = resolve;
      });
      get ended() {
        return this.#error !== null;
      }
      push(chunk) {
        if (this.#error || chunk.length === 0) return;
        this.#chunks.push(chunk);
        this.#buffered += chunk.length;
        this.#wake();
      }
      // End the stream. Pending and future reads fail with `err`; bytes already
      // buffered can still be read.
      end(err = ioError("UnexpectedEof", "connection closed")) {
        if (this.#error) return;
        this.#error = err;
        this.#onEnd();
        this.#wake();
      }
      readExact(n) {
        if (this.#waiter) return Promise.reject(new Error("ByteStream: concurrent reads"));
        if (this.#buffered >= n) return Promise.resolve(this.#take(n));
        if (this.#error) return Promise.reject(this.#error);
        return new Promise((resolve, reject) => {
          this.#waiter = { n, resolve, reject };
        });
      }
      #wake() {
        const w = this.#waiter;
        if (!w) return;
        if (this.#buffered >= w.n) {
          this.#waiter = null;
          w.resolve(this.#take(w.n));
        } else if (this.#error) {
          this.#waiter = null;
          w.reject(this.#error);
        }
      }
      #take(n) {
        const out = [];
        let need = n;
        while (need > 0) {
          const c = this.#chunks[0];
          if (c.length <= need) {
            out.push(c);
            this.#chunks.shift();
            need -= c.length;
          } else {
            out.push(c.subarray(0, need));
            this.#chunks[0] = c.subarray(need);
            need = 0;
          }
        }
        this.#buffered -= n;
        return out.length === 1 ? out[0] : concatBytes(...out);
      }
    };
    NodeTransport = class {
      constructor(socket) {
        this.socket = socket;
        this.stream = new ByteStream();
        socket.on("data", (d) => this.stream.push(new Uint8Array(d.buffer, d.byteOffset, d.length)));
        socket.on("error", (e) => this.stream.end(toIoError(e)));
        socket.on("close", () => this.stream.end(brokenPipe("connection closed")));
      }
      get closed() {
        return this.stream.ended;
      }
      readExact(n) {
        return this.stream.readExact(n);
      }
      write(bytes) {
        if (this.socket.destroyed || this.socket.writableEnded)
          return Promise.reject(brokenPipe("write on closed connection"));
        return new Promise((resolve, reject) => {
          this.socket.write(bytes, (err) => err ? reject(toIoError(err)) : resolve());
        });
      }
      close() {
        this.stream.end(brokenPipe("connection closed"));
        this.socket.destroy();
      }
    };
    WebSocketTransport = class {
      constructor(ws) {
        this.ws = ws;
        this.stream = new ByteStream();
        ws.binaryType = "arraybuffer";
        ws.addEventListener("message", (ev) => {
          if (ev.data instanceof ArrayBuffer) this.stream.push(new Uint8Array(ev.data));
        });
        ws.addEventListener("close", () => this.stream.end(brokenPipe("websocket closed")));
        ws.addEventListener("error", () => this.stream.end(brokenPipe("websocket error")));
      }
      get closed() {
        return this.stream.ended;
      }
      readExact(n) {
        return this.stream.readExact(n);
      }
      write(bytes) {
        if (this.ws.readyState !== 1) return Promise.reject(brokenPipe("write on closed websocket"));
        this.ws.send(bytes);
        return Promise.resolve();
      }
      close() {
        this.stream.end(brokenPipe("connection closed"));
        try {
          this.ws.close();
        } catch {
        }
      }
    };
    DEFAULT_TOR = Object.freeze({ host: "127.0.0.1", port: 9050 });
  }
});

// node_modules/@noble/hashes/_u64.js
function setU64FromNum(view, byteOffset, n, isLE2) {
  const h = fromNumH(n);
  const l = fromNumL(n);
  view.setUint32(byteOffset, isLE2 ? l : h, isLE2);
  view.setUint32(byteOffset + 4, isLE2 ? h : l, isLE2);
}
var fromNumH, fromNumL;
var init_u64 = __esm({
  "node_modules/@noble/hashes/_u64.js"() {
    fromNumH = (n) => n / 2 ** 32 | 0;
    fromNumL = (n) => n >>> 0;
  }
});

// node_modules/@noble/hashes/utils.js
function isBytes(a) {
  return a instanceof Uint8Array || ArrayBuffer.isView(a) && a.constructor.name === "Uint8Array" && "BYTES_PER_ELEMENT" in a && a.BYTES_PER_ELEMENT === 1;
}
function anumber(n, title = "") {
  if (typeof n !== "number")
    throw new TypeError(atitle(title) + "expected number, got " + typeof n);
  if (!Number.isSafeInteger(n) || n < 0)
    throw new RangeError(atitle(title) + "expected integer >= 0, got " + n);
  return n;
}
function _checkOutputLength(length, title = "outputLen") {
  anumber(length, title);
  if (length >= 2 ** 29)
    throw new RangeError(atitle(title) + "expected fewer than 2^29 bytes");
  return length;
}
function abool(value, title = "") {
  if (typeof value !== "boolean")
    throw new TypeError(atitle(title) + "expected boolean, got type=" + typeof value);
  return value;
}
function abytes(value, length, title = "") {
  if (isBytes(value) && (length === void 0 || value.length === length))
    return value;
  if (length !== void 0)
    anumber(length, "length");
  const bytes = isBytes(value);
  const ofLen = length !== void 0 ? ` of length ${length}` : "";
  const got = bytes ? `length=${value.length}` : `type=${typeof value}`;
  const message = atitle(title) + "expected Uint8Array" + ofLen + ", got " + got;
  if (!bytes)
    throw new TypeError(message);
  throw new RangeError(message);
}
function ahash(h) {
  if (typeof h !== "function" || typeof h.create !== "function")
    throw new TypeError("expected hash wrapped by utils.createHasher");
  if (Object.prototype.hasOwnProperty.call(h, "tupleMode") && h.tupleMode)
    throw new TypeError("expected a byte-stream hash");
  anumber(h.outputLen);
  anumber(h.blockLen);
  if (h.outputLen < 1 || h.blockLen < 1)
    throw new Error("hash blockLen / outputLen must be >= 1");
}
function aexists(instance, checkFinished = true) {
  if (checkFinished !== true && checkFinished !== false)
    throw new TypeError('"checkFinished" expected boolean, got type=' + typeof checkFinished);
  if (instance.destroyed)
    throw new Error("hash was destroyed");
  if (checkFinished && instance.finished)
    throw new Error("digest() was already called");
}
function aoutput(out, instance) {
  abytes(out, void 0, "output");
  const min = instance.outputLen;
  if (!(out.length >= min)) {
    throw new RangeError('"output" expected length >= ' + min);
  }
}
function clean(...arrays) {
  for (let i = 0; i < arrays.length; i++) {
    arrays[i].fill(0);
  }
}
function createView(arr) {
  return new DataView(arr.buffer, arr.byteOffset, arr.byteLength);
}
function bytesToHex2(bytes) {
  abytes(bytes);
  if (hasHexBuiltin)
    return bytes.toHex();
  const batch = [];
  let hex = "";
  for (const byte of bytes) {
    batch.push(hexes[byte]);
    if (batch.length === 4096) {
      hex += batch.join("");
      batch.length = 0;
    }
  }
  return hex + batch.join("");
}
function asciiToBase16(ch) {
  return ch >= 48 && ch <= 57 ? ch - 48 : ch >= 65 && ch <= 70 ? ch - (65 - 10) : ch >= 97 && ch <= 102 ? ch - (97 - 10) : void 0;
}
function hexToBytes2(hex) {
  if (typeof hex !== "string")
    throw new TypeError("hex string expected, got " + typeof hex);
  if (hasHexBuiltin) {
    try {
      return Uint8Array.fromHex(hex);
    } catch (error) {
      if (error instanceof SyntaxError)
        throw new RangeError(error.message);
      throw error;
    }
  }
  const hl = hex.length;
  const al = hl / 2;
  if (hl % 2)
    throw new RangeError("hex string expected, got unpadded hex of length " + hl);
  const array = new Uint8Array(al);
  for (let ai = 0, hi = 0; ai < al; ai++, hi += 2) {
    const n1 = asciiToBase16(hex.charCodeAt(hi));
    const n2 = asciiToBase16(hex.charCodeAt(hi + 1));
    if (n1 === void 0 || n2 === void 0) {
      const char = hex[hi] + hex[hi + 1];
      throw new RangeError('hex string expected, got non-hex character "' + char + '" at index ' + hi);
    }
    array[ai] = n1 * 16 + n2;
  }
  return array;
}
function concatBytes2(...arrays) {
  let sum = 0;
  for (let i = 0; i < arrays.length; i++) {
    const a = arrays[i];
    abytes(a);
    sum += a.length;
  }
  const res = new Uint8Array(sum);
  for (let i = 0, pad = 0; i < arrays.length; i++) {
    const a = arrays[i];
    res.set(a, pad);
    pad += a.length;
  }
  return res;
}
function _hashOnce(hash, message) {
  try {
    _checkOutputLength(hash.outputLen);
    return hash.update(message).digest();
  } catch (error) {
    hash.destroy();
    throw error;
  }
}
function _digestOutput(hash) {
  let out;
  try {
    out = new Uint8Array(_checkOutputLength(hash.outputLen));
    hash.digestInto(out);
    return out;
  } catch (error) {
    if (out)
      clean(out);
    hash.destroy();
    throw error;
  }
}
function _wrapShortHash(stateful, maxLen, direct, onlyDefaultOpts = false) {
  const U8_PROTOTYPE = Uint8Array.prototype;
  const GET_PROTOTYPE = Object.getPrototypeOf;
  const IS_VIEW = ArrayBuffer.isView;
  const HAS_OWN = Object.prototype.hasOwnProperty;
  const GET_TAG = Object.getOwnPropertyDescriptor(GET_PROTOTYPE(U8_PROTOTYPE), Symbol.toStringTag).get;
  const oneShot = (msg, opts) => (
    // These intrinsic checks cannot invoke input-controlled code: Proxies fail isView before
    // getPrototypeOf, while subclasses, Buffer, cross-realm views, and forged metadata stay on the
    // stateful path. Passing all checks guarantees a plain Uint8Array, so abytes(msg) is skipped.
    onlyDefaultOpts && opts !== void 0 || !IS_VIEW(msg) || GET_PROTOTYPE(msg) !== U8_PROTOTYPE || GET_TAG.call(msg) !== "Uint8Array" || HAS_OWN.call(msg, "length") || HAS_OWN.call(msg, "buffer") || HAS_OWN.call(msg, "byteOffset") || HAS_OWN.call(msg, "byteLength") || msg.length > maxLen ? stateful(msg, opts) : direct(msg, msg.length)
  );
  return Object.freeze(Object.assign(oneShot, stateful));
}
function _initHasher(hashC, hashCons, info) {
  const tmp = hashCons(void 0);
  hashC.outputLen = tmp.outputLen;
  hashC.blockLen = tmp.blockLen;
  hashC.canXOF = tmp.canXOF;
  hashC.create = (opts) => hashCons(opts);
  if (info)
    Object.assign(hashC, info);
  return Object.freeze(hashC);
}
function _createHasher(hashCons, info) {
  const hashC = (msg, opts) => {
    const h = hashCons(opts);
    try {
      return h.update(msg).digest();
    } catch (error) {
      h.destroy();
      throw error;
    }
  };
  return _initHasher(hashC, hashCons, info);
}
function randomBytes(bytesLength = 32) {
  anumber(bytesLength, "bytesLength");
  const cr = typeof globalThis === "object" ? globalThis.crypto : null;
  if (typeof cr?.getRandomValues !== "function")
    throw new Error("crypto.getRandomValues must be defined");
  if (bytesLength > 65536)
    throw new RangeError(`"bytesLength" expected <= 65536, got ${bytesLength}`);
  return cr.getRandomValues(new Uint8Array(bytesLength));
}
var atitle, hasHexBuiltin, hexes, oidNist;
var init_utils = __esm({
  "node_modules/@noble/hashes/utils.js"() {
    atitle = (title) => title ? `"${title}" ` : "";
    hasHexBuiltin = /* @__PURE__ */ (() => (
      // @ts-ignore
      typeof Uint8Array.from([]).toHex === "function" && typeof Uint8Array.fromHex === "function"
    ))();
    hexes = /* @__PURE__ */ Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, "0"));
    oidNist = (suffix) => ({
      // Current NIST hashAlgs suffixes used here fit in one DER subidentifier octet.
      // Larger suffix values would need base-128 OID encoding and a different length byte.
      oid: Uint8Array.from([6, 9, 96, 134, 72, 1, 101, 3, 4, 2, suffix])
    });
  }
});

// node_modules/@noble/hashes/_md.js
function _primeRoots(out, fn, check) {
  let h = 0;
  for (let p = 2, i = 0; i < out.length; p++) {
    let d = 2;
    while (p % d)
      d++;
    if (d === p) {
      const w = fn(p) % 1 * 2 ** 32 | 0;
      out[i++] = w;
      h = (h << 5) - h + w | 0;
    }
  }
  if (h !== check)
    throw new Error("invalid SHA2 constants");
  return out;
}
var HashMD, SHA256_IV;
var init_md = __esm({
  "node_modules/@noble/hashes/_md.js"() {
    init_u64();
    init_utils();
    HashMD = class {
      blockLen;
      outputLen;
      canXOF = false;
      padOffset;
      isLE;
      // For partial updates less than block size
      buffer;
      view;
      finished = false;
      length = 0;
      pos = 0;
      destroyed = false;
      constructor(blockLen, outputLen, padOffset, isLE2) {
        anumber(blockLen, "blockLen");
        anumber(outputLen, "outputLen");
        anumber(padOffset, "padOffset");
        abool(isLE2, "isLE");
        this.blockLen = blockLen;
        this.outputLen = outputLen;
        this.padOffset = padOffset;
        this.isLE = isLE2;
        this.buffer = new Uint8Array(blockLen);
        this.view = createView(this.buffer);
      }
      update(data) {
        aexists(this);
        abytes(data);
        const { view, buffer, blockLen } = this;
        const len = data.length;
        let processed = false;
        for (let pos = 0; pos < len; ) {
          const take = Math.min(blockLen - this.pos, len - pos);
          if (take === blockLen) {
            if (len - pos < 2 * blockLen && data.byteLength - pos >= blockLen) {
              buffer.set(len === blockLen ? data : data.subarray(pos, pos + blockLen));
              this.process(view, 0);
              buffer.fill(0);
              pos += blockLen;
              processed = true;
              continue;
            }
            const dataView = createView(data);
            for (; blockLen <= len - pos; pos += blockLen)
              this.process(dataView, pos);
            processed = true;
            continue;
          }
          buffer.set(pos === 0 && take === len ? data : data.subarray(pos, pos + take), this.pos);
          this.pos += take;
          pos += take;
          if (this.pos === blockLen) {
            this.process(view, 0);
            this.pos = 0;
            processed = true;
          }
        }
        this.length += data.length;
        if (processed)
          this.roundClean();
        return this;
      }
      digestInto(out) {
        aexists(this);
        aoutput(out, this);
        this.finished = true;
        const { buffer, view, blockLen, isLE: isLE2 } = this;
        let { pos } = this;
        buffer[pos++] = 128;
        buffer.fill(0, pos);
        if (this.padOffset > blockLen - pos) {
          this.process(view, 0);
          buffer.fill(0);
        }
        setU64FromNum(view, blockLen - 8, this.length * 8, isLE2);
        this.process(view, 0);
        this.roundClean();
        const len = this.outputLen;
        const outLen = len / 4;
        const state = this.get();
        if (len % 4 || outLen > state.length)
          throw new Error("invalid outputLen");
        for (let i = 0, p = 0; i < outLen; i++, p += 4) {
          const w = state[i];
          if (isLE2) {
            out[p] = w;
            out[p + 1] = w >>> 8;
            out[p + 2] = w >>> 16;
            out[p + 3] = w >>> 24;
          } else {
            out[p] = w >>> 24;
            out[p + 1] = w >>> 16;
            out[p + 2] = w >>> 8;
            out[p + 3] = w;
          }
        }
      }
      digest() {
        const { buffer, outputLen } = this;
        this.digestInto(buffer);
        const res = buffer.slice(0, outputLen);
        this.destroy();
        return res;
      }
      _cloneIntoMeta(to) {
        const { buffer, length, finished, destroyed, pos } = this;
        to.destroyed = destroyed;
        to.finished = finished;
        to.length = length;
        to.pos = pos;
        if (pos)
          to.buffer.set(buffer);
        return to;
      }
      clone() {
        return this._cloneInto();
      }
    };
    SHA256_IV = /* @__PURE__ */ _primeRoots(
      /* @__PURE__ */ new Uint32Array(8),
      Math.sqrt,
      -1516613119
    );
  }
});

// node_modules/@noble/hashes/sha2.js
function setBig32(out, pos, word) {
  out[pos] = word >>> 24;
  out[pos + 1] = word >>> 16;
  out[pos + 2] = word >>> 8;
  out[pos + 3] = word;
}
function sha256Compress(S, W) {
  let A = S[0], B = S[1], C = S[2], D = S[3], E = S[4], F = S[5], G = S[6], H = S[7];
  let T1 = 0, T2 = 0;
  for (let i = 0; i < 64; i += 2) {
    const j = i & 15;
    let w0 = W[j];
    if (i >= 16) {
      const W15 = W[j + 1 & 15], W2 = W[j + 14 & 15];
      w0 = (w0 + ((W15 >>> 7 | W15 << 25) ^ (W15 >>> 18 | W15 << 14) ^ W15 >>> 3) | 0) + (W[j + 9 & 15] + ((W2 >>> 17 | W2 << 15) ^ (W2 >>> 19 | W2 << 13) ^ W2 >>> 10) | 0) | 0;
      W[j] = w0;
    }
    T1 = ((H + SHA256_K[i] | 0) + w0 | 0) + (G ^ E & (F ^ G)) | 0;
    T1 = T1 + ((E >>> 6 | E << 26) ^ (E >>> 11 | E << 21) ^ (E >>> 25 | E << 7)) | 0;
    T2 = ((A >>> 2 | A << 30) ^ (A >>> 13 | A << 19) ^ (A >>> 22 | A << 10)) + (A & B ^ C & (A ^ B)) | 0;
    H = G;
    G = F;
    F = E;
    E = D + T1 | 0;
    D = C;
    C = B;
    B = A;
    A = T1 + T2 | 0;
    const j1 = i + 1 & 15;
    let w1 = W[j1];
    if (i >= 16) {
      const W15 = W[j1 + 1 & 15], W2 = W[j1 + 14 & 15];
      w1 = (w1 + ((W15 >>> 7 | W15 << 25) ^ (W15 >>> 18 | W15 << 14) ^ W15 >>> 3) | 0) + (W[j1 + 9 & 15] + ((W2 >>> 17 | W2 << 15) ^ (W2 >>> 19 | W2 << 13) ^ W2 >>> 10) | 0) | 0;
      W[j1] = w1;
    }
    T1 = ((H + SHA256_K[i + 1] | 0) + w1 | 0) + (G ^ E & (F ^ G)) | 0;
    T1 = T1 + ((E >>> 6 | E << 26) ^ (E >>> 11 | E << 21) ^ (E >>> 25 | E << 7)) | 0;
    T2 = ((A >>> 2 | A << 30) ^ (A >>> 13 | A << 19) ^ (A >>> 22 | A << 10)) + (A & B ^ C & (A ^ B)) | 0;
    H = G;
    G = F;
    F = E;
    E = D + T1 | 0;
    D = C;
    C = B;
    B = A;
    A = T1 + T2 | 0;
  }
  S[0] = A + S[0] | 0;
  S[1] = B + S[1] | 0;
  S[2] = C + S[2] | 0;
  S[3] = D + S[3] | 0;
  S[4] = E + S[4] | 0;
  S[5] = F + S[5] | 0;
  S[6] = G + S[6] | 0;
  S[7] = H + S[7] | 0;
}
function sha256OneShotCore(input, len, IV, outputLen, W, S) {
  S.set(IV);
  for (let start = 0; ; start += 64) {
    const blockLen = Math.min(64, Math.max(0, len - start));
    let pos = 0;
    for (; pos + 4 <= blockLen; pos += 4) {
      const offset = start + pos;
      W[pos >>> 2] = input[offset] << 24 | input[offset + 1] << 16 | input[offset + 2] << 8 | input[offset + 3];
    }
    for (let i = pos >>> 2; i < 16; i++)
      W[i] = 0;
    let word = 0;
    let shift = 24;
    for (; pos < blockLen; pos++, shift -= 8)
      word |= input[start + pos] << shift;
    if (len >= start && blockLen < 64)
      W[pos >>> 2] = word | 128 << shift;
    const last = len - start < 56;
    if (last)
      W[15] = len * 8;
    sha256Compress(S, W);
    if (last)
      break;
  }
  const out = new Uint8Array(outputLen);
  for (let pos = 0; pos < outputLen; pos += 4)
    setBig32(out, pos, S[pos >>> 2]);
  return out;
}
function sha256HashOneShot(input, len, IV, outputLen) {
  const shared = !sha256OneShotBusy;
  const W = shared ? SHA256_W : new Int32Array(16);
  const S = shared ? SHA256_S : new Int32Array(8);
  if (shared)
    sha256OneShotBusy = true;
  try {
    return sha256OneShotCore(input, len, IV, outputLen, W, S);
  } finally {
    for (let i = 0; i < 16; i++)
      W[i] = 0;
    for (let i = 0; i < 8; i++)
      S[i] = 0;
    if (shared)
      sha256OneShotBusy = false;
  }
}
function sha256Wrap(stateful, IV) {
  const outputLen = stateful.outputLen;
  return _wrapShortHash(stateful, 119, (input, len) => sha256HashOneShot(input, len, IV, outputLen));
}
var SHA256_K, SHA256_W, sha256OneShotBusy, SHA256_S, SHA2_32B, _SHA256, sha256;
var init_sha2 = __esm({
  "node_modules/@noble/hashes/sha2.js"() {
    init_md();
    init_utils();
    SHA256_K = /* @__PURE__ */ _primeRoots(
      /* @__PURE__ */ new Int32Array(64),
      Math.cbrt,
      -366505483
    );
    SHA256_W = /* @__PURE__ */ new Int32Array(/* @__PURE__ */ new ArrayBuffer(64));
    sha256OneShotBusy = false;
    SHA256_S = /* @__PURE__ */ new Int32Array(8);
    SHA2_32B = class extends HashMD {
      // Chaining value in one Int32Array(8), updated in place by the shared sha256Compress().
      S;
      constructor(outputLen, IV) {
        super(64, outputLen, 8, false);
        const S = new Int32Array(8);
        S.set(IV);
        this.S = S;
      }
      get() {
        return this.S;
      }
      _cloneInto(to) {
        (to ||= new this.constructor()).S.set(this.S);
        return this._cloneIntoMeta(to);
      }
      process(view, offset) {
        for (let i = 0; i < 16; i++, offset += 4)
          SHA256_W[i] = view.getInt32(offset, false);
        sha256Compress(this.S, SHA256_W);
      }
      roundClean() {
        for (let i = 0; i < 16; i++)
          SHA256_W[i] = 0;
      }
      destroy() {
        this.destroyed = true;
        this.buffer.fill(0);
        for (let i = 0; i < 8; i++)
          this.S[i] = 0;
      }
    };
    _SHA256 = class extends SHA2_32B {
      constructor() {
        super(32, SHA256_IV);
      }
    };
    sha256 = /* @__PURE__ */ sha256Wrap(
      /* @__PURE__ */ _createHasher(() => new _SHA256(), /* @__PURE__ */ oidNist(1)),
      SHA256_IV
    );
  }
});

// node_modules/@noble/curves/utils.js
function aarray(item, title, inner = () => {
}) {
  if (!Array.isArray(item))
    throw new TypeError(`"${title}" expected array, got type=${typeof item}`);
  for (let i = 0; i < item.length; i++)
    inner(item[i], `${title}[${i}]`);
  return item;
}
function astring(value, title = "") {
  if (typeof value !== "string") {
    const prefix = title && `"${title}" `;
    throw new TypeError(prefix + "expected string, got type=" + typeof value);
  }
  return value;
}
function aobject(value, title = "object") {
  if (value === null || typeof value !== "object" || Array.isArray(value) || ArrayBuffer.isView(value) || Object.prototype.toString.call(value) !== "[object Object]")
    throw new TypeError(title === "object" ? "expected valid options object" : `"${title}" expected object, got type=${typeof value}`);
  return value;
}
function _getOwnOption(options, key) {
  const o = options;
  if (hasOwn(o, key))
    return options[key];
  if (!(key in o))
    return void 0;
  for (let p = Object.getPrototypeOf(o); p !== null; p = Object.getPrototypeOf(p)) {
    if (!hasOwn(p, key))
      continue;
    if (p === Object.prototype)
      return void 0;
    throw new TypeError(`param "${String(key)}" is invalid: expected own property`);
  }
  return void 0;
}
function afunction(value, title) {
  if (typeof value !== "function")
    throw new TypeError(`"${title}" is invalid: expected function, got ${typeof value}`);
  return value;
}
function abool2(value, title = "") {
  if (typeof value !== "boolean")
    throw new TypeError(atitle2(title) + "expected boolean, got type=" + typeof value);
  return value;
}
function abignumber(n) {
  if (typeof n === "bigint") {
    if (!isPosBig(n))
      throw new RangeError("positive bigint expected, got " + n);
  } else
    anumber2(n);
  return n;
}
function asafenumber(value, title = "") {
  if (typeof value !== "number") {
    const prefix = title && `"${title}" `;
    throw new TypeError(prefix + "expected number, got type=" + typeof value);
  }
  if (!Number.isSafeInteger(value)) {
    const prefix = title && `"${title}" `;
    throw new RangeError(prefix + "expected safe integer, got " + value);
  }
}
function numberToHexUnpadded(num) {
  const hex = abignumber(num).toString(16);
  return hex.length & 1 ? "0" + hex : hex;
}
function hexToNumber(hex) {
  if (typeof hex !== "string")
    throw new TypeError("hex string expected, got " + typeof hex);
  return hex === "" ? _0n : BigInt("0x" + hex);
}
function bytesToNumberBE(bytes) {
  return hexToNumber(bytesToHex2(bytes));
}
function bytesToNumberLE(bytes) {
  return hexToNumber(bytesToHex2(copyBytes(abytes(bytes)).reverse()));
}
function numberToBytesBE(n, len) {
  anumber(len);
  if (len === 0)
    throw new Error("zero output length is invalid");
  n = abignumber(n);
  const expectedLen = len * 2;
  const hex = n.toString(16);
  if (hex.length > expectedLen)
    throw new RangeError("number is too large");
  return hexToBytes2(hex.padStart(expectedLen, "0"));
}
function numberToBytesLE(n, len) {
  return numberToBytesBE(n, len).reverse();
}
function copyBytes(bytes) {
  return Uint8Array.from(abytes2(bytes));
}
function isPosBig(n) {
  return typeof n === "bigint" && _0n <= n;
}
function inRange(n, min, max) {
  return isPosBig(n) && isPosBig(min) && isPosBig(max) && min <= n && n < max;
}
function aInRange(title, n, min, max) {
  if (!inRange(n, min, max))
    throw new RangeError("expected valid " + title + ": " + min + " <= n < " + max + ", got " + n);
}
function bitLen(n) {
  if (n < _0n)
    throw new Error("expected non-negative bigint, got " + n);
  return n === _0n ? 0 : n.toString(2).length;
}
function createHmacDrbg(hashLen, qByteLen, hmacFn) {
  anumber(hashLen, "hashLen");
  anumber(qByteLen, "qByteLen");
  if (typeof hmacFn !== "function")
    throw new TypeError("hmacFn must be a function");
  const u8n = (len) => new Uint8Array(len);
  const NULL = Uint8Array.of();
  const byte0 = Uint8Array.of(0);
  const byte1 = Uint8Array.of(1);
  const _maxDrbgIters = 1e3;
  let v = u8n(hashLen);
  let k = u8n(hashLen);
  let i = 0;
  const reset = () => {
    v.fill(1);
    k.fill(0);
    i = 0;
  };
  const h = (...msgs) => hmacFn(k, concatBytes3(v, ...msgs));
  const reseed = (seed = NULL) => {
    k = h(byte0, seed);
    v = h();
    if (seed.length === 0)
      return;
    k = h(byte1, seed);
    v = h();
  };
  const gen = () => {
    if (i++ >= _maxDrbgIters)
      throw new Error("drbg: tried max amount of iterations");
    let len = 0;
    const out = [];
    while (len < qByteLen) {
      v = h();
      const sl = v.slice();
      out.push(sl);
      len += v.length;
    }
    return concatBytes3(...out);
  };
  const genUntil = (seed, pred) => {
    reset();
    reseed(seed);
    let res = void 0;
    while ((res = pred(gen())) === void 0)
      reseed();
    reset();
    return res;
  };
  return genUntil;
}
function validateObject(object, fields = {}, optFields = {}, title = "object") {
  aobject(object, title);
  aobject(fields, "fields");
  aobject(optFields, "optFields");
  function checkField(fieldName, expectedType, isOpt) {
    const label = title === "object" ? `param "${String(fieldName)}"` : `"${title}.${String(fieldName)}"`;
    let val;
    if (!isOpt && expectedType === "function") {
      val = object[fieldName];
    } else {
      try {
        val = _getOwnOption(object, fieldName);
      } catch {
        throw new TypeError(`${label} is invalid: expected own property`);
      }
    }
    if (isOpt && val === void 0)
      return;
    const current = typeof val;
    if (current !== expectedType || val === null)
      throw new TypeError(`${label} is invalid: expected ${expectedType}, got ${current}`);
  }
  const iter = (f, isOpt) => Object.entries(f).forEach(([k, v]) => checkField(k, v, isOpt));
  iter(fields, false);
  iter(optFields, true);
}
var abytes2, anumber2, hasOwn, bytesToHex3, concatBytes3, hexToBytes3, isBytes2, randomBytes2, _0n, _1n, atitle2, bitMask;
var init_utils2 = __esm({
  "node_modules/@noble/curves/utils.js"() {
    init_utils();
    abytes2 = (value, length, title) => abytes(value, length, title);
    anumber2 = anumber;
    hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
    bytesToHex3 = bytesToHex2;
    concatBytes3 = (...arrays) => concatBytes2(...arrays);
    hexToBytes3 = (hex) => hexToBytes2(hex);
    isBytes2 = isBytes;
    randomBytes2 = (bytesLength) => randomBytes(bytesLength);
    _0n = /* @__PURE__ */ BigInt(0);
    _1n = /* @__PURE__ */ BigInt(1);
    atitle2 = (title) => title ? `"${title}" ` : "";
    bitMask = (n) => {
      anumber2(n, "n");
      return (_1n << BigInt(n)) - _1n;
    };
  }
});

// node_modules/@noble/curves/abstract/modular.js
function mod(a, b) {
  if (b <= _0n2)
    throw new Error("mod: expected positive modulus, got " + b);
  const result = a % b;
  return result >= _0n2 ? result : b + result;
}
function pow(num, power, modulo) {
  if (modulo <= _1n2)
    throw new Error("pow: expected modulus > 1, got " + modulo);
  if (typeof power !== "bigint")
    throw new TypeError("invalid exponent: expected bigint, got " + typeof power);
  if (power < _0n2)
    throw new Error("invalid exponent, negatives unsupported");
  if (power === _0n2)
    return _1n2;
  if (power === _1n2)
    return num;
  let d = num % modulo;
  if (d < _0n2)
    d += modulo;
  if (power < POW_WINDOWED_MIN) {
    let p2 = _1n2;
    while (power > _0n2) {
      if (power & _1n2)
        p2 = p2 * d % modulo;
      d = d * d % modulo;
      power >>= _1n2;
    }
    return p2;
  }
  const digits = [];
  while (power > _0n2) {
    digits.push(Number(power & _15n));
    power >>= _4n;
  }
  const table = new Array(16);
  table[0] = _1n2;
  table[1] = d;
  for (let i = 2; i < 16; i++)
    table[i] = table[i - 1] * d % modulo;
  let p = table[digits[digits.length - 1]];
  for (let w = digits.length - 2; w >= 0; w--) {
    p = p * p % modulo;
    p = p * p % modulo;
    p = p * p % modulo;
    p = p * p % modulo;
    const digit = digits[w];
    if (digit !== 0)
      p = p * table[digit] % modulo;
  }
  return p;
}
function pow2(x, power, modulo) {
  if (modulo <= _1n2)
    throw new Error("pow2: expected modulus > 1, got " + modulo);
  if (power < _0n2)
    throw new Error("pow2: expected non-negative exponent, got " + power);
  let res = x;
  while (power-- > _0n2) {
    res *= res;
    res %= modulo;
  }
  return res;
}
function invert(number, modulo) {
  if (number === _0n2)
    throw new Error("invert: expected non-zero number");
  if (modulo <= _1n2)
    throw new Error("invert: expected modulus > 1, got " + modulo);
  let a = mod(number, modulo);
  let b = modulo;
  let x = _0n2, u = _1n2;
  while (a !== _0n2) {
    const q = b / a;
    const r = b - a * q;
    const m = x - u * q;
    b = a, a = r, x = u, u = m;
  }
  const gcd = b;
  if (gcd !== _1n2)
    throw new Error("invert: does not exist");
  return mod(x, modulo);
}
function invertCt(a, prime) {
  if (prime <= _1n2)
    throw new Error("invertCt: expected prime modulus > 1, got " + prime);
  const an = mod(a, prime);
  if (an === _0n2)
    throw new Error("invertCt: expected non-zero number");
  const inverse = pow(an, prime - _2n, prime);
  if (mod(an * inverse, prime) !== _1n2)
    throw new Error("invertCt: does not exist");
  return inverse;
}
function assertIsSquare(Fp, root, n) {
  const F = Fp;
  if (!F.eql(F.sqr(root), n))
    throw new Error("Cannot find square root");
}
function aoddModulus(order, fnName) {
  if ((order & _1n2) === _0n2)
    throw new Error(fnName + ": expected odd modulus, got " + order);
}
function sqrt3mod4(Fp, n) {
  const F = Fp;
  const p1div4 = (F.ORDER + _1n2) / _4n;
  const root = F.pow(n, p1div4);
  assertIsSquare(F, root, n);
  return root;
}
function sqrt5mod8(Fp, n) {
  const F = Fp;
  const p5div8 = (F.ORDER - _5n) / _8n;
  const n2 = F.mul(n, _2n);
  const v = F.pow(n2, p5div8);
  const nv = F.mul(n, v);
  const i = F.mul(F.mul(nv, _2n), v);
  const root = F.mul(nv, F.sub(i, F.ONE));
  assertIsSquare(F, root, n);
  return root;
}
function sqrt9mod16(P) {
  const Fp_ = Field(P);
  const tn = tonelliShanks(P);
  const c1 = tn(Fp_, Fp_.neg(Fp_.ONE));
  const c2 = tn(Fp_, c1);
  const c3 = tn(Fp_, Fp_.neg(c1));
  const c4 = (P + _7n) / _16n;
  return ((Fp, n) => {
    const F = Fp;
    let tv1 = F.pow(n, c4);
    let tv2 = F.mul(tv1, c1);
    const tv3 = F.mul(tv1, c2);
    const tv4 = F.mul(tv1, c3);
    const e1 = F.eql(F.sqr(tv2), n);
    const e2 = F.eql(F.sqr(tv3), n);
    tv1 = F.cmov(tv1, tv2, e1);
    tv2 = F.cmov(tv4, tv3, e2);
    const e3 = F.eql(F.sqr(tv2), n);
    const root = F.cmov(tv1, tv2, e3);
    assertIsSquare(F, root, n);
    return root;
  });
}
function tonelliShanks(P) {
  if (P < _3n)
    throw new Error("sqrt is not defined for small field");
  aoddModulus(P, "tonelliShanks");
  let Q = P - _1n2;
  let S = 0;
  while (Q % _2n === _0n2) {
    Q /= _2n;
    S++;
  }
  let Z = _2n;
  const _Fp = Field(P);
  while (FpLegendre(_Fp, Z) === 1) {
    if (Z++ > 1e3)
      throw new Error("Cannot find square root: probably non-prime P");
  }
  if (S === 1)
    return sqrt3mod4;
  let cc = _Fp.pow(Z, Q);
  const Q1div2 = (Q + _1n2) / _2n;
  return function tonelliSlow(Fp, n) {
    const F = Fp;
    if (F.is0(n))
      return n;
    if (FpLegendre(F, n) !== 1)
      throw new Error("Cannot find square root");
    let M = S;
    let c = F.mul(F.ONE, cc);
    let t = F.pow(n, Q);
    let R = F.pow(n, Q1div2);
    while (!F.eql(t, F.ONE)) {
      if (F.is0(t))
        throw new Error("Cannot find square root: probably non-prime P");
      let i = 1;
      let t_tmp = F.sqr(t);
      while (!F.eql(t_tmp, F.ONE)) {
        i++;
        t_tmp = F.sqr(t_tmp);
        if (i === M)
          throw new Error("Cannot find square root");
      }
      const exponent = _1n2 << BigInt(M - i - 1);
      const b = F.pow(c, exponent);
      M = i;
      c = F.sqr(b);
      t = F.mul(t, c);
      R = F.mul(R, b);
    }
    return R;
  };
}
function FpSqrt(P) {
  aoddModulus(P, "Fp.sqrt");
  if (P % _4n === _3n)
    return sqrt3mod4;
  if (P % _8n === _5n)
    return sqrt5mod8;
  if (P % _16n === _9n)
    return sqrt9mod16(P);
  return tonelliShanks(P);
}
function validateField(field) {
  aobject(field, "field");
  if (typeof field.ORDER !== "bigint")
    throw new TypeError('param "ORDER" is invalid: expected bigint, got ' + typeof field.ORDER);
  asafenumber(field.BYTES, "BYTES");
  asafenumber(field.BITS, "BITS");
  for (const name of FIELD_FIELDS)
    afunction(field[name], "field." + name);
  if (field.BYTES < 1 || field.BITS < 1)
    throw new Error("invalid field: expected BYTES/BITS > 0");
  if (field.ORDER <= _1n2)
    throw new Error("invalid field: expected ORDER > 1, got " + field.ORDER);
  return field;
}
function FpInvertBatch(Fp, nums, passZero = false) {
  validateField(Fp);
  aarray(nums, "nums");
  abool2(passZero, "passZero");
  const F = Fp;
  const inverted = new Array(nums.length).fill(passZero ? F.ZERO : void 0);
  const multipliedAcc = nums.reduce((acc, num, i) => {
    if (F.is0(num))
      return acc;
    inverted[i] = acc;
    return F.mul(acc, num);
  }, F.ONE);
  const invertedAcc = F.inv(multipliedAcc);
  nums.reduceRight((acc, num, i) => {
    if (F.is0(num))
      return acc;
    inverted[i] = F.mul(acc, inverted[i]);
    return F.mul(acc, num);
  }, invertedAcc);
  return inverted;
}
function FpLegendre(Fp, n) {
  validateField(Fp);
  const F = Fp;
  aoddModulus(F.ORDER, "FpLegendre");
  const p1mod2 = (F.ORDER - _1n2) / _2n;
  const powered = F.pow(n, p1mod2);
  const yes = F.eql(powered, F.ONE);
  const zero = F.eql(powered, F.ZERO);
  const no = F.eql(powered, F.neg(F.ONE));
  if (!yes && !zero && !no)
    throw new Error("invalid Legendre symbol result");
  return yes ? 1 : zero ? 0 : -1;
}
function nLength(n, nBitLength) {
  if (nBitLength !== void 0)
    anumber2(nBitLength);
  if (n <= _0n2)
    throw new Error("invalid n length: expected positive n, got " + n);
  if (nBitLength !== void 0 && nBitLength < 1)
    throw new Error("invalid n length: expected positive bit length, got " + nBitLength);
  const bits = bitLen(n);
  if (nBitLength !== void 0 && nBitLength < bits)
    throw new Error(`invalid n length: expected nBitLength (${nBitLength}) >= bitLen(n) (${bits})`);
  const _nBitLength = nBitLength !== void 0 ? nBitLength : bits;
  const nByteLength = Math.ceil(_nBitLength / 8);
  return { nBitLength: _nBitLength, nByteLength };
}
function Field(ORDER, opts = {}) {
  Object.freeze(_Field.prototype);
  return new _Field(ORDER, opts);
}
function getFieldBytesLength(fieldOrder) {
  if (typeof fieldOrder !== "bigint")
    throw new Error("field order must be bigint");
  if (fieldOrder <= _1n2)
    throw new Error("field order must be greater than 1");
  const bitLength = bitLen(fieldOrder - _1n2);
  return Math.ceil(bitLength / 8);
}
function getMinHashLength(fieldOrder) {
  const length = getFieldBytesLength(fieldOrder);
  return length + Math.ceil(length / 2);
}
function mapHashToField(key, fieldOrder, isLE2 = false) {
  abytes2(key);
  abool2(isLE2, "isLE");
  const len = key.length;
  const fieldLen = getFieldBytesLength(fieldOrder);
  const minLen = Math.max(getMinHashLength(fieldOrder), 16);
  if (len < minLen || len > 1024)
    throw new Error("expected " + minLen + "-1024 bytes of input, got " + len);
  const num = isLE2 ? bytesToNumberLE(key) : bytesToNumberBE(key);
  const reduced = mod(num, fieldOrder - _1n2) + _1n2;
  return isLE2 ? numberToBytesLE(reduced, fieldLen) : numberToBytesBE(reduced, fieldLen);
}
var _0n2, _1n2, _2n, _3n, _4n, _5n, _7n, _8n, _9n, _15n, _16n, POW_WINDOWED_MIN, FIELD_FIELDS, FIELD_SQRT, _Field;
var init_modular = __esm({
  "node_modules/@noble/curves/abstract/modular.js"() {
    init_utils2();
    _0n2 = /* @__PURE__ */ BigInt(0);
    _1n2 = /* @__PURE__ */ BigInt(1);
    _2n = /* @__PURE__ */ BigInt(2);
    _3n = /* @__PURE__ */ BigInt(3);
    _4n = /* @__PURE__ */ BigInt(4);
    _5n = /* @__PURE__ */ BigInt(5);
    _7n = /* @__PURE__ */ BigInt(7);
    _8n = /* @__PURE__ */ BigInt(8);
    _9n = /* @__PURE__ */ BigInt(9);
    _15n = /* @__PURE__ */ BigInt(15);
    _16n = /* @__PURE__ */ BigInt(16);
    POW_WINDOWED_MIN = /* @__PURE__ */ BigInt("0x10000000000000000");
    FIELD_FIELDS = [
      "create",
      "isValid",
      "is0",
      "neg",
      "inv",
      "sqrt",
      "sqr",
      "eql",
      "add",
      "sub",
      "mul",
      "pow",
      "div",
      "addN",
      "subN",
      "mulN",
      "sqrN"
    ];
    FIELD_SQRT = /* @__PURE__ */ new WeakMap();
    _Field = class {
      ORDER;
      BITS;
      BYTES;
      isLE;
      ZERO = _0n2;
      ONE = _1n2;
      _lengths;
      _mod;
      constructor(ORDER, opts = {}) {
        if (ORDER <= _1n2)
          throw new Error("invalid field: expected ORDER > 1, got " + ORDER);
        let _nbitLength = void 0;
        this.isLE = false;
        validateObject(opts, {}, {
          BITS: "number",
          sqrt: "function",
          isLE: "boolean",
          allowedLengths: "object",
          modFromBytes: "boolean"
        });
        const BITS = _getOwnOption(opts, "BITS");
        const sqrt = _getOwnOption(opts, "sqrt");
        const isLE2 = _getOwnOption(opts, "isLE");
        const allowedLengths = _getOwnOption(opts, "allowedLengths");
        const modFromBytes = _getOwnOption(opts, "modFromBytes");
        if (typeof BITS === "number")
          _nbitLength = BITS;
        if (typeof sqrt === "function")
          Object.defineProperty(this, "sqrt", { value: sqrt, enumerable: true });
        if (typeof isLE2 === "boolean")
          this.isLE = isLE2;
        if (allowedLengths)
          this._lengths = Object.freeze(allowedLengths.slice());
        if (typeof modFromBytes === "boolean")
          this._mod = modFromBytes;
        const { nBitLength, nByteLength } = nLength(ORDER, _nbitLength);
        if (nByteLength > 2048)
          throw new Error("invalid field: expected ORDER of <= 2048 bytes");
        this.ORDER = ORDER;
        this.BITS = nBitLength;
        this.BYTES = nByteLength;
        Object.freeze(this);
      }
      create(num) {
        return mod(num, this.ORDER);
      }
      isValid(num) {
        if (typeof num !== "bigint")
          throw new TypeError("invalid field element: expected bigint, got " + typeof num);
        return _0n2 <= num && num < this.ORDER;
      }
      is0(num) {
        return num === _0n2;
      }
      // is valid and invertible
      isValidNot0(num) {
        return !this.is0(num) && this.isValid(num);
      }
      isOdd(num) {
        return (num & _1n2) === _1n2;
      }
      neg(num) {
        return mod(-num, this.ORDER);
      }
      eql(lhs, rhs) {
        return lhs === rhs;
      }
      sqr(num) {
        return mod(num * num, this.ORDER);
      }
      add(lhs, rhs) {
        return mod(lhs + rhs, this.ORDER);
      }
      sub(lhs, rhs) {
        return mod(lhs - rhs, this.ORDER);
      }
      mul(lhs, rhs) {
        return mod(lhs * rhs, this.ORDER);
      }
      pow(num, power) {
        return pow(num, power, this.ORDER);
      }
      div(lhs, rhs) {
        return mod(lhs * invert(rhs, this.ORDER), this.ORDER);
      }
      // Same as above, but doesn't normalize
      sqrN(num) {
        return num * num;
      }
      addN(lhs, rhs) {
        return lhs + rhs;
      }
      subN(lhs, rhs) {
        return lhs - rhs;
      }
      mulN(lhs, rhs) {
        return lhs * rhs;
      }
      inv(num) {
        return invert(num, this.ORDER);
      }
      sqrt(num) {
        let sqrt = FIELD_SQRT.get(this);
        if (!sqrt)
          FIELD_SQRT.set(this, sqrt = FpSqrt(this.ORDER));
        return sqrt(this, num);
      }
      toBytes(num) {
        return this.isLE ? numberToBytesLE(num, this.BYTES) : numberToBytesBE(num, this.BYTES);
      }
      fromBytes(bytes, skipValidation = false) {
        abytes2(bytes);
        abool2(skipValidation, "skipValidation");
        const { _lengths: allowedLengths, BYTES, isLE: isLE2, ORDER, _mod: modFromBytes } = this;
        if (allowedLengths) {
          if (bytes.length < 1 || !allowedLengths.includes(bytes.length) || bytes.length > BYTES) {
            throw new Error("Field.fromBytes: expected " + allowedLengths + " bytes, got " + bytes.length);
          }
          const padded = new Uint8Array(BYTES);
          padded.set(bytes, isLE2 ? 0 : padded.length - bytes.length);
          bytes = padded;
        }
        if (bytes.length !== BYTES)
          throw new Error("Field.fromBytes: expected " + BYTES + " bytes, got " + bytes.length);
        let scalar = isLE2 ? bytesToNumberLE(bytes) : bytesToNumberBE(bytes);
        if (modFromBytes)
          scalar = mod(scalar, ORDER);
        if (!skipValidation) {
          if (!this.isValid(scalar))
            throw new Error("invalid field element: outside of range 0..ORDER");
        }
        return scalar;
      }
      // TODO: we don't need it here, move out to separate fn
      invertBatch(lst) {
        return FpInvertBatch(this, lst, true);
      }
      // We can't move this out because Fp6, Fp12 implement it
      // and it's unclear what to return in there.
      cmov(a, b, condition) {
        abool2(condition, "condition");
        return condition ? b : a;
      }
    };
  }
});

// node_modules/@noble/curves/abstract/curve.js
function validatePointCons(Point) {
  const pc = Point;
  if (typeof pc !== "function")
    throw new TypeError('"Point" expected constructor, got type=' + typeof Point);
  afunction(pc.fromAffine, "Point.fromAffine");
  afunction(pc.fromBytes, "Point.fromBytes");
  afunction(pc.fromHex, "Point.fromHex");
  aobject(pc.BASE, "Point.BASE");
  aobject(pc.ZERO, "Point.ZERO");
  validateField(pc.Fp);
  validateField(pc.Fn);
}
function normalizeZ(c, points) {
  validatePointCons(c);
  validateMSMPoints(points, c);
  const invertedZs = FpInvertBatch(c.Fp, points.map((p) => p.Z));
  return points.map((p, i) => c.fromAffine(p.toAffine(invertedZs[i])));
}
function validateW(W, bits, min = 1) {
  anumber2(W, "windowSize");
  if (W < min || W > bits)
    throw new RangeError("invalid window size, expected [" + min + ".." + bits + "], got W=" + W);
}
function validateTableBytes(numPoints, fpBytes) {
  const bytes = numPoints * (4 * fpBytes + 128);
  if (bytes > TABLE_BYTES_MAX)
    throw new RangeError("invalid window size: table would need ~" + Math.ceil(bytes / 2 ** 20) + " MiB, max " + TABLE_BYTES_MAX / 2 ** 20 + " MiB");
}
function probeRandomBytes(randomBytes4, length) {
  if (randomBytes4 === void 0)
    return void 0;
  afunction(randomBytes4, "randomBytes");
  try {
    const probe = randomBytes4(length);
    if (!isBytes2(probe) || probe.length !== length)
      return void 0;
  } catch {
    return void 0;
  }
  return randomBytes4;
}
function validateMSMPoints(points, c) {
  aarray(points, "points");
  points.forEach((p, i) => {
    if (!(p instanceof c))
      throw new Error("invalid point at index " + i);
  });
}
function validateMSMScalars(scalars, field, maxScalar) {
  if (!Array.isArray(scalars))
    throw new Error("array of scalars expected");
  scalars.forEach((s, i) => {
    const ok = maxScalar === void 0 ? field.isValid(s) : isPosBig(s) && s < maxScalar;
    if (!ok)
      throw new Error("invalid scalar at index " + i);
  });
}
function getWindowSize(P) {
  return pointWindowSizes.get(P) || 1;
}
function oddMultiples(p, size) {
  const dbl = p.double();
  const t = [p];
  for (let j = 1; j < size; j++)
    t.push(t[j - 1].add(dbl));
  return t;
}
function wnafDigits(n, W) {
  const size = 2 ** W;
  const half = size / 2;
  const mask = BigInt(size - 1);
  const d = [];
  while (n > _0n3) {
    let w = 0;
    if (n & _1n3) {
      w = Number(n & mask);
      if (w >= half)
        w -= size;
      n -= BigInt(w);
    }
    d.push(w);
    n >>= _1n3;
  }
  return d;
}
function signedWindowDigits(n, W, windows) {
  const size = 2 ** W;
  const half = size / 2;
  const mask = BigInt(size - 1);
  const shiftBy = BigInt(W);
  const d = [];
  for (let w = 0; w < windows; w++) {
    let v = Number(n & mask);
    n >>= shiftBy;
    if (v > half) {
      v -= size;
      n += _1n3;
    }
    d.push(v);
  }
  if (n !== _0n3)
    throw new Error("invalid wnaf");
  return d;
}
function wnafWalk(zero, tables, digits) {
  let max = 0;
  for (const d of digits)
    max = Math.max(max, d.length);
  let acc = zero;
  for (let bit = max - 1; bit >= 0; bit--) {
    if (bit !== max - 1)
      acc = acc.double();
    for (let i = 0; i < digits.length; i++) {
      const w = digits[i][bit];
      if (w) {
        const item = tables[i][Math.abs(w) - 1 >> 1];
        acc = acc.add(w < 0 ? item.negate() : item);
      }
    }
  }
  return acc;
}
function mulAddUnsafe(c, points, scalars, allowOversized = false) {
  validatePointCons(c);
  validateMSMPoints(points, c);
  abool2(allowOversized, "allowOversized");
  validateMSMScalars(scalars, c.Fn, allowOversized ? c.Fn.ORDER ** _4n2 : void 0);
  if (points.length !== scalars.length)
    throw new Error("arrays of points and scalars must have equal length");
  const tables = points.map((p) => oddMultiples(p, 4));
  const digits = scalars.map((n) => wnafDigits(n, 4));
  return wnafWalk(c.ZERO, tables, digits);
}
function createField(order, field, isLE2) {
  if (field) {
    if (field.ORDER !== order)
      throw new Error("Field.ORDER must match order: Fp == p, Fn == n");
    validateField(field);
    return field;
  } else {
    return Field(order, { isLE: isLE2 });
  }
}
function createCurveFields(type, CURVE, curveOpts = {}, FpFnLE) {
  if (type !== "weierstrass" && type !== "edwards")
    throw new Error('expected curve type "weierstrass" or "edwards"');
  if (FpFnLE === void 0)
    FpFnLE = type === "edwards";
  if (!CURVE || typeof CURVE !== "object")
    throw new Error(`expected valid ${type} CURVE object`);
  validateObject(curveOpts);
  const _b = type === "weierstrass" ? "b" : "d";
  const own = {};
  for (const p of ["p", "n", "h", "Gx", "Gy", "a", _b]) {
    const val = _getOwnOption(CURVE, p);
    if (val !== void 0)
      own[p] = val;
  }
  for (const p of ["p", "n", "h"]) {
    const val = own[p];
    if (!(isPosBig(val) && val !== _0n3))
      throw new Error(`CURVE.${p} must be positive bigint`);
  }
  const Fp = createField(own.p, _getOwnOption(curveOpts, "Fp"), FpFnLE);
  const Fn = createField(own.n, _getOwnOption(curveOpts, "Fn"), FpFnLE);
  for (const p of ["Gx", "Gy", "a", _b]) {
    if (!Fp.isValid(own[p]))
      throw new Error(`CURVE.${p} must be valid field element of CURVE.Fp`);
  }
  CURVE = Object.freeze({ ...CURVE, ...own });
  return { CURVE, Fp, Fn };
}
function createKeygen(randomSecretKey, getPublicKey2) {
  return function keygen(seed) {
    const secretKey = randomSecretKey(seed);
    return { secretKey, publicKey: getPublicKey2(secretKey) };
  };
}
var _0n3, _1n3, _4n2, BLIND_BYTES, BLIND_BITS, FW_WINDOW, TABLE_BYTES_MAX, pointWindowSizes, ScalarMultiplier;
var init_curve = __esm({
  "node_modules/@noble/curves/abstract/curve.js"() {
    init_utils2();
    init_modular();
    _0n3 = /* @__PURE__ */ BigInt(0);
    _1n3 = /* @__PURE__ */ BigInt(1);
    _4n2 = /* @__PURE__ */ BigInt(4);
    BLIND_BYTES = 16;
    BLIND_BITS = 128;
    FW_WINDOW = 5;
    TABLE_BYTES_MAX = /* @__PURE__ */ (() => 2 ** 31)();
    pointWindowSizes = /* @__PURE__ */ new WeakMap();
    ScalarMultiplier = class {
      Point;
      BASE;
      ZERO;
      randomBytes;
      wnafPrecomputes = /* @__PURE__ */ new WeakMap();
      baseCanBeBlinded;
      bits;
      // Parametrized with a given Point class (not individual point)
      constructor(Point, randomBytes4) {
        validatePointCons(Point);
        this.randomBytes = probeRandomBytes(randomBytes4, BLIND_BYTES);
        this.Point = Point;
        this.BASE = Point.BASE;
        this.ZERO = Point.ZERO;
        this.bits = Point.Fn.BITS;
      }
      /**
       * Creates a signed fixed-window wNAF precomputation table: for every window w, the
       * multiples `[1..2^(W−1)]⋅2^(w⋅W)⋅P`, flattened. All doublings are baked into the table,
       * so cached multiplication is additions-only. `windows = ceil(bits/W) + 1`: the extra
       * window absorbs the final carry of signed-digit recoding.
       * For a 256-bit curve and W=6, the table is 44⋅32 = 1408 points.
       * @param point - Point instance
       * @param W - window size
       * @param bits - scalar bitlength the table must cover
       */
      buildWnafTable(point, W, bits) {
        const windows = Math.ceil(bits / W) + 1;
        const half = 2 ** (W - 1);
        const comp = [];
        let base = point;
        for (let w = 0; w < windows; w++) {
          let acc = base;
          for (let i = 0; i < half; i++) {
            comp.push(acc);
            acc = acc.add(base);
          }
          base = comp[comp.length - 1].double();
        }
        return { W, bits, windows, comp };
      }
      /**
       * Implements ec multiplication using precomputed signed fixed-window wNAF tables.
       * Constant-time: fixed window count with one table addition per window — zero digits feed
       * the fake accumulator — and no doublings; the lookup scans the whole window slice.
       * Scalar bounds are validated by the public entry points ({@link ScalarMultiplier.mulCT},
       * {@link ScalarMultiplier.mulCTBlinded}, {@link ScalarMultiplier.mulUnsafe});
       * signedWindowDigits throws if `n` exceeds the table.
       * @returns real and fake (for const-time) points
       */
      wnafCachedCT(precomputes, n) {
        const { W, windows, comp } = precomputes;
        const half = 2 ** (W - 1);
        const digits = signedWindowDigits(n, W, windows);
        let p = this.ZERO;
        let f = this.BASE;
        for (let w = 0; w < windows; w++) {
          const digit = digits[w];
          const start = w * half;
          const idx = Math.abs(digit) - 1;
          let sel = comp[start];
          for (let i = 1; i < half; i++)
            sel = i === idx ? comp[start + i] : sel;
          const neg = sel.negate();
          if (digit === 0)
            f = f.add(comp[start]);
          else
            p = p.add(digit < 0 ? neg : sel);
        }
        return { p, f };
      }
      // Cache key is point identity plus (W, bits); at most two entries exist per point (public-width
      // `Fn.BITS` and blinded `Fn.BITS + BLIND_BITS`). Callers must not reuse the same point with
      // incompatible `transform(...)` layouts and expect a separate cache entry.
      getWnafPrecomputes(W, point, bits, transform) {
        let entries = this.wnafPrecomputes.get(point);
        let comp = entries?.find((entry) => entry.W === W && entry.bits === bits);
        if (!comp) {
          comp = this.buildWnafTable(point, W, bits);
          if (typeof transform === "function")
            comp = { ...comp, comp: transform(comp.comp) };
          if (!entries) {
            entries = [];
            this.wnafPrecomputes.set(point, entries);
          }
          entries.push(comp);
        }
        return comp;
      }
      assertPoint(point) {
        if (!(point instanceof this.Point))
          throw new TypeError('"point" expected Point instance, got type=' + typeof point);
      }
      // Shared prologue of the constant-time entry points. Rejects scalar 0: in key/signature-style
      // callers a zero scalar means broken upstream plumbing, and concrete Points already reject it.
      // Uses inRange instead of Fn.isValidNot0: validateField() only certifies the arithmetic subset.
      validateMulInput(point, scalar) {
        this.assertPoint(point);
        if (!inRange(scalar, _1n3, this.Point.Fn.ORDER))
          throw new Error("invalid scalar");
      }
      // Constant-time dispatch shared by mulCT / mulCTBlinded. Un-precomputed points (W===1, e.g.
      // ECDH peer keys) skip building a throwaway cached table in favor of a small fixed-window
      // multiply. `n` must be < 2^bits.
      runCT(point, n, bits, transform) {
        const W = getWindowSize(point);
        if (W === 1)
          return this.fixedWindowCT(point, n, bits);
        return this.wnafCachedCT(this.getWnafPrecomputes(W, point, bits, transform), n);
      }
      mulCT(point, scalar, transform) {
        this.validateMulInput(point, scalar);
        return this.runCT(point, scalar, this.bits, transform);
      }
      mulCTBlinded(point, scalar, transform) {
        this.validateMulInput(point, scalar);
        if (this.randomBytes === void 0)
          throw new Error("randomBytes is required for scalar blinding");
        const bits = this.Point.Fn.BITS + BLIND_BITS;
        const blind = this.randomBytes(BLIND_BYTES);
        if (!isBytes2(blind) || blind.length !== BLIND_BYTES)
          throw new Error("randomBytes returned invalid byte array");
        blind[0] = blind[0] & 63 | 128;
        const n = scalar + bytesToNumberBE(blind) * this.Point.Fn.ORDER;
        return this.runCT(point, n, bits, transform);
      }
      /**
       * Constant-time multiplication `n*point` for an un-precomputed point, via a small fixed window.
       * A cached wNAF table only pays off when reused; a flat 2^FW_WINDOW table (`size-1` adds) is
       * far cheaper to build for a single use. The point-operation sequence is independent of `n`:
       * build the table, then per window exactly FW_WINDOW doublings, a data-oblivious scan over
       * every table entry, and one addition (adds the identity when the window digit is 0 — never
       * skipped).
       *
       * `n` must be `< 2^bits`. Assumes complete addition (adding the identity costs the same as any
       * add), which holds for the Weierstrass/Edwards point types used here. The table is left in
       * projective form (no normalizeZ): normalizing this small a table costs more than the
       * mixed-add savings it would buy for a single multiply.
       * @returns real point `p`; `f` duplicates it only to match {@link wnafCachedCT}'s return shape
       * (this path needs no fake accumulator — its op-count is already scalar-independent).
       */
      fixedWindowCT(point, n, bits) {
        const W = FW_WINDOW;
        const size = 1 << W;
        const mask = bitMask(W);
        const table = new Array(size);
        table[0] = this.ZERO;
        for (let i = 1; i < size; i++)
          table[i] = table[i - 1].add(point);
        const windows = Math.ceil(bits / W);
        let acc = this.ZERO;
        for (let window = windows - 1; window >= 0; window--) {
          if (window !== windows - 1)
            for (let d = 0; d < W; d++)
              acc = acc.double();
          const digit = Number(n >> BigInt(window * W) & mask);
          let sel = table[0];
          for (let i = 1; i < size; i++)
            sel = i === digit ? table[i] : sel;
          acc = acc.add(sel);
        }
        return { p: acc, f: acc };
      }
      shouldBlind(point, cofactor) {
        if (this.randomBytes === void 0)
          return false;
        if (cofactor === _1n3)
          return true;
        if (point !== this.BASE)
          return false;
        if (this.baseCanBeBlinded === void 0)
          this.baseCanBeBlinded = this.mulUnsafe(this.BASE, this.Point.Fn.ORDER).is0();
        return this.baseCanBeBlinded;
      }
      mulSecret(point, scalar, cofactor, transform) {
        return this.shouldBlind(point, cofactor) ? this.mulCTBlinded(point, scalar, transform) : this.mulCT(point, scalar, transform);
      }
      mulUnsafe(point, scalar, transform) {
        this.assertPoint(point);
        if (!isPosBig(scalar))
          throw new Error("invalid scalar");
        const W = getWindowSize(point);
        if (W === 1 || scalar >= this.Point.Fn.ORDER)
          return mulAddUnsafe(this.Point, [point], [scalar], true);
        const precomputes = this.getWnafPrecomputes(W, point, this.bits, transform);
        return this.wnafCachedCT(precomputes, scalar).p;
      }
      // Remembers the window size used for precomputed wNAF multiplication of the given point
      // and drops any previously built tables. Usually only the base point is precomputed.
      // W=1 resets the point to the un-precomputed (table-less) paths.
      // W is additionally capped so tables stay under ~2 GiB ({@link TABLE_BYTES_MAX}).
      setWindowSize(point, W) {
        this.assertPoint(point);
        validateW(W, this.bits);
        const windows = Math.ceil((this.bits + BLIND_BITS) / W) + 1;
        validateTableBytes(windows * 2 ** (W - 1), this.Point.Fp.BYTES);
        pointWindowSizes.set(point, W);
        this.wnafPrecomputes.delete(point);
      }
      // True when a window size is set: tables themselves are built lazily on first multiply.
      hasWindowSize(point) {
        return getWindowSize(point) !== 1;
      }
    };
  }
});

// node_modules/@noble/hashes/hmac.js
var _HMAC, hmac;
var init_hmac = __esm({
  "node_modules/@noble/hashes/hmac.js"() {
    init_utils();
    _HMAC = class {
      oHash;
      iHash;
      blockLen;
      outputLen;
      canXOF = false;
      finished = false;
      destroyed = false;
      constructor(hash, key) {
        ahash(hash);
        abytes(key, void 0, "key");
        this.iHash = hash.create();
        if (typeof this.iHash.update !== "function")
          throw new Error("expected Hash instance");
        this.blockLen = this.iHash.blockLen;
        this.outputLen = this.iHash.outputLen;
        const blockLen = this.blockLen;
        const pad = new Uint8Array(blockLen);
        let hashedKey;
        let oHash;
        try {
          if (key.length > blockLen) {
            const keyHash = hash.create();
            try {
              hashedKey = new Uint8Array(_checkOutputLength(keyHash.outputLen));
              keyHash.update(key).digestInto(hashedKey);
            } finally {
              keyHash.destroy();
            }
          }
          pad.set(hashedKey ?? key);
          for (let i = 0; i < pad.length; i++)
            pad[i] ^= 54;
          this.iHash.update(pad);
          this.oHash = oHash = hash.create();
          for (let i = 0; i < pad.length; i++)
            pad[i] ^= 54 ^ 92;
          oHash.update(pad);
        } catch (error) {
          this.iHash.destroy();
          oHash?.destroy();
          throw error;
        } finally {
          clean(pad);
          if (hashedKey)
            clean(hashedKey);
        }
      }
      update(buf) {
        aexists(this);
        this.iHash.update(buf);
        return this;
      }
      digestInto(out) {
        aexists(this);
        aoutput(out, this);
        this.finished = true;
        const buf = out.subarray(0, this.outputLen);
        this.iHash.digestInto(buf);
        this.oHash.update(buf);
        this.oHash.digestInto(buf);
        this.destroy();
      }
      digest() {
        aexists(this);
        return _digestOutput(this);
      }
      _cloneInto(to) {
        const existing = to;
        to ||= Object.create(Object.getPrototypeOf(this), {});
        const { oHash, iHash, finished, destroyed, blockLen, outputLen, canXOF } = this;
        to = to;
        to.finished = finished;
        to.destroyed = destroyed;
        to.blockLen = blockLen;
        to.outputLen = outputLen;
        to.canXOF = canXOF;
        to.oHash = oHash._cloneInto(existing?.oHash);
        to.iHash = iHash._cloneInto(existing?.iHash);
        return to;
      }
      clone() {
        return this._cloneInto();
      }
      destroy() {
        this.destroyed = true;
        this.oHash.destroy();
        this.iHash.destroy();
      }
    };
    hmac = /* @__PURE__ */ (() => {
      const hmac_ = ((hash, key, message) => _hashOnce(new _HMAC(hash, key), message));
      hmac_.create = (hash, key) => new _HMAC(hash, key);
      return hmac_;
    })();
  }
});

// node_modules/@noble/curves/abstract/der.js
var _0n4, DERErr, _DER, DER;
var init_der = __esm({
  "node_modules/@noble/curves/abstract/der.js"() {
    init_utils2();
    _0n4 = /* @__PURE__ */ BigInt(0);
    DERErr = class extends Error {
      constructor(m = "") {
        super(m);
      }
    };
    _DER = {
      // asn.1 DER encoding utils
      Err: DERErr,
      // Basic building block is TLV (Tag-Length-Value)
      _tlv: {
        encode: (tag, data) => {
          const { Err: E } = _DER;
          asafenumber(tag, "tag");
          if (tag < 0 || tag > 255)
            throw new E("tlv.encode: wrong tag");
          astring(data, "data");
          if (data.length & 1)
            throw new E("tlv.encode: unpadded data");
          const dataLen = data.length / 2;
          const len = numberToHexUnpadded(dataLen);
          if (len.length / 2 & 128)
            throw new E("tlv.encode: long form length too big");
          const lenLen = dataLen > 127 ? numberToHexUnpadded(len.length / 2 | 128) : "";
          const t = numberToHexUnpadded(tag);
          return t + lenLen + len + data;
        },
        // v - value, l - left bytes (unparsed)
        decode(tag, data) {
          const { Err: E } = _DER;
          data = abytes2(data, void 0, "DER data");
          let pos = 0;
          if (tag < 0 || tag > 255)
            throw new E("tlv.decode: wrong tag");
          if (data.length < 2 || data[pos++] !== tag)
            throw new E("tlv.decode: wrong tlv");
          const first = data[pos++];
          const isLong = !!(first & 128);
          let length = 0;
          if (!isLong)
            length = first;
          else {
            const lenLen = first & 127;
            if (!lenLen)
              throw new E("tlv.decode(long): indefinite length not supported");
            if (lenLen > 4)
              throw new E("tlv.decode(long): byte length is too big");
            const lengthBytes = data.subarray(pos, pos + lenLen);
            if (lengthBytes.length !== lenLen)
              throw new E("tlv.decode: length bytes not complete");
            if (lengthBytes[0] === 0)
              throw new E("tlv.decode(long): zero leftmost byte");
            for (const b of lengthBytes)
              length = length << 8 | b;
            pos += lenLen;
            if (length < 128)
              throw new E("tlv.decode(long): not minimal encoding");
          }
          const v = data.subarray(pos, pos + length);
          if (v.length !== length)
            throw new E("tlv.decode: wrong value length");
          return { v, l: data.subarray(pos + length) };
        }
      },
      // https://crypto.stackexchange.com/a/57734 Leftmost bit of first byte is 'negative' flag,
      // since we always use positive integers here. It must always be empty:
      // - add zero byte if exists
      // - if next byte doesn't have a flag, leading zero is not allowed (minimal encoding)
      _int: {
        encode(num) {
          const { Err: E } = _DER;
          abignumber(num);
          if (num < _0n4)
            throw new E("integer: negative integers are not allowed");
          let hex = numberToHexUnpadded(num);
          if (Number.parseInt(hex[0], 16) & 8)
            hex = "00" + hex;
          if (hex.length & 1)
            throw new E("unexpected DER parsing assertion: unpadded hex");
          return hex;
        },
        decode(data) {
          const { Err: E } = _DER;
          if (data.length < 1)
            throw new E("invalid signature integer: empty");
          if (data[0] & 128)
            throw new E("invalid signature integer: negative");
          if (data.length > 1 && data[0] === 0 && !(data[1] & 128))
            throw new E("invalid signature integer: unnecessary leading zero");
          return bytesToNumberBE(data);
        }
      },
      toSig(bytes, maxScalarBytes) {
        const { Err: E, _int: int, _tlv: tlv } = _DER;
        if (maxScalarBytes !== void 0) {
          anumber2(maxScalarBytes, "maxScalarBytes");
          if (maxScalarBytes < 1)
            throw new E("invalid signature: maxScalarBytes must be positive");
        }
        const data = abytes2(bytes, void 0, "signature");
        const { v: seqBytes, l: seqLeftBytes } = tlv.decode(48, data);
        if (seqLeftBytes.length)
          throw new E("invalid signature: left bytes after parsing");
        const { v: rBytes, l: rLeftBytes } = tlv.decode(2, seqBytes);
        const { v: sBytes, l: sLeftBytes } = tlv.decode(2, rLeftBytes);
        if (sLeftBytes.length)
          throw new E("invalid signature: left bytes after parsing");
        if (maxScalarBytes !== void 0 && (rBytes.length > maxScalarBytes || sBytes.length > maxScalarBytes))
          throw new E("invalid signature: integer too large");
        return { r: int.decode(rBytes), s: int.decode(sBytes) };
      },
      hexFromSig(sig) {
        const { _tlv: tlv, _int: int } = _DER;
        validateObject(sig, { r: "bigint", s: "bigint" }, {}, "sig");
        const rs = tlv.encode(2, int.encode(sig.r));
        const ss = tlv.encode(2, int.encode(sig.s));
        const seq = rs + ss;
        return tlv.encode(48, seq);
      }
    };
    DER = /* @__PURE__ */ (() => {
      Object.freeze(_DER._tlv);
      Object.freeze(_DER._int);
      return Object.freeze(_DER);
    })();
  }
});

// node_modules/@noble/curves/abstract/weierstrass.js
function _splitEndoScalar(k, basis, n) {
  aInRange("scalar", k, _0n5, n);
  const [[a1, b1], [a2, b2]] = basis;
  const c1 = divNearest(b2 * k, n);
  const c2 = divNearest(-b1 * k, n);
  let k1 = k - c1 * a1 - c2 * a2;
  let k2 = -c1 * b1 - c2 * b2;
  const k1neg = k1 < _0n5;
  const k2neg = k2 < _0n5;
  if (k1neg)
    k1 = -k1;
  if (k2neg)
    k2 = -k2;
  const MAX_NUM = bitMask(Math.ceil(bitLen(n) / 2)) + _1n4;
  if (k1 < _0n5 || k1 >= MAX_NUM || k2 < _0n5 || k2 >= MAX_NUM) {
    throw new Error("splitScalar (endomorphism): failed for k");
  }
  return { k1neg, k1, k2neg, k2 };
}
function validateSigFormat(format) {
  if (typeof format !== "string")
    throw new TypeError("Signature format must be a string, got type=" + typeof format);
  if (!["compact", "recovered", "der"].includes(format))
    throw new RangeError('Signature format must be "compact", "recovered", or "der"');
  return format;
}
function validateSigOpts(opts, def) {
  validateObject(opts);
  const optsn = {};
  for (let optName of Object.keys(def)) {
    const value = _getOwnOption(opts, optName);
    optsn[optName] = value === void 0 ? def[optName] : value;
  }
  abool2(optsn.lowS, "lowS");
  abool2(optsn.prehash, "prehash");
  if (optsn.format !== void 0)
    validateSigFormat(optsn.format);
  return optsn;
}
function weierstrass(params, extraOpts = {}) {
  const validated = createCurveFields("weierstrass", params, extraOpts);
  const Fp = validated.Fp;
  const Fn = validated.Fn;
  let CURVE = validated.CURVE;
  const { h: cofactor, n: CURVE_ORDER } = CURVE;
  validateObject(extraOpts, {}, {
    allowInfinityPoint: "boolean",
    clearCofactor: "function",
    isTorsionFree: "function",
    fromBytes: "function",
    toBytes: "function",
    endo: "object",
    randomBytes: "function"
  });
  const endoOpts = _getOwnOption(extraOpts, "endo");
  const allowInfinityPoint = _getOwnOption(extraOpts, "allowInfinityPoint");
  const clearCofactor = _getOwnOption(extraOpts, "clearCofactor");
  const isTorsionFree = _getOwnOption(extraOpts, "isTorsionFree");
  const fromBytes = _getOwnOption(extraOpts, "fromBytes");
  const toBytes = _getOwnOption(extraOpts, "toBytes");
  const randomBytes4 = _getOwnOption(extraOpts, "randomBytes") ?? randomBytes2;
  let endo;
  if (endoOpts) {
    const beta = _getOwnOption(endoOpts, "beta");
    const basises = _getOwnOption(endoOpts, "basises");
    if (!Fp.is0(CURVE.a) || typeof beta !== "bigint" || !Array.isArray(basises)) {
      throw new Error('invalid endo: expected "beta": bigint and "basises": array');
    }
    endo = { beta, basises: basises.map((basis) => [...basis]) };
  }
  const lengths = getWLengths(Fp, Fn);
  function assertCompressionIsSupported() {
    if (!Fp.isOdd)
      throw new Error("compression is not supported: Field does not have .isOdd()");
  }
  function pointToBytes(_c, point, isCompressed) {
    if (point.is0()) {
      if (!allowInfinityPoint)
        throw new RangeError("bad point: ZERO");
      return Uint8Array.of(0);
    }
    const { x, y } = point.toAffine();
    const bx = Fp.toBytes(x);
    abool2(isCompressed, "isCompressed");
    if (isCompressed) {
      assertCompressionIsSupported();
      const hasEvenY = !Fp.isOdd(y);
      return concatBytes3(pprefix(hasEvenY), bx);
    } else {
      return concatBytes3(Uint8Array.of(4), bx, Fp.toBytes(y));
    }
  }
  function pointFromBytes(bytes) {
    abytes2(bytes, void 0, "Point");
    const { publicKey: comp, publicKeyUncompressed: uncomp } = lengths;
    const length = bytes.length;
    const head = bytes[0];
    const tail = bytes.subarray(1);
    if (allowInfinityPoint && length === 1 && head === 0)
      return { x: Fp.ZERO, y: Fp.ZERO };
    if (length === comp && (head === 2 || head === 3)) {
      const x = Fp.fromBytes(tail);
      if (!Fp.isValid(x))
        throw new RangeError("bad point: is not on curve, wrong x");
      const y2 = weierstrassEquation(x);
      let y;
      try {
        y = Fp.sqrt(y2);
      } catch (sqrtError) {
        const err = sqrtError instanceof Error ? ": " + sqrtError.message : "";
        throw new RangeError("bad point: is not on curve, sqrt error" + err);
      }
      if (Fp.is0(y))
        throw new RangeError("bad point: y=0");
      assertCompressionIsSupported();
      const evenY = Fp.isOdd(y);
      const evenH = (head & 1) === 1;
      if (evenH !== evenY)
        y = Fp.neg(y);
      return { x, y };
    } else if (length === uncomp && head === 4) {
      const L = Fp.BYTES;
      const x = Fp.fromBytes(tail.subarray(0, L));
      const y = Fp.fromBytes(tail.subarray(L, L * 2));
      if (!isValidXY(x, y))
        throw new RangeError("bad point: is not on curve");
      if (Fp.is0(y))
        throw new RangeError("bad point: y=0");
      return { x, y };
    } else {
      throw new RangeError(`bad point: got length ${length}, expected compressed=${comp} or uncompressed=${uncomp}`);
    }
  }
  const encodePoint = toBytes === void 0 ? pointToBytes : toBytes;
  const decodePoint = fromBytes === void 0 ? pointFromBytes : fromBytes;
  const b3 = Fp.mul(CURVE.b, _3n2);
  const mulA = Fp.is0(CURVE.a) ? (_) => Fp.ZERO : (x) => Fp.mul(CURVE.a, x);
  const isAm3 = Fp.eql(CURVE.a, Fp.neg(Fp.mul(Fp.ONE, _3n2)));
  const B = CURVE.b;
  function weierstrassEquation(x) {
    const x2 = Fp.sqr(x);
    const x3 = Fp.mul(x2, x);
    return Fp.add(Fp.add(x3, Fp.mul(x, CURVE.a)), CURVE.b);
  }
  function isValidXY(x, y) {
    const left = Fp.sqr(y);
    const right = weierstrassEquation(x);
    return Fp.eql(left, right);
  }
  if (!isValidXY(CURVE.Gx, CURVE.Gy))
    throw new Error("bad curve params: generator point");
  const _4a3 = Fp.mul(Fp.pow(CURVE.a, _3n2), _4n3);
  const _27b2 = Fp.mul(Fp.sqr(CURVE.b), BigInt(27));
  if (Fp.is0(Fp.add(_4a3, _27b2)))
    throw new Error("bad curve params: a or b");
  function acoord(title, n, banZero = false) {
    if (!Fp.isValid(n) || banZero && Fp.is0(n))
      throw new RangeError(`bad point coordinate ${title}`);
    return typeof n === "object" && n !== null ? Fp.create(n) : n;
  }
  function aprjpoint(other) {
    if (!(other instanceof Point))
      throw new Error("Weierstrass Point expected");
  }
  function splitEndoScalarN(k) {
    if (!endo || !endo.basises)
      throw new Error("no endo");
    return _splitEndoScalar(k, endo.basises, Fn.ORDER);
  }
  function pushWnafPair(points, scalars, p, k) {
    if (!Fn.isValid(k))
      throw new RangeError("invalid scalar: out of range");
    if (endo) {
      const { k1neg, k1, k2neg, k2 } = splitEndoScalarN(k);
      const psi = new Point(Fp.mul(p.X, endo.beta), p.Y, p.Z);
      points.push(k1neg ? p.negate() : p, k2neg ? psi.negate() : psi);
      scalars.push(k1, k2);
    } else {
      points.push(p);
      scalars.push(k);
    }
  }
  const validityCache = /* @__PURE__ */ new WeakSet();
  class Point {
    static BASE = new Point(CURVE.Gx, CURVE.Gy, Fp.ONE);
    static ZERO = new Point(Fp.ZERO, Fp.ONE, Fp.ZERO);
    static Fp = Fp;
    static Fn = Fn;
    X;
    Y;
    Z;
    /** Does NOT validate if the point is valid. Use `.assertValidity()`. */
    constructor(X, Y, Z) {
      this.X = acoord("x", X);
      this.Y = acoord("y", Y, true);
      this.Z = acoord("z", Z);
      Object.freeze(this);
    }
    static CURVE() {
      return CURVE;
    }
    /** Does NOT validate if the point is valid. Use `.assertValidity()`. */
    static fromAffine(p) {
      const { x, y } = p || {};
      if (!p || !Fp.isValid(x) || !Fp.isValid(y))
        throw new Error("invalid affine point");
      if (p instanceof Point)
        throw new Error("projective point not allowed");
      if (Fp.is0(x) && Fp.is0(y))
        return Point.ZERO;
      return new Point(x, y, Fp.ONE);
    }
    static fromBytes(bytes) {
      const P = Point.fromAffine(decodePoint(abytes2(bytes, void 0, "point")));
      P.assertValidity();
      return P;
    }
    static fromHex(hex) {
      return Point.fromBytes(hexToBytes3(hex));
    }
    get x() {
      return this.toAffine().x;
    }
    get y() {
      return this.toAffine().y;
    }
    /**
     * @param isLazy - true will defer table computation until the first multiplication
     */
    precompute(windowSize = 6, isLazy = true) {
      abool2(isLazy, "isLazy");
      wnaf.setWindowSize(this, windowSize);
      if (!isLazy)
        this.multiply(_3n2);
      return this;
    }
    // TODO: return `this`
    /** A point on curve is valid if it conforms to equation. */
    assertValidity() {
      const p = this;
      if (p.is0()) {
        if (allowInfinityPoint && Fp.is0(p.X) && Fp.is0(p.Z))
          return;
        throw new RangeError("bad point: ZERO");
      }
      if (validityCache.has(p))
        return;
      const { X, Y, Z } = p;
      const Z2 = Fp.sqr(Z);
      const left = Fp.mul(Fp.sqr(Y), Z);
      const X3 = Fp.mul(Fp.sqr(X), X);
      const right = Fp.add(Fp.add(X3, mulA(Fp.mul(X, Z2))), Fp.mul(CURVE.b, Fp.mul(Z2, Z)));
      if (!Fp.eql(left, right))
        throw new RangeError("bad point: equation left != right");
      if (!p.isTorsionFree())
        throw new RangeError("bad point: not in prime-order subgroup");
      validityCache.add(p);
    }
    hasEvenY() {
      const { y } = this.toAffine();
      if (!Fp.isOdd)
        throw new Error("Field doesn't support isOdd");
      return !Fp.isOdd(y);
    }
    /** Compare one point to another. */
    equals(other) {
      aprjpoint(other);
      const { X: X1, Y: Y1, Z: Z1 } = this;
      const { X: X2, Y: Y2, Z: Z2 } = other;
      const U1 = Fp.eql(Fp.mul(X1, Z2), Fp.mul(X2, Z1));
      const U2 = Fp.eql(Fp.mul(Y1, Z2), Fp.mul(Y2, Z1));
      return U1 && U2;
    }
    /** Flips point to one corresponding to (x, -y) in Affine coordinates. */
    negate() {
      return new Point(this.X, Fp.neg(this.Y), this.Z);
    }
    // Renes-Costello-Batina exception-free doubling formula.
    // There is 30% faster Jacobian formula, but it is not complete.
    // https://eprint.iacr.org/2015/1060, algorithm 3
    // Cost: 8M + 3S + 3*a + 2*b3 + 15add.
    double() {
      const { X: X1, Y: Y1, Z: Z1 } = this;
      if (isAm3) {
        let t02 = Fp.sqr(X1), t12 = Fp.sqr(Y1), t22 = Fp.sqr(Z1);
        let t32 = Fp.mul(X1, Y1);
        t32 = Fp.addN(t32, t32);
        let Z32 = Fp.mul(X1, Z1);
        Z32 = Fp.addN(Z32, Z32);
        let Y32 = Fp.mul(B, t22);
        Y32 = Fp.subN(Y32, Z32);
        let X32 = Fp.addN(Y32, Y32);
        Y32 = Fp.addN(X32, Y32);
        X32 = Fp.subN(t12, Y32);
        Y32 = Fp.addN(t12, Y32);
        Y32 = Fp.mul(X32, Y32);
        X32 = Fp.mul(X32, t32);
        t32 = Fp.addN(t22, t22);
        t22 = Fp.addN(t22, t32);
        Z32 = Fp.mul(B, Z32);
        Z32 = Fp.subN(Z32, t22);
        Z32 = Fp.subN(Z32, t02);
        t32 = Fp.addN(Z32, Z32);
        Z32 = Fp.addN(Z32, t32);
        t32 = Fp.addN(t02, t02);
        t02 = Fp.addN(t32, t02);
        t02 = Fp.subN(t02, t22);
        t02 = Fp.mul(t02, Z32);
        Y32 = Fp.add(Y32, t02);
        t02 = Fp.mul(Y1, Z1);
        t02 = Fp.addN(t02, t02);
        Z32 = Fp.mul(t02, Z32);
        X32 = Fp.sub(X32, Z32);
        Z32 = Fp.mul(t02, t12);
        Z32 = Fp.add(Z32, Z32);
        Z32 = Fp.add(Z32, Z32);
        return new Point(X32, Y32, Z32);
      }
      let X3 = Fp.ZERO, Y3 = Fp.ZERO, Z3 = Fp.ZERO;
      let t0 = Fp.mul(X1, X1);
      let t1 = Fp.mul(Y1, Y1);
      let t2 = Fp.mul(Z1, Z1);
      let t3 = Fp.mul(X1, Y1);
      t3 = Fp.add(t3, t3);
      Z3 = Fp.mul(X1, Z1);
      Z3 = Fp.add(Z3, Z3);
      X3 = mulA(Z3);
      Y3 = Fp.mul(b3, t2);
      Y3 = Fp.add(X3, Y3);
      X3 = Fp.sub(t1, Y3);
      Y3 = Fp.add(t1, Y3);
      Y3 = Fp.mul(X3, Y3);
      X3 = Fp.mul(t3, X3);
      Z3 = Fp.mul(b3, Z3);
      t2 = mulA(t2);
      t3 = Fp.sub(t0, t2);
      t3 = mulA(t3);
      t3 = Fp.add(t3, Z3);
      Z3 = Fp.add(t0, t0);
      t0 = Fp.add(Z3, t0);
      t0 = Fp.add(t0, t2);
      t0 = Fp.mul(t0, t3);
      Y3 = Fp.add(Y3, t0);
      t2 = Fp.mul(Y1, Z1);
      t2 = Fp.add(t2, t2);
      t0 = Fp.mul(t2, t3);
      X3 = Fp.sub(X3, t0);
      Z3 = Fp.mul(t2, t1);
      Z3 = Fp.add(Z3, Z3);
      Z3 = Fp.add(Z3, Z3);
      return new Point(X3, Y3, Z3);
    }
    // Renes-Costello-Batina exception-free addition formula.
    // There is 30% faster Jacobian formula, but it is not complete.
    // https://eprint.iacr.org/2015/1060, algorithm 1
    // Cost: 12M + 0S + 3*a + 3*b3 + 23add.
    add(other) {
      aprjpoint(other);
      const { X: X1, Y: Y1, Z: Z1 } = this;
      const { X: X2, Y: Y2, Z: Z2 } = other;
      if (isAm3) {
        let t02 = Fp.mul(X1, X2), t12 = Fp.mul(Y1, Y2), t22 = Fp.mul(Z1, Z2);
        let t32 = Fp.addN(X1, Y1);
        let t42 = Fp.addN(X2, Y2);
        t32 = Fp.mul(t32, t42);
        t42 = Fp.addN(t02, t12);
        t32 = Fp.subN(t32, t42);
        t42 = Fp.addN(Y1, Z1);
        let X32 = Fp.addN(Y2, Z2);
        t42 = Fp.mul(t42, X32);
        X32 = Fp.addN(t12, t22);
        t42 = Fp.subN(t42, X32);
        X32 = Fp.addN(X1, Z1);
        let Y32 = Fp.addN(X2, Z2);
        X32 = Fp.mul(X32, Y32);
        Y32 = Fp.addN(t02, t22);
        Y32 = Fp.subN(X32, Y32);
        let Z32 = Fp.mul(B, t22);
        X32 = Fp.subN(Y32, Z32);
        Z32 = Fp.addN(X32, X32);
        X32 = Fp.addN(X32, Z32);
        Z32 = Fp.subN(t12, X32);
        X32 = Fp.addN(t12, X32);
        Y32 = Fp.mul(B, Y32);
        t12 = Fp.addN(t22, t22);
        t22 = Fp.addN(t12, t22);
        Y32 = Fp.subN(Y32, t22);
        Y32 = Fp.subN(Y32, t02);
        t12 = Fp.addN(Y32, Y32);
        Y32 = Fp.addN(t12, Y32);
        t12 = Fp.addN(t02, t02);
        t02 = Fp.addN(t12, t02);
        t02 = Fp.subN(t02, t22);
        t12 = Fp.mul(t42, Y32);
        t22 = Fp.mul(t02, Y32);
        Y32 = Fp.mul(X32, Z32);
        Y32 = Fp.add(Y32, t22);
        X32 = Fp.mul(t32, X32);
        X32 = Fp.sub(X32, t12);
        Z32 = Fp.mul(t42, Z32);
        t12 = Fp.mul(t32, t02);
        Z32 = Fp.add(Z32, t12);
        return new Point(X32, Y32, Z32);
      }
      let X3 = Fp.ZERO, Y3 = Fp.ZERO, Z3 = Fp.ZERO;
      let t0 = Fp.mul(X1, X2);
      let t1 = Fp.mul(Y1, Y2);
      let t2 = Fp.mul(Z1, Z2);
      let t3 = Fp.add(X1, Y1);
      let t4 = Fp.add(X2, Y2);
      t3 = Fp.mul(t3, t4);
      t4 = Fp.add(t0, t1);
      t3 = Fp.sub(t3, t4);
      t4 = Fp.add(X1, Z1);
      let t5 = Fp.add(X2, Z2);
      t4 = Fp.mul(t4, t5);
      t5 = Fp.add(t0, t2);
      t4 = Fp.sub(t4, t5);
      t5 = Fp.add(Y1, Z1);
      X3 = Fp.add(Y2, Z2);
      t5 = Fp.mul(t5, X3);
      X3 = Fp.add(t1, t2);
      t5 = Fp.sub(t5, X3);
      Z3 = mulA(t4);
      X3 = Fp.mul(b3, t2);
      Z3 = Fp.add(X3, Z3);
      X3 = Fp.sub(t1, Z3);
      Z3 = Fp.add(t1, Z3);
      Y3 = Fp.mul(X3, Z3);
      t1 = Fp.add(t0, t0);
      t1 = Fp.add(t1, t0);
      t2 = mulA(t2);
      t4 = Fp.mul(b3, t4);
      t1 = Fp.add(t1, t2);
      t2 = Fp.sub(t0, t2);
      t2 = mulA(t2);
      t4 = Fp.add(t4, t2);
      t0 = Fp.mul(t1, t4);
      Y3 = Fp.add(Y3, t0);
      t0 = Fp.mul(t5, t4);
      X3 = Fp.mul(t3, X3);
      X3 = Fp.sub(X3, t0);
      t0 = Fp.mul(t3, t1);
      Z3 = Fp.mul(t5, Z3);
      Z3 = Fp.add(Z3, t0);
      return new Point(X3, Y3, Z3);
    }
    subtract(other) {
      aprjpoint(other);
      return this.add(other.negate());
    }
    is0() {
      return this.equals(Point.ZERO);
    }
    /**
     * Constant time multiplication.
     * Uses precomputed tables (signed fixed-window wNAF) when available.
     * Uses scalar blinding and avoids endomorphism splitting in the secret-scalar path.
     * @param scalar - by which the point would be multiplied
     * @returns New point
     */
    multiply(scalar) {
      if (!Fn.isValidNot0(scalar))
        throw new RangeError("invalid scalar: out of range");
      const { p, f } = wnaf.mulSecret(this, scalar, cofactor, normalize);
      return normalize([p, f])[0];
    }
    /**
     * Non-constant-time multiplication. Uses width-4 wNAF with GLV endomorphism splitting
     * when available (two half-width scalars sharing one halved doubling chain).
     * It's faster, but should only be used when you don't care about
     * an exposed secret key e.g. sig verification, which works over *public* keys.
     */
    multiplyUnsafe(scalar) {
      const p = this;
      const sc = scalar;
      if (!Fn.isValid(sc))
        throw new RangeError("invalid scalar: out of range");
      if (sc === _0n5 || p.is0())
        return Point.ZERO;
      if (sc === _1n4)
        return p;
      if (wnaf.hasWindowSize(this))
        return wnaf.mulUnsafe(p, sc, normalize);
      const points = [];
      const scalars = [];
      pushWnafPair(points, scalars, p, sc);
      return mulAddUnsafe(Point, points, scalars);
    }
    /**
     * Non-constant-time double-scalar multiplication `a⋅this + b⋅other` (Strauss–Shamir).
     * Both walks share one doubling chain via {@link mulAddUnsafe}, and GLV endomorphism
     * (when available) halves the chain again by splitting each scalar into two half-width
     * parts. Used by ECDSA verification and public-key recovery for `R = u1⋅G + u2⋅P`.
     * Only for public scalars.
     */
    mulAddUnsafe(a, other, b) {
      aprjpoint(other);
      const points = [];
      const scalars = [];
      pushWnafPair(points, scalars, this, a);
      pushWnafPair(points, scalars, other, b);
      return mulAddUnsafe(Point, points, scalars);
    }
    /**
     * Converts Projective point to affine (x, y) coordinates.
     * (X, Y, Z) ∋ (x=X/Z, y=Y/Z).
     * @param invertedZ - Z^-1 (inverted zero) - optional, precomputation is useful for invertBatch
     */
    toAffine(invertedZ) {
      const p = this;
      let iz = invertedZ;
      if (iz != null && !Fp.isValid(iz))
        throw new RangeError('"invertedZ" expected valid field element');
      const { X, Y, Z } = p;
      if (Fp.eql(Z, Fp.ONE))
        return { x: X, y: Y };
      const is0 = p.is0();
      if (iz == null)
        iz = is0 ? Fp.ONE : Fp.inv(Z);
      const x = Fp.mul(X, iz);
      const y = Fp.mul(Y, iz);
      const zz = Fp.mul(Z, iz);
      if (is0)
        return { x: Fp.ZERO, y: Fp.ZERO };
      if (!Fp.eql(zz, Fp.ONE))
        throw new Error("invZ was invalid");
      return { x, y };
    }
    /**
     * Checks whether Point is free of torsion elements (is in prime subgroup).
     * Always torsion-free for cofactor=1 curves.
     */
    isTorsionFree() {
      if (cofactor === _1n4)
        return true;
      if (isTorsionFree)
        return isTorsionFree(Point, this);
      return wnaf.mulUnsafe(this, CURVE_ORDER).is0();
    }
    clearCofactor() {
      if (cofactor === _1n4)
        return this;
      if (clearCofactor)
        return clearCofactor(Point, this);
      return cofactor < Fn.ORDER ? this.multiplyUnsafe(cofactor) : wnaf.mulUnsafe(this, cofactor, normalize);
    }
    isSmallOrder() {
      if (cofactor === _1n4)
        return this.is0();
      return this.clearCofactor().is0();
    }
    toBytes(isCompressed = true) {
      abool2(isCompressed, "isCompressed");
      this.assertValidity();
      return encodePoint(Point, this, isCompressed);
    }
    toHex(isCompressed = true) {
      return bytesToHex3(this.toBytes(isCompressed));
    }
    toString() {
      return `<Point ${this.is0() ? "ZERO" : this.toHex()}>`;
    }
  }
  const normalize = (points) => normalizeZ(Point, points);
  const wnaf = new ScalarMultiplier(Point, randomBytes4);
  if (wnaf.bits >= 6)
    Point.BASE.precompute(6);
  Object.freeze(Point.prototype);
  Object.freeze(Point);
  return Point;
}
function pprefix(hasEvenY) {
  return Uint8Array.of(hasEvenY ? 2 : 3);
}
function getWLengths(Fp, Fn) {
  return {
    secretKey: Fn.BYTES,
    publicKey: 1 + Fp.BYTES,
    publicKeyUncompressed: 1 + 2 * Fp.BYTES,
    publicKeyHasPrefix: true,
    // Raw compact `(r || s)` signature width; DER and recovered signatures use
    // different lengths outside this helper.
    signature: 2 * Fn.BYTES
  };
}
function ecdh(Point, ecdhOpts = {}) {
  validatePointCons(Point);
  validateObject(ecdhOpts, {}, { randomBytes: "function" });
  const { Fn } = Point;
  const randomBytes_ = _getOwnOption(ecdhOpts, "randomBytes") ?? randomBytes2;
  const lengths = Object.assign(getWLengths(Point.Fp, Fn), {
    seed: Math.max(getMinHashLength(Fn.ORDER), 16)
  });
  function isValidSecretKey2(secretKey) {
    try {
      const num = Fn.fromBytes(secretKey);
      return Fn.isValidNot0(num);
    } catch (error) {
      return false;
    }
  }
  function isValidPublicKey2(publicKey, isCompressed) {
    const { publicKey: comp, publicKeyUncompressed } = lengths;
    if (isCompressed !== void 0)
      abool2(isCompressed, "isCompressed");
    try {
      const l = publicKey.length;
      if (isCompressed === true && l !== comp)
        return false;
      if (isCompressed === false && l !== publicKeyUncompressed)
        return false;
      return !Point.fromBytes(publicKey).is0();
    } catch (error) {
      return false;
    }
  }
  function randomSecretKey(seed) {
    seed = seed === void 0 ? randomBytes_(lengths.seed) : seed;
    return mapHashToField(abytes2(seed, lengths.seed, "seed"), Fn.ORDER);
  }
  function getPublicKey2(secretKey, isCompressed = true) {
    return Point.BASE.multiply(Fn.fromBytes(secretKey)).toBytes(isCompressed);
  }
  function isProbPub(item) {
    const { secretKey, publicKey, publicKeyUncompressed } = lengths;
    const allowedLengths = Fn._lengths;
    if (!isBytes2(item))
      return void 0;
    const l = abytes2(item, void 0, "key").length;
    const isPub = l === publicKey || l === publicKeyUncompressed;
    const isSec = l === secretKey || !!allowedLengths?.includes(l);
    if (isPub && isSec)
      return void 0;
    return isPub;
  }
  function getSharedSecret(secretKeyA, publicKeyB, isCompressed = true) {
    if (isProbPub(secretKeyA) === true)
      throw new Error("first arg must be private key");
    if (isProbPub(publicKeyB) === false)
      throw new Error("second arg must be public key");
    const s = Fn.fromBytes(secretKeyA);
    const b = Point.fromBytes(publicKeyB);
    if (b.is0())
      throw new Error("invalid public key: point at infinity");
    return b.multiply(s).toBytes(isCompressed);
  }
  const utils = {
    isValidSecretKey: isValidSecretKey2,
    isValidPublicKey: isValidPublicKey2,
    randomSecretKey
  };
  const keygen = createKeygen(randomSecretKey, getPublicKey2);
  Object.freeze(utils);
  Object.freeze(lengths);
  return Object.freeze({ getPublicKey: getPublicKey2, getSharedSecret, keygen, Point, utils, lengths });
}
function ecdsa(Point, hash, ecdsaOpts = {}) {
  validatePointCons(Point);
  const hash_ = hash;
  ahash(hash_);
  validateObject(ecdsaOpts, {}, {
    hmac: "function",
    lowS: "boolean",
    randomBytes: "function",
    bits2int: "function",
    bits2int_modN: "function"
  });
  const opts = /* @__PURE__ */ Object.create(null);
  for (const k of ["hmac", "lowS", "randomBytes", "bits2int", "bits2int_modN"]) {
    const v = _getOwnOption(ecdsaOpts, k);
    if (v !== void 0)
      opts[k] = v;
  }
  const randomBytes4 = opts.randomBytes === void 0 ? randomBytes2 : opts.randomBytes;
  const hmac2 = opts.hmac === void 0 ? (key, msg) => hmac(hash_, key, msg) : opts.hmac;
  const { Fp, Fn } = Point;
  const { ORDER: CURVE_ORDER, BITS: fnBits } = Fn;
  const blindLength = getMinHashLength(CURVE_ORDER);
  const csprng = probeRandomBytes(randomBytes4, blindLength);
  const { keygen, getPublicKey: getPublicKey2, getSharedSecret, utils, lengths } = ecdh(Point, opts);
  const defaultSigOpts = {
    prehash: true,
    lowS: typeof opts.lowS === "boolean" ? opts.lowS : true,
    format: "compact",
    extraEntropy: false
  };
  const hasLargeRecoveryLifts = CURVE_ORDER * _2n2 + _1n4 < Fp.ORDER;
  function isBiggerThanHalfOrder(number) {
    const HALF = CURVE_ORDER >> _1n4;
    return number > HALF;
  }
  function validateRS(title, num) {
    if (!Fn.isValidNot0(num))
      throw new Error(`invalid signature ${title}: out of range 1..Point.Fn.ORDER`);
    return num;
  }
  function assertFieldSignIsSupported() {
    if (!Fp.isOdd)
      throw new Error("Field doesn't support isOdd");
  }
  function getRecoveryBit(x, y, r) {
    assertFieldSignIsSupported();
    return (x === r ? 0 : 2) | Number(Fp.isOdd(y));
  }
  function assertRecoverableCurve() {
    if (hasLargeRecoveryLifts)
      throw new Error('"recovered" sig type is not supported for cofactor >2 curves');
  }
  function validateSigLength(bytes, format) {
    validateSigFormat(format);
    const size = lengths.signature;
    const sizer = format === "compact" ? size : format === "recovered" ? size + 1 : void 0;
    return abytes2(bytes, sizer);
  }
  class Signature {
    r;
    s;
    recovery;
    constructor(r, s, recovery) {
      this.r = validateRS("r", r);
      this.s = validateRS("s", s);
      if (recovery != null) {
        assertRecoverableCurve();
        if (![0, 1, 2, 3].includes(recovery))
          throw new Error("invalid recovery id");
        this.recovery = recovery;
      }
      Object.freeze(this);
    }
    static fromBytes(bytes, format = defaultSigOpts.format) {
      validateSigLength(bytes, format);
      let recid;
      if (format === "der") {
        if (bytes.length > 2 * Fn.BYTES + 16)
          throw new DER.Err("invalid signature: DER signature too long");
        const { r: r2, s: s2 } = DER.toSig(abytes2(bytes), Fn.BYTES + 1);
        return new Signature(r2, s2);
      }
      if (format === "recovered") {
        recid = bytes[0];
        format = "compact";
        bytes = bytes.subarray(1);
      }
      const L = lengths.signature / 2;
      const r = bytes.subarray(0, L);
      const s = bytes.subarray(L, L * 2);
      return new Signature(Fn.fromBytes(r), Fn.fromBytes(s), recid);
    }
    static fromHex(hex, format) {
      return this.fromBytes(hexToBytes3(hex), format);
    }
    assertRecovery() {
      const { recovery } = this;
      if (recovery == null)
        throw new Error("invalid recovery id: must be present");
      return recovery;
    }
    addRecoveryBit(recovery) {
      return new Signature(this.r, this.s, recovery);
    }
    // Unlike the top-level helper below, this method expects a digest that has
    // already been hashed to the curve's message representative.
    recoverPublicKey(messageHash) {
      const { r, s } = this;
      const recovery = this.assertRecovery();
      const radj = recovery === 2 || recovery === 3 ? r + CURVE_ORDER : r;
      if (!Fp.isValid(radj))
        throw new Error("invalid recovery id: sig.r+curve.n != R.x");
      const x = Fp.toBytes(radj);
      const R = Point.fromBytes(concatBytes3(pprefix((recovery & 1) === 0), x));
      const ir = Fn.inv(radj);
      const h = bits2int_modN(abytes2(messageHash, void 0, "msgHash"));
      const u1 = Fn.create(-h * ir);
      const u2 = Fn.create(s * ir);
      const Q = Point.BASE.mulAddUnsafe(u1, R, u2);
      if (Q.is0())
        throw new Error("invalid recovery: point at infinify");
      Q.assertValidity();
      return Q;
    }
    // Signatures should be low-s, to prevent malleability.
    hasHighS() {
      return isBiggerThanHalfOrder(this.s);
    }
    toBytes(format = defaultSigOpts.format) {
      validateSigFormat(format);
      if (format === "der")
        return hexToBytes3(DER.hexFromSig(this));
      const { r, s } = this;
      const rb = Fn.toBytes(r);
      const sb = Fn.toBytes(s);
      if (format === "recovered") {
        assertRecoverableCurve();
        return concatBytes3(Uint8Array.of(this.assertRecovery()), rb, sb);
      }
      return concatBytes3(rb, sb);
    }
    toHex(format) {
      return bytesToHex3(this.toBytes(format));
    }
  }
  Object.freeze(Signature.prototype);
  Object.freeze(Signature);
  const bits2int = opts.bits2int === void 0 ? function bits2int_def(bytes) {
    if (bytes.length > 8192)
      throw new Error("input is too large");
    const num = bytesToNumberBE(bytes);
    const delta = bytes.length * 8 - fnBits;
    return delta > 0 ? num >> BigInt(delta) : num;
  } : opts.bits2int;
  const bits2int_modN = opts.bits2int_modN === void 0 ? function bits2int_modN_def(bytes) {
    return Fn.create(bits2int(bytes));
  } : opts.bits2int_modN;
  const ORDER_MASK = bitMask(fnBits);
  function int2octets(num) {
    aInRange("num < 2^" + fnBits, num, _0n5, ORDER_MASK);
    return Fn.toBytes(num);
  }
  function validateMsgAndHash(message, prehash) {
    abytes2(message, void 0, "message");
    return prehash ? abytes2(hash_(message), void 0, "prehashed message") : message;
  }
  function prepSig(message, secretKey, opts2) {
    const { lowS, prehash, extraEntropy, format } = validateSigOpts(opts2, defaultSigOpts);
    message = validateMsgAndHash(message, prehash);
    const h1int = bits2int_modN(message);
    const d = Fn.fromBytes(secretKey);
    if (!Fn.isValidNot0(d))
      throw new Error("invalid private key");
    const seedArgs = [int2octets(d), int2octets(h1int)];
    if (extraEntropy !== false) {
      const e = extraEntropy === true ? randomBytes4(lengths.secretKey) : extraEntropy;
      seedArgs.push(abytes2(e, void 0, "extraEntropy"));
    }
    const seed = concatBytes3(...seedArgs);
    const m = h1int;
    function k2sig(kBytes) {
      const k = bits2int(kBytes);
      if (!Fn.isValidNot0(k))
        return;
      const q = Point.BASE.multiply(k).toAffine();
      const r = Fn.create(q.x);
      if (r === _0n5)
        return;
      let s;
      if (csprng !== void 0) {
        const b = bytesToNumberBE(mapHashToField(csprng(blindLength), CURVE_ORDER));
        const ibk = Fn.inv(Fn.mul(b, k));
        const bm = Fn.mul(b, m);
        const bd = Fn.mul(b, d);
        s = Fn.create(ibk * Fn.create(bm + bd * r));
      } else {
        const ik = invertCt(k, CURVE_ORDER);
        s = Fn.create(ik * Fn.create(m + r * d));
      }
      if (s === _0n5)
        return;
      let recovery = getRecoveryBit(q.x, q.y, r);
      let normS = s;
      if (lowS && isBiggerThanHalfOrder(s)) {
        normS = Fn.neg(s);
        recovery ^= 1;
      }
      return new Signature(r, normS, hasLargeRecoveryLifts ? void 0 : recovery);
    }
    return { seed, k2sig, format };
  }
  function sign(message, secretKey, opts2 = {}) {
    const { seed, k2sig, format } = prepSig(message, secretKey, opts2);
    const drbg = createHmacDrbg(hash_.outputLen, Fn.BYTES, hmac2);
    const sig = drbg(seed, k2sig);
    return sig.toBytes(format);
  }
  let publicKeyLengths;
  function getPublicKeyLengths() {
    if (publicKeyLengths !== void 0)
      return publicKeyLengths;
    const res = [];
    const encodings = [
      [Point.BASE, true],
      [Point.BASE, false],
      [Point.ZERO, true]
    ];
    for (const [p, isCompressed] of encodings) {
      try {
        const len = p.toBytes(isCompressed).length;
        if (!res.includes(len))
          res.push(len);
      } catch {
      }
    }
    return publicKeyLengths = res;
  }
  function verify(signature, message, publicKey, opts2 = {}) {
    const { lowS, prehash, format } = validateSigOpts(opts2, defaultSigOpts);
    publicKey = abytes2(publicKey, void 0, "publicKey");
    const pubLens = getPublicKeyLengths();
    if (!pubLens.includes(publicKey.length))
      throw new RangeError(`"publicKey" expected Uint8Array of length ${pubLens.join(" or ")}, got length=${publicKey.length}`);
    message = validateMsgAndHash(message, prehash);
    if (!isBytes2(signature)) {
      const end = signature instanceof Signature ? ", use sig.toBytes()" : "";
      throw new TypeError("verify expects Uint8Array signature" + end);
    }
    validateSigLength(signature, format);
    try {
      const sig = Signature.fromBytes(signature, format);
      const P = Point.fromBytes(publicKey);
      if (P.is0())
        return false;
      if (lowS && sig.hasHighS())
        return false;
      const { r, s } = sig;
      const h = bits2int_modN(message);
      const is = Fn.inv(s);
      const u1 = Fn.create(h * is);
      const u2 = Fn.create(r * is);
      const R = Point.BASE.mulAddUnsafe(u1, P, u2);
      if (R.is0())
        return false;
      const q = R.toAffine();
      const v = Fn.create(q.x);
      if (v !== r)
        return false;
      if (format === "recovered" && sig.recovery !== getRecoveryBit(q.x, q.y, r))
        return false;
      return true;
    } catch (e) {
      return false;
    }
  }
  function recoverPublicKey(signature, message, opts2 = {}) {
    const { prehash } = validateSigOpts(opts2, defaultSigOpts);
    message = validateMsgAndHash(message, prehash);
    return Signature.fromBytes(signature, "recovered").recoverPublicKey(message).toBytes();
  }
  return Object.freeze({
    keygen,
    getPublicKey: getPublicKey2,
    getSharedSecret,
    utils,
    lengths,
    Point,
    sign,
    verify,
    recoverPublicKey,
    Signature,
    hash: hash_
  });
}
var divNearest, _0n5, _1n4, _2n2, _3n2, _4n3;
var init_weierstrass = __esm({
  "node_modules/@noble/curves/abstract/weierstrass.js"() {
    init_hmac();
    init_utils();
    init_utils2();
    init_curve();
    init_der();
    init_modular();
    divNearest = (num, den) => (num + (num >= 0 ? den : -den) / _2n2) / den;
    _0n5 = /* @__PURE__ */ BigInt(0);
    _1n4 = /* @__PURE__ */ BigInt(1);
    _2n2 = /* @__PURE__ */ BigInt(2);
    _3n2 = /* @__PURE__ */ BigInt(3);
    _4n3 = /* @__PURE__ */ BigInt(4);
  }
});

// node_modules/@noble/curves/secp256k1.js
function sqrtMod(y) {
  const P = secp256k1_CURVE.p;
  const _3n3 = BigInt(3), _6n = BigInt(6), _11n = BigInt(11), _22n = BigInt(22);
  const _23n = BigInt(23), _44n = BigInt(44), _88n = BigInt(88);
  const b2 = y * y * y % P;
  const b3 = b2 * b2 * y % P;
  const b6 = pow2(b3, _3n3, P) * b3 % P;
  const b9 = pow2(b6, _3n3, P) * b3 % P;
  const b11 = pow2(b9, _2n3, P) * b2 % P;
  const b22 = pow2(b11, _11n, P) * b11 % P;
  const b44 = pow2(b22, _22n, P) * b22 % P;
  const b88 = pow2(b44, _44n, P) * b44 % P;
  const b176 = pow2(b88, _88n, P) * b88 % P;
  const b220 = pow2(b176, _44n, P) * b44 % P;
  const b223 = pow2(b220, _3n3, P) * b3 % P;
  const t1 = pow2(b223, _23n, P) * b22 % P;
  const t2 = pow2(t1, _6n, P) * b2 % P;
  const root = pow2(t2, _2n3, P);
  if (!Fpk1.eql(Fpk1.sqr(root), y))
    throw new Error("Cannot find square root");
  return root;
}
var secp256k1_CURVE, secp256k1_ENDO, _2n3, Fpk1, Pointk1, secp256k1;
var init_secp256k1 = __esm({
  "node_modules/@noble/curves/secp256k1.js"() {
    init_sha2();
    init_modular();
    init_weierstrass();
    secp256k1_CURVE = {
      p: BigInt("0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2f"),
      n: BigInt("0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141"),
      h: BigInt(1),
      a: BigInt(0),
      b: BigInt(7),
      Gx: BigInt("0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798"),
      Gy: BigInt("0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8")
    };
    secp256k1_ENDO = {
      beta: BigInt("0x7ae96a2b657c07106e64479eac3434e99cf0497512f58995c1396c28719501ee"),
      basises: [
        [BigInt("0x3086d221a7d46bcde86c90e49284eb15"), -BigInt("0xe4437ed6010e88286f547fa90abfe4c3")],
        [BigInt("0x114ca50f7a8e2f3f657c1108d9d44cfd8"), BigInt("0x3086d221a7d46bcde86c90e49284eb15")]
      ]
    };
    _2n3 = /* @__PURE__ */ BigInt(2);
    Fpk1 = /* @__PURE__ */ Field(secp256k1_CURVE.p, { sqrt: sqrtMod });
    Pointk1 = /* @__PURE__ */ weierstrass(secp256k1_CURVE, {
      Fp: Fpk1,
      endo: secp256k1_ENDO
    });
    secp256k1 = /* @__PURE__ */ ecdsa(Pointk1, sha256);
  }
});

// node_modules/@noble/ciphers/utils.js
function isBytes3(a) {
  return a instanceof Uint8Array || ArrayBuffer.isView(a) && a.constructor.name === "Uint8Array" && "BYTES_PER_ELEMENT" in a && a.BYTES_PER_ELEMENT === 1;
}
function abool3(value, title = "") {
  if (typeof value !== "boolean")
    throw new TypeError(atitle3(title) + "expected boolean, got type=" + typeof value);
  return value;
}
function anumber3(n, title = "") {
  if (typeof n !== "number")
    throw new TypeError(atitle3(title) + "expected number, got " + typeof n);
  if (!Number.isSafeInteger(n) || n < 0)
    throw new RangeError(atitle3(title) + "expected integer >= 0, got " + n);
  return n;
}
function abytes3(value, length, title = "") {
  if (isBytes3(value) && (length === void 0 || value.length === length))
    return value;
  if (length !== void 0)
    anumber3(length, "length");
  const bytes = isBytes3(value);
  const ofLen = length !== void 0 ? ` of length ${length}` : "";
  const got = bytes ? `length=${value.length}` : `type=${typeof value}`;
  const message = atitle3(title) + "expected Uint8Array" + ofLen + ", got " + got;
  if (!bytes)
    throw new TypeError(message);
  throw new RangeError(message);
}
function aexists2(instance, checkFinished = true) {
  if (instance.destroyed)
    throw new Error("hash was destroyed");
  if (checkFinished && instance.finished)
    throw new Error("digest() was already called");
}
function aoutput2(out, instance) {
  abytes3(out, void 0, "output");
  const min = instance.outputLen;
  if (!(out.length >= min)) {
    throw new RangeError('"output" expected length >= ' + min);
  }
}
function u32(arr) {
  return new Uint32Array(arr.buffer, arr.byteOffset, Math.floor(arr.byteLength / 4));
}
function clean2(...arrays) {
  for (let i = 0; i < arrays.length; i++) {
    arrays[i].fill(0);
  }
}
function createView2(arr) {
  return new DataView(arr.buffer, arr.byteOffset, arr.byteLength);
}
function byteSwap(word) {
  return word << 24 & 4278190080 | word << 8 & 16711680 | word >>> 8 & 65280 | word >>> 24 & 255;
}
function byteSwap32(arr) {
  for (let i = 0; i < arr.length; i++) {
    arr[i] = byteSwap(arr[i]);
  }
  return arr;
}
function overlapBytes(a, b) {
  if (!a.byteLength || !b.byteLength)
    return false;
  return a.buffer === b.buffer && // best we can do, may fail with an obscure Proxy
  a.byteOffset < b.byteOffset + b.byteLength && // a starts before b end
  b.byteOffset < a.byteOffset + a.byteLength;
}
function complexOverlapBytes(input, output) {
  if (overlapBytes(input, output) && input.byteOffset < output.byteOffset)
    throw new Error("complex overlap of input and output is not supported");
}
function checkOpts(defaults, opts) {
  aobject2(defaults, "defaults");
  aobject2(opts, "opts");
  const merged = Object.assign(defaults, opts);
  return merged;
}
function equalBytes(a, b) {
  a = abytes3(a);
  b = abytes3(b);
  if (a.length !== b.length)
    return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++)
    diff |= a[i] ^ b[i];
  return diff === 0;
}
function wrapMacConstructor(keyLen, macCons, fromMsg) {
  const mac = macCons;
  const getArgs = fromMsg || (() => []);
  const macC = (msg, key) => mac(key, ...getArgs(msg)).update(msg).digest();
  const tmp = mac(new Uint8Array(keyLen), ...getArgs(new Uint8Array(0)));
  macC.outputLen = tmp.outputLen;
  macC.blockLen = tmp.blockLen;
  macC.create = (key, ...args) => mac(key, ...args);
  return macC;
}
function getOutput(expectedLength, out, onlyAligned = true) {
  if (out === void 0)
    return new Uint8Array(expectedLength);
  abytes3(out, expectedLength, "output");
  if (onlyAligned && !isAligned32(out))
    throw new Error("invalid output, must be aligned");
  return out;
}
function u64Lengths(dataLength, aadLength, isLE2) {
  anumber3(dataLength);
  anumber3(aadLength);
  abool3(isLE2);
  const num = new Uint8Array(16);
  const view = createView2(num);
  view.setBigUint64(0, BigInt(aadLength), isLE2);
  view.setBigUint64(8, BigInt(dataLength), isLE2);
  return num;
}
function isAligned32(bytes) {
  return bytes.byteOffset % 4 === 0;
}
function copyBytes2(bytes) {
  return Uint8Array.from(abytes3(bytes));
}
var atitle3, aobject2, isLE, swap32IfBE, wrapCipher;
var init_utils3 = __esm({
  "node_modules/@noble/ciphers/utils.js"() {
    atitle3 = (title) => title ? `"${title}" ` : "";
    aobject2 = (value, label) => {
      if (value === null || typeof value !== "object" || Array.isArray(value))
        throw new TypeError(label === "object" ? "expected valid options object" : `"${label}" expected object, got type=${typeof value}`);
    };
    isLE = /* @__PURE__ */ (() => new Uint8Array(new Uint32Array([287454020]).buffer)[0] === 68)();
    swap32IfBE = isLE ? (u) => u : byteSwap32;
    wrapCipher = /* @__NO_SIDE_EFFECTS__ */ (params, constructor) => {
      function wrappedCipher(key, ...args) {
        abytes3(key, void 0, "key");
        if (params.nonceLength !== void 0) {
          const nonce2 = args[0];
          abytes3(nonce2, params.varSizeNonce ? void 0 : params.nonceLength, "nonce");
        }
        const tagl = params.tagLength;
        const aadStart = params.nonceLength !== void 0 ? 1 : 0;
        if (!params.withAAD) {
          for (let i = aadStart; i < args.length; i++)
            if (isBytes3(args[i]))
              throw new Error("AAD not supported");
        }
        if (params.withAAD && args[aadStart] !== void 0)
          abytes3(args[aadStart], void 0, "AAD");
        const cipher = constructor(key, ...args);
        const checkOutput = (fnLength, output) => {
          if (output !== void 0) {
            if (fnLength !== 2)
              throw new Error("cipher output not supported");
            abytes3(output, void 0, "output");
          }
        };
        let called = false;
        const wrCipher = {
          encrypt(data, output) {
            if (called)
              throw new Error("cannot encrypt() twice with same key + nonce");
            called = true;
            abytes3(data, void 0, "data");
            checkOutput(cipher.encrypt.length, output);
            return cipher.encrypt(data, output);
          },
          decrypt(data, output) {
            abytes3(data, void 0, "data");
            if (tagl && data.length < tagl)
              throw new Error('"ciphertext" expected length >= tagLength=' + tagl);
            checkOutput(cipher.decrypt.length, output);
            return cipher.decrypt(data, output);
          }
        };
        return wrCipher;
      }
      Object.assign(wrappedCipher, params);
      return wrappedCipher;
    };
  }
});

// node_modules/@noble/ciphers/_arx.js
function rotl(a, b) {
  return a << b | a >>> 32 - b;
}
function runCipher(core, sigma, key, nonce2, data, output, counter, rounds) {
  const len = data.length;
  const block = new Uint8Array(BLOCK_LEN);
  const b32 = u32(block);
  const isAligned = isLE && isAligned32(data) && isAligned32(output);
  const d32 = isAligned ? u32(data) : U32_EMPTY;
  const o32 = isAligned ? u32(output) : U32_EMPTY;
  if (!isLE) {
    for (let pos = 0; pos < len; counter++) {
      core(sigma, key, nonce2, b32, counter, rounds);
      swap32IfBE(b32);
      if (counter >= MAX_COUNTER)
        throw new Error("arx: counter overflow");
      const take = Math.min(BLOCK_LEN, len - pos);
      for (let j = 0, posj; j < take; j++) {
        posj = pos + j;
        output[posj] = data[posj] ^ block[j];
      }
      pos += take;
    }
    return;
  }
  for (let pos = 0; pos < len; counter++) {
    core(sigma, key, nonce2, b32, counter, rounds);
    if (counter >= MAX_COUNTER)
      throw new Error("arx: counter overflow");
    const take = Math.min(BLOCK_LEN, len - pos);
    if (isAligned && take === BLOCK_LEN) {
      const pos32 = pos / 4;
      if (pos % 4 !== 0)
        throw new Error("arx: invalid block position");
      for (let j = 0, posj; j < BLOCK_LEN32; j++) {
        posj = pos32 + j;
        o32[posj] = d32[posj] ^ b32[j];
      }
      pos += BLOCK_LEN;
      continue;
    }
    for (let j = 0, posj; j < take; j++) {
      posj = pos + j;
      output[posj] = data[posj] ^ block[j];
    }
    pos += take;
  }
}
function createCipher(core, opts) {
  const { allowShortKeys, extendNonceFn, counterLength, counterRight, rounds } = checkOpts({ allowShortKeys: false, counterLength: 8, counterRight: false, rounds: 20 }, opts);
  if (typeof core !== "function")
    throw new Error("core must be a function");
  anumber3(counterLength);
  anumber3(rounds);
  abool3(counterRight);
  abool3(allowShortKeys);
  return (key, nonce2, data, output, counter = 0) => {
    abytes3(key, void 0, "key");
    abytes3(nonce2, void 0, "nonce");
    abytes3(data, void 0, "data");
    const len = data.length;
    const hasOutput = output !== void 0;
    output = getOutput(len, output, false);
    if (hasOutput)
      complexOverlapBytes(data, output);
    anumber3(counter);
    if (counter < 0 || counter >= MAX_COUNTER)
      throw new Error("arx: counter overflow");
    const toClean = [];
    let l = key.length;
    let k;
    let sigma;
    if (l === 32) {
      toClean.push(k = copyBytes2(key));
      sigma = sigma32_32;
    } else if (l === 16 && allowShortKeys) {
      k = new Uint8Array(32);
      k.set(key);
      k.set(key, 16);
      sigma = sigma16_32;
      toClean.push(k);
    } else {
      abytes3(key, 32, "arx key");
      throw new Error("invalid key size");
    }
    if (!isLE || !isAligned32(nonce2))
      toClean.push(nonce2 = copyBytes2(nonce2));
    let k32 = u32(k);
    if (extendNonceFn) {
      if (nonce2.length !== 24)
        throw new Error("arx: extended nonce must be 24 bytes");
      const n16 = nonce2.subarray(0, 16);
      if (isLE)
        extendNonceFn(sigma, k32, u32(n16), k32);
      else {
        const sigmaRaw = swap32IfBE(Uint32Array.from(sigma));
        extendNonceFn(sigmaRaw, k32, u32(n16), k32);
        clean2(sigmaRaw);
        swap32IfBE(k32);
      }
      nonce2 = nonce2.subarray(16);
    } else if (!isLE)
      swap32IfBE(k32);
    const nonceNcLen = 16 - counterLength;
    if (nonceNcLen !== nonce2.length)
      throw new Error(`arx: nonce must be ${nonceNcLen} or 16 bytes`);
    if (nonceNcLen !== 12) {
      const nc = new Uint8Array(12);
      nc.set(nonce2, counterRight ? 0 : 12 - nonce2.length);
      nonce2 = nc;
      toClean.push(nonce2);
    }
    const n32 = swap32IfBE(u32(nonce2));
    try {
      runCipher(core, sigma, k32, n32, data, output, counter, rounds);
      return output;
    } finally {
      clean2(...toClean);
    }
  };
}
var encodeStr, sigma16_32, sigma32_32, BLOCK_LEN, BLOCK_LEN32, MAX_COUNTER, U32_EMPTY;
var init_arx = __esm({
  "node_modules/@noble/ciphers/_arx.js"() {
    init_utils3();
    encodeStr = (str) => Uint8Array.from(str.split(""), (c) => c.charCodeAt(0));
    sigma16_32 = /* @__PURE__ */ (() => swap32IfBE(u32(encodeStr("expand 16-byte k"))))();
    sigma32_32 = /* @__PURE__ */ (() => swap32IfBE(u32(encodeStr("expand 32-byte k"))))();
    BLOCK_LEN = 64;
    BLOCK_LEN32 = 16;
    MAX_COUNTER = /* @__PURE__ */ (() => 2 ** 32 - 1)();
    U32_EMPTY = /* @__PURE__ */ Uint32Array.of();
  }
});

// node_modules/@noble/ciphers/_poly1305.js
function u8to16(a, i) {
  return a[i++] & 255 | (a[i++] & 255) << 8;
}
var Poly1305, poly1305;
var init_poly1305 = __esm({
  "node_modules/@noble/ciphers/_poly1305.js"() {
    init_utils3();
    Poly1305 = class {
      blockLen = 16;
      outputLen = 16;
      buffer = new Uint8Array(16);
      r = new Uint16Array(10);
      // Allocating 1 array with .subarray() here is slower than 3
      h = new Uint16Array(10);
      pad = new Uint16Array(8);
      pos = 0;
      finished = false;
      destroyed = false;
      // Can be speed-up using BigUint64Array, at the cost of complexity
      constructor(key) {
        key = copyBytes2(abytes3(key, 32, "key"));
        const t0 = u8to16(key, 0);
        const t1 = u8to16(key, 2);
        const t2 = u8to16(key, 4);
        const t3 = u8to16(key, 6);
        const t4 = u8to16(key, 8);
        const t5 = u8to16(key, 10);
        const t6 = u8to16(key, 12);
        const t7 = u8to16(key, 14);
        this.r[0] = t0 & 8191;
        this.r[1] = (t0 >>> 13 | t1 << 3) & 8191;
        this.r[2] = (t1 >>> 10 | t2 << 6) & 7939;
        this.r[3] = (t2 >>> 7 | t3 << 9) & 8191;
        this.r[4] = (t3 >>> 4 | t4 << 12) & 255;
        this.r[5] = t4 >>> 1 & 8190;
        this.r[6] = (t4 >>> 14 | t5 << 2) & 8191;
        this.r[7] = (t5 >>> 11 | t6 << 5) & 8065;
        this.r[8] = (t6 >>> 8 | t7 << 8) & 8191;
        this.r[9] = t7 >>> 5 & 127;
        for (let i = 0; i < 8; i++)
          this.pad[i] = u8to16(key, 16 + 2 * i);
      }
      process(data, offset, isLast = false) {
        const hibit = isLast ? 0 : 1 << 11;
        const { h, r } = this;
        const r0 = r[0];
        const r1 = r[1];
        const r2 = r[2];
        const r3 = r[3];
        const r4 = r[4];
        const r5 = r[5];
        const r6 = r[6];
        const r7 = r[7];
        const r8 = r[8];
        const r9 = r[9];
        const t0 = u8to16(data, offset + 0);
        const t1 = u8to16(data, offset + 2);
        const t2 = u8to16(data, offset + 4);
        const t3 = u8to16(data, offset + 6);
        const t4 = u8to16(data, offset + 8);
        const t5 = u8to16(data, offset + 10);
        const t6 = u8to16(data, offset + 12);
        const t7 = u8to16(data, offset + 14);
        let h0 = h[0] + (t0 & 8191);
        let h1 = h[1] + ((t0 >>> 13 | t1 << 3) & 8191);
        let h2 = h[2] + ((t1 >>> 10 | t2 << 6) & 8191);
        let h3 = h[3] + ((t2 >>> 7 | t3 << 9) & 8191);
        let h4 = h[4] + ((t3 >>> 4 | t4 << 12) & 8191);
        let h5 = h[5] + (t4 >>> 1 & 8191);
        let h6 = h[6] + ((t4 >>> 14 | t5 << 2) & 8191);
        let h7 = h[7] + ((t5 >>> 11 | t6 << 5) & 8191);
        let h8 = h[8] + ((t6 >>> 8 | t7 << 8) & 8191);
        let h9 = h[9] + (t7 >>> 5 | hibit);
        let c = 0;
        let d0 = c + h0 * r0 + h1 * (5 * r9) + h2 * (5 * r8) + h3 * (5 * r7) + h4 * (5 * r6);
        c = d0 >>> 13;
        d0 &= 8191;
        d0 += h5 * (5 * r5) + h6 * (5 * r4) + h7 * (5 * r3) + h8 * (5 * r2) + h9 * (5 * r1);
        c += d0 >>> 13;
        d0 &= 8191;
        let d1 = c + h0 * r1 + h1 * r0 + h2 * (5 * r9) + h3 * (5 * r8) + h4 * (5 * r7);
        c = d1 >>> 13;
        d1 &= 8191;
        d1 += h5 * (5 * r6) + h6 * (5 * r5) + h7 * (5 * r4) + h8 * (5 * r3) + h9 * (5 * r2);
        c += d1 >>> 13;
        d1 &= 8191;
        let d2 = c + h0 * r2 + h1 * r1 + h2 * r0 + h3 * (5 * r9) + h4 * (5 * r8);
        c = d2 >>> 13;
        d2 &= 8191;
        d2 += h5 * (5 * r7) + h6 * (5 * r6) + h7 * (5 * r5) + h8 * (5 * r4) + h9 * (5 * r3);
        c += d2 >>> 13;
        d2 &= 8191;
        let d3 = c + h0 * r3 + h1 * r2 + h2 * r1 + h3 * r0 + h4 * (5 * r9);
        c = d3 >>> 13;
        d3 &= 8191;
        d3 += h5 * (5 * r8) + h6 * (5 * r7) + h7 * (5 * r6) + h8 * (5 * r5) + h9 * (5 * r4);
        c += d3 >>> 13;
        d3 &= 8191;
        let d4 = c + h0 * r4 + h1 * r3 + h2 * r2 + h3 * r1 + h4 * r0;
        c = d4 >>> 13;
        d4 &= 8191;
        d4 += h5 * (5 * r9) + h6 * (5 * r8) + h7 * (5 * r7) + h8 * (5 * r6) + h9 * (5 * r5);
        c += d4 >>> 13;
        d4 &= 8191;
        let d5 = c + h0 * r5 + h1 * r4 + h2 * r3 + h3 * r2 + h4 * r1;
        c = d5 >>> 13;
        d5 &= 8191;
        d5 += h5 * r0 + h6 * (5 * r9) + h7 * (5 * r8) + h8 * (5 * r7) + h9 * (5 * r6);
        c += d5 >>> 13;
        d5 &= 8191;
        let d6 = c + h0 * r6 + h1 * r5 + h2 * r4 + h3 * r3 + h4 * r2;
        c = d6 >>> 13;
        d6 &= 8191;
        d6 += h5 * r1 + h6 * r0 + h7 * (5 * r9) + h8 * (5 * r8) + h9 * (5 * r7);
        c += d6 >>> 13;
        d6 &= 8191;
        let d7 = c + h0 * r7 + h1 * r6 + h2 * r5 + h3 * r4 + h4 * r3;
        c = d7 >>> 13;
        d7 &= 8191;
        d7 += h5 * r2 + h6 * r1 + h7 * r0 + h8 * (5 * r9) + h9 * (5 * r8);
        c += d7 >>> 13;
        d7 &= 8191;
        let d8 = c + h0 * r8 + h1 * r7 + h2 * r6 + h3 * r5 + h4 * r4;
        c = d8 >>> 13;
        d8 &= 8191;
        d8 += h5 * r3 + h6 * r2 + h7 * r1 + h8 * r0 + h9 * (5 * r9);
        c += d8 >>> 13;
        d8 &= 8191;
        let d9 = c + h0 * r9 + h1 * r8 + h2 * r7 + h3 * r6 + h4 * r5;
        c = d9 >>> 13;
        d9 &= 8191;
        d9 += h5 * r4 + h6 * r3 + h7 * r2 + h8 * r1 + h9 * r0;
        c += d9 >>> 13;
        d9 &= 8191;
        c = (c << 2) + c | 0;
        c = c + d0 | 0;
        d0 = c & 8191;
        c = c >>> 13;
        d1 += c;
        h[0] = d0;
        h[1] = d1;
        h[2] = d2;
        h[3] = d3;
        h[4] = d4;
        h[5] = d5;
        h[6] = d6;
        h[7] = d7;
        h[8] = d8;
        h[9] = d9;
      }
      finalize() {
        const { h, pad } = this;
        const g = new Uint16Array(10);
        let c = h[1] >>> 13;
        h[1] &= 8191;
        for (let i = 2; i < 10; i++) {
          h[i] += c;
          c = h[i] >>> 13;
          h[i] &= 8191;
        }
        h[0] += c * 5;
        c = h[0] >>> 13;
        h[0] &= 8191;
        h[1] += c;
        c = h[1] >>> 13;
        h[1] &= 8191;
        h[2] += c;
        g[0] = h[0] + 5;
        c = g[0] >>> 13;
        g[0] &= 8191;
        for (let i = 1; i < 10; i++) {
          g[i] = h[i] + c;
          c = g[i] >>> 13;
          g[i] &= 8191;
        }
        g[9] -= 1 << 13;
        let mask = (c ^ 1) - 1;
        for (let i = 0; i < 10; i++)
          g[i] &= mask;
        mask = ~mask;
        for (let i = 0; i < 10; i++)
          h[i] = h[i] & mask | g[i];
        h[0] = (h[0] | h[1] << 13) & 65535;
        h[1] = (h[1] >>> 3 | h[2] << 10) & 65535;
        h[2] = (h[2] >>> 6 | h[3] << 7) & 65535;
        h[3] = (h[3] >>> 9 | h[4] << 4) & 65535;
        h[4] = (h[4] >>> 12 | h[5] << 1 | h[6] << 14) & 65535;
        h[5] = (h[6] >>> 2 | h[7] << 11) & 65535;
        h[6] = (h[7] >>> 5 | h[8] << 8) & 65535;
        h[7] = (h[8] >>> 8 | h[9] << 5) & 65535;
        let f = h[0] + pad[0];
        h[0] = f & 65535;
        for (let i = 1; i < 8; i++) {
          f = (h[i] + pad[i] | 0) + (f >>> 16) | 0;
          h[i] = f & 65535;
        }
        clean2(g);
      }
      update(data) {
        aexists2(this);
        abytes3(data);
        data = copyBytes2(data);
        const { buffer, blockLen } = this;
        const len = data.length;
        for (let pos = 0; pos < len; ) {
          const take = Math.min(blockLen - this.pos, len - pos);
          if (take === blockLen) {
            for (; blockLen <= len - pos; pos += blockLen)
              this.process(data, pos);
            continue;
          }
          buffer.set(data.subarray(pos, pos + take), this.pos);
          this.pos += take;
          pos += take;
          if (this.pos === blockLen) {
            this.process(buffer, 0, false);
            this.pos = 0;
          }
        }
        return this;
      }
      destroy() {
        this.destroyed = true;
        clean2(this.h, this.r, this.buffer, this.pad);
      }
      digestInto(out) {
        aexists2(this);
        aoutput2(out, this);
        this.finished = true;
        const { buffer, h } = this;
        let { pos } = this;
        if (pos) {
          buffer[pos++] = 1;
          for (; pos < 16; pos++)
            buffer[pos] = 0;
          this.process(buffer, 0, true);
        }
        this.finalize();
        let opos = 0;
        for (let i = 0; i < 8; i++) {
          out[opos++] = h[i] >>> 0;
          out[opos++] = h[i] >>> 8;
        }
      }
      digest() {
        const { buffer, outputLen } = this;
        this.digestInto(buffer);
        const res = buffer.slice(0, outputLen);
        this.destroy();
        return res;
      }
    };
    poly1305 = /* @__PURE__ */ wrapMacConstructor(32, (key) => new Poly1305(key));
  }
});

// node_modules/@noble/ciphers/chacha.js
function chachaCore(s, k, n, out, cnt, rounds = 20) {
  let y00 = s[0], y01 = s[1], y02 = s[2], y03 = s[3], y04 = k[0], y05 = k[1], y06 = k[2], y07 = k[3], y08 = k[4], y09 = k[5], y10 = k[6], y11 = k[7], y12 = cnt, y13 = n[0], y14 = n[1], y15 = n[2];
  let x00 = y00, x01 = y01, x02 = y02, x03 = y03, x04 = y04, x05 = y05, x06 = y06, x07 = y07, x08 = y08, x09 = y09, x10 = y10, x11 = y11, x12 = y12, x13 = y13, x14 = y14, x15 = y15;
  for (let r = 0; r < rounds; r += 2) {
    x00 = x00 + x04 | 0;
    x12 = rotl(x12 ^ x00, 16);
    x08 = x08 + x12 | 0;
    x04 = rotl(x04 ^ x08, 12);
    x00 = x00 + x04 | 0;
    x12 = rotl(x12 ^ x00, 8);
    x08 = x08 + x12 | 0;
    x04 = rotl(x04 ^ x08, 7);
    x01 = x01 + x05 | 0;
    x13 = rotl(x13 ^ x01, 16);
    x09 = x09 + x13 | 0;
    x05 = rotl(x05 ^ x09, 12);
    x01 = x01 + x05 | 0;
    x13 = rotl(x13 ^ x01, 8);
    x09 = x09 + x13 | 0;
    x05 = rotl(x05 ^ x09, 7);
    x02 = x02 + x06 | 0;
    x14 = rotl(x14 ^ x02, 16);
    x10 = x10 + x14 | 0;
    x06 = rotl(x06 ^ x10, 12);
    x02 = x02 + x06 | 0;
    x14 = rotl(x14 ^ x02, 8);
    x10 = x10 + x14 | 0;
    x06 = rotl(x06 ^ x10, 7);
    x03 = x03 + x07 | 0;
    x15 = rotl(x15 ^ x03, 16);
    x11 = x11 + x15 | 0;
    x07 = rotl(x07 ^ x11, 12);
    x03 = x03 + x07 | 0;
    x15 = rotl(x15 ^ x03, 8);
    x11 = x11 + x15 | 0;
    x07 = rotl(x07 ^ x11, 7);
    x00 = x00 + x05 | 0;
    x15 = rotl(x15 ^ x00, 16);
    x10 = x10 + x15 | 0;
    x05 = rotl(x05 ^ x10, 12);
    x00 = x00 + x05 | 0;
    x15 = rotl(x15 ^ x00, 8);
    x10 = x10 + x15 | 0;
    x05 = rotl(x05 ^ x10, 7);
    x01 = x01 + x06 | 0;
    x12 = rotl(x12 ^ x01, 16);
    x11 = x11 + x12 | 0;
    x06 = rotl(x06 ^ x11, 12);
    x01 = x01 + x06 | 0;
    x12 = rotl(x12 ^ x01, 8);
    x11 = x11 + x12 | 0;
    x06 = rotl(x06 ^ x11, 7);
    x02 = x02 + x07 | 0;
    x13 = rotl(x13 ^ x02, 16);
    x08 = x08 + x13 | 0;
    x07 = rotl(x07 ^ x08, 12);
    x02 = x02 + x07 | 0;
    x13 = rotl(x13 ^ x02, 8);
    x08 = x08 + x13 | 0;
    x07 = rotl(x07 ^ x08, 7);
    x03 = x03 + x04 | 0;
    x14 = rotl(x14 ^ x03, 16);
    x09 = x09 + x14 | 0;
    x04 = rotl(x04 ^ x09, 12);
    x03 = x03 + x04 | 0;
    x14 = rotl(x14 ^ x03, 8);
    x09 = x09 + x14 | 0;
    x04 = rotl(x04 ^ x09, 7);
  }
  let oi = 0;
  out[oi++] = y00 + x00 | 0;
  out[oi++] = y01 + x01 | 0;
  out[oi++] = y02 + x02 | 0;
  out[oi++] = y03 + x03 | 0;
  out[oi++] = y04 + x04 | 0;
  out[oi++] = y05 + x05 | 0;
  out[oi++] = y06 + x06 | 0;
  out[oi++] = y07 + x07 | 0;
  out[oi++] = y08 + x08 | 0;
  out[oi++] = y09 + x09 | 0;
  out[oi++] = y10 + x10 | 0;
  out[oi++] = y11 + x11 | 0;
  out[oi++] = y12 + x12 | 0;
  out[oi++] = y13 + x13 | 0;
  out[oi++] = y14 + x14 | 0;
  out[oi++] = y15 + x15 | 0;
}
function computeTag(fn, key, nonce2, ciphertext, AAD) {
  if (AAD !== void 0)
    abytes3(AAD, void 0, "AAD");
  const authKey = fn(key, nonce2, ZEROS32);
  const lengths = u64Lengths(ciphertext.length, AAD ? AAD.length : 0, true);
  const h = poly1305.create(authKey);
  if (AAD)
    updatePadded(h, AAD);
  updatePadded(h, ciphertext);
  h.update(lengths);
  const res = h.digest();
  clean2(authKey, lengths);
  return res;
}
var chacha20, ZEROS16, updatePadded, ZEROS32, _poly1305_aead, chacha20poly1305;
var init_chacha = __esm({
  "node_modules/@noble/ciphers/chacha.js"() {
    init_arx();
    init_poly1305();
    init_utils3();
    chacha20 = /* @__PURE__ */ createCipher(chachaCore, {
      counterRight: false,
      counterLength: 4,
      allowShortKeys: false
    });
    ZEROS16 = /* @__PURE__ */ new Uint8Array(16);
    updatePadded = (h, msg) => {
      h.update(msg);
      const leftover = msg.length % 16;
      if (leftover)
        h.update(ZEROS16.subarray(leftover));
    };
    ZEROS32 = /* @__PURE__ */ new Uint8Array(32);
    _poly1305_aead = (xorStream) => (key, nonce2, AAD) => {
      const tagLength = 16;
      return {
        encrypt(plaintext, output) {
          const plength = plaintext.length;
          output = getOutput(plength + tagLength, output, false);
          output.set(plaintext);
          const oPlain = output.subarray(0, -tagLength);
          xorStream(key, nonce2, oPlain, oPlain, 1);
          const tag = computeTag(xorStream, key, nonce2, oPlain, AAD);
          output.set(tag, plength);
          clean2(tag);
          return output;
        },
        decrypt(ciphertext, output) {
          output = getOutput(ciphertext.length - tagLength, output, false);
          const data = ciphertext.subarray(0, -tagLength);
          const passedTag = ciphertext.subarray(-tagLength);
          const tag = computeTag(xorStream, key, nonce2, data, AAD);
          if (!equalBytes(passedTag, tag)) {
            clean2(tag);
            throw new Error("invalid tag");
          }
          output.set(ciphertext.subarray(0, -tagLength));
          xorStream(key, nonce2, output, output, 1);
          clean2(tag);
          return output;
        }
      };
    };
    chacha20poly1305 = /* @__PURE__ */ wrapCipher(
      { blockSize: 64, nonceLength: 12, tagLength: 16, withAAD: true },
      /* @__PURE__ */ _poly1305_aead(chacha20)
    );
  }
});

// node_modules/@noble/hashes/hkdf.js
function expand(hash, prk, info, length = 32, _recycled) {
  ahash(hash);
  anumber(length, "length");
  abytes(prk, void 0, "prk");
  const olen = hash.outputLen;
  if (prk.length < olen)
    throw new Error('"prk" must be at least HashLen octets');
  if (length > 255 * olen)
    throw new Error("Length must be <= 255*HashLen");
  const blocks = Math.ceil(length / olen);
  if (info === void 0)
    info = EMPTY_BUFFER;
  else
    abytes(info, void 0, "info");
  if (!blocks) {
    if (_recycled)
      clean(prk);
    return new Uint8Array();
  }
  const okm = _recycled && blocks === 1 ? prk : new Uint8Array(blocks * olen);
  const { iHash, oHash } = hmac.create(hash, prk);
  const T = _recycled ? prk : new Uint8Array(olen);
  const worker = blocks > 1 ? _recycled?.iHash || hash.create() : void 0;
  for (let counter = 0; counter < blocks - 1; counter++) {
    HKDF_COUNTER[0] = counter + 1;
    const iWork = iHash._cloneInto(worker);
    if (counter)
      iWork.update(T);
    iWork.update(info).update(HKDF_COUNTER).digestInto(T);
    oHash._cloneInto(worker).update(T).digestInto(T);
    okm.set(T, olen * counter);
  }
  HKDF_COUNTER[0] = blocks;
  if (blocks > 1)
    iHash.update(T);
  iHash.update(info).update(HKDF_COUNTER).digestInto(T);
  oHash.update(T).digestInto(T);
  okm.set(T, olen * (blocks - 1));
  iHash.destroy();
  oHash.destroy();
  worker?.destroy();
  if (T !== okm)
    clean(T);
  clean(HKDF_COUNTER);
  if (length === okm.length)
    return okm;
  const res = okm.slice(0, length);
  clean(okm);
  return res;
}
var HKDF_COUNTER, EMPTY_BUFFER, hkdf;
var init_hkdf = __esm({
  "node_modules/@noble/hashes/hkdf.js"() {
    init_hmac();
    init_utils();
    HKDF_COUNTER = /* @__PURE__ */ Uint8Array.of(0);
    EMPTY_BUFFER = /* @__PURE__ */ Uint8Array.of();
    hkdf = (hash, ikm, salt, info, length) => {
      ahash(hash);
      anumber(length, "length");
      if (salt === void 0)
        salt = new Uint8Array(hash.outputLen);
      const HMAC = hmac.create(hash, salt).update(ikm);
      return expand(hash, HMAC.digest(), info, length, HMAC);
    };
  }
});

// src/noise.js
function generateSecretKey() {
  return secp256k1.utils.randomSecretKey();
}
function getPublicKey(secretKey) {
  return secp256k1.getPublicKey(secretKey, true);
}
function isValidSecretKey(secretKey) {
  return secretKey instanceof Uint8Array && secp256k1.utils.isValidSecretKey(secretKey);
}
function isValidPublicKey(pubkey) {
  return pubkey instanceof Uint8Array && pubkey.length === 33 && secp256k1.utils.isValidPublicKey(pubkey, true);
}
function ecdh2(secretKey, pubkey) {
  let point;
  try {
    point = secp256k1.getSharedSecret(secretKey, pubkey, true);
  } catch {
    throw lightningError("Invalid public key");
  }
  return sha256(point);
}
function hkdf2(ck, ikm) {
  const out = hkdf(sha256, ikm, ck, EMPTY, 64);
  return [out.subarray(0, 32), out.subarray(32, 64)];
}
function nonce(n) {
  const b = new Uint8Array(12);
  new DataView(b.buffer).setBigUint64(4, BigInt(n), true);
  return b;
}
function decryptWithAd(key, n, ad, ciphertext) {
  try {
    return chacha20poly1305(key, nonce(n), ad).decrypt(ciphertext);
  } catch {
    throw lightningError("Bad MAC");
  }
}
var ACT_ONE_SIZE, ACT_TWO_SIZE, ACT_THREE_SIZE, LN_MAX_MSG_LEN, EMPTY, NOISE_CK, NOISE_H, encryptWithAd, mixHash, CipherState, PeerChannelEncryptor;
var init_noise = __esm({
  "src/noise.js"() {
    init_secp256k1();
    init_chacha();
    init_sha2();
    init_hkdf();
    init_bytes();
    init_errors();
    ACT_ONE_SIZE = 50;
    ACT_TWO_SIZE = 50;
    ACT_THREE_SIZE = 66;
    LN_MAX_MSG_LEN = 65535;
    EMPTY = new Uint8Array(0);
    NOISE_CK = sha256(utf8Encode("Noise_XK_secp256k1_ChaChaPoly_SHA256"));
    NOISE_H = sha256(concatBytes(NOISE_CK, utf8Encode("lightning")));
    encryptWithAd = (key, n, ad, plaintext) => chacha20poly1305(key, nonce(n), ad).encrypt(plaintext);
    mixHash = (h, data) => sha256(concatBytes(h, data));
    CipherState = class {
      constructor(k, ck) {
        this.k = k;
        this.ck = ck;
        this.n = 0;
      }
      rotateIfNeeded() {
        if (this.n >= 1e3) {
          const [ck, k] = hkdf2(this.ck, this.k);
          this.ck = ck;
          this.k = k;
          this.n = 0;
        }
      }
      encrypt(plaintext) {
        return encryptWithAd(this.k, this.n++, EMPTY, plaintext);
      }
      decrypt(ciphertext) {
        return decryptWithAd(this.k, this.n++, EMPTY, ciphertext);
      }
    };
    PeerChannelEncryptor = class _PeerChannelEncryptor {
      // `ephemeral` is only passed by tests (the BOLT 8 vectors fix it).
      static newOutbound(theirNodeId, ephemeral = generateSecretKey()) {
        if (!isValidPublicKey(theirNodeId)) throw lightningError("Invalid node id");
        const enc2 = new _PeerChannelEncryptor();
        enc2.outbound = true;
        enc2.theirNodeId = theirNodeId;
        enc2.ephemeral = ephemeral;
        enc2.h = mixHash(NOISE_H, theirNodeId);
        enc2.ck = NOISE_CK;
        return enc2;
      }
      static newInbound(ourKey, ephemeral = generateSecretKey()) {
        const enc2 = new _PeerChannelEncryptor();
        enc2.outbound = false;
        enc2.ourKey = ourKey;
        enc2.ephemeral = ephemeral;
        enc2.h = mixHash(NOISE_H, getPublicKey(ourKey));
        enc2.ck = NOISE_CK;
        return enc2;
      }
      isReadyForEncryption() {
        return !!this.send;
      }
      // --- outbound ---------------------------------------------------------
      getActOne() {
        const e = getPublicKey(this.ephemeral);
        this.h = mixHash(this.h, e);
        const [ck, tempK1] = hkdf2(this.ck, ecdh2(this.ephemeral, this.theirNodeId));
        this.ck = ck;
        const c = encryptWithAd(tempK1, 0, this.h, EMPTY);
        this.h = mixHash(this.h, c);
        return concatBytes(Uint8Array.of(0), e, c);
      }
      // Takes the peer's act two and our static key, returns act three. After
      // this the encryptor is ready for messages.
      processActTwo(actTwo, ourKey) {
        const re = this.#readAct(actTwo, ACT_TWO_SIZE);
        this.h = mixHash(this.h, re);
        const [ck, tempK2] = hkdf2(this.ck, ecdh2(this.ephemeral, re));
        decryptWithAd(tempK2, 0, this.h, actTwo.subarray(34));
        this.h = mixHash(this.h, actTwo.subarray(34));
        const c = encryptWithAd(tempK2, 1, this.h, getPublicKey(ourKey));
        this.h = mixHash(this.h, c);
        const [ck2, tempK3] = hkdf2(ck, ecdh2(ourKey, re));
        const t = encryptWithAd(tempK3, 0, this.h, EMPTY);
        const [sk, rk] = hkdf2(ck2, EMPTY);
        this.#finish(sk, rk, ck2);
        return concatBytes(Uint8Array.of(0), c, t);
      }
      // --- inbound ----------------------------------------------------------
      // Takes the peer's act one, returns our act two.
      processActOne(actOne) {
        const re = this.#readAct(actOne, ACT_ONE_SIZE);
        this.h = mixHash(this.h, re);
        const [ck, tempK1] = hkdf2(this.ck, ecdh2(this.ourKey, re));
        decryptWithAd(tempK1, 0, this.h, actOne.subarray(34));
        this.h = mixHash(this.h, actOne.subarray(34));
        const e = getPublicKey(this.ephemeral);
        this.h = mixHash(this.h, e);
        const [ck2, tempK2] = hkdf2(ck, ecdh2(this.ephemeral, re));
        const c = encryptWithAd(tempK2, 0, this.h, EMPTY);
        this.h = mixHash(this.h, c);
        this.ck = ck2;
        this.tempK2 = tempK2;
        return concatBytes(Uint8Array.of(0), e, c);
      }
      // Takes the peer's act three, returns their node id.
      processActThree(actThree) {
        if (actThree.length !== ACT_THREE_SIZE) throw lightningError("Bad act three length");
        if (actThree[0] !== 0) throw lightningError("Unknown handshake version number");
        const c = actThree.subarray(1, 50);
        const rs = decryptWithAd(this.tempK2, 1, this.h, c);
        if (!isValidPublicKey(rs)) throw lightningError("Bad node_id from peer");
        this.h = mixHash(this.h, c);
        const [ck, tempK3] = hkdf2(this.ck, ecdh2(this.ephemeral, rs));
        decryptWithAd(tempK3, 0, this.h, actThree.subarray(50));
        const [rk, sk] = hkdf2(ck, EMPTY);
        this.#finish(sk, rk, ck);
        this.theirNodeId = rs;
        return rs;
      }
      // --- transport --------------------------------------------------------
      // Encrypt a serialized message (2-byte type + payload): an encrypted
      // length header with its MAC, then the encrypted body with its MAC.
      encryptMessage(msg) {
        if (!this.send) throw lightningError("Tried to encrypt a message prior to noise handshake completion");
        if (msg.length > LN_MAX_MSG_LEN)
          throw lightningError(`Attempted to encrypt message longer than ${LN_MAX_MSG_LEN} bytes`);
        this.send.rotateIfNeeded();
        const len = Uint8Array.of(msg.length >> 8 & 255, msg.length & 255);
        return concatBytes(this.send.encrypt(len), this.send.encrypt(msg));
      }
      // Decrypt the 18-byte length header, returning the body length (without
      // its 16-byte MAC).
      decryptLengthHeader(header) {
        if (!this.recv) throw lightningError("Tried to decrypt a message prior to noise handshake completion");
        if (header.length !== 18) throw lightningError("Bad length header size");
        this.recv.rotateIfNeeded();
        const len = this.recv.decrypt(header);
        return len[0] << 8 | len[1];
      }
      // Decrypt a body (length + 16 bytes of MAC), returning the plaintext.
      decryptMessage(body) {
        if (!this.recv) throw lightningError("Tried to decrypt a message prior to noise handshake completion");
        if (body.length > LN_MAX_MSG_LEN + 16)
          throw lightningError("Attempted to decrypt message longer than 65535 + 16 bytes");
        return this.recv.decrypt(body);
      }
      #readAct(act, size) {
        if (act.length !== size) throw lightningError(`Bad act length ${act.length}, expected ${size}`);
        if (act[0] !== 0) throw lightningError("Unknown handshake version number");
        const re = act.subarray(1, 34);
        if (!isValidPublicKey(re)) throw lightningError("Invalid public key");
        return re;
      }
      #finish(sk, rk, ck) {
        this.send = new CipherState(sk, ck);
        this.recv = new CipherState(rk, ck);
        this.h = this.ck = this.tempK2 = this.ephemeral = null;
      }
    };
  }
});

// src/msgs.js
function readBigSize(r) {
  const b = r.u8();
  if (b < 253) return b;
  if (b === 253) {
    const v2 = r.u16();
    if (v2 < 253) throw decodeError("InvalidValue", "non-canonical bigsize");
    return v2;
  }
  const n = b === 254 ? 4 : 8;
  let v = 0;
  for (const x of r.take(n)) v = v * 256 + x;
  if (v < (n === 4 ? 65536 : 4294967296)) throw decodeError("InvalidValue", "non-canonical bigsize");
  return v;
}
function encodeMessage(msg) {
  return new Writer().u16(msg.type).bytes(msg.encode()).finish();
}
function decodeMessage(buf, customReader) {
  const r = new Reader(buf);
  const type = r.u16();
  const known = KNOWN.get(type);
  if (known) return known.decode(r);
  if (customReader) {
    const custom = customReader(type, r);
    if (custom != null) return new CustomMessage(type, custom);
  }
  return new UnknownMessage(type, r.rest());
}
var Init, ChannelMessage, ErrorMessage, WarningMessage, Ping, Pong, UnknownMessage, CustomMessage, KNOWN;
var init_msgs = __esm({
  "src/msgs.js"() {
    init_bytes();
    init_errors();
    Init = class _Init {
      static TYPE = 16;
      type = _Init.TYPE;
      name = "init";
      constructor({ globalFeatures = new Uint8Array(2), features = new Uint8Array(5), networks = null } = {}) {
        this.globalFeatures = globalFeatures;
        this.features = features;
        this.networks = networks;
      }
      encode() {
        const w = new Writer().varBytes(this.globalFeatures).varBytes(this.features);
        if (this.networks) {
          const len = 32 * this.networks.length;
          w.u8(1);
          if (len < 253) w.u8(len);
          else w.u8(253).u16(len);
          for (const chain of this.networks) w.bytes(chain);
        }
        return w.finish();
      }
      static decode(r) {
        const globalFeatures = r.varBytes();
        const features = r.varBytes();
        let networks = null;
        while (r.remaining() > 0) {
          const typ = readBigSize(r);
          const val = r.take(readBigSize(r));
          if (typ === 1) {
            if (val.length % 32 !== 0) throw decodeError("InvalidValue", "bad networks tlv");
            networks = [];
            for (let i = 0; i < val.length; i += 32) networks.push(val.slice(i, i + 32));
          }
        }
        return new _Init({ globalFeatures, features, networks });
      }
    };
    ChannelMessage = class {
      constructor({ channelId = new Uint8Array(32), data = "" } = {}) {
        this.channelId = channelId;
        this.data = data;
      }
      encode() {
        return new Writer().bytes(this.channelId).varBytes(utf8Encode(this.data)).finish();
      }
      static decodeFields(r) {
        return { channelId: r.take(32), data: utf8Decode(r.varBytes()) };
      }
    };
    ErrorMessage = class _ErrorMessage extends ChannelMessage {
      static TYPE = 17;
      type = _ErrorMessage.TYPE;
      name = "error";
      static decode(r) {
        return new _ErrorMessage(ChannelMessage.decodeFields(r));
      }
    };
    WarningMessage = class _WarningMessage extends ChannelMessage {
      static TYPE = 1;
      type = _WarningMessage.TYPE;
      name = "warning";
      static decode(r) {
        return new _WarningMessage(ChannelMessage.decodeFields(r));
      }
    };
    Ping = class _Ping {
      static TYPE = 18;
      type = _Ping.TYPE;
      name = "ping";
      constructor({ ponglen = 0, byteslen = 0 } = {}) {
        this.ponglen = ponglen;
        this.byteslen = byteslen;
      }
      encode() {
        return new Writer().u16(this.ponglen).varBytes(new Uint8Array(this.byteslen)).finish();
      }
      static decode(r) {
        const ponglen = r.u16();
        const byteslen = r.varBytes().length;
        return new _Ping({ ponglen, byteslen });
      }
    };
    Pong = class _Pong {
      static TYPE = 19;
      type = _Pong.TYPE;
      name = "pong";
      constructor({ byteslen = 0 } = {}) {
        this.byteslen = byteslen;
      }
      encode() {
        return new Writer().varBytes(new Uint8Array(this.byteslen)).finish();
      }
      static decode(r) {
        return new _Pong({ byteslen: r.varBytes().length });
      }
    };
    UnknownMessage = class {
      name = "unknown";
      constructor(type, payload) {
        this.type = type;
        this.payload = payload;
      }
      // BOLT 1: an unknown even message means the peer expects us to understand it.
      isEven() {
        return (this.type & 1) === 0;
      }
    };
    CustomMessage = class {
      name = "custom";
      constructor(type, value) {
        this.type = type;
        this.value = value;
      }
    };
    KNOWN = new Map([Init, ErrorMessage, WarningMessage, Ping, Pong].map((c) => [c.TYPE, c]));
  }
});

// src/lnsocket.js
function secretKeyBytes(key) {
  const b = typeof key === "string" ? hexToBytes(key) : key;
  if (!isValidSecretKey(b)) throw new TypeError("invalid secret key");
  return b;
}
function nodeIdBytes(key) {
  const b = typeof key === "string" ? hexToBytes(key) : key;
  if (!isValidPublicKey(b)) throw new TypeError("invalid node id");
  return b;
}
var LNSocket;
var init_lnsocket = __esm({
  "src/lnsocket.js"() {
    init_bytes();
    init_errors();
    init_addr();
    init_transport();
    init_noise();
    init_msgs();
    LNSocket = class _LNSocket {
      #reading = Promise.resolve();
      constructor(transport, channel, reconnect) {
        this.transport = transport;
        this.channel = channel;
        this.reconnectData = reconnect;
      }
      // Connect and do the Noise handshake (acts one to three). Does not send or
      // expect `init`; see connectAndInit.
      //
      // ourKey and theirNodeId are Uint8Arrays or hex strings. opts:
      //   tor      { host, port } SOCKS5 proxy for .onion (default 127.0.0.1:9050)
      //   timeout  ms for the connect + handshake (default: none)
      static async connect(ourKey, theirNodeId, addr, opts = {}) {
        ourKey = secretKeyBytes(ourKey);
        theirNodeId = nodeIdBytes(theirNodeId);
        const parsed = parseAddress(addr);
        const transport = await openTransport(parsed, opts);
        try {
          const channel = PeerChannelEncryptor.newOutbound(theirNodeId);
          await withTimeout((async () => {
            await transport.write(channel.getActOne());
            const actTwo = await transport.readExact(ACT_TWO_SIZE);
            await transport.write(channel.processActTwo(actTwo, ourKey));
          })(), opts.timeout, () => transport.close());
          return new _LNSocket(transport, channel, { ourKey, theirNodeId, addr, opts });
        } catch (e) {
          transport.close();
          throw e;
        }
      }
      // connect, then the minimal `init` exchange. Fails with kind
      // FirstMessageNotInit if the peer's first message isn't init.
      static async connectAndInit(ourKey, theirNodeId, addr, opts = {}) {
        const sock = await _LNSocket.connect(ourKey, theirNodeId, addr, opts);
        try {
          await withTimeout(sock.performInit(), opts.timeout, () => sock.close());
        } catch (e) {
          sock.close();
          throw e;
        }
        return sock;
      }
      // A brand-new connected and initialized socket to the same peer, with the
      // same key, address and options.
      reconnectFresh() {
        const { ourKey, theirNodeId, addr, opts } = this.reconnectData;
        return _LNSocket.connectAndInit(ourKey, theirNodeId, addr, opts);
      }
      get theirNodeId() {
        return this.reconnectData.theirNodeId;
      }
      get closed() {
        return this.transport.closed;
      }
      // Read the peer's init and answer with ours. Returns the peer's Init.
      async performInit() {
        const msg = await this.read();
        if (!(msg instanceof Init))
          throw new LNSocketError("FirstMessageNotInit", "First message was not init", { message: msg });
        await this.write(new Init());
        return msg;
      }
      // Write a typed message (anything with `type` and `encode()`).
      write(msg) {
        return this.writeRaw(encodeMessage(msg));
      }
      // Write an already serialized message: 2-byte type then payload.
      // Encryption happens now, so writes reach the wire in call order.
      writeRaw(bytes) {
        let ct;
        try {
          ct = this.channel.encryptMessage(bytes);
        } catch (e) {
          return Promise.reject(e);
        }
        return this.transport.write(ct);
      }
      // Read and decode the next message.
      async read() {
        return decodeMessage(await this.readRaw());
      }
      // Like read, but `handler(type, reader)` gets the first look at types we
      // don't know; what it returns comes back as a CustomMessage.
      async readCustom(handler) {
        return decodeMessage(await this.readRaw(), handler);
      }
      // Read the next message's plaintext: 2-byte type then payload. Reads are
      // queued, so concurrent callers each get a whole message.
      readRaw() {
        const next = this.#reading.then(() => this.#readOne());
        this.#reading = next.catch(() => {
        });
        return next;
      }
      async #readOne() {
        const header = await this.transport.readExact(18);
        const len = this.channel.decryptLengthHeader(header);
        const body = await this.transport.readExact(len + 16);
        return this.channel.decryptMessage(body);
      }
      close() {
        this.transport.close();
      }
    };
  }
});

// src/commando.js
function readCommandoReply(type, r) {
  if (type !== COMMANDO_REPLY_CONT && type !== COMMANDO_REPLY_TERM) return null;
  return { reqId: r.u64(), chunk: r.rest(), done: type === COMMANDO_REPLY_TERM };
}
function parseCommandoResponse(bytes) {
  let obj;
  try {
    obj = JSON.parse(utf8Decode(bytes));
  } catch {
    throw new LNSocketError("Json", "json error");
  }
  if (obj === null || typeof obj !== "object" || Array.isArray(obj))
    throw new LNSocketError("Json", "json error: reply is not an object");
  if ("error" in obj) {
    const e = obj.error;
    if (e && typeof e.code === "number" && typeof e.message === "string")
      throw new RpcError(e.code, e.message, e.data);
    throw new RpcError(-1, JSON.stringify(e));
  }
  if (!("result" in obj)) throw new LNSocketError("Json", "json error: reply has no result");
  return obj.result;
}
var COMMANDO_COMMAND, COMMANDO_REPLY_CONT, COMMANDO_REPLY_TERM, DEFAULT_CONFIG, CommandoCommand, sleep, lostCall, CommandoClient;
var init_commando = __esm({
  "src/commando.js"() {
    init_bytes();
    init_errors();
    init_noise();
    init_msgs();
    COMMANDO_COMMAND = 19535;
    COMMANDO_REPLY_CONT = 22859;
    COMMANDO_REPLY_TERM = 22861;
    DEFAULT_CONFIG = Object.freeze({
      timeout: 3e4,
      reconnect: Object.freeze({ maxAttempts: 10, baseBackoff: 200, maxBackoff: 5e3 }),
      retries: 3
    });
    CommandoCommand = class {
      type = COMMANDO_COMMAND;
      name = "commando";
      constructor(id, method, rune, params = {}, filter) {
        this.id = id;
        this.method = method;
        this.rune = rune;
        this.params = params;
        this.filter = filter;
      }
      toJSON() {
        const o = { id: this.id, method: this.method, params: this.params };
        if (this.filter !== void 0) o.filter = this.filter;
        o.rune = this.rune;
        return o;
      }
      encode() {
        return new Writer().u64(this.id).bytes(utf8Encode(JSON.stringify(this))).finish();
      }
    };
    sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    lostCall = () => brokenPipe("connection lost during the call; it may or may not have run on the node");
    CommandoClient = class _CommandoClient {
      #sock;
      #rune;
      #config;
      #nextId = 1;
      #pending = /* @__PURE__ */ new Map();
      // id -> call, in send order
      #queue = [];
      // calls waiting for a connection, FIFO
      #state = "up";
      // 'up' | 'reconnecting' | 'closed'
      #done;
      constructor(sock, rune, config = {}) {
        this.#sock = sock;
        this.#rune = rune;
        this.#config = {
          ...DEFAULT_CONFIG,
          ...config,
          reconnect: config.reconnect === false || config.reconnect === null ? null : { ...DEFAULT_CONFIG.reconnect, ...config.reconnect }
        };
        this.#done = this.#pump();
      }
      // Start the pump over `sock` and return the client.
      static spawn(sock, rune, config) {
        return new _CommandoClient(sock, rune, config);
      }
      // Whether the pump has stopped, eg. after giving up on reconnecting or
      // close(). Every call on a closed client fails without being sent.
      isClosed() {
        return this.#state === "closed";
      }
      // The current socket (it changes after a reconnect).
      get socket() {
        return this.#sock;
      }
      // Resolves once the pump has stopped.
      get done() {
        return this.#done;
      }
      call(method, params = {}, opts = {}) {
        if (this.#state === "closed")
          return Promise.reject(new LNSocketError("NotConnected", "commando client is closed"));
        const id = this.#nextId++;
        const cmd = new CommandoCommand(id, method, opts.rune ?? this.#rune, params, opts.filter);
        if (cmd.encode().length + 2 > LN_MAX_MSG_LEN)
          return Promise.reject(ioError("InvalidInput", `commando request '${method}' is too large for one message`));
        return new Promise((resolve, reject) => {
          const c = {
            cmd,
            retries: opts.retries ?? this.#config.retries,
            attempts: 0,
            chunks: [],
            resolve,
            reject,
            timer: null
          };
          const timeout = opts.timeout === void 0 ? this.#config.timeout : opts.timeout;
          if (timeout) {
            c.timer = setTimeout(() => {
              this.#pending.delete(id);
              const i = this.#queue.indexOf(c);
              if (i >= 0) this.#queue.splice(i, 1);
              reject(timedOut(`commando call '${method}' timed out after ${timeout}ms`));
            }, timeout);
          }
          if (this.#state === "up") this.#send(c);
          else this.#queue.push(c);
        });
      }
      // Stop the pump, close the socket and fail anything outstanding.
      close() {
        if (this.#state === "closed") return;
        this.#state = "closed";
        this.#failAll(() => new LNSocketError("NotConnected", "commando client closed"));
        this.#sock.close();
      }
      #settle(c, err, value) {
        clearTimeout(c.timer);
        if (err) c.reject(err);
        else c.resolve(value);
      }
      #failAll(mkErr) {
        for (const c of this.#pending.values()) this.#settle(c, mkErr());
        for (const c of this.#queue) this.#settle(c, mkErr());
        this.#pending.clear();
        this.#queue = [];
      }
      #send(c) {
        const sock = this.#sock;
        this.#pending.set(c.cmd.id, c);
        sock.write(c.cmd).catch(() => sock.close());
      }
      async #pump() {
        while (this.#state !== "closed") {
          let msg;
          try {
            msg = await this.#sock.readCustom(readCommandoReply);
          } catch {
            if (this.#state === "closed") break;
            await this.#handleBrokenPipe();
            continue;
          }
          if (msg instanceof Ping) {
            const sock = this.#sock;
            sock.write(new Pong({ byteslen: msg.ponglen })).catch(() => sock.close());
          } else if (msg.name === "custom") {
            const { reqId, chunk, done } = msg.value;
            const c = this.#pending.get(reqId);
            if (!c) continue;
            c.chunks.push(chunk);
            if (!done) continue;
            this.#pending.delete(reqId);
            let len = 0;
            for (const ch of c.chunks) len += ch.length;
            const buf = new Uint8Array(len);
            let off = 0;
            for (const ch of c.chunks) {
              buf.set(ch, off);
              off += ch.length;
            }
            try {
              this.#settle(c, null, parseCommandoResponse(buf));
            } catch (e) {
              this.#settle(c, e);
            }
          }
        }
      }
      async #handleBrokenPipe() {
        this.#sock.close();
        this.#state = "reconnecting";
        const retry = [];
        for (const c of this.#pending.values()) {
          if (c.attempts < c.retries) {
            c.attempts++;
            c.chunks = [];
            retry.push(c);
          } else {
            this.#settle(c, lostCall());
          }
        }
        this.#pending.clear();
        this.#queue = [...retry, ...this.#queue];
        const rc = this.#config.reconnect;
        if (!rc) {
          this.#state = "closed";
          this.#failAll(lostCall);
          return;
        }
        let delay = Math.min(rc.baseBackoff, rc.maxBackoff);
        for (let attempt = 1; ; attempt++) {
          try {
            const sock = await this.#sock.reconnectFresh();
            if (this.#state === "closed") {
              sock.close();
              return;
            }
            this.#sock = sock;
            break;
          } catch (err) {
            if (this.#state === "closed") return;
            if (attempt >= rc.maxAttempts) {
              this.#state = "closed";
              this.#failAll(() => brokenPipe(`reconnect gave up after ${attempt} attempts: ${err.message}`));
              return;
            }
            await sleep(delay);
            if (this.#state === "closed") return;
            delay = Math.min(delay * 2, rc.maxBackoff);
          }
        }
        this.#state = "up";
        const queued = this.#queue;
        this.#queue = [];
        for (const c of queued) this.#send(c);
      }
    };
  }
});

// src/legacy.js
function parse_msgtype(buf) {
  return buf[0] << 8 | buf[1];
}
function LNSocket2(opts) {
  if (!(this instanceof LNSocket2)) return new LNSocket2(opts);
  this.opts = opts || { timeout: DEFAULT_TIMEOUT };
  this.connected = false;
  this.key = null;
  this.channel = null;
  this.errors = [];
}
async function lnsocket_init() {
  return LNSocket2;
}
async function load_lnsocket(opts) {
  return new LNSocket2(opts);
}
var DEFAULT_TIMEOUT;
var init_legacy = __esm({
  "src/legacy.js"() {
    init_bytes();
    init_lnsocket();
    init_addr();
    init_transport();
    init_noise();
    init_msgs();
    init_commando();
    DEFAULT_TIMEOUT = 15e3;
    LNSocket2.prototype._error = function(msg) {
      this.errors.push(msg);
      return null;
    };
    LNSocket2.prototype.print_errors = function() {
      for (const e of this.errors) console.error(e);
      this.errors = [];
    };
    LNSocket2.prototype.genkey = function() {
      this.key = generateSecretKey();
    };
    LNSocket2.prototype.setkeyraw = function(rawkey) {
      const key = rawkey instanceof Uint8Array ? rawkey : new Uint8Array(rawkey);
      if (!isValidSecretKey(key)) return 0;
      this.key = key.slice();
      return 1;
    };
    LNSocket2.prototype.setkey = function(key) {
      let raw;
      try {
        raw = hexToBytes(key);
      } catch {
        return 0;
      }
      return this.setkeyraw(raw);
    };
    LNSocket2.prototype.act_one_data = function(node_id) {
      if (!this.key) this.genkey();
      try {
        this.channel = PeerChannelEncryptor.newOutbound(hexToBytes(node_id));
        return this.channel.getActOne();
      } catch (e) {
        return this._error(e.message);
      }
    };
    LNSocket2.prototype.act_two = function(act2) {
      try {
        return this.channel.processActTwo(new Uint8Array(act2), this.key);
      } catch (e) {
        return this._error(e.message);
      }
    };
    LNSocket2.prototype.connect = async function(node_id, host) {
      const timeout = this.opts.timeout || DEFAULT_TIMEOUT;
      const transport = await openTransport(parseAddress(host), { timeout });
      this.transport = transport;
      this.connected = true;
      transport.stream.whenEnded.then(() => {
        this.connected = false;
      });
      try {
        const act1 = this.act_one_data(node_id);
        if (!act1) throw new Error("act one failed: " + this.errors.join("; "));
        await transport.write(act1);
        const act2 = await this.read_all(ACT_TWO_SIZE);
        const act3 = this.act_two(act2);
        if (!act3) throw new Error("act two failed: " + this.errors.join("; "));
        await transport.write(act3);
      } catch (e) {
        transport.close();
        throw e;
      }
      this.sock = new LNSocket(transport, this.channel, {
        ourKey: this.key,
        theirNodeId: hexToBytes(node_id),
        addr: host,
        opts: { timeout }
      });
    };
    LNSocket2.prototype.connect_and_init = async function(node_id, host) {
      await this.connect(node_id, host);
      await this.perform_init();
    };
    LNSocket2.prototype.read_all = function(n) {
      if (!this.transport) return Promise.reject(new Error("read_all: not connected"));
      return this.transport.readExact(n);
    };
    LNSocket2.prototype.read_header = async function() {
      const header = await this.read_all(18);
      return this.channel.decryptLengthHeader(header);
    };
    LNSocket2.prototype.encrypt = function(dat) {
      return this.channel.encryptMessage(dat);
    };
    LNSocket2.prototype.decrypt = function(dat) {
      return this.channel.decryptMessage(dat);
    };
    LNSocket2.prototype.write = function(dat) {
      this.sock.writeRaw(dat).catch((e) => this._error(e.message));
    };
    LNSocket2.prototype.read = function() {
      return this.sock.readRaw();
    };
    LNSocket2.prototype.recv = async function() {
      const msg = await this.read();
      return [parse_msgtype(msg), msg.slice(2)];
    };
    LNSocket2.prototype.make_default_initmsg = function() {
      return encodeMessage(new Init());
    };
    LNSocket2.prototype.perform_init = async function() {
      await this.read();
      this.write(this.make_default_initmsg());
    };
    LNSocket2.prototype.make_ping_msg = function(num_pong_bytes = 1, ignored_bytes = 1) {
      return encodeMessage(new Ping({ ponglen: num_pong_bytes, byteslen: ignored_bytes }));
    };
    LNSocket2.prototype.ping_pong = async function() {
      this.write(this.make_ping_msg());
      return await this.read();
    };
    LNSocket2.prototype.make_commando_msg = function(opts, req_id = 0) {
      const json = '{"method":' + JSON.stringify(opts.method) + ',"params":' + JSON.stringify(opts.params || {}) + ',"rune":' + JSON.stringify(opts.rune) + ',"id":' + JSON.stringify("d" + req_id) + ',"jsonrpc":"2.0"}';
      return new Writer().u16(COMMANDO_COMMAND).u64(req_id).bytes(utf8Encode(json)).finish();
    };
    LNSocket2.prototype.read_all_rpc = async function() {
      const chunks = [];
      while (true) {
        const [typ, msg] = await this.recv();
        switch (typ) {
          case COMMANDO_REPLY_TERM:
            chunks.push(msg.slice(8));
            return utf8Decode(concatBytes(...chunks));
          case COMMANDO_REPLY_CONT:
            chunks.push(msg.slice(8));
            break;
          case Ping.TYPE:
            this.write(encodeMessage(new Pong({ byteslen: msg[0] << 8 | msg[1] })));
            break;
          default:
            continue;
        }
      }
    };
    LNSocket2.prototype.rpc = function(opts) {
      if (!this._rpc) this._rpc = { next_id: 0, waiting: /* @__PURE__ */ new Map(), pumping: false };
      const req_id = this._rpc.next_id++;
      const reply = new Promise((resolve, reject) => {
        this._rpc.waiting.set(req_id, { chunks: [], resolve, reject });
      });
      this.write(this.make_commando_msg(opts, req_id));
      this._rpc_pump();
      return reply.then((text) => JSON.parse(text));
    };
    LNSocket2.prototype._rpc_pump = async function() {
      const rpc = this._rpc;
      if (rpc.pumping) return;
      rpc.pumping = true;
      try {
        while (rpc.waiting.size > 0) {
          const [typ, msg] = await this.recv();
          if (typ === COMMANDO_REPLY_CONT || typ === COMMANDO_REPLY_TERM) {
            const id = Number(new DataView(msg.buffer, msg.byteOffset, 8).getBigUint64(0));
            const w = rpc.waiting.get(id);
            if (!w) continue;
            w.chunks.push(msg.subarray(8));
            if (typ === COMMANDO_REPLY_TERM) {
              rpc.waiting.delete(id);
              try {
                w.resolve(utf8Decode(concatBytes(...w.chunks)));
              } catch (e) {
                w.reject(e);
              }
            }
          } else if (typ === Ping.TYPE) {
            this.write(encodeMessage(new Pong({ byteslen: msg[0] << 8 | msg[1] })));
          }
        }
      } catch (e) {
        for (const w of rpc.waiting.values()) w.reject(e);
        rpc.waiting.clear();
      } finally {
        rpc.pumping = false;
      }
    };
    LNSocket2.prototype.disconnect = function() {
      if (this.connected === true && this.transport) {
        this.transport.close();
        this.connected = false;
        return true;
      }
      return false;
    };
    LNSocket2.prototype.destroy = function() {
      this.disconnect();
    };
  }
});

// src/index.js
var src_exports = {};
__export(src_exports, {
  COMMANDO_COMMAND: () => COMMANDO_COMMAND,
  COMMANDO_REPLY_CONT: () => COMMANDO_REPLY_CONT,
  COMMANDO_REPLY_TERM: () => COMMANDO_REPLY_TERM,
  CommandoClient: () => CommandoClient,
  CommandoCommand: () => CommandoCommand,
  CustomMessage: () => CustomMessage,
  DEFAULT_CONFIG: () => DEFAULT_CONFIG,
  DEFAULT_PORT: () => DEFAULT_PORT,
  DEFAULT_TOR: () => DEFAULT_TOR,
  ErrorMessage: () => ErrorMessage,
  Init: () => Init,
  LNSocket: () => LNSocket,
  LNSocketError: () => LNSocketError,
  LegacyLNSocket: () => LNSocket2,
  PeerChannelEncryptor: () => PeerChannelEncryptor,
  Ping: () => Ping,
  Pong: () => Pong,
  Reader: () => Reader,
  RpcError: () => RpcError,
  UnknownMessage: () => UnknownMessage,
  WarningMessage: () => WarningMessage,
  Writer: () => Writer,
  bytesToHex: () => bytesToHex,
  decodeMessage: () => decodeMessage,
  default: () => load_lnsocket,
  encodeMessage: () => encodeMessage,
  generateSecretKey: () => generateSecretKey,
  getPublicKey: () => getPublicKey,
  hexToBytes: () => hexToBytes,
  isValidPublicKey: () => isValidPublicKey,
  isValidSecretKey: () => isValidSecretKey,
  lnsocket_init: () => lnsocket_init,
  parseAddress: () => parseAddress,
  parseCommandoResponse: () => parseCommandoResponse,
  readCommandoReply: () => readCommandoReply
});
var init_src = __esm({
  "src/index.js"() {
    init_legacy();
    init_lnsocket();
    init_commando();
    init_msgs();
    init_noise();
    init_errors();
    init_addr();
    init_transport();
    init_bytes();
  }
});

// build/node-entry.cjs
var api = (init_src(), __toCommonJS(src_exports));
var factory = api.default;
for (const [k, v] of Object.entries(api)) if (k !== "default") factory[k] = v;
module.exports = factory;
