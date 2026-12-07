// <script src="dist/js/lnsocket.js"> build: defines lnsocket_init() as the
// emscripten build did, plus a `lnsocket` global with the whole API.
import * as api from '../src/index.js'
globalThis.lnsocket = api
globalThis.lnsocket_init = api.lnsocket_init
