// 第 19 章「結合と集計」の図：JOIN と LEFT JOIN、条件を WHERE と ON に書いたときの違い
import { useState } from 'react';
import { C, soft, Fig, Row, Note, Btn } from './parts.jsx';

const CU = [
  { id: 1, n: '山田' },
  { id: 2, n: '佐藤' },
  { id: 3, n: '鈴木' },
  { id: 4, n: '田中' },
  { id: 5, n: '高橋' },
];
const OR = [
  { id: 1, c: 1, s: 'paid' },
  { id: 2, c: 2, s: 'paid' },
  { id: 3, c: 1, s: 'canceled' },
  { id: 4, c: 3, s: 'paid' },
  { id: 5, c: 1, s: 'paid' },
  { id: 6, c: 4, s: 'pending' },
];

const M = [
  {
    t: 'JOIN',
    a: 'FROM customers c ',
    k: 'JOIN',
    z: ' orders o ON o.customer_id = c.id',
    d: '相手のいる組み合わせだけが残ります。注文のない高橋さんは、出てきません。山田さんは注文が 3 つあるので、3 行になります。',
  },
  {
    t: 'LEFT JOIN',
    a: 'FROM customers c ',
    k: 'LEFT JOIN',
    z: ' orders o ON o.customer_id = c.id',
    d: '左の表の行は、相手がいなくても残ります。高橋さんの行は、右側が NULL で埋まりました。',
  },
  {
    t: 'LEFT JOIN と WHERE',
    a: 'FROM customers c LEFT JOIN orders o ON o.customer_id = c.id ',
    k: `WHERE o.status = 'paid'`,
    z: '',
    d: 'WHERE は、つないだ後に働きます。高橋さんの status は NULL なので、条件に合わず落ちます。せっかく LEFT JOIN で残した行が、消えてしまいました。',
  },
  {
    t: 'LEFT JOIN と ON',
    a: 'FROM customers c LEFT JOIN orders o ON o.customer_id = c.id ',
    k: `AND o.status = 'paid'`,
    z: '',
    d: '条件を ON に書くと、相手を選ぶ段階で働きます。払い終えた注文のない田中さんと高橋さんも、NULL で残ります。',
  },
];

export default function Ch19Join() {
  const [m, setM] = useState(0);
  const [who, setWho] = useState(0);
  const v = M.at(m);
  const used = (o) => m < 3 || o.s === 'paid';
  const rows = CU.flatMap((c) => {
    const hit = OR.filter((o) => o.c === c.id && used(o));
    return hit.length
      ? hit.map((o) => ({ c, o, cut: m === 2 && o.s !== 'paid' }))
      : m === 0
        ? []
        : [{ c, o: null, cut: m === 2 }];
  });
  const left = rows.filter((r) => !r.cut).length;
  const dim = (id) => (who && who !== id ? 0.25 : 1);
  const T = (x, y, t, q, b) => (
    <text x={x} y={y} fontSize={q ? 12 : 13.5} fontWeight={b ? 600 : 400} fill={q ? C.quiet : C.ink}>
      {t}
    </text>
  );
  return (
    <Fig t="相手のいない行を、残すか、落とすか">
      <Row>
        {M.map((x, i) => (
          <Btn key={x.t} t={x.t} on={i === m} go={() => setM(i)} />
        ))}
      </Row>
      <div
        style={{
          padding: '8px 12px',
          borderRadius: 8,
          background: C.tint,
          fontFamily: 'ui-monospace, Menlo, monospace',
          fontSize: 12.5,
        }}
      >
        {v.a}
        <b style={{ padding: '2px 5px', borderRadius: 5, background: soft(C.a, 20) }}>{v.k}</b>
        {v.z}
      </div>
      <svg
        viewBox="0 0 680 246"
        role="img"
        aria-label="相手のいない行を、残すか、落とすか"
        style={{ display: 'block', width: '100%' }}
      >
        {T(2, 14, 'customers（左）', false, true)}
        {T(200, 14, 'orders（右）', false, true)}
        {T(446, 14, `結果は ${left} 行`, false, true)}
        {T(16, 34, 'id', true)}
        {T(44, 34, 'name', true)}
        {T(214, 34, 'id', true)}
        {T(242, 34, 'customer_id', true)}
        {T(322, 34, 'status', true)}
        {T(458, 34, 'name', true)}
        {T(522, 34, 'order_id', true)}
        {T(594, 34, 'status', true)}
        {OR.map((o, i) => {
          const on = used(o);
          return (
            <line
              key={o.id}
              x1="121"
              x2="199"
              y1={55 + (o.c - 1) * 34}
              y2={55 + i * 34}
              stroke={on ? C.a : C.line}
              strokeWidth={on ? 2 : 1.25}
              strokeDasharray={on ? 'none' : '3 4'}
              opacity={dim(o.c)}
            />
          );
        })}
        {CU.map((c, i) => (
          <g
            key={c.id}
            onClick={() => setWho(who === c.id ? 0 : c.id)}
            style={{ cursor: 'pointer' }}
            opacity={dim(c.id)}
          >
            <rect
              x="2"
              y={42 + i * 34}
              width="118"
              height="27"
              rx="6"
              fill={C.card}
              stroke={who === c.id ? C.a : C.line}
              strokeWidth={who === c.id ? 2 : 1.25}
            />
            {T(16, 60 + i * 34, c.id)}
            {T(44, 60 + i * 34, c.n, false, true)}
          </g>
        ))}
        {OR.map((o, i) => (
          <g key={o.id} opacity={used(o) ? dim(o.c) : 0.35}>
            <rect
              x="200"
              y={42 + i * 34}
              width="196"
              height="27"
              rx="6"
              fill={C.card}
              stroke={C.line}
              strokeWidth="1.25"
            />
            {T(214, 60 + i * 34, o.id, false, true)}
            {T(242, 60 + i * 34, o.c)}
            {T(322, 60 + i * 34, o.s)}
          </g>
        ))}
        {rows.map((r, i) => {
          const y = 42 + i * 28;
          return (
            <g key={`${r.c.id}-${r.o ? r.o.id : 0}`} opacity={r.cut ? 0.45 : dim(r.c.id)}>
              <rect x="446" y={y} width="230" height="24" rx="5" fill={C.card} stroke={C.line} />
              {r.o ? null : <rect x="514" y={y + 2} width="160" height="20" rx="4" fill={C.warn} fillOpacity="0.22" />}
              {T(458, y + 17, r.c.n, false, true)}
              {T(522, y + 17, r.o ? r.o.id : 'NULL')}
              {T(594, y + 17, r.o ? r.o.s : 'NULL')}
              {r.cut ? <line x1="440" x2="678" y1={y + 12} y2={y + 12} stroke={C.bad} strokeWidth="2" /> : null}
            </g>
          );
        })}
      </svg>
      <Note c={m === 2 ? C.bad : C.a}>{v.d}</Note>
      <span style={{ fontSize: 12.5, color: C.quiet }}>左の名前を押すと、その人の行だけを目立たせます。</span>
    </Fig>
  );
}
