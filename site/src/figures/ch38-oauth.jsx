// 第 38 章「OAuth と OpenID Connect」の図：Google でログインする流れと、PKCE と state の守り
import { useState } from 'react';
import { C, soft, Fig, Row, Note, Btn, Play } from './parts.jsx';

const M = [
  {
    t: 'うまくいく流れ',
    w: 'ブラウザ',
    s: [
      {
        a: 0,
        b: 1,
        t: '「Google でログイン」を押す',
        x: [],
        y: ['state', 'nonce', 'verifier'],
        z: [],
        d: 'タスク管理は、長い文字を 3 つ作り、このブラウザの分として覚えます。',
      },
      {
        a: 1,
        b: 0,
        t: 'Google へ行ってください',
        x: ['state', 'nonce', 'verifier のハッシュ'],
        y: ['state', 'nonce', 'verifier'],
        z: [],
        d: '行き先の URL に、state と nonce、それに verifier のハッシュを付けます。verifier そのものは、渡しません。',
      },
      {
        a: 0,
        b: 2,
        t: 'ログインして、許可する',
        x: [],
        y: ['state', 'nonce', 'verifier'],
        z: ['state', 'nonce', 'verifier のハッシュ'],
        d: 'パスワードを入れる相手は、Google だけです。タスク管理には見えません。',
      },
      {
        a: 2,
        b: 0,
        t: '引換券と state を持って、戻る',
        x: ['state', '引換券'],
        y: ['state', 'nonce', 'verifier'],
        z: ['nonce', 'verifier のハッシュ', '引換券'],
        d: '戻り先は、前もって登録した URL だけです。URL は履歴に残るので、本物の代わりに、すぐ切れる引換券を持たせます。',
      },
      {
        a: 0,
        b: 1,
        t: '引換券と state',
        x: [],
        y: ['state', 'nonce', 'verifier', '引換券'],
        z: ['nonce', 'verifier のハッシュ', '引換券'],
        d: '届いた state が、覚えていたものと同じかを確かめます。同じなら、出かけた本人が帰ってきています。',
      },
      {
        a: 1,
        b: 2,
        t: '引換券と verifier',
        x: [],
        y: ['nonce', 'verifier', '引換券'],
        z: ['nonce', 'verifier のハッシュ', '引換券'],
        d: 'ここからは、サーバー同士です。Google は、届いた verifier のハッシュが、はじめに預かったものと同じかを確かめます。',
      },
      {
        a: 2,
        b: 1,
        t: 'ID トークン',
        x: [],
        y: ['nonce', 'ID トークン'],
        z: [],
        d: '引換券は、1 回使ったら終わりです。タスク管理は、署名、宛先、期限、nonce を確かめて、誰かを知ります。',
      },
      {
        a: 1,
        b: 0,
        t: 'ログインの Cookie',
        ok: 1,
        x: ['Cookie'],
        y: ['ログインの記録'],
        z: [],
        d: 'あとは、第 37 章のふつうのログインと同じです。',
      },
    ],
  },
  {
    t: '引換券を盗まれたら',
    w: '盗んだ人',
    s: [
      {
        a: 0,
        b: 1,
        t: '自分でログインを始める',
        x: ['盗んだ引換券'],
        y: ['この人の verifier'],
        z: ['被害者のハッシュ', '引換券'],
        d: '盗んだ引換券を使うために、自分のブラウザでログインを始めました。タスク管理は、この人用に新しい verifier を作ります。',
      },
      {
        a: 0,
        b: 1,
        t: '盗んだ引換券を出す',
        x: [],
        y: ['この人の verifier', '盗んだ引換券'],
        z: ['被害者のハッシュ', '引換券'],
        d: '自分の state と一緒に、盗んだ引換券を差し出します。',
      },
      {
        a: 1,
        b: 2,
        t: '引換券と、この人の verifier',
        x: [],
        y: ['この人の verifier', '盗んだ引換券'],
        z: ['被害者のハッシュ', '引換券'],
        d: 'タスク管理は、いつもどおりに替えもらいに行きます。',
      },
      {
        a: 2,
        b: 1,
        t: '断る',
        ok: 1,
        x: [],
        y: ['この人の verifier'],
        z: ['被害者のハッシュ'],
        d: '引換券には、被害者が出かけるときに預けたハッシュが結び付いています。この verifier からは同じハッシュにならないので、ID トークンは出ません。PKCE の守りです。',
      },
    ],
  },
  {
    t: '偽の帰り道を踏まされたら',
    w: 'ブラウザ',
    s: [
      {
        a: 0,
        b: 1,
        t: '攻撃する人の引換券と state',
        x: [],
        y: ['攻撃する人の引換券', 'このブラウザの state はない'],
        z: [],
        d: '攻撃する人が、自分の引換券を付けた帰りの URL を作り、ほかの人に押させました。',
      },
      {
        a: 1,
        b: 0,
        t: '断る',
        ok: 1,
        x: [],
        y: ['このブラウザの state はない'],
        z: [],
        d: 'このブラウザの分として覚えた state と合いません。通していたら、押した人は攻撃する人のアカウントに入り、そこに自分の情報を書く所でした。',
      },
    ],
  },
];

