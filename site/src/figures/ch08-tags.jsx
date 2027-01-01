// 第 8 章「値・変数・制御構造」の図：変数は名札。Ruby と Swift の String で、同じ 4 行の結果を比べる
import { useState } from 'react';
import { C, soft, Fig, Row, Note, Btn, Play } from './parts.jsx';

const M = [
  {
    t: 'Ruby',
    code: ['a = "hello".dup', 'b = a', 'b << "!"', 'b = "bye"'],
    d: [
      '文字列を 1 つ作り、a という名札を付けました。',
      'b は、同じ文字列に付けた 2 枚目の名札です。コピーはできていません。',
      '<< は、名札の先にある文字列そのものを書き換えます。だから、a から見ても変わっています。',
      '= は、名札を付け替えるだけです。b は別の文字列を指し、a はそのままです。',
    ],
  },
  {
    t: 'Swift の String',
    code: ['var a = "hello"', 'var b = a', 'b += "!"', 'b = "bye"'],
    d: [
      'a という箱に、文字列が入りました。',
      '代入すると、中身が写されます。箱も中身も、2 つになりました（実際に写すのは、書き換えるときまで後回しにされます）。',
      'b の箱だけが変わります。a には影響しません。Ruby との違いが、いちばん出る所です。',
      'b の箱の中身を入れ替えました。a はそのままです。',
    ],
  },
];

export default function Ch08Tags() {
  const [m, setM] = useState(0);
  const [n, setN] = useState(0);
  const v = M.at(m);
  const ruby = m === 0;
  const one = ruby && n > 1 ? 'hello!' : 'hello';
  const two = ruby ? 'bye' : n === 1 ? 'hello' : n === 2 ? 'hello!' : 'bye';
  const hasTwo = ruby ? n === 3 : n > 0;
  const down = ruby ? n === 3 : true;
  const tag = (y, t, on) => (
    <g opacity={on ? 1 : 0.15}>
      <path
        d={`M8 ${y}h52l16 20l-16 20h-52z`}
        fill={C.a}
        fillOpacity="0.14"
        stroke={C.a}
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <text x="32" y={y + 26} textAnchor="middle" fontSize="18" fontWeight="700" fill={C.ink}>
        {t}
      </text>
    </g>
  );
  const obj = (y, t, on, hot) => (
    <g opacity={on ? 1 : 0.12}>
      <rect
        x="172"
        y={y}
        width="150"
        height="44"
        rx="8"
        fill={hot ? C.good : C.tint}
        fillOpacity={hot ? 0.16 : 1}
        stroke={hot ? C.good : C.line}
        strokeWidth={hot ? 2.5 : 1.25}
      />
      <text
        x="247"
        y={y + 28}
        textAnchor="middle"
        fontSize="17"
        fontWeight="600"
        fill={C.ink}
        fontFamily="ui-monospace, Menlo, monospace"
      >{`"${t}"`}</text>
    </g>
  );
  return (
    <Fig t={ruby ? '変数は箱ではなく、オブジェクトに付ける名札' : 'Swift の String は、代入のたびに中身が写される'}>
      <Row>
        {M.map((x, i) => (
          <Btn key={x.t} t={x.t} on={i === m} go={() => setM(i)} />
        ))}
      </Row>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center' }}>
        <div
          style={{
            flex: '1 1 210px',
            padding: '12px 8px',
            borderRadius: 8,
            background: C.tint,
            fontFamily: 'ui-monospace, Menlo, monospace',
            fontSize: 14,
            lineHeight: '30px',
          }}
        >
          {v.code.map((t, i) => (
            <div
              key={t}
              onClick={() => setN(i)}
              style={{
                padding: '0 10px',
                borderRadius: 5,
                cursor: 'pointer',
                background: i === n ? soft(C.a, 22) : 'transparent',
                opacity: i > n ? 0.65 : 1,
              }}
            >
              {t}
            </div>
          ))}
        </div>
        <svg
          viewBox="0 0 330 160"
          role="img"
          aria-label="変数とオブジェクトの関係"
          style={{ flex: '1 1 320px', maxWidth: 400, display: 'block' }}
        >
          <line x1="78" x2="170" y1="38" y2="38" stroke={C.a} strokeWidth="2.5" />
          {n > 0 ? (
            <line
              x1="78"
              x2="170"
              y1="118"
              y2={down ? 118 : 50}
              stroke={C.a}
              strokeWidth="2.5"
              style={{ transition: 'all .4s' }}
            />
          ) : null}
          {obj(16, one, true, ruby && n === 2)}
          {obj(96, two, hasTwo, !ruby && n === 2)}
          {tag(18, 'a', true)}
          {tag(98, 'b', n > 0)}
        </svg>
      </div>
      <div style={{ fontFamily: 'ui-monospace, Menlo, monospace' }}>
        <span style={{ color: C.quiet }}>いま a を表示すると → </span>
        <b>{one}</b>
      </div>
      <Play n={n} min={0} max={3} set={setN} />
      <Note>{v.d.at(n)}</Note>
    </Fig>
  );
}
