// 図を React ごと 1 枚の HTML にまとめる。`pnpm build` で ../docs/figures/index.html ができる
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

const { outputFiles } = await build({
  entryPoints: ['src/main.jsx'],
  bundle: true,
  minify: true,
  write: false,
  jsx: 'automatic',
  target: 'es2022',
  charset: 'utf8',
  define: { 'process.env.NODE_ENV': '"production"' },
});
const script = outputFiles[0].text.replaceAll('</script', '<\\/script');
const style = await readFile('src/page.css', 'utf8');

const html = `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>動かせる図｜ゼロから学ぶバックエンド・Web 開発 with Ruby</title>
<style>
${style}</style>
</head>
<body>
<div id="app"></div>
<noscript>この図は、JavaScript で動きます。</noscript>
<script>
${script}</script>
</body>
</html>
`;

await mkdir('../docs/figures', { recursive: true });
await writeFile('../docs/figures/index.html', html);
console.log(`docs/figures/index.html（${Math.round(html.length / 1000)} KB）`);
