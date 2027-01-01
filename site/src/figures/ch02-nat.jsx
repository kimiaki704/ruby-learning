// 第 2 章「IP」の図：家の中の 2 台が同じ住所で外へ出て、返事が正しい台に戻るまで
import { useState } from 'react';
import { C, soft, Fig, Note, Play } from './parts.jsx';

const Box = ({ x, y, w, h, t, d, on, c }) => (
  <g>
    <rect x={x} y={y} width={w} height={h} rx="8" fill={C.card} />
    <rect
      x={x}
      y={y}
      width={w}
      height={h}
      rx="8"
      fill={c || C.a}
      fillOpacity={on ? 0.14 : 0}
      stroke={on ? c || C.a : C.line}
      strokeWidth={on ? 2 : 1.25}
    />
    <text x={x + w / 2} y={y + h / 2 - 3} textAnchor="middle" fontSize="14" fontWeight="600" fill={C.ink}>
      {t}
    </text>
    <text x={x + w / 2} y={y + h / 2 + 15} textAnchor="middle" fontSize="12.5" fill={C.quiet}>
      {d}
    </text>
  </g>
);

const Arr = ({ x1, y1, x2, y2, c }) => {
  const L = Math.hypot(x2 - x1, y2 - y1);
  const u = (x2 - x1) / L;
  const v = (y2 - y1) / L;
  return (
    <g>
      <line x1={x1} y1={y1} x2={x2 - u * 8} y2={y2 - v * 8} stroke={c} strokeWidth="2.5" />
      <path
        d={`M${x2} ${y2}L${x2 - u * 11 - v * 6} ${y2 - v * 11 + u * 6}L${x2 - u * 11 + v * 6} ${y2 - v * 11 - u * 6}z`}
        fill={c}
      />
    </g>
  );
};

const SV = '198.51.100.20:443';

const ST = [
  {
    r: 0,
    f: 0,
    g: 1,
    s: '192.168.1.10:50001',
    w: SV,
    d: 'iPhone が送りました。差出人は、家の中でしか通じないアドレスです。',
  },
  {
    r: 1,
    f: 1,
    g: 2,
    s: '203.0.113.5:61001',
    w: SV,
    k: 1,
    d: 'ルーターは、差出人を自分のアドレスに書き換えて送り出します。同時に「61001 番は iPhone」と対応表に書きます。',
  },
  {
    r: 1,
    f: 2,
    g: 1,
    s: SV,
    w: '203.0.113.5:61001',
    d: 'サーバーは、見えている差出人に返事をします。サーバーから見た相手は、iPhone ではなくルーターです。',
  },
  {
    r: 1,
    f: 1,
    g: 0,
    s: SV,
    w: '192.168.1.10:50001',
    k: 2,
    d: 'ルーターは対応表を見て、61001 番宛ての返事を iPhone に渡します。',
  },
  {
    r: 1,
    f: 3,
    g: 1,
    s: '192.168.1.20:50001',
    w: SV,
    d: '今度は Mac です。たまたま、iPhone と同じ 50001 番を使っています。',
  },
  {
    r: 2,
    f: 1,
    g: 2,
    s: '203.0.113.5:61002',
    w: SV,
    k: 1,
    d: 'ルーターは別の番号 61002 を割り当てるので、混ざりません。サーバーから見ると、アドレスは iPhone のときと同じです。',
  },
  {
    r: 2,
    f: 2,
    g: 1,
    s: SV,
    w: '203.0.113.5:61002',
    d: '返事が戻ってきました。番号だけが、どちらの機器宛てかの手がかりです。',
  },
  { r: 2, f: 1, g: 3, s: SV, w: '192.168.1.20:50001', k: 2, d: '対応表のとおり、Mac に届きました。' },
  {
    r: 2,
    f: 2,
    g: 1,
    s: SV,
    w: '203.0.113.5:61003',
    bad: 1,
    d: '外から、誰も使っていない番号に話しかけてきました。対応表にないので、ルーターは捨てます。家の中へは、外から直接は話しかけられません。',
  },
];

export default function Ch02Nat() {
  const [n, setN] = useState(0);
  const v = ST.at(n);
  const c = v.bad ? C.bad : C.a;
  const L =
    v.f === 0 || v.g === 0
      ? { x: 166, y: 42, X: 265, Y: 88 }
      : v.f === 3 || v.g === 3
        ? { x: 166, y: 166, X: 265, Y: 120 }
        : { x: 415, y: 104, X: 514, Y: 104 };
  const go = v.g === 2 || (v.g === 1 && v.f !== 2);
  const on = (i) => v.f === i || v.g === i;
  const line = (t, s, hot) => (
    <div style={{ display: 'flex', gap: 10 }}>
      <span style={{ width: 48, color: C.quiet }}>{t}</span>
      <b
        style={{
          fontVariantNumeric: 'tabular-nums',
          padding: '0 6px',
          borderRadius: 4,
          background: hot ? soft(C.a, 26) : 'transparent',
        }}
      >
        {s}
      </b>
      {hot ? <span style={{ color: C.quiet, whiteSpace: 'nowrap' }}>書き換えた</span> : null}
    </div>
  );
  return (
    <Fig t="ルーターが差出人を書き換え、返事を取り次ぐ">
      <svg
        viewBox="0 0 680 208"
        role="img"
        aria-label="ルーターが差出人を書き換え、返事を取り次ぐ"
        style={{ display: 'block', width: '100%' }}
      >
        <rect x="2" y="2" width="340" height="204" rx="10" fill={C.tint} />
        <text x="176" y="24" fontSize="12.5" fill={C.quiet}>
          家の中
        </text>
        <text x="514" y="24" fontSize="12.5" fill={C.quiet}>
          インターネット
        </text>
        <Box x={16} y={16} w={150} h={52} t="iPhone" d="192.168.1.10" on={on(0)} />
        <Box x={16} y={140} w={150} h={52} t="Mac" d="192.168.1.20" on={on(3)} />
        <Box x={265} y={72} w={150} h={64} t="ルーター" d="外側 203.0.113.5" on={on(1)} c={c} />
        <Box x={514} y={78} w={150} h={52} t="サーバー" d="198.51.100.20" on={on(2)} />
        {go ? <Arr x1={L.x} y1={L.y} x2={L.X} y2={L.Y} c={c} /> : <Arr x1={L.X} y1={L.Y} x2={L.x} y2={L.y} c={c} />}
      </svg>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        <div style={{ flex: '1 1 300px', padding: '10px 14px', borderRadius: 8, border: `1px solid ${c}` }}>
          <div style={{ fontSize: 12.5, color: C.quiet }}>いま運んでいる封筒</div>
          {line('差出人', v.s, v.k === 1)}
          {line('宛先', v.w, v.k === 2)}
        </div>
        <div style={{ flex: '1 1 240px', padding: '10px 14px', borderRadius: 8, border: `1px solid ${C.line}` }}>
          <div style={{ fontSize: 12.5, color: C.quiet }}>ルーターの対応表</div>
          <div style={{ visibility: v.r > 0 ? 'visible' : 'hidden' }}>
            <b>61001</b> → iPhone の 50001
          </div>
          <div style={{ visibility: v.r > 1 ? 'visible' : 'hidden' }}>
            <b>61002</b> → Mac の 50001
          </div>
        </div>
      </div>
      <Play n={n} min={0} max={8} set={setN} />
      <Note c={c}>{v.d}</Note>
    </Fig>
  );
}
