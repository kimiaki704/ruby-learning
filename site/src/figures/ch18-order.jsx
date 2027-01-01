// 第 18 章「リレーショナルモデルと SQL」の図：SQL が FROM から順に処理され、行が減っていく様子
import { useState } from 'react';
import { C, soft, Fig, Note, Play } from './parts.jsx';

const P = [
  { n: 'りんご', c: '果物', p: 150, g: 0, k: 0 },
  { n: 'みかん', c: '果物', p: 80, g: 0, k: 1 },
  { n: '牛乳', c: '飲み物', p: 220, g: 1, k: 0 },
  { n: 'コーヒー', c: '飲み物', p: 480, g: 1, k: 1 },
  { n: '食パン', c: 'パン', p: 260, g: 2, k: 0 },
  { n: '卵', c: 'NULL', p: 260, g: 3, k: 0 },
  { n: '花束', c: 'NULL', p: 1800, g: 4, k: 0 },
];
const Q = [
  { t: 'SELECT category, max(price) AS top', s: 4 },
  { t: 'FROM products', s: 0 },
  { t: 'WHERE price < 1000', s: 1 },
  { t: 'GROUP BY category', s: 2 },
  { t: 'HAVING count(*) >= 2', s: 3 },
  { t: 'ORDER BY top DESC', s: 5 },
  { t: 'LIMIT 1;', s: 6 },
];
const G = [
  { t: '果物', x: 0, y: 26, h: 92 },
  { t: '飲み物', x: 184, y: 26, h: 92 },
  { t: 'パン', x: 0, y: 134, h: 60 },
  { t: 'NULL', x: 184, y: 134, h: 60 },
];
const R = [
  { c: '果物', v: 150, a: 0, b: 1 },
  { c: '飲み物', v: 480, a: 1, b: 0 },
];

const LEFT = ['7 行', '6 行', '4 つの束', '2 つの束', '2 行', '2 行', '1 行'];

const D = [
  '最初に、products の 7 行を持ってきます。どの列を出すかは、まだ決まっていません。',
  '1 行ずつ調べて、合わない行を落とします。1,800 円の花束が消えました。',
  '同じ分類の行を、1 つの束にまとめます。NULL も、1 つの束になります。',
  '束ごとに調べて、2 行に満たない束を落とします。束になる前に動く WHERE では、count(*) を使えません。',
  'ここではじめて、出す列が決まります。top という別名が生まれるのも、この時です。だから、WHERE では使えません。',
  'top の大きい順に並べます。SELECT より後なので、別名を使えます。',
  '並んだあとで、先頭の 1 行だけを返します。',
];

