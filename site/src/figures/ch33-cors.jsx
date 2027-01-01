// 第 33 章「JavaScript」の図：別のオリジンの API を呼んだとき、だれが、何を止めるのか
import { useState } from 'react';
import { C, Fig, Row, Note, Btn, Play } from './parts.jsx';

const M = [
  {
    t: '許しがある',
    s: [
      {
        a: 0,
        b: 1,
        t: 'fetch("…/open")',
        d: 'ページは localhost:3000、API は localhost:9393 にあります。ポート番号が違うので、別のオリジンです。',
      },
      {
        a: 1,
        b: 2,
        t: 'GET /open（Origin 付き）',
        d: 'ブラウザは、どのページから頼まれたかを Origin ヘッダーに書いて送ります。',
      },
      {
        a: 2,
        b: 1,
        t: '200 と、許しのヘッダー',
        d: '返事に access-control-allow-origin: http://localhost:3000 が付いています。「そのページなら、読んでよい」という意味です。',
      },
      { a: 1, b: 0, t: '中身を渡す', ok: 1, d: '許しがあるので、ブラウザは JavaScript に中身を渡します。' },
    ],
  },
  {
    t: '許しがない',
    s: [
      { a: 0, b: 1, t: 'fetch("…/closed")', d: '同じページから、許しを出さない API を呼びます。' },
      { a: 1, b: 2, t: 'GET /closed（Origin 付き）', d: 'リクエストは、ちゃんと送られます。' },
      {
        a: 2,
        b: 1,
        t: '200（許しのヘッダーなし）',
        d: 'API は、ふつうに答えています。返事は、ブラウザまで届きました。',
      },
      {
        a: 1,
        b: 0,
        t: 'TypeError: Failed to fetch',
        bad: 1,
        d: '許しがないので、ブラウザが渡しません。止めているのは、届くことではなく、読むことです。',
      },
    ],
  },
  {
    t: 'DELETE を送る',
    s: [
      { a: 0, b: 1, t: 'fetch（DELETE）', d: 'DELETE は、ふつうのフォームでは送れない、特別なリクエストです。' },
      {
        a: 1,
        b: 2,
        t: 'OPTIONS（送ってもいい？）',
        d: 'ブラウザは、いきなり送らず、先に聞きます。これがプリフライトです。',
      },
      { a: 2, b: 1, t: '許しのヘッダー（DELETE も可）', d: 'API が、このページからの DELETE を許すと答えました。' },
      { a: 1, b: 2, t: 'DELETE /tasks/1', d: 'ここではじめて、本番のリクエストが送られます。' },
      { a: 2, b: 1, t: '204 と、許しのヘッダー', d: '本番の返事にも、許しのヘッダーが要ります。' },
      { a: 1, b: 0, t: '結果を渡す', ok: 1, d: 'JavaScript が、結果を受け取りました。' },
    ],
  },
  {
    t: 'DELETE の許しがない',
    s: [
      { a: 0, b: 1, t: 'fetch（DELETE）', d: '許しを出さない API に、DELETE を送ろうとします。' },
      { a: 1, b: 2, t: 'OPTIONS（送ってもいい？）', d: '先に聞くのは、同じです。' },
      { a: 2, b: 1, t: '許しのヘッダーなし', d: '許すという返事が、ありませんでした。' },
      {
        a: 1,
        b: 0,
        t: 'TypeError: Failed to fetch',
        bad: 1,
        d: '本番の DELETE は、送られてもいません。API の記録に残るのは、OPTIONS だけです。',
      },
    ],
  },
  {
    t: 'curl やアプリ',
    c: 1,
    s: [
      { a: 0, b: 2, t: 'GET /closed', d: 'curl や iOS アプリは、ブラウザを通らずに、直接送ります。' },
      {
        a: 2,
        b: 0,
        t: '200 と中身',
        ok: 1,
        d: '途中で止める人がいないので、そのまま読めます。curl では動くのにブラウザだけで失敗するのは、このためです。',
      },
    ],
  },
];

const X = (i) => 100 + i * 240;
const Y = (i) => 74 + i * 40;
const H = 292;

export default function Ch33Cors() {
  const [m, setM] = useState(0);
  const [n, setN] = useState(0);
  const g = M.at(m);
  const v = g.s.at(n);
  return (
    <Fig t="CORS：止めているのは API ではなく、ブラウザ">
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
      <svg viewBox={`0 0 680 ${H}`} role="img" aria-label="CORS のやり取り" style={{ display: 'block', width: '100%' }}>
        {[g.c ? 'curl・アプリ' : 'JavaScript', 'ブラウザ', 'API'].map((t, i) => {
          const on = v.a === i || v.b === i;
          const off = g.c && i === 1;
          return (
            <g key={t} opacity={off ? 0.25 : 1}>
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
        {g.s.map((w, i) => {
          const a = X(w.a);
          const b = X(w.b);
          const q = b > a ? 1 : -1;
          const y = Y(i);
          const on = i === n;
          const c = on ? (w.bad ? C.bad : w.ok ? C.good : C.a) : C.line;
          return (
            <g key={i} opacity={i > n ? 0.3 : 1}>
              <text
                x={g.c ? X(0) + 120 : (a + b) / 2}
                y={y - 7}
                textAnchor="middle"
                fontSize="13.5"
                fontWeight={on ? 600 : 400}
                fill={C.ink}
              >
                {w.t}
              </text>
              <line x1={a} x2={b - q * 8} y1={y} y2={y} stroke={c} strokeWidth={on ? 2.5 : 1.25} />
              <path d={`M${b} ${y}l${-9 * q} -5v10z`} fill={c} />
            </g>
          );
        })}
      </svg>
      <Play n={n} min={0} max={g.s.length - 1} set={(x) => setN(x)} ms={2600} />
      <Note c={v.bad ? C.bad : v.ok ? C.good : C.a}>{v.d}</Note>
    </Fig>
  );
}
