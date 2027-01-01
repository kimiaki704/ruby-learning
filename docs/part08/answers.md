# 第 8 部　解答と解説

先に自分の答えを書いてから読んでください。コードの解答は一例です。動きが仕様どおりなら、書き方が違っていても正解です。

## 第 40 章

### 40-1 の解答

|  | 起きること | 直し方 |
| --- | --- | --- |
| 1 | SQL の一部を、利用者が決められる | 表から選ぶ（40-4） |
| 2 | よそのサイトへ送られる。偽のログイン画面に使われる（オープンリダイレクト） | `allow_other_host: true` を外し、`url_from(params[:return_to])` で確かめる |
| 3 | `../` で、決めた場所の外のファイルが読まれる | 番号で探す。名前なら 40-3 のように確かめる |
| 4 | ファイル名の `;` から後ろが、コマンドとして動く | 引数を分けて渡す。場所は、自分で付けた名前にする |
| 5 | リンクを開くだけで、タスクが終わる（CSRF）。先読みでも動く | `POST` にする |
| 6 | サーバーが、内側の番地へ取りに行かされる（SSRF） | 40-6 の `SafeFetch` を通す |
| 7 | メモに書かれた JavaScript が、見た人の画面で動く（XSS） | `raw` を外す。改行を残したいなら `simple_format h(@task.notes)` |
| 8 | `javascript:` で始まる URL を押すと、JavaScript が動く | 保存するときに `http` と `https` だけにする |

1 について、いまの Rails は、列の名前に見えない文字を例外で止めます。それでも `password_digest` のような、**見せていない列で並べ替えられます。** 並び方から中身を少しずつ当てる手口があるので、やはり表から選びます。

2 の `url_from` は、自分のサイトの URL だけを返し、よそなら `nil` を返します。

### 40-2 の解答

1. **失敗する。** Cookie が付かないので、ログインしていない人の送信になる。印もない
2. **成功する。** `Lax` は、リンクで画面を移る `GET` には Cookie を付ける。`GET` には印の検査もない
3. **失敗する。** `Authorization` ヘッダーは、ブラウザが勝手には付けない。よそのサイトの JavaScript が付けようとしても、前もっての確認（第 33 章のプリフライト）で止まる
4. **成功する。** 守りが 1 枚も残っていない
5. **印がなければ、成功する。** 攻撃する人は、自分のアカウントで利用者をログインさせる。気づかずに書き込んだ内容が、相手のアカウントにたまる。ログインの前でも、フォームの印は必要

### 40-3 の解答

```ruby
# ch40/safe_path.rb　決めたフォルダーの中のファイルだけを返す
require "fileutils"

class SafePath
  class Refused < StandardError; end

  def initialize(root) = @root = File.realpath(root)

  def call(name)
    # .. も、シンボリックリンクも、たどり終えた形にする
    path = File.realpath(name, @root)
    raise Refused, name unless path.start_with?("#{@root}/") && File.file?(path)

    path
  rescue SystemCallError, ArgumentError
    raise Refused, name
  end
end
```

`File.realpath` は、`..` とシンボリックリンクを全部たどり、本当の場所を返します。比べるのは、たどり終えたあとです。最後に `/` を足してから比べるので、隣の `public-old` は通りません。

### 40-4 の解答

```ruby
# app/models/task/sortable.rb
# 並べ替え。利用者の文字は、この表を引くためだけに使う。SQL には決して混ぜない
module Task::Sortable
  extend ActiveSupport::Concern

  SORTS = {
    "newest" => { created_at: :desc, id: :desc },
    "title" => { title: :asc, id: :asc },
    "updated" => { updated_at: :desc, id: :desc }
  }.freeze

  included do
    scope :sorted_by, ->(name) { SORTS.key?(name) ? order(SORTS[name]) : for_list }
  end
end
```

```ruby
# app/models/task.rb に足す
include Sortable
```

```ruby
# app/controllers/projects_controller.rb の show
@tasks = @project.tasks.filter_by(**@filter).includes(:assignee, :labels).sorted_by(params[:sort])
```

絞り込みの欄には、次を足します。

```erb
<%= form.label :sort, "並び順" %>
<%= form.select :sort,
      options_for_select({ "新しい順" => "newest", "題名順" => "title", "変えた順" => "updated" }, params[:sort]),
      include_blank: "締め切り順" %>
```

利用者の文字は、表を引く鍵としてだけ使っています。知らない名前なら、いつもの順番になります。どの並びにも `id` を足したのは、同じ値が並んだとき、開くたびに順番が変わらないようにするためです。

### 40-5 の解答

