// 第 5 章「HTTP」の図：リクエストとレスポンスの、行ごとの役目
import { useState } from 'react';
import { C, soft, Fig, Row, Note, Btn } from './parts.jsx';

const J = 'Content-Type: application/json';
const U = 'Content-Type: application/json; charset=utf-8';
const H = 'Host: api.example.com';

const OPS = [
  {
    t: '一覧を見る',
    q: 'GET /todos HTTP/1.1',
    h: [H],
    b: '',
    r: 'HTTP/1.1 200 OK',
    rh: [U, 'Content-Length: 49'],
    rb: '[{"id":1,"title":"牛乳を買う","done":false}]',
    d: 'GET は「ください」です。送る本文はなく、返ってくる本文に一覧が入っています。',
  },
  {
    t: '1 件足す',
    q: 'POST /todos HTTP/1.1',
    h: [H, J, 'Content-Length: 27'],
    b: '{"title":"牛乳を買う"}',
    r: 'HTTP/1.1 201 Created',
    rh: ['Location: /todos/1', U, 'Content-Length: 47'],
    rb: '{"id":1,"title":"牛乳を買う","done":false}',
    d: 'POST は「これを処理して」です。201 は「作った」という返事で、できた場所を Location で教えてくれます。',
  },
  {
    t: '題名を空で送る',
    q: 'POST /todos HTTP/1.1',
    h: [H, J, 'Content-Length: 12'],
    b: '{"title":""}',
    r: 'HTTP/1.1 422 Unprocessable Content',
    bad: 1,
    rh: [U, 'Content-Length: 45'],
    rb: '{"error":"title を入力してください"}',
    d: '4xx は、送った側の問題です。同じものを送り直しても、結果は変わりません。入力を直してもらいます。',
  },
  {
    t: 'ない番号を見る',
    q: 'GET /todos/99 HTTP/1.1',
    h: [H],
    b: '',
    r: 'HTTP/1.1 404 Not Found',
    bad: 1,
    rh: [U, 'Content-Length: 42'],
    rb: '{"error":"その TODO はありません"}',
    d: '404 でも、通信としては成功しています。だから URLSession はエラーを投げません。1 行目の数字を見るのは、アプリの仕事です。',
  },
  {
    t: '消す',
    q: 'DELETE /todos/1 HTTP/1.1',
    h: [H],
    b: '',
    r: 'HTTP/1.1 204 No Content',
    rh: [],
    rb: '',
    d: '204 は「できた。返す本文はない」です。本文がないので、空行で終わります。',
  },
];

const PARTS = [
  {
    t: '1 行目',
    d: '行きの 1 行目は「何を・どこに・どの版で」、帰りの 1 行目は「どうなったか」です。まずここだけ読めば、話の大筋が分かります。',
  },
  {
    t: 'ヘッダー',
    d: '「名前: 値」を 1 行ずつ書きます。本文の形式や長さのように、本文を読む前に知っておくことが入ります。',
  },
  {
    t: '空行',
    d: '何も書いていない行が、「ヘッダーはここまで」の合図です。これがないと、受け取る側は続きを待ち続けます。',
  },
  {
    t: '本文',
    d: '空行のあとが本文です。TCP には区切りがないので、Content-Length に書いたバイト数だけを、ちょうど読みます。',
  },
];

export default function Ch05Message() {
  const [o, setO] = useState(1);
  const [k, setK] = useState(-1);
  const v = OPS.at(o);
  const ln = (p, t, key, c) => (
    <div
      key={key}
      onClick={() => setK(p === k ? -1 : p)}
      style={{
        padding: '1px 8px',
        margin: '0 -8px',
        borderRadius: 4,
        cursor: 'pointer',
        overflowWrap: 'anywhere',
        opacity: k < 0 || k === p ? 1 : 0.35,
        background: k === p ? soft(c || C.a, 20) : 'transparent',
        fontWeight: p === 0 ? 600 : 400,
        color: p === 0 && c ? c : C.ink,
        minHeight: 22,
      }}
    >
      {t || (p === 2 ? (k === 2 ? '（ここが空行）' : ' ') : '')}
    </div>
  );
  const block = (title, first, head, body, c) => (
    <div style={{ flex: '1 1 290px', minWidth: 0 }}>
      <div style={{ fontSize: 12.5, color: C.quiet, marginBottom: 4 }}>{title}</div>
      <div
        style={{
          padding: '12px 18px',
          borderRadius: 8,
          background: C.tint,
          fontFamily: 'ui-monospace, Menlo, monospace',
          fontSize: 13,
          lineHeight: '22px',
          minHeight: 176,
        }}
      >
        {ln(0, first, 'f', c)}
        {head.map((t) => ln(1, t, t))}
        {ln(2, '', 'e')}
        {body ? ln(3, body, 'b') : null}
      </div>
    </div>
  );
  return (
    <Fig t="HTTP の中身は、4 つの部分に分かれた、ただの文字列">
      <Row>
        {OPS.map((x, i) => (
          <Btn key={x.t} t={x.t} on={i === o} go={() => setO(i)} />
        ))}
      </Row>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
        {block('行き（リクエスト）', v.q, v.h, v.b)}
        {block('帰り（レスポンス）', v.r, v.rh, v.rb, v.bad ? C.bad : C.good)}
      </div>
      <Row>
        <span style={{ color: C.quiet }}>どの部分を見る？</span>
        {PARTS.map((x, i) => (
          <Btn key={x.t} t={x.t} on={i === k} go={() => setK(i === k ? -1 : i)} />
        ))}
      </Row>
      <Note c={k < 0 && v.bad ? C.bad : C.a}>{k < 0 ? v.d : PARTS.at(k).d}</Note>
    </Fig>
  );
}
