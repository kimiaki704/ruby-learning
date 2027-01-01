// 第 26 章「モデルとマイグレーション」の図：動いているアプリの列を、止めずに変える手順。1 回で変えたときの失敗も
import { useState } from 'react';
import { C, soft, mono, Fig, Row, Note, Btn, Play } from './parts.jsx';

const OLD = { t: '古い版', r: 1, w: 1 };
const MID = { t: '新しい版', r: 1, w: 3 };
const NEW = { t: '次の版', r: 2, w: 2 };
const ONE = { t: '新しい版', r: 2, w: 2 };

const M = [
  {
    t: '分けて変える',
    s: [
      {
        t: '最初',
        c: 1,
        f: 0,
        v: [OLD],
        d: 'いまのアプリは、done を読み書きしています。これを、3 つの状態を持てる status に変えます。',
      },
      {
        t: '1. 足す',
        c: 3,
        f: 1,
        v: [OLD],
        d: 'status を足しました。古い版は、知らないまま動き続けます。終わった仕事もまだ todo なので、status は信用できません。',
      },
      {
        t: '2. 両方に書く',
        c: 3,
        f: 2,
        v: [OLD, MID],
        d: '新しい版は、両方に書きます。読むのは、まだ done です。入れ替えの間、2 つの版が同時に動いても、どちらも失敗しません。',
      },
      {
        t: '3. 写す',
        c: 3,
        f: 3,
        v: [MID],
        d: '前からある行の status を、done に合わせて埋めます。これで、全部の行がそろいました。',
      },
      {
        t: '4. 切り替える',
        c: 3,
        f: 3,
        v: [NEW],
        d: '読むのも書くのも、status だけにします。done の列は、まだ残しておきます。',
      },
      {
        t: '5. 消す',
        c: 2,
        f: 3,
        v: [NEW],
        d: 'done を使う版が、もうどこにもいないことを確かめてから、列を消します。ここまで、一度も失敗していません。',
      },
    ],
  },
  {
    t: '1 回で入れ替える',
    s: [
      {
        t: '最初',
        c: 1,
        f: 0,
        v: [OLD],
        d: '同じ所から始めます。今度は、done を消すのと status を足すのを、一度に行います。',
      },
      {
        t: '列を入れ替えた',
        c: 2,
        f: 3,
        v: [OLD],
        d: '動いている古い版は、もうない done を使おうとして失敗します。利用者全員に、エラーが見えています。',
      },
      {
        t: '新しい版を出している',
        c: 2,
        f: 3,
        v: [OLD, ONE],
        d: '新しい版に替わった台から、順に直ります。古い版の残る台に当たった人は、まだエラーです。',
      },
      {
        t: '出し終わった',
        c: 2,
        f: 3,
        v: [ONE],
        d: '行き着いた形は同じですが、途中で失敗しました。コードを先に出しても同じです。今度は新しい版が、まだない status で失敗します。',
      },
    ],
  },
];