export default function Ch18Order() {
  const [n, setN] = useState(0);
  return (
    <Fig t="SQL は、書いた順ではなく、この順で処理される">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center' }}>
        <div style={{ flex: '1 1 300px', padding: '10px 8px', borderRadius: 8, background: C.tint }}>
          {Q.map((q) => {
            const on = q.s === n;
            const past = q.s <= n;
            return (
              <div
                key={q.s}
                onClick={() => setN(q.s)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '3px 6px',
                  borderRadius: 6,
                  cursor: 'pointer',
                  background: on ? soft(C.a, 20) : 'transparent',
                  opacity: past ? 1 : 0.65,
                }}
              >
                <span
                  style={{
                    flex: 'none',
                    width: 20,
                    height: 20,
                    borderRadius: 10,
                    display: 'grid',
                    placeItems: 'center',
                    fontSize: 12,
                    fontWeight: 600,
                    border: `1.25px solid ${past ? C.a : C.line}`,
                  }}
                >
                  {q.s + 1}
                </span>
                <span
                  style={{ fontFamily: 'ui-monospace, Menlo, monospace', fontSize: 12.5, fontWeight: on ? 700 : 400 }}
                >
                  {q.t}
                </span>
              </div>
            );
          })}
        </div>
        <svg
          viewBox="0 0 360 246"
          role="img"
          aria-label="段ごとに残る行"
          style={{ flex: '1 1 300px', maxWidth: 420, display: 'block' }}
        >
          <text x="2" y="14" fontSize="12.5" fill={C.quiet}>
            {n < 2 ? 'products の行' : n < 4 ? '分類ごとの束' : '結果の行'}
          </text>
          <text x="356" y="14" textAnchor="end" fontSize="14" fontWeight="700" fill={C.ink}>
            {LEFT.at(n)}
          </text>
          {n === 2 || n === 3
            ? G.map((g, i) => (
                <g key={g.t} opacity={n === 3 && i > 1 ? 0.25 : 1}>
                  <rect
                    x={g.x + 1}
                    y={g.y}
                    width="170"
                    height={g.h}
                    rx="8"
                    fill={C.tint}
                    stroke={n === 3 && i < 2 ? C.good : C.line}
                    strokeWidth={n === 3 && i < 2 ? 2 : 1}
                  />
                  <text x={g.x + 12} y={g.y + 18} fontSize="12.5" fontWeight="600" fill={C.ink}>
                    {g.t}
                  </text>
                  <text x={g.x + 162} y={g.y + 18} textAnchor="end" fontSize="12.5" fill={C.quiet}>
                    {i < 2 ? '2 行' : '1 行'}
                  </text>
                </g>
              ))
            : null}
          {n < 4
            ? P.map((v, i) => {
                const g = G.at(Math.min(3, v.g));
                const x = n < 2 ? 98 : g.x + 8;
                const y = n < 2 ? 24 + i * 31 : g.y + 26 + v.k * 32;
                const o = v.g > 3 ? (n === 0 ? 1 : 0.3) : n === 3 && v.g > 1 ? 0.25 : 1;
                return v.g > 3 && n > 1 ? null : (
                  <g
                    key={v.n}
                    style={{ transition: 'transform .5s', transform: `translate(${x}px, ${y}px)` }}
                    opacity={o}
                  >
                    <rect
                      width="156"
                      height="26"
                      rx="6"
                      fill={C.card}
                      stroke={o < 0.5 ? C.bad : C.line}
                      strokeWidth="1.25"
                    />
                    <text x="10" y="18" fontSize="13" fill={C.ink}>
                      {v.n}
                    </text>
                    <text x="70" y="18" fontSize="12" fill={C.quiet}>
                      {v.c}
                    </text>
                    <text x="146" y="18" textAnchor="end" fontSize="13" fontWeight="600" fill={C.ink}>
                      {v.p}
                    </text>
                  </g>
                );
              })
            : R.map((r) => (
                <g
                  key={r.c}
                  style={{
                    transition: 'transform .5s',
                    transform: `translate(75px, ${62 + (n > 4 ? r.b : r.a) * 48}px)`,
                  }}
                  opacity={n === 6 && r.b ? 0.2 : 1}
                >
                  <rect width="210" height="36" rx="7" fill={C.card} />
                  <rect width="210" height="36" rx="7" fill={C.a} fillOpacity="0.12" stroke={C.a} strokeWidth="1.5" />
                  <text x="16" y="23" fontSize="14" fill={C.ink}>
                    {r.c}
                  </text>
                  <text x="194" y="23" textAnchor="end" fontSize="15" fontWeight="700" fill={C.ink}>
                    {r.v}
                  </text>
                </g>
              ))}
          {n > 3 ? (
            <g>
              <text x="91" y="52" fontSize="12.5" fill={C.quiet}>
                category
              </text>
              <text x="269" y="52" textAnchor="end" fontSize="12.5" fill={C.quiet}>
                top
              </text>
            </g>
          ) : null}
        </svg>
      </div>
      <Play n={n} min={0} max={6} set={setN} ms={2600} />
      <Note>{D.at(n)}</Note>
    </Fig>
  );
}
