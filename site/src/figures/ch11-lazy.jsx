// 第 11 章「コレクション」の図：map と select を、そのままと lazy で動かしたときの計算の順番
import { useState } from 'react';
import { C, soft, Fig, Note, Play } from './parts.jsx';

const EAGER = [
  { r: 0, x: 1 },
  { r: 0, x: 2 },
  { r: 0, x: 3 },
  { r: 0, x: 4 },
  { r: 1, x: 1 },
  { r: 1, x: 2 },
  { r: 1, x: 3 },
  { r: 1, x: 4 },
];
const LAZY = [
  { r: 0, x: 1 },
  { r: 1, x: 1 },
  { r: 0, x: 2 },
  { r: 1, x: 2 },
];

const SAY = [
  '「次へ」を押すと、両方の計算が 1 回ずつ進みます。ほしいのは、2 倍して 2 より大きくなる最初の 1 件です。',
  'どちらも、1 を 2 倍しました。ここまでは同じです。',
  '違いが出ました。そのままのほうは 2 の計算へ、lazy は 1 の判定へ進みます。',
  'lazy は 1 が外れたので、ここではじめて 2 に取りかかります。',
  'lazy は、もう終わりました。1 件見つかったので、3 と 4 には触れません。',
  'そのままのほうは、2 倍を全部終えてから、判定に移ります。',
  '見つかりましたが、止まりません。段ごとに、全部を片づけるからです。',
  '残りも判定します。',
  '8 回と 4 回。答えは同じ [4] です。件数が多いほど、途中で止まれるほうが得をします。',
];

export default function Ch11Lazy() {
  const [n, setN] = useState(0);
  const grid = (title, code, list) => {
    const k = Math.min(n, list.length);
    const end = k === list.length;
    const cell = (r, x) => {
      const at = list.findIndex((v) => v.r === r && v.x === x);
      const done = at >= 0 && at < k;
      const now = at === k - 1 && n <= list.length && n > 0;
      const hit = r === 1 && x === 2;
      const t = !done ? '' : r === 0 ? x * 2 : x * 2 > 2 ? '○' : '✕';
      return (
        <div
          key={x}
          style={{
            position: 'relative',
            height: 46,
            borderRadius: 8,
            display: 'grid',
            placeItems: 'center',
            fontSize: 17,
            fontWeight: 600,
            border: `${now ? 2.5 : 1}px ${done ? 'solid' : 'dashed'} ${done ? (hit ? C.good : C.a) : C.line}`,
            background: done ? soft(hit ? C.good : C.a, now ? 26 : 11) : 'transparent',
          }}
        >
          {t}
          {done ? (
            <span style={{ position: 'absolute', left: 6, top: 2, fontSize: 11, fontWeight: 400, color: C.quiet }}>
              {at + 1}
            </span>
          ) : null}
        </div>
      );
    };
    return (
      <div style={{ flex: '1 1 290px', padding: 12, borderRadius: 10, background: C.tint }}>
        <div>
          <b>{title}</b>　<code style={{ fontSize: 12.5, color: C.quiet }}>{code}</code>
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '64px repeat(4, minmax(0, 1fr))',
            gap: 7,
            alignItems: 'center',
            marginTop: 8,
            fontSize: 13,
          }}
        >
          <span style={{ color: C.quiet }}>元の値</span>
          {[1, 2, 3, 4].map((x) => (
            <div key={x} style={{ textAlign: 'center', fontSize: 15 }}>
              {x}
            </div>
          ))}
          <span style={{ color: C.quiet }}>2 倍する</span>
          {[1, 2, 3, 4].map((x) => cell(0, x))}
          <span style={{ color: C.quiet }}>2 より大</span>
          {[1, 2, 3, 4].map((x) => cell(1, x))}
        </div>
        <div style={{ marginTop: 8, fontWeight: end ? 600 : 400, color: end ? C.ink : C.quiet }}>
          {end ? `${k} 回で終わり、答えは [4]` : `ここまで ${k} 回`}
        </div>
      </div>
    );
  };
  return (
    <Fig t="lazy は、1 件ずつ最後まで流し、足りたら止まる">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        {grid('そのまま', 'map → select', EAGER)}
        {grid('lazy', 'lazy.map → select', LAZY)}
      </div>
      <Play n={n} min={0} max={8} set={setN} ms={1100} count={`計算 ${n} 回目`} />
      <Note>{SAY.at(n)}</Note>
    </Fig>
  );
}
