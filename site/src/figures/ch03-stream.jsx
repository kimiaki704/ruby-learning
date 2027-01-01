// 第 3 章「TCP と UDP」の図：書いた回数と、読めた回数は合わない。TCP には区切りがないことを試す
import { useState } from 'react';
import { C, soft, Fig, Row, Note, Btn } from './parts.jsx';

const tone = (m) => (m === 0 ? C.a : m === 1 ? C.good : C.warn);

const make = (w, m, id, nl) => (nl ? `${w}⏎` : w).split('').map((c) => ({ c, m, id }));

const Cells = ({ list }) => (
  <span style={{ display: 'inline-flex', flexWrap: 'wrap', gap: 2 }}>
    {list.map((v, i) => (
      <span
        key={i}
        style={{
          width: 24,
          lineHeight: '30px',
          textAlign: 'center',
          borderRadius: 4,
          fontWeight: 600,
          fontFamily: 'ui-monospace, Menlo, monospace',
          background: soft(tone(v.m), 24),
        }}
      >
        {v.c}
      </span>
    ))}
  </span>
);

const WORDS = ['HELLO', 'WORLD', 'GOODBYE'];

const START = make('HELLO', 0, 0, false).concat(make('WORLD', 1, 1, false));

export default function Ch03Stream() {
  const [buf, setBuf] = useState(START);
  const [out, setOut] = useState([]);
  const [k, setK] = useState(4);
  const [nl, setNl] = useState(false);
  const [id, setId] = useState(2);
  const [msg, setMsg] = useState(
    'HELLO と WORLD を、2 回に分けて書いた直後です。TCP の中では、もうつながっています。読んでみてください。',
  );
  const reset = (on) => {
    setNl(on);
    setBuf(make('HELLO', 0, 0, on).concat(make('WORLD', 1, 1, on)));
    setOut([]);
    setId(2);
    setMsg(
      on
        ? '1 つ書くたびに、終わりの印として改行（⏎）を付けました。「改行まで読む」を押すと、書いた単位で取り出せます。'
        : 'HELLO と WORLD を、2 回に分けて書いた直後です。TCP の中では、もうつながっています。読んでみてください。',
    );
  };
  const put = (w, m) => {
    setBuf(buf.concat(make(w, m, id, nl)));
    setId(id + 1);
    setMsg(`${w} を書きました。前に書いたものの、すぐ後ろに続きます。切れ目の印は付きません。`);
  };
  const take = (c) => {
    const got = buf.slice(0, c);
    const rest = buf.slice(c);
    if (got.length === 0) {
      setMsg('まだ何も届いていません。本物のプログラムなら、届くまでここで待ちます。');
      return;
    }
    setOut(out.concat([got]).slice(-5));
    setBuf(rest);
    const mixed = got.at(0).id !== got.at(-1).id;
    const cut = rest.length > 0 && rest.at(0).id === got.at(-1).id;
    setMsg(
      mixed
        ? '別々に書いたものが、つながって読めました。どこが境目かは、読んだ側には分かりません。'
        : cut
          ? '1 回で書いたものが、途中で切れて読めました。残りは、次に読んだときに出てきます。'
          : nl
            ? '改行が「ここまでで 1 つ」と教えてくれるので、書いた単位で読めました。区切り方を決めるのは、TCP ではなくアプリです。'
            : '今回は、書いた単位でちょうど読めました。大きさが合っただけで、いつもこうなるとは限りません。',
    );
  };
  const line = () => {
    const at = buf.findIndex((v) => v.c === '⏎');
    if (at < 0) {
      setMsg('まだ改行が届いていません。本物のプログラムなら、届くまでここで待ちます。');
      return;
    }
    take(at + 1);
  };
  return (
    <Fig t="TCP が運ぶのは、区切りのないバイトの列">
      <Row>
        <Btn t="区切りなし" on={!nl} go={() => reset(false)} />
        <Btn t="改行で区切る" on={nl} go={() => reset(true)} />
      </Row>
      <Row>
        <span style={{ width: 66, color: C.quiet }}>送る側</span>
        {WORDS.map((w, i) => (
          <Btn key={w} t={`${w} を書く`} off={buf.length > 20} go={() => put(w, i)} />
        ))}
      </Row>
      <div style={{ padding: '10px 14px', borderRadius: 8, border: `1px solid ${C.line}`, minHeight: 74 }}>
        <div style={{ fontSize: 12.5, color: C.quiet }}>TCP の中で、読まれるのを待っているバイト（左から順に出る）</div>
        {buf.length ? <Cells list={buf} /> : <span style={{ color: C.quiet }}>空っぽ</span>}
      </div>
      <Row>
        <span style={{ width: 66, color: C.quiet }}>受ける側</span>
        {nl ? <Btn t="改行まで読む" go={() => line()} /> : <Btn t={`最大 ${k} バイト読む`} go={() => take(k)} />}
        {nl ? null : (
          <input
            type="range"
            min="1"
            max="12"
            value={k}
            aria-label="1 回に読む最大のバイト数"
            onChange={(e) => setK(Number(e.target.value))}
            style={{ width: 150, accentColor: C.a }}
          />
        )}
      </Row>
      <div style={{ display: 'grid', gap: 6, minHeight: 74 }}>
        {out.length ? (
          out.map((g, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ color: C.quiet, width: 66 }}>読めた</span>
              <Cells list={g} />
            </div>
          ))
        ) : (
          <span style={{ color: C.quiet }}>まだ読んでいません</span>
        )}
      </div>
      <Note>{msg}</Note>
    </Fig>
  );
}