const X = (i) => 100 + i * 240;
const Y = (i) => 72 + i * 37;
const H = 342;

export default function Ch38Oauth() {
  const [m, setM] = useState(0);
  const [n, setN] = useState(0);
  const g = M.at(m);
  const v = g.s.at(n);
  const hold = [
    { t: g.w, k: v.x },
    { t: 'タスク管理', k: v.y },
    { t: 'Google', k: v.z },
  ];
  return (
    <Fig t="本物はサーバー同士で受け取り、ブラウザには引換券だけを持たせる">
      <Row>
        {M.map((x, i) => (
          <Btn
            key={x.t}
            t={x.t}
            on={i === m}
            go={() => {
              setM(i);
              setN(0);
            }}
          />
        ))}
      </Row>
      <svg
        viewBox={`0 0 680 ${H}`}
        role="img"
        aria-label="OAuth のやり取り"
        style={{ display: 'block', width: '100%' }}
      >
        {hold.map((h, i) => {
          const on = v.a === i || v.b === i;
          return (
            <g key={i}>
              <line x1={X(i)} x2={X(i)} y1="34" y2={H - 2} stroke={C.line} strokeDasharray="2 5" />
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
                {h.t}
              </text>
            </g>
          );
        })}
        {g.s.map((w, i) => {
          const a = X(w.a);
          const b = X(w.b);
          const q = b > a ? 1 : -1;
          const y = Y(i);
          const on = i === n;
          const c = on ? (w.ok ? C.good : C.a) : C.line;
          const wide = Math.abs(w.a - w.b) > 1;
          return (
            <g key={i} opacity={i > n ? 0.3 : 1}>
              <text
                x={wide ? X(0) + 120 : (a + b) / 2}
                y={y - 7}
                textAnchor="middle"
                fontSize="13"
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
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
        {hold.map((h, i) => (
          <div key={i} style={{ padding: '6px 10px 9px', borderRadius: 8, background: C.tint, minHeight: 78 }}>
            <div style={{ fontSize: 12, color: C.quiet }}>{h.t}が持つもの</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
              {h.k.map((t) => (
                <span
                  key={t}
                  style={{
                    fontSize: 12.5,
                    padding: '0 8px',
                    borderRadius: 6,
                    border: `1px solid ${C.line}`,
                    background: t.indexOf('引換券') >= 0 || t === 'ID トークン' ? soft(C.a, 22) : C.card,
                  }}
                >
                  {t}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>
      <Play n={n} min={0} max={g.s.length - 1} set={(x) => setN(x)} ms={3200} />
      <Note tall c={v.ok ? C.good : C.a}>
        {v.d}
      </Note>
    </Fig>
  );
}
