// 第 22 章「トランザクション」の図：2 人が同時に在庫を減らすと、何が起きるか。守り方ごとの流れ
import { useState } from 'react';
import { C, soft, Fig, Row, Note, Btn, Play } from './parts.jsx';

const M = [
  {
    t: '読んでから書く',
    wf: 99,
    we: 0,
    k: [],
    s: [
      { a: 1, b: 0, q: 20, z: 0, t: '20 と読む', d: 'A さんが在庫を読みました。20 枚です。' },
      { a: 1, b: 2, q: 20, z: 0, t: '20 と読む', d: 'ほとんど同時に、B さんも読みました。こちらも 20 枚です。' },
      {
        a: 0,
        b: 1,
        q: 19,
        z: 1,
        t: '20 − 1 = 19 と書く',
        d: 'A さんが 1 枚買って、19 と書きました。ここまでは、正しい動きです。',
      },
      {
        a: 2,
        b: 1,
        q: 19,
        z: 2,
        bad: 1,
        t: '20 − 1 = 19 と書く',
        d: 'B さんも、さっき読んだ 20 から 1 を引きました。2 枚売れたのに、在庫は 1 枚しか減っていません。',
      },
    ],
  },
  {
    t: '1 つの SQL で減らす',
    wf: 1,
    we: 3,
    k: [
      { f: 0, e: 2 },
      { f: 3, e: 4 },
    ],
    s: [
      {
        a: 0,
        b: 1,
        q: 19,
        z: 0,
        t: 'いまの値から 1 を引いて',
        d: 'A さんは値を読まず、引き算ごとデータベースに頼みます。19 になり、行に A さんのロックがかかりました。',
      },
      {
        a: 2,
        b: 1,
        q: 19,
        z: 0,
        t: 'いまの値から 1 を引いて',
        d: 'B さんも同じことを頼みました。行はロックされているので、ここで待ちます。',
      },
      { a: 0, b: 1, q: 19, z: 1, t: 'COMMIT', d: 'A さんが確定しました。ロックが外れ、B さんの番になります。' },
      {
        a: 1,
        b: 2,
        q: 18,
        z: 1,
        t: '19 から引いて 18',
        d: 'データベースは、最新の 19 から引きます。古い 20 が使われることは、ありません。',
      },
      { a: 2, b: 1, q: 18, z: 2, t: 'COMMIT', d: '2 枚売れて、在庫も 2 枚減りました。' },
    ],
  },
  {
    t: 'FOR UPDATE で押さえる',
    wf: 1,
    we: 3,
    k: [
      { f: 0, e: 2 },
      { f: 3, e: 4 },
    ],
    s: [
      {
        a: 1,
        b: 0,
        q: 20,
        z: 0,
        t: '20 と読む（FOR UPDATE）',
        d: 'A さんは、読むときに行を押さえます。COMMIT するまで、ほかの人はこの行を書き換えられません。',
      },
      {
        a: 2,
        b: 1,
        q: 20,
        z: 0,
        t: '読みたい（FOR UPDATE）',
        d: 'B さんも押さえながら読もうとしましたが、先に A さんがいるので、列に並びます。',
      },
      { a: 0, b: 1, q: 19, z: 1, t: '19 と書いて COMMIT', d: 'A さんが 19 と書いて、確定しました。ロックが外れます。' },
      {
        a: 1,
        b: 2,
        q: 19,
        z: 1,
        t: '19 と読む',
        d: 'B さんが読めたのは、新しい 19 です。今度は、B さんが押さえています。',
      },
      { a: 2, b: 1, q: 18, z: 2, t: '18 と書いて COMMIT', d: '2 枚売れて、在庫も 2 枚減りました。' },
    ],
  },
  {
    t: '番号で確かめる',
    wf: 99,
    we: 0,
    k: [],
    s: [
      {
        a: 1,
        b: 0,
        q: 20,
        z: 0,
        v: 7,
        t: '20 と読む（version 7）',
        d: '値と一緒に、行の番号も読みます。ロックはかけません。楽観的ロックと呼ばれる方法です。',
      },
      { a: 1, b: 2, q: 20, z: 0, v: 7, t: '20 と読む（version 7）', d: 'B さんも、同じ番号を読みました。' },
      {
        a: 0,
        b: 1,
        q: 19,
        z: 1,
        v: 8,
        t: 'version 7 なら 19 に',
        d: '番号は 7 のままだったので、A さんは書けました。番号が 8 に進みます。',
      },
      {
        a: 2,
        b: 1,
        q: 19,
        z: 1,
        v: 8,
        bad: 1,
        t: 'version 7 なら 19 に',
        d: '番号はもう 8 なので、UPDATE 0、つまり 1 行も変わりません。先を越されたことが、B さんに分かります。',
      },
      { a: 1, b: 2, q: 19, z: 1, v: 8, t: '19 と読む（version 8）', d: 'B さんは、もう一度読み直します。' },
      {
        a: 2,
        b: 1,
        q: 18,
        z: 2,
        v: 9,
        t: 'version 8 なら 18 に',
        d: '今度は書けました。2 枚売れて、在庫も 2 枚減りました。',
      },
    ],
  },
];