```ruby
# test/integration/nasty_input_test.rb
require "test_helper"

# いやな入力を、文字を受け取る全部の入口に流す。落ちず（500 にならず）、画面には文字のまま出る
class NastyInputTest < ActionDispatch::IntegrationTest
  NASTY = {
    "タグ" => %(<img src=x onerror="alert(1)">),
    "引用符" => %('"`;--),
    "SQL の記号" => "%' OR 1=1 --",
    "NUL" => "牛乳\u0000",
    "壊れた文字" => "\xE3\x81",
    "向きを変える文字" => "\u202Egnp.exe",
    "絵文字" => "👨‍👩‍👧" * 40,
    "長すぎる" => "あ" * 100_000,
    "巨大な数" => "99999999999999999999",
    "テンプレート" => "<%= 7 * 7 %>\#{7 * 7}{{7*7}}"
  }.freeze

  setup do
    sign_in_as users(:yamada)
    @home = projects(:home)
    @milk = tasks(:milk)
  end

  NASTY.each do |name, text|
    test "#{name}を、どこに入れても落ちない" do
      requests(text).each do |label, action|
        action.call
        assert_operator response.status, :<, 500, "#{label} が #{response.status}"
      rescue => error
        flunk "#{label}: #{error.class} #{error.message[0, 150].inspect}"
      end
      [root_url, project_url(@home), task_url(@milk)].each do |url|
        get url
        assert_response :success
        assert_empty css_select("img[src=x]"), url
      end
    end
  end

  private

  # 壊れた文字は to_json にできないので、JSON の文を自分で組み立てる
  def raw_json(text)
    %({"title":"#{text.b.gsub(/["\\\0]/n) { |char| format("\\u%04x", char.ord) }}"})
  end

  def requests(text)
    login = { session: { email: users(:yamada).email, password: SignInHelper::PASSWORD } }
    json = { "Authorization" => "Bearer #{users(:yamada).sessions.issue_token}" }
    {
      "題名" => -> { post project_tasks_url(@home), params: { task: { title: text } } },
      "参考の URL" => -> { patch task_url(@milk), params: { task: { reference_url: text } } },
      "メモ" => -> { patch task_url(@milk), params: { task: { notes: text } } },
      "締め切り" => -> { patch task_url(@milk), params: { task: { due_on: text } } },
      "担当" => -> { patch task_url(@milk), params: { task: { assignee_id: text } } },
      "ラベル" => -> { patch task_url(@milk), params: { task: { label_names: text } } },
      "状態" => -> { patch task_url(@milk), params: { task: { status: text } } },
      "コメント" => -> { post task_comments_url(@milk), params: { comment: { body: text } } },
      "絞り込み" => -> { get project_url(@home), params: { q: text, status: text, assignee: text, label: text } },
      "番号" => -> { get "/tasks/#{ERB::Util.url_encode(text)}" },
      "プロジェクト" => -> { post projects_url, params: { project_draft: { name: text, task_titles: text } } },
      "ログイン" => -> { post session_url, params: { session: { email: text, password: text } } },
      "端末の名前" => -> { post session_url, params: login, headers: { "User-Agent" => text.b.delete("\r\n\0") } },
      "登録" => -> { post users_url, params: { user: { name: text, email: text, password: text } } },
      "招待" => -> { get "/invitations/#{ERB::Util.url_encode(text)}" },
      "再設定" => -> { get "/password/edit", params: { token: text } },
      "API の題名" => -> { post api_v1_project_tasks_url(@home), params: raw_json(text), headers: json.merge("Content-Type" => "application/json") },
      "API の検索" => -> { get api_v1_project_tasks_url(@home), params: { cursor: text, limit: text, status: text }, headers: json },
      "API のキー" => -> { post api_v1_project_tasks_url(@home), params: { title: "a" }, headers: json.merge("Idempotency-Key" => text.b.delete("\r\n\0")), as: :json },
      "API の版" => -> { get api_v1_projects_url, headers: json.merge("X-App-Version" => text.b.delete("\r\n\0")) }
    }
  end
end
```

見つかった 4 つは、次のとおりです。

**1 つ目：NUL。** `"牛乳\u0000"` を題名にすると、PostgreSQL が受け取れず、500 になりました。入口の全部で断ります。`ApplicationController` と API の `BaseController` の両方で `include CleanInput` と書きます。

```ruby
# app/controllers/concerns/clean_input.rb
# PostgreSQL の文字列には、NUL（"\u0000"）を入れられない。読み取れない入力として、入口で断る
module CleanInput
  extend ActiveSupport::Concern

  included { before_action :reject_null_bytes }

  private

  def reject_null_bytes
    raise ActionController::BadRequest, "NUL が含まれています" if null_byte?(params.to_unsafe_h)
  end

  def null_byte?(value)
    case value
    when String then value.include?("\0")
    when Array then value.any? { |item| null_byte?(item) }
    when Hash then value.any? { |name, item| null_byte?(name) || null_byte?(item) }
    else false
    end
  end
end
```

**2 つ目と 3 つ目：`Idempotency-Key`。** 長すぎるキーは、PostgreSQL の索引に入りきりません。壊れた文字のキーは、保存で失敗します。ヘッダーも、利用者の入力です。使ってよい文字と長さを、先に決めました。

```ruby
# app/controllers/concerns/idempotent_requests.rb（一部）
def once(&)
  key = request.headers["Idempotency-Key"].presence or return yield
  raise ActionController::BadRequest, "使えない Idempotency-Key です" unless key.match?(/\A[!-~]{1,255}\z/)

  record = IdempotencyKey.once(Current.user, key, fingerprint) do
    yield
    [response.status, response.body]
  end
  return if performed?

  response.set_header("Idempotent-Replayed", "true")
  render json: record.response_body, status: record.response_status
