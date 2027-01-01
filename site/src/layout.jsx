// ページの組み立て。ここで作った HTML が、そのまま配られる
import Phrases from './phrases.jsx';
import { TITLE } from './title.js';

const LEAD =
  'TCP で会話するサーバーから始めて、HTTP サーバー、Web フレームワーク、データベースを扱う部品を、まず自分で書きます。そのあとで Rails に進み、API、セキュリティ、本番運用まで学びます。';

// 駅の番号。線の色は部ごとに変わる（book.css の data-part）
const Ring = ({ page }) => (
  <span className="ring" data-part={page.part} data-kind={page.kind}>
    {page.mark}
  </span>
);

const fullName = (page) =>
  page.kind === 'part' ? `${page.label} ${page.main}` : [page.label, page.name].filter(Boolean).join(' ');

// 部ごとの路線図。表紙と、左の目次で使う
function Line({ part, link, current }) {
  return (
    <ol className="line" data-part={part.number}>
      {part.stations.map((page) => (
        <li key={page.path}>
          <a href={link(page.path)} data-page={page.path} aria-current={page === current ? 'page' : undefined}>
            <Ring page={page} />
            <span className="station">
              <Phrases text={page.name} />
            </span>
          </a>
        </li>
      ))}
    </ol>
  );
}

const PartMark = ({ number }) => (
  <span className="part-mark" data-part={number}>
    {number}
  </span>
);

function Sidebar({ parts, page, link }) {
  return (
    <nav id="contents" className="sidebar" aria-label="目次">
      <a className="sidebar-close" href="#top">
        閉じる
      </a>
      <p>
        <a href={link('index.html')}>表紙</a>
        <a href={link('intro.html')} aria-current={page.kind === 'intro' ? 'page' : undefined}>
          はじめに
        </a>
        <a href={link('figures/index.html')} aria-current={page.kind === 'gallery' ? 'page' : undefined}>
          動かせる図の一覧
        </a>
      </p>
      {parts.map((part) => (
        <details key={part.number} open={part.number === page.part}>
          <summary>
            <PartMark number={part.number} />
            {part.name}
          </summary>
          {part.top.kind === 'part' && (
            <a className="part-top" href={link(part.top.path)} aria-current={page === part.top ? 'page' : undefined}>
              この部で学ぶこと
            </a>
          )}
          <Line part={part} link={link} current={page} />
        </details>
      ))}
    </nav>
  );
}

// 章の見出し。駅名標のように、前後のページと、いまの場所を 1 本の線で見せる
function Sign({ page, prev, next, link }) {
  return (
    <header className="sign" data-part={page.part}>
      {page.label && <p>{page.label}</p>}
      <h1>
        <Phrases text={page.main} />
      </h1>
      {page.sub && <p className="sub">{page.sub}</p>}
      {page.mark && (
        <nav className="neighbors" aria-label="前後のページ">
          {prev ? (
            <a rel="prev" href={link(prev.path)}>
              <Ring page={prev} />
              <span className="station">
                <Phrases text={prev.name} />
              </span>
            </a>
          ) : (
            <span />
          )}
          <Ring page={page} />
          {next ? (
            <a rel="next" href={link(next.path)}>
              <Ring page={next} />
              <span className="station">
                <Phrases text={next.name} />
              </span>
            </a>
          ) : (
            <span />
          )}
        </nav>
      )}
    </header>
  );
}

const Sections = ({ toc }) => (
  <ul>
    {toc.map(({ id, level, text }) => (
      <li key={id} className={level}>
        <a href={`#${id}`}>{text}</a>
      </li>
    ))}
  </ul>
);

const CAN_FINISH = {
  chapter: 'この章を終えた（本文と、★・★★ の演習）',
  capstone: '総合演習を終えた',
  extra: '補講を読み終えた',
};

function Ending({ page, next, link }) {
  return (
    <footer className="ending">
      {CAN_FINISH[page.kind] && (
        <label className="finish" hidden>
          <input type="checkbox" data-page={page.path} />
          {CAN_FINISH[page.kind]}
        </label>
      )}
      {next && (
        <a className="next" href={link(next.path)} data-part={next.part}>
          <span>次は</span>
          <Ring page={next} />
          <b>{fullName(next)}</b>
        </a>
      )}
    </footer>
  );
}

function Shell({ title, description, root, version, children }) {
  return (
    <html lang="ja" id="top">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{title}</title>
        <meta name="description" content={description} />
        <link rel="icon" href={`${root}assets/icon.svg`} type="image/svg+xml" />
        <link rel="stylesheet" href={`${root}assets/book.css?${version}`} />
        <script defer src={`${root}assets/book.js?${version}`} />
      </head>
      <body data-root={root}>{children}</body>
    </html>
  );
}

const Bar = ({ link, menu }) => (
  <header className="bar">
    {menu && (
      <a className="menu" href="#contents">
        目次
      </a>
    )}
    <a className="title" href={link('index.html')}>
      {TITLE}
    </a>
    <div id="search" />
  </header>
);

export function Page({ page, prev, next, parts, link, root, version, html, toc, description }) {
  const name = page.kind === 'intro' || page.kind === 'gallery' ? page.main : [page.label, page.main].join('　');
  return (
    <Shell title={`${name}｜${TITLE}`} description={description} root={root} version={version}>
      <a className="skip" href="#main">
        本文へ
      </a>
      <Bar link={link} menu />
      <div className="page">
        <Sidebar parts={parts} page={page} link={link} />
        <main id="main" data-part={page.part} data-path={page.path} data-name={fullName(page)}>
          <Sign page={page} prev={prev} next={next} link={link} />
          {toc.length > 2 && (
            <details className="sections">
              <summary>このページの中身</summary>
              <Sections toc={toc} />
            </details>
          )}
          <div className="article" dangerouslySetInnerHTML={{ __html: html }} />
          <Ending page={page} next={next} link={link} />
        </main>
        {toc.length > 2 && (
          <nav className="toc" aria-label="このページの中身">
            <b>このページの中身</b>
            <Sections toc={toc} />
          </nav>
        )}
      </div>
    </Shell>
  );
}

export function Cover({ parts, link, root, version }) {
  return (
    <Shell title={`${TITLE} with Ruby`} description={LEAD} root={root} version={version}>
      <Bar link={link} />
      <main id="main" className="cover">
        <h1>
          {TITLE} <span>with Ruby</span>
        </h1>
        <p>アプリ開発の経験はあるけれど、サーバー側を基礎から学ぶのは初めて、という人のための教科書です。{LEAD}</p>
        <p className="start">
          <a href={link('intro.html')}>はじめから読む</a>
          <a id="resume" hidden>
            続きから読む
          </a>
        </p>
        <h2>路線図</h2>
        <p>1 本の線が 1 つの部、番号が章です。上の線から順に進みます。</p>
        <p id="progress" hidden />
        <div className="routes">
          {parts.map((part) => (
            <section key={part.number} className="route">
              <h3>
                <a href={link(part.top.path)}>
                  <PartMark number={part.number} />
                  {part.name}
                </a>
              </h3>
              <Line part={part} link={link} />
            </section>
          ))}
        </div>
        <p className="more">
          <a href={link('figures/index.html')}>動かせる図の一覧</a>
          <a id="source" hidden>
            原稿とソース
          </a>
        </p>
      </main>
    </Shell>
  );
}
