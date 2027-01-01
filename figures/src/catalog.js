// 図の一覧。part は部、ch は章、doc は docs/ の中の教科書のファイル
import Ch01Layers from './ch01-layers.jsx';
import Ch01Request from './ch01-request.jsx';
import Ch02Cidr from './ch02-cidr.jsx';
import Ch02Nat from './ch02-nat.jsx';
import Ch03Handshake from './ch03-handshake.jsx';
import Ch03Stream from './ch03-stream.jsx';
import Ch04Dns from './ch04-dns.jsx';
import Ch05Message from './ch05-message.jsx';
import Ch06Certificate from './ch06-certificate.jsx';
import Ch07Balancer from './ch07-balancer.jsx';
import Ch08Tags from './ch08-tags.jsx';
import Ch09Yield from './ch09-yield.jsx';
import Ch11Lazy from './ch11-lazy.jsx';
import Ch14Threads from './ch14-threads.jsx';
import Ch15Onion from './ch15-onion.jsx';
import Ch16Prg from './ch16-prg.jsx';
import Ch18Order from './ch18-order.jsx';
import Ch19Join from './ch19-join.jsx';
import Ch21Btree from './ch21-btree.jsx';
import Ch22Lost from './ch22-lost.jsx';
import Ch23Conns from './ch23-conns.jsx';
import Ch26Expand from './ch26-expand.jsx';
import Ch27Nplus from './ch27-nplus.jsx';
import Ch32Layout from './ch32-layout.jsx';
import Ch33Bubble from './ch33-bubble.jsx';
import Ch33Cors from './ch33-cors.jsx';
import Ch34Turbo from './ch34-turbo.jsx';
import Ch35Paging from './ch35-paging.jsx';
import Ch38Oauth from './ch38-oauth.jsx';
import Ch39Gates from './ch39-gates.jsx';
import Ch40Escape from './ch40-escape.jsx';
import Ch40Csrf from './ch40-csrf.jsx';
import Ch45Queue from './ch45-queue.jsx';
import Ch46Cache from './ch46-cache.jsx';
import Ch47Pct from './ch47-pct.jsx';
import Ch48Term from './ch48-term.jsx';
import Ch49Layers from './ch49-layers.jsx';
import Ch50Swap from './ch50-swap.jsx';

export const PARTS = {
  1: 'ネットワークと HTTP',
  2: 'Ruby',
  3: 'Web サーバーと Rack',
  4: 'データベース',
  5: 'Rails',
  6: 'フロントエンド',
  7: 'API と認証・認可',
  8: 'セキュリティ',
  9: '品質と性能',
  10: '本番運用',
};

