# 第 24 章　Rails の全体像：Mikan から Rails へ

## この章のゴール

- Rails のアプリを、版を固定した形で作れる
- どのディレクトリに何を書くかを説明できる
- 1 つのリクエストが、どこを通って返るかをログで追える
- Rails 4・5 のころから何が変わったかを知っている
- 毎日使う `bin/rails` のコマンドを使える

## iOS の視点

Xcode で新しいプロジェクトを作ると、`App`、`ContentView`、`Assets` が最初から並んでいます。どこに何を置くかを決めなくても、すぐに動きます。

Rails も同じです。違うのは、名前の決まりがずっと強いことです。`TasksController` は `app/controllers/tasks_controller.rb` に置く。`Task` というモデルは `tasks` という表を見る。決まりに従っている限り、設定を書く必要がありません。この考え方を「設定より規約」と呼びます。

規約を知らないと、魔法に見えます。しかし、中身はもう知っています。ルーター、コントローラ、ビュー、ミドルウェア、`MiniRecord`。どれも、第 3 部と第 4 部で自分で書きました。

## アプリを作る

この教材では Rails 8.1 を使います。セキュリティの修正は、2027 年 10 月まで続く予定です。

ふつうの入門書では、最初に `gem install rails` と打ちます。すると、パソコン全体に 1 つの版が入ります。ここでは、アプリごとに版を分けられるように、先に `Gemfile` を置きます。

```bash
mkdir taskapp && cd taskapp
cat > Gemfile <<'GEMFILE'
source "https://rubygems.org", cooldown: 14
gem "rails", "8.1.4.1"
GEMFILE
bundle config set --local cooldown 14
bundle install
bundle exec rails new . --force --database=postgresql \
  --skip-kamal --skip-thruster --skip-docker --skip-jbuilder \
  --skip-action-mailbox --skip-action-text --skip-active-storage
```

`rails new` は `Gemfile` を書き直し、中で `bundle install` も実行します。`bundle config` に `cooldown` を書いておくと、そのときにも「公開から 14 日たった版だけ」という決まりが効きます（第 13 章）。

`--skip-…` で外したのは、メールの受信、文章の編集、ファイルの保存、配備の道具などです。必要になったら、あとから足せます。ファイルの保存は、第 10 部の補講で足します。

`rails new` は、`taskapp` の中に新しい Git リポジトリも作ります。`ruby-learning` には含めず、GitHub にも別のリポジトリとして上げます。第 50 章の CI が、リポジトリの直下に置いた設定を読むからです。`ruby-learning` の `.gitignore` に `/taskapp/` がなければ、足しておいてください。

### 版を固定する

作られた `Gemfile` には、版のないものや、範囲で書かれたものがあります。`Gemfile.lock` に入った版を見ながら、次のように固定します。

```ruby
source "https://rubygems.org", cooldown: 14

ruby "4.0.10"

gem "rails", "8.1.4.1"
gem "propshaft", "1.3.2"
gem "pg", "1.7.1"
gem "puma", "8.2.0"
gem "importmap-rails", "2.2.3"
gem "turbo-rails", "2.0.23"
gem "stimulus-rails", "1.3.4"
gem "solid_cache", "1.0.10"
gem "solid_queue", "1.7.2"
gem "solid_cable", "4.1.0"
gem "bootsnap", "1.26.2", require: false
gem "rails-i18n", "8.1.2"

group :development, :test do
  gem "debug", "1.11.2", platforms: %i[mri windows], require: "debug/prelude"
  gem "bundler-audit", "0.9.3", require: false
  gem "brakeman", "8.1.1", require: false
  gem "rubocop-rails-omakase", "1.1.0", require: false
end

group :development do
  gem "web-console", "4.3.0"
end

group :test do
  gem "capybara", "3.40.0"
  gem "selenium-webdriver", "4.55.0"
end
```

`rails-i18n` は、日本語のエラー文や日付の形が入った gem です。書き換えたら、もう一度 `bundle install` を実行し、`Gemfile` と `Gemfile.lock` の両方を Git に入れます。

### 動かす

```bash
bin/rails db:prepare
bin/dev
```

`http://localhost:3000` を開くと、Rails の画面が出ます。止めるときは `Ctrl+C` です。

`config/application.rb` に、時間帯と言葉を設定しておきます。

```ruby
config.time_zone = "Tokyo"
config.i18n.default_locale = :ja
```

## どこに何があるか