end
```

**4 つ目：`User-Agent`。** ログインのときに保存していたので、壊れた文字を送ると、ログインできませんでした。こちらは断る理由がないので、直して保存します。

```ruby
# app/models/session.rb（一部）
# ヘッダーは、相手が好きに書ける。壊れた文字を直し、長さも切る
normalizes :user_agent, with: ->(text) { text.dup.force_encoding(Encoding::UTF_8).scrub("?").first(255) }
```

断るか、直すかは、**本人の意図が残るか**で決めます。端末の名前は飾りなので、直しても困りません。タスクの題名を勝手に直すと、書いた人の言葉が変わってしまいます。

### 40-6 の解答

```ruby
# app/models/safe_fetch.rb
require "net/http"

# 利用者が決めた URL を、サーバーから取りに行く。行ってよいのは、外の番地だけ
class SafeFetch
  class Refused < StandardError; end

  PORTS = [80, 443].freeze
  MAX_REDIRECTS = 3
  MAX_BYTES = 200_000

  def initialize(addresses: PublicAddress, ports: PORTS)
    @addresses = addresses
    @ports = ports
  end

  def html(url)
    uri = parse(url)
    (MAX_REDIRECTS + 1).times do
      response, body = request(uri)
      if response.is_a?(Net::HTTPSuccess) && response.content_type == "text/html"
        return to_utf8(body, response.type_params["charset"])
      end

      raise Refused, "HTML ではありません（#{response.code}）" unless response.is_a?(Net::HTTPRedirection)

      # 転送先も、はじめから確かめ直す
      uri = parse(URI.join(uri, response["location"].to_s).to_s)
    end
    raise Refused, "転送が多すぎます"
  rescue SocketError, SystemCallError, Timeout::Error, OpenSSL::SSL::SSLError, Net::ProtocolError, URI::Error => error
    raise Refused, error.class.name
  end

  private

  def parse(url)
    uri = URI.parse(url)
    raise Refused, "http か https だけです" unless uri.is_a?(URI::HTTP) && uri.host.present?
    raise Refused, "使えないポートです" unless @ports.include?(uri.port)

    uri
  end

  # 名前を調べるのは 1 回だけ。調べた番地へ、そのままつなぐ
  def resolve(host)
    found = Addrinfo.getaddrinfo(host, nil, nil, :STREAM).map(&:ip_address)
    raise Refused, "外の番地ではありません" unless found.any? && found.all? { |ip| @addresses.include?(ip) }

    found.first
  end

  # 文字の種類は、相手の申告に従う。知らない種類なら UTF-8 とみなす
  def to_utf8(body, charset)
    body.force_encoding(charset || "UTF-8").encode("UTF-8", invalid: :replace, undef: :replace)
  rescue ArgumentError
    body.force_encoding("UTF-8").scrub
  end

  def request(uri)
    # nil: 環境変数のプロキシを使わない
    http = Net::HTTP.new(uri.hostname, uri.port, nil)
    http.ipaddr = resolve(uri.hostname)
    http.use_ssl = uri.scheme == "https"
    http.open_timeout = http.read_timeout = 3
    Timeout.timeout(8) do
      http.start do
        body = +""
        response = http.request_get(uri.request_uri, "User-Agent" => "TaskApp-LinkPreview") do |streaming|
          streaming.read_body { |chunk| (body << chunk).bytesize > MAX_BYTES and raise Refused, "大きすぎます" }
        end
        [response, body]
      end
    end
  end
end
```

```ruby
# app/models/link_preview.rb
# ページの題名。外の人が書いた文字なので、ただの文字として扱う
class LinkPreview
  def initialize(fetch: SafeFetch.new) = @fetch = fetch

  def title(url)
    Nokogiri::HTML5(@fetch.html(url)).at("title")&.text&.delete("\0")&.squish&.truncate(100).presence
  rescue SafeFetch::Refused => error
    Rails.logger.info("題名を取れませんでした: #{error.message}")
    nil
  end
end
```

```ruby
# app/jobs/fetch_reference_title_job.rb
class FetchReferenceTitleJob < ApplicationJob
  def perform(task, url)
    title = LinkPreview.new.title(url)
    # 取りに行っているあいだに、URL が変わっていたら書かない
    Task.where(id: task.id, reference_url: url).update_all(reference_title: title) if title
  end
