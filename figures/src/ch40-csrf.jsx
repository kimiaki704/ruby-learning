// 第 40 章「代表的な脆弱性」の図：よそのサイトから送らせたときの流れと、2 つの守り
import { useState } from 'react';
import { C, soft, Fig, Row, Note, Play } from './parts.jsx';

const X = (i) => 100 + i * 240;
const Y = (i) => 78 + i * 44;
const H = 232;

export default function Ch40Csrf() {
  const [lax, setLax] = useState(false);
  const [mark, setMark] = useState(false);
  const [n, setN] = useState(0);
  const open = !lax && !mark;
  const s = [
    { a: 1, b: 0, t: 'たまたま開く', d: 'タスク管理にログインしたまま、よそのサイトを開きました。' },
    {
      a: 0,
      b: 1,
      t: '「消す」を勝手に送るページ',
      d: '届いたページには、開いただけでタスク管理へ送信するしかけが入っています。利用者は、何も押していません。',
    },
    {
      a: 1,
      b: 2,
      t: lax ? 'POST（Cookie なし）' : 'POST（Cookie 付き）',
      d: lax
        ? 'SameSite=Lax の Cookie は、よそのサイトからの POST には付きません。サーバーには、誰の操作か分かりません。'
        : 'Cookie は、宛先が同じなら自動で付きます。サーバーには、本人の操作に見えます。',
    },
    {
      a: 2,
      b: 1,
      bad: open ? 1 : 0,
      ok: open ? 0 : 1,
      t: open ? '消しました' : mark ? '断る（422）' : 'ログインしてください',
      d: open
        ? '本人の操作と見分けが付かないので、消してしまいました。'
        : mark
          ? 'フォームに入れておいた印が、付いていません。よそのサイトは、こちらの画面の中身を読めないので、印を知りようがありません。'
          : 'Cookie がないので、ログインしていない人と同じ扱いです。何も消えません。',
    },
  ];
  const v = s.at(n);
  const box = (t, on, set) => (
    <label
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 7,
        cursor: 'pointer',
        padding: '4px 12px',
        borderRadius: 8,
        border: `1px solid ${on ? C.good : C.line}`,
        background: on ? soft(C.good, 12) : 'transparent',
      }}
    >
      <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} style={{ accentColor: C.good }} />
      {t}
    </label>
  );
  const boxCopy2_ = (t, on, set) => (
    <label
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 7,
        cursor: 'pointer',
        padding: '4px 12px',
        borderRadius: 8,
        border: `1px solid ${on ? C.good : C.line}`,
        background: on ? soft(C.good, 12) : 'transparent',
      }}
    >
      <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} style={{ accentColor: C.good }} />
      {t}
    </label>
  );
  return (
    <Fig t="よそのサイトから、勝手に送らせる（CSRF）">
      <Row>
        {box('守り 1：Cookie に SameSite=Lax', lax, (x) => setLax(x))}
        {boxCopy2_('守り 2：フォームの印を確かめる', mark, (x) => setMark(x))}
      </Row>
      <svg viewBox={`0 0 680 ${H}`} role="img" aria-label="CSRF の流れ" style={{ display: 'block', width: '100%' }}>
        {['よそのサイト', '利用者のブラウザ', 'タスク管理'].map((t, i) => {
          const on = v.a === i || v.b === i;
          return (
            <g key={t}>
              <line x1={X(i)} x2={X(i)} y1="34" y2={H - 2} stroke={C.line} strokeDasharray="2 5" />
              <rect x={X(i) - 72} y="3" width="144" height="31" rx="8" fill={C.card} />
              <rect
                x={X(i) - 72}
                y="3"
                width="144"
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
        {s.map((w, i) => {
          const a = X(w.a);
          const b = X(w.b);
          const q = b > a ? 1 : -1;
          const y = Y(i);
          const on = i === n;
          const c = on ? (w.bad ? C.bad : w.ok ? C.good : C.a) : C.line;
          return (
            <g key={i} opacity={i > n ? 0.3 : 1}>
              <text
                x={(a + b) / 2}
                y={y - 7}
                textAnchor="middle"
                fontSize="13.5"
                fontWeight={on ? 600 : 400}
                fill={C.ink}
              >
                {w.t}
              </text>
              <line x1={a} x2={b - q * 8} y1={y} y2={y} stroke={c} strokeWidth={on ? 2.5 : 1.25} />
              <path d={`M${b} ${y}l${-9 * q} -5v10z`} fill={c} />
            </g>
          );
        })}
      </svg>
      <Play n={n} min={0} max={3} set={(x) => setN(x)} ms={2800} />
      <Note c={v.bad ? C.bad : v.ok ? C.good : C.a}>{v.d}</Note>
    </Fig>
  );
}
