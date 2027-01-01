// 第 49 章「コンテナ」の図：Dockerfile を書く順番で、作り直す層と時間がどう変わるか
import { useState } from 'react';
import { C, soft, mono, Fig, Row, Note, Btn } from './parts.jsx';

const A = [
  { t: 'FROM ruby:4.0.10-slim', s: 0, k: 3 },
  { t: 'RUN apt-get install …', s: 20, k: 9 },
  { t: 'COPY Gemfile Gemfile.lock ./', s: 0, k: 2 },
  { t: 'RUN bundle install', s: 24, k: 9 },
  { t: 'COPY . .', s: 0, k: 1 },
  { t: 'RUN assets:precompile', s: 5, k: 9 },
];
const B = [
  { t: 'FROM ruby:4.0.10-slim', s: 0, k: 3 },
  { t: 'RUN apt-get install …', s: 20, k: 9 },
  { t: 'COPY . .', s: 0, k: 1 },
  { t: 'RUN bundle install', s: 24, k: 9 },
  { t: 'RUN assets:precompile', s: 5, k: 9 },
];

const W = ['何も変えない', 'コードを 1 行直す', 'gem を足す', '土台を新しくする'];

export default function Ch49Layers() {
  const [o, setO] = useState(0);
  const [w, setW] = useState(1);
  const list = o ? B : A;
  const hit = w === 0 ? 99 : list.findIndex((v) => v.k === w || (o === 1 && w === 2 && v.k === 1));
  const sum = list.reduce((n, v, i) => n + (i >= hit ? v.s : 0), 0);
  const gem = list.findIndex((v) => v.s === 24) >= hit;
  return (
    <Fig t="変わった層から下は、全部作り直し">
      <Row>
        <span style={{ color: C.quiet, width: 74 }}>書く順番</span>
        <Btn t="gem が先、コードがあと" on={o === 0} go={() => setO(0)} />
        <Btn t="全部を先に写す" on={o === 1} go={() => setO(1)} />
      </Row>
      <Row>
        <span style={{ color: C.quiet, width: 74 }}>変えたもの</span>
        {W.map((t, i) => (
          <Btn key={t} t={t} on={i === w} go={() => setW(i)} />
        ))}
      </Row>
      <div style={{ display: 'grid', gap: 5, minHeight: 234, alignContent: 'start' }}>
        {list.map((v, i) => {
          const redo = i >= hit;
          const c = redo ? C.warn : C.good;
          return (
            <div
              key={v.t}
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1fr) 92px 60px',
                alignItems: 'center',
                gap: 8,
                padding: '5px 12px',
                borderRadius: 7,
                border: `1.25px solid ${c}`,
                background: soft(c, redo ? 20 : 9),
                transition: 'background .4s',
              }}
            >
              <span
                style={{ fontFamily: mono, fontSize: 13, overflowWrap: 'anywhere', fontWeight: i === hit ? 700 : 400 }}
              >
                {v.t}
              </span>
              <span style={{ fontSize: 13, fontWeight: redo ? 600 : 400 }}>
                {i === hit ? 'ここが変化' : redo ? '作り直す' : '使い回す'}
              </span>
              <span style={{ textAlign: 'right', fontSize: 13, color: redo ? C.ink : C.quiet }}>
                {redo ? `${v.s} 秒` : '0 秒'}
              </span>
            </div>
          );
        })}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span style={{ whiteSpace: 'nowrap' }}>
          合計 <b style={{ fontSize: 19 }}>{sum}</b> 秒
        </span>
        <div style={{ flex: 1, height: 14, borderRadius: 7, background: C.tint, overflow: 'hidden' }}>
          <div style={{ width: `${(sum / 49) * 100}%`, height: 14, background: C.warn, transition: 'width .4s' }} />
        </div>
      </div>
      <Note c={gem && w === 1 ? C.warn : C.a}>
        {w === 0
          ? '何も変わっていないので、全部の層を使い回します。'
          : w === 1
            ? gem
              ? 'コードを 1 行直しただけなのに、gem を全部入れ直しています。COPY . . が、bundle install より上にあるからです。'
              : 'gem の層は、上にあるので使い回せます。作り直すのは、コードを写した所から下だけです。'
            : w === 2
              ? 'Gemfile.lock が変わったので、bundle install から作り直します。これは、してほしいことです。'
              : 'いちばん上が変わると、全部作り直します。めったに変わらないものほど、上に書きます。'}
      </Note>
      <span style={{ fontSize: 12.5, color: C.quiet }}>
        Dockerfile は短くしてあります。合計の 49 秒と 5 秒は検証した値、内訳は説明用の値です。
      </span>
    </Fig>
  );
}