end
```

- **調べるのは 1 回だけ。** `resolve` で得た番地を `ipaddr=` に渡します。`Net::HTTP` に名前だけを渡すと、もう一度調べに行くので、確かめた番地と違う所につながることがあります
- **`found.all?` で見る。** 1 つの名前に、番地がいくつもあることがあります。1 つでも内側なら断ります
- **`uri.hostname` を使う。** IPv6 の番地は URL では `[::1]` と書きます。`hostname` は、かっこを外して返します
- **大きさは、受け取りながら数える。** `Content-Length` は、相手がうそを書けます
- **書き込むときに、もう一度 URL を見る。** 取りに行っているあいだに、利用者が URL を変えているかもしれません

題名が取れなくても、タスクは困りません。リンクの文字が URL のままになるだけです。**おまけの機能の失敗で、本体を止めない。** これも守りのうちです。

## 第 41 章

### 41-1 の解答

1. `max-age=31536000` は 365 日、`63072000` は 730 日です
2. `unsafe-inline` があると、HTML に直接書いた JavaScript が全部動きます。XSS で仕込まれるのは、まさにその形なので、守りの力がほとんどなくなります。ただし、nonce かハッシュも一緒に書いてあれば、いまのブラウザは `unsafe-inline` を無視します。古いブラウザのために残してあるだけです
3. 昔のブラウザにあった、XSS を見つけて止める機能の設定です。見分け方が甘く、安全なページを壊したり、逆に悪用されたりしました。いまの主なブラウザからは消えています。`0` は「使わないでください」という意味です

### 41-2 の解答例

お → い → う → え → あ → か

1. **お（知らせる）。** ひと言でよいので、すぐに。隠すと、手分けができない
2. **い（新しいものを入れる）** → **う（古いものを無効にする）。** この順番なら、ログインが止まらない。もう悪用されているなら、止まってもよいので、う を先にする
3. **え（調べる）。** いつから、いつまで使えたか。知らない場所からの動きはないか。本当に使われていたら、利用者への知らせも考える
4. **あ（履歴から消す）。** もう使えない文字なので、急がない。公開した瞬間に写しを取られているかもしれず、消しても守りにはならない。履歴の書き換えは、全員の手元に影響するので、相談してから
5. **か（仕組み）。** push の前に秘密を探す道具を入れる。GitHub には、秘密に見える文字の push を止める機能がある。そもそも、ファイルに書かずに済む形にする

順番より大切なのは、**「消した」で終わりにしないこと**です。

### 41-3 の解答

```ruby
# app/models/csp_report.rb
# ブラウザから届いた「読み込みを止めました」という知らせ
class CspReport
  class Invalid < StandardError; end

  KEYS = %w[document-uri effective-directive blocked-uri source-file line-number].freeze

  def initialize(body)
    @report = JSON.parse(body.to_s).fetch("csp-report").slice(*KEYS)
  rescue JSON::ParserError, KeyError, NoMethodError, TypeError
    raise Invalid
  end

  # URL の ? から後ろには、再設定のトークンなどが入っていることがある。残さない
  def to_s
    @report.map { |name, value| "#{name}=#{value.to_s.split("?").first.to_s.squish.truncate(200)}" }.join(" ")
  end
end
```

```ruby
# app/controllers/csp_reports_controller.rb
# 誰でも送れる入口なので、大きさと回数を絞り、データベースには書かない
class CspReportsController < ActionController::API
  MAX_BYTES = 10_000

  rate_limit to: 30, within: 1.minute, with: -> { head :no_content }
  rescue_from(CspReport::Invalid) { head :bad_request }

  def create
    return head(:content_too_large) if request.content_length.to_i > MAX_BYTES

    logger.warn("CSP の違反: #{CspReport.new(request.body.read(MAX_BYTES))}")
    head :no_content
  end
end
```

```ruby
# config/routes.rb に足す
post "csp_reports", to: "csp_reports#create"
```

気をつけたことは、次のとおりです。

- **大きさと回数を絞る。** 大量に送られても、ログのディスクがあふれないように
- **改行を消す。** 残すと、偽の行をログに書き足せる
- **URL の `?` から後ろを捨てる。** 再設定のトークンが入っていることがある
- **データベースには書かない。** 誰でも書ける表は、いくらでも太る
- **断るときも、静かに。** 送ってくるのはブラウザなので、エラーを返しても誰も読まない

始めると、覚えのない違反がたくさん届きます。多くは、利用者のブラウザに入っている拡張機能です。`blocked-uri` と `source-file` を見て、自分のものだけを直します。

### 41-4 の解答

```ruby
# app/models/login_throttle.rb
# 同じアカウントへの失敗が続いたら、しばらく断る。成功したら、数え直す
class LoginThrottle
  LIMIT = 5
  WINDOW = 15.minutes

  def initialize(email, store: Rails.cache)
    # アドレスそのものを、キャッシュに残さない
    @key = "login-failures/#{Digest::SHA256.hexdigest(email.to_s.strip.downcase)}"
    @store = store
  end

  def blocked? = @store.read(@key, raw: true).to_i >= LIMIT
  def failed = @store.increment(@key, 1, expires_in: WINDOW)
  def succeeded = @store.delete(@key)
end
```

```ruby
# app/controllers/sessions_controller.rb（一部）
def create
  email, password = params.expect(session: %i[email password]).to_h.values_at(:email, :password)
  throttle = LoginThrottle.new(email)
  return redirect_to(new_session_path, notice: t("notices.try_later")) if throttle.blocked?

  if (user = User.authenticate_by(email: email.to_s, password: password.to_s))
    throttle.succeeded
    start_new_session_for user
    AuditEvent.record("session.created", via: "web")
    redirect_to after_authentication_url
  else
    throttle.failed
    AuditEvent.record("session.failed", email: email.to_s.first(255), via: "web")
    @user = User.new(email: email)
    @user.errors.add(:base, t("notices.wrong_credentials"))
    render :new, status: :unprocessable_content
  end
