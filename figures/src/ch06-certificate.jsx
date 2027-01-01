// 第 6 章「TLS と HTTPS」の図：証明書をたどって確かめる流れ。設定を間違えると、どこで止まるか
import { useState } from 'react';
import { C, soft, Fig, Row, Note, Btn } from './parts.jsx';

const M = [
  {
    t: '正しい設定',
    f: -1,
    name: 'api.example.com',
    until: '2027-02-25 まで',
    mid: 1,
    d: '3 つとも満たしました。下の証明書の署名を、1 つ上の証明書で確かめていくと、OS が最初から信頼しているルートに行き着きます。',
  },
  {
    t: '期限が切れた',
    f: 2,
    name: 'api.example.com',
    until: '2026-12-20 まで',
    mid: 1,
    e: 'certificate has expired',
    d: '署名も名前も正しいのに、期限だけで断られます。自動で更新する仕組みが止まっていないかを調べます。',
  },
  {
    t: '名前が違う',
    f: 1,
    name: 'www.example.com',
    until: '2027-02-25 まで',
    mid: 1,
    e: 'no alternative certificate subject name matches',
    d: '本物の証明書ですが、別の名前のものです。api.example.com に繋ぎたいのに、www のものを見せられました。そのホスト名を含む証明書にします。',
  },
  {
    t: '中間証明書を送り忘れた',
    f: 0,
    name: 'api.example.com',
    until: '2027-02-25 まで',
    mid: 0,
    e: 'unable to get local issuer certificate',
    d: '途中が抜けているので、上へたどれません。ブラウザは自分で補うことがあり、curl や一部の端末でだけ失敗します。サーバーに、中間証明書までつなげたファイルを設定します。',
  },
];

const CK = ['署名をたどると、信頼するルートに着くか', '名前が、繋ぎたいホスト名と同じか', '有効期間の中か'];

export default function Ch06Certificate() {
  const [m, setM] = useState(0);
  const v = M.at(m);
  const ok = v.f < 0;
  const card = (y, t, d, state) => {
    const c = state === 2 ? C.bad : state === 1 ? C.good : C.line;
    return (
      <g opacity={state === 3 ? 0.4 : 1}>
        <rect
          x="4"
          y={y}
          width="300"
          height="58"
          rx="8"
          fill={c}
          fillOpacity={state === 1 || state === 2 ? 0.1 : 0}
          stroke={c}
          strokeWidth={state === 2 ? 2.5 : 1.5}
          strokeDasharray={state === 3 ? '5 5' : 'none'}
        />
        <text x="154" y={y + 25} textAnchor="middle" fontSize="14.5" fontWeight="600" fill={C.ink}>
          {t}
        </text>
        <text x="154" y={y + 45} textAnchor="middle" fontSize="12.5" fill={C.quiet}>
          {d}
        </text>
      </g>
    );
  };
  const up = (y, good) => (
    <g>
      <line
        x1="154"
        x2="154"
        y1={y}
        y2={y - 26}
        stroke={good ? C.good : C.bad}
        strokeWidth="2"
        strokeDasharray={good ? 'none' : '4 4'}
      />
      {good ? (
        <path d={`M154 ${y - 32}l-6 10h12z`} fill={C.good} />
      ) : (
        <path d={`M147 ${y - 22}l14 14m0 -14l-14 14`} stroke={C.bad} strokeWidth="2.5" />
      )}
    </g>
  );
  return (
    <Fig t="証明書は、下から上へたどって確かめる">
      <Row>
        {M.map((x, i) => (
          <Btn key={x.t} t={x.t} on={i === m} go={() => setM(i)} />
        ))}
      </Row>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px 24px', alignItems: 'center' }}>
        <div style={{ flex: '1 1 290px', maxWidth: 330 }}>
          <svg
            viewBox="0 0 308 250"
            role="img"
            aria-label="証明書は、下から上へたどって確かめる"
            style={{ display: 'block', width: '100%' }}
          >
            {card(2, 'ルート証明書', 'OS に、最初から入っている', v.mid ? 1 : 0)}
            {up(92, v.mid)}
            {card(94, '中間証明書', v.mid ? 'サーバーが送ってきた' : '届いていない', v.mid ? 1 : 3)}
            {up(184, v.mid)}
            {card(186, 'サーバー証明書', `${v.name}　${v.until}`, v.f === 1 || v.f === 2 ? 2 : v.f === 0 ? 0 : 1)}
          </svg>
        </div>
        <div style={{ flex: '1 1 260px', display: 'grid', gap: 10 }}>
          <div style={{ color: C.quiet }}>
            繋ぎたい相手　<b style={{ color: C.ink }}>api.example.com</b>
          </div>
          {CK.map((t, i) => {
            const bad = i === v.f;
            return (
              <div key={t} style={{ display: 'flex', gap: 10, alignItems: 'baseline' }}>
                <b style={{ color: bad ? C.bad : C.good, width: 16 }}>{bad ? '✕' : '○'}</b>
                <span style={{ fontWeight: bad ? 600 : 400 }}>{t}</span>
              </div>
            );
          })}
          <div
            style={{ padding: '8px 12px', borderRadius: 8, fontWeight: 600, background: soft(ok ? C.good : C.bad, 13) }}
          >
            {ok ? '本物と認めて、通信を始める' : '通信をやめる'}
          </div>
        </div>
      </div>
      <Note tall c={ok ? C.a : C.bad}>
        {v.e ? (
          <span>
            <code>{v.e}</code>
            <br />
          </span>
        ) : null}
        {v.d}
      </Note>
    </Fig>
  );
}
