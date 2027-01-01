// 第 47 章「性能計測」の図：遅い件の数を変えて、平均、p50、p95、p99 の動きを比べる
import { useState } from 'react';
import { C, Fig, Row, Note, Btn } from './parts.jsx';

export default function Ch47Pct() {
  const [k, setK] = useState(5);
  const [sorted, setSorted] = useState(true);
  const fast = 0.05;
  const slow = 3;
  const at = (r) => (r > 100 - k ? slow : fast);
  const mean = ((100 - k) * fast + k * slow) / 100;
  const hit = Math.round((1 - Math.pow(1 - k / 100, 10)) * 100);
  const h = (v) => Math.max(3, (v / slow) * 118);
  const W = 6.1;
  const mark = (r, t) => (
    <g key={t}>
      <line x1={34 + r * W - 1} x2={34 + r * W - 1} y1="22" y2="150" stroke={C.ink} strokeDasharray="3 3" />
      <text
        x={34 + r * W - 1}
        y="15"
        textAnchor={r > 97 ? 'start' : r > 90 ? 'end' : 'middle'}
        fontSize="13"
        fontWeight="600"
        fill={C.ink}
      >
        {t}
      </text>
    </g>
  );
  const chip = (t, v, c) => (
    <div
      key={t}
      style={{
        flex: '1 1 110px',
        padding: '5px 12px',
        borderRadius: 8,
        border: `1px solid ${C.line}`,
        borderTop: `3px solid ${c}`,
      }}
    >
      <div style={{ fontSize: 12.5, color: C.quiet }}>{t}</div>
      <b style={{ fontSize: 18 }}>{v.toFixed(2)}</b> 秒
    </div>
  );
  return (
    <Fig t="平均は、遅い人を隠してしまう">
      <Row>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          3 秒かかる件
          <input
            type="range"
            min="0"
            max="20"
            value={k}
            onChange={(e) => setK(Number(e.target.value))}
            style={{ width: 150, accentColor: C.a }}
          />
          <b style={{ minWidth: 86 }}>100 件中 {k}</b>
        </label>
        <Btn t="来た順" on={!sorted} go={() => setSorted(false)} />
        <Btn t="小さい順に並べる" on={sorted} go={() => setSorted(true)} />
      </Row>
      <svg viewBox="0 0 680 176" role="img" aria-label="100 件の応答時間" style={{ display: 'block', width: '100%' }}>
        <text x="0" y={150 - h(3) + 5} fontSize="12" fill={C.quiet}>
          3 秒
        </text>
        <text x="8" y="157" fontSize="12" fill={C.quiet}>
          0
        </text>
        <line x1="32" x2="646" y1="150.5" y2="150.5" stroke={C.line} />
        {Array.from({ length: 100 }, (_, i) => {
          const v = at(i + 1);
          const p = sorted ? i : (i * 37) % 100;
          return (
            <g key={i} style={{ transition: 'transform .7s', transform: `translate(${34 + p * W}px, 0px)` }}>
              <rect x="0" y={150 - h(v)} width={W - 1.4} height={h(v)} fill={v > 1 ? C.bad : C.a} fillOpacity="0.8" />
            </g>
          );
        })}
        <line
          x1="32"
          x2="646"
          y1={150 - (mean / slow) * 118}
          y2={150 - (mean / slow) * 118}
          stroke={C.warn}
          strokeWidth="2"
        />
        <text x="0" y={Math.min(141, 154 - (mean / slow) * 118)} fontSize="12" fontWeight="600" fill={C.ink}>
          平均
        </text>
        {sorted ? [mark(50, 'p50'), mark(95, 'p95'), mark(99, 'p99')] : null}
        <text x="34" y="170" fontSize="12" fill={C.quiet}>
          {sorted ? '速い' : '先に来た'}
        </text>
        <text x="644" y="170" textAnchor="end" fontSize="12" fill={C.quiet}>
          {sorted ? '遅い' : '後に来た'}
        </text>
      </svg>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {chip('平均', mean, C.warn)}
        {chip('p50', at(50), at(50) > 1 ? C.bad : C.a)}
        {chip('p95', at(95), at(95) > 1 ? C.bad : C.a)}
        {chip('p99', at(99), at(99) > 1 ? C.bad : C.a)}
      </div>
      <Note>
        {k === 0
          ? '全員が速いときは、どの数字も同じです。'
          : `平均は ${mean.toFixed(2)} 秒ですが、実際にその長さだった人は、一人もいません。1 つの画面で API を 10 回呼ぶなら、${hit}% の人が、どこかで 3 秒待ちます。`}
      </Note>
    </Fig>
  );
}
