// docs/ の Markdown から、教科書のサイトを作る。`pnpm build` で docs/ の中に HTML ができる
import { createHash } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const here = dirname(fileURLToPath(import.meta.url));
const docs = join(here, '../docs');
const shared = { bundle: true, write: false, jsx: 'automatic', charset: 'utf8', absWorkingDir: here };

// 1. ブラウザに配る JavaScript と CSS
const client = await build({
  ...shared,
  entryPoints: { book: 'src/client.jsx' },
  outdir: 'out',
  minify: true,
  target: 'es2022',
  define: { 'process.env.NODE_ENV': '"production"' },
});
const css = await build({ ...shared, entryPoints: { book: 'src/book.css' }, outdir: 'out', minify: true });
const assets = { 'book.js': client.outputFiles[0].contents, 'book.css': css.outputFiles[0].contents };
// 中身が変わったら、古いものを使われないように番号を変える
const version = createHash('sha256').update(assets['book.js']).update(assets['book.css']).digest('hex').slice(0, 8);

// 2. React のページを Node.js で動かして、HTML にする
const temp = join(here, 'node_modules/.site/server.mjs');
const server = await build({
  ...shared,
  entryPoints: ['src/server.jsx'],
  platform: 'node',
  format: 'esm',
  packages: 'external',
});
await mkdir(dirname(temp), { recursive: true });
await writeFile(temp, server.outputFiles[0].contents);
const { renderSite } = await import(pathToFileURL(temp));
const { files, search } = renderSite(docs, version);
await rm(dirname(temp), { recursive: true });

// 3. 書き出す
const icon =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><circle cx="16" cy="16" r="12.5" fill="#fff" stroke="#b3133c" stroke-width="5"/><text x="16" y="21.5" text-anchor="middle" font-family="sans-serif" font-size="15" font-weight="700" fill="#111">0</text></svg>\n';
const output = new Map([
  ...files,
  ...Object.entries(assets).map(([name, contents]) => [`assets/${name}`, contents]),
  ['assets/search.js', `window.bookSearch = ${JSON.stringify(search)};\n`],
  ['assets/icon.svg', icon],
]);
for (const [name, contents] of output) {
  const file = join(docs, name);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, contents);
}
console.log(`${files.size} ページを docs/ に書き出しました`);
