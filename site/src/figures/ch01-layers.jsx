// 第 1 章「全体像」の図：アプリのデータが、層を下りるたびに包まれ、着いた先で開けられるまで
import { useState } from 'react';
import { C, Fig, Note, Play } from './parts.jsx';

const Box = ({ x, y, w, h, t, d, on }) => (
  <g>
    <rect x={x} y={y} width={w} height={h} rx="8" fill={C.card} />
    <rect
      x={x}
      y={y}
      width={w}
      height={h}
      rx="8"
      fill={C.a}
      fillOpacity={on ? 0.14 : 0}
      stroke={on ? C.a : C.line}
      strokeWidth={on ? 2 : 1.25}
    />
    <text x={x + w / 2} y={y + h / 2 + (d ? -3 : 5)} textAnchor="middle" fontSize="14" fontWeight="600" fill={C.ink}>
      {t}
    </text>
    {d ? (
      <text x={x + w / 2} y={y + h / 2 + 15} textAnchor="middle" fontSize="12" fill={C.quiet}>
        {d}
      </text>
    ) : null}
  </g>
);

const SEG = [
  { t: 'フレーム', d: '隣の機器宛て', x: 8, w: 104 },
  { t: 'IP', d: '203.0.113.10 宛て', x: 116, w: 136 },
  { t: 'TCP', d: '443 番宛て', x: 256, w: 100 },
  { t: 'TLS', d: '暗号の封筒', x: 360, w: 100 },
  { t: 'HTTP', d: '', x: 464, w: 208 },
];

const ST = [
  { at: 0, s: 4, h: 4, d: 'アプリが書いたのは、これだけです。「/todos をください」という手紙です。' },
  { at: 0, s: 3, h: 3, d: 'TLS が暗号にして包みます。ここから先は、途中の誰にも読めません。' },
  {
    at: 0,
    s: 2,
    h: 2,
    d: 'TCP が、ポート番号と通し番号を書いた封筒に入れます。「どのプログラム宛てか」が決まりました。',
  },
  { at: 0, s: 1, h: 1, d: 'IP が、宛先と送り主の IP アドレスを書きます。「どのマシン宛てか」が決まりました。' },
  { at: 0, s: 0, h: 0, d: 'Wi-Fi が、すぐ隣の機器（ルーター）の MAC アドレスを書いて、電波に乗せます。' },
  { at: 1, s: 1, h: 1, d: 'ルーターは、いちばん外の封筒を外し、IP の宛先だけを読みます。その内側は読みません。' },
  { at: 1, s: 0, h: 0, d: '次の機器に向けた、新しい外の封筒に入れ直します。これを、着くまで何度もくり返します。' },
  {
    at: 2,
    s: 2,
    h: 2,
    d: 'サーバーに着きました。外側から開け、TCP のポート番号を見て、443 番で待つプログラムに渡します。',
  },
  { at: 2, s: 3, h: 3, d: '残ったのは、暗号の封筒です。最初に決めておいた鍵で解きます。' },
  { at: 2, s: 4, h: 4, d: 'アプリが書いた手紙が、そのまま出てきました。包んだ順の、ちょうど逆に開けています。' },
];

export default function Ch01Layers() {
  const [n, setN] = useState(0);
  const v = ST.at(n);
  return (
    <Fig t="データは、層を下りるたびに包まれ、着いたら外側から開けられる">
      <svg
        viewBox="0 0 680 190"
        role="img"
        aria-label="データは、層を下りるたびに包まれ、着いたら外側から開けられる"
        style={{ display: 'block', width: '100%' }}
      >
        <line x1="160" x2="265" y1="30" y2="30" stroke={C.line} strokeDasharray="4 4" />
        <line x1="415" x2="520" y1="30" y2="30" stroke={C.line} strokeDasharray="4 4" />
        <Box x={10} y={6} w={150} h={48} t="iPhone" d="包む" on={v.at === 0} />
        <Box x={265} y={6} w={150} h={48} t="途中のルーター" d="外側だけ見る" on={v.at === 1} />
        <Box x={520} y={6} w={150} h={48} t="サーバー" d="開ける" on={v.at === 2} />
        <path d={`M${85 + v.at * 255} 58l-7 12h14z`} fill={C.a} />
        {SEG.map((g, i) => {
          const seen = i >= v.s;
          const on = i === v.h;
          const lock = i === 4 && v.s < 4;
          return (
            <g key={g.t} opacity={seen ? 1 : 0.16}>
              <rect
                x={g.x}
                y="86"
                width={g.w}
                height="66"
                rx="8"
                fill={lock ? C.tint : C.a}
                fillOpacity={lock ? 1 : on ? 0.2 : 0.06}
                stroke={on ? C.a : C.line}
                strokeWidth={on ? 2.5 : 1.25}
              />
              <text
                x={g.x + g.w / 2}
                y={i === 4 ? 124 : 114}
                textAnchor="middle"
                fontSize="15"
                fontWeight="600"
                fill={C.ink}
              >
                {i === 4 ? (lock ? '暗号文（読めない）' : 'GET /todos') : g.t}
              </text>
              {i < 4 ? (
                <text x={g.x + g.w / 2} y="136" textAnchor="middle" fontSize="12.5" fill={C.quiet}>
                  {g.d}
                </text>
              ) : null}
            </g>
          );
        })}
        <text x="8" y="178" fontSize="12.5" fill={C.quiet}>
          外側
        </text>
        <text x="672" y="178" textAnchor="end" fontSize="12.5" fill={C.quiet}>
          いちばん内側（HTTP）
        </text>
      </svg>
      <Play n={n} min={0} max={9} set={setN} />
      <Note>{v.d}</Note>
    </Fig>
  );
}
