# ゼロから学ぶバックエンド・Web開発 with Ruby（教科書＋演習）

## この教材について

この教材は、アプリ開発の経験はあるがサーバー側の基礎を体系的に学んだことがないエンジニアが、Ruby を使ってバックエンドと Web の仕組みを土台から理解するための、教科書と演習課題のセットです。

### 想定している読者

- iOS（Swift）や Flutter の開発経験があり、API を「呼ぶ側」としては十分に慣れている
- Ruby や Rails は、昔に触ったきりか、初めて。ネットワークやデータベースの基礎にも自信がない
- 断片的な Tips ではなく、下の層から順に積み上げて網羅的に学びたい

### 到達ゴール

全部を終えると、次のことができる状態になります。

- アプリが送ったリクエストがサーバーに届いてレスポンスが返るまでを、DNS・TCP・TLS・HTTP の各層で説明できる
- Ruby と現行の Rails で、テスト付きの Web アプリケーションと JSON API を設計・実装できる
- データベースのスキーマ設計、インデックス、トランザクションを、根拠を持って扱える
- 認証・認可と、代表的な脆弱性への対策を実装できる
- コンテナ化、デプロイ、監視までを含めて、サービスを本番で動かす流れを一通り経験している

### 3 つの方針

1. **下から積む。** Rails の前に Ruby、Ruby の Web の前に HTTP、HTTP の前に TCP を学びます。上の層の「なぜ」は、たいてい下の層に答えがあります。
2. **自作して理解する。** HTTP サーバー、Rack アプリ、ミニフレームワークを自分で書いてから、既製品を使います。
3. **観察する。** curl、nc、dig、openssl、tcpdump で実際の通信を見て、説明と突き合わせます。

### iOS の経験の活かし方

教材全体を通して「クライアントから見えていたもの」を入口にします。URLSession のエラーコード、ATS、Charles や Proxyman、シミュレータと実機での localhost の違いは、どれもサーバー側の仕組みの裏返しです。各章に「iOS の視点」という節を置き、すでに持っている知識と新しい知識を結びつけます。

## 教材の使い方

各章は同じ型で書かれていて、1 章は「読む 1 時間前後＋手を動かす 3〜6 時間」が目安です。

### 章の構成

| 節 | 内容 |
| --- | --- |
| この章のゴール | 読み終えたときに説明・実装できるようになること |
| iOS の視点 | アプリ開発で見てきた現象と、この章の内容とのつながり |
| 本文 | 仕組みの解説。途中の「やってみよう」は、読みながらその場で実行する |
| まとめ | 章の要点 |
| 演習課題 | 理解を確かめる課題。レベルは次の表のとおり |

### 動かせる図

図のうち 38 個は、ボタンやつまみで動かせます。**押す前に、次に何が起きるかを予想してください。** 予想と違ったところが、まだ分かっていないところです。スマートフォンでは、横向きにすると字が読みやすくなります。

<!-- 次の段落は、GitHub で読む人だけに見せる -->