const X = (i) => 100 + i * 240;
const Y = (i) => 74 + i * 40;

export default function Ch22Lost() {
  const [m, setM] = useState(0);
  const [n, setN] = useState(0);
  const g = M.at(m);
  const s = g.s;
  const v = s.at(n);
  const end = n === s.length - 1;
  const H = 312;
  const chip = (t, x, c) => (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'baseline',
        gap: 8,
        padding: '3px 14px',
        borderRadius: 8,
        border: `1px solid ${C.line}`,
      }}
    >
      <span style={{ fontSize: 13, color: C.quiet }}>{t}</span>
      <b style={{ fontSize: 17, color: c || C.ink }}>{x}</b>
    </span>
  );
  return (
    <Fig t={m === 0 ? '同じ値を読んで書くと、1 人分が消える' : '守り方によって、B さんの進み方が変わる'}>
      <Row>
        {M.map((x, i) => (
          <Btn
            key={x.t}
            t={x.t}
            on={i === m}
            go={() => {
              setM(i);
              setN(0);
            }}
          />
        ))}
      </Row>
      <svg
        viewBox={`0 0 680 ${H}`}
        role="img"
        aria-label="2 人が同時に在庫を減らすときの流れ"
        style={{ display: 'block', width: '100%' }}
      >
        {['A さん', 'tickets の行', 'B さん'].map((t, i) => {
          const on = v.a === i || v.b === i;
          return (
            <g key={t}>
              <line x1={X(i)} x2={X(i)} y1="34" y2={H - 2} stroke={C.line} strokeDasharray="2 5" />
              <rect x={X(i) - 66} y="3" width="132" height="31" rx="8" fill={C.card} />
              <rect
                x={X(i) - 66}
                y="3"
                width="132"
                height="31"
                rx="8"
                fill={C.a}
                fillOpacity={on ? 0.14 : 0}
                stroke={on ? C.a : C.line}
                strokeWidth={on ? 2 : 1.25}
              />
              <text x={X(i)} y="23" textAnchor="middle" fontSize="14" fontWeight="600" fill={C.ink}>
                {t}
              </text>
            </g>
          );
        })}
        {g.k.map((q) =>
          n >= q.f ? (
            <rect
              key={q.f}
              x={X(1) - 5}
              y={Y(q.f)}
              width="10"
              height={(Math.min(n, q.e) - q.f) * 40 + (n < q.e ? 16 : 0)}
              rx="3"
              fill={q.f ? C.good : C.a}
              fillOpacity="0.55"
            />
          ) : null,
        )}
        {n >= g.wf ? (
          <rect
            x={X(2) - 5}
            y={Y(g.wf)}
            width="10"
            height={(Math.min(n, g.we) - g.wf) * 40 + (n < g.we ? 16 : 0)}
            rx="3"
            fill={C.warn}
            fillOpacity="0.6"
          />
        ) : null}
        {s.map((w, i) => {
          const a = X(w.a);
          const b = X(w.b);
          const q = b > a ? 1 : -1;
          const y = Y(i);
          const on = i === n;
          const c = on ? (w.bad ? C.bad : C.a) : C.line;
          return (
            <g key={i} opacity={i > n ? 0.3 : 1}>
              <text
                x={(a + b) / 2}
                y={y - 7}
                textAnchor="middle"
                fontSize="13.5"
                fontWeight={on ? 600 : 400}
                fill={C.ink}
              >
                {w.t}
              </text>
              <line x1={a + q * 7} x2={b - q * 14} y1={y} y2={y} stroke={c} strokeWidth={on ? 2.5 : 1.25} />
              <path d={`M${b - q * 6} ${y}l${-9 * q} -5v10z`} fill={c} />
            </g>
          );
        })}
      </svg>
      <Row>
        {chip('在庫', v.q, v.bad && m === 0 ? C.bad : '')}
        {chip('売れた数', v.z)}
        {v.v ? chip('version', v.v) : null}
        {end ? (
          <span
            style={{
              padding: '4px 14px',
              borderRadius: 8,
              fontWeight: 600,
              background: soft(m === 0 ? C.bad : C.good, 16),
            }}
          >
            {m === 0 ? '1 枚分、合わない' : '数が合う'}
          </span>
        ) : null}
        {g.k.length ? (
          <span style={{ fontSize: 12.5, color: C.quiet }}>中央の太い線はロック中、右の太い線は待ち</span>
        ) : null}
      </Row>
      <Play n={n} min={0} max={s.length - 1} set={setN} ms={2600} />
      <Note c={v.bad ? C.bad : C.a}>{v.d}</Note>
    </Fig>
  );
}
