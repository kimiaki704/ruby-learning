// ブラウザで動く部分。図、検索、読み終えた印、コードのコピー
import { createRoot, hydrateRoot } from 'react-dom/client';
import { getChecks, getLast, setCheck, setLast } from './checks.js';
import { FIGURES } from './figures/index.js';
import Search from './search.jsx';

const { root } = document.body.dataset;
const main = document.querySelector('main');
const all = (selector) => [...document.querySelectorAll(selector)];

for (const el of all('[data-figure]')) {
  const { View } = FIGURES[el.dataset.figure];
  hydrateRoot(el, <View />);
}
createRoot(document.getElementById('search')).render(<Search root={root} />);

// 読み終えた章は、路線図の丸を塗る
const paint = () => {
  const checks = getChecks();
  for (const link of all('.line a')) link.classList.toggle('done', Boolean(checks[link.dataset.page]));
  for (const box of all('input[data-page]')) box.checked = Boolean(checks[box.dataset.page]);
  const progress = document.getElementById('progress');
  if (!progress) return;
  const pages = all('.line a').filter((link) => link.querySelector('.ring').dataset.kind !== 'answers');
  const done = pages.filter((link) => checks[link.dataset.page]).length;
  progress.hidden = !done;
  progress.textContent = `章、総合演習、補講の ${pages.length} 個のうち、${done} 個を終えました。この記録は、いま使っているブラウザの中だけに残ります。`;
};

for (const label of all('.finish')) label.hidden = false;

// 本文のチェック。章へのリンクが付いた項目は、その章を終えた印と同じものにする
for (const box of all('.task input')) {
  const item = box.closest('.task');
  const link = item.querySelector('a[href$=".html"]');
  const page = link && new URL(link.href).pathname.split('/').slice(-2).join('/');
  if (link && /^(ch\d+|capstone|extra)/.test(page.split('/')[1])) box.dataset.page = page;
  else {
    box.dataset.check = `${main.dataset.path}#${item.textContent.trim().slice(0, 40)}`;
    box.checked = Boolean(getChecks()[box.dataset.check]);
  }
}
document.addEventListener('change', ({ target }) => {
  const key = target.dataset?.page ?? target.dataset?.check;
  if (!key) return;
  setCheck(key, target.checked);
  paint();
});
paint();
window.addEventListener('pageshow', paint);

// 表紙の「続きから読む」
if (main.dataset.path) setLast({ path: main.dataset.path, name: main.dataset.name });
const resume = document.getElementById('resume');
const last = getLast();
if (resume && /^[\w/-]+\.html$/.test(last?.path)) {
  resume.href = root + last.path;
  resume.textContent = `続きから読む：${last.name}`;
  resume.hidden = false;
  resume.parentElement.prepend(resume);
}

// GitHub Pages で見ているときだけ、リポジトリへのリンクを出す
const source = document.getElementById('source');
if (source && location.hostname.endsWith('.github.io')) {
  source.href = `https://github.com/${location.hostname.split('.')[0]}/${location.pathname.split('/')[1]}`;
  source.hidden = false;
}

for (const pre of all('.article pre')) {
  const button = Object.assign(document.createElement('button'), {
    type: 'button',
    className: 'copy',
    textContent: 'コピー',
  });
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(pre.textContent);
      button.textContent = 'コピーしました';
    } catch {
      button.textContent = 'コピーできませんでした';
    }
    setTimeout(() => (button.textContent = 'コピー'), 1600);
  });
  const frame = Object.assign(document.createElement('div'), { className: 'code' });
  pre.replaceWith(frame);
  frame.append(pre, button);
}

// 横にはみ出すコードと表は、キーボードでも動かせるようにする
const wide = all('.article pre, .article .table');
const reach = () => {
  for (const el of wide) {
    if (el.scrollWidth > el.clientWidth) el.tabIndex = 0;
    else el.removeAttribute('tabindex');
  }
};
window.addEventListener('resize', reach);
reach();

// 右の目次で、いま読んでいる所を示す
const marks = new Map(all('.toc a').map((link) => [decodeURIComponent(link.hash.slice(1)), link]));
const headings = all('.article [id]').filter((el) => marks.has(el.id));
if (headings.length) {
  const follow = () => {
    const now = headings.findLast((el) => el.getBoundingClientRect().top < 140) ?? headings[0];
    for (const [id, link] of marks) link.toggleAttribute('data-now', id === now.id);
  };
  document.addEventListener('scroll', follow, { passive: true });
  follow();
}

// 左の目次は、いまの章が見える所まで動かしておく。本文の位置は変えない
const contents = document.getElementById('contents');
const here = contents?.querySelector('[aria-current]');
const showHere = () => {
  const hidden = here.getBoundingClientRect().bottom + 80 - contents.getBoundingClientRect().bottom;
  if (hidden > 0) contents.scrollTop += hidden;
};
if (here) {
  showHere();
  window.addEventListener('hashchange', showHere); // スマートフォンでは、「目次」を押したときに現れる
}
