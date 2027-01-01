// 第 27 章「関連とクエリ」の図：N+1 の問い合わせの数と、かかる時間。includes を使ったときとの比べっこ
import { useEffect, useState } from 'react';
import { C, mono, Fig, Row, Note, Btn } from './parts.jsx';

const ms = (x) => (x < 10 ? x.toFixed(1) : Math.round(x).toLocaleString());

const Lane = ({ k, one, sum, t, code, q, c }) => {
  const at = Math.min(k, q);
  const end = at === q;
  const w = 560 / sum;
  return (
    <div style={{ padding: '9px 12px', borderRadius: 8, border: `1px solid ${end ? c : C.line}` }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '0 12px' }}>
        <b>{t}</b>
        <code style={{ fontFamily: mono, fontSize: 12.5, color: C.quiet }}>{code}</code>
        <span style={{ marginLeft: 'auto' }}>
          問い合わせ <b style={{ fontSize: 16 }}>{at}</b> 回
          {end ? (
            <span>
              、<b style={{ fontSize: 16, color: c }}>{ms(q * one)}</b> ミリ秒
            </span>
          ) : null}
        </span>
      </div>
      <svg viewBox="0 0 560 22" role="img" aria-label={t} style={{ display: 'block', width: '100%', marginTop: 4 }}>
        {Array.from({ length: q }, (_, i) => (
          <rect
            key={i}
            x={i * w}
            y="2"
            width={Math.max(0.8, w - (w > 5 ? 2 : 0.6))}
            height="18"
            rx={w > 8 ? 3 : 0}
            fill={i === 0 ? C.a : c}
            fillOpacity={i < at ? (i === 0 ? 1 : 0.75) : 0.14}
          />
        ))}
      </svg>
    </div>
  );
};

const Log = ({ list, more }) => (
  <div
    style={{
      flex: '1 1 290px',
      padding: '8px 12px',
      borderRadius: 8,
      background: C.tint,
      fontFamily: mono,
      fontSize: 12,
      lineHeight: '21px',
    }}
  >
    {list.map((t) => (
      <div key={t}>{t}</div>
    ))}
    {more ? <div style={{ color: C.quiet }}>… あと {more} 本</div> : null}
  </div>
);

export default function Ch27Nplus() {
  const [N, setN] = useState(20);
  const [far, setFar] = useState(true);
  const [k, setK] = useState(999);
  const sum = N + 1;
  const one = far ? 1.08 : 0.08;
  const run = k < sum;
  useEffect(() => {
    if (k >= sum) return undefined;
    const id = setTimeout(() => setK(k + Math.max(1, Math.round(sum / 90))), Math.max(28, Math.min(160, 3200 / sum)));
    return () => clearTimeout(id);
  }, [k, sum]);
  return (
    <Fig t="一覧が 1 件増えるたびに、問い合わせも 1 回増える">
      <Row>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          タスク
          <input
            type="range"
            min="3"
            max="200"
            value={N}
            onChange={(e) => {
              setN(Number(e.target.value));
              setK(999);
            }}
            style={{ width: 150, accentColor: C.a }}
          />
          <b style={{ width: 52 }}>{N} 件</b>
        </label>
        <Btn t="DB は手元" on={!far} go={() => setFar(false)} />
        <Btn t="DB は別のマシン" on={far} go={() => setFar(true)} />
        <Btn t={run ? '動いています' : '同時に動かす'} on={run} go={() => setK(0)} />
      </Row>
      <Lane k={k} one={one} sum={sum} t="1 件ずつ引く" code="project.tasks" q={sum} c={C.bad} />
      <Lane k={k} one={one} sum={sum} t="先に伝える" code="project.tasks.includes(:assignee)" q={2} c={C.good} />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        <Log
          list={[
            'SELECT … FROM tasks WHERE project_id = 2',
            'SELECT … FROM users WHERE id = 1 LIMIT 1',
            'SELECT … FROM users WHERE id = 2 LIMIT 1',
            'SELECT … FROM users WHERE id = 3 LIMIT 1',
          ]}
          more={N - 3}
        />
        <Log
          list={[
            'SELECT … FROM tasks WHERE project_id = 2',
            `SELECT … FROM users WHERE id IN (1, 2, 3${N > 3 ? ', …' : ''})`,
          ]}
          more={0}
        />
      </div>
      <Note c={far && N > 40 ? C.bad : C.a}>
        {far
          ? `別のマシンにあると、1 回ごとに往復の 1 ミリ秒がかかります。${sum} 回なら、往復だけで ${sum} ミリ秒です。`
          : '手元のデータベースは往復がほぼ 0 なので、何回呼んでも速く見えます。だから、開発中には気づきません。'}
      </Note>
      <span style={{ fontSize: 12.5, color: C.quiet }}>
        時間は、第 23 章の測定値から計算したものです。担当者が全員違うときの数で、同じ人の 2 回目は CACHE になります。
      </span>
    </Fig>
  );
}
