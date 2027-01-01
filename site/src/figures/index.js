// 動かせる図の一覧。名前の先頭の ch01 が、置いてある章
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

// name は図の短い名前。keepsImage は、すぐ上の静止画も残すもの
export const FIGURES = {
  'ch01-layers': { name: 'データの包み方', View: Ch01Layers },
  'ch01-request': { name: '1 回のリクエスト', View: Ch01Request },
  'ch02-cidr': { name: 'CIDR の範囲', View: Ch02Cidr },
  'ch02-nat': { name: 'NAT', View: Ch02Nat },
  'ch03-handshake': { name: '接続の始まり', View: Ch03Handshake },
  'ch03-stream': { name: '読み書きの境目', View: Ch03Stream },
  'ch04-dns': { name: 'DNS の聞き方', View: Ch04Dns },
  'ch05-message': { name: 'HTTP の形', View: Ch05Message },
  'ch06-certificate': { name: '証明書の確かめ方', View: Ch06Certificate },
  'ch07-balancer': { name: '502・503・504', View: Ch07Balancer },
  'ch08-tags': { name: '変数とオブジェクト', View: Ch08Tags },
  'ch09-yield': { name: 'yield の行き来', View: Ch09Yield },
  'ch11-lazy': { name: 'lazy の計算の順番', View: Ch11Lazy },
  'ch14-threads': { name: 'スレッドと GVL', View: Ch14Threads },
  'ch15-onion': { name: 'ミドルウェア', View: Ch15Onion },
  'ch16-prg': { name: '303 での移動', View: Ch16Prg },
  'ch18-order': { name: 'SQL の処理の順番', View: Ch18Order },
  'ch19-join': { name: 'JOIN', View: Ch19Join },
  'ch21-btree': { name: '索引のたどり方', View: Ch21Btree },
  'ch22-lost': { name: '同時の更新', View: Ch22Lost },
  'ch23-conns': { name: '接続の数', View: Ch23Conns },
  'ch26-expand': { name: '列の安全な変え方', View: Ch26Expand },
  'ch27-nplus': { name: 'N+1', View: Ch27Nplus },
  'ch32-layout': { name: 'Grid と Flexbox', View: Ch32Layout },
  'ch33-bubble': { name: 'イベントの伝わり方', View: Ch33Bubble },
  'ch33-cors': { name: 'CORS', View: Ch33Cors },
  'ch34-turbo': { name: 'Turbo が書き換える所', View: Ch34Turbo, keepsImage: true },
  'ch35-paging': { name: '一覧の続き', View: Ch35Paging },
  'ch38-oauth': { name: 'OAuth の流れ', View: Ch38Oauth },
  'ch39-gates': { name: '2 つの関門', View: Ch39Gates },
  'ch40-escape': { name: '命令に化ける文字', View: Ch40Escape },
  'ch40-csrf': { name: 'CSRF', View: Ch40Csrf },
  'ch45-queue': { name: '仕事の列', View: Ch45Queue },
  'ch46-cache': { name: 'キャッシュの置き場所', View: Ch46Cache },
  'ch47-pct': { name: '平均と p95', View: Ch47Pct },
  'ch48-term': { name: 'TERM と KILL', View: Ch48Term },
  'ch49-layers': { name: 'イメージの層', View: Ch49Layers },
  'ch50-swap': { name: '止めない入れ替え', View: Ch50Swap },
};
