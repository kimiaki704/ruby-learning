// Markdown の 1 ページを、HTML にする
import { readFileSync } from 'node:fs';
import { posix as path } from 'node:path';
import hljs from 'highlight.js';
import MarkdownIt from 'markdown-it';

const escape = (text) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// 見出しの行き先の名前。GitHub と同じ付け方
function slugger() {
  const used = new Map();
  return (text) => {
    const slug = text
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '')
      .replace(/ /g, '-');
    const n = used.get(slug) ?? 0;
    used.set(slug, n + 1);
    return n ? `${slug}-${n}` : slug;
  };
}

// PNG の先頭に書いてある、幅と高さ
const sizeOf = (file) => {
  const head = readFileSync(file).subarray(16, 24);
  return { width: head.readUInt32BE(0), height: head.readUInt32BE(4) };
};

const plain = (token) =>
  token.children
    .map((t) => (['text', 'code_inline'].includes(t.type) ? t.content : t.type === 'softbreak' ? ' ' : ''))
    .join('');

const md = new MarkdownIt({
  html: true,
  highlight: (code, lang) =>
    hljs.getLanguage(lang) && lang !== 'text'
      ? hljs.highlight(code, { language: lang, ignoreIllegals: true }).value
      : escape(code),
});
// 生の HTML は、強調だけを通す
md.renderer.rules.html_inline = (tokens, i) =>
  /^<\/?strong>$/.test(tokens[i].content) ? tokens[i].content : escape(tokens[i].content);
md.renderer.rules.html_block = (tokens, i) => tokens[i].meta?.trusted ?? '';
md.renderer.rules.table_open = () => '<div class="table"><table>';
md.renderer.rules.table_close = () => '</table></div>';

md.renderer.rules.hands = (tokens, i) => `<span class="hands">${tokens[i].meta.tag}</span>`;
md.renderer.rules.task = (tokens, i) =>
  `<input type="checkbox"${tokens[i].meta.name ? ` aria-label="${escape(tokens[i].meta.name)}"` : ''}>`;
md.renderer.rules.label_open = () => '<label>';
md.renderer.rules.label_close = () => '</label>';

const { Token } = new md.core.State('', md, {});
const make = (type, meta) => Object.assign(new Token(type, '', 0), { meta });
const block = (html, meta) => make('html_block', { trusted: html, ...meta });

const ONLY_GITHUB = '<!-- 次の段落は、GitHub で読む人だけに見せる -->';
const FIGURE = /^動かせる図：/;
const HANDS = /^(やってみよう|実験)：(.+)$/;
const EXERCISE = /^((?:\d+|補)-\d+) (★+) (.+)$/;
const NUMBERS = /(?<![\d.])(?:\d+|補)-\d+(?![\d.])/g;

// 演習と解答を行き来できるように、番号ごとの行き先を先に集める
export function collectExercises(pages) {
  const questions = new Map();
  const answers = new Map();
  for (const page of pages) {
    const slug = slugger();
    const tokens = md.parse(page.body, {});
    tokens.forEach((token, i) => {
      if (token.type !== 'heading_open') return;
      const text = plain(tokens[i + 1]);
      const href = `${page.path}#${slug(text)}`;
      const question = text.match(EXERCISE);
      if (question) questions.set(question[1], { href, title: question[3] });
      if (page.kind === 'answers')
        for (const number of text.match(NUMBERS) ?? []) answers.set(number, { href, title: text });
    });
  }
  return { questions, answers };
}

