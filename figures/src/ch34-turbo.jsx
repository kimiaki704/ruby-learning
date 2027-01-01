// 第 34 章「Hotwire」の図：Turbo の方法ごとに、ページのどこが書き換わるか
import { useEffect, useState } from 'react';
import { C, soft, mono, Fig, Row, Note, Btn } from './parts.jsx';

const M = [
  {
    t: 'Turbo なし',
    k: 31,
    e: 'リンクを押す',
    r: 'ページ全体の HTML',
    s: 'いちばん上へ',
    d: 'ページを捨てて、最初から読み直します。CSS や JavaScript も調べ直すので、一瞬白くなることがあります。',
  },
  {
    t: 'Turbo Drive',
    k: 30,
    e: 'リンクを押す',
    r: 'ページ全体の HTML',
    s: 'いちばん上へ',
    d: '届く HTML は同じですが、body だけを入れ替えます。読み込んだ CSS と JavaScript は、そのまま使い続けます。',
  },
  {
    t: 'モーフィング',
    k: 64 + 128,
    e: '「終わった」を押して、同じページへ戻る',
    r: 'ページ全体の HTML',
    s: 'そのまま',
    d: '新旧の HTML を見比べて、違う所だけを書き換えます。今回は、進み具合と 2 行目だけです。',
  },
  {
    t: 'Turbo Frame',
    k: 8,
    e: '絞り込みの条件を変える',
    r: 'ページ全体の HTML',
    s: 'そのまま',
    d: '返ってきたページから、tasks という名前の枠だけを取り出して入れ替えます。枠の外は、触りません。',
  },
  {
    t: 'Turbo Stream',
    k: 256,
    e: 'コメントを送る',
    r: '「ここに足す」「ここを替える」という指示の並び',
    s: 'そのまま',
    d: 'コメントのページです。一覧の最後に 1 件足し、入力欄を空にします。離れた 2 か所を、1 回の返事で変えます。',
  },
];

export default function Ch34Turbo() {
  const [m, setM] = useState(1);
  const [hot, setHot] = useState(1);
  const v = M.at(m);
  const talk = m === 4;
  useEffect(() => {
    const id = setTimeout(() => setHot(0), 1100);
    return () => clearTimeout(id);
  }, [hot]);
  const go = (i) => {
    setM(i);
    setHot(Date.now());
  };
  const mark = (on) => ({
    borderRadius: 7,
    border: `${on ? 2 : 1}px solid ${on ? C.a : C.line}`,
    margin: on ? 0 : 1,
    background: on ? soft(C.a, hot ? 38 : 13) : C.card,
    transition: 'background .9s',
  });
  const all = m < 2;
  const list = m === 3;
  const line = (t, on, done) => (
    <div
      key={t}
      style={{ padding: '4px 10px', fontSize: 13, textDecoration: done ? 'line-through' : 'none', ...mark(on) }}
    >
      {t}
    </div>
  );
  return (
    <Fig t="色の付いた所だけが、書き換わる">
      <Row>
        {M.map((x, i) => (
          <Btn key={x.t} t={x.t} on={i === m} go={() => go(i)} />
        ))}
      </Row>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
        <div style={{ flex: '1 1 300px', padding: 8, ...mark(m === 0) }}>
          <div style={{ padding: '3px 10px', fontFamily: mono, fontSize: 12, color: C.quiet }}>
            head　CSS・JavaScript
          </div>
          <div style={{ display: 'grid', gap: 6, padding: 8, ...mark(all) }}>
            <div style={{ fontFamily: mono, fontSize: 12, color: C.quiet }}>body</div>
            <b style={{ padding: '0 4px' }}>{talk ? '牛乳を買う' : '引っこしの準備'}</b>
            {talk ? (
              <div style={{ display: 'grid', gap: 5, padding: 7, borderRadius: 7, border: `1px solid ${C.line}` }}>
                <span style={{ fontSize: 12, color: C.quiet }}>comments</span>
                {line('山田：低脂肪でいい？', false)}
                {line('佐藤：いいよ', true)}
              </div>
            ) : (
              <div style={{ display: 'grid', gap: 6 }}>
                {line(m === 2 ? '進み具合　3 件中 2 件' : '進み具合　3 件中 1 件', m === 2)}
                {line(list ? '絞り込み　「本」' : '絞り込み', false)}
                <div
                  style={{
                    display: 'grid',
                    gap: 5,
                    padding: 7,
                    minHeight: 92,
                    alignContent: 'start',
                    boxSizing: 'border-box',
                    ...mark(list),
                  }}
                >
                  <span style={{ fontSize: 12, color: C.quiet }}>枠「tasks」</span>
                  {list ? null : line('箱を買う', false, true)}
                  {line('本を全部入れる', m === 2, m === 2)}
                  {list ? null : line('住所を変える', false)}
                </div>
              </div>
            )}
            {talk ? line('入力欄（空になる）', true) : null}
          </div>
        </div>
        <div style={{ flex: '1 1 240px', display: 'grid', gap: 10, alignContent: 'start' }}>
          {[
            ['きっかけ', v.e],
            ['サーバーが返すもの', v.r],
            ['見ていた位置', v.s],
          ].map(([a, b]) => (
            <div key={a} style={{ padding: '7px 12px', borderRadius: 8, background: C.tint }}>
              <div style={{ fontSize: 12.5, color: C.quiet }}>{a}</div>
              <b>{b}</b>
            </div>
          ))}
        </div>
      </div>
      <Note>{v.d}</Note>
    </Fig>
  );
}
