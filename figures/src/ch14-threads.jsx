// 第 14 章「並行処理」の図：スレッドとプロセスを増やすと、待ちと計算の時間がどう変わるか
import { useState } from 'react';
import { C, soft, Fig, Row, Note, Btn } from './parts.jsx';

const N = 6;

const sim = (P, T, c, w) => {
  const ws = Array.from({ length: P * T }, (_, i) => ({
    p: Math.floor(i / T),
    k: i % T,
    ph: 3,
    left: 0,
    since: i,
    hold: false,
    segs: [],
  }));
  let todo = N;
  let done = 0;
  let time = 0;
  while (done < N && time < 4000) {
    ws.forEach((v) => {
      if (v.ph === 3 && todo > 0) {
        todo -= 1;
        v.ph = 0;
        v.left = c / 2;
        v.since = time;
      }
    });
    for (let p = 0; p < P; p += 1) {
      const mine = ws.filter((v) => v.p === p);
      const want = mine.filter((v) => v.ph === 0 || v.ph === 2);
      const run =
        want.find((v) => v.hold) ||
        want
          .slice()
          .sort((x, y) => x.since - y.since)
          .at(0);
      mine.forEach((v) => {
        const s = v === run ? 'calc' : v.ph === 0 || v.ph === 2 ? 'line' : v.ph === 1 ? 'wait' : 'idle';
        const z = v.segs.at(-1);
        if (z && z.s === s) z.w += 5;
        else v.segs.push({ s, x: time, w: 5 });
        if (s === 'calc' || s === 'wait') v.left -= 5;
        v.hold = v === run && v.left > 0;
      });
    }
    time += 5;
    ws.forEach((v) => {
      if (v.ph < 3 && v.left <= 0) {
        if (v.ph === 0 && w > 0) {
          v.ph = 1;
          v.left = w;
        } else if (v.ph < 2) {
          v.ph = 2;
          v.left = c / 2;
        } else {
          v.ph = 3;
          done += 1;
        }
        v.since = time;
      }
    });
  }
  return { ws, time };
};

const JOBS = [
  { t: '待ちが多い（ふつうの Web）', c: 40, w: 160 },
  { t: '半々', c: 100, w: 100 },
  { t: '計算だけ', c: 200, w: 0 },
];

export default function Ch14Threads() {
  const [j, setJ] = useState(0);
  const [T, setT] = useState(1);
  const [P, setP] = useState(1);
  const job = JOBS.at(j);
  const r = sim(P, T, job.c, job.w);
  const base = N * 200;
  const sc = 520 / base;
  const H = r.ws.length * 30 + 34;
  const say =
    P === 1 && T === 1
      ? '1 人で 6 件を順番に片づけています。' +
        (job.w ? 'データベースの返事を待つ間も、次の件に手を付けられません。スレッドを増やしてみてください。' : '')
      : job.w === 0 && P === 1
        ? 'スレッドを増やしても、合計は変わりません。計算できるのは、1 つのプロセスの中で 1 人だけだからです（GVL）。ほかの人は、番が来るのを待っています。'
        : P === 2
          ? 'プロセスを分けると、それぞれが自分の GVL を持つので、計算も 2 人同時に進みます。そのかわり、メモリーも 2 つ分使います。'
          : '待ち時間は重ねられます。誰かが待っている間に、ほかの人が計算を進めます。赤い所は、計算の番（GVL）が来るのを待っている時間です。';
  return (
    <Fig t="待ち時間は重ねられる。計算は 1 人ずつ">
      <Row>
        {JOBS.map((x, i) => (
          <Btn key={x.t} t={x.t} on={i === j} go={() => setJ(i)} />
        ))}
      </Row>
      <Row>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          スレッド
          <input
            type="range"
            min="1"
            max="6"
            value={T}
            onChange={(e) => setT(Number(e.target.value))}
            style={{ width: 130, accentColor: C.a }}
          />
          <b style={{ width: 14 }}>{T}</b>
        </label>
        <Btn t="プロセス 1 つ" on={P === 1} go={() => setP(1)} />
        <Btn t="プロセス 2 つ" on={P === 2} go={() => setP(2)} />
      </Row>
      <svg
        viewBox={`0 0 680 ${H}`}
        role="img"
        aria-label="待ち時間は重ねられる。計算は 1 人ずつ"
        style={{ display: 'block', width: '100%' }}
      >
        {r.ws.map((v, i) => (
          <g key={i}>
            <text x="0" y={i * 30 + 20} fontSize="12.5" fill={C.quiet}>
              {P === 2 ? `${v.p === 0 ? 'A' : 'B'} の ${v.k + 1} 人目` : `スレッド ${v.k + 1}`}
            </text>
            <line x1="90" x2="610" y1={i * 30 + 15} y2={i * 30 + 15} stroke={C.line} strokeOpacity="0.35" />
            {v.segs.map((z, q) =>
              z.s === 'idle' ? null : (
                <rect
                  key={q}
                  x={90 + z.x * sc}
                  y={i * 30 + 4}
                  width={Math.max(1, z.w * sc)}
                  height="22"
                  rx="3"
                  fill={z.s === 'calc' ? C.a : z.s === 'line' ? C.bad : C.card}
                  fillOpacity={z.s === 'line' ? 0.3 : 1}
                  stroke={z.s === 'wait' ? C.a : 'none'}
                  strokeDasharray="3 3"
                />
              ),
            )}
          </g>
        ))}
        <line x1={90 + r.time * sc} x2={90 + r.time * sc} y1="0" y2={H - 26} stroke={C.ink} strokeWidth="2" />
        <text
          x={90 + r.time * sc}
          y={H - 8}
          textAnchor={r.time > 900 ? 'end' : 'middle'}
          fontSize="13.5"
          fontWeight="600"
          fill={C.ink}
        >{`全部終わるまで ${r.time} ミリ秒`}</text>
      </svg>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 18px', fontSize: 13, color: C.quiet }}>
        <span>
          <span style={{ display: 'inline-block', width: 18, height: 10, background: C.a, borderRadius: 2 }} /> Ruby
          の計算
        </span>
        <span>
          <span
            style={{ display: 'inline-block', width: 16, height: 8, border: `1px dashed ${C.a}`, borderRadius: 2 }}
          />{' '}
          返事待ち（DB など）
        </span>
        <span>
          <span
            style={{ display: 'inline-block', width: 18, height: 10, background: soft(C.bad, 30), borderRadius: 2 }}
          />{' '}
          計算の番待ち（GVL）
        </span>
        <span>6 件、1 件は 200 ミリ秒</span>
      </div>
      <Note tall>{say}</Note>
    </Fig>
  );
}
