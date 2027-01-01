// Genera ../index.html: el juego completo en un solo archivo (npm run build).
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(path.join(root, file), 'utf8');

const result = await build({
  stdin: { contents: "import './standalone/p2p.js'; import './public/js/main.js';", resolveDir: root },
  bundle: true,
  format: 'esm',
  minify: true,
  write: false,
  charset: 'utf8',
  legalComments: 'inline',
  plugins: [{
    name: 'shared',
    setup: (b) => b.onResolve({ filter: /^\/shared\// }, (args) => ({ path: path.join(root, args.path) })),
  }],
});
const code = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');

let html = read('public/index.html');
const swap = (pattern, value) => {
  if (!pattern.test(html)) throw new Error(`No se encontró ${pattern}`);
  html = html.replace(pattern, () => value);
};
swap(/<script type="importmap">[\s\S]*?<\/script>\s*/, '');
swap(/<link rel="stylesheet" href="\/css\/style\.css">/, `<style>\n${read('public/css/style.css')}</style>`);
swap(/<script type="module" src="\/js\/main\.js"><\/script>/, `<script type="module">\n${code}</script>`);
writeFileSync(path.join(root, 'index.html'), html);
console.log(`index.html generado (${Math.round(Buffer.byteLength(html) / 1024)} KB)`);
