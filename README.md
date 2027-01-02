# ゼロから学ぶバックエンド・Web 開発 with Ruby

Ruby を使って、バックエンドと Web の仕組みを土台から学ぶ教材です。教科書と、演習のコードを置いています。

TCP で会話するサーバーから始めて、HTTP サーバー、Web フレームワーク、データベースを扱う部品を、まず自分で書きます。そのあとで Rails に進み、API、セキュリティ、本番運用まで学びます。アプリ開発の経験はあるけれど、サーバー側を基礎から学ぶのは初めて、という人に向けた内容です。

**[教科書を読む](https://kimiaki704.github.io/ruby-learning/)**

教科書はサイトになっています。仕組みが目で見えるように、ボタンやつまみで動かせる図を 38 個、本文の中に入れました。言葉で探すことも、読み終えた章に印を付けることもできます。GitHub の画面で読むときは、[原稿](docs/README.md)から始めてください。

## 学ぶことと、作るもの

全 11 部、第 0 章から第 52 章まであります。章ごとの演習が 311 問、部の仕上げの総合演習が 9 本、最後に卒業制作があります。答えと解説は、各部の最後のページにあります。

| 部と章 | 学ぶこと | 作るもの |
| --- | --- | --- |
| [0. 準備](https://kimiaki704.github.io/ruby-learning/part00/ch00-setup.html)<br>第 0 章 | 開発環境、通信を観察する道具 | 学習用リポジトリの土台 |
| [1. ネットワークと HTTP](https://kimiaki704.github.io/ruby-learning/part01/index.html)<br>第 1〜7 章 | IP、TCP、DNS、HTTP、TLS | HTTP サーバー（`final/`） |
| [2. Ruby](https://kimiaki704.github.io/ruby-learning/part02/index.html)<br>第 8〜13 章 | 文法、コレクション、例外、gem、テスト | アクセスログの解析コマンド（`logstat/`）、期限つきのキャッシュ（`ttl_cache/`） |
| [3. Web サーバーと Rack](https://kimiaki704.github.io/ruby-learning/part03/index.html)<br>第 14〜17 章 | 並行処理、Rack、ルーティング、ビュー | 小さな Web フレームワーク（`mikan/`）、メモ帳アプリ（`memo/`） |
| [4. データベース](https://kimiaki704.github.io/ruby-learning/part04/index.html)<br>第 18〜23 章 | SQL、テーブル設計、インデックス、トランザクション | 通販の注文管理（`shopdb/`） |
| [5. Rails](https://kimiaki704.github.io/ruby-learning/part05/index.html)<br>第 24〜30 章 | ルーティング、モデル、ビュー、設計、デバッグ | タスク管理アプリ |
| [6. フロントエンド](https://kimiaki704.github.io/ruby-learning/part06/index.html)<br>第 31〜34 章 | HTML、CSS、JavaScript、Hotwire | 同じアプリの画面と、リアルタイムの更新 |
| [7. API と認証・認可](https://kimiaki704.github.io/ruby-learning/part07/index.html)<br>第 35〜39 章 | API 設計、ログイン、OAuth、権限 | iOS・Flutter アプリから使う JSON API |
| [8. セキュリティ](https://kimiaki704.github.io/ruby-learning/part08/index.html)<br>第 40〜42 章 | 代表的な脆弱性、守りの仕組み、依存パッケージ | 同じアプリの診断レポート |
| [9. 品質と性能](https://kimiaki704.github.io/ruby-learning/part09/index.html)<br>第 43〜47 章 | テスト、非同期処理、キャッシュ、性能計測 | 10 万件でも速いアプリと、性能の報告書 |
| [10. 本番運用と卒業制作](https://kimiaki704.github.io/ruby-learning/part10/index.html)<br>第 48〜52 章 | Linux、コンテナ、CI/CD、監視 | 写真を預かる部品（`photo/`）、企画から公開まで自分で通すサービス |

## 始め方

1. [はじめに](https://kimiaki704.github.io/ruby-learning/intro.html)で、学び方と予定の立て方を読みます。
2. [第 0 部](https://kimiaki704.github.io/ruby-learning/part00/ch00-setup.html)の手順で、Ruby 4.0 を入れます。
3. 章の順に進み、演習のコードを `ch02/` のような番号のフォルダーに書きます。

第 4 部からは PostgreSQL 18、第 5 部からは Rails 8.1 を使います。入れ方は、その部の最初の章にあります。

## フォルダーの見方

- `docs/` は教科書です。`.md` が原稿で、`.html` は原稿から作ったサイトです。直すのは、原稿のほうです。
- `site/` は、サイトを作る道具です。React で書いています。原稿を直したら、このフォルダーで `pnpm install --frozen-lockfile` と `pnpm build` を実行します。
- `.claude/skills/tensaku/` は、演習の答えを Claude Code に添削してもらうための指示です。このリポジトリで Claude Code を開き、`/tensaku 2-4` のように打ちます。
- `ch02/` のような番号のフォルダーは、その章の演習です。文章で答える課題は、中の `notes.md` に書いています。
- `final/` や `mikan/` のような名前のフォルダーは、上の表に出てくる「作るもの」です。
- 第 5 部から育てる Rails アプリは、別のリポジトリに分けます。アプリの中だけで進める章は、ここにはフォルダーがありません。
- そのほかでフォルダーがない章は、これから取り組むところです。

コマンドは、すべてリポジトリの直下で実行します。たとえば `ruby ch02/cidr_test.rb` です。

## 使うときの注意

- 教科書のコードは、動かして確かめてから載せています。ただし、Rails は 7.2 で確かめたもので、8.1 ではまだ動かしていません。くわしくは[動かして確かめた範囲](https://kimiaki704.github.io/ruby-learning/intro.html#動かして確かめた範囲)にあります。
- 自作のサーバーやログインのコードは、仕組みを知るために書いたものです。本番では使わないでください。
- 第 8 部には、攻撃の例が出てきます。試すのは、手元で動かしている自分のアプリだけにしてください。
- 人名、メールアドレス、パスワード、鍵は、どれも練習用の架空の値です。
