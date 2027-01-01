// 第 40 章「代表的な脆弱性」の図：同じ文字を HTML と SQL に出したとき、どこが命令として読まれるか
import { useState } from 'react';
import { C, soft, mono, Fig, Row, Note, Btn } from './parts.jsx';

const tags = (s) => {
  const out = [];
  let rest = s;
  while (rest) {
    const i = rest.search(/<[a-zA-Z/!?]/);
    if (i < 0) {
      out.push({ t: rest, k: 0 });
      break;
    }
    if (i > 0) out.push({ t: rest.slice(0, i), k: 0 });
    const e = rest.indexOf('>', i);
    const z = e < 0 ? rest.length : e + 1;
    out.push({ t: rest.slice(i, z), k: 1 });
    rest = rest.slice(z);
  }
  return out;
};

const sql = (s) => {
  const out = [];
  let text = true;
  let i = 0;
  let buf = '';
  const flush = (k) => {
    if (buf) out.push({ t: buf, k });
    buf = '';
  };
  while (i < s.length) {
    const q = s.slice(i, i + 1) === `'`;
    if (q && text && s.slice(i + 1, i + 2) === `'`) {
      buf += `''`;
      i += 2;
    } else if (q) {
      flush(text ? 0 : 1);
      out.push({ t: `'`, k: 1 });
      text = !text;
      i += 1;
    } else {
      buf += s.slice(i, i + 1);
      i += 1;
    }
  }
  flush(text ? 0 : 1);
  return out;
};

const safe = (s) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const Part = ({ list }) => (
  <span>
    {list.map((v, i) => (
      <span
        key={i}
        style={{
          borderRadius: 4,
          padding: '2px 1px',
          background: soft(v.k ? C.bad : C.a, v.k ? 32 : 18),
          fontWeight: v.k ? 700 : 400,
        }}
      >
        {v.t}
      </span>
    ))}
  </span>
);

const Panel = ({ good, t, children, see, r }) => (
  <div
    style={{
      flex: '1 1 250px',
      padding: '10px 14px',
      borderRadius: 10,
      border: `1.5px solid ${good ? C.good : r ? C.bad : C.line}`,
      display: 'grid',
      gap: 8,
      alignContent: 'start',
    }}
  >
    <b>{t}</b>
    <div
      style={{
        fontFamily: mono,
        fontSize: 13,
        lineHeight: '24px',
        padding: '8px 10px',
        borderRadius: 6,
        background: C.tint,
        overflowWrap: 'anywhere',
        minHeight: 48,
      }}
    >
      {children}
    </div>
    <div>
      <span style={{ fontSize: 12.5, color: C.quiet }}>{see}</span>
      <div style={{ minHeight: 24, overflowWrap: 'anywhere' }}>{r}</div>
    </div>
  </div>
);

export default function Ch40Escape() {
  const [m, setM] = useState(0);
  const [s, setS] = useState('<b>牛乳</b>');
  const th = tags(s);
  const ts = sql(s);
  const broke = (m === 0 ? th : ts).some((v) => v.k > 0);
  const cmd = ts
    .filter((v) => v.k > 0 && v.t !== `'`)
    .map((v) => v.t)
    .join('');
  let bold = false;
  const seen = th.map((v, i) => {
    if (v.k) {
      if (/^<b[ >]/i.test(v.t)) bold = true;
      if (/^<\/b/i.test(v.t)) bold = false;
      return null;
    }
    return (
      <span key={i} style={{ fontWeight: bold ? 700 : 400 }}>
        {v.t}
      </span>
    );
  });
  return (
    <Fig t="同じ文字でも、行き先によって命令に化ける">
      <Row>
        <span style={{ color: C.quiet }}>行き先</span>
        <Btn t="HTML" on={m === 0} go={() => setM(0)} />
        <Btn t="SQL" on={m === 1} go={() => setM(1)} />
      </Row>
      <Row>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, flex: '1 1 260px' }}>
          <span style={{ color: C.quiet, whiteSpace: 'nowrap' }}>利用者の文字</span>
          <input
            type="text"
            value={s}
            maxLength={40}
            onChange={(e) => setS(e.target.value)}
            style={{
              font: 'inherit',
              fontFamily: mono,
              fontSize: 14,
              flex: 1,
              minWidth: 0,
              padding: '6px 10px',
              borderRadius: 8,
              color: C.ink,
              background: C.card,
              border: `1px solid ${C.line}`,
            }}
          />
        </label>
        {['<b>牛乳</b>', 'x<y の場合', `O'Brien`, '牛乳'].map((t) => (
          <Btn key={t} t={t} on={s === t} go={() => setS(t)} />
        ))}
      </Row>
      {m === 0 ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
          <Panel t="そのまま出す" see="ブラウザの画面" r={broke ? seen : s}>
            {'<p>'}
            <Part list={th} />
            {'</p>'}
          </Panel>
          <Panel good={true} t="変換して出す（ERB のいつもの書き方）" see="ブラウザの画面" r={s}>
            {'<p>'}
            <Part list={[{ t: safe(s), k: 0 }]} />
            {'</p>'}
          </Panel>
        </div>
      ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
          <Panel
            t="文字列に埋め込む"
            see="データベースの読み方"
            r={
              broke
                ? cmd
                  ? `「${cmd}」は、命令の続きとして読まれる`
                  : '文字の終わりが、ずれてしまう'
                : 'たまたま、相手の文字に引用符がなかっただけ'
            }
          >
            {`WHERE title = '`}
            <Part list={ts} />
            {`'`}
          </Panel>
          <Panel
            good={true}
            t="別々に渡す（? を使う）"
            see="データベースの読み方"
            r="どんな記号が入っていても、値は値のまま"
          >
            WHERE title = ?<br />
            値：
            <Part list={[{ t: s, k: 0 }]} />
          </Panel>
        </div>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 18px', fontSize: 13, color: C.quiet }}>
        <span>
          <span
            style={{ display: 'inline-block', width: 16, height: 10, borderRadius: 2, background: soft(C.a, 30) }}
          />{' '}
          ただの文字
        </span>
        <span>
          <span
            style={{ display: 'inline-block', width: 16, height: 10, borderRadius: 2, background: soft(C.bad, 45) }}
          />{' '}
          命令として読まれる所
        </span>
      </div>
      <Note c={broke ? C.bad : C.a}>
        {m === 0
          ? broke
            ? 'そのまま出すと、赤い所をブラウザがタグだと思います。変換すれば、打った文字がそのまま見えます。'
            : 'この文字には、ブラウザがタグだと思う所がありません。でも、次に何が届くかは選べません。'
          : broke
            ? '引用符 1 つで文字が終わり、残りが命令になりました。名前を打っただけで、画面が壊れます。'
            : 'この文字は SQL では無害です。HTML ではどうか、行き先を切り替えて比べてください。'}
      </Note>
    </Fig>
  );
}
