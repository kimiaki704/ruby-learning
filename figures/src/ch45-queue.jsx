// 第 45 章「非同期処理」の図：仕事の列を何人かで片付けるときの、ロックの書き方による違い
import { useState } from 'react';
import { C, soft, Fig, Row, Note, Btn, Play } from './parts.jsx';

const M = [{ t: 'FOR UPDATE SKIP LOCKED' }, { t: 'FOR UPDATE だけ' }, { t: 'ロックなし' }];
const J = 12;

export default function Ch45Queue() {
  const [m, setM] = useState(0);
  const [w, setW] = useState(4);
  const [n, setN] = useState(99);
  const max = m === 0 ? Math.ceil(J / w) : J;
  const k = Math.min(n, max);
  const runs = m === 2 ? k * w : m === 1 ? k : Math.min(J, k * w);
  const H = w * 34 + 24;
  const times = (j) => (m === 2 ? (j < k ? w : 0) : (m === 1 ? j < k : Math.floor(j / w) < k) ? 1 : 0);
  return (
    <Fig t="待たずに次の行を取れるかで、速さが決まる">
      <Row>
        {M.map((x, i) => (
          <Btn
            key={x.t}
            t={x.t}
            on={i === m}
            go={() => {
              setM(i);
              setN(99);
            }}
          />
        ))}
      </Row>
      <Row>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          働く人
          <input
            type="range"
            min="1"
            max="4"
            value={w}
            onChange={(e) => {
              setW(Number(e.target.value));
              setN(99);
            }}
            style={{ width: 130, accentColor: C.a }}
          />
          <b>{w} 人</b>
        </label>
      </Row>
      <div>
        <div style={{ fontSize: 12.5, color: C.quiet }}>jobs の表（12 件、1 件 0.05 秒）</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(12, minmax(0, 1fr))', gap: 5, marginTop: 4 }}>
          {Array.from({ length: J }, (_, j) => {
            const q = times(j);
            const c = q > 1 ? C.bad : q ? C.good : C.line;
            return (
              <div
                key={j}
                style={{
                  height: 42,
                  borderRadius: 6,
                  border: `1.25px solid ${c}`,
                  background: q ? soft(c, 18) : C.card,
                  display: 'grid',
                  placeItems: 'center',
                  lineHeight: '15px',
                  fontSize: 13,
                  textAlign: 'center',
                }}
              >
                <span>
                  <b>{j + 1}</b>
                  <br />
                  <span style={{ fontSize: 11 }}>{q > 1 ? `${q} 回` : q ? '済' : ''}</span>
                </span>
              </div>
            );
          })}
        </div>
      </div>
      <svg
        viewBox={`0 0 680 ${H}`}
        role="img"
        aria-label="働く人ごとの時間の使い方"
        style={{ display: 'block', width: '100%' }}
      >
        {Array.from({ length: w }, (_, i) => (
          <g key={i}>
            <text x="0" y={i * 34 + 20} fontSize="13" fill={C.quiet}>{`ワーカー ${i + 1}`}</text>
            <line x1="84" x2="672" y1={i * 34 + 30} y2={i * 34 + 30} stroke={C.line} strokeOpacity="0.4" />
            {Array.from({ length: k }, (_, z) => {
              const j = m === 0 ? z * w + i : z;
              const wait = m === 1 && z % w !== i;
              const x = 84 + z * 49;
              return j >= J ? null : wait ? (
                <rect key={z} x={x} y={i * 34 + 3} width="47" height="24" rx="4" fill={C.bad} fillOpacity="0.16" />
              ) : (
                <g key={z}>
                  <rect
                    x={x}
                    y={i * 34 + 3}
                    width="47"
                    height="24"
                    rx="4"
                    fill={m === 2 && w > 1 ? C.bad : C.a}
                    fillOpacity="0.28"
                    stroke={m === 2 && w > 1 ? C.bad : C.a}
                  />
                  <text x={x + 23.5} y={i * 34 + 20} textAnchor="middle" fontSize="13" fontWeight="600" fill={C.ink}>
                    {j + 1}
                  </text>
                </g>
              );
            })}
          </g>
        ))}
        <text x="84" y={H - 4} fontSize="12" fill={C.quiet}>
          0 秒
        </text>
        <text x="672" y={H - 4} textAnchor="end" fontSize="12" fill={C.quiet}>
          0.6 秒
        </text>
      </svg>
      <Row>
        <Play n={k} min={0} max={max} set={(x) => setN(x)} ms={620} count={''} start="最初から動かす" />
        <span style={{ marginLeft: 'auto' }}>
          時間 <b style={{ fontSize: 17 }}>{(k * 0.05).toFixed(2)}</b> 秒　動いた回数{' '}
          <b style={{ fontSize: 17, color: runs > J ? C.bad : C.ink }}>{runs}</b> 回
        </span>
      </Row>
      <Note c={m && w > 1 ? C.bad : C.a}>
        {w === 1
          ? '1 人なので、どの書き方でも同じです。働く人を増やしてください。'
          : m === 0
            ? 'ほかの人が持っている行を飛ばして、次の行を取ります。増やした人数の分だけ、速くなります。'
            : m === 1
              ? '全員が同じ先頭の行を待ちます（薄い赤）。進めるのは 1 人だけなので、1 人のときと同じ時間がかかります。'
              : `${w} 人が同じ行を見て、同じ仕事をします。メールなら、同じ人に ${w} 通届きます。`}
      </Note>
    </Fig>
  );
}