// link(行き先) は、いまのページから見た相対の番地。figure(名前) は、動かせる図の HTML
export function render(page, { docs, link, figure, pathOf, questions, answers }) {
  const env = {};
  const source = md.parse(page.body, env);
  const slug = slugger();
  const tokens = [];
  const toc = [];
  const sections = [{ id: '', title: '', text: [] }];
  const figures = [];
  let pending = null; // 演習の終わりに置く、解答へのリンク

  const flush = () => {
    if (pending)
      tokens.push(
        block(`<p class="to-answer"><a href="${link(pending.href)}">${pending.number} の解答を見る</a></p>\n`),
      );
    pending = null;
  };

  for (let i = 0; i < source.length; i += 1) {
    const token = source[i];
    const inline = source[i + 1];
    if (token.type === 'html_block' && token.content.trim() === ONLY_GITHUB) {
      i += 3;
      continue;
    }

    if (token.type === 'paragraph_open' && token.level === 0) {
      const id = FIGURE.test(plain(inline)) && inline.content.match(/#(ch\d+-[a-z]+)\)$/)?.[1];
      if (id) {
        const { html, keepsImage } = figure(id);
        // すぐ上の静止画は、同じ内容なので置きかえる
        const last = tokens.at(-1);
        if (!keepsImage && last?.meta?.image) tokens.pop();
        tokens.push(block(html));
        figures.push(id);
        i += 2;
        continue;
      }
      const [image, ...others] = inline.children;
      if (image?.type === 'image' && !others.length) {
        const file = path.join(path.dirname(page.file), image.attrGet('src'));
        const { width, height } = sizeOf(path.join(docs, file));
        const html = `<figure class="still"><img src="${link(file)}" alt="" width="${width / 2}" height="${height / 2}" loading="lazy"><figcaption>${escape(image.content)}</figcaption></figure>\n`;
        tokens.push(block(html, { image: true }));
        sections.at(-1).text.push(image.content);
        i += 2;
        continue;
      }
    }

    if (token.type === 'heading_open') {
      flush();
      const text = plain(inline);
      const id = slug(text);
      const hands = text.match(HANDS);
      const exercise = text.match(EXERCISE);
      token.attrSet('id', id);
      if (token.level === 0 && ['h2', 'h3'].includes(token.tag)) toc.push({ id, level: token.tag, text });
      sections.push({ id, title: text, text: [] });
      tokens.push(token, inline, source[i + 2]);
      // 手を動かす所は、見出しの頭に黄色い印を付ける
      if (hands || exercise || text === 'やってみよう') {
        const [tag, rest] = exercise
          ? [`${exercise[1]} ${exercise[2]}`, exercise[3]]
          : hands
            ? [hands[1], hands[2]]
            : [text, ''];
        const first = inline.children.find((t) => t.type === 'text');
        first.content = first.content.slice(text.length - rest.length);
        inline.children.unshift(make('hands', { tag }));
      }
      if (exercise) pending = { number: exercise[1], href: answers.get(exercise[1]).href };
      if (page.kind === 'answers') {
        const asked = (text.match(NUMBERS) ?? []).map((number) => ({ number, ...questions.get(number) }));
        if (asked.length) {
          const list = asked
            .map(({ number, href, title }) => `<a href="${link(href)}">${number} ${escape(title)}</a>`)
            .join('、');
          tokens.push(block(`<p class="to-question">問題：${list}</p>\n`));
        }
      }
      i += 2;
      continue;
    }

    if (token.type === 'inline') {
      sections.at(-1).text.push(plain(token));
      // 「- [ ] 」で始まる項目は、印を付けられるようにする
      const first = token.children[0];
      const task = first?.type === 'text' && first.content.match(/^\[([ x])\] ?/);
      if (task) {
        first.content = first.content.slice(task[0].length);
        // 文字を押しても印が付くようにする。リンクがある項目は、四角だけで付ける
        if (token.children.some((t) => t.type === 'link_open'))
          token.children.unshift(make('task', { name: plain(token).trim() }));
        else token.children = [make('label_open'), make('task', {}), ...token.children, make('label_close')];
        tokens.findLast((t) => t.type === 'list_item_open').attrSet('class', 'task');
      }
      for (const child of token.children) {
        if (child.type !== 'link_open') continue;
        const href = child.attrGet('href');
        const id = href.match(/^https:\/\/[\w-]+\.github\.io\/backend-lab\/.*#(ch\d+-[a-z]+)$/)?.[1];
        const local = !/^[a-z]+:|^#/i.test(href) && path.join(path.dirname(page.file), href);
        if (id) child.attrSet('href', link(`${figure(id).page}#${id}`));
        else if (local && /\.md(#|$)/.test(local)) child.attrSet('href', link(pathOf(local)));
      }
    }
    // 左上が空の表では、空のマスを見出しにしない
    if (token.type === 'th_open' && !inline.content) {
      token.tag = 'td';
      source[i + 2].tag = 'td';
    }
    if (token.type === 'fence') sections.at(-1).text.push(token.content);
    tokens.push(token);
  }
  flush();
  return { html: md.renderer.render(tokens, md.options, env), toc, figures, sections };
}
