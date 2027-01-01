// 教科書の中を探す。探すための文字は大きいので、最初に開いたときに読み込む
import { useEffect, useMemo, useRef, useState } from 'react';

const LIMIT = 40;

const load = (root) =>
  new Promise((resolve, reject) => {
    if (window.bookSearch) return resolve(window.bookSearch);
    const script = document.createElement('script');
    script.src = `${root}assets/search.js`;
    script.onload = () => resolve(window.bookSearch);
    script.onerror = reject;
    return document.head.append(script);
  });

// 「TCPサーバー」と打っても「TCP サーバー」が見つかるように、字と字の間の空白は見ない
const toPattern = (word) => new RegExp([...word].map((c) => c.replace(/[\\^$.*+?()[\]{}|]/, '\\$&')).join('\\s*'), 'i');

function find(pages, patterns) {
  const hits = [];
  for (const page of pages) {
    for (const [id, title, text] of page.sections) {
      const head = `${page.name} ${title}`;
      if (!patterns.every((pattern) => pattern.test(head) || pattern.test(text))) continue;
      // 見出しに出てくるものを先に、目次のような「はじめに」は後に見せる
      const count = (where) => patterns.filter((pattern) => pattern.test(where)).length;
      const score = count(title) * 2 + count(head) - (page.path === 'intro.html' ? 1 : 0);
      hits.push({ key: `${page.path}#${id}`, page: page.name, title, text, score });
    }
  }
  return hits.sort((a, b) => b.score - a.score);
}

// 見つかった言葉のまわりだけを抜き出す
function Snippet({ text, patterns }) {
  const any = new RegExp(patterns.map((pattern) => pattern.source).join('|'), 'gi');
  const start = Math.max(0, text.search(any) - 24);
  const part = text.slice(start, start + 110);
  const pieces = [];
  let from = 0;
  for (const { 0: word, index } of part.matchAll(any)) {
    pieces.push(part.slice(from, index), <mark key={index}>{word}</mark>);
    from = index + word.length;
  }
  return (
    <small>
      {start > 0 && '…'}
      {pieces}
      {part.slice(from)}
      {start + 110 < text.length && '…'}
    </small>
  );
}

export default function Search({ root }) {
  const dialog = useRef(null);
  const results = useRef(null);
  const [query, setQuery] = useState('');
  const [pages, setPages] = useState(null);
  const [failed, setFailed] = useState(false);

  const open = () => {
    dialog.current.showModal();
    load(root).then(setPages, () => setFailed(true));
  };

  useEffect(() => {
    const onKey = (event) => {
      const typing = event.target.closest?.('input, textarea, select');
      if (event.key !== '/' || typing || event.metaKey || event.ctrlKey || event.altKey || dialog.current.open) return;
      event.preventDefault();
      open();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // Enter を押したら、1 つ目の結果へ移る。もう一度押すと開く
  const toResults = (event) => {
    event.preventDefault();
    results.current.querySelector('a')?.focus();
  };

  const patterns = useMemo(() => query.normalize('NFKC').split(/\s+/).filter(Boolean).map(toPattern), [query]);
  const hits = useMemo(() => (pages && patterns.length ? find(pages, patterns) : []), [pages, patterns]);

  return (
    <>
      <button type="button" className="search-open" onClick={open}>
        検索
      </button>
      <dialog
        ref={dialog}
        className="search"
        aria-label="教科書の中を探す"
        onClick={(event) => event.target === dialog.current && dialog.current.close()}
      >
        <div>
          <form onSubmit={toResults}>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="例：トランザクション、CORS、find_by"
              aria-label="探す言葉"
            />
            <button type="button" onClick={() => dialog.current.close()}>
              閉じる
            </button>
          </form>
          <p role="status">
            {failed
              ? '読み込めませんでした。ページを開き直してください。'
              : !patterns.length
                ? '言葉を空白で区切ると、全部を含む所を探します。'
                : !pages
                  ? '読み込んでいます。'
                  : hits.length
                    ? `${hits.length} か所に見つかりました。${hits.length > LIMIT ? `はじめの ${LIMIT} か所を出しています。` : ''}`
                    : '見つかりませんでした。短い言葉や、別の言い方で試してください。'}
          </p>
          <ul ref={results}>
            {hits.slice(0, LIMIT).map((hit) => (
              <li key={hit.key}>
                <a href={root + hit.key} onClick={() => dialog.current.close()}>
                  <span>{hit.page}</span>
                  {hit.title && <b>{hit.title}</b>}
                  <Snippet text={hit.text} patterns={patterns} />
                </a>
              </li>
            ))}
          </ul>
        </div>
      </dialog>
    </>
  );
}
