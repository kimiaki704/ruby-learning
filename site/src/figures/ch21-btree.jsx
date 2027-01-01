// 第 21 章「インデックスと実行計画」の図：B-tree の索引をたどるときと、表を全部読むときの、読む量の違い
import { useState } from 'react';
import { C, Fig, Row, Note, Btn, Play } from './parts.jsx';

const keep = (x, a, b) => Math.min(b, Math.max(a, x));

const Arr = ({ x1, y1, x2, y2, on }) => {
  const L = Math.hypot(x2 - x1, y2 - y1) || 1;
  const u = (x2 - x1) / L;
  const v = (y2 - y1) / L;
  const k = on ? C.a : C.line;
  return (
    <g>
      <line x1={x1} y1={y1} x2={x2 - u * 7} y2={y2 - v * 7} stroke={k} strokeWidth={on ? 2.5 : 1} />
      <path
        d={`M${x2} ${y2}L${x2 - u * 9 - v * 5} ${y2 - v * 9 + u * 5}L${x2 - u * 9 + v * 5} ${y2 - v * 9 - u * 5}z`}
        fill={k}
      />
    </g>
  );
};

const Keys = ({ x, y, w, list, hit, on, more, less }) => {
  const cw = (w - 28) / 3;
  return (
    <g>
      <rect x={x} y={y} width={w} height="36" rx="8" fill={C.card} />
      <rect
        x={x}
        y={y}
        width={w}
        height="36"
        rx="8"
        fill={C.a}
        fillOpacity={on ? 0.08 : 0}
        stroke={on ? C.a : C.line}
        strokeWidth={on ? 2 : 1.25}
      />
      {on && hit >= 0 ? (
        <rect x={x + 14 + hit * cw + 2} y={y + 5} width={cw - 4} height="26" rx="5" fill={C.a} fillOpacity="0.24" />
      ) : null}
      {list.map((t, i) => (
        <text
          key={t}
          x={x + 14 + (i + 0.5) * cw}
          y={y + 23}
          textAnchor="middle"
          fontSize="13.5"
          fontWeight={on && i === hit ? 700 : 400}
          fill={on ? C.ink : C.quiet}
        >
          {t}
        </text>
      ))}
      {less ? (
        <text x={x + 9} y={y + 22} textAnchor="middle" fontSize="12" fill={C.quiet}>
          …
        </text>
      ) : null}
      {more ? (
        <text x={x + w - 9} y={y + 22} textAnchor="middle" fontSize="12" fill={C.quiet}>
          …
        </text>
      ) : null}
    </g>
  );
};

