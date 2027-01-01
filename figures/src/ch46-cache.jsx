// 第 46 章「キャッシュ」の図：Cache-Control の書き方で、だれが答えるかが変わる様子
import { useState } from 'react';
import { C, mono, Fig, Row, Note, Btn } from './parts.jsx';

const K = [
  { t: 'CSS や画像', h: 'public, max-age=31556952' },
  { t: '全員に同じページ', h: 'public, max-age=0, s-maxage=60' },
  { t: 'ログインした人の画面', h: 'private, max-age=0, must-revalidate' },
  { t: '大切な情報', h: 'no-store' },
];
const NONE = { y: false, s: false, c: false };

const Spot = ({ x, y, w, t, d, has, on }) => (
  <g>
    <rect x={x} y={y} width={w} height="56" rx="8" fill={C.card} />
    <rect
      x={x}
      y={y}
      width={w}
      height="56"
      rx="8"
      fill={has ? C.good : C.a}
      fillOpacity={has ? 0.12 : 0}
      stroke={on ? C.a : C.line}
      strokeWidth={on ? 2.5 : 1.25}
    />
    <text x={x + w / 2} y={y + 23} textAnchor="middle" fontSize="14" fontWeight="600" fill={C.ink}>
      {t}
    </text>
    <text x={x + w / 2} y={y + 42} textAnchor="middle" fontSize="12.5" fill={C.quiet}>
      {d}
    </text>
  </g>
);

const Way = ({ x1, y1, x2, y2, on }) => (
  <g>
    <line x1={x1} y1={y1} x2={x2 - 8} y2={y2} stroke={on ? C.a : C.line} strokeWidth={on ? 3 : 1.25} />
    <path d={`M${x2} ${y2}l-10 -5v10z`} fill={on ? C.a : C.line} />
  </g>
);

export default function Ch46Cache() {
  const [k, setK] = useState(0);
  const [st, setSt] = useState(NONE);
  const [log, setLog] = useState([]);
  const last = log.at(-1);
  const far = last ? last.far : -1;
  const reset = (i) => {
    setK(i);
    setSt(NONE);
    setLog([]);
  };
  const open = (who) => {
    const mine = who === 'y' ? st.y : st.s;
    const name = who === 'y' ? '山田' : '佐藤';
    let f = 2;
    let r = '200、中身あり';
    let d = 'Rails まで届き、画面を作って返しました。';
    if (k === 0 && mine) {
      f = 0;
      r = '通信なし';
      d =
        '自分のブラウザの写しを使います。通信もしません。中身が変わればファイルの名前も変わるので、古いままにはなりません。';
    } else if (k < 2 && st.c) {
      f = 1;
      d = 'CDN の写しが返りました。ほかの人のために作ったものを使い回すので、Rails は働きません。';
      if (k === 1 && mine) {
        r = '304、中身なし';
        d =
          'max-age=0 なので、使う前に CDN へ確かめました。変わっていないので、手元の写しを使います。Rails には届きません。';
      }
    } else if (k === 2 && mine) {
      r = '304、中身なし';
      d =
        '「変わっていますか」と聞き、変わっていないので、手元の写しを使いました。送る量は減りますが、Rails には届きます。';
    } else if (k === 2) {
      d = '本人のブラウザだけが、写しを持ちます。CDN には置かないので、ほかの人には見えません。';
    } else if (k === 3) {
      d = 'どこにも写しを残しません。毎回、Rails が作って返します。';
    } else {
      d =
        st.y || st.s
          ? 'CDN の写しの期限が切れたので、Rails まで届きました。作り直したものを、CDN がまた 60 秒持ちます。'
          : 'はじめてなので、Rails まで届きました。帰り道で、CDN とブラウザが写しを持ちます。';
    }
    if (k < 3) setSt({ y: st.y || who === 'y', s: st.s || who === 's', c: st.c || k < 2 });
    setLog([...log.slice(-4), { id: log.length ? log.at(-1).id + 1 : 1, who, name, far: f, r, d }]);
  };
  const yy = last && last.who === 'y';
  return (
    <Fig t="どこまで届くかは、応答に書いた 1 行で決まる">
      <Row>
        {K.map((x, i) => (
          <Btn key={x.t} t={x.t} on={i === k} go={() => reset(i)} />
        ))}
      </Row>
      <div style={{ padding: '7px 12px', borderRadius: 8, background: C.tint, fontFamily: mono, fontSize: 13 }}>
        Cache-Control: <b>{K.at(k).h}</b>
      </div>
      <svg
        viewBox="0 0 680 146"
        role="img"
        aria-label="キャッシュの置き場所"
        style={{ display: 'block', width: '100%' }}
      >
        <Way x1={172} y1={30} x2={264} y2={66} on={last && yy && far > 0} />
        <Way x1={172} y1={116} x2={264} y2={80} on={last && !yy && far > 0} />
        <Way x1={416} y1={73} x2={512} y2={73} on={far > 1} />
        <Spot
          x={2}
          y={2}
          w={168}
          t="山田さんのブラウザ"
          d={st.y ? '写しあり' : '写しなし'}
          has={st.y}
          on={last && yy}
        />
        <Spot
          x={2}
          y={88}
          w={168}
          t="佐藤さんのブラウザ"
          d={st.s ? '写しあり' : '写しなし'}
          has={st.s}
          on={last && !yy}
        />
        <Spot x={266} y={45} w={150} t="CDN" d={st.c ? '写しあり' : '写しなし'} has={st.c} on={far > 0} />
        <Spot x={514} y={45} w={164} t="Rails" d="画面を作る" on={far > 1} />
      </svg>
      <Row>
        <Btn t="山田さんが開く" go={() => open('y')} />
        <Btn t="佐藤さんが開く" go={() => open('s')} />
        <Btn t="60 秒たつ" off={k !== 1 || !st.c} go={() => setSt({ ...st, c: false })} />
        <Btn t="写しを全部消す" go={() => reset(k)} />
      </Row>
      <div
        style={{ minHeight: 120, padding: '6px 12px', borderRadius: 8, border: `1px solid ${C.line}`, fontSize: 13 }}
      >
        <div style={{ fontSize: 12.5, color: C.quiet }}>記録</div>
        {log.map((v) => (
          <div
            key={v.id}
            style={{
              display: 'grid',
              gridTemplateColumns: '28px 60px minmax(0, 1fr) minmax(0, 1fr)',
              gap: 6,
              fontWeight: v === last ? 600 : 400,
            }}
          >
            <span style={{ color: C.quiet }}>{v.id}</span>
            <span>{v.name}</span>
            <span>{['ブラウザが答えた', 'CDN が答えた', 'Rails が答えた'].at(v.far)}</span>
            <span>{v.r}</span>
          </div>
        ))}
      </div>
      <Note c={far === 0 || far === 1 ? C.good : C.a}>
        {last
          ? last.d
          : '山田さんを2 回、そのあと佐藤さんを1 回押してみてください。種類を変えると、答える場所が変わります。'}
      </Note>
    </Fig>
  );
}
