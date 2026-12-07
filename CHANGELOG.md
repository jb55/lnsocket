## [0.4.0] - 2026-12-07

### Changed

     - Rewrote lnsocket in pure JS, following the lnsocket-rs design. No wasm or
       C, and crypto comes from @noble. The 0.3 JS API (require('lnsocket'),
       lnsocket_init, connect_and_init, rpc, ...) works unchanged.

### Added

     - LNSocket: typed BOLT 1 messages, Tor (.onion over SOCKS5), connect timeouts
     - CommandoClient: concurrent calls, per-call timeouts, auto-reconnect and retries

### Fixed

     - Concurrent rpc() calls on one connection no longer mix up or lose replies:
       each call gets its own commando request id and replies are matched by it

### Removed

     - The C library, Go and Rust bindings, and the emscripten build. lnsocket-rs
       replaces the C and Rust ones.


## [0.3.2] - 2022-07-15

### Added

     - Added lnsocket_setkey for setting a specific node secret key

[0.3.2]: https://github.com/damus-io/damus/releases/tag/v0.3.2
