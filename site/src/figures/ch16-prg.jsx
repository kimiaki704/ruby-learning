// 第 16 章「ルーティングとビュー」の図：書き込んだあとに 303 で移動させると、再読み込みしても増えないこと
import { useState } from 'react';
import { C, soft, Fig, Row, Note, Btn, Play } from './parts.jsx';

const Seq = ({ name, lanes, steps, n }) => {
  const X = (i) => 110 + i * 440;
  const Y = (i) => 72 + i * 40;
  const H = 334;
  const cur = steps.at(n);
  return (
    <svg viewBox={`0 0 680 ${H}`} role="img" aria-label={name} style={{ display: 'block', width: '100%' }}>
      {lanes.map((t, i) => {
        const on = cur.a === i || cur.b === i;
        return (
          <g key={t}>
            <line x1={X(i)} x2={X(i)} y1="34" y2={H - 4} stroke={C.line} strokeDasharray="2 5" />
            <rect x={X(i) - 70} y="3" width="140" height="31" rx="8" fill={C.card} />
            <rect
              x={X(i) - 70}
              y="3"
              width="140"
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
      {steps.map((v, i) => {
        const a = X(v.a);
        const b = X(v.b);
        const d = b > a ? 1 : -1;
        const y = Y(i);
        const on = i === n;
        const c = on ? (v.bad ? C.bad : C.a) : C.line;
        const w = v.t.length * 13.5 + 26;
        const x0 = v.a === 1 ? a - w - 12 : a + 12;
        return (
          <g key={i} opacity={i > n ? 0.38 : 1}>
            {v.a === v.b ? (
              <g>
                <rect x={x0} y={y - 20} width={w} height="28" rx="14" fill={C.card} />
                <rect
                  x={x0}
                  y={y - 20}
                  width={w}
                  height="28"
                  rx="14"
                  fill={c}
                  fillOpacity={on ? 0.14 : 0}
                  stroke={c}
                  strokeWidth={on ? 2 : 1.25}
                />
                <text
                  x={x0 + w / 2}
                  y={y - 1}
                  textAnchor="middle"
                  fontSize="13.5"
                  fontWeight={on ? 600 : 400}
                  fill={C.ink}
                >
                  {v.t}
                </text>
              </g>
            ) : (
              <g>
                <text
                  x={(a + b) / 2}
                  y={y - 7}
                  textAnchor="middle"
                  fontSize="13.5"
                  fontWeight={on ? 600 : 400}
                  fill={C.ink}
                >
                  {v.t}
                </text>
                <line x1={a} x2={b - d * 8} y1={y} y2={y} stroke={c} strokeWidth={on ? 2.5 : 1.25} />
                <path d={`M${b} ${y}l${-9 * d} -5v10z`} fill={c} />
              </g>
            )}
          </g>
        );
      })}
    </svg>
  );
};

const M = [
  {
    t: '303 で移動させる',
    s: [
      { a: 0, b: 1, k: 0, t: 'POST /todos（牛乳）', d: '「牛乳」と打って、追加のボタンを押しました。' },
      { a: 1, b: 1, k: 1, t: '保存する', d: 'サーバーが 1 件保存します。' },
      {
        a: 1,
        b: 0,
        k: 1,
        t: '303、次は /todos を見て',
        d: 'HTML は返しません。「できたから、次は一覧を見に行って」とだけ伝えます。',
      },
      {
        a: 0,
        b: 1,
        k: 1,
        t: 'GET /todos',
        d: 'ブラウザが、自動で一覧を取りに行きます。最後にしたことが、読むだけの GET になりました。',
      },
      { a: 1, b: 0, k: 1, t: '200 と一覧の HTML', d: '一覧が表示されます。' },
      {
        a: 0,
        b: 0,
        k: 1,
        t: '再読み込みする',
        d: '利用者が、再読み込みを押しました。ブラウザは、最後にしたことをくり返します。',
      },
      { a: 0, b: 1, k: 1, t: 'GET /todos', d: 'くり返されたのは GET です。何度読み込んでも、増えません。' },
    ],
  },
  {
    t: 'そのまま HTML を返す',
    s: [
      { a: 0, b: 1, k: 0, t: 'POST /todos（牛乳）', d: '「牛乳」と打って、追加のボタンを押しました。' },
      { a: 1, b: 1, k: 1, t: '保存する', d: 'サーバーが 1 件保存します。' },
      {
        a: 1,
        b: 0,
        k: 1,
        t: '200 と一覧の HTML',
        d: 'POST の返事として、そのまま一覧を返しました。見た目は、ちゃんと動いています。',
      },
      { a: 0, b: 0, k: 1, t: '再読み込みする', d: '利用者が、再読み込みを押しました。最後にしたことは、POST です。' },
      { a: 0, b: 1, k: 1, bad: 1, t: 'POST /todos（牛乳）', d: '同じ POST が、もう一度送られました。' },
      { a: 1, b: 1, k: 2, bad: 1, t: 'また保存する', d: '牛乳が 2 つになりました。これが注文なら、2 重注文です。' },
    ],
  },
];

export default function Ch16Prg() {
  const [m, setM] = useState(0);
  const [n, setN] = useState(0);
  const s = M.at(m).s;
  const v = s.at(n);
  return (
    <Fig t="書き込んだあとは、読むページへ移動させる">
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
      <Seq name="書き込んだあとは、読むページへ移動させる" lanes={['ブラウザ', 'サーバー']} steps={s} n={n} />
      <Row>
        <span style={{ color: C.quiet }}>保存されているもの</span>
        {v.k === 0 ? (
          <span>なし</span>
        ) : (
          [1, 2].slice(0, v.k).map((i) => (
            <span
              key={i}
              style={{
                padding: '2px 14px',
                borderRadius: 14,
                fontWeight: 600,
                border: `1.5px solid ${i === 2 ? C.bad : C.good}`,
                background: soft(i === 2 ? C.bad : C.good, 12),
              }}
            >
              牛乳
            </span>
          ))
        )}
      </Row>
      <Play n={n} min={0} max={s.length - 1} set={setN} ms={2100} />
      <Note c={v.bad ? C.bad : C.a}>{v.d}</Note>
    </Fig>
  );
}
