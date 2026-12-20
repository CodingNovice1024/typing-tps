const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');

const outDir = path.join(__dirname, '.out');
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, 'selfcheck.cjs');

esbuild.buildSync({
  entryPoints: [path.join(__dirname, 'selfcheck.ts')],
  outfile: outFile,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node18',
  logLevel: 'silent',
  legalComments: 'none',
});

require(outFile);