export default function Ch21Btree() {
  const [v, setV] = useState(123);
  const [n, setN] = useState(0);
  const [all, setAll] = useState(false);
  const r = Math.floor((v - 1) / 20000);
  const k = Math.floor(((v - 1) % 20000) / 100);
  const base = r * 20000;
  const last = r === 2 ? 99 : 199;
  const s = keep(k - 1, 0, last - 2);
  const a = base + k * 100 + 1;
  const bx = [110, 340, 570].at(r);
  const lx = keep(bx - 202, 4, 272);
  const leaf = lx + (k - s) * 138 + 64;
  const at = (i) => base + (s + i) * 100 + 1;
  const spots = [3, 14, 22, 31, 45].map((p, i) => (p + v * (i + 3)) % 50);
  const tree = !all;
  const read = all ? [1852, 3704, 5556, 7408].at(n).toLocaleString() : ['1', '2', '3', '20 あまり'].at(n);
  const next = r === 2 ? 0 : (r + 1) * 20000 + 1;
  const d = all
    ? n < 3
      ? '表を先頭から読んでいます。どこにあるか分からないので、途中で止まれません。'
      : '7,408 ブロックを全部読んで、見つかったのは 20 行ほどです。残りは、読んだのに捨てました。'
    : n === 0
      ? `根の箱です。${v} は ${base + 1} 以上${next ? `で、${next} より小さい` : ''}ので、${r + 1} つ目の枝へ進みます。`
      : n === 1
        ? `枝の箱です。値の順に並んでいるので、${v} は ${a} から始まる葉にあると、すぐに分かります。`
        : n === 2
          ? `葉に着きました。${a} から ${a + 99} までの値と、その行が表のどこにあるかが書いてあります。`
          : '場所が分かったので、表からは必要な所だけを読みます。索引でたどったのは、3 つの箱だけです。';
  return (
    <Fig t="3 段たどるだけで、100 万件から見つかる">
      <Row>
        <Btn
          t="索引でたどる"
          on={tree}
          go={() => {
            setAll(false);
            setN(0);
          }}
        />
        <Btn
          t="先頭から全部読む"
          on={all}
          go={() => {
            setAll(true);
            setN(0);
          }}
        />
      </Row>
      <Row>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          探す customer_id
          <input
            type="range"
            min="1"
            max="50000"
            value={v}
            onChange={(e) => setV(Number(e.target.value))}
            style={{ width: 210, accentColor: C.a }}
          />
        </label>
        <b style={{ minWidth: 50 }}>{v}</b>
      </Row>
      <svg
        viewBox="0 0 680 250"
        role="img"
        aria-label="3 段たどるだけで、100 万件から見つかる"
        style={{ display: 'block', width: '100%' }}
      >
        <g opacity={tree ? 1 : 0.25}>
          {[110, 340, 570].map((x, i) => (
            <Arr key={x} x1={230 + 14 + (i + 0.5) * 64} y1="40" x2={x} y2="75" on={tree && i === r && n > 0} />
          ))}
          {[0, 1, 2].map((i) => (
            <Arr
              key={i}
              x1={bx - 107 + 14 + (i + 0.5) * 62}
              y1="112"
              x2={lx + i * 138 + 64}
              y2="147"
              on={tree && i === k - s && n > 1}
            />
          ))}
          <Keys x={230} y={4} w={220} list={[1, 20001, 40001]} hit={r} on={tree} />
          {[110, 340, 570].map((x, i) =>
            i === r ? (
              <Keys
                key={x}
                x={x - 107}
                y={76}
                w={214}
                list={[at(0), at(1), at(2)]}
                hit={k - s}
                on={tree && n > 0}
                less={s > 0}
                more={s + 2 < last}
              />
            ) : (
              <Keys
                key={x}
                x={x - 107}
                y={76}
                w={214}
                list={[i * 20000 + 1, i * 20000 + 101, i * 20000 + 201]}
                hit={-1}
                more={true}
              />
            ),
          )}
          {[0, 1, 2].map((i) => {
            const on = tree && n > 1 && i === k - s;
            return (
              <g key={i}>
                <rect x={lx + i * 138} y="148" width="128" height="36" rx="8" fill={C.card} />
                <rect
                  x={lx + i * 138}
                  y="148"
                  width="128"
                  height="36"
                  rx="8"
                  fill={C.a}
                  fillOpacity={on ? 0.16 : 0}
                  stroke={on ? C.a : C.line}
                  strokeWidth={on ? 2 : 1.25}
                />
                <text
                  x={lx + i * 138 + 64}
                  y="171"
                  textAnchor="middle"
                  fontSize="13.5"
                  fontWeight={on ? 600 : 400}
                  fill={on ? C.ink : C.quiet}
                >{`${at(i)} … ${at(i) + 99}`}</text>
              </g>
            );
          })}
          <text x="464" y="27" fontSize="12.5" fill={C.quiet}>
            根
          </text>
        </g>
        {tree && n === 3
          ? spots.map((p, i) => (
              <line key={i} x1={leaf} y1="184" x2={76 + p * 12 + 5} y2="218" stroke={C.good} strokeWidth="1.5" />
            ))
          : null}
        <text x="2" y="231" fontSize="12.5" fill={C.quiet}>
          表 orders
        </text>
        {Array.from({ length: 50 }, (_, i) => {
          const on = all ? i < (n + 1) * 12.5 : n === 3 && spots.indexOf(i) >= 0;
          return (
            <rect
              key={i}
              x={76 + i * 12}
              y="219"
              width="10"
              height="18"
              rx="2"
              fill={on ? (all ? C.bad : C.good) : C.card}
              fillOpacity={on ? 0.75 : 1}
              stroke={on ? (all ? C.bad : C.good) : C.line}
              strokeWidth="1"
            />
          );
        })}
      </svg>
      <Row>
        <Play n={n} min={0} max={3} set={setN} ms={2200} />
        <span style={{ marginLeft: 'auto' }}>
          読んだブロック　<b style={{ fontSize: 17, color: all ? C.bad : C.ink }}>{read}</b>
        </span>
      </Row>
      <Note c={all ? C.bad : C.a}>{d}</Note>
    </Fig>
  );
}
