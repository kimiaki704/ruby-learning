// 第 3 章「TCP と UDP」の図：TCP の接続が始まるまで。途中で消えたとき、断られたときも
import { useEffect, useState } from 'react';
import { C, Fig, Row, Note, Btn, Play } from './parts.jsx';

const Seq = ({ name, lanes, steps, n }) => {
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
  }, [n, steps]);
  const X = (i) => 120 + (i * 440) / (lanes.length - 1);
  const Y = (i) => 76 + i * 44;
  const H = 268;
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
        const b = v.lost ? a + (X(v.b) - a) * 0.62 : X(v.b);
        const d = b > a ? 1 : -1;
        const y = Y(i);
        const on = i === n;
        const c = on ? (v.bad || v.lost ? C.bad : C.a) : C.line;
        const w = v.t.length * 13.5 + 26;
        return (
          <g key={v.t + i} opacity={i > n ? 0.4 : 1}>
            {v.a === v.b ? (
              <g>
                <rect x={a - 24} y={y - 20} width={w} height="30" rx="15" fill={C.card} />
                <rect
                  x={a - 24}
                  y={y - 20}
                  width={w}
                  height="30"
                  rx="15"
                  fill={c}
                  fillOpacity={on ? 0.14 : 0}
                  stroke={c}
                  strokeWidth={on ? 2 : 1.25}
                />
                <text
                  x={a - 24 + w / 2}
                  y={y}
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
                  y={y - 8}
                  textAnchor="middle"
                  fontSize="13.5"
                  fontWeight={on ? 600 : 400}
                  fill={C.ink}
                >
                  {v.t}
                </text>
                <line x1={a} x2={v.lost ? b : b - d * 8} y1={y} y2={y} stroke={c} strokeWidth={on ? 2.5 : 1.25} />
                {v.lost ? (
                  <path d={`M${b - 7} ${y - 7}l14 14m0 -14l-14 14`} stroke={c} strokeWidth="2.5" fill="none" />
                ) : (
                  <path d={`M${b} ${y}l${-9 * d} -5v10z`} fill={c} />
                )}
                {on && p < 1 ? <circle cx={a + (b - a) * p} cy={y} r="7" fill={c} /> : null}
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
    t: 'ふつう',
    s: [
      {
        a: 0,
        b: 1,
        t: 'SYN：接続したい。番号は 1000 から',
        d: '「話せますか」という合図です。これから使う通し番号の、始まりも伝えます。',
      },
      {
        a: 1,
        b: 0,
        t: 'SYN + ACK：聞こえた、次は 1001。私は 5000 から',
        d: '返事が来ました。「次は 1001」は、「1000 番まで受け取った」という意味です。',
      },
      {
        a: 0,
        b: 1,
        t: 'ACK：聞こえた、次は 5001',
        d: 'こちらも「聞こえた」と返します。行きも帰りも届くと、両方が確かめられました。接続のできあがりです。',
      },
      {
        a: 0,
        b: 1,
        t: 'データ：1001 番から 6 バイト（hello と改行）',
        d: 'ここからデータを送れます。1 バイトごとに、番号が付いています。',
      },
      {
        a: 1,
        b: 0,
        t: 'ACK：受け取った、次は 1007',
        d: '1001 番から 6 バイト受け取ったので、次にほしいのは 1007 番です。送った側は、これで届いたと分かります。',
      },
    ],
  },
  {
    t: 'データが途中で消えたら',
    s: [
      {
        a: 0,
        b: 1,
        lost: 1,
        t: 'データ：1001 番から 6 バイト',
        d: '接続したあとの話です。電波の乱れなどで、途中で消えました。送った側は、まだ気づきません。',
      },
      { a: 0, b: 0, bad: 1, t: '返事が来ないので、少し待つ', d: '「次は 1007」という返事が、いつまでも来ません。' },
      {
        a: 0,
        b: 1,
        t: 'もう一度：1001 番から 6 バイト',
        d: '同じ番号で送り直します。これは OS の仕事なので、アプリのコードには何も書きません。',
      },
      {
        a: 1,
        b: 0,
        t: 'ACK：受け取った、次は 1007',
        d: '届きました。もし最初の 1 通が遅れて届いても、番号が同じなので、2 重に読まずに済みます。',
      },
    ],
  },
  {
    t: '待ち受けがいない',
    s: [
      {
        a: 0,
        b: 1,
        t: 'SYN：接続したい',
        d: '相手の機械までは届きました。でも、そのポートで待っているプログラムがいません。',
      },
      {
        a: 1,
        b: 0,
        bad: 1,
        t: 'RST：ここには誰もいない',
        d: 'すぐに断られます。Ruby では ECONNREFUSED、アプリでは cannotConnectToHost です。サーバーの起動と、ポートの番号を調べます。',
      },
    ],
  },
  {
    t: '途中で捨てられる',
    s: [
      {
        a: 0,
        b: 1,
        lost: 1,
        t: 'SYN：接続したい',
        d: 'ファイアウォールが、何も言わずに捨てました。断られたわけではないので、送った側には分かりません。',
      },
      { a: 0, b: 0, bad: 1, t: '返事が来ないので、待つ', d: '遅れているだけかもしれないので、しばらく待ちます。' },
      {
        a: 0,
        b: 1,
        lost: 1,
        t: 'SYN：接続したい（2 通目）',
        d: '送り直しても、また消えます。間を空けながら、何度かくり返します。',
      },
      {
        a: 0,
        b: 0,
        bad: 1,
        t: '時間切れ',
        d: '長く待った末の失敗です。アプリでは timedOut になります。調べるのは、サーバーよりも、ファイアウォールや経路です。',
      },
    ],
  },
];

export default function Ch03Handshake() {
  const [m, setM] = useState(0);
  const [n, setN] = useState(0);
  const s = M.at(m).s;
  const v = s.at(n);
  return (
    <Fig t="声が両方に届くことを、3 回のやり取りで確かめる">
      <Row>
        {M.map((v, i) => (
          <Btn
            key={v.t}
            t={v.t}
            on={i === m}
            go={() => {
              setM(i);
              setN(0);
            }}
          />
        ))}
      </Row>
      <Seq name="声が両方に届くことを、3 回のやり取りで確かめる" lanes={['クライアント', 'サーバー']} steps={s} n={n} />
      <Play n={n} min={0} max={s.length - 1} set={setN} ms={2200} />
      <Note c={v.bad || v.lost ? C.bad : C.a}>{v.d}</Note>
    </Fig>
  );
}
