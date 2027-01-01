// 第 33 章「JavaScript」の図：押した要素から外側へ、イベントが昇っていく様子
import { useEffect, useState } from 'react';
import { C, soft, mono, Fig, Row, Note, Btn } from './parts.jsx';

const FIRST = [
  { id: 1, t: '牛乳を買う' },
  { id: 2, t: '本を返す' },
  { id: 3, t: '家賃を払う' },
];
const MORE = ['手紙を出す', '部屋を片づける', '花に水をやる', '電池を替える'];

export default function Ch33Bubble() {
  const [rows, setRows] = useState(FIRST);
  const [hit, setHit] = useState(null);
  const [n, setN] = useState(0);
  const [next, setNext] = useState(4);
  const from = hit ? hit.from : 9;
  const out = hit && from + n >= 2;
  useEffect(() => {
    if (!hit) return undefined;
    if (from + n < 2) {
      const id = setTimeout(() => setN(n + 1), 650);
      return () => clearTimeout(id);
    }
    if (from > 0) return undefined;
    const id = setTimeout(() => setRows(rows.filter((r) => r.id !== hit.id)), 900);
    return () => clearTimeout(id);
  }, [hit, n]);
  const press = (k, id) => {
    setHit({ from: k, id, at: Date.now() });
    setN(0);
  };
  const lit = (k, id) => hit && (k === 2 || hit.id === id) && k >= from && k <= from + n;
  const now = (k) => hit && k === from + n;
  const edge = (k, id) => ({
    border: `${lit(k, id) ? 2.5 : 1.25}px solid ${lit(k, id) ? C.a : C.line}`,
    margin: lit(k, id) ? 0 : 1.25,
    background: lit(k, id) ? soft(C.a, now(k) ? 16 : 7) : C.card,
    transition: 'background .3s',
  });
  const tag = (t) => <span style={{ fontFamily: mono, fontSize: 12, color: C.quiet }}>{t}</span>;
  const names = ['button.remove', 'li.task', 'ul.tasks'];
  const line = (i, a, b) => (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0 8px', opacity: hit && i <= (out ? 3 : 0) ? 1 : 0.65 }}>
      <span style={{ fontFamily: mono, fontSize: 12.5 }}>{a}</span>
      <b style={{ fontSize: 13 }}>{hit && i <= (out ? 3 : 0) ? b : ''}</b>
    </div>
  );
  return (
    <Fig t="イベントは、押した所から外側へ昇っていく">
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
        <div
          onClick={() => press(2, 0)}
          style={{
            flex: '1 1 300px',
            padding: '6px 12px 14px',
            borderRadius: 10,
            cursor: 'pointer',
            minHeight: 226,
            boxSizing: 'border-box',
            ...edge(2, 0),
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            {tag('ul.tasks')}
            <span
              style={{
                fontSize: 12,
                fontWeight: 600,
                padding: '0 9px',
                borderRadius: 10,
                background: soft(C.good, 20),
              }}
            >
              聞き手は、ここに 1 つ
            </span>
          </div>
          <div style={{ display: 'grid', gap: 7, marginTop: 6 }}>
            {rows.map((r) => (
              <div
                key={r.id}
                onClick={(e) => {
                  e.stopPropagation();
                  press(1, r.id);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '6px 10px',
                  borderRadius: 8,
                  ...edge(1, r.id),
                }}
              >
                {tag('li.task')}
                <span style={{ flex: 1 }}>{r.t}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    press(0, r.id);
                  }}
                  style={{
                    font: 'inherit',
                    fontSize: 13,
                    color: C.ink,
                    padding: '2px 12px',
                    borderRadius: 7,
                    cursor: 'pointer',
                    ...edge(0, r.id),
                  }}
                >
                  消す
                </button>
              </div>
            ))}
            {rows.length ? null : <span style={{ color: C.quiet, padding: 8 }}>全部消えました</span>}
          </div>
        </div>
        <div style={{ flex: '1 1 260px', display: 'grid', gap: 10, alignContent: 'start' }}>
          <div style={{ padding: '8px 12px', borderRadius: 8, background: C.tint }}>
            <div style={{ fontSize: 12.5, color: C.quiet }}>昇っていく順番</div>
            {[2, 1, 0].map((k) => (
              <div
                key={k}
                style={{
                  display: 'flex',
                  gap: 8,
                  alignItems: 'center',
                  opacity: hit && k >= from && k <= from + n ? 1 : 0.65,
                }}
              >
                <span style={{ width: 18, textAlign: 'center' }}>{k < from && hit ? '' : k === from ? '●' : '↑'}</span>
                <span style={{ fontFamily: mono, fontSize: 13, fontWeight: hit && now(k) ? 700 : 400 }}>
                  {names.at(k)}
                </span>
              </div>
            ))}
          </div>
          <div style={{ padding: '8px 12px', borderRadius: 8, background: C.tint }}>
            <div style={{ fontSize: 12.5, color: C.quiet }}>聞き手が調べること</div>
            {line(0, 'event.target', hit ? names.at(from) : '')}
            {line(1, 'closest("button.remove")', from === 0 ? '見つかった' : 'null')}
            {line(2, '', from === 0 ? 'その行を消す' : '何もしない')}
          </div>
        </div>
      </div>
      <Row>
        <Btn
          t="行を足す"
          go={() => {
            if (rows.length < 5) {
              setRows([...rows, { id: next, t: MORE.at((next - 4) % 4) }]);
              setNext(next + 1);
            }
            setHit(null);
          }}
        />
        <Btn
          t="もとに戻す"
          go={() => {
            setRows(FIRST);
            setHit(null);
          }}
        />
      </Row>
      <Note>
        {!hit
          ? '「消す」、行の余白、一覧の余白を、それぞれ押してみてください。あとから足した行にも、聞き手を足さずに効きます。'
          : !out
            ? '押した要素から、1 つずつ外側へ伝わっています。'
            : from === 0
              ? '一覧まで届きました。押されたのは消すボタンなので、それを含む行を消します。'
              : '一覧まで届きましたが、押されたのは消すボタンではありません。ここで終わります。'}
      </Note>
    </Fig>
  );
}
