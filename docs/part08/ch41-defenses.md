# 第 41 章　守りの仕組み：1 枚破られても、次で止める

## この章のゴール

- 主なセキュリティヘッダーの役割を言い、CSP を入れられる
- サーバーが何台に増えても、正しく回数を制限できる
- 秘密情報をコードから分け、漏れたときの手順を言える
- 誰が何をしたかの記録を、安全に残せる
- 失敗したときに、止めるか通すかを決められる

## iOS の視点

iOS のアプリは、サンドボックス、権限の確認、App Transport Security、コード署名と、何枚もの壁に守られています。1 つのアプリに穴があっても、ほかのアプリのデータまでは届きません。

Web のアプリでは、その壁を自分で立てます。前の章で直したのは、自分のコードの穴でした。この章では、**穴が残っていても、被害を小さくする仕組み**を足します。

![入口、誰か・してよいか、中身の扱い、出口、土台の 5 段で守る](../images/part08-1.png)

## ヘッダーで、ブラウザに頼む

いまのアプリが返すヘッダーを見てみます。

```text
$ curl -sI http://localhost:3000/session/new
x-frame-options: SAMEORIGIN
x-content-type-options: nosniff
referrer-policy: strict-origin-when-cross-origin
```

Rails が、はじめから付けています。

- `X-Frame-Options`：よそのサイトの枠の中に、自分の画面を表示させない。透明にして重ね、気づかないうちに押させる手口を防ぐ
- `X-Content-Type-Options`：中身を見て種類を当て推量しない。画像のふりをした JavaScript を、動かさない
- `Referrer-Policy`：よそのサイトへ移るとき、URL の細かい部分を伝えない
- `Strict-Transport-Security`：次から必ず HTTPS でつなぐ。本番で `config.force_ssl = true` にすると付く（第 50 章）

### CSP：動かしてよいものを、宣言する

いちばん強力なのが、`Content-Security-Policy` です。「このページで動かしてよいのは、この JavaScript だけ」とブラウザに伝えます。XSS の穴が残っていても、仕込まれたほうは動きません。

```ruby
# config/initializers/content_security_policy.rb
# このページが読み込んでよいもの、送ってよい先を、ブラウザに伝える
Rails.application.configure do
  config.content_security_policy do |policy|
    policy.default_src :self
    policy.script_src  :self
    policy.style_src   :self
    policy.img_src     :self, :data
    policy.object_src  :none
    policy.base_uri    :none
    policy.frame_ancestors :none
    # Google でログインするときは、送信した先から、相手のサイトへ移る
    policy.form_action :self, ENV.fetch("GOOGLE_ISSUER", "https://accounts.google.com")
  end

  # 自分で書いた <script> だけに付ける、合い言葉。Turbo で移っても変わらないように、セッションに置く
  config.content_security_policy_nonce_generator = ->(request) { request.session[:csp_nonce] ||= SecureRandom.base64(16) }
  config.content_security_policy_nonce_directives = %w[script-src style-src]
end
```

- `:self` は、自分のサイトにあるファイルだけ、という意味です
- HTML の中に直接書いた `<script>` は、合い言葉（nonce）が付いたものだけが動きます。Rails の `javascript_importmap_tags` は、自動で付けます
- `form_action` は、フォームの送り先です。前に作った「Google でログイン」が止まらないように、相手も入れます

雛形のファイルには、合い言葉として `request.session.id` を使う例が書いてあります。試したところ、**初めて来た人の最初の画面だけ、JavaScript が動きませんでした。** その時点では、まだセッションの番号がないからです。自分で作った値をセッションに入れれば、最初から動きます。こういうことは、ブラウザで新しいウィンドウを開いて確かめないと、気づけません。

動いているサービスに足すときは、先に「知らせるだけ」にします。

```ruby
config.content_security_policy_report_only = true
```

1〜2 週間、違反の知らせを集め（演習 41-3）、直してから本番にします。

効いているかは、開発者ツールのコンソールで試せます。

