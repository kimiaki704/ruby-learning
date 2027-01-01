// 第 32 章「CSS」の図：入れ物の幅を変えて、Grid と Flexbox の並び方を見る。本物の CSS で動く
import { useState } from 'react';
import { C, soft, mono, Fig, Row, Note, Btn } from './parts.jsx';

const Dial = ({ t, v, min, max, step, set, u }) => (
  <label
    style={{
      display: 'grid',
      gridTemplateColumns: 'auto minmax(0, 1fr) 62px',
      alignItems: 'center',
      gap: 8,
      flex: '1 1 250px',
    }}
  >
    {t}
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={v}
      onChange={(e) => set(Number(e.target.value))}
      style={{ width: '100%', accentColor: C.a }}
    />
    <b>
      {v}
      {u}
    </b>
  </label>
);

const K = 0.6;

export default function Ch32Layout() {
  const [m, setM] = useState(0);
  const [w, setW] = useState(880);
  const [r, setR] = useState(16);
  const [wrap, setWrap] = useState(true);
  const [far, setFar] = useState(true);
  const cols = Math.max(1, Math.min(5, Math.floor((w + 16) / (r * 16 + 16))));
  const fit = Math.min(cols, 5);
  const code =
    m === 0 ? (
      <span>
        display: grid;
        <br />
        grid-template-columns: repeat(auto-fit, minmax(min(
        <b style={{ background: soft(C.a, 22), borderRadius: 4, padding: '1px 4px' }}>{r}rem</b>, 100%), 1fr));
      </span>
    ) : (
      <span>
        display: flex;
        <br />
        flex-wrap:{' '}
        <b style={{ background: soft(C.a, 22), borderRadius: 4, padding: '1px 4px' }}>{wrap ? 'wrap' : 'nowrap'}</b>;
        <br />
        justify-content:{' '}
        <b style={{ background: soft(C.a, 22), borderRadius: 4, padding: '1px 4px' }}>
          {far ? 'space-between' : 'flex-start'}
        </b>
        ;
      </span>
    );
  return (
    <Fig t="幅を動かして、並び方が変わる所を見る">
      <Row>
        <Btn t="Grid：カードの一覧" on={m === 0} go={() => setM(0)} />
        <Btn t="Flexbox：見出しとボタン" on={m === 1} go={() => setM(1)} />
      </Row>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 24px' }}>
        <Dial t="入れ物の幅" v={w} min={240} max={1040} step={20} set={(x) => setW(x)} u="px" />
        {m === 0 ? (
          <Dial t="1 列の最小" v={r} min={8} max={24} step={1} set={(x) => setR(x)} u="rem" />
        ) : (
          <span style={{ flex: '1 1 250px' }}>
            <Row>
              <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                <input
                  type="checkbox"
                  checked={wrap}
                  onChange={(e) => setWrap(e.target.checked)}
                  style={{ accentColor: C.a }}
                />
                折り返す
              </label>
              <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                <input
                  type="checkbox"
                  checked={far}
                  onChange={(e) => setFar(e.target.checked)}
                  style={{ accentColor: C.a }}
                />
                両端に離す
              </label>
            </Row>
          </span>
        )}
      </div>
      <div
        style={{
          padding: '8px 12px',
          borderRadius: 8,
          background: C.tint,
          fontFamily: mono,
          fontSize: 12.5,
          lineHeight: '23px',
        }}
      >
        {code}
      </div>
      <div tabIndex={0} style={{ minHeight: 196, overflowX: 'auto', padding: 5, margin: -5 }}>
        <div
          style={{
            width: w * K,
            boxSizing: 'border-box',
            borderRadius: 8,
            outline: `2px dashed ${C.line}`,
            outlineOffset: 3,
            overflow: 'hidden',
            transition: 'width .2s',
          }}
        >
          {m === 0 ? (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: `repeat(auto-fit, minmax(min(${r * 16 * K}px, 100%), 1fr))`,
                gap: 16 * K,
              }}
            >
              {['家のこと', '引っこし', '夏の旅行', '英語の勉強', '健康診断'].map((t, i) => (
                <div
                  key={t}
                  style={{
                    padding: '7px 11px',
                    borderRadius: 7,
                    border: `1.5px solid ${C.a}`,
                    background: soft(C.a, 10),
                  }}
                >
                  <b style={{ fontSize: 13 }}>{t}</b>
                  <div style={{ height: 5, marginTop: 5, borderRadius: 3, background: soft(C.a, 22) }}>
                    <div
                      style={{ width: `${[40, 75, 20, 60, 90].at(i)}%`, height: 5, borderRadius: 3, background: C.a }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div
              style={{
                display: 'flex',
                flexWrap: wrap ? 'wrap' : 'nowrap',
                justifyContent: far ? 'space-between' : 'flex-start',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <div
                style={{
                  padding: '6px 11px',
                  borderRadius: 7,
                  border: `1.5px solid ${C.a}`,
                  background: soft(C.a, 10),
                  fontWeight: 700,
                  fontSize: 15,
                }}
              >
                引っこしの準備
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                {['仕事を足す', '人を入れる'].map((t) => (
                  <div
                    key={t}
                    style={{
                      padding: '6px 11px',
                      borderRadius: 7,
                      border: `1.5px solid ${C.a}`,
                      background: soft(C.a, 24),
                      fontSize: 13,
                    }}
                  >
                    {t}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
      <Note>
        {m === 0
          ? `いま ${fit} 列です。1 列に ${r * 16}px は要るので、${w}px には ${fit} 列が入り、余りは等しく分けます。画面の幅は、CSS のどこにも書いていません。`
          : wrap
            ? '幅が足りなくなると、入りきらない分が次の段に移ります。条件を書かなくても、狭い画面では 2 段になります。'
            : '折り返さないので、1 段のまま押し込まれます。狭くすると、文字が縮こまり、はみ出します。'}
      </Note>
      <span style={{ fontSize: 12.5, color: C.quiet }}>点線が入れ物です。図は 6 割の大きさで描いています。</span>
    </Fig>
  );
}
