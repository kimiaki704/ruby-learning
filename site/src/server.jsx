// 全部のページの HTML と、検索に使う文字を作る
import { renderToStaticMarkup, renderToString } from 'react-dom/server';
import { readBook } from './book.js';
import { FIGURES } from './figures/index.js';
import { Cover, Page } from './layout.jsx';
import { collectExercises, render } from './markdown.js';

const GALLERY = 'figures/index.html';
const rootOf = (path) => '../'.repeat(path.split('/').length - 1);
const html = (element) => `<!doctype html>\n${renderToStaticMarkup(element)}\n`;

const figureHtml = (id, chapter = '') => {
  const { name, View } = FIGURES[id];
  const title = `<span class="hands">動かせる図</span>${name}`;
  // data-figure の中身は、ブラウザで React が引き継いで動かす
  return `<figure class="play" id="${id}"><figcaption>${title}${chapter}</figcaption><div data-figure="${id}">${renderToString(<View />)}</div></figure>\n`;
};

// 検索サイトなどに出る、ページの説明。章では「この章のゴール」を使う
const descriptionOf = ({ body }) => {
  const goals = body.match(/^## この章のゴール\n+((?:- .+\n)+)/m)?.[1].replace(/^- (.+)\n/gm, '$1。');
  const first = body.split('\n').find((line) => /^[^\s#>|`!*[\-\d<]/.test(line)) ?? '';
  return (goals ?? first).replace(/\*\*|`|\[([^\]]+)\]\([^)]+\)/g, '$1').slice(0, 120);
};

export function renderSite(docs, version) {
  const { pages, parts } = readBook(docs);
  const pathOf = (target) => {
    const [file, hash] = target.split('#');
    const page = pages.find((p) => p.file === file);
    if (!page) throw new Error(`リンク先のページがありません: ${target}`);
    return hash ? `${page.path}#${hash}` : page.path;
  };
  const chapterOf = (id) => pages.find((page) => page.number === Number(id.slice(2, 4)));
  const exercises = collectExercises(pages);
  const files = new Map();
  const search = [];
  const placed = [];

  pages.forEach((page, i) => {
    const root = rootOf(page.path);
    const link = (target) => root + target;
    const figure = (id) => ({ html: figureHtml(id), keepsImage: FIGURES[id].keepsImage, page: chapterOf(id).path });
    const result = render(page, { docs, link, figure, pathOf, ...exercises });
    placed.push(...result.figures);
    search.push({
      path: page.path,
      name: [page.label, page.main].filter(Boolean).join(' '),
      sections: result.sections
        .map(({ id, title, text }) => [id, title, text.join(' ').replace(/\s+/g, ' ')])
        .filter(([, a, b]) => a || b),
    });
    files.set(
      page.path,
      html(
        <Page
          {...{ page, parts, link, root, version, html: result.html, toc: result.toc }}
          prev={pages[i - 1]}
          next={pages[i + 1]}
          description={descriptionOf(page)}
        />,
      ),
    );
  });

  const missing = Object.keys(FIGURES).filter((id) => !placed.includes(id));
  if (missing.length) throw new Error(`本文に置いていない図があります: ${missing.join(', ')}`);

  const root = rootOf(GALLERY);
  const link = (target) => root + target;
  const toc = [];
  const body = parts
    .map((part) => {
      const ids = placed.filter((id) => chapterOf(id).part === part.number);
      if (!ids.length) return '';
      const id = `part${part.number}`;
      toc.push({ id, level: 'h2', text: `${part.number}. ${part.name}` });
      const figures = ids.map((figure) => {
        const chapter = chapterOf(figure);
        return figureHtml(figure, `<a href="${link(chapter.path)}#${figure}">${chapter.label} ${chapter.name}</a>`);
      });
      return `<h2 id="${id}">${part.number}. ${part.name}</h2>\n${figures.join('')}`;
    })
    .join('');
  const gallery = { kind: 'gallery', part: null, path: GALLERY, label: '', main: '動かせる図の一覧', sub: '' };
  files.set(
    GALLERY,
    html(
      <Page
        {...{ page: gallery, parts, link, root, version, toc }}
        html={`<p>教科書に出てくる図のうち、ボタンやつまみで動かせるものを集めました。章の名前を押すと、本文の中の同じ図へ移ります。</p>\n${body}`}
        description="教科書に出てくる、ボタンやつまみで動かせる図の一覧"
      />,
    ),
  );
  files.set('index.html', html(<Cover {...{ parts, version }} link={(target) => target} root="" />));
  return { files, search };
}