```js
document.body.insertAdjacentHTML("beforeend", '<img src=x onerror="alert(1)">')
```

`Executing inline event handler violates the following Content Security Policy directive…` と出て、何も起きなければ合格です。

## 回数を数える

第 37 章で、ログインに `rate_limit to: 10` と書きました。数はキャッシュに置かれます。では、**そのキャッシュは、どこにありますか。**

サーバーのプロセスを 2 つにして、続けて 40 回、間違ったパスワードを送ってみました。

| 数を置く場所 | 通った回数 |
| --- | --- |
| それぞれのプロセスのメモリー（`:memory_store`） | 20 回 |
| みんなで使う場所（`:redis_cache_store`） | 10 回 |

メモリーに置くと、プロセスがそれぞれ 10 回まで通します。10 個に増やせば、100 回です。**数は、共有の場所で数えます。**

Rails 8 の新しいアプリは、本番で Solid Cache を使います。キャッシュをデータベースに置くので、何台に増えても同じ数を見ます。大量のアクセスを受けるなら、Redis に替えます。

```ruby
# config/environments/production.rb
config.cache_store = :solid_cache_store
```

### 何ごとに数えるか

| 数える単位 | 防げること | 気をつけること |
| --- | --- | --- |
| IP アドレス | 1 か所からの大量の試し | 会社や学校では、大勢が同じアドレスを使う |
| アカウント | 1 人をねらった試し | わざと失敗して、本人を締め出せる |
| トークン | 1 つのアプリの使いすぎ | ログインの前には使えない |

1 つでは足りません。盗んだ一覧を使う攻撃は、何千ものアドレスから、1 人に 1 回ずつ試します。IP ごとの制限と、アカウントごとの制限を組み合わせます（演習 41-4）。

断るときは、429 と `Retry-After` を返します（第 36 章）。入口の nginx や CDN でも、もっと手前で止められます。

## 秘密を、コードから分ける

秘密とは、漏れると誰かがあなたのふりをできるものです。データベースのパスワード、Google の `client_secret`、APNs の鍵、そして `secret_key_base` です。

| 置き場所 | 向いている場面 |
| --- | --- |
| 環境変数 | 本番の機械やコンテナに渡す。どの言語でも同じ |
| `config/credentials.yml.enc` | 暗号化して Git に入れる。鍵の `config/master.key` だけは入れない |
| クラウドの秘密の保管庫 | 人数や秘密が増えたとき。誰がいつ読んだかも残る |

`bin/rails credentials:edit` で中身を書き、`Rails.application.credentials.dig(:google, :client_secret)` で読みます。どれを使うにしても、決まりは同じです。

- **開発用と本番用で、別の値にする。** 開発用が漏れても、本番は無事
- **ないときは、起動しない。** `ENV["X"]` ではなく `ENV.fetch("X")` と書けば、入れ忘れにすぐ気づく
- **ログに出さない。** `config/initializers/filter_parameter_logging.rb` に、隠す名前を足す

### 漏れたら

秘密を書いたファイルを、うっかり公開のリポジトリに入れてしまったとします。すぐに消して、もう一度コミットしても、**履歴には残っています**。公開の場所には、秘密を探して回るプログラムが、いつも動いています。

消すより先に、**使えなくする**。これだけは覚えておいてください。細かい順番は、演習 41-2 で考えます。

`secret_key_base` は、Cookie や再設定のリンクの署名に使う鍵です。替えると、全員がログアウトします。それでも、漏れたと思ったら替えます。

## 記録を残す

「知らない人がメンバーに入っている。誰が入れたの？」と聞かれたとき、答えられますか。

アプリのログとは別に、**監査ログ**を残します。人の操作のうち、あとで問題になりうるものだけを、表に書きます。

