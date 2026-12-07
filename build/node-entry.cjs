// CommonJS build: require('lnsocket') is the 0.3 factory function, exactly as
// before, with the new API hung off it (require('lnsocket').LNSocket, ...).
const api = require('../src/index.js')
const factory = api.default
for (const [k, v] of Object.entries(api)) if (k !== 'default') factory[k] = v
module.exports = factory
