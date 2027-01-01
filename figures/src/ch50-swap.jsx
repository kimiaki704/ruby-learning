// 第 50 章「CI/CD とデプロイ」の図：新しい版へ止めずに切り替える流れ。壊れていたときも
import { useState } from 'react';
import { C, Fig, Row, Note, Btn, Play } from './parts.jsx';

const S = ['いない', '起動中', '答える', '最後の客に答えている', '起動に失敗'];

const M = [
  {
    t: '止めてから、起こす',
    s: [
      { o: 2, w: 0, r: 1, q: 1, d: '古い版が答えています。' },
      { o: 0, w: 0, r: 0, q: 0, d: '古い版を止めました。答える相手がいないので、利用者にはエラーが返ります。' },
      { o: 0, w: 1, r: 0, q: 0, d: '新しい版を起こしています。立ち上がるまでは、まだ答えられません。' },
      { o: 0, w: 2, r: 2, q: 1, d: '新しい版が、答えはじめました。検証では 1.9 秒のあいだ、92 件が失敗しました。' },
    ],
  },
  {
    t: '起こして、確かめてから、切り替える',
    s: [
      { o: 2, w: 0, r: 1, q: 1, d: '古い版が答えています。' },
      { o: 2, w: 1, r: 1, q: 1, d: '新しい版を、古い版の隣で起こします。利用者には、古い版が答え続けます。' },
      {
        o: 2,
        w: 2,
        r: 1,
        c: 1,
        q: 1,
        d: '新しい版の /up が 200 を返すかを、確かめます。返るまで、行き先は変えません。',
      },
      {
        o: 3,
        w: 2,
        r: 2,
        q: 1,
        d: '新しく来た客から、新しい版へ回します。古い版は、いまの客に答え終わるのを待ちます。',
      },
      { o: 0, w: 2, r: 2, q: 1, d: '古い版に TERM を送って、止めます。一度も失敗していません。' },
    ],
  },
  {
    t: '新しい版が壊れていたら',
    s: [
      { o: 2, w: 0, r: 1, q: 1, d: '古い版が答えています。' },
      { o: 2, w: 1, r: 1, q: 1, d: '新しい版を、古い版の隣で起こします。' },
      { o: 2, w: 4, r: 1, c: 2, q: 1, d: '/up から 200 が返りません。設定の間違いなどで、起動に失敗しています。' },
      {
        o: 2,
        w: 0,
        r: 1,
        q: 1,
        d: '新しい版を捨てて、終わりです。入口はずっと古い版を向いていたので、利用者は何も気づきません。',
      },
    ],
  },
];

const Box = ({ x, y, w, t, d, c, dash }) => (
  <g opacity={dash === 2 ? 0.4 : 1}>
    <rect x={x} y={y} width={w} height="56" rx="8" fill={C.card} />
    <rect
      x={x}
      y={y}
      width={w}
      height="56"
      rx="8"
      fill={c}
      fillOpacity={dash === 2 ? 0 : 0.13}
      stroke={c}
      strokeWidth={dash === 2 ? 1.25 : 2}
      strokeDasharray={dash ? '5 4' : 'none'}
    />
    <text x={x + w / 2} y={y + 24} textAnchor="middle" fontSize="14" fontWeight="600" fill={C.ink}>
      {t}
    </text>
    <text x={x + w / 2} y={y + 43} textAnchor="middle" fontSize="12.5" fill={C.quiet}>
      {d}
    </text>
  </g>
);

const Arr = ({ x1, y1, x2, y2, c, w, dash }) => {
  const L = Math.hypot(x2 - x1, y2 - y1);
  const u = (x2 - x1) / L;
  const v = (y2 - y1) / L;
  return (
    <g>
      <line
        x1={x1}
        y1={y1}
        x2={x2 - u * 9}
        y2={y2 - v * 9}
        stroke={c}
        strokeWidth={w}
        strokeDasharray={dash ? '5 4' : 'none'}
      />
      <path
        d={`M${x2} ${y2}L${x2 - u * 12 - v * 6} ${y2 - v * 12 + u * 6}L${x2 - u * 12 + v * 6} ${y2 - v * 12 - u * 6}z`}
        fill={c}
      />
    </g>
  );
};

const tone = (k) => (k === 2 ? C.good : k === 1 || k === 3 ? C.warn : k === 4 ? C.bad : C.line);

export default function Ch50Swap() {
  const [m, setM] = useState(1);
  const [n, setN] = useState(0);
  const s = M.at(m).s;
  const v = s.at(n);
  return (
    <Fig t="止めずに、新しい版へ切り替える">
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
        viewBox="0 0 680 168"
        role="img"
        aria-label="止めずに切り替える流れ"
        style={{ display: 'block', width: '100%' }}
      >
        <Arr x1={124} y1={84} x2={206} y2={84} c={v.q ? C.a : C.bad} w={2.5} />
        {v.r === 1 ? <Arr x1={338} y1={74} x2={446} y2={36} c={C.a} w={2.5} /> : null}
        {v.r === 2 ? <Arr x1={338} y1={94} x2={446} y2={132} c={C.a} w={2.5} /> : null}
        {v.c ? (
          <g>
            <Arr x1={338} y1={98} x2={446} y2={136} c={v.c === 2 ? C.bad : C.good} w={2} dash={true} />
            <text x="376" y="136" textAnchor="middle" fontSize="13" fontWeight="600" fill={C.ink}>
              {v.c === 2 ? '/up → ✕' : '/up → 200'}
            </text>
          </g>
        ) : null}
        <Box x={4} y={56} w={120} t="利用者" d={v.q ? '見られる' : 'エラー'} c={v.q ? C.good : C.bad} />
        <Box
          x={208}
          y={56}
          w={130}
          t="入口"
          d={v.r === 1 ? '古い版へ回す' : v.r === 2 ? '新しい版へ回す' : '回す相手がいない'}
          c={v.r ? C.a : C.bad}
        />
        <Box x={448} y={4} w={228} t="古い版" d={S.at(v.o)} c={tone(v.o)} dash={v.o === 0 ? 2 : 0} />
        <Box
          x={448}
          y={108}
          w={228}
          t="新しい版"
          d={S.at(v.w)}
          c={tone(v.w)}
          dash={v.w === 0 ? 2 : v.w === 1 ? 1 : 0}
        />
      </svg>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 10px' }}>
        <span style={{ fontSize: 13, color: C.quiet }}>利用者に返ったもの</span>
        {s.slice(0, n + 1).map((x, i) => (
          <span key={i} style={{ display: 'inline-flex', gap: 3 }}>
            {[0, 1, 2, 3, 4].map((j) => (
              <span
                key={j}
                style={{ width: 13, height: 13, borderRadius: 3, background: x.q ? C.good : C.bad, opacity: 0.8 }}
              />
            ))}
          </span>
        ))}
        <span style={{ fontSize: 13 }}>{s.slice(0, n + 1).some((x) => !x.q) ? '赤は失敗' : '全部成功'}</span>
      </div>
      <Play n={n} min={0} max={s.length - 1} set={(x) => setN(x)} ms={2600} />
      <Note c={v.q ? (v.c === 2 ? C.warn : C.a) : C.bad}>{v.d}</Note>
    </Fig>
  );
}
