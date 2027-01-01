// 第 9 章「メソッドとブロック」の図：yield のたびに、メソッドとブロックを行き来する様子
import { useState } from 'react';
import { C, soft, mono, Fig, Note, Play } from './parts.jsx';

const TOP = [
  'def twice',
  '  puts "始まり"',
  '  first = yield(1)',
  '  second = yield(2)',
  '  puts "ブロックの答えは #{first} と #{second}"',
  'end',
];
const BLOCK = ['twice do |number|', '  puts "  #{number} 回目"', '  number * 10', 'end'];
const OUT = ['始まり', '  1 回目', '  2 回目', 'ブロックの答えは 10 と 20'];

const ST = [
  { l: 6, o: 0, d: 'twice を呼びます。do から end までがブロックです。まだ動かさず、メソッドに渡すだけです。' },
  { l: 1, o: 1, d: 'メソッドの中に入りました。上から順に動きます。' },
  { l: 2, o: 1, d: 'yield(1) に来ました。1 を持って、ブロックへ飛びます。' },
  { l: 7, o: 2, k: 1, d: 'ブロックの中です。渡された 1 が、number に入っています。' },
  { l: 8, o: 2, k: 1, d: '最後の行の値 10 が、yield の答えになります。これを持って、メソッドへ戻ります。' },
  { l: 2, o: 2, f: 10, d: '戻ってきました。yield(1) と書いた所が 10 になり、first に入ります。' },
  { l: 3, o: 2, f: 10, d: 'もう一度 yield です。今度は 2 を持って、同じブロックへ飛びます。' },
  { l: 7, o: 3, k: 2, f: 10, d: 'number は、今度は 2 です。ブロックは、呼ばれるたびに最初から動きます。' },
  { l: 8, o: 3, k: 2, f: 10, d: '今度は 20 を持って戻ります。' },
  { l: 3, o: 3, f: 10, s: 20, d: 'second に 20 が入りました。' },
  { l: 4, o: 4, f: 10, s: 20, d: '最後の行です。メソッドとブロックの間を、2 往復しました。' },
];

export default function Ch09Yield() {
  const [n, setN] = useState(0);
  const v = ST.at(n);
  const inB = v.l === 7 || v.l === 8;
  const code = (title, list, base, c, live) => (
    <div
      style={{
        padding: '8px 10px',
        borderRadius: 8,
        border: `${live ? 2 : 1}px solid ${live ? c : C.line}`,
        background: C.tint,
      }}
    >
      <div style={{ fontSize: 12.5, color: C.quiet }}>{title}</div>
      {list.map((t, i) => (
        <div
          key={i}
          style={{
            fontFamily: mono,
            fontSize: 13,
            lineHeight: '25px',
            whiteSpace: 'pre-wrap',
            padding: '0 8px',
            borderRadius: 4,
            fontWeight: base + i === v.l ? 600 : 400,
            background: base + i === v.l ? soft(c, 26) : 'transparent',
          }}
        >
          {t}
        </div>
      ))}
    </div>
  );
  const val = (t, x) => (
    <div style={{ display: 'flex', gap: 10, opacity: x ? 1 : 0.65 }}>
      <span style={{ fontFamily: mono, width: 64 }}>{t}</span>
      <b style={{ fontFamily: mono }}>{x || '（まだ）'}</b>
    </div>
  );
  return (
    <Fig t="yield のたびに、ブロックへ行って戻ってくる">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
        <div style={{ flex: '3 1 330px', display: 'grid', gap: 8 }}>
          {code('メソッド', TOP, 0, C.a, !inB && v.l < 6)}
          <div style={{ textAlign: 'center', fontSize: 13, color: C.quiet, height: 20 }}>
            {v.l === 2 && !v.f
              ? '↓ 1 を渡す'
              : v.l === 3 && !v.s
                ? '↓ 2 を渡す'
                : v.l === 8
                  ? `↑ ${v.k * 10} を返す`
                  : ''}
          </div>
          {code('ブロック（呼び出す側に書く）', BLOCK, 6, C.good, inB || v.l === 6)}
        </div>
        <div style={{ flex: '1 1 190px', display: 'grid', gap: 10, alignContent: 'start' }}>
          <div style={{ padding: '8px 12px', borderRadius: 8, border: `1px solid ${C.line}` }}>
            <div style={{ fontSize: 12.5, color: C.quiet }}>いまの値</div>
            {val('number', v.k)}
            {val('first', v.f)}
            {val('second', v.s)}
          </div>
          <div style={{ padding: '8px 12px', borderRadius: 8, border: `1px solid ${C.line}`, minHeight: 128 }}>
            <div style={{ fontSize: 12.5, color: C.quiet }}>画面に出たもの</div>
            {OUT.slice(0, v.o).map((t, i) => (
              <div
                key={t}
                style={{
                  fontFamily: mono,
                  fontSize: 12.5,
                  whiteSpace: 'pre-wrap',
                  fontWeight: i === v.o - 1 ? 600 : 400,
                }}
              >
                {t}
              </div>
            ))}
          </div>
        </div>
      </div>
      <Play n={n} min={0} max={10} set={setN} ms={2100} />
      <Note c={inB ? C.good : C.a}>{v.d}</Note>
    </Fig>
  );
}
