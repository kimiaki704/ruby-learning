// docs/ の Markdown を、ページの下にある「次へ」のリンクをたどって、読む順に並べる
import { readFileSync } from 'node:fs';
import { posix as path } from 'node:path';

const NEXT = /\[次へ：([^\]]+)\]\(([^)]+)\)\s*$/;
const FOOT = /\n---\n+\[(?:前へ|目次)[^]*$/;

const kindOf = (file) => {
  const name = path.basename(file, '.md');
  if (file === 'README.md') return 'intro';
  if (name === 'README') return 'part';
  if (/^ch\d/.test(name)) return 'chapter';
  return name.startsWith('extra') ? 'extra' : name; // capstone と answers
};

// 出力する HTML の置き場所
const outputOf = (file) =>
  file === 'README.md' ? 'intro.html' : file.replace(/README\.md$/, 'index.html').replace(/\.md$/, '.html');

// 「第 2 章　IP：宛先までパケットを届ける」を、3 つに分ける
const splitTitle = (title) => {
  const [, label = '', rest] = title.match(/^(第 \d+ (?:部|章)|第 0 部・第 1 部|補講)　(.+)$/) ?? [null, '', title];
  const [main, ...sub] = rest.split('：');
  return { label, main, sub: sub.join('：') };
};

function describe(file, link, text) {
  const kind = kindOf(file);
  const title = splitTitle(text.match(/^# (.+)/)[1]);
  const number = Number(file.match(/ch(\d+)/)?.[1] ?? NaN);
  const part = Number(file.match(/^part(\d+)/)?.[1] ?? NaN);
  const page = {
    file,
    path: outputOf(file),
    kind,
    part: Number.isNaN(part) ? null : part,
    number: Number.isNaN(number) ? null : number,
    ...title,
    body: text.replace(/^# .+\n/, '').replace(FOOT, '\n'),
  };
  if (kind === 'intro') return { ...page, main: 'はじめに', name: 'はじめに', mark: '序' };
  // 路線図に出す短い名前は、前後のリンクに使っているもの
  const name = number === 0 ? title.main : link.replace(/^(第\d+(部|章)|補講) /, '');
  const mark = { part: String(part), extra: '補', capstone: '演', answers: '答' }[kind] ?? String(number);
  return { ...page, name, mark };
}

export function readBook(docs) {
  const pages = [];
  for (let file = 'README.md', link = 'はじめに'; file;) {
    const text = readFileSync(path.join(docs, file), 'utf8');
    pages.push(describe(file, link, text));
    const next = text.match(NEXT);
    [link, file] = next ? [next[1], path.join(path.dirname(file), next[2])] : [];
  }
  const parts = [...new Set(pages.map((page) => page.part))]
    .filter((part) => part !== null)
    .map((number) => {
      const own = pages.filter((page) => page.part === number);
      const top = own.find((page) => page.kind === 'part');
      return { number, name: top?.name ?? '準備', top: top ?? own[0], stations: own.filter((page) => page !== top) };
    });
  return { pages, parts };
}