end
```

API のログインにも、同じものを入れてください。片方だけだと、もう片方から試されます。

本人を助ける方法は、重ねて使えます。

- **パスワードの再設定は、いつでも使える。** 再設定が終わったら、`succeeded` を呼んで数を消す
- **前にログインしたことのある端末は、別に数える。** ログインに成功したとき、その端末だけの印を長い Cookie に入れておく。攻撃する人は、その印を持っていない
- **長くは止めない。** 15 分でも、総当たりは 1 日に 480 回までになる。15 文字以上のパスワードなら、それで足りる
- **本人に知らせる。** 「続けて失敗しました」とメールする

登録のないアドレスでも、同じように数えて、同じ返事をします。登録のあるアドレスだけ断ると、**誰が使っているか**が分かってしまうからです。

### 41-5 の解答

```ruby
# app/controllers/audit_events_controller.rb
class AuditEventsController < ApplicationController
  def index
    @project = find_project(params.expect(:project_id))
    authorize!(:manage, @project)
    @events = AuditEvent.where(project: @project).includes(:user).order(id: :desc).limit(100)
  end
end
```

```ruby
# app/models/audit_event.rb（一部）
# 訳文にない記録も、消えずに名前のまま見える
def summary
  values = details.symbolize_keys
  %i[from to role].each { |key| values[key] = Membership.human_attribute_name("role.#{values[key]}") if values[key] }
  I18n.t(action, scope: :audit, **values, default: action)
end
```

```erb
<%# app/views/audit_events/index.html.erb %>
<% content_for :title, "#{@project.name}の記録" %>
<nav aria-label="パンくず" class="breadcrumb"><%= link_to @project.name, @project %></nav>
<h1>記録</h1>
<table>
  <thead><tr><th scope="col">日時</th><th scope="col">誰が</th><th scope="col">何をした</th><th scope="col">場所</th></tr></thead>
  <tbody>
    <% @events.each do |event| %>
      <tr>
        <td><%= l event.created_at, format: :short %></td>
        <td><%= event.user&.name || "退会した人" %></td>
        <td><%= event.summary %></td>
        <td><%= event.ip_address %></td>
      </tr>
    <% end %>
  </tbody>
</table>
```

```yaml
# config/locales/ja.yml に足す
ja:
  audit:
    membership:
      role_changed: "%{member}さんの役割を「%{from}」から「%{to}」に変えた"
      removed: "%{member}さん（%{role}）を外した"
    invitation:
      created: "招待の URL を作った（%{role}）"
      accepted: "招待から参加した（%{role}）"
```

`project` で絞っているのが大切なところです。ログインの失敗のような、人についての記録は `project` が空なので、この画面には出ません。

`default: action` があるので、訳文を書き忘れても、記録が消えて見えることはありません。

### 41-6 の解答

```ruby
# ch41/totp.rb　認証アプリの 6 桁の数字（RFC 6238）
require "erb"
require "openssl"
require "securerandom"

class Totp
  STEP = 30  # 秒
  ALPHABET = [*"A".."Z", *"2".."7"].freeze  # Base32

  def self.generate_secret = Array.new(32) { ALPHABET.sample(random: SecureRandom) }.join

  def initialize(secret)
    bits = secret.each_char.map { |char| ALPHABET.index(char).to_s(2).rjust(5, "0") }.join
    @key = [bits[0, bits.size / 8 * 8]].pack("B*")
  end

  def at(time) = code(time.to_i / STEP)

  # 合っていれば、その 30 秒の番号を返す。次からは after に渡し、同じ数字を 2 回使わせない
  def verify(input, now: Time.now, after: 0)
    digits = input.to_s.delete(" ")
    return unless digits.match?(/\A[0-9]{6}\z/)

    current = now.to_i / STEP
    (current - 1..current + 1).find { |step| step > after && OpenSSL.secure_compare(code(step), digits) }
  end

  def url(issuer:, account:)
    issuer, account = [issuer, account].map { |text| ERB::Util.url_encode(text) }
    "otpauth://totp/#{issuer}:#{account}?secret=#{secret}&issuer=#{issuer}"
  end

  private

  # 時刻の番号に署名し、そこから 6 桁を取り出す
  def code(step)
    digest = OpenSSL::HMAC.digest("SHA1", @key, [step].pack("Q>"))
    offset = digest.getbyte(-1) & 0x0F
    number = digest.byteslice(offset, 4).unpack1("N") & 0x7FFFFFFF
    (number % 1_000_000).to_s.rjust(6, "0")
  end

  def secret = [@key].pack("a*").unpack1("B*").scan(/.{5}/).map { |five| ALPHABET[five.to_i(2)] }.join
