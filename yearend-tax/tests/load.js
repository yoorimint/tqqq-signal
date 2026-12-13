const fs = require('fs'), vm = require('vm');
const html = fs.readFileSync(process.argv[2] || require('path').join(__dirname, '..', 'index.html'), 'utf8');
const m = html.match(/<script id="tax-engine">([\s\S]*?)<\/script>/);
const ctx = { console }; ctx.globalThis = ctx; vm.createContext(ctx);
vm.runInContext(m[1], ctx);
module.exports = ctx.TaxEngine;