```ruby
# db/migrate/20261215100000_create_audit_events.rb
class CreateAuditEvents < ActiveRecord::Migration[8.1]
  def change
    create_table :audit_events do |t|
      t.string :action, null: false
      # 人やプロジェクトが消えても、記録は残す
      t.references :user, foreign_key: { on_delete: :nullify }
      t.references :project, foreign_key: { on_delete: :nullify }
      t.jsonb :details, null: false, default: {}
      t.string :ip_address
      t.datetime :created_at, null: false
    end
  end
end
```

```ruby
# app/models/audit_event.rb
# あとから「誰が、いつ、何をしたか」をたどるための記録。足すだけで、変えない
class AuditEvent < ApplicationRecord
  belongs_to :user, optional: true
  belongs_to :project, optional: true

  validates :action, presence: true

  # details には、あとで人が読んで分かる言葉を入れる。パスワードやトークンは、決して入れない
  def self.record(action, user: Current.user, project: nil, **details)
    create!(action: action, user: user, project: project, details: details, ip_address: Current.ip_address)
  end

  def readonly? = persisted?
end
```

`Current` に `ip_address` を足し、リクエストの始めに入れておきます。

```ruby
# 役割を変えたとき（MembershipsController）
AuditEvent.record("membership.role_changed", project: @project,
  member: @membership.user.name, from: from, to: role)
```

```ruby
# app/controllers/projects_controller.rb（一部）
def destroy
  # 消したのに記録がない、記録があるのに消えていない、をなくす
  Project.transaction do
    AuditEvent.record("project.destroyed", project: @project, name: @project.name)
    @project.destroy!
  end
  redirect_to projects_url, notice: t("notices.destroyed", name: @project.name), status: :see_other
end
```

- **変える仕事と、記録を、同じトランザクションに入れる。** 片方だけが残ると、記録を信じられなくなります
- **人が読んで分かる値を残す。** 番号だけだと、相手が消えたあとに意味が分かりません
- **秘密を入れない。** 失敗したログインの、打ち込まれたパスワードも残してはいけません。隣のサービスのパスワードかもしれないからです
- **足すだけにする。** `readonly?` は、うっかりを防ぐだけです。本気で守るなら、アプリが使うデータベースの利用者から、この表の `UPDATE` と `DELETE` の権限を外します

```ruby
# test/integration/audit_test.rb
require "test_helper"

class AuditTest < ActionDispatch::IntegrationTest
  test "ログインの成功と失敗が、どこから来たかと一緒に残る" do
    post session_url, params: { session: { email: "yamada@example.com", password: "chigau-pasuwaado" } }, env: { "REMOTE_ADDR" => "203.0.113.9" }
    sign_in_as users(:yamada)
    failed, created = AuditEvent.order(:id).last(2)
    assert_equal ["session.failed", nil, "203.0.113.9", "yamada@example.com"],
      [failed.action, failed.user, failed.ip_address, failed.details["email"]]
    assert_equal ["session.created", users(:yamada)], [created.action, created.user]
  end

  test "役割を変えると、前と後が残る。失敗した変更は残らない" do
    sign_in_as users(:yamada)
    assert_difference -> { AuditEvent.where(action: "membership.role_changed").count }, 1 do
      patch project_membership_url(projects(:home), memberships(:home_sato)), params: { membership: { role: "viewer" } }
      patch project_membership_url(projects(:home), memberships(:home_sato)), params: { membership: { role: "king" } }
    end
    assert_equal({ "member" => "佐藤", "from" => "member", "to" => "viewer" }, AuditEvent.last.details)
  end

  test "プロジェクトを消しても、消した記録は残る" do
    sign_in_as users(:yamada)
    delete project_url(projects(:home))
    event = AuditEvent.last
    assert_equal ["project.destroyed", nil, "家のこと"], [event.action, event.project, event.details["name"]]
  end

  test "書いた記録は、変えられない。秘密は入っていない" do
    sign_in_as users(:yamada)
    event = AuditEvent.last
    assert_raises(ActiveRecord::ReadOnlyRecord) { event.update!(action: "nakatta-koto") }
    assert_raises(ActiveRecord::ReadOnlyRecord) { event.destroy! }
    assert_not_includes AuditEvent.pluck(:details).to_s, SignInHelper::PASSWORD
  end
end
```

