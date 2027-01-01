// 第 2 章「IP」の図：/24 のような書き方が表す範囲と、中に入る個数
import { useState } from 'react';
import { C, soft, Fig, Row, Note, Btn } from './parts.jsx';

const toN = (s) => s.split('.').reduce((a, v) => a * 256 + Number(v), 0);

const toS = (n) => [16777216, 65536, 256, 1].map((d) => Math.floor(n / d) % 256).join('.');

const BASE = [
  { ip: '192.168.1.42', tries: ['192.168.1.1', '192.168.1.60', '192.168.1.200', '192.168.9.9'] },
  { ip: '10.1.2.70', tries: ['10.1.2.65', '10.1.2.130', '10.1.200.1', '10.200.0.1'] },
  { ip: '203.0.113.5', tries: ['203.0.113.5', '203.0.113.6', '203.0.113.77', '203.0.99.1'] },
];

const say = (p) =>
  p === 32
    ? '1 つも動かせないので、そのアドレスだけを指します。「この 1 台だけ許可」と書くときの形です。'
    : p === 0
      ? '1 つも固定しないので、すべてのアドレスが入ります。ファイアウォールの設定でこれを見たら、世界中に開いているという意味です。'
      : p === 24
        ? '家庭のネットワークでよく見る広さです。最後の数字だけが、0 から 255 まで自由に動きます。'
        : p === 8
          ? '最初の数字だけが固定です。約 1,677 万個。会社やクラウドの内側で使う、いちばん広い範囲です。'
          : `先頭の ${p} ビットが同じアドレスを、ひとまとめにします。つまみを 1 つ右へ動かすと、個数は半分になります。`;

export default function Ch02Cidr() {
  const [b, setB] = useState(0);
  const [p, setP] = useState(24);
  const cur = BASE.at(b);
  const ip = toN(cur.ip);
  const size = 2 ** (32 - p);
  const first = Math.floor(ip / size) * size;
  const last = first + size - 1;
  const cell = (i) => {
    const bit = Math.floor(ip / 2 ** (31 - i)) % 2;
    const fix = i < p;
    return (
      <span
        key={i}
        style={{
          display: 'inline-block',
          width: 16,
          lineHeight: '28px',
          textAlign: 'center',
          fontSize: 13,
          fontVariantNumeric: 'tabular-nums',
          fontWeight: fix ? 600 : 400,
          color: fix ? C.ink : C.quiet,
          background: fix ? soft(C.a, 34) : soft(C.a, 7),
          borderRight: `1px solid ${C.card}`,
        }}
      >
        {fix ? bit : '＊'}
      </span>
    );
  };
  const tile = (t, v) => (
    <div style={{ flex: '1 1 150px', padding: '8px 12px', borderRadius: 8, border: `1px solid ${C.line}` }}>
      <div style={{ fontSize: 12.5, color: C.quiet }}>{t}</div>
      <b style={{ fontSize: 16, fontVariantNumeric: 'tabular-nums' }}>{v}</b>
    </div>
  );
  return (
    <Fig t="/ の数字が 1 増えるごとに、範囲は半分になる">
      <Row>
        {BASE.map((v, i) => (
          <Btn key={v.ip} t={v.ip} on={i === b} go={() => setB(i)} />
        ))}
      </Row>
      <label style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 12px' }}>
        <b style={{ fontSize: 22, minWidth: 190, fontVariantNumeric: 'tabular-nums' }}>
          {toS(first)}/{p}
        </b>
        <input
          type="range"
          min="0"
          max="32"
          value={p}
          aria-label="固定するビットの数"
          onChange={(e) => setP(Number(e.target.value))}
          style={{ flex: '1 1 220px', accentColor: C.a }}
        />
      </label>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 12px' }}>
        {[0, 1, 2, 3].map((g) => (
          <div key={g}>
            <div style={{ textAlign: 'center', fontWeight: 600, fontSize: 15 }}>{cur.ip.split('.').at(g)}</div>
            <div style={{ borderRadius: 6, overflow: 'hidden', whiteSpace: 'nowrap' }}>
              {[0, 1, 2, 3, 4, 5, 6, 7].map((k) => cell(g * 8 + k))}
            </div>
          </div>
        ))}
      </div>
      <div style={{ fontSize: 13, color: C.quiet }}>
        濃い所が固定の {p} ビット、＊ が自由に動く {32 - p} ビット
      </div>
      <Row>
        {tile('最初', toS(first))}
        {tile('最後', toS(last))}
        {tile('個数', size.toLocaleString('ja-JP'))}
      </Row>
      <Row>
        {cur.tries.map((t) => {
          const ok = toN(t) >= first && toN(t) <= last;
          return (
            <span
              key={t}
              style={{
                padding: '3px 12px',
                borderRadius: 16,
                fontSize: 13.5,
                border: `1px solid ${ok ? C.good : C.line}`,
                background: ok ? soft(C.good, 12) : 'transparent',
                color: ok ? C.ink : C.quiet,
              }}
            >
              {t} {ok ? '入る' : '入らない'}
            </span>
          );
        })}
      </Row>
      <Note>{say(p)}</Note>
    </Fig>
  );
}