| 場所 | 役割 | これまでに作ったもの |
| --- | --- | --- |
| `config/routes.rb` | どの URL を、どこが担当するか | 第 16 章のルーター |
| `app/controllers/` | リクエストを受けて、返すものを決める | 第 17 章の Mikan のコントローラ |
| `app/models/` | データと、そのルール | 演習 23-6 の `MiniRecord` |
| `app/views/` | HTML のひな形 | 第 16 章の ERB |
| `app/jobs/`、`app/mailers/` | あとで実行する仕事、メール | 第 45 章で作る |
| `app/assets/`、`app/javascript/` | CSS、画像、JavaScript | 第 6 部で作る |
| `db/migrate/` | 表の変更の記録 | 演習 23-4 の `Migrator` |
| `config/environments/` | 開発・テスト・本番の違い |  |
| `lib/` | どのアプリでも使える、自分の部品 |  |
| `test/` | テスト |  |
| `bin/` | コマンド。`bundle exec` を付けずに実行できる |  |
| `public/` | そのまま返すファイル。500 の画面など | 第 1 部の総合演習のサーバー |

いちばん長くいるのは `app/` です。迷ったら、「URL の話ならコントローラ、データの決まりならモデル、見た目ならビュー」と考えてください。

## 最初のページ

```ruby
# config/routes.rb
Rails.application.routes.draw do
  get "up" => "rails/health#show", as: :rails_health_check

  root "pages#home"
end
```

```ruby
# app/controllers/pages_controller.rb
class PagesController < ApplicationController
  def home
    @now = Time.current
  end
end
```

```erb
<%# app/views/pages/home.html.erb %>
<h1>タスク管理</h1>
<p>いまは <%= l @now, format: :long %> です。</p>
```

コントローラには、`render` を書いていません。`PagesController` の `home` なので、`app/views/pages/home.html.erb` を探して使います。`@now` のような `@` の付いた変数は、ビューからも見えます。

`Time.now` ではなく `Time.current` と書くのは、設定した時間帯で考えるためです。サーバーの時計が協定世界時でも、日本時間になります。

テストも書いておきます。

```ruby
# test/integration/home_test.rb
require "test_helper"

class HomeTest < ActionDispatch::IntegrationTest
  test "最初のページが開く" do
    get root_url
    assert_response :success
    assert_dom "h1", "タスク管理"
  end
end
```

```bash
bin/rails test
```

## リクエストの旅

ページを開くと、`bin/dev` のターミナルにログが出ます。

```text
Started GET "/" for 127.0.0.1 at 2026-12-26 11:42:52 +0900
Processing by PagesController#home as HTML
  Rendering layout layouts/application.html.erb
  Rendering pages/home.html.erb within layouts/application
  Rendered pages/home.html.erb within layouts/application (Duration: 0.1ms | GC: 0.0ms)
  Rendered layout layouts/application.html.erb (Duration: 0.6ms | GC: 0.0ms)
Completed 200 OK in 2ms (Views: 0.8ms | ActiveRecord: 0.0ms (0 queries, 0 cached) | GC: 0.0ms)
```

![Puma、ミドルウェア、ルーター、コントローラ、モデル、ビューの順に進み、同じ道を戻る](../images/ch24-1.png)

1 行目がミドルウェア、2 行目からがコントローラとビューです。最後の行には、状態コードと、かかった時間の内訳が出ます。遅いページを調べるときは、まずこの行を見ます。

Rails のアプリも、`call(env)` に答える Rack のアプリです。間に入るミドルウェアは、次のコマンドで見られます。

```text
$ bin/rails middleware
use ActionDispatch::HostAuthorization
use Rack::Sendfile
use ActionDispatch::Static
…
use ActionDispatch::Cookies
use ActionDispatch::Session::CookieStore
use ActionDispatch::Flash
use Rack::Head
use Rack::ConditionalGet
use Rack::ETag
run Taskapp::Application.routes
```

静的ファイル、クッキー、セッション、ETag。どれも、これまでに自分の手で書いたものです。

## 3 つの環境

| 環境 | いつ使うか | 特徴 |
| --- | --- | --- |
| `development` | 手元 | 書き換えるとすぐ反映。詳しいエラー画面 |
| `test` | テスト | 1 件ごとにデータが元に戻る |
| `production` | 本番 | 起動時に全部読み込む。エラーの詳細は見せない |

`RAILS_ENV` という環境変数で切り替わります。データベースも、環境ごとに別のものを使います。

## 名前が、読み込みを決める