記録するのは、ログインの成功と失敗、パスワードの変更、権限の変更、招待、削除、まとめての書き出しです。**見ない記録は、ないのと同じです。** 「1 時間に失敗が 100 回」のように、知らせる条件も決めておきます（第 51 章）。

## 失敗したとき、どちらに倒すか

守りの仕組みそのものが、壊れることもあります。そのとき、止めますか、通しますか。

- 権限を調べられなかった → **止める**
- 漏れたパスワードの一覧に、つながらない → 通す（演習 37-5）
- 回数を数える場所が、止まっている → 決めておく。ログインだけは止める、という手もある
- 監査ログを書けなかった → 権限の変更なら **止める**

迷ったら、止めます。通すと決めた所には、理由をコメントに書き、記録を残してください。

## まとめ

- ヘッダーは、ブラウザに頼む守り。CSP は、知らせるだけの状態から始める
- 回数は、全部のプロセスが見る場所で数える
- 秘密はコードに書かない。漏れたら、消すより先に使えなくする
- 監査ログには、誰が・何を・前と後を残す。秘密は残さない
- 失敗したときの倒れ方を、前もって決めておく

## 演習課題

### 41-1 ★ ヘッダーを読む

`curl -sI` で、よく使うサイトを 3 つ調べ、自分のアプリと比べてください。

1. `strict-transport-security` の秒数は、何日分ですか
2. `content-security-policy` に、`unsafe-inline` はありますか。あると、何が弱くなりますか
3. Rails の `x-xss-protection` は、なぜ `0` なのでしょうか。調べてください

### 41-2 ★ 秘密が漏れた

Google の `client_secret` を書いたファイルを、公開リポジトリに push しました。5 分後に気づきました。次を、する順番に並べ、理由も書いてください。

- あ. リポジトリの履歴から消す
- い. 新しい `client_secret` を発行し、本番に入れる
- う. 古い `client_secret` を無効にする
- え. 監査ログと、Google の側の記録で、使われた形跡を調べる
- お. チームに知らせる
- か. 同じことが起きない仕組みを入れる

### 41-3 ★★ 違反の知らせを受け取る

CSP に `policy.report_uri "/csp_reports"` と書くと、ブラウザは、止めたものを JSON で知らせてきます。受け取って、ログに 1 行で残してください。

```ruby
# test/integration/csp_reports_test.rb
require "test_helper"

class CspReportsTest < ActionDispatch::IntegrationTest
  test "知らせを受け取る。ログインは要らない" do
    report({ "csp-report" => { "document-uri" => "https://tasks.example.com/", "blocked-uri" => "inline" } }.to_json)
    assert_response :no_content
  end

  test "おかしなもの、大きすぎるものでも落ちない" do
    ["", "{", "[]", "1", "{}", %({"csp-report":1})].each do |body|
      report(body)
      assert_response :bad_request, body
    end
    report("a" * 20_000)
    assert_response :content_too_large
  end

  test "ログには、必要な項目だけを、1 行で残す。URL の ? から後ろは残さない" do
    text = CspReport.new({ "csp-report" => {
      "document-uri" => "https://tasks.example.com/password/edit?token=himitsu", "effective-directive" => "script-src",
      "blocked-uri" => "https://evil.example/a.js\nnise no gyou", "script-sample" => "cookie"
    } }.to_json).to_s
    assert_equal "document-uri=https://tasks.example.com/password/edit effective-directive=script-src " \
                 "blocked-uri=https://evil.example/a.js nise no gyou", text
  end

  private

  def report(body) = post("/csp_reports", params: body, headers: { "Content-Type" => "application/csp-report" })
end
```

この入口には、誰でも、何でも送れます。何に気をつけますか。

**使い方のまとめ**

