const ts = require('./node_modules/typescript/lib/typescript.js');
const fs = require('fs');
const src = fs.readFileSync('index.js', 'utf8');
const sf = ts.createSourceFile('index.js', src, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
const diags = sf.parseDiagnostics ?? [];
console.log(JSON.stringify(diags.slice(0, 6).map(d => ({ code: d.code, msg: ts.flattenDiagnosticMessageText(d.messageText, ' '), line: sf.getLineAndCharacterOfPosition(d.start).line + 1, col: sf.getLineAndCharacterOfPosition(d.start).character + 1 }))));