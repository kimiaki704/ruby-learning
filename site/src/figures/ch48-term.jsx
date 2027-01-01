// 第 48 章「Linux とプロセス」の図：答えている途中で、TERM や KILL が届いたときの流れ
import { useState } from 'react';
import { C, Fig, Row, Note, Btn } from './parts.jsx';

const M = ['TERM を Puma に', 'TERM を、受け取らないサーバーに', 'KILL'];
const G = [
  { t: 'Docker 10 秒', s: 10 },
  { t: 'Kubernetes 30 秒', s: 30 },
  { t: 'systemd 90 秒', s: 90 },
];

export default function Ch48Term() {
  const [m, setM] = useState(0);
  const [L, setL] = useState(2);
  const [g, setG] = useState(0);
  const lim = G.at(g).s;
  const sig = 0.5;
  const end = m > 0 ? sig : Math.min(L, sig + lim);
  const fine = end >= L;
  const max = L * 1.12;
  const x = (s) => 92 + (s / max) * 580;
  const cut = m === 0 && !fine;
  const bar = (a, b, y, t, c, dash) => {
    const w = Math.max(2, x(b) - x(a));
    return (
      <g>
        <rect
          x={x(a)}
          y={y}
          width={w}
          height="30"
          rx="5"
          fill={dash ? 'none' : c}
          fillOpacity="0.24"
          stroke={c}
          strokeWidth="1.5"
          strokeDasharray={dash ? '4 4' : 'none'}
        />
        {w > t.length * 13 + 8 ? (
          <text x={x(a) + w / 2} y={y + 20} textAnchor="middle" fontSize="13" fill={C.ink}>
            {t}
          </text>
        ) : null}
      </g>
    );
  };
  return (
    <Fig t="答えている途中で、止まれの合図が来たら">
      <Row>
        {M.map((t, i) => (
          <Btn key={t} t={t} on={i === m} go={() => setM(i)} />
        ))}
      </Row>
      <Row>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          答えるのにかかる時間
          <input
            type="range"
            min="1"
            max="40"
            value={L}
            onChange={(e) => setL(Number(e.target.value))}
            style={{ width: 140, accentColor: C.a }}
          />
          <b style={{ width: 44 }}>{L} 秒</b>
        </label>
      </Row>
      <Row>
        <span style={{ color: C.quiet }}>待ってもらえる時間</span>
        {G.map((v, i) => (
          <Btn key={v.t} t={v.t} on={i === g && m === 0} off={m > 0} go={() => setG(i)} />
        ))}
      </Row>
      <svg
        viewBox="0 0 680 176"
        role="img"
        aria-label="合図が届いたあとの時間の流れ"
        style={{ display: 'block', width: '100%' }}
      >
        <text x="0" y="52" fontSize="13" fill={C.quiet}>
          いまの客
        </text>
        <text x="0" y="96" fontSize="13" fill={C.quiet}>
          新しい客
        </text>
        <text x="0" y="140" fontSize="13" fill={C.quiet}>
          サーバー
        </text>
        {bar(0, end, 32, fine ? '答える' : '途中まで', fine ? C.good : C.bad)}
        {fine ? null : bar(end, L, 32, '返事のないまま切れる', C.bad, true)}
        {bar(0, sig, 76, '受ける', C.a)}
        {bar(sig, L, 76, '', C.line, true)}
        <text
          x={x(!cut ? (sig + L) / 2 : L - end > end - sig ? (end + L) / 2 : (sig + end) / 2)}
          y="96"
          textAnchor="middle"
          fontSize="13"
          fill={C.ink}
        >
          {m === 0 ? '窓口を閉めたので、断る' : 'だれもいない'}
        </text>
        {bar(0, sig, 120, '', C.a)}
        {m === 0 ? bar(sig, end, 120, '片付け中', C.warn) : null}
        {fine ? (
          <text x={x(end) + 5} y="140" fontSize="13" fontWeight="600" fill={C.ink}>
            終了
          </text>
        ) : null}
        <line x1={x(sig)} x2={x(sig)} y1="20" y2="156" stroke={C.ink} strokeWidth="2" strokeDasharray="4 3" />
        <text x={x(sig)} y="14" textAnchor={L > 6 ? 'start' : 'middle'} fontSize="13" fontWeight="600" fill={C.ink}>
          {m === 2 ? 'KILL' : 'TERM'}
        </text>
        {cut ? (
          <g>
            <line x1={x(end)} x2={x(end)} y1="20" y2="156" stroke={C.bad} strokeWidth="2.5" />
            <text x={x(end)} y="14" textAnchor="middle" fontSize="13" fontWeight="700" fill={C.ink}>
              KILL
            </text>
          </g>
        ) : null}
        <text x="92" y="172" fontSize="12" fill={C.quiet}>
          0 秒
        </text>
        <text x={x(L)} y="172" textAnchor="middle" fontSize="12" fill={C.quiet}>
          {L} 秒
        </text>
      </svg>
      <Note c={fine ? C.good : C.bad}>
        {m === 2
          ? 'KILL は、プログラムに知らされません。片付ける暇もなく、その場で消えます。'
          : m === 1
            ? '受け取る仕組みを書いていないと、TERM でもすぐに終わります。答えている途中の客は、切られます。'
            : fine
              ? '窓口を先に閉め、いまの客に答え終わってから、自分で終わります。'
              : `${lim} 秒までは待ってもらえましたが、終わらないので KILL が届きました。長い仕事は、ジョブに回して短く分けます。`}
      </Note>
    </Fig>
  );
}
