// 第 23 章「Ruby から使う」の図：サーバー、ワーカー、スレッドの数から決まる、データベースへの接続の数
import { useState } from 'react';
import { C, Fig, Note } from './parts.jsx';

const Dial = ({ t, v, max, set, u }) => (
  <label
    style={{
      display: 'grid',
      gridTemplateColumns: 'auto minmax(0, 1fr) 42px',
      alignItems: 'center',
      gap: 8,
      flex: '1 1 190px',
    }}
  >
    {t}
    <input
      type="range"
      min="1"
      max={max}
      value={v}
      onChange={(e) => set(Number(e.target.value))}
      style={{ width: '100%', accentColor: C.a }}
    />
    <b style={{ whiteSpace: 'nowrap' }}>
      {v} {u}
    </b>
  </label>
);

export default function Ch23Conns() {
  const [s, setS] = useState(2);
  const [w, setW] = useState(2);
  const [t, setT] = useState(5);
  const sum = s * w * t;
  const over = sum > 100;
  const near = sum > 80;
  const full = Math.max(150, sum);
  const c = over ? C.bad : near ? C.warn : C.a;
  return (
    <Fig t="接続の数は、かけ算で増える">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 20px' }}>
        <Dial t="サーバー" v={s} max={8} set={(event) => setS(event)} u="台" />
        <Dial t="ワーカー" v={w} max={4} set={(event) => setW(event)} u="つ" />
        <Dial t="スレッド" v={t} max={10} set={(event) => setT(event)} u="本" />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(148px, 1fr))', gap: 8 }}>
        {Array.from({ length: s }, (_, i) => (
          <div key={i} style={{ padding: '6px 9px 9px', borderRadius: 8, border: `1px solid ${C.line}` }}>
            <div style={{ fontSize: 12.5, color: C.quiet }}>サーバー {i + 1}</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 5 }}>
              {Array.from({ length: w }, (_, j) => (
                <div
                  key={j}
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignContent: 'start',
                    gap: 3,
                    padding: 5,
                    minHeight: 32,
                    borderRadius: 5,
                    background: C.tint,
                  }}
                >
                  {Array.from({ length: t }, (_, k) => (
                    <span
                      key={k}
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: 4,
                        background: (i * w + j) * t + k >= 100 ? C.bad : C.a,
                      }}
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: 10 }}>
          <span>
            {s} 台 × {w} ワーカー × {t} 本 ＝
          </span>
          <b style={{ fontSize: 20, color: over ? C.bad : C.ink }}>{sum} 本</b>
        </div>
        <div style={{ position: 'relative', height: 40, marginTop: 4 }}>
          <div style={{ height: 16, borderRadius: 8, background: C.tint, overflow: 'hidden' }}>
            <div style={{ width: `${(sum / full) * 100}%`, height: 16, background: c, transition: 'width .3s' }} />
          </div>
          <div
            style={{
              position: 'absolute',
              left: `${(100 / full) * 100}%`,
              marginLeft: -1,
              marginTop: -20,
              height: 24,
              borderLeft: `2px solid ${C.ink}`,
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: `${(100 / full) * 100}%`,
              marginTop: 4,
              paddingLeft: 6,
              fontSize: 12.5,
              color: C.quiet,
              whiteSpace: 'nowrap',
              transform: full > 220 ? 'none' : 'translateX(-50%)',
            }}
          >
            上限 100
          </div>
        </div>
      </div>
      <Note tall c={c}>
        {over
          ? `上限を ${sum - 100} 本超えました。あふれた分は、つなごうとしても断られます。台数を増やしたのに、エラーが増える状態です。間に、接続をまとめる PgBouncer のような中継役を置きます。`
          : near
            ? 'ほとんど余裕がありません。ジョブの処理や、手作業の psql も接続を使います。サーバーを入れ替える間は、新旧の両方がつながることもあります。'
            : '点の 1 つが、接続 1 本です。1 つのワーカーには、スレッドと同じ数の接続が要ります。サーバーの台数を増やして、上限に届く所を探してみてください。'}
      </Note>
    </Fig>
  );
}