end
```

- 時刻の番号は、秒を 30 で割ったものです。端末の時計は少しずれるので、前後 1 つずつも受け付けます
- **使った番号を覚えておき、同じ数字を 2 回使わせません。** 肩ごしにのぞいた人が、30 秒以内に使うのを防ぎます
- 比べるときは `secure_compare` です。`==` は、違いが見つかった所で終わるので、かかった時間から中身を当てられることがあります

ログインに組み込むなら、あと 3 つ要ります。

1. 合い言葉は、`encrypts :otp_secret` で暗号化して保存する。ハッシュにはできない。計算に、元の値が要るため
2. 6 桁は 100 万通りしかない。回数の制限を必ず付ける
3. 端末をなくした人のために、1 回だけ使える回復用のコードを 10 個ほど渡す

## 第 42 章

### 42-1 の解答

| 書き方 | 入る版 | 意味 |
| --- | --- | --- |
| `"8.1.4"` | 8.1.4 | これだけ |
| `"~> 8.1.4"` | 8.1.4、8.1.9 | 8.1 の中で |
| `"~> 8.1"` | 8.1.4、8.1.9、8.2.0 | 8 の中で。8.1 より下は入らない |
| `">= 8.1.4"` | 8.1.4、8.1.9、8.2.0、9.0.0 | 上限なし |
| なし | 全部 | いちばん新しい 9.0.0 が入る |

`~>` は、**最後に書いた桁だけが動く**、と覚えます。3 桁書くか 2 桁書くかで、意味が大きく変わります。

### 42-2 の解答例

|  | GHSA-f3w6-w445-fwh9 | GHSA-h7wh-q2qr-458c |
| --- | --- | --- |
| 対象 | `activestorage`。8.1.4.1 より前 | `rails-html-sanitizer`。1.7.2 より前 |
| 起きること | 細工した画像を送ると、サーバーのファイルを書かれたり、読まれたりする | 同時に動く 2 つの `sanitize` が混ざり、消えるはずのタグが残る |
| 条件 | 画像の処理に ImageMagick を選び、知らない人から画像を受け取る | 違う `tags:` を付けた `sanitize` が、アプリの中にいくつかある |
| 情報は漏れるか | 漏れる。鍵まで読まれうる | 仕込みが動けば、漏れる |
| 手当て | ImageMagick の設定で、危ない形式を断る | どこでも同じ許可のしかたにする |
| 私たちは | **関係ない。** 直った 8.1.4.1 を使っていて、画像も受け取っていない | **上げる。** 条件には当てはまらないが、公開から 14 日を過ぎているので、待つ理由がない |

1 つ目は、深刻さが「緊急」で、点数は 10 点中 9.8 点です。それでも、画像を受け取らないアプリには関係がありません。点数は、**当てはまったときの**ひどさです。

### 42-3 の解答

```ruby
# ch42/audit.rb　Gemfile.lock の版と、勧告の一覧を照らし合わせる
class Audit
  Problem = Data.define(:gem, :version, :id, :fix)

  # specs の行は、空白 4 つで始まる。空白 6 つの行は「必要としている版」なので、見ない
  LINE = /^ {4}(?<name>[\w.-]+) \((?<version>[0-9][\w.]*)(?:-[\w-]+)?\)$/

  def initialize(lock, advisories, ignore: {})
    raise ArgumentError, "除く理由を書いてください" if ignore.values.any? { |reason| reason.strip.empty? }

    @versions = lock.scan(LINE).to_h { |name, version| [name, Gem::Version.new(version)] }
    @advisories = advisories.reject { |advisory| ignore.key?(advisory[:id]) }
  end

  def problems
    affected = @advisories.select { |advisory| affected?(advisory) }
    affected.map do |advisory|
      version = @versions[advisory[:gem]]
      Problem.new(gem: advisory[:gem], version: version.to_s, id: advisory[:id], fix: fix_for(version, advisory))
    end.sort_by(&:gem)
  end

  private

  def affected?(advisory)
    version = @versions[advisory[:gem]]
    version && advisory[:patched].none? { |range| Gem::Requirement.new(range).satisfied_by?(version) }
  end

  # いまの版より新しい、いちばん近い直った版
  def fix_for(version, advisory)
    advisory[:patched].map { |range| Gem::Version.new(range[/[\d.]+/]) }.select { |fixed| fixed > version }.min.to_s
  end
end
```

本物の `bundler-audit` も、仕組みは同じです。勧告の一覧は、[ruby-advisory-db](https://github.com/rubysec/ruby-advisory-db) という公開のリポジトリから取ってきます。

除く設定に理由がないと例外にしたのは、使う人への約束です。半年後の自分が、必ず助かります。

### 42-4 の解答

```ruby
# ch42/upgrade.rb
require "date"

class Upgrade
  COOLDOWN = 14

  # releases: { "8.2.0" => 公開日 }
  def initialize(releases)
    @releases = releases.transform_keys { |number| Gem::Version.new(number) }.reject { |version, _| version.prerelease? }
  end

  # patched: 影響のある勧告が挙げている、直った版の範囲。なければ nil
  def decide(current, today:, patched: nil)
    current = Gem::Version.new(current)
    newer = @releases.select { |version, _| version > current }
    if patched && !fixed?(current, patched)
      nearest = newer.keys.select { |version| fixed?(version, patched) }.min
      return nearest ? [:urgent, nearest.to_s] : [:no_fix, current.to_s]
    end

    aged = newer.select { |_, date| today - date >= COOLDOWN }.keys.max
    aged ? [:upgrade, aged.to_s] : [:stay, current.to_s]
  end

  private

  def fixed?(version, patched) = patched.any? { |range| Gem::Requirement.new(range).satisfied_by?(version) }
