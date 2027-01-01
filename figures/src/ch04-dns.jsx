// 第 4 章「DNS」の図：名前からアドレスを調べる流れと、覚えた答えの期限
import { useState } from 'react';
import { C, Fig, Row, Note, Btn, Play } from './parts.jsx';

const Box = ({ x, y, w, h, t, d, on, dim }) => (
  <g opacity={dim ? 0.35 : 1}>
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
    <text x={x + w / 2} y={y + h / 2 - 3} textAnchor="middle" fontSize="14" fontWeight="600" fill={C.ink}>
      {t}
    </text>
    <text x={x + w / 2} y={y + h / 2 + 15} textAnchor="middle" fontSize="12" fill={C.quiet}>
      {d}
    </text>
  </g>
);

const Arr = ({ x1, y1, x2, y2, on, both }) => {
  const L = Math.hypot(x2 - x1, y2 - y1);
  const u = (x2 - x1) / L;
  const v = (y2 - y1) / L;
  const c = on ? C.a : C.line;
  const e = both ? 8 : 0;
  return (
    <g>
      <line x1={x1 + u * e} y1={y1 + v * e} x2={x2 - u * 8} y2={y2 - v * 8} stroke={c} strokeWidth={on ? 2.5 : 1.25} />
      <path
        d={`M${x2} ${y2}L${x2 - u * 11 - v * 6} ${y2 - v * 11 + u * 6}L${x2 - u * 11 + v * 6} ${y2 - v * 11 - u * 6}z`}
        fill={c}
      />
      {both ? (
        <path
          d={`M${x1} ${y1}L${x1 + u * 11 - v * 6} ${y1 + v * 11 + u * 6}L${x1 + u * 11 + v * 6} ${y1 + v * 11 - u * 6}z`}
          fill={c}
        />
      ) : null}
    </g>
  );
};

const ST = [
  {
    q: 'api.example.com の IP アドレスは？',
    r: '',
    d: 'アプリは OS に頼み、OS はフルリゾルバに聞きます。フルリゾルバは、プロバイダや 1.1.1.1 などが動かしている、聞いて回る係です。',
  },
  {
    q: 'api.example.com は？',
    r: '私は知らない。.com の担当は、あちら',
    d: 'いちばん上の担当に聞きます。答えは知りませんが、次に聞く相手を教えてくれます。',
  },
  {
    q: 'api.example.com は？',
    r: '私も知らない。example.com の担当は、あちら',
    d: '.com の担当に聞きます。ここも、次の相手を教えるだけです。名前を右から左へ、1 段ずつたどっています。',
  },
  {
    q: 'api.example.com は？',
    r: '203.0.113.10。300 秒は覚えていてよい',
    d: '本当の答えを持っている、権威サーバーに着きました。答えと一緒に、覚えていてよい時間（TTL）も届きます。',
  },
  {
    q: '',
    r: '203.0.113.10 です',
    d: '答えを手元に覚えてから、アプリに返します。次に誰かが同じ名前を聞いたら、すぐ答えられます。',
  },
];

export default function Ch04Dns() {
  const [again, setAgain] = useState(false);
  const [age, setAge] = useState(120);
  const [n, setN] = useState(0);
  const hit = again && age < 300;
  const list = hit ? [0, 4] : [0, 1, 2, 3, 4];
  const at = list.at(Math.min(n, list.length - 1));
  const v = ST.at(at);
  const known = hit || at > 3;
  return (
    <Fig t="フルリゾルバが代わりに聞いて回り、答えを覚えておく">
      <Row>
        <Btn
          t="はじめて聞く"
          on={!again}
          go={() => {
            setAgain(false);
            setN(0);
          }}
        />
        <Btn
          t="あとで、もう一度聞く"
          on={again}
          go={() => {
            setAgain(true);
            setN(0);
          }}
        />
        {again ? (
          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input
              type="range"
              min="0"
              max="600"
              step="60"
              value={age}
              onChange={(e) => {
                setAge(Number(e.target.value));
                setN(0);
              }}
              style={{ width: 130, accentColor: C.a }}
            />
            <b>{age} 秒後</b>
          </label>
        ) : null}
      </Row>
      <svg
        viewBox="0 0 680 250"
        role="img"
        aria-label="フルリゾルバが代わりに聞いて回り、答えを覚えておく"
        style={{ display: 'block', width: '100%' }}
      >
        {at === 4 ? (
          <Arr x1={232} y1={124} x2={142} y2={124} on />
        ) : (
          <Arr x1={142} y1={124} x2={232} y2={124} on={at === 0} />
        )}
        <g opacity={hit ? 0.25 : 1}>
          <Arr x1={402} y1={108} x2={496} y2={36} on={at === 1} both />
          <Arr x1={402} y1={124} x2={496} y2={124} on={at === 2} both />
          <Arr x1={402} y1={140} x2={496} y2={212} on={at === 3} both />
        </g>
        <Box x={4} y={96} w={138} h={56} t="アプリと OS" d="聞くのは 1 回だけ" on={at === 0 || at === 4} />
        <Box x={232} y={92} w={170} h={64} t="フルリゾルバ" d="聞いて回る係" on />
        <Box x={496} y={8} w={180} h={56} t="ルート" d=".com の担当を知っている" on={at === 1} dim={hit} />
        <Box x={496} y={96} w={180} h={56} t=".com の担当" d="example.com の担当を知る" on={at === 2} dim={hit} />
        <Box x={496} y={184} w={180} h={56} t="権威サーバー" d="本当の答えを持っている" on={at === 3} dim={hit} />
        <g opacity={known ? 1 : 0.25}>
          <rect
            x="212"
            y="184"
            width="210"
            height="54"
            rx="8"
            fill={known ? C.good : 'none'}
            fillOpacity="0.12"
            stroke={known ? C.good : C.line}
            strokeDasharray={known ? 'none' : '4 4'}
          />
          <text x="317" y="206" textAnchor="middle" fontSize="12.5" fill={C.quiet}>
            {known ? '覚えている答え' : 'まだ何も覚えていない'}
          </text>
          <text x="317" y="225" textAnchor="middle" fontSize="13" fontWeight="600" fill={C.ink}>
            {known ? `203.0.113.10（あと ${hit ? 300 - age : 300} 秒）` : ''}
          </text>
        </g>
      </svg>
      <div style={{ minHeight: 46 }}>
        {v.q ? (
          <div>
            <span style={{ color: C.quiet }}>聞く　</span>
            <b>{v.q}</b>
          </div>
        ) : null}
        {v.r ? (
          <div>
            <span style={{ color: C.quiet }}>答え　</span>
            <b>{v.r}</b>
          </div>
        ) : null}
      </div>
      <Play n={Math.min(n, list.length - 1)} min={0} max={list.length - 1} set={setN} />
      <Note>
        {hit && at === 4
          ? '覚えている時間の中なので、ほかの誰にも聞かずに返せました。だから、2 回目の名前解決は速いのです。'
          : again && !hit && at === 1
            ? 'TTL の 300 秒が過ぎたので、覚えた答えは捨てました。はじめから聞いて回ります。だから、変更が伝わるまで時間がかかります。'
            : v.d}
      </Note>
    </Fig>
  );
}
