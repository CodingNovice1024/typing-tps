const esbuild = require('esbuild');

const watch = process.argv.includes('--watch');

/** 扩展宿主：Node/Electron，vscode 走 external；纯 JS 分词库打进 bundle */
const extension = {
  entryPoints: ['src/extension.ts'],
  outfile: 'dist/extension.js',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node18',
  external: ['vscode'],
  sourcemap: false,
  minify: false,
  logLevel: 'info',
  legalComments: 'eof',
};

/** Webview：浏览器 IIFE，注入到面板 HTML 里 */
const webview = {
  entryPoints: ['src/webview/panelMain.ts'],
  outfile: 'media/panel.js',
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: 'es2020',
  sourcemap: false,
  minify: false,
  logLevel: 'info',
};

async function main() {
  if (watch) {
    const a = await esbuild.context(extension);
    const b = await esbuild.context(webview);
    await Promise.all([a.watch(), b.watch()]);
    console.log('[typing-tps] watching…');
    return;
  }
  await Promise.all([esbuild.build(extension), esbuild.build(webview)]);
  console.log('[typing-tps] build ok');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
