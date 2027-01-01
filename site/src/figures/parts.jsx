// どの図でも使う部品。色は、明るい画面と暗い画面で変わる（値は book.css にある）
import { useEffect, useState } from 'react';

export const C = {
  ink: 'var(--ink)', // 文字
  quiet: 'var(--quiet)', // 控えめな文字
  line: 'var(--line)', // 枠と線
  tint: 'var(--tint)', // 薄い背景
  card: 'var(--card)', // 図の中の箱
  a: 'var(--accent)', // いま見てほしい所
  good: 'var(--good)',
  warn: 'var(--warn)',
  bad: 'var(--bad)',
};

// 色を p% の濃さにする
export const soft = (c, p) => `color-mix(in srgb, ${c} ${p}%, transparent)`;

export const mono = 'ui-monospace, Menlo, monospace';

// 図の外枠。t は、その図で言いたいこと
export const Fig = ({ t, children }) => (
  <div
    style={{
      display: 'grid',
      gridTemplateColumns: 'minmax(0, 1fr)',
      gap: 12,
      color: C.ink,
      fontSize: 14,
      lineHeight: 1.6,
    }}
  >
    <b style={{ fontSize: 15 }}>{t}</b>
    {children}
  </div>
);

export const Row = ({ children }) => (
  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px 10px' }}>{children}</div>
);

// いまの場面の説明。文が変わっても下がずれないよう、高さを先に取る
export const Note = ({ c, tall, children }) => (
  <div
    aria-live="polite"
    style={{
      minHeight: tall ? 69 : 46,
      padding: '10px 14px',
      borderRadius: 8,
      background: soft(c || C.a, 9),
      lineHeight: '23px',
    }}
  >
    {children}
  </div>
);

// on は選んでいる状態、off は押せない状態、big は次に押してほしいボタン
export const Btn = ({ t, go, on, off, big }) => (
  <button
    type="button"
    disabled={off}
    aria-pressed={on}
    onClick={() => go()}
    style={{
      font: 'inherit',
      fontSize: 14,
      fontWeight: big ? 600 : 400,
      padding: '5px 14px',
      borderRadius: 8,
      cursor: 'pointer',
      color: C.ink,
      opacity: off ? 0.4 : 1,
      border: `1px solid ${on || big ? C.a : C.line}`,
      background: on || big ? soft(C.a, 16) : 'transparent',
    }}
  >
    {t}
  </button>
);

// 「再生・前へ・次へ」。n を min から max まで、ms ミリ秒ごとに 1 つずつ進める
export const Play = ({ n, min, max, set, ms = 2400, start = '再生', count = `${n - min + 1} / ${max - min + 1}` }) => {
  const [run, setRun] = useState(false);
  useEffect(() => {
    if (!run) return undefined;
    if (n >= max) {
      setRun(false);
      return undefined;
    }
    const id = setTimeout(() => set(n + 1), ms);
    return () => clearTimeout(id);
  }, [run, n, max]);

  const step = (to) => {
    setRun(false);
    set(to);
  };
  const toggle = () => {
    if (!run && n >= max) set(min); // 最後まで来ていたら、最初から
    setRun(!run);
  };
  return (
    <Row>
      <Btn t={run ? '止める' : start} on={run} go={toggle} />
      <Btn t="前へ" off={n <= min} go={() => step(n - 1)} />
      <Btn t="次へ" off={n >= max} go={() => step(n + 1)} />
      {count ? <span style={{ color: C.quiet }}>{count}</span> : null}
    </Row>
  );
};