Rails では `require` を書きません。初めて `Task` という名前が出てきたとき、`app/models/task.rb` を探して読み込みます。この仕組みを Zeitwerk（ツァイトベルク）と呼びます。

| 定数 | ファイル |
| --- | --- |
| `Task` | `app/models/task.rb` |
| `TasksController` | `app/controllers/tasks_controller.rb` |
| `Reports::Monthly` | `app/models/reports/monthly.rb` |

名前とファイルがずれていると、`NameError` になります。`bin/rails zeitwerk:check` で、全部を確かめられます。

## Rails 4・5 から変わったこと

以前の知識が役に立つところと、そうでないところを整理します。

| 前 | いま | 変わった版 |
| --- | --- | --- |
| `before_filter` | `before_action` | 5.1 で削除 |
| `rake db:migrate` | `bin/rails db:migrate` | 5.0 |
| `class Task < ActiveRecord::Base` | `class Task < ApplicationRecord` | 5.0 |
| `belongs_to` は空でもよい | 相手が必須。空を許すなら `optional: true` | 5.0 |
| `form_for`、`form_tag` | `form_with` | 5.1 |
| `config/secrets.yml` | 暗号化した `credentials.yml.enc` | 5.2 |
| `require_dependency` が要る場面 | Zeitwerk がすべて読む | 6.0 |
| Sprockets、CoffeeScript、jQuery | Propshaft、importmap、素の JavaScript | 7.0〜8.0 |
| Turbolinks、`remote: true` | Turbo、Stimulus（第 34 章） | 7.0 |
| 検証に失敗した画面は 200 で返す | 422 で返す | 7.0 |
| `params.require(:task).permit(:title)` | `params.expect(task: [:title])` | 8.0 |
| ジョブやキャッシュに Redis が必要 | 標準はデータベース（Solid Queue、Solid Cache） | 8.0 |
| 認証は Devise を入れる | 小さなひな形が作れる（第 37 章） | 8.0 |

MVC という分け方、ルーティング、マイグレーション、Active Record の書き方は、ほとんど変わっていません。以前に書いたことがあるなら、体が覚えているはずです。

古い記事を読むときは、まず日付と版を見てください。`before_filter` や `attr_accessible` が出てきたら、10 年以上前の話です。

## 毎日使うコマンド

| コマンド | すること |
| --- | --- |
| `bin/dev` | 開発用サーバーを動かす |
| `bin/rails console` | アプリを読み込んだ `irb` |
| `bin/rails generate …` | ファイルのひな形を作る |
| `bin/rails db:migrate` | 表の変更を実行する |
| `bin/rails routes -g 語` | URL の一覧から探す |
| `bin/rails test` | テストを動かす |
| `bin/rails notes` | `TODO` や `FIXME` を集める |
| `bin/ci` | テスト・書き方・安全の検査を、まとめて行う |

`bin/rails console` は、Xcode のデバッガーで `po` と打つ感覚に近い道具です。困ったら、まずここで試します。本番のデータベースにつないだまま、うっかり書き換えないように、`--sandbox` を付けると、終わるときに全部取り消されます。

## まとめ

- Rails は Rack のアプリ。自分で書いた部品が、名前を変えて並んでいる
- 名前の決まりに従えば、設定も `require` も要らない
- ログの 2 行目が担当のコントローラ、最後の行が結果と時間
- `rails new` のあとは、版を固定して Git に入れる
- 古い記事は、版を確かめてから読む

## 演習課題

### 24-1 ★ どこに書くか

次の変更は、どのファイルに書きますか。

1. `/about` というページを足す
2. タスクのタイトルは 100 文字まで、という決まり
3. 全部のページの下に、連絡先を出す
4. 本番だけ、ログの量を減らす
5. `tasks` の表に、締め切りの列を足す
6. 毎朝 9 時に、締め切りの近いタスクをメールで知らせる

### 24-2 ★ ログを読む

```text
Started POST "/tasks" for 127.0.0.1 at 2026-12-26 12:03:11 +0900
Processing by TasksController#create as HTML
  Parameters: {"authenticity_token" => "[FILTERED]", "task" => {"title" => ""}, "commit" => "保存する"}
  Rendered tasks/new.html.erb within layouts/application (Duration: 3.1ms | GC: 0.0ms)
Completed 422 Unprocessable Content in 48ms (Views: 5.9ms | ActiveRecord: 0.0ms (0 queries, 0 cached) | GC: 0.0ms)
```