export default function Ch26Expand() {
  const [m, setM] = useState(0);
  const [n, setN] = useState(0);
  const s = M.at(m).s;
  const v = s.at(n);
  const D = (v.c & 1) > 0;
  const S = (v.c & 2) > 0;
  const hurt = (x) => ((x.r | x.w) & v.c) !== (x.r | x.w);
  const any = v.v.some(hurt);
  const chip = (t, c, ok) => (
    <span
      key={t}
      style={{
        fontFamily: mono,
        fontSize: 12.5,
        padding: '1px 9px',
        borderRadius: 6,
        background: soft(c, 20),
        border: `1px solid ${c}`,
        textDecoration: ok ? 'none' : 'line-through',
      }}
    >
      {t}
    </span>
  );
  const uses = (k) => (
    <span style={{ display: 'inline-flex', gap: 6 }}>
      {k & 1 ? chip('done', C.warn, D) : null}
      {k & 2 ? chip('status', C.a, S) : null}
    </span>
  );
  const head = (t, on, c) => (
    <th
      style={{
        padding: '4px 10px',
        textAlign: 'left',
        fontFamily: mono,
        fontSize: 12.5,
        fontWeight: 600,
        background: on ? soft(c, 20) : 'transparent',
        color: on ? C.ink : C.quiet,
        opacity: on ? 1 : 0.5,
      }}
    >
      {t}
    </th>
  );
  const cell = (t, on, hot) => (
    <td
      style={{
        padding: '4px 10px',
        borderTop: `1px solid ${C.line}`,
        fontFamily: mono,
        fontSize: 12.5,
        fontWeight: hot ? 700 : 400,
        background: hot ? soft(C.good, 18) : 'transparent',
      }}
    >
      {on ? t : ''}
    </td>
  );
  return (
    <Fig t={m ? '1 回で入れ替えると、どこかで必ず失敗する' : '広げてから、縮める'}>
      <Row>
        {M.map((x, i) => (
          <Btn
            key={x.t}
            t={x.t}
            on={i === m}
            go={() => {
              setM(i);
              setN(0);
            }}
          />
        ))}
      </Row>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
        {s.map((x, i) => (
          <span
            key={x.t}
            onClick={() => setN(i)}
            style={{
              cursor: 'pointer',
              fontSize: 12.5,
              padding: '2px 10px',
              borderRadius: 12,
              fontWeight: i === n ? 700 : 400,
              color: i > n ? C.quiet : C.ink,
              background: i === n ? soft(any ? C.bad : C.a, 20) : C.tint,
            }}
          >
            {x.t}
          </span>
        ))}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
        <div style={{ flex: '1 1 250px', display: 'grid', gap: 8, alignContent: 'start', minHeight: 176 }}>
          <span style={{ fontSize: 12.5, color: C.quiet }}>動いているコード</span>
          {v.v.map((x) => (
            <div
              key={x.t}
              style={{
                padding: '7px 12px',
                borderRadius: 8,
                border: `${hurt(x) ? 2 : 1}px solid ${hurt(x) ? C.bad : C.line}`,
                background: hurt(x) ? soft(C.bad, 9) : C.card,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <b>{x.t}</b>
                <b style={{ fontSize: 13, color: hurt(x) ? C.bad : C.good }}>
                  {hurt(x) ? '失敗：列がない' : '動いている'}
                </b>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '2px 16px', fontSize: 13 }}>
                <span>読む {uses(x.r)}</span>
                <span>書く {uses(x.w)}</span>
              </div>
            </div>
          ))}
        </div>
        <div style={{ flex: '1 1 310px' }}>
          <span style={{ fontSize: 12.5, color: C.quiet }}>tasks の表</span>
          <table style={{ width: '100%', marginTop: 8, borderCollapse: 'collapse', border: `1px solid ${C.line}` }}>
            <thead>
              <tr>
                {head('title', true, C.line)}
                {head(D ? 'done' : '（ない）', D, C.warn)}
                {head(S ? 'status' : '（ない）', S, C.a)}
              </tr>
            </thead>
            <tbody>
              <tr>
                {cell('牛乳を買う', true)}
                {cell('true', D)}
                {cell(v.f > 2 ? 'done' : 'todo', S, m === 0 && n === 3)}
              </tr>
              <tr>
                {cell('家賃を払う', true)}
                {cell('false', D)}
                {cell('todo', S)}
              </tr>
              {v.f > 1 && m === 0 ? (
                <tr>
                  {cell('本を返す', true, n === 2)}
                  {cell('false', D, n === 2)}
                  {cell('doing', S, n === 2)}
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>
      <Play n={n} min={0} max={s.length - 1} set={(x) => setN(x)} ms={3000} />
      <Note c={any ? C.bad : C.a}>{v.d}</Note>
    </Fig>
  );
}
