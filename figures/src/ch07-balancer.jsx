// 第 7 章「HTTP の進化と本番の経路」の図：台を落としたり遅くしたりして、ロードバランサーが返す番号を見る
import { useState } from 'react';
import { C, Fig, Row, Note, Btn } from './parts.jsx';

const SAY = ['元気', '落ちている', '答えが遅い'];

const R = [
  {
    c: 200,
    d: 'アプリサーバーが答えました。次のリクエストは、別の台に渡ります。「送る」を何度か押すと、順番に回ります。',
  },
  {
    c: 502,
    d: '502 Bad Gateway。渡した台に、繋がりませんでした。答えたのはロードバランサーなので、Rails のログには何も残りません。プロセスが落ちていないか、デプロイの直後でないかを調べます。',
  },
  {
    c: 504,
    d: '504 Gateway Timeout。25 秒待っても、答えが来ませんでした。台は生きています。遅い SQL や、外の API の待ち時間を調べます。',
  },
  {
    c: 503,
    d: '503 Service Unavailable。点検で全部の台が外され、渡す相手がいません。点検の結果と、メンテナンスの設定を見ます。',
  },
];

export default function Ch07Balancer() {
  const [s, setS] = useState([0, 0, 0]);
  const [hc, setHc] = useState(false);
  const [turn, setTurn] = useState(0);
  const [last, setLast] = useState({ to: -1, r: -1 });
  const live = [0, 1, 2].filter((i) => !(hc && s.at(i) === 1));
  const flip = (i) => {
    setS(s.map((v, k) => (k === i ? (v + 1) % 3 : v)));
    setLast({ to: -1, r: -1 });
  };
  const send = () => {
    if (live.length === 0) {
      setLast({ to: -1, r: 3 });
      return;
    }
    const to = live.at(turn % live.length);
    setTurn(turn + 1);
    setLast({ to, r: s.at(to) });
  };
  const res = last.r < 0 ? null : R.at(last.r);
  const good = last.r === 0;
  const rc = last.r < 0 ? C.line : good ? C.good : C.bad;
  const Y = (i) => 8 + i * 74;
  const tone = (v) => (v === 0 ? C.good : v === 1 ? C.bad : C.warn);
  return (
    <Fig t="502・503・504 は、手前のロードバランサーが返している">
      <Row>
        <span style={{ color: C.quiet }}>台を押して変える</span>
        {s.map((v, i) => (
          <Btn key={i} t={`${i + 1} 号機：${SAY.at(v)}`} go={() => flip(i)} />
        ))}
      </Row>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
        <input
          type="checkbox"
          checked={hc}
          onChange={(e) => {
            setHc(e.target.checked);
            setLast({ to: -1, r: -1 });
          }}
          style={{ width: 17, height: 17, accentColor: C.a }}
        />
        落ちた台を、点検（ヘルスチェック）で外す
      </label>
      <svg
        viewBox="0 0 680 216"
        role="img"
        aria-label="502・503・504 は、手前のロードバランサーが返している"
        style={{ display: 'block', width: '100%' }}
      >
        {[0, 1, 2].map((i) => {
          const on = last.to === i;
          const out = hc && s.at(i) === 1;
          const c = on ? rc : C.line;
          return (
            <g key={i} opacity={out ? 0.35 : 1}>
              <line
                x1="404"
                y1="108"
                x2="506"
                y2={Y(i) + 29}
                stroke={c}
                strokeWidth={on ? 3 : 1.25}
                strokeDasharray={out ? '4 5' : 'none'}
              />
              <rect x="506" y={Y(i)} width="170" height="58" rx="8" fill={C.card} />
              <rect
                x="506"
                y={Y(i)}
                width="170"
                height="58"
                rx="8"
                fill={tone(s.at(i))}
                fillOpacity="0.1"
                stroke={on ? rc : tone(s.at(i))}
                strokeWidth={on ? 3 : 1.5}
              />
              <text
                x="591"
                y={Y(i) + 25}
                textAnchor="middle"
                fontSize="14"
                fontWeight="600"
                fill={C.ink}
              >{`Rails ${i + 1} 号機`}</text>
              <text x="591" y={Y(i) + 44} textAnchor="middle" fontSize="12.5" fill={C.quiet}>
                {out ? '外されている' : SAY.at(s.at(i))}
              </text>
            </g>
          );
        })}
        <line x1="142" x2="220" y1="108" y2="108" stroke={rc} strokeWidth={last.r < 0 ? 1.25 : 3} />
        <rect x="4" y="79" width="138" height="58" rx="8" fill="none" stroke={C.line} strokeWidth="1.25" />
        <text x="73" y="113" textAnchor="middle" fontSize="14" fontWeight="600" fill={C.ink}>
          アプリ
        </text>
        <rect
          x="220"
          y="68"
          width="184"
          height="80"
          rx="8"
          fill={last.r > 0 ? C.bad : C.a}
          fillOpacity="0.1"
          stroke={last.r > 0 ? C.bad : C.line}
          strokeWidth={last.r > 0 ? 2.5 : 1.25}
        />
        <text x="312" y="103" textAnchor="middle" fontSize="14" fontWeight="600" fill={C.ink}>
          ロードバランサー
        </text>
        <text x="312" y="123" textAnchor="middle" fontSize="12.5" fill={C.quiet}>
          25 秒まで待つ
        </text>
        {res ? (
          <g>
            <rect x="152" y="160" width="56" height="30" rx="6" fill={rc} />
            <text x="180" y="181" textAnchor="middle" fontSize="16" fontWeight="700" fill={C.card}>
              {res.c}
            </text>
          </g>
        ) : null}
      </svg>
      <Row>
        <Btn t="リクエストを送る" big go={() => send()} />
      </Row>
      <Note tall c={last.r > 0 ? C.bad : C.a}>
        {res
          ? res.d
          : '上のボタンで台の様子を変えてから、リクエストを送ってみてください。同じ「落ちている」でも、点検で外すかどうかで、返ってくる番号が変わります。'}
      </Note>
    </Fig>
  );
}