- `request.content_length`：届いた本文のバイト数。読む前に分かる
- `request.body.read(10_000)`：多くても 1 万バイトだけ読む
- `{ a: 1, b: 2 }.slice(:a)` → `{a: 1}`：使う項目だけを残す

### 41-4 ★★ 1 人をねらう攻撃を止める

同じアカウントで 5 回続けて失敗したら、15 分のあいだ断る `LoginThrottle` を書き、ログインに組み込んでください。

```ruby
# test/models/login_throttle_test.rb
require "test_helper"

class LoginThrottleTest < ActiveSupport::TestCase
  setup { @store = ActiveSupport::Cache::MemoryStore.new }

  test "5 回失敗すると、15 分だけ断る" do
    4.times { throttle.failed }
    assert_not throttle.blocked?
    throttle.failed
    assert throttle.blocked?
    travel 16.minutes
    assert_not throttle.blocked?
  end

  test "成功したら、数え直す" do
    4.times { throttle.failed }
    throttle.succeeded
    4.times { throttle.failed }
    assert_not throttle.blocked?
  end

  test "アカウントごとに数える。大文字と空白の違いは、同じとみなす" do
    5.times { throttle(" Yamada@Example.com ").failed }
    assert throttle("yamada@example.com").blocked?
    assert_not throttle("sato@example.com").blocked?
  end

  test "アドレスを、キャッシュに書き残さない" do
    throttle.failed
    assert_not_includes @store.instance_variable_get(:@data).keys.join, "yamada"
  end

  private

  def throttle(email = "yamada@example.com") = LoginThrottle.new(email, store: @store)
end
```

攻撃する人がわざと失敗すると、本人もログインできなくなります。どうやって助けますか。

**使い方のまとめ**

- `store.increment(key, 1, expires_in: 15.minutes)`：数を 1 増やす。なければ 1 から始め、15 分たつと消える
- `store.read(key, raw: true).to_i`：`increment` で数えた値を読む
- `store.delete(key)`：消す。ここの `store` は、`Rails.cache` と同じもの

### 41-5 ★★ 記録を見せる

プロジェクトを管理している人に、そのプロジェクトの記録を見せる画面を作ってください。`membership.role_changed` は、「佐藤さんの役割を「書ける」から「見るだけ」に変えた」のように、文で見せます。

```ruby
# test/integration/audit_events_test.rb
require "test_helper"

class AuditEventsTest < ActionDispatch::IntegrationTest
  setup do
    AuditEvent.record("membership.role_changed", user: users(:yamada), project: projects(:home), member: "<b>佐藤</b>", from: "member", to: "viewer")
    AuditEvent.record("membership.removed", user: users(:yamada), project: projects(:work), member: "仕事の人", role: "member")
  end

  test "管理している人だけが、そのプロジェクトの記録を読める" do
    statuses = %i[tanaka suzuki sato yamada].map do |person|
      sign_in_as users(person)
      get project_audit_events_url(projects(:home))
      response.status
    end
    assert_equal [404, 403, 403, 200], statuses
    assert_dom "tbody tr", 1
    assert_dom "tbody td", "<b>佐藤</b>さんの役割を「書ける」から「見るだけ」に変えた"
    assert_dom "tbody b", false
  end

  test "知らない種類の記録も、消えずに見える" do
    AuditEvent.record("something.new", user: users(:yamada), project: projects(:home))
    sign_in_as users(:yamada)
    get project_audit_events_url(projects(:home))
    assert_dom "tbody td", "something.new"
  end
end
```

**使い方のまとめ**

- `I18n.t("membership.role_changed", scope: :audit, member: "佐藤", default: "…")`：`ja.yml` の `audit.membership.role_changed` の文を取り出し、`%{member}` に値を入れる。なければ `default` を返す

### 41-6 ★★★ 6 桁の数字