1. 利用者は、何をしましたか
2. データは保存されましたか。どこで分かりますか
3. `[FILTERED]` は何のためですか。どのファイルで決めていますか
4. 全体は 48 ミリ秒なのに、ビューは 5.9 ミリ秒です。残りを調べるには、どうしますか

### 24-3 ★★ 動いているかを答える

`GET /status` で、Rails とデータベースの版を JSON で返してください。データベースにつながらないときは 503 です。

```ruby
# test/integration/status_test.rb
require "test_helper"

class StatusTest < ActionDispatch::IntegrationTest
  test "Rails とデータベースの版を JSON で返す" do
    get status_url
    assert_response :success
    assert_equal "application/json", response.media_type
    assert_equal [true, Rails.version], response.parsed_body.values_at("ok", "rails")
    assert_match(/\A\d+/, response.parsed_body["database"])
  end
end
```

この URL を、誰でも見られるまま公開してよいでしょうか。

**使い方のまとめ**

- `Rails.version`：Rails の版
- `ActiveRecord::Base.connection.select_value("SHOW server_version")`：SQL を実行し、1 行目の 1 つ目の値だけを返す
- `ActiveRecord::ActiveRecordError`：データベースまわりの例外を、まとめて受け取るときの名前
- `render json: { ok: false }, status: :service_unavailable`：503 を返す

### 24-4 ★★ ミドルウェアを持ち込む

決めた時間より長くかかったリクエストを、ログに残すミドルウェアを書き、Rails に組み込んでください。第 15 章の知識だけで書けます。

```ruby
# test/lib/slow_request_test.rb
require "test_helper"
require "rack/mock"

class SlowRequestTest < ActiveSupport::TestCase
  test "長くかかったものだけを記録する" do
    log = StringIO.new
    app = ->(env) { sleep 0.02 if env["PATH_INFO"] == "/slow"; [200, {}, ["ok"]] }
    request = Rack::MockRequest.new(Middleware::SlowRequest.new(app, limit_ms: 10, logger: Logger.new(log)))

    assert_equal "ok", request.get("/fast").body
    assert_empty log.string
    assert_equal "ok", request.get("/slow?token=abc").body
    assert_match(%r{GET /slow \d+ms}, log.string)
    assert_no_match(/abc/, log.string)
  end
end
```

`config/application.rb` に `config.middleware.use …` と書きます。`?token=abc` を残さないのは、なぜですか。

**使い方のまとめ**

- `config.autoload_lib(ignore: %w[assets tasks middleware])`：`lib/` の中を自動で読む設定。ミドルウェアは、自動で読む仕組みが動く前に要る。だから、そのフォルダーは `ignore` に足し、`require_relative` で読む

### 24-5 ★★ 名前をそろえる

次のファイルは、読み込みに失敗します。それぞれ、どう直しますか。

| ファイル | 中身 |
| --- | --- |
| `app/models/task_list.rb` | `class Tasklist` |
| `app/models/report/monthly.rb` | `class MonthlyReport` |
| `app/controllers/api/tasks_controller.rb` | `class TasksController` |
| `app/models/html_parser.rb` | `class HTMLParser` |

最後の 1 つは、クラスの名前を変えずに直す方法もあります。`config/initializers/inflections.rb` を調べてください。

### 24-6 ★★★ 1 ファイルの Rails

`rails new` を使わず、1 つの `.ru` ファイルだけで動く Rails アプリを書いてください。

```text
$ curl http://localhost:9292/hello/yamada
こんにちは、yamadaさん
```

使うのは `require "action_controller/railtie"` と `Rails::Application` です。動かしながら、何を書かないと動かないのかを 1 つずつ確かめてください。Rails が、大きな 1 つの魔法ではなく、組み合わせた部品だと分かります。

**使い方のまとめ**

足りないと言われたら、次の中から探してください。

- `config.load_defaults 8.1`：その版の、ふつうの設定をまとめて使う
- `config.eager_load = false`：起動のときに、全部のクラスを読んでおくかどうか
- `config.secret_key_base = SecureRandom.hex(64)`：Cookie の署名などに使う、秘密の値。練習なので、起動のたびに作ってよい
- `config.logger = ActiveSupport::Logger.new($stdout)`：ログの行き先
- `routes.append do … end`：`config/routes.rb` の代わりに、ここへルートを書く
- `アプリのクラス.initialize!`：設定を読み終えて、使える状態にする

---

[前へ：第5部 Rails](README.md) ｜ [目次](../README.md) ｜ [次へ：第25章 ルーティングとコントローラ](ch25-routing-controllers.md)
