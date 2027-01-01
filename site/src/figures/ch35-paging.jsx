// 第 35 章「API 設計」の図：「何件目から」と、カーソルで続きを頼むときの違い
import { useState } from 'react';
import { C, soft, mono, Fig, Row, Note, Btn } from './parts.jsx';

const DB = [9, 8, 7, 6, 5, 4, 3, 2, 1];
const ONE = [9, 8, 7];

export default function Ch35Paging() {
  const [db, setDb] = useState(DB);
  const [next, setNext] = useState(10);
  const [o, setO] = useState(ONE);
  const [c, setC] = useState(ONE);
  const last = c.at(-1);
  const end = o.length >= db.length && c.at(-1) <= db.at(-1);
  const more = () => {
    setO([...o, ...db.slice(o.length, o.length + 3)]);
    setC([...c, ...db.filter((x) => x < last).slice(0, 3)]);
  };
  const twice = o.filter((x, i) => o.indexOf(x) !== i);
  const lost = db.filter((x) => x < o.at(0) && x > o.at(-1) && o.indexOf(x) < 0);
  const reset = () => {
    setDb(DB);
    setNext(10);
    setO(ONE);
    setC(ONE);
  };
  const cell = (key, t, k, b) => (
    <div
      key={key}
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        gap: 6,
        padding: '2px 10px',
        borderRadius: 6,
        fontSize: 13,
        border: `1px solid ${k || C.line}`,
        background: k ? soft(k, 15) : C.card,
        fontWeight: k ? 600 : 400,
      }}
    >
      <span>{t}</span>
      {b ? <span style={{ fontSize: 12 }}>{b}</span> : null}
    </div>
  );
  const col = (t, sub, kids, w) => (
    <div style={{ flex: `1 1 ${w}px`, padding: 10, borderRadius: 10, background: C.tint, minHeight: 250 }}>
      <b>{t}</b>
      <div style={{ fontFamily: mono, fontSize: 12, color: C.quiet, minHeight: 38, lineHeight: '19px' }}>{sub}</div>
      <div style={{ display: 'grid', gap: 4 }}>{kids}</div>
    </div>
  );
  return (
    <Fig t="「何件目から」はずれる。「どれの続きか」はずれない">
      <Row>
        <Btn
          t="投稿が 1 件増える"
          off={next > 12}
          go={() => {
            setDb([next, ...db]);
            setNext(next + 1);
          }}
        />
        <Btn t="先頭の投稿が消える" off={db.length < 7} go={() => setDb(db.slice(1))} />
        <Btn t="続きを読む" big={!end} off={end} go={more} />
        <Btn t="最初から" go={reset} />
      </Row>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        {col(
          'サーバーにある投稿',
          '新しい順',
          db.map((x) => cell(x, `投稿 ${x}`, x > 9 ? C.a : '', x > 9 ? '新しい' : '')),
          150,
        )}
        {col(
          '何件目からで頼む',
          `次：LIMIT 3 OFFSET ${o.length}`,
          [
            ...o.map((x, i) =>
              cell(i, `投稿 ${x}`, o.indexOf(x) !== i ? C.bad : '', o.indexOf(x) !== i ? 'また出た' : ''),
            ),
            ...lost.map((x) => cell(`l${x}`, `投稿 ${x}`, C.bad, '抜けた')),
          ],
          190,
        )}
        {col(
          'カーソルで頼む',
          `次：WHERE id < ${last} LIMIT 3`,
          c.map((x) => cell(x, `投稿 ${x}`, '', '')),
          190,
        )}
      </div>
      <Note c={twice.length || lost.length ? C.bad : C.a}>
        {twice.length
          ? `投稿 ${twice.at(0)} が、もう一度出ました。先頭に増えた分だけ、全部が後ろへずれたからです。カーソルのほうは、「最後に見た投稿の続き」と頼むので、ずれません。`
          : lost.length
            ? `投稿 ${lost.at(0)} が、一度も出ませんでした。先頭が消えて、全部が前へずれたからです。`
            : db.at(0) !== 9
              ? 'サーバーの並びが変わりました。ここで「続きを読む」を押すと、どうなるでしょうか。'
              : '1 ページ目の 3 件を読んだ所です。投稿を増やすか消すかしてから、続きを読んでみてください。'}
      </Note>
    </Fig>
  );
}
