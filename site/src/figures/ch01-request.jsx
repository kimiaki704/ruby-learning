// 第 1 章「全体像」の図：1 回目と 2 回目のリクエストで、何往復するか。遠さを変えて、時間を比べる
import { useEffect, useState } from 'react';
import { C, soft, Fig, Row, Note, Btn, Play } from './parts.jsx';

const Seq = ({ name, lanes, bands, steps, n, skip }) => {
  const [p, setP] = useState(1);
  useEffect(() => {
    let k = 0;
    setP(0);
    const id = setInterval(() => {
      k += 1;
      setP(k / 14);
      if (k >= 14) clearInterval(id);
    }, 32);
    return () => clearInterval(id);
  }, [n]);
  const X = (i) => 216 + (i * 390) / (lanes.length - 1);
  const Y = (i) => 78 + i * 41;
  const H = Y(steps.length - 1) + 18;
  const cur = steps.at(n);
  return (
    <svg viewBox={`0 0 680 ${H}`} role="img" aria-label={name} style={{ display: 'block', width: '100%' }}>
      {bands.map((b, i) => {
        const a = steps.findIndex((v) => v.s === i);
        const m = steps.filter((v) => v.s === i).length;
        const here = cur.s === i;
        return (
          <g key={b.t} opacity={a < skip ? 0.35 : 1}>
            <rect
              x="0"
              y={Y(a) - 27}
              width="680"
              height={m * 41 - 4}
              rx="6"
              fill={here ? C.a : C.tint}
              fillOpacity={here ? 0.1 : i % 2 ? 0 : 1}
            />
            <text x="12" y={Y(a) - 7} fontSize="13.5" fontWeight="600" fill={C.ink}>
              {b.t}
            </text>
            <text x="12" y={Y(a) + 10} fontSize="12" fill={C.quiet}>
              {a < skip ? '2 回目は省ける' : b.d}
            </text>
          </g>
        );
      })}
      {lanes.map((t, i) => {
        const on = cur.a === i || cur.b === i;
        return (
          <g key={t}>
            <line x1={X(i)} x2={X(i)} y1="34" y2={H - 4} stroke={C.line} strokeDasharray="2 5" />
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
      {steps.map((v, i) => {
        const a = X(v.a);
        const b = X(v.b);
        const d = b > a ? 1 : -1;
        const y = Y(i);
        const on = i === n;
        const c = on ? C.a : C.line;
        return (
          <g key={v.t + i} opacity={i < skip ? 0.2 : i > n ? 0.42 : 1}>
            <text
              x={(a + b) / 2}
              y={y - 8}
              textAnchor="middle"
              fontSize="13"
              fontWeight={on ? 600 : 400}
              fill={C.ink}
              stroke={C.card}
              strokeWidth="3"
              paintOrder="stroke"
            >
              {v.t}
            </text>
            <line x1={a} x2={b - d * 8} y1={y} y2={y} stroke={c} strokeWidth={on ? 2.5 : 1.25} />
            <path d={`M${b} ${y}l${-9 * d} -5v10z`} fill={c} />
            {on && p < 1 ? <circle cx={a + (b - a) * p} cy={y} r="7" fill={c} /> : null}
          </g>
        );
      })}
    </svg>
  );
};

const BANDS = [
  { t: '① 名前解決', d: '名前をアドレスに' },
  { t: '② TCP 接続', d: '話せるか確かめる' },
  { t: '③ TLS', d: '本物か確かめ、鍵を決める' },
  { t: '④ リクエスト', d: 'やっと本題' },
  { t: '⑤ 残りを受信', d: '' },
];

const STEPS = [
  {
    s: 0,
    a: 0,
    b: 1,
    t: 'api.example.com は？',
    d: 'サーバーの名前だけでは、送り先が分かりません。まず DNS に、IP アドレスを聞きます。',
  },
  {
    s: 0,
    a: 1,
    b: 0,
    t: '203.0.113.10 です',
    d: '送り先が分かりました。ここまで、サーバーとはまだ一言も話していません。',
  },
  {
    s: 1,
    a: 0,
    b: 2,
    t: '接続したい（SYN）',
    d: 'いきなり本題は送れません。TCP では、先に「話せますか」と声をかけます。',
  },
  {
    s: 1,
    a: 2,
    b: 0,
    t: 'いいですよ（SYN/ACK）',
    d: '返事が来たので、お互いに声が届くと分かりました。ここまでで 1 往復です。',
  },
  { s: 2, a: 0, b: 2, t: '鍵を作る材料', d: '次は、盗み見されないための準備です。暗号の鍵を作る材料を送ります。' },
  {
    s: 2,
    a: 2,
    b: 0,
    t: '鍵を作る材料と証明書',
    d: '証明書で本物かを確かめ、同じ鍵を持てました。これで 2 往復目です。',
  },
  {
    s: 3,
    a: 0,
    b: 2,
    t: 'GET /todos',
    d: 'ここでやっと、ほしいものを伝えます。アプリに書いた 1 行は、この矢印のことです。',
  },
  {
    s: 3,
    a: 2,
    b: 0,
    t: '200 OK と本文の先頭',
    d: '処理が終わり、返事の最初の部分が届きました。curl の time_starttransfer は、この瞬間です。',
  },
  {
    s: 4,
    a: 2,
    b: 0,
    t: '本文の残り',
    d: '残りを受け取って終わりです。接続は開いたままなので、次は ④ から始められます。上の「2 回目」を押してみてください。',
  },
];

export default function Ch01Request() {
  const [n, setN] = useState(0);
  const [rtt, setRtt] = useState(100);
  const [again, setAgain] = useState(false);
  const cost = [
    { t: '名前解決', v: 20 },
    { t: 'TCP', v: rtt },
    { t: 'TLS', v: rtt },
    { t: 'リクエストと処理', v: rtt + 50 },
    { t: '残り', v: 10 },
  ];
  const sum = (from) => cost.reduce((a, c, i) => (i < from ? a : a + c.v), 0);
  const now = STEPS.at(n);
  const half = n < 8 && n % 2 === 0;
  const done = (i) => (i < now.s ? 100 : i > now.s ? 0 : half ? 50 : 100);
  const bar = (t, from, live) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, opacity: live ? 1 : 0.65 }}>
      <b style={{ flex: 'none', width: 48 }}>{t}</b>
      <div
        style={{
          display: 'flex',
          width: `${(sum(from) / sum(0)) * 72}%`,
          height: 30,
          borderRadius: 6,
          overflow: 'hidden',
        }}
      >
        {cost.map((c, i) =>
          i < from ? null : (
            <div
              key={c.t}
              style={{
                flex: `${c.v} 1 0`,
                minWidth: 0,
                borderRight: `1px solid ${C.card}`,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                fontSize: 12,
                lineHeight: '30px',
                textAlign: 'center',
                background: `linear-gradient(90deg, ${soft(C.a, 42)} ${live ? done(i) : 0}%, ${soft(C.a, 14)} ${live ? done(i) : 0}%)`,
              }}
            >
              {c.v / sum(0) > 0.17 ? `${c.t} ${c.v}` : ''}
            </div>
          ),
        )}
      </div>
      <span style={{ whiteSpace: 'nowrap' }}>{sum(from)} ミリ秒</span>
    </div>
  );
  return (
    <Fig t="本題の HTTP に入る前に、3 つの往復がある">
      <Row>
        <Btn
          t="1 回目"
          on={!again}
          go={() => {
            setAgain(false);
            setN(0);
          }}
        />
        <Btn
          t="2 回目（接続を使い回す）"
          on={again}
          go={() => {
            setAgain(true);
            setN(6);
          }}
        />
      </Row>
      <Seq
        name="本題の HTTP に入る前に、3 つの往復がある"
        lanes={['アプリ', 'DNS', 'サーバー']}
        bands={BANDS}
        steps={STEPS}
        n={n}
        skip={again ? 6 : 0}
      />
      <Play n={n} min={again ? 6 : 0} max={8} set={setN} ms={1900} />
      <Note>
        {again && n === 6
          ? '接続が開いたままなので、いきなり本題を送れます。①〜③ の往復が、まるごとなくなりました。'
          : now.d}
      </Note>
      {bar('1 回目', 0, !again)}
      {bar('2 回目', 3, again)}
      <label style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
        サーバーまでの往復
        <input
          type="range"
          min="20"
          max="300"
          step="20"
          value={rtt}
          onChange={(e) => setRtt(Number(e.target.value))}
          style={{ width: 160, accentColor: C.a }}
        />
        <b>{rtt} ミリ秒</b>
      </label>
    </Fig>
  );
}