end
```

穴を直すときは、**いちばん近い直った版**を選びます。急いでいるときに、大きな変更まで抱えたくないからです。ふだんの更新では、14 日たったものの中で、いちばん新しい版を選びます。

### 42-5 の解答例

| 出たもの | 仕分け | 理由 |
| --- | --- | --- |
| `Project.order(params[:sort])` | 本物 | 利用者の文字が SQL に届く。40-4 の形に直す |
| `link_to … @task.reference_url` | 間違い | 保存するときに `http` と `https` だけに絞っている。`reference_test.rb` で確かめている |
| `puma 8.2.0`（GHSA-g9rf-rjhq-wqqj） | いまは受け入れる | 手元だけで動かしている。公開する日か、2027 年 1 月 6 日の、早いほうで上げる |

「間違い」には、確かめているテストの名前を書きます。テストが消えたら、理由も消えるからです。

### 42-6 の解答

```ruby
# ch42/scan.rb　Ruby のコードを読み、危ない形を探す
require "prism"

class Scan < Prism::Visitor
  class Unreadable < StandardError; end

  Finding = Data.define(:line, :kind, :text)
  SQL_METHODS = %i[where order group having joins pluck find_by_sql select from sql exec_query execute].freeze
  COMMANDS = %i[system exec spawn].freeze

  attr_reader :findings

  def initialize(code)
    super()
    result = Prism.parse(code)
    raise Unreadable, result.errors.first.message if result.failure?

    # 理由の書いてある行だけを、除いてよい行とみなす
    @reviewed = result.comments.select { |comment| comment.slice.match?(/確認済み[:：]\s*\S/) }.map { |comment| comment.location.start_line }
    @findings = []
    result.value.accept(self)
  end

  def visit_call_node(node)
    first = node.arguments&.arguments&.first
    if SQL_METHODS.include?(node.name) && mixed?(first) then add(:sql, node)
    elsif node.name == :html_safe || (node.name == :raw && node.receiver.nil?) then add(:html, node)
    elsif COMMANDS.include?(node.name) && node.receiver.nil? && mixed?(first) then add(:command, node)
    elsif node.name == :find && node.receiver.is_a?(Prism::ConstantReadNode) && first&.slice&.start_with?("params") then add(:scope, node)
    end
    super  # 引数の中や、つながった前の呼び出しも見る
  end

  def visit_interpolated_x_string_node(node)
    add(:command, node)
    super
  end

  private

  # 定数だけを埋め込んだ文字列は、自分で書いたものなので見逃す
  def mixed?(node)
    return false unless node.is_a?(Prism::InterpolatedStringNode)

    embedded = node.parts.grep(Prism::EmbeddedStatementsNode).flat_map { |part| part.statements&.body.to_a }
    !embedded.all? { |inner| inner.is_a?(Prism::ConstantReadNode) || inner.is_a?(Prism::ConstantPathNode) }
  end

  def add(kind, node)
    line = node.location.start_line
    @findings << Finding.new(line:, kind:, text: node.slice.lines.first.strip) unless @reviewed.include?(line)
  end
end

if __FILE__ == $PROGRAM_NAME
  found = Dir.glob(ARGV.fetch(0, "app/**/*.rb")).sort.flat_map do |path|
    Scan.new(File.read(path)).findings.map { |finding| "#{path}:#{finding.line} #{finding.kind} #{finding.text}" }
  end
  puts found, "#{found.size} 件"
  exit found.empty?