export const FIGURES = [
  {
    id: 'ch01-layers',
    part: 1,
    ch: 1,
    chapter: '全体像',
    name: 'データの包み方',
    doc: 'part01/ch01-overview.md',
    View: Ch01Layers,
  },
  {
    id: 'ch01-request',
    part: 1,
    ch: 1,
    chapter: '全体像',
    name: '1 回のリクエスト',
    doc: 'part01/ch01-overview.md',
    View: Ch01Request,
  },
  { id: 'ch02-cidr', part: 1, ch: 2, chapter: 'IP', name: 'CIDR の範囲', doc: 'part01/ch02-ip.md', View: Ch02Cidr },
  { id: 'ch02-nat', part: 1, ch: 2, chapter: 'IP', name: 'NAT', doc: 'part01/ch02-ip.md', View: Ch02Nat },
  {
    id: 'ch03-handshake',
    part: 1,
    ch: 3,
    chapter: 'TCP と UDP',
    name: '接続の始まり',
    doc: 'part01/ch03-tcp-udp.md',
    View: Ch03Handshake,
  },
  {
    id: 'ch03-stream',
    part: 1,
    ch: 3,
    chapter: 'TCP と UDP',
    name: '読み書きの境目',
    doc: 'part01/ch03-tcp-udp.md',
    View: Ch03Stream,
  },
  { id: 'ch04-dns', part: 1, ch: 4, chapter: 'DNS', name: 'DNS の聞き方', doc: 'part01/ch04-dns.md', View: Ch04Dns },
  {
    id: 'ch05-message',
    part: 1,
    ch: 5,
    chapter: 'HTTP',
    name: 'HTTP の形',
    doc: 'part01/ch05-http.md',
    View: Ch05Message,
  },
  {
    id: 'ch06-certificate',
    part: 1,
    ch: 6,
    chapter: 'TLS と HTTPS',
    name: '証明書の確かめ方',
    doc: 'part01/ch06-tls.md',
    View: Ch06Certificate,
  },
  {
    id: 'ch07-balancer',
    part: 1,
    ch: 7,
    chapter: 'HTTP の進化と本番の経路',
    name: '502・503・504',
    doc: 'part01/ch07-production-path.md',
    View: Ch07Balancer,
  },
  {
    id: 'ch08-tags',
    part: 2,
    ch: 8,
    chapter: '値・変数・制御構造',
    name: '変数とオブジェクト',
    doc: 'part02/ch08-values.md',
    View: Ch08Tags,
  },
  {
    id: 'ch09-yield',
    part: 2,
    ch: 9,
    chapter: 'メソッドとブロック',
    name: 'yield の行き来',
    doc: 'part02/ch09-methods-blocks.md',
    View: Ch09Yield,
  },
  {
    id: 'ch11-lazy',
    part: 2,
    ch: 11,
    chapter: 'コレクション',
    name: 'lazy の計算の順番',
    doc: 'part02/ch11-collections.md',
    View: Ch11Lazy,
  },
  {
    id: 'ch14-threads',
    part: 3,
    ch: 14,
    chapter: '並行処理',
    name: 'スレッドと GVL',
    doc: 'part03/ch14-concurrency.md',
    View: Ch14Threads,
  },
  {
    id: 'ch15-onion',
    part: 3,
    ch: 15,
    chapter: 'Rack',
    name: 'ミドルウェア',
    doc: 'part03/ch15-rack.md',
    View: Ch15Onion,
  },
  {
    id: 'ch16-prg',
    part: 3,
    ch: 16,
    chapter: 'ルーティングとビュー',
    name: '303 での移動',
    doc: 'part03/ch16-routing-views.md',
    View: Ch16Prg,
  },
  {
    id: 'ch18-order',
    part: 4,
    ch: 18,
    chapter: 'リレーショナルモデルと SQL',
    name: 'SQL の処理の順番',
    doc: 'part04/ch18-relational-sql.md',
    View: Ch18Order,
  },
  {
    id: 'ch19-join',
    part: 4,
    ch: 19,
    chapter: '結合と集計',
    name: 'JOIN',
    doc: 'part04/ch19-joins-aggregation.md',
    View: Ch19Join,
  },
  {
    id: 'ch21-btree',
    part: 4,
    ch: 21,
    chapter: 'インデックスと実行計画',
    name: '索引のたどり方',
    doc: 'part04/ch21-indexes.md',
    View: Ch21Btree,
  },
  {
    id: 'ch22-lost',
    part: 4,
    ch: 22,
    chapter: 'トランザクション',
    name: '同時の更新',
    doc: 'part04/ch22-transactions.md',
    View: Ch22Lost,
  },
  {
    id: 'ch23-conns',
    part: 4,
    ch: 23,
    chapter: 'Ruby から使う',
    name: '接続の数',
    doc: 'part04/ch23-from-ruby.md',
    View: Ch23Conns,
  },
  {
    id: 'ch26-expand',
    part: 5,
    ch: 26,
    chapter: 'モデルとマイグレーション',
    name: '列の安全な変え方',
    doc: 'part05/ch26-models-migrations.md',
    View: Ch26Expand,
  },
  {
    id: 'ch27-nplus',
    part: 5,
    ch: 27,
    chapter: '関連とクエリ',
    name: 'N+1',
    doc: 'part05/ch27-associations-queries.md',
    View: Ch27Nplus,
  },
  {
    id: 'ch32-layout',
    part: 6,
    ch: 32,
    chapter: 'CSS',
    name: 'Grid と Flexbox',
    doc: 'part06/ch32-css.md',
    View: Ch32Layout,
  },
  {
    id: 'ch33-bubble',
    part: 6,
    ch: 33,
    chapter: 'JavaScript',
    name: 'イベントの伝わり方',
    doc: 'part06/ch33-javascript.md',
    View: Ch33Bubble,
  },
  {
    id: 'ch33-cors',
    part: 6,
    ch: 33,
    chapter: 'JavaScript',
    name: 'CORS',
    doc: 'part06/ch33-javascript.md',
    View: Ch33Cors,
  },
  {
    id: 'ch34-turbo',
    part: 6,
    ch: 34,
    chapter: 'Hotwire',
    name: 'Turbo が書き換える所',
    doc: 'part06/ch34-hotwire.md',
    View: Ch34Turbo,
  },
  {
    id: 'ch35-paging',
    part: 7,
    ch: 35,
    chapter: 'API 設計',
    name: '一覧の続き',
    doc: 'part07/ch35-api-design.md',
    View: Ch35Paging,
  },
  {
    id: 'ch38-oauth',
    part: 7,
    ch: 38,
    chapter: 'OAuth と OpenID Connect',
    name: 'OAuth の流れ',
    doc: 'part07/ch38-oauth-oidc.md',
    View: Ch38Oauth,
  },
  {
    id: 'ch39-gates',
    part: 7,
    ch: 39,
    chapter: '認可とアプリ連携',
    name: '2 つの関門',
    doc: 'part07/ch39-authorization.md',
    View: Ch39Gates,
  },
  {
    id: 'ch40-escape',
    part: 8,
    ch: 40,
    chapter: '代表的な脆弱性',
    name: '命令に化ける文字',
    doc: 'part08/ch40-vulnerabilities.md',
    View: Ch40Escape,
  },
  {
    id: 'ch40-csrf',
    part: 8,
    ch: 40,
    chapter: '代表的な脆弱性',
    name: 'CSRF',
    doc: 'part08/ch40-vulnerabilities.md',
    View: Ch40Csrf,
  },
  {
    id: 'ch45-queue',
    part: 9,
    ch: 45,
    chapter: '非同期処理',
    name: '仕事の列',
    doc: 'part09/ch45-async-jobs.md',
    View: Ch45Queue,
  },
  {
    id: 'ch46-cache',
    part: 9,
    ch: 46,
    chapter: 'キャッシュ',
    name: 'キャッシュの置き場所',
    doc: 'part09/ch46-caching.md',
    View: Ch46Cache,
  },
  {
    id: 'ch47-pct',
    part: 9,
    ch: 47,
    chapter: '性能計測',
    name: '平均と p95',
    doc: 'part09/ch47-performance.md',
    View: Ch47Pct,
  },
  {
    id: 'ch48-term',
    part: 10,
    ch: 48,
    chapter: 'Linux とプロセス',
    name: 'TERM と KILL',
    doc: 'part10/ch48-linux.md',
    View: Ch48Term,
  },
  {
    id: 'ch49-layers',
    part: 10,
    ch: 49,
    chapter: 'コンテナ',
    name: 'イメージの層',
    doc: 'part10/ch49-containers.md',
    View: Ch49Layers,
  },
  {
    id: 'ch50-swap',
    part: 10,
    ch: 50,
    chapter: 'CI/CD とデプロイ',
    name: '止めない入れ替え',
    doc: 'part10/ch50-cicd-deploy.md',
    View: Ch50Swap,
  },
];