GitHub の画面では、図は動きません。「**動かせる図**」のリンクを押すと、[教科書のサイト](https://kimiaki704.github.io/ruby-learning/)で、本文の同じ場所が開きます。

| 部 | 入っている図 |
| --- | --- |
| 1 | [データの包み方](https://kimiaki704.github.io/ruby-learning/part01/ch01-overview.html#ch01-layers)、[1 回のリクエスト](https://kimiaki704.github.io/ruby-learning/part01/ch01-overview.html#ch01-request)（第 1 章）、[CIDR の範囲](https://kimiaki704.github.io/ruby-learning/part01/ch02-ip.html#ch02-cidr)、[NAT](https://kimiaki704.github.io/ruby-learning/part01/ch02-ip.html#ch02-nat)（第 2 章）、[接続の始まり](https://kimiaki704.github.io/ruby-learning/part01/ch03-tcp-udp.html#ch03-handshake)、[読み書きの境目](https://kimiaki704.github.io/ruby-learning/part01/ch03-tcp-udp.html#ch03-stream)（第 3 章）、[DNS の聞き方](https://kimiaki704.github.io/ruby-learning/part01/ch04-dns.html#ch04-dns)（第 4 章）、[HTTP の形](https://kimiaki704.github.io/ruby-learning/part01/ch05-http.html#ch05-message)（第 5 章）、[証明書の確かめ方](https://kimiaki704.github.io/ruby-learning/part01/ch06-tls.html#ch06-certificate)（第 6 章）、[502・503・504](https://kimiaki704.github.io/ruby-learning/part01/ch07-production-path.html#ch07-balancer)（第 7 章） |
| 2 | [変数とオブジェクト](https://kimiaki704.github.io/ruby-learning/part02/ch08-values.html#ch08-tags)（第 8 章）、[yield の行き来](https://kimiaki704.github.io/ruby-learning/part02/ch09-methods-blocks.html#ch09-yield)（第 9 章）、[lazy の計算の順番](https://kimiaki704.github.io/ruby-learning/part02/ch11-collections.html#ch11-lazy)（第 11 章） |
| 3 | [スレッドと GVL](https://kimiaki704.github.io/ruby-learning/part03/ch14-concurrency.html#ch14-threads)（第 14 章）、[ミドルウェア](https://kimiaki704.github.io/ruby-learning/part03/ch15-rack.html#ch15-onion)（第 15 章）、[303 での移動](https://kimiaki704.github.io/ruby-learning/part03/ch16-routing-views.html#ch16-prg)（第 16 章） |
| 4 | [SQL の処理の順番](https://kimiaki704.github.io/ruby-learning/part04/ch18-relational-sql.html#ch18-order)（第 18 章）、[JOIN](https://kimiaki704.github.io/ruby-learning/part04/ch19-joins-aggregation.html#ch19-join)（第 19 章）、[索引のたどり方](https://kimiaki704.github.io/ruby-learning/part04/ch21-indexes.html#ch21-btree)（第 21 章）、[同時の更新](https://kimiaki704.github.io/ruby-learning/part04/ch22-transactions.html#ch22-lost)（第 22 章）、[接続の数](https://kimiaki704.github.io/ruby-learning/part04/ch23-from-ruby.html#ch23-conns)（第 23 章） |
| 5 | [列の安全な変え方](https://kimiaki704.github.io/ruby-learning/part05/ch26-models-migrations.html#ch26-expand)（第 26 章）、[N+1](https://kimiaki704.github.io/ruby-learning/part05/ch27-associations-queries.html#ch27-nplus)（第 27 章） |
| 6 | [Grid と Flexbox](https://kimiaki704.github.io/ruby-learning/part06/ch32-css.html#ch32-layout)（第 32 章）、[イベントの伝わり方](https://kimiaki704.github.io/ruby-learning/part06/ch33-javascript.html#ch33-bubble)、[CORS](https://kimiaki704.github.io/ruby-learning/part06/ch33-javascript.html#ch33-cors)（第 33 章）、[Turbo が書き換える所](https://kimiaki704.github.io/ruby-learning/part06/ch34-hotwire.html#ch34-turbo)（第 34 章） |
| 7 | [一覧の続き](https://kimiaki704.github.io/ruby-learning/part07/ch35-api-design.html#ch35-paging)（第 35 章）、[OAuth の流れ](https://kimiaki704.github.io/ruby-learning/part07/ch38-oauth-oidc.html#ch38-oauth)（第 38 章）、[2 つの関門](https://kimiaki704.github.io/ruby-learning/part07/ch39-authorization.html#ch39-gates)（第 39 章） |
| 8 | [命令に化ける文字](https://kimiaki704.github.io/ruby-learning/part08/ch40-vulnerabilities.html#ch40-escape)、[CSRF](https://kimiaki704.github.io/ruby-learning/part08/ch40-vulnerabilities.html#ch40-csrf)（第 40 章） |
| 9 | [仕事の列](https://kimiaki704.github.io/ruby-learning/part09/ch45-async-jobs.html#ch45-queue)（第 45 章）、[キャッシュの置き場所](https://kimiaki704.github.io/ruby-learning/part09/ch46-caching.html#ch46-cache)（第 46 章）、[平均と p95](https://kimiaki704.github.io/ruby-learning/part09/ch47-performance.html#ch47-pct)（第 47 章） |
| 10 | [TERM と KILL](https://kimiaki704.github.io/ruby-learning/part10/ch48-linux.html#ch48-term)（第 48 章）、[イメージの層](https://kimiaki704.github.io/ruby-learning/part10/ch49-containers.html#ch49-layers)（第 49 章）、[止めない入れ替え](https://kimiaki704.github.io/ruby-learning/part10/ch50-cicd-deploy.html#ch50-swap)（第 50 章） |

### 演習のレベル

| 印 | 位置づけ | 目安 |
| --- | --- | --- |
| ★ | 基礎。本文の内容をそのまま確かめる | 15〜30 分 |
| ★★ | 応用。本文の知識を組み合わせて実装する | 1〜2 時間 |
| ★★★ | 発展。自分で調べながら取り組む。飛ばして先に進んでもよい | 半日〜 |

### 進め方

1. 本文を読みながら「やってみよう」を必ず自分の手で実行する。コードはコピーせずに打つ。
2. 演習は ★ と ★★ をすべて解く。★★★ は興味のあるものだけでよい。
3. 手が止まったら、演習の最後にある「使い方のまとめ」を見る。本文でまだ説明していない書き方を集めてある（ない演習もある）。`→` の左の式は、`irb`（第 5 部からは `bin/rails console`）に打つと試せる。ほかの書き方で解いてもよい。
4. 解答・解説は各部の最後のページにまとめてある。先に自分の答えを書いてから読む。
5. 演習のコードは学習用リポジトリに章ごとにコミットする（作り方は第 0 部）。自分のコードを後で読み返すことが復習になる。
6. 「説明する」課題は、声に出すか文章に書く。分かったつもりのことは、書くと穴が見つかる。

### 学習ペースの目安

| 週あたりの学習時間 | 進み方 | 第 51 章まで | 卒業制作（第 52 章） |
| --- | --- | --- | --- |
| 5〜7 時間 | 1 週間に 1 章 | 約 14 か月 | 約 3 か月 |
| 10〜14 時間 | 1 週間に 2 章 | 約 7 か月 | 約 2 か月 |

総合演習も、1 章ぶんとして数えています。

Ruby の文法や Rails の基本操作など、過去の経験と重なる章は速く進められます。逆に第 1 部（ネットワーク）と第 4 部（データベース）は土台なので、時間をかける価値があります。

## 全体カリキュラム

全 11 部、第 0 章から第 52 章まであります。ネットワーク・Ruby・データベースを先に固めてから、Rails、API、運用へ進みます。

![学習の順番 · 全 11 部](images/intro-1.png)

上の段を終えたら次の段に進みます。同じ段に並んだ 2 つの部は、順番を入れ替えても学べます。たとえばアプリから使う API を早く作りたければ、第 6 部より先に第 7 部へ進んで構いません。

### 部の一覧

読み始めるのは、第 0 部からです。部の名前を押すと、その部が開きます。

| 部 | 入っているもの |
| --- | --- |
| [第0部 準備](part00/ch00-setup.md) | 第 0 章（解答は、第 1 部の解答の中） |
| [第1部 ネットワークと HTTP](part01/README.md) | 第 1〜7 章、総合演習、解答 |
| [第2部 Ruby](part02/README.md) | 第 8〜13 章、総合演習、解答 |
| [第3部 Web サーバーと Rack](part03/README.md) | 第 14〜17 章、総合演習、解答 |
| [第4部 データベース](part04/README.md) | 第 18〜23 章、総合演習、解答 |
| [第5部 Rails](part05/README.md) | 第 24〜30 章、総合演習、解答 |
| [第6部 フロントエンド](part06/README.md) | 第 31〜34 章、総合演習、解答 |
| [第7部 API と認証・認可](part07/README.md) | 第 35〜39 章、総合演習、解答 |
| [第8部 セキュリティ](part08/README.md) | 第 40〜42 章、総合演習、解答 |
| [第9部 品質と性能](part09/README.md) | 第 43〜47 章、総合演習、解答 |
| [第10部 本番運用と卒業制作](part10/README.md) | 第 48〜52 章、補講、解答 |

### 第 0 部：準備

| 章 | テーマ | 学ぶこと |
| --- | --- | --- |
| 0 | 開発環境と観察ツール | Ruby のバージョン固定、学習用リポジトリ、curl・nc・dig などの道具、Ruby の文法早見表 |

### 第 1 部：ネットワークと HTTP

作るもの：TCP と UDP のサーバー、DNS クライアント、リバースプロキシ。総合演習で HTTP サーバーをゼロから書きます。

| 章 | テーマ | 学ぶこと |
| --- | --- | --- |
| 1 | 全体像 | クライアントとサーバー、プロトコル、TCP/IP の 4 階層、1 回のリクエストの内訳 |
| 2 | IP | IP アドレス、CIDR、プライベートアドレスと NAT、ルーティング、127.0.0.1 と 0.0.0.0 |
| 3 | TCP と UDP | ポート、3 ウェイハンドシェイク、バイトストリーム、ソケットプログラミング、タイムアウト |
| 4 | DNS | 名前解決の流れ、レコードの種類、TTL とキャッシュ、dig の読み方 |
| 5 | HTTP | メッセージの形、メソッド、ステータスコード、ヘッダー、Cookie、キャッシュ |
| 6 | TLS と HTTPS | 暗号化・改ざん検知・認証、証明書と認証局、TLS 1.3 のハンドシェイク |
| 7 | HTTP の進化と本番の経路 | HTTP/2 と HTTP/3、CDN、ロードバランサー、502・503・504 の読み方、リトライ |

### 第 2 部：Ruby

作るもの：アクセスログ解析ツールと、テスト付きの自作ライブラリ。

| 章 | テーマ | 学ぶこと |
| --- | --- | --- |
| 8 | 値・変数・制御構造 | Swift・Dart との対応で読む Ruby の基本、nil の扱い、文字列とシンボル |
| 9 | メソッドとブロック | 引数の種類、ブロック・Proc・lambda、クロージャ |
| 10 | クラスとモジュール | 継承、Mixin、アクセス制御、ダックタイピングと protocol の違い |
| 11 | コレクション | Array・Hash・Set、Enumerable、遅延評価、パターンマッチ |
| 12 | 例外・入出力・標準ライブラリ | 例外の設計、ファイル、JSON、時刻とタイムゾーン、文字コード |
| 13 | gem と品質ツール | Bundler、バージョン固定、RuboCop、テスト、RBS、メタプログラミング入門 |

### 第 3 部：Web サーバーと Rack

作るもの：Rack の上で動くミニフレームワーク。

| 章 | テーマ | 学ぶこと |
| --- | --- | --- |
| 14 | 並行処理 | プロセス、スレッド、GVL、スレッドプール、Puma の仕組み |
| 15 | Rack | Rack の仕様、env、ミドルウェア、config.ru |
| 16 | ルーティングとビュー | ルーター、パラメータ、ERB テンプレート、エスケープ |
| 17 | ミニフレームワーク | コントローラ、セッション、エラー処理、Rails のソースコードの読み方 |

### 第 4 部：データベース

作るもの：注文管理のスキーマと、計測しながら改善するクエリ集。

| 章 | テーマ | 学ぶこと |
| --- | --- | --- |
| 18 | リレーショナルモデルと SQL | テーブル、主キー、SELECT、絞り込み、並べ替え、NULL |
| 19 | 結合と集計 | JOIN、GROUP BY、サブクエリ、ウィンドウ関数 |
| 20 | テーブル設計 | 正規化、外部キー、制約、型の選び方 |
| 21 | インデックスと実行計画 | B-tree、複合インデックス、EXPLAIN、遅いクエリの直し方 |
| 22 | トランザクション | ACID、分離レベル、ロック、デッドロック、二重登録の防止 |
| 23 | Ruby から使う | 接続、プレースホルダ、SQL インジェクション対策、コネクションプール |

### 第 5 部：Rails

作るもの：タスク管理アプリ（Web 版）。

| 章 | テーマ | 学ぶこと |
| --- | --- | --- |
| 24 | Rails の全体像 | Rails 4・5 から変わったこと、ディレクトリ構成、リクエストの流れ |
| 25 | ルーティングとコントローラ | RESTful なルーティング、Strong Parameters、フィルタ |
| 26 | モデルとマイグレーション | バリデーション、コールバックの使いどころ、安全なマイグレーション |
| 27 | 関連とクエリ | アソシエーション、N+1 問題、スコープ |
| 28 | ビューとフォーム | テンプレート、パーシャル、ヘルパー、フォーム |
| 29 | 設計 | モデルの責務、フォームオブジェクト、サービス、concern |
| 30 | デバッグ | ログ、debug gem、コンソール、エラーの読み方 |

### 第 6 部：フロントエンド

作るもの：第 5 部のアプリの画面を作り直し、リアルタイム更新に対応させる。

| 章 | テーマ | 学ぶこと |
| --- | --- | --- |
| 31 | HTML | セマンティクス、フォーム、アクセシビリティ |
| 32 | CSS | Flexbox・Grid、レスポンシブ、SwiftUI・Flutter のレイアウトとの違い |
| 33 | JavaScript | DOM、イベント、fetch、CORS、非同期処理、モジュール |
| 34 | Hotwire | Turbo、Stimulus、SPA との使い分け |

### 第 7 部：API と認証・認可

作るもの：iOS・Flutter アプリから使う JSON API と、そのクライアント。

| 章 | テーマ | 学ぶこと |
| --- | --- | --- |
| 35 | API 設計 | リソース設計、エラー形式、ページネーション、バージョニング |
| 36 | API の実装とスキーマ | Rails の API モード、シリアライズ、OpenAPI |
| 37 | 認証 | パスワードの保存、セッション、トークン、パスキー |
| 38 | OAuth と OpenID Connect | 認可コードフロー、PKCE、ソーシャルログイン |
| 39 | 認可とアプリ連携 | 権限設計、プッシュ通知、古いアプリとの互換性 |

### 第 8 部：セキュリティ

作るもの：自作アプリの診断レポートと、その修正。

| 章 | テーマ | 学ぶこと |
| --- | --- | --- |
| 40 | 代表的な脆弱性 | SQL インジェクション、XSS、CSRF、SSRF、アクセス制御の不備 |
| 41 | 守りの仕組み | セキュリティヘッダー、レート制限、秘密情報の管理、監査ログ |
| 42 | 依存パッケージと診断 | バージョン固定、脆弱性情報の追い方、静的解析 |

### 第 9 部：品質と性能

作るもの：テスト一式、非同期ジョブ、キャッシュ、負荷試験のレポート。

| 章 | テーマ | 学ぶこと |
| --- | --- | --- |
| 43 | テスト戦略 | 単体・結合・E2E の配分、テストデータ、モックの使いどころ |
| 44 | Rails のテスト | Minitest と RSpec、リクエストテスト、システムテスト |
| 45 | 非同期処理 | バックグラウンドジョブ、メール、リトライ、冪等性 |
| 46 | キャッシュ | HTTP キャッシュ、アプリのキャッシュ、無効化 |
| 47 | 性能計測 | 負荷試験、プロファイル、ボトルネックの見つけ方 |

### 第 10 部：本番運用と卒業制作

作るもの：企画から公開まで自分で通した、1 つのサービス。

| 章 | テーマ | 学ぶこと |
| --- | --- | --- |
| 48 | Linux とプロセス | 権限、シグナル、環境変数、ログ、SSH |
| 49 | コンテナ | Docker イメージ、Compose、本番向けの構成 |
| 50 | CI/CD とデプロイ | 自動テスト、段階的リリース、ロールバック、クラウド |
| 51 | 監視と障害対応 | ログ・メトリクス・トレース、アラート、振り返り |
| 補講 | 写真を預かる | 置き場（S3 など）、署名付き URL、中身の確かめ方、位置情報を消す |
| 52 | 卒業制作 | 要件定義、設計、実装、公開 |

## 動かして確かめた範囲

コードは、書いたあとに動かして確かめました。ただ、教材で入れてもらう版を、そのままそろえられなかった所があります。手元の動きが本文と違ったら、まずこの表を見てください。

| 対象 | 確かめた環境 | まだ動かしていないもの |
| --- | --- | --- |
| 第 0〜4 部 | Linux の上の Ruby 4.0.10、Minitest 6.0.6、RuboCop 1.88.2、PostgreSQL 18.7 | macOS だけのコマンド、Minitest 6.1.0、RuboCop 1.93.0 |
| 第 5 部からの Rails | Ruby 3.3.8 と Rails 7.2.3。画面は Chromium | Rails 8.1。7.2 と違う所は、公式の文書とソースを読んで書いた |
| Rails と一緒に使う gem | 近い版か、同じ約束で動く自作の代わり | Puma 8.2.0、turbo-rails、Solid Queue・Solid Cache・Solid Cable、Brakeman、bundler-audit |
| 第 10 部のサーバー | 仮想マシンの Ubuntu 26.04 と、自分で組み立てたコンテナのイメージ | Lima、Docker Desktop、Docker Hub のイメージ、Kamal、GitHub Actions |
| 外のサービス | 同じ約束で答える、練習用のサーバー | Google、Apple、S3、メール、Let’s Encrypt の本物 |
| iOS と Flutter | Linux の上の Swift 6.1。`NWConnection` は、同じ約束で動く自作の代わり | 実機、シミュレータ、Keychain、Mac の `NWConnection`、演習 1-4 の内訳の表示、Dart のコード |

時間やメモリーの数字は、2 コアの Linux で測りました。手元の Mac では変わるので、大小の関係を見てください。

版の番号は、2026 年 12 月に選びました。読み進めるうちに古くなるので、第 42 章まで来たら、そこのやり方で上げます。

---

[次へ：第0部 準備](part00/ch00-setup.md)
