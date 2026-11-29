// Dónde se publica la plataforma. Antes del lanzamiento: base "/beta", salida "beta/".
// Para lanzar: base "" y salida "site/" en config.json (y wrangler.jsonc sirve ./site).
// Las variables NW_BASE y NW_OUT tienen prioridad, para pruebas.
'use strict';
const c = require('./config.json');
module.exports = { base: process.env.NW_BASE ?? c.base, out: process.env.NW_OUT || c.out };