認証アプリに出る、30 秒ごとに変わる 6 桁の数字を、自分で作って確かめてください。サーバーと端末が同じ合い言葉を持ち、時刻に署名して、そこから 6 桁を取り出しています。計算の手順は [RFC 4226](https://www.rfc-editor.org/rfc/rfc4226) の 5.3 と [RFC 6238](https://www.rfc-editor.org/rfc/rfc6238) の 4 にあります。

```ruby
# ch41/totp_test.rb
require "minitest/autorun"
require_relative "totp"

class TotpTest < Minitest::Test
  # RFC 6238 の例の合い言葉「12345678901234567890」を、Base32 で書いたもの
  SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"
  NOW = Time.at(1_111_111_109)

  def setup = @totp = Totp.new(SECRET)

  def test_標準の例と同じ数字になる
    { 59 => "287082", 1_111_111_109 => "081804", 1_234_567_890 => "005924", 20_000_000_000 => "353130" }.each do |time, code|
      assert_equal code, @totp.at(Time.at(time))
    end
  end

  def test_正しければ_その_30_秒の番号を返す
    assert_equal 1_111_111_109 / 30, @totp.verify("081804", now: NOW)
    assert_equal 1_111_111_109 / 30, @totp.verify(" 081 804 ", now: NOW)
  end

  def test_時計が_30_秒ずれていても通る_90_秒ずれたら通らない
    assert @totp.verify(@totp.at(NOW - 30), now: NOW)
    assert @totp.verify(@totp.at(NOW + 30), now: NOW)
    refute @totp.verify(@totp.at(NOW - 90), now: NOW)
  end

  def test_一度使った数字は_使えない
    used = @totp.verify("081804", now: NOW)
    refute @totp.verify("081804", now: NOW + 5, after: used)
    assert @totp.verify(@totp.at(NOW + 30), now: NOW + 30, after: used)
  end

  def test_おかしな入力は通らない
    [nil, "", "81804", "0818041", "０８１８０４", "abcdef"].each { |code| refute @totp.verify(code, now: NOW), code.inspect }
  end

  def test_新しい合い言葉は_毎回違い_認証アプリに渡す_URL_を作れる
    refute_equal Totp.generate_secret, Totp.generate_secret
    assert_match(/\A[A-Z2-7]{32}\z/, Totp.generate_secret)
    assert_equal "otpauth://totp/%E3%82%BF%E3%82%B9%E3%82%AF:yamada%40example.com?secret=#{SECRET}&issuer=%E3%82%BF%E3%82%B9%E3%82%AF",
      @totp.url(issuer: "タスク", account: "yamada@example.com")
  end
end
```

合格したら、本物の認証アプリに登録し、同じ数字が出ることを見てください。

**使い方のまとめ**

計算の手順は、次のとおりです。

1. 合い言葉を Base32 から戻す。`A`〜`Z` と `2`〜`7` が 0〜31 にあたり、1 文字が 5 ビットになる
2. 時刻（秒）を 30 で割った商を、8 バイトの整数にする
3. 2 を 1 の鍵で署名する（HMAC-SHA1）。20 バイトになる
4. 最後のバイトの下の 4 ビットを位置とみなし、そこから 4 バイトを整数で読む。いちばん上の 1 ビットは捨てる
5. 100 万で割った余りが、6 桁の数字。足りなければ、左を 0 で埋める

- `5.to_s(2).rjust(5, "0")` → `"00101"`：2 進の文字にして、左を 0 で埋める
- `["0100000101000010"].pack("B*")` → `"AB"`：0 と 1 の文字を、8 ビットずつバイトにする
- `[1].pack("Q>")` → `"\x00\x00\x00\x00\x00\x00\x00\x01"`：8 バイトの整数にする
- `OpenSSL::HMAC.digest("SHA1", key, data)`：署名する
- `"AB".each_char.to_a` → `["A", "B"]`：1 文字ずつ

---

[前へ：第40章 代表的な脆弱性](ch40-vulnerabilities.md) ｜ [目次](../README.md) ｜ [次へ：第42章 依存パッケージと診断](ch42-dependencies.md)
