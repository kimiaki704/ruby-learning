// 第 15 章「Rack」の図：ミドルウェアの行きと帰り。順番を入れ替えると、ログがどう変わるか
import { useState } from 'react';
import { C, mono, Fig, Row, Note, Btn, Play } from './parts.jsx';

const ORD = [
  ['AccessLog', 'ContentLength', 'RequestId'],
  ['ContentLength', 'AccessLog', 'RequestId'],
];

const IN = [
  { t: 'AccessLog', d: '行き。始まった時刻だけ覚えて、中に渡します。' },
  { t: 'ContentLength', d: '行き。することがないので、そのまま中に渡します。' },
  { t: 'RequestId', d: '行き。リクエストに番号を付けて、中に渡します。' },
];

export default function Ch15Onion() {
  const [o, setO] = useState(0);
  const [n, setN] = useState(0);
  const list = ORD.at(o);
  const at = n < 3 ? n : n === 3 ? 3 : 6 - n;
  const back = n > 3;
  const name = at === 3 ? '' : list.at(at);
  const passed = (t) => back && list.indexOf(t) >= at;
  const len = passed('ContentLength');
  const log = passed('AccessLog');
  const lenFirst = o === 0;
  const d =
    n === 3
      ? 'いちばん内側のアプリが、[状態, ヘッダー, 本文] の 3 つ組を返します。ここで折り返しです。'
      : !back
        ? IN.find((v) => v.t === name).d
        : name === 'RequestId'
          ? '帰り。行きに付けた番号を、応答のヘッダーにも書きます。'
          : name === 'ContentLength'
            ? '帰り。本文の長さ 6 を数えて、content-length を書き足します。'
            : lenFirst
              ? '帰り。内側が全部終わっているので、content-length ももうあります。正しい大きさを記録できました。'
              : '帰り。content-length を書く係は、もっと外側です。まだ書かれていないので、大きさが 0 と記録されました。';
  const wrong = back && name === 'AccessLog' && !lenFirst;
  const R = [
    { x: 60, y: 4, w: 560, h: 206 },
    { x: 140, y: 38, w: 400, h: 146 },
    { x: 220, y: 72, w: 240, h: 86 },
  ];
  const px = [100, 180, 250, 340].at(at);
  const py = n === 3 ? 118 : back ? 142 : 116;
  return (
    <Fig t="ミドルウェアは、玉ねぎのようにアプリを包む">
      <Row>
        <Btn
          t="AccessLog がいちばん外"
          on={o === 0}
          go={() => {
            setO(0);
            setN(0);
          }}
        />
        <Btn
          t="ContentLength と入れ替える"
          on={o === 1}
          go={() => {
            setO(1);
            setN(0);
          }}
        />
      </Row>
      <svg
        viewBox="0 0 680 214"
        role="img"
        aria-label="ミドルウェアは、玉ねぎのようにアプリを包む"
        style={{ display: 'block', width: '100%' }}
      >
        {R.map((q, i) => (
          <g key={i}>
            <rect x={q.x} y={q.y} width={q.w} height={q.h} rx="10" fill={C.card} />
            <rect
              x={q.x}
              y={q.y}
              width={q.w}
              height={q.h}
              rx="10"
              fill={wrong && i === at ? C.bad : C.a}
              fillOpacity={i === at ? 0.14 : 0.03}
              stroke={i === at ? (wrong ? C.bad : C.a) : C.line}
              strokeWidth={i === at ? 2.5 : 1.25}
            />
            <text x={q.x + q.w / 2} y={q.y + 22} textAnchor="middle" fontSize="14" fontWeight="600" fill={C.ink}>
              {list.at(i)}
            </text>
          </g>
        ))}
        <rect x="290" y="102" width="100" height="44" rx="8" fill={C.card} />
        <rect
          x="290"
          y="102"
          width="100"
          height="44"
          rx="8"
          fill={C.good}
          fillOpacity={at === 3 ? 0.2 : 0.05}
          stroke={at === 3 ? C.good : C.line}
          strokeWidth={at === 3 ? 2.5 : 1.25}
        />
        <text x="340" y="130" textAnchor="middle" fontSize="14" fontWeight="600" fill={C.ink}>
          アプリ
        </text>
        <line x1="6" x2="290" y1="116" y2="116" stroke={C.line} strokeDasharray="3 4" />
        <line x1="6" x2="290" y1="142" y2="142" stroke={C.line} strokeDasharray="3 4" />
        <text x="8" y="108" fontSize="12.5" fill={C.quiet}>
          行き
        </text>
        <text x="8" y="160" fontSize="12.5" fill={C.quiet}>
          帰り
        </text>
        {at === 3 ? null : (
          <g style={{ transition: 'transform .45s', transform: `translate(${px}px, ${py}px)` }}>
            <circle r="9" fill={wrong ? C.bad : C.a} />
            <path d={back ? 'M4 -4l-6 4l6 4z' : 'M-4 -4l6 4l-6 4z'} fill={C.card} />
          </g>
        )}
      </svg>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        <div
          style={{
            flex: '1 1 300px',
            padding: '8px 14px',
            borderRadius: 8,
            border: `1px solid ${C.line}`,
            minHeight: 110,
          }}
        >
          <div style={{ fontSize: 12.5, color: C.quiet }}>いまの応答</div>
          {n < 3 ? (
            <span style={{ color: C.quiet }}>まだありません</span>
          ) : (
            <div style={{ fontFamily: mono, fontSize: 13 }}>
              <div>200</div>
              <div>content-type: text/plain</div>
              {passed('RequestId') ? (
                <div style={{ fontWeight: name === 'RequestId' ? 700 : 400 }}>x-request-id: 7f3a</div>
              ) : null}
              {len ? <div style={{ fontWeight: name === 'ContentLength' ? 700 : 400 }}>content-length: 6</div> : null}
            </div>
          )}
        </div>
        <div
          style={{
            flex: '1 1 260px',
            padding: '8px 14px',
            borderRadius: 8,
            border: `1px solid ${log && !lenFirst ? C.bad : C.line}`,
          }}
        >
          <div style={{ fontSize: 12.5, color: C.quiet }}>アクセスログ</div>
          {log ? (
            <div style={{ fontFamily: mono, fontSize: 13 }}>
              GET / 200 <b style={{ color: lenFirst ? C.good : C.bad }}>{lenFirst ? '6' : '0'}</b> バイト
            </div>
          ) : (
            <span style={{ color: C.quiet }}>まだ書かれていません</span>
          )}
        </div>
      </div>
      <Play n={n} min={0} max={6} set={setN} ms={2200} />
      <Note c={wrong ? C.bad : C.a}>{d}</Note>
    </Fig>
  );
}