end
```

このリストを、私たちのアプリに向けてみたところ、アプリのコードからは 1 件も出ませんでした。書いてきた決まりが、守られているということです。

作ってみると、道具の弱い所も分かります。

- `sort = params[:sort]` と、いちど変数に入れてから渡すと、見つけられません。本物の Brakeman は、変数の行き先まで追いかけます
- `find(params[:id])` を全部「危ない」と言うと、正しい `find` まで警告になります。ここでは、`Project.find` のように、クラスから直接探した所だけを見ました

見逃しを減らすと、間違いが増えます。静的解析の道具は、どれも、この 2 つのあいだのどこかに立っています。

## 総合演習

報告書は、人によって違います。ここでは、この教材のアプリを診断した結果を、見本として載せます。直す前と後のコードも、全部本物です。

### 報告書の例

**診断報告書：タスク管理アプリ**

- 診断した日：2026 年 12 月 29 日
- 範囲：手元で動かしている自作のアプリ。画面、API、WebSocket。Google と Apple の側は、範囲の外
- 使った道具：受け入れテスト、`NastyInputTest`、42-6 の `Scan`

**ひとことで。** よその人のデータが見える穴は、見つからなかった。ログインまわりに弱い所が 3 つあり、すべて直した。二要素認証と、退会の画面は、まだない。

**見つけて、直したもの**

|  | 深刻さ | 起きること | 確かめ方 |
| --- | --- | --- | --- |
| 1 | 中 | 一度ログインした端末は、何年たっても使える。なくした端末や、売った端末から入れる | 「90 日使っていない端末は…」 |
| 2 | 低 | ログインの前後で、CSRF の印が変わらない。同じ機械を先に使った人が、印を控えておける | 「ログインの前に渡された印は…」 |
| 3 | 低 | Google から戻るときの `code` が、ログにそのまま残る | 「ログに、パスワードもトークンも出ない」 |

**理由を付けて、受け入れたもの**

| 弱い所 | 理由 | 見直す日 |
| --- | --- | --- |
| 二要素認証がない | 使うのは自分だけ。41-6 の部品はある | 人に使ってもらう日 |
| 登録の画面で「すでに存在します」と出て、登録の有無が分かる | 1 時間に 10 回までに絞っている。直すには、メールで続きを送る形に変える必要がある | メールを送れるようになった日 |
| メールアドレスが本人のものか、確かめていない | 同上 | 同上 |
| 退会できない。招待を取り消せない | 機能がまだない。招待は 3 日で切れる | 公開する前。App Store では、アプリの中から退会できることが求められる |

**確かめて、問題がなかったもの。** 権限は、役割の違う 4 人で全部の操作を試すテストがある（第 39 章）。いやな入力は、20 か所の入口に 10 種類を流した（40-5）。同時に 10 回送っても、できるのは 1 件（第 36 章）。

### 直したコード

1 つ目は、表に「最後に使った時刻」を足しました。

```ruby
# db/migrate/20261216100000_add_last_used_at_to_sessions.rb
class AddLastUsedAtToSessions < ActiveRecord::Migration[8.1]
  def change
    add_column :sessions, :last_used_at, :datetime, null: false, default: -> { "CURRENT_TIMESTAMP" }
  end
end
```

```ruby
# app/models/session.rb
# 1 台の端末での、1 回のログイン。行を消せば、その端末はログアウトする
class Session < ApplicationRecord
  EXPIRES_AFTER = 90.days

  belongs_to :user

  # しばらく使っていない端末は、自動でログアウトしたことにする
  scope :alive, -> { where(last_used_at: EXPIRES_AFTER.ago..) }

  # ヘッダーは、相手が好きに書ける。壊れた文字を直し、長さも切る
  normalizes :user_agent, with: ->(text) { text.dup.force_encoding(Encoding::UTF_8).scrub("?").first(255) }

  # アプリに渡すトークンを作る。元の文字は、ここで返すときしか手に入らない
  def self.issue_token(**attributes)
    token = SecureRandom.urlsafe_base64(32)
    create!(token_digest: digest(token), **attributes)
    token
  end

  def self.find_by_token(token) = alive.find_by(token_digest: digest(token))
  def self.digest(token) = Digest::SHA256.hexdigest(token)

  # 毎回書き込むと重いので、1 日に 1 回だけ
  def used! = (update_columns(last_used_at: Time.current) if last_used_at < 1.day.ago)
end
```

```ruby
# app/controllers/concerns/authentication.rb
def find_session_by_cookie
  Session.alive.find_by(id: cookies.signed[:session_id])&.tap(&:used!) if cookies.signed[:session_id]
end
```

API の `require_token` でも、見つけたセッションに `used!` を呼びます。WebSocket の `ApplicationCable::Connection` は、`Session.alive` から探すように変えました。**入口は 3 つあります。** 1 つ直し忘れると、そこから入れます。

作った日ではなく、最後に使った日から数えたので、毎日使っている人が急にログアウトすることはありません。お金を扱うアプリなら、もっと短くし、作った日からの上限も付けます。

2 つ目は、ログインのときに、前のセッションを捨てます。

```ruby
# app/controllers/concerns/authentication.rb
def start_new_session_for(user)
  renew_session
  Current.session = user.sessions.create!(user_agent: request.user_agent, ip_address: request.remote_ip)
  cookies.signed.permanent[:session_id] = { value: Current.session.id, httponly: true, same_site: :lax }
end

# ログインの前に使っていたセッションを捨てる。CSRF の印も、新しくなる
def renew_session
  return_to = session[:return_to_after_authenticating]
  reset_session
  session[:return_to_after_authenticating] = return_to if return_to
end
```

`reset_session` だけにすると、「ログインすると、見ようとしていたページに戻る」など、前の部で書いたテストが 2 つ落ちました。テストがなければ、気づかずに公開していたところです。

3 つ目は、`config/initializers/filter_parameter_logging.rb` の一覧に `/\Acode\z/` を足しました。`:code` と書くと、`postcode` のような関係のない名前まで隠れます。

### 報告書を書くときに

- 「ひとことで」には、読む人がいちばん知りたいことを書きます。**いまも危ないのか、もう直ったのか**です
- 深刻さは、「起きたときのひどさ」と「起こしやすさ」で決めます。迷ったら、高いほうにします
- 「問題がなかったもの」も書きます。見ていない所と、見て大丈夫だった所は、書かなければ区別がつきません

---

[前へ：第8部 総合演習](capstone.md) ｜ [目次](../README.md) ｜ [次へ：第9部 品質と性能](../part09/README.md)
