// 第 39 章「認可とアプリ連携」の図：人と操作を選ぶと、404 と 403 のどちらで止まるか
import { useEffect, useState } from 'react';
import { C, soft, Fig, Row, Note, Btn } from './parts.jsx';

const WHO = [
  { t: '入っていない人', r: 'none', can: [0, 0, 0, 0] },
  { t: 'viewer', r: 'viewer', can: [1, 0, 0, 0] },
  { t: 'member', r: 'member', can: [1, 1, 1, 0] },
  { t: 'owner', r: 'owner', can: [1, 1, 1, 1] },
];
const DO = ['見る', 'タスクを書く', 'コメントする', '消す'];

export default function Ch39Gates() {
  const [w, setW] = useState(1);
  const [k, setK] = useState(1);
  const [n, setN] = useState(0);
  const who = WHO.at(w);
  const ok = who.can.at(k) > 0;
  const stop = w === 0 ? 1 : ok ? 3 : 2;
  const done = n >= stop;
  useEffect(() => {
    if (n === 0 || n >= stop) return undefined;
    const id = setTimeout(() => setN(n + 1), 800);
    return () => clearTimeout(id);
  }, [n, stop]);
  const x = [64, 196, 406, 622].at(Math.min(n, stop));
  const c = !done ? C.a : stop === 3 ? C.good : C.bad;
  const gate = (i, gx, t, d, code) => {
    const on = n === i;
    const shut = done && stop === i;
    const past = n > i;
    return (
      <g>
        <rect x={gx} y="32" width="170" height="66" rx="8" fill={C.card} />
        <rect
          x={gx}
          y="32"
          width="170"
          height="66"
          rx="8"
          fill={shut ? C.bad : past ? C.good : C.a}
          fillOpacity={shut ? 0.14 : past || on ? 0.1 : 0}
          stroke={shut ? C.bad : past ? C.good : on ? C.a : C.line}
          strokeWidth={shut || on || past ? 2 : 1.25}
        />
        <text x={gx + 85} y="54" textAnchor="middle" fontSize="14" fontWeight="600" fill={C.ink}>
          {t}
        </text>
        <text x={gx + 85} y="73" textAnchor="middle" fontSize="12.5" fill={C.quiet}>
          {d}
        </text>
        <g opacity={shut ? 1 : 0.25}>
          <line x1={gx + 85} x2={gx + 85} y1="98" y2="122" stroke={C.bad} strokeWidth="2" />
          <path d={`M${gx + 85} 130l-6 -10h12z`} fill={C.bad} />
          <text x={gx + 85} y="150" textAnchor="middle" fontSize="16" fontWeight="700" fill={C.ink}>
            {code}
          </text>
        </g>
      </g>
    );
  };
  const pick = (a, b) => {
    setW(a);
    setK(b);
    setN(1);
  };
  return (
    <Fig t="2 つの関門：見えないなら 404、許されないなら 403">
      <Row>
        <span style={{ color: C.quiet, width: 42 }}>人</span>
        {WHO.map((v, i) => (
          <Btn key={v.t} t={v.t} on={i === w} go={() => pick(i, k)} />
        ))}
      </Row>
      <Row>
        <span style={{ color: C.quiet, width: 42 }}>操作</span>
        {DO.map((t, i) => (
          <Btn key={t} t={t} on={i === k} go={() => pick(w, i)} />
        ))}
      </Row>
      <svg viewBox="0 0 680 158" role="img" aria-label="2 つの関門" style={{ display: 'block', width: '100%' }}>
        <line x1="64" x2="622" y1="14" y2="14" stroke={C.line} strokeDasharray="3 4" />
        <text x="64" y="70" textAnchor="middle" fontSize="13.5" fontWeight="600" fill={C.ink}>
          リクエスト
        </text>
        {gate(1, 130, '見てよいものから探す', 'Current.user.projects', '404')}
        {gate(2, 340, '役割を調べる', 'ProjectPolicy', '403')}
        <rect x="560" y="40" width="118" height="50" rx="8" fill={C.card} />
        <rect
          x="560"
          y="40"
          width="118"
          height="50"
          rx="8"
          fill={C.good}
          fillOpacity={done && stop === 3 ? 0.18 : 0}
          stroke={done && stop === 3 ? C.good : C.line}
          strokeWidth={done && stop === 3 ? 2.5 : 1.25}
        />
        <text x="619" y="70" textAnchor="middle" fontSize="14" fontWeight="600" fill={C.ink}>
          実行する
        </text>
        <g style={{ transition: 'transform .6s', transform: `translate(${x}px, 14px)` }}>
          <circle r="10" fill={c} />
          {done && stop < 3 ? (
            <path d="M-4 -4l8 8M4 -4l-8 8" stroke={C.card} strokeWidth="2.5" />
          ) : (
            <path d="M-3 -4l6 4l-6 4z" fill={C.card} />
          )}
        </g>
      </svg>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, textAlign: 'center' }}>
        <thead>
          <tr>
            <td />
            {DO.map((t, i) => (
              <th
                key={t}
                style={{ padding: '4px 4px', fontWeight: i === k ? 700 : 400, color: i === k ? C.ink : C.quiet }}
              >
                {t}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {WHO.slice(1).map((v, i) => (
            <tr key={v.t}>
              <th
                style={{
                  textAlign: 'left',
                  padding: '4px 10px',
                  borderTop: `1px solid ${C.line}`,
                  fontWeight: i + 1 === w ? 700 : 400,
                }}
              >
                {v.t}
              </th>
              {v.can.map((y, j) => (
                <td
                  key={j}
                  style={{
                    borderTop: `1px solid ${C.line}`,
                    fontWeight: 700,
                    background: i + 1 === w && j === k ? soft(y ? C.good : C.bad, 24) : 'transparent',
                  }}
                >
                  {y ? '○' : ''}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <Note c={done ? c : C.a}>
        {n === 0
          ? '人と操作を選ぶと、リクエストが流れます。'
          : !done
            ? '判定しています。'
            : stop === 1
              ? '自分のものの中にないので、404 です。403 と答えると、その番号のプロジェクトがあることを教えてしまいます。'
              : stop === 2
                ? `見えはしますが、${who.t} には「${DO.at(k)}」が許されていません。あることは知っているので、403 と答えてかまいません。`
                : '2 つとも通りました。'}
      </Note>
    </Fig>
  );
}
