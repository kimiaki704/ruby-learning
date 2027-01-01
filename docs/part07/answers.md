# 第 7 部　解答と解説

先に自分の答えを書いてから読んでください。コードの解答は一例です。動きが仕様どおりなら、書き方が違っていても正解です。

## 第 35 章

### 35-1 の解答

|  | リクエスト | 成功したら |
| --- | --- | --- |
| 1 | `GET /api/v1/labels` | 200 |
| 2 | `PATCH /api/v1/projects/1` | 200 |
| 3 | `DELETE /api/v1/comments/7` | 204 |
| 4 | `PUT /api/v1/projects/1/archive` | 200 |
| 5 | `POST /api/v1/completions` に `{"task_ids": […]}` | 200 |
| 6 | `GET /api/v1/me/settings` と `PATCH` | 200 |

- 3 は、番号だけで 1 件に決まるので、タスクの下に入れません
- 5 は、30 回の `PUT` でもかまいません。まとめるなら、一部だけ失敗したときの返し方も決めます。全部成功か、全部なしにするのが、いちばん分かりやすい約束です
- 6 は、自分のものしか見られないので、番号を URL に入れません。入れると、人の番号に書き換えて送られる心配が増えます

### 35-2 の解答

1. 困らない
2. **壊れる。** 新しい名前（たとえば `label_details`）で足し、`labels` も返し続ける
3. **壊れる。** 古いアプリは 100 文字まで打たせてしまう。上限を変えずに、新しいアプリの画面だけで 50 文字に案内する
4. **壊れることがある。** 形は同じでも、意味が変わる。`?sort=newest` のような省略できる入力を足す
5. **壊れることがある。** 404 なら一覧へ戻る、403 なら断りを出す、と分けて書いてあるかもしれない。状態コードも約束のうち
6. **壊れる。** Swift で `let assignee: Person` と書いたアプリは、一覧ごとデコードに失敗する。最初から `null` がありうると決めておくのがいちばん。もう公開したあとなら、`{"id": 0, "name": "未定"}` のような「いない人」を返し、新しい項目で正しく伝える

### 35-3 の解答

1. 応答の `link` ヘッダーに、次のページの URL が `rel="next"` と一緒に入る。最後のページには付かない。ページの番号を使うものと、`after` のような印を使うものがある
2. `X-GitHub-Api-Version: 2026-03-10` のように、日付をヘッダーで送る。新しい版が出てから、少なくとも 24 か月は使える
3. `x-ratelimit-remaining`（残り）と `x-ratelimit-reset`（戻る時刻）。待つ秒数が `retry-after` で届くこともある
4. たとえば、続きの場所が本文ではなくヘッダーにあること、一覧が包まれずに配列のまま返ること、エラーの形が `message` と `documentation_url` であること

続きの URL を丸ごと渡す方法には、アプリが URL を組み立てなくて済むよさがあります。本文に入れる方法は、デコードだけで取り出せるのが楽です。どちらも正解です。

### 35-4 の解答

```ruby
# ch35/feed.rb
require "time"

Post = Data.define(:id, :posted_at)

class Feed
  class InvalidCursor < StandardError; end

  Page = Data.define(:posts, :next_cursor)

  def initialize(posts) = @posts = posts

  # 新しい順。同じ時刻なら、id の大きい順
  def page(limit:, cursor: nil)
    before = cursor && decode(cursor)
    rows = @posts.sort_by { |post| key(post) }.reverse
    rows = rows.select { |post| (key(post) <=> before) == -1 } if before
    posts = rows.first(limit)
    Page.new(posts:, next_cursor: (encode(posts.last) if rows.size > limit))
  end

  private

  def key(post) = [post.posted_at, post.id]

  def encode(post) = ["#{post.posted_at.iso8601(6)},#{post.id}"].pack("m0").tr("+/", "-_")

  def decode(cursor)
    time, id = cursor.tr("-_", "+/").unpack1("m0").split(",")
    [Time.iso8601(time), Integer(id, 10)]
  rescue ArgumentError, TypeError
    raise InvalidCursor
  end
end
```

時刻とカーソルの組を、配列のまま `<=>` で比べているのがポイントです。1 つ目が同じときだけ、2 つ目を比べます。SQL の `(a, b) > (c, d)` と同じ動きです。

時刻は `iso8601(6)` で、マイクロ秒まで残しました。秒で切ると、同じ秒の投稿が抜けたり、重なったりします。

### 35-5 の解答

```ruby
# ch35/compat.rb　古いアプリを壊す変更を見つける
module Compat
  module_function

  # 応答。アプリが受け取る側
  def response(old, new)
    common(old, new) + old.keys.intersection(new.keys).filter_map do |name|
      "#{name}: null がありうるようになった" if !loose?(old[name]) && loose?(new[name])
    end
  end

  # 入力。アプリが送る側なので、厳しくなる向きが逆になる
  def request(old, new)
    required = new.keys.reject { |name| loose?(new[name]) }
    common(old, new) + required.filter_map do |name|
      next "#{name}: 必須の項目が増えた" unless old.key?(name)

      "#{name}: 省略できなくなった" if loose?(old[name])
    end
  end

  def common(old, new)
    old.filter_map do |name, type|
      next "#{name}: なくなった" unless new.key?(name)

      before, after = [type, new[name]].map { |text| text.delete_suffix("?") }
      "#{name}: #{before} から #{after} に変わった" if before != after
    end
  end

  def loose?(type) = type.end_with?("?")
end
```

### 35-6 の解答例

「空いている時間」は、名詞にできます。予約のない時間を計算した結果ですが、保存されているかどうかは、API の形とは関係がありません。

| アプリですること | リクエスト |
| --- | --- |
| その日の空きを見る | `GET /api/v1/availabilities?on=2027-01-15` |
| 予約する | `POST /api/v1/reservations` |
| 時間を変える | `PATCH /api/v1/reservations/8` |
| 取り消す | `DELETE /api/v1/reservations/8` |
| 自分のこれからの予約 | `GET /api/v1/reservations?period=upcoming&cursor=…` |
| 過去の予約 | `GET /api/v1/reservations?period=past&cursor=…` |

```json
{
  "rooms": [
    {
      "id": 3,
      "name": "会議室 A",
      "free": [
        { "starts_at": "2027-01-15T00:00:00Z", "ends_at": "2027-01-15T01:30:00Z" }
      ]
    }
  ]
}
```

| 失敗 | 状態コードと `type` | アプリの見せ方 |
| --- | --- | --- |
| ほかの人が先に取った | 409 `/problems/slot-taken` | 「たった今、埋まりました」と伝え、空きを読み直す |
| 終わりが始まりより前、過去の時間 | 422 `/problems/invalid` | 欄の下に出す |
| もう始まった予約を変えようとした | 409 `/problems/already-started` | 変更のボタンを消す |
| ほかの人の予約 | 404 `/problems/not-found` | 一覧へ戻る |

- 空きを見てから予約するまでに、ほかの人が取ることがあります。画面で見えていた空きは、約束ではありません。最後は、データベースの制約で決めます（第 22 章）
- 「どの日か」は、時差のある場所から見ると変わります。建物の場所の時刻で 1 日を区切ると、説明書に書いておきます
- 過去の一覧は、新しい順のカーソルで返します

## 第 36 章

### 本文の `ProjectsController`

```ruby
# app/controllers/api/v1/projects_controller.rb
class Api::V1::ProjectsController < Api::V1::BaseController
  # GET /api/v1/projects
  def index
    projects = Project.active.with_progress.order(:id)
    render json: { projects: projects.map { |project| Api::V1::ProjectSerializer.new(project) } }
  end

  # GET /api/v1/projects/:id
  def show
    render json: Api::V1::ProjectSerializer.new(Project.find(params[:id]))
  end
end
```

```ruby
# app/serializers/api/v1/project_serializer.rb
class Api::V1::ProjectSerializer
  def initialize(project) = @project = project

  def as_json(*)
    {
      id: @project.id,
      name: @project.name,
      archived: @project.archived?,
      progress: { done: @project.progress.done, total: @project.progress.total }
    }
  end
end
```

### 36-1 の解答

1. 画面用の `ApplicationController` を継ぎ、CSRF の検査を外している。画面のための設定に巻き込まれるうえ、Cookie でログインしている人が攻撃を受けるようになる
2. `User` をそのまま返している。メールアドレスも、これから足すカラムも、全部外へ出る
3. 一覧が包まれていない。続きの印を、あとから足せない
4. 件数に上限がない。利用者が 10 万人になると、全員分を返す
5. コメントを全部付けている。ほかのプロジェクトに書いたものまで見える
6. 例外の文を、そのまま返している。テーブルの名前など、中の事情が漏れる
7. 失敗なのに 200 で返る

### 36-2 の解答

```bash
B=http://localhost:3000/api/v1
J="Content-Type: application/json"
curl -i -X POST "$B/projects/1/tasks" -H "$J" -d '{"title":"卵を買う"}'  # 201
curl -i -X PATCH "$B/tasks/9" -H "$J" -d '{"title":"卵を 2 つ買う"}'     # 200
curl -i -X PUT "$B/tasks/9/completion"                                   # 200
curl -i -X DELETE "$B/tasks/9"                                           # 204
```

1. 422 `/problems/invalid`。`errors` に `{"field":"title","code":"blank",…}`
2. 404 `/problems/not-found`。`DELETE` は「2 回送っても結果が同じ」ですが、返事まで同じとは限りません。消えている、という結果が同じです。アプリは、404 も「消せた」とみなしてかまいません
3. 400。コントローラに届く前に失敗するので、手元では詳しいエラーが、本番では `about:blank` の短い形が返ります

### 36-3 の解答

```ruby
# config/routes.rb の、api の tasks の中
resources :comments, only: %i[index create]
```

```ruby
# app/controllers/api/v1/comments_controller.rb
class Api::V1::CommentsController < Api::V1::BaseController
  before_action :set_task

  # GET /api/v1/tasks/:task_id/comments
  def index
    comments = @task.comments.includes(:author).order(:id)
    render json: { comments: comments.map { |comment| Api::V1::CommentSerializer.new(comment) } }
  end

  # POST /api/v1/tasks/:task_id/comments
  def create
    comment = @task.comments.create!(params.permit(:author_id, :body))
    render json: Api::V1::CommentSerializer.new(comment), status: :created
  end

  private

  def set_task
    @task = Task.find(params[:task_id])
  end
end
```

```ruby
# app/serializers/api/v1/comment_serializer.rb
class Api::V1::CommentSerializer
  def initialize(comment) = @comment = comment

  def as_json(*)
    {
      id: @comment.id,
      body: @comment.body,
      author: { id: @comment.author.id, name: @comment.author.name },
      created_at: @comment.created_at.utc.iso8601
    }
  end
end
```

```yaml
    # docs/openapi.yaml の schemas に足す
    Comment:
      type: object
      additionalProperties: false
      required: [id, body, author, created_at]
      properties:
        id: { type: integer }
        body: { type: string }
        author: { $ref: "#/components/schemas/Person" }
        created_at: { type: string, format: date-time }
    CommentList:
      type: object
      additionalProperties: false
      required: [comments]
      properties:
        comments: { type: array, items: { $ref: "#/components/schemas/Comment" } }
```

問い合わせは、タスク、コメント、書いた人の 3 回です。`includes(:author)` を消すと、人の数だけ増えてテストが落ちます。

### 36-4 の解答

```swift
import Observation

@MainActor @Observable
final class TaskFeed {
    private(set) var tasks: [TaskItem] = []
    private(set) var isFinished = false

    @ObservationIgnored private var cursor: String?
    @ObservationIgnored private var loading: Task<Void, Error>?
    @ObservationIgnored private let load: (String?) async throws -> TaskList

    init(load: @escaping (String?) async throws -> TaskList) {
        self.load = load
    }

    func loadMore() async throws {
        if let loading { return try await loading.value }  // もう読んでいる途中
        if isFinished { return }

        let work = Task {
            let page = try await load(cursor)
            let known = Set(tasks.map(\.id))
            tasks += page.tasks.filter { !known.contains($0.id) }
            cursor = page.nextCursor
            isFinished = page.nextCursor == nil
        }
        loading = work
        defer { loading = nil }
        try await work.value
    }
}
```

- 読んでいる途中の `Task` を覚えておき、2 つ目の呼び出しは、その結果を待ちます。`isLoading` の真偽値で弾くと、2 つ目の呼び出しには結果も失敗も伝わりません
- 続きの印は、成功したときだけ進めます。だから、失敗してもやり直せます
- 読んでいるあいだに締め切りが変わると、同じタスクがもう一度届くことがあります。番号で重なりを除きました

### 36-5 の解答

```ruby
# script/api_diff.rb
# 使い方: ruby script/api_diff.rb 古い.yaml 新しい.yaml
require "yaml"
require_relative "../lib/compat"

# OpenAPI の schema を、演習 35-5 の { "項目" => "型?" } に直す
def shape(schema, input:)
  required = schema.fetch("required", [])
  schema.fetch("properties", {}).to_h do |name, property|
    choices = [property, *property["oneOf"]]
    types = choices.flat_map { |choice| Array(choice["type"] || choice["$ref"]) }
    loose = !required.include?(name) || (!input && types.include?("null"))
    [name, "#{(types - ["null"]).join("|")}#{"?" if loose}"]
  end
end

old, new = ARGV.map { |path| YAML.load_file(path).dig("components", "schemas") }
breaks = old.flat_map do |name, schema|
  next ["#{name}: 型ごとなくなった"] unless new.key?(name)

  input = name.end_with?("Input")
  shapes = [schema, new[name]].map { |each_schema| shape(each_schema, input:) }
  found = input ? Compat.request(*shapes) : Compat.response(*shapes)
  found.map { |line| "#{input ? "入力" : "応答"} #{name}.#{line}" }
end

puts breaks.empty? ? "壊す変更はありません" : breaks
exit breaks.empty?
```

`oneOf` の中の `null` も見ています。どこまで見分けるかは、使いながら育ててください。配列の中身や、選択肢の増減も見たくなるはずです。

### 36-6 の解答

```ruby
# db/migrate/20261208100000_create_idempotency_keys.rb
class CreateIdempotencyKeys < ActiveRecord::Migration[8.1]
  def change
    create_table :idempotency_keys do |t|
      t.string :key, null: false, index: { unique: true }
      t.string :fingerprint, null: false  # 何を頼んだか
      t.integer :response_status          # まだ終わっていなければ NULL
      t.text :response_body
      t.timestamps
    end
  end
end
```

```ruby
# app/models/idempotency_key.rb
# 同じ頼みが 2 回届いても、仕事は 1 回だけにして、同じ返事を返す
class IdempotencyKey < ApplicationRecord
  class Reused < StandardError; end

  # ブロックは、仕事をして [状態コード, 本文] を返す
  def self.once(key, fingerprint)
    transaction do
      insert({ key: key, fingerprint: fingerprint }, unique_by: :key)
      record = lock.find_by!(key: key)  # 同時に届いた 2 つ目は、ここで待つ
      raise Reused if record.fingerprint != fingerprint

      record.finish(*yield) if record.response_status.nil?
      record
    end
  end

  def finish(status, body)
    update!(response_status: status, response_body: body)
  end
end
```

```ruby
# app/controllers/concerns/idempotent_requests.rb
# Idempotency-Key が付いた POST を、2 回実行しないようにする
module IdempotentRequests
  extend ActiveSupport::Concern

  included do
    rescue_from IdempotencyKey::Reused do
      problem :unprocessable_content, "idempotency-key-reused", "同じキーで、違う内容が送られました"
    end
  end

  private

  def once(&)
    key = request.headers["Idempotency-Key"].presence or return yield

    record = IdempotencyKey.once(key, fingerprint) do
      yield
      [response.status, response.body]
    end
    return if performed?

    response.set_header("Idempotent-Replayed", "true")
    render json: record.response_body, status: record.response_status
  end

  def fingerprint = Digest::SHA256.hexdigest([request.method, request.path, request.raw_post].join("\n"))
end
```

`BaseController` で読み込み、`create` の中を `once do … end` で包みます。

- 同時に届いた 2 つ目は、`insert` の一意な索引のところで、1 つ目が終わるのを待ちます。1 つ目が確定すると、`insert` は何もせずに終わり、書いてある返事を読みます
- 仕事と返事の記録を、同じトランザクションに入れました。途中でサーバーが止まれば、両方なかったことになります
- 検証に失敗したときは、例外で全部取り消されます。直して送り直すアプリは、新しいキーを使います
- 同じキーで中身が違うのは、アプリの不具合です。黙って前の返事を返すと、気づけません
- 古い記録は、1 日くらいで消します（第 45 章）。ログインができたら、キーは利用者ごとに分けます

外部のサービスへの支払いのように、取り消せない仕事が入ると、この形では足りません。第 45 章で続きを考えます。

## 第 37 章

### 37-1 の解答

1. 鍵も一緒に漏れるので、全員分が元に戻る。そもそも、元に戻せる形で持つ必要がない
2. 速すぎるうえ、ソルトがない。同じパスワードの人は、値も同じになる
3. 前よりはよいが、全員が同じソルトなので、1 回の計算で全員を試せる。1 万回も、いまの機械には少ない
4. **よい。** 人ごとに違うソルトが入り、遅さも選べる
5. 2 文字分、当てるのが楽になる。本人の確認には、別の方法を使う

新しく作るなら、Argon2id も候補です。メモリーをたくさん使うので、専用の機械で速く試すのが、さらに難しくなります。Rails の `has_secure_password` は bcrypt を使います。どちらも、いまの基準で安全です。

### 37-2 の解答

1. 前の画面が、しまってあった写しから映ることがある。押したボタンは、ログインの画面へ送られるので働かない。共用のパソコンで困るページには、コントローラで `no_store` を呼び、写しを残さないように頼む
2. **盗んだ人の端末は、ログインしたままになる。** パスワードを変えたら、ほかの `sessions` を全部消す（演習 37-4）
3. ほかの端末からログインし、その行を消す（演習 37-3）。トークンは Keychain の中にあり、端末の暗証番号でも守られている
4. **いつまでも使える。** `sessions` に「最後に使った日時」を足し、90 日使っていなければ断る。毎回書き込むと重いので、1 日に 1 回だけ更新する
5. **できてしまう。** 届いたメールのリンクを押すまでは、仮の登録にする。`generates_token_for :email_confirmation` で、パスワードの再設定と同じように作れる

### 37-3 の解答

```ruby
# config/routes.rb
resources :logins, only: %i[index destroy]
```

```ruby
# app/controllers/logins_controller.rb
# ログイン中の端末を見て、覚えのないものを切る
class LoginsController < ApplicationController
  def index
    @logins = Current.user.sessions.order(created_at: :desc)
  end

  def destroy
    Current.user.sessions.find(params.expect(:id)).destroy!
    redirect_to logins_url, notice: t("notices.login_removed"), status: :see_other
  end
end
```

```erb
<%# app/views/logins/index.html.erb %>
<% content_for :title, "ログイン中の端末" %>
<h1>ログイン中の端末</h1>
<table>
  <thead>
    <tr><th scope="col">端末</th><th scope="col">場所</th><th scope="col">ログインした日時</th><th scope="col">操作</th></tr>
  </thead>
  <tbody>
    <% @logins.each do |login| %>
      <tr id="<%= dom_id(login) %>">
        <th scope="row"><%= login.user_agent || "不明" %><%= "（この端末）" if login == Current.session %></th>
        <td><%= login.ip_address %></td>
        <td><%= l login.created_at, format: :short %></td>
        <td><%= button_to "ログアウトさせる", login_path(login), method: :delete, class: "button small",
                  aria: { label: "ログアウトさせる：#{login.user_agent || "不明"}" } %></td>
      </tr>
    <% end %>
  </tbody>
</table>
```

`Session.find` ではなく、`Current.user.sessions.find` と書くのがこの問題の中心です。ほかの人の番号を送られても、「ない」と答えます。この書き方は、第 39 章で全部の画面に広げます。

### 37-4 の解答

```ruby
# config/routes.rb
resource :password, only: %i[new create edit update]
```

```ruby
# app/controllers/passwords_controller.rb
class PasswordsController < ApplicationController
  allow_unauthenticated_access
  rate_limit to: 5, within: 1.hour, only: :create,
    with: -> { redirect_to new_password_path, notice: t("notices.try_later") }
  before_action :set_user, only: %i[edit update]

  def new
  end

  # 登録があってもなくても、同じ返事をする
  def create
    user = User.find_by(email: params.expect(:email))
    PasswordsMailer.reset(user).deliver_later if user
    redirect_to new_session_path, notice: t("notices.password_mail_sent")
  end

  def edit
  end

  def update
    if @user.update(params.expect(user: [:password]))
      @user.sessions.destroy_all  # 盗まれていたときのために、全部の端末を切る
      redirect_to new_session_path, notice: t("notices.password_changed"), status: :see_other
    else
      render :edit, status: :unprocessable_content
    end
  end

  private

  def set_user
    @user = User.find_by_password_reset_token(params.expect(:token))
    redirect_to new_password_path, notice: t("notices.password_link_expired"), status: :see_other unless @user
  end
end
```

```ruby
# app/mailers/passwords_mailer.rb
class PasswordsMailer < ApplicationMailer
  def reset(user)
    @user = user
    @url = edit_password_url(token: user.password_reset_token)
    mail to: user.email, subject: "パスワードの再設定"
  end
end
```

```erb
<%# app/views/passwords_mailer/reset.text.erb %>
<%= @user.name %>さん

次のページで、新しいパスワードを決めてください。15 分だけ使えます。
<%= @url %>

心当たりがなければ、何もしないでください。いまのパスワードのまま使えます。
```

```erb
<%# app/views/passwords/edit.html.erb %>
<% content_for :title, "新しいパスワード" %>
<h1>新しいパスワード</h1>
<%= form_with model: @user, url: password_path, method: :patch, builder: FieldBuilder, class: "form" do |form| %>
  <%= render "shared/errors", record: @user %>
  <%= hidden_field_tag :token, params[:token] %>
  <%= form.field :password, as: :password, required: true, minlength: 15, autocomplete: "new-password", hint: "15 文字以上" %>
  <%= form.submit "変える", class: "button primary" %>
<% end %>
```

- `token` という名前のパラメータなら、ログでは `[FILTERED]` に変わります。道の途中に入れると、URL の一部としてそのまま残ります
- 登録のないアドレスでも同じ返事をするのは、「この人は使っているか」を調べられないためです
- パスワードを変えると、再設定の文字列に混ぜてあるソルトの一部が変わります。だから、同じリンクは 2 回使えません
- `sessions_test.rb` の、開けるページの一覧に `/password/new` と `/password/edit` を足します

### 37-5 の解答

```ruby
# app/models/breached_password.rb
require "net/http"

# 過去に漏れたパスワードかを調べる。相手に送るのは、SHA-1 の先頭 5 文字だけ
class BreachedPassword
  # 通信する所だけを、テストで差し替えられるようにしておく
  class_attribute :source, default: ->(prefix) {
    Net::HTTP.start("api.pwnedpasswords.com", 443, use_ssl: true, open_timeout: 2, read_timeout: 2) do |http|
      http.get("/range/#{prefix}", "Add-Padding" => "true").tap(&:value).body
    end
  }

  def self.include?(password)
    digest = Digest::SHA1.hexdigest(password).upcase
    source.call(digest[0, 5]).each_line(chomp: true).any? do |line|
      rest, count = line.split(":")
      rest == digest[5..] && count.to_i.positive?
    end
  rescue SocketError, SystemCallError, Timeout::Error, OpenSSL::SSL::SSLError, Net::ProtocolError => error
    # 相手が止まっていても、登録は止めない
    Rails.logger.warn("漏れたパスワードを調べられませんでした: #{error.class}")
    false
  end
end
```

```ruby
# app/models/user.rb に足す
validate :password_is_not_breached, if: -> { password.present? && errors.empty? }

private

def password_is_not_breached
  return unless BreachedPassword.include?(password)

  errors.add(:password, "は、過去に漏れたものの一覧にあります。別のものにしてください")
end
```

- SHA-1 は、パスワードを預かるのには使えません。ここでは、一覧の索引として使っているだけです
- 相手が止まっていたら、調べずに通します。調べられないからといって登録まで止めると、よそのサービスの故障が自分の故障になります。逆に、必ず止めるべき検査もあります。どちらに倒すかは、そのつど決めます
- 通信する所だけを `source` に切り出したので、テストは本物の通信なしで動きます。第 43 章で、この考え方を広げます

### 37-6 の解答

```ruby
# ch37/passkey/passkey.rb　パスキーの署名を確かめる（ES256 だけ）
require "digest"
require "json"
require "openssl"

class Passkey
  class Invalid < StandardError; end

  USER_PRESENT = 0x01   # 本人が触った
  USER_VERIFIED = 0x04  # 顔や指、暗証番号で確かめた

  def initialize(rp_id:, origin:)
    @rp_id = rp_id
    @origin = origin
  end

  def verify_login(client_data:, auth_data:, signature:, public_key:, challenge:)
    check_client_data(client_data, type: "webauthn.get", challenge:)
    check_auth_data(auth_data)
    signed = auth_data + Digest::SHA256.digest(client_data)
    ensure_valid("署名") { OpenSSL::PKey.read(public_key).verify("SHA256", signature, signed) }
    true
  end

  # 登録では、公開鍵を受け取って覚える
  def verify_registration(client_data:, auth_data:, public_key:, challenge:)
    check_client_data(client_data, type: "webauthn.create", challenge:)
    check_auth_data(auth_data)
    ensure_valid("公開鍵") { OpenSSL::PKey.read(public_key).group.curve_name == "prime256v1" }
    public_key
  end

  private

  def check_client_data(json, type:, challenge:)
    data = JSON.parse(json)
    ensure_valid("種類") { data["type"] == type }
    ensure_valid("問題") { OpenSSL.secure_compare(data["challenge"].to_s, challenge) }
    ensure_valid("サイト") { data["origin"] == @origin }
  rescue JSON::ParserError
    raise Invalid, "JSON ではありません"
  end

  # 先頭の 32 バイトがサイトの名前のハッシュ、次の 1 バイトが旗
  def check_auth_data(bytes)
    ensure_valid("サイトの名前") { bytes.byteslice(0, 32) == Digest::SHA256.digest(@rp_id) }
    flags = bytes.getbyte(32).to_i
    ensure_valid("本人の確認") { flags.allbits?(USER_PRESENT | USER_VERIFIED) }
  end

  def ensure_valid(what)
    raise Invalid, "#{what}が違います" unless yield
  rescue OpenSSL::PKey::PKeyError
    raise Invalid, "#{what}を読めません"
  end
end
```

本物で試すための画面です。`rackup ch37/passkey/config.ru -p 9292` で起動し、`http://localhost:9292` を開きます。パスキーは HTTPS のページでしか動きませんが、`localhost` だけは例外です。

```ruby
# ch37/passkey/config.ru　rackup ch37/passkey/config.ru -p 9292 で起動し、http://localhost:9292 を開く
require "rack/session"
require "securerandom"
require_relative "passkey"

PASSKEY = Passkey.new(rp_id: "localhost", origin: "http://localhost:9292")
ACCOUNTS = {}  # パスキーの番号 => { name:, public_key: }。止めると消える

def json(data, status = 200) = [status, { "content-type" => "application/json" }, [JSON.generate(data)]]

use Rack::Session::Cookie, secrets: SecureRandom.hex(64), same_site: :lax

run do |env|
  request = Rack::Request.new(env)
  session = request.session
  case [request.request_method, request.path_info]
  when %w[GET /]
    [200, { "content-type" => "text/html; charset=utf-8" }, [File.read(File.join(__dir__, "index.html"))]]
  when %w[POST /challenge]
    # 毎回違う問題を出す。1 回答えたら、もう使えない
    json({ challenge: session["challenge"] = SecureRandom.urlsafe_base64(32) })
  when %w[POST /register], %w[POST /login]
    sent = JSON.parse(request.body.read, symbolize_names: true)
    bytes = sent.slice(:client_data, :auth_data, :signature, :public_key).transform_values { |text| text.unpack1("m") }
    challenge = session.delete("challenge").to_s
    if request.path_info == "/register"
      ACCOUNTS[sent[:id]] = { name: sent[:name], public_key: PASSKEY.verify_registration(**bytes, challenge:) }
      json({ message: "登録しました" })
    elsif (account = ACCOUNTS[sent[:id]])
      PASSKEY.verify_login(**bytes, public_key: account[:public_key], challenge:)
      json({ message: "#{account[:name]}さん、おかえりなさい" })
    else
      json({ message: "知らないパスキーです" }, 401)
    end
  else
    json({ message: "ありません" }, 404)
  end
rescue Passkey::Invalid => error
  json({ message: "確認できませんでした: #{error.message}" }, 401)
end
```

```html
<!DOCTYPE html>
<html lang="ja">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>パスキーを試す</title>
  </head>
  <body>
    <h1>パスキーを試す</h1>
    <p><label>名前 <input id="name" value="山田"></label></p>
    <p><button id="register">パスキーを作る</button> <button id="login">パスキーでログイン</button></p>
    <p id="message" role="status"></p>
    <script type="module">
      const toText = buffer => btoa(String.fromCharCode(...new Uint8Array(buffer)));
      const post = (path, body = {}) => fetch(path, { method: "POST", body: JSON.stringify(body) }).then(r => r.json());

      async function challenge() {
        const { challenge } = await post("/challenge");
        const base64 = challenge.replaceAll("-", "+").replaceAll("_", "/");
        return Uint8Array.from(atob(base64), c => c.charCodeAt(0));
      }

      async function register() {
        const name = document.querySelector("#name").value;
        const { id, response } = await navigator.credentials.create({
          publicKey: {
            challenge: await challenge(),
            rp: { name: "パスキーを試す" },
            user: { id: crypto.getRandomValues(new Uint8Array(16)), name, displayName: name },
            pubKeyCredParams: [{ type: "public-key", alg: -7 }], // ES256
            authenticatorSelection: { residentKey: "required", userVerification: "required" },
          },
        });
        return post("/register", {
          id, name,
          client_data: toText(response.clientDataJSON),
          auth_data: toText(response.getAuthenticatorData()),
          public_key: toText(response.getPublicKey()),
        });
      }

      async function login() {
        const { id, response } = await navigator.credentials.get({
          publicKey: { challenge: await challenge(), userVerification: "required" },
        });
        return post("/login", {
          id,
          client_data: toText(response.clientDataJSON),
          auth_data: toText(response.authenticatorData),
          signature: toText(response.signature),
        });
      }

      for (const [id, action] of Object.entries({ register, login })) {
        document.getElementById(id).addEventListener("click", async () => {
          const message = document.querySelector("#message");
          try {
            message.textContent = (await action()).message;
          } catch (error) {
            message.textContent = `やめました（${error.name}）`;
          }
        });
      }
    </script>
  </body>
</html>
```

- 問題は、セッションに入れて 1 回で捨てます。同じ署名をもう一度送っても、「問題が違います」と断られます
- `rp_id` がサイトの名前です。ブラウザは、いま開いているサイトと合わないと、そもそも署名を頼みません。サーバーでも、もう一度確かめます
- 公開鍵は、ブラウザの `getPublicKey()` で取り出しました。製品では、同じ鍵の二重登録や、署名の回数の逆戻りも調べます。`webauthn` の gem が、そこまで引き受けます

## 第 38 章

### 38-1 の解答

1. ID トークン
2. アクセストークン。`scope` に、カレンダーを読む許可を足しておく
3. 自分のアプリのトークン。Google のものは使わない
4. 更新トークンで、新しいアクセストークンをもらう。利用者がいないあいだも使うので、始めるときに、その許可も頼んでおく

### 38-2 の解答

1. 攻撃する人が、自分の帰りの URL を作り、ほかの人に踏ませられる。踏んだ人は、気づかないうちに**攻撃する人のアカウント**で使い始め、そこに自分の情報を書いてしまう。毎回違う文字にし、控えと比べる
2. `https://app.example.evil.example/` も通ってしまう。引換券がよそへ届く。登録した URL と、1 文字ずつ比べる
3. 誰でも、好きな `sub` を書いたトークンを作れる。必ず署名を確かめる
4. **ほかのアプリ**がもらった本物の ID トークンを持ち込まれる。署名も `iss` も正しいので、宛先を見ないと気づけない
5. 番号を書き換えるだけで、誰にでもなれる。ID トークンそのものを送らせ、サーバーで確かめる

### 38-3 の解答

```bash
CB=http://localhost:3000/auth/google/callback
echo "http://localhost:9393/authorize?response_type=code&client_id=taskapp\
&redirect_uri=$CB&scope=openid&state=s1&nonce=n1\
&code_challenge=$C&code_challenge_method=S256"

curl -X POST http://localhost:9393/token -d grant_type=authorization_code \
  -d client_id=taskapp -d client_secret=renshuu-dake -d "redirect_uri=$CB" \
  -d "code_verifier=$V" -d "code=ここに引換券"
```

1. `echo 真ん中の部分 | tr '_-' '/+' | base64 -d` で読めます。暗号ではなく、包んであるだけです。中身を隠しているのではなく、書き換えに気づけるようにしているのが JWT です
2. 〜4. は、どれも `{"error":"invalid_grant"}`。理由を細かく教えないのは、盗んだ人に手がかりを渡さないためです

### 38-4 の解答

```ruby
# ch38/id_token.rb　ID トークン（RS256 の JWT）を、自分で確かめる
require "json"
require "openssl"

class IdToken
  class Invalid < StandardError; end

  # keys: 相手の公開鍵。{ "k1" => OpenSSL::PKey::RSA }
  def initialize(issuer:, audience:, keys:)
    @issuer = issuer
    @audience = audience
    @keys = keys
  end

  def verify(token, nonce:, now: Time.now)
    header, claims, signature = read(token)
    ensure_valid("署名の方法") { header["alg"] == "RS256" }
    ensure_valid("鍵") { @keys.key?(header["kid"]) }
    ensure_valid("署名") { @keys[header["kid"]].verify("SHA256", signature, token.rpartition(".").first) }
    ensure_valid("出した人") { claims["iss"] == @issuer }
    ensure_valid("宛先") { claims["aud"] == @audience }
    ensure_valid("期限") { claims["exp"].is_a?(Integer) && claims["exp"] > now.to_i }
    ensure_valid("nonce") { claims["nonce"] == nonce }
    claims
  end

  private

  # 頭・中身・署名を、点で区切って並べてある
  def read(token)
    header, claims, signature = token.split(".", -1).then { |parts| parts.size == 3 ? parts : raise(Invalid, "形が違います") }
    header, claims = [header, claims].map { |part| JSON.parse(decode(part)) }
    raise Invalid, "形が違います" unless [header, claims].all?(Hash)

    [header, claims, decode(signature)]
  rescue ArgumentError, JSON::ParserError, EncodingError
    raise Invalid, "読めません"
  end

  def decode(text) = text.tr("-_", "+/").then { |base64| base64.ljust((base64.size + 3) / 4 * 4, "=") }.unpack1("m0")

  def ensure_valid(what)
    raise Invalid, "#{what}が違います" unless yield
  end
end
```

`alg` は、トークンを作った人が書いた値です。攻撃する人は、`RS256`（秘密鍵で署名し、公開鍵で確かめる）を `HS256`（同じ合い言葉で、署名も確認もする）に書き換えます。そして、**公開鍵の文字を合い言葉にして**署名します。確かめる側が `alg` に従うと、手元の公開鍵を合い言葉として計算し、一致してしまいます。公開鍵は誰でも手に入るので、誰でも偽物を作れます。

方法は、確かめる側が決めておきます。`jwt` の `algorithms:` が、その役目です。

### 38-5 の解答

```ruby
# app/models/identity.rb に足す
class AlreadyLinked < StandardError; end

# ログイン中の人に、相手の側の番号をつなぐ
def self.link(user, provider, claims)
  identity = create_or_find_by!(provider: provider, uid: claims.fetch("sub")) { |new| new.user = user }
  raise AlreadyLinked if identity.user != user

  identity
end
```

```ruby
# app/controllers/google_sessions_controller.rb
# 「Google でログイン」。送り出してから、戻ってくるまで
class GoogleSessionsController < ApplicationController
  allow_unauthenticated_access

  # POST /auth/google
  def create
    trip = %w[state nonce verifier].index_with { SecureRandom.urlsafe_base64(32) }
    session[:google] = trip  # 戻ってきたときに、見比べるための控え
    redirect_to provider.authorization_url(redirect_uri: google_callback_url, **trip.symbolize_keys), allow_other_host: true
  end

  # GET /auth/google/callback?state=…&code=…
  def callback
    trip = session.delete(:google) || {}
    return give_up("wrong_state") unless trip["state"].present? && params[:state] == trip["state"]
    return give_up("canceled") if params[:code].blank?

    claims = provider.claims(code: params[:code].to_s, redirect_uri: google_callback_url, nonce: trip["nonce"], verifier: trip["verifier"])
    authenticated? ? link(claims) : sign_in(claims)
  rescue OpenidProvider::Error => error
    logger.warn("Google でのログインに失敗: #{error.message}")
    give_up("failed")
  rescue Identity::EmailTaken, Identity::EmailUnverified, Identity::AlreadyLinked => error
    give_up(error.class.name.demodulize.underscore)
  end

  private

  def provider = OpenidProvider.google

  def sign_in(claims)
    start_new_session_for Identity.sign_in("google", claims)
    redirect_to after_authentication_url
  end

  def link(claims)
    Identity.link(Current.user, "google", claims)
    redirect_to identities_path, notice: t("notices.google.linked")
  end

  def give_up(reason)
    redirect_to authenticated? ? identities_path : new_session_path, notice: t("notices.google.#{reason}")
  end
end
```

```ruby
# app/controllers/identities_controller.rb
class IdentitiesController < ApplicationController
  def index
    @identities = Current.user.identities.order(:provider)
  end

  def destroy
    Current.user.identities.find(params.expect(:id)).destroy!
    redirect_to identities_url, notice: t("notices.unlinked"), status: :see_other
  end
end
```

```erb
<%# app/views/identities/index.html.erb %>
<% content_for :title, "つないでいるサービス" %>
<h1>つないでいるサービス</h1>
<ul>
  <% @identities.each do |identity| %>
    <li><%= identity.provider.capitalize %> <%= button_to "外す", identity_path(identity), method: :delete, class: "button small" %></li>
  <% end %>
</ul>
<% if @identities.none? { |identity| identity.provider == "google" } %>
  <%= button_to "Google とつなぐ", google_sign_in_path, class: "button", data: { turbo: false } %>
<% end %>
```

- つなぐときは、メールアドレスが違ってもかまいません。本人が、両方にログインできることを示しているからです
- Google で登録した人が、つながりを外すと、入る方法がなくなりそうに見えます。演習 37-4 の再設定で、パスワードを決めれば入れます

### 38-6 の解答

```ruby
# config/routes.rb の、api/v1 の中
resource :apple_session, only: %i[create]

# app/models/openid_provider.rb に足す
def self.apple
  new(issuer: ENV.fetch("APPLE_ISSUER", "https://appleid.apple.com"), client_id: ENV.fetch("APPLE_CLIENT_ID"))
end
```

```ruby
# app/controllers/api/v1/apple_sessions_controller.rb
class Api::V1::AppleSessionsController < Api::V1::BaseController
  skip_before_action :require_token
  rate_limit to: 20, within: 3.minutes

  rescue_from OpenidProvider::Error, Identity::EmailUnverified do |error|
    logger.warn("Apple でのログインに失敗: #{error.message}")
    problem :unauthorized, "apple-sign-in-failed", "Apple でログインできませんでした"
  end
  rescue_from Identity::EmailTaken do
    problem :conflict, "email-taken", "このメールアドレスは登録済みです。前と同じ方法でログインしてください"
  end

  # POST /api/v1/apple_session　{ "identity_token": "…", "nonce": "…", "name": "…" }
  def create
    # アプリは nonce のハッシュを Apple に渡し、元の値をここへ送る
    nonce = Digest::SHA256.hexdigest(params[:nonce].to_s)
    claims = OpenidProvider.apple.verify(params[:identity_token].to_s, nonce: nonce)
    # 名前は ID トークンに入っていない。アプリが初回だけ受け取るので、送ってもらう
    user = Identity.sign_in("apple", claims.merge("name" => params[:name].to_s))
    token = user.sessions.issue_token(user_agent: request.user_agent, ip_address: request.remote_ip)
    render json: { token: token, user: Api::V1::UserSerializer.new(user) }, status: :created
  end
end
```

- アプリは、`nonce` のハッシュだけを Apple に渡します。ID トークンだけを盗んだ人は、元の値を知らないので、使えません
- 名前は、アプリから届いた値をそのまま使っています。画面に出すだけの、本人が変えられる値だからです。権限を決めるような値には、使ってはいけません
- 「メールを非公開」を選んだ人には、Apple が転送用のアドレスをくれます。確認や再設定のメールは、そこへ送れば届きます
- もっと固くするなら、`nonce` をサーバーが作って渡し、1 回使ったら捨てます
- 退会のときは、Apple にも取り消しを伝えることになっています。引換券（`authorizationCode`）を更新トークンに替えて、残しておく必要があります

## 第 39 章

### 39-1 の解答

1. 404。自分のものの中にないので、「ない」と答える
2. 403。あることは知っているが、消せるのは owner だけ
3. 303（API なら 204）。書いた本人は消せる
4. 403。消せるのは、本人と owner
5. 401。誰か分からない
6. 422。佐藤さんにはタスクを変える権限があるが、送った値がおかしい

401 は「誰？」、403 は「あなたには、だめ」、404 は「知りません」、422 は「その値は、だめ」です。

### 39-2 の解答

1. 番号を変えるだけで、**誰のコメントでも消せる。** 見てよいタスクから `@task.comments.find` で探し、本人か owner かを確かめる
2. **ほかのプロジェクトへ、タスクを移せる。** よそのプロジェクトに、勝手に書き込めることになる。`project_id` は受け取らない。移す機能が要るなら、行き先でも `:edit_tasks` を確かめる別のリソースにする
3. **自分を owner として、どのプロジェクトにも入れられる。** `@project` を自分のものから探し、`authorize!(:manage, @project)` を足す
4. **全員のタスクを検索できる。** `Current.user.visible_tasks.where(…)` から始める。検索は、`find` を直したあとに忘れやすい
5. **`update` を直接呼べば、変えられる。** 「守るもの」を並べると、書き忘れたものが開く。`except: :show` のように、「開けるもの」を並べる

### 39-3 の解答

```ruby
# config/routes.rb の、projects の中
resources :memberships, only: %i[index update destroy]
```

```ruby
# app/models/membership.rb
# 誰が、どのプロジェクトに、どんな役割で入っているか
class Membership < ApplicationRecord
  belongs_to :project
  belongs_to :user

  enum :role, { viewer: "viewer", member: "member", owner: "owner" }, validate: true
  validates :user_id, uniqueness: { scope: :project_id }
  validate :project_keeps_an_owner, on: :update

  before_destroy :check_last_owner, unless: :destroyed_by_association

  private

  # 管理できる人がいなくなると、誰にも直せないプロジェクトが残る
  def last_owner? = project.memberships.owner.where.not(id: id).none?

  def project_keeps_an_owner
    errors.add(:base, :last_owner) if role_was == "owner" && !owner? && last_owner?
  end

  def check_last_owner
    return unless owner? && last_owner?

    errors.add(:base, :last_owner)
    throw :abort
  end
end
```

```ruby
# app/controllers/memberships_controller.rb
class MembershipsController < ApplicationController
  before_action :set_project
  before_action :set_membership, only: %i[update destroy]

  def index
    @memberships = @project.memberships.includes(:user).order(:id)
  end

  def update
    authorize!(:manage, @project)
    role = params.expect(membership: [:role])[:role]
    finish @project.with_lock { @membership.update(role: role) }
  end

  # 自分で抜けるか、管理している人が外す
  def destroy
    authorize!(:manage, @project) unless @membership.user == Current.user
    finish @project.with_lock { @membership.destroy }
  end

  private

  def finish(changed)
    if changed
      redirect_to project_memberships_url(@project), notice: t("notices.members_changed"), status: :see_other
    else
      @memberships = @project.memberships.includes(:user).order(:id)
      render :index, status: :unprocessable_content
    end
  end

  def set_project
    @project = find_project(params.expect(:project_id))
  end

  def set_membership
    @membership = @project.memberships.find(params.expect(:id))
  end
end
```

```erb
<%# app/views/memberships/index.html.erb %>
<% content_for :title, "#{@project.name}のメンバー" %>
<nav aria-label="パンくず" class="breadcrumb"><%= link_to @project.name, @project %></nav>
<h1>メンバー</h1>
<%= render "shared/errors", record: @membership if @membership %>
<table>
  <thead><tr><th scope="col">名前</th><th scope="col">役割</th><th scope="col">操作</th></tr></thead>
  <tbody>
    <% @memberships.each do |membership| %>
      <tr>
        <th scope="row"><%= membership.user.name %></th>
        <td>
          <% if allowed_to?(:manage, @project) %>
            <%= form_with model: membership, url: project_membership_path(@project, membership), class: "field-row" do |form| %>
              <%= form.select :role, role_options, {}, id: dom_id(membership, :role), aria: { label: "#{membership.user.name}の役割" } %>
              <%= form.submit "変える", class: "button small" %>
            <% end %>
          <% else %>
            <%= Membership.human_attribute_name("role.#{membership.role}") %>
          <% end %>
        </td>
        <td>
          <% if membership.user == Current.user || allowed_to?(:manage, @project) %>
            <%= button_to (membership.user == Current.user ? "抜ける" : "外す"), project_membership_path(@project, membership),
                  method: :delete, class: "button small danger", data: { turbo_confirm: "よろしいですか？" } %>
          <% end %>
        </td>
      </tr>
    <% end %>
  </tbody>
</table>
<% if allowed_to?(:manage, @project) %>
  <h2>招待する</h2>
  <%= form_with url: project_invitations_path(@project), scope: :invitation, class: "field-row" do |form| %>
    <%= form.label :role, "役割" %>
    <%= form.select :role, role_options.reject { |_, role| role == "owner" } %>
    <%= form.submit "招待の URL を作る", class: "button", data: { turbo: false } %>
  <% end %>
<% end %>
```

- `with_lock` で、プロジェクトの行を押さえてから数えています。owner が 2 人いて、同時に抜けると、どちらも「まだ 1 人いる」と判断してしまうからです（第 22 章）
- プロジェクトごと消すときは、`destroyed_by_association` があるので、この検査をしません

### 39-4 の解答

```ruby
# config/routes.rb
resources :projects do
  resources :invitations, only: %i[create]
end
resources :invitations, only: %i[show update], param: :token
```

```ruby
# db/migrate/20261212100000_create_invitations.rb
class CreateInvitations < ActiveRecord::Migration[8.1]
  def change
    create_table :invitations do |t|
      t.references :project, null: false, foreign_key: true
      t.string :role, null: false
      t.string :token_digest, null: false, index: { unique: true }
      t.datetime :expires_at, null: false
      t.timestamps
    end
  end
end
```

```ruby
# app/models/invitation.rb
# プロジェクトへの招待。1 回使うか、3 日たつと消える
class Invitation < ApplicationRecord
  belongs_to :project

  enum :role, { viewer: "viewer", member: "member" }, validate: true

  scope :alive, -> { where(expires_at: Time.current..) }

  def self.issue_token(**attributes)
    token = SecureRandom.urlsafe_base64(32)
    create!(token_digest: digest(token), expires_at: 3.days.from_now, **attributes)
    token
  end

  def self.find_by_token!(token) = alive.find_by!(token_digest: digest(token))
  def self.digest(token) = Digest::SHA256.hexdigest(token)

  # もう入っている人の役割は、変えない
  def accept(user)
    with_lock do
      project.memberships.create_or_find_by!(user: user) { |membership| membership.role = role }
      destroy!
    end
  end
end
```

```ruby
# app/controllers/invitations_controller.rb
class InvitationsController < ApplicationController
  before_action :set_invitation, only: %i[show update]

  # POST /projects/:project_id/invitations　招待の URL を作る
  def create
    @project = find_project(params.expect(:project_id))
    authorize!(:manage, @project)
    token = @project.invitations.issue_token(role: params.expect(invitation: [:role])[:role])
    @url = invitation_url(token)
  end

  # GET /invitations/:token　参加するかをたずねる
  def show
  end

  # PATCH /invitations/:token　参加する
  def update
    @invitation.accept(Current.user)
    redirect_to @invitation.project, notice: t("notices.joined", name: @invitation.project.name), status: :see_other
  end

  private

  def set_invitation
    @token = params.expect(:token)
    @invitation = Invitation.find_by_token!(@token)
  end
end
```

```erb
<%# app/views/invitations/create.html.erb %>
<% content_for :title, "招待の URL" %>
<h1>招待の URL</h1>
<p>次の URL を、招待したい人に送ってください。3 日のあいだ、1 人だけが使えます。この画面を閉じると、もう表示できません。</p>
<p><code><%= @url %></code></p>
<p><%= link_to "メンバーに戻る", project_memberships_path(@project) %></p>
```

- トークンの作り方は、`Session.issue_token` と同じです。表にはハッシュだけを残します
- 招待を開くだけでは、参加しません。メールのソフトは、中の URL を先回りして開くことがあるからです
- メールアドレスで足す作りだと、「この人は登録しているか」を、誰でも調べられてしまいます。招待の URL なら、まだ登録していない人にも送れます

### 39-5 の解答

```ruby
# app/controllers/concerns/supported_app.rb
# 古すぎるアプリには、更新をお願いする
module SupportedApp
  extend ActiveSupport::Concern

  included { before_action :require_supported_app }

  private

  def require_supported_app
    version = request.headers["X-App-Version"].to_s
    minimum = ENV.fetch("MINIMUM_APP_VERSION", "0")
    return if version.empty? || !Gem::Version.correct?(version)
    return if Gem::Version.new(version) >= Gem::Version.new(minimum)

    problem :upgrade_required, "upgrade-required", "新しい版に更新してください", minimum_version: minimum
  end
end
```

`BaseController` で、トークンの確認より**先に**読み込みます。ログインの形が変わったときにも、更新を伝えられるようにするためです。

版は、文字列のまま比べてはいけません。`"1.10" < "1.4"` になってしまいます。`Gem::Version` は、数字ごとに比べます。

### 39-6 の解答

```ruby
# app/jobs/push_job.rb
# 1 台の端末へ、1 つの通知を送る。端末ごとに分けるので、1 台の失敗が、ほかに影響しない
class PushJob < ApplicationJob
  retry_on Push::TemporaryError, wait: :polynomially_longer, attempts: 5
  discard_on ActiveJob::DeserializationError  # ログアウトして、行が消えた

  def perform(session, message)
    Push.deliver(session, **message) if session.push_token
  end
end
```

```ruby
# app/models/push.rb
# 通知の送り口。本番では Apns、手元ではログ、テストでは偽物に差し替える
module Push
  class TemporaryError < StandardError; end

  Result = Data.define(:status, :reason) do
    # この端末には、もう届かない。覚えている宛先を消す
    def gone? = status == 410 || reason == "BadDeviceToken"

    # つながらない（0）、混んでいる、相手の不具合。あとでやり直せば届くかもしれない
    def temporary? = status.zero? || status == 429 || status >= 500
  end

  mattr_accessor :gateway, default: ->(_push_token, message) {
    Rails.logger.info("通知（手元なので送りません）: #{message}")
    Result.new(status: 200, reason: nil)
  }

  # message: { title:, body:, link: }
  def self.deliver(session, **message)
    result = gateway.call(session.push_token, message)
    raise TemporaryError, "#{result.status} #{result.reason}" if result.temporary?

    session.update!(push_token: nil) if result.gone?
    result
  end
end
```

```ruby
# app/models/comment_notification.rb
# コメントが付いたことを、関係のある人の端末に知らせる
class CommentNotification
  def initialize(comment)
    @comment = comment
    @task = comment.task
  end

  # 担当の人と、前にコメントした人。書いた本人、抜けた人、通知を切った人には送らない
  def recipients
    ids = [@task.assignee_id, *@task.comments.distinct.pluck(:author_id)] - [@comment.author_id]
    @task.project.members.where(id: ids, memberships: { muted: false })
  end

  def message
    { title: @task.title, body: "#{@comment.author.name}：#{@comment.body.truncate(100)}", link: "/tasks/#{@task.id}" }
  end

  def deliver
    Session.where(user: recipients).where.not(push_token: nil).find_each do |session|
      PushJob.perform_later(session, message)
    end
  end
end
```

- **1 台につき、1 つのジョブ**に分けました。失敗した端末の分だけをやり直せます
- 410 はやり直しません。何度送っても、結果は同じだからです。やり直すのは、時間がたてば直る失敗だけです
- `retry_on` は、間を少しずつ広げながら、5 回までやり直します。混んでいる相手に、休みなく送り続けないためです
- ログアウトで行が消えていると、ジョブは引数を読み込めません。それは失敗ではないので、`discard_on` で捨てます

## 総合演習

### `Idempotency-Key` を、利用者ごとに

```ruby
# db/migrate/20261213100000_scope_idempotency_keys_to_users.rb
class ScopeIdempotencyKeysToUsers < ActiveRecord::Migration[8.1]
  def change
    # 残っているキーは、1 日で消してよい控え。持ち主が分からないので、先に消す
    reversible { |direction| direction.up { execute "DELETE FROM idempotency_keys" } }

    add_reference :idempotency_keys, :user, null: false, foreign_key: true, index: false
    remove_index :idempotency_keys, :key, unique: true
    add_index :idempotency_keys, %i[user_id key], unique: true
  end
end
```

```ruby
# app/models/idempotency_key.rb
# 同じ頼みが 2 回届いても、仕事は 1 回だけにして、同じ返事を返す
class IdempotencyKey < ApplicationRecord
  class Reused < StandardError; end

  belongs_to :user

  # ブロックは、仕事をして [状態コード, 本文] を返す
  def self.once(user, key, fingerprint)
    transaction do
      insert({ user_id: user.id, key: key, fingerprint: fingerprint }, unique_by: %i[user_id key])
      record = lock.find_by!(user: user, key: key)  # 2 つ目は、ここで待つ
      raise Reused if record.fingerprint != fingerprint

      record.finish(*yield) if record.response_status.nil?
      record
    end
  end

  def finish(status, body)
    update!(response_status: status, response_body: body)
  end
end
```

`IdempotentRequests` では、`IdempotencyKey.once(Current.user, key, fingerprint)` と呼びます。

### 説明書の全体

```yaml
openapi: 3.1.0
info:
  title: タスク管理 API
  version: 1.0.0
security:
  - bearer: []
paths:
  /api/v1/session:
    get:
      summary: トークンがまだ使えるかを確かめる
      responses:
        "200": { $ref: "#/components/responses/CurrentUser" }
        default: { $ref: "#/components/responses/Problem" }
    post:
      summary: ログインして、トークンを受け取る
      security: []
      requestBody:
        content: { application/json: { schema: { $ref: "#/components/schemas/SessionInput" } } }
      responses:
        "201": { $ref: "#/components/responses/SignedIn" }
        default: { $ref: "#/components/responses/Problem" }
    delete:
      summary: この端末だけ、ログアウトする
      responses:
        "204": { description: ログアウトした }
  /api/v1/apple_session:
    post:
      summary: Sign in with Apple でログインする
      security: []
      requestBody:
        content: { application/json: { schema: { $ref: "#/components/schemas/AppleSessionInput" } } }
      responses:
        "201": { $ref: "#/components/responses/SignedIn" }
        default: { $ref: "#/components/responses/Problem" }
  /api/v1/session/push_token:
    put:
      summary: 通知の宛先を預ける。起動するたびに送ってよい
      requestBody:
        content: { application/json: { schema: { $ref: "#/components/schemas/PushTokenInput" } } }
      responses:
        "204": { description: 預かった }
    delete:
      summary: 通知を止める
      responses:
        "204": { description: 止めた }
  /api/v1/projects:
    get:
      summary: 入っているプロジェクトの一覧
      responses:
        "200":
          description: 一覧
          content: { application/json: { schema: { $ref: "#/components/schemas/ProjectList" } } }
  /api/v1/projects/{id}:
    parameters: [{ $ref: "#/components/parameters/Id" }]
    get:
      summary: プロジェクトと、その進み具合
      responses:
        "200":
          description: 1 件
          content: { application/json: { schema: { $ref: "#/components/schemas/Project" } } }
        default: { $ref: "#/components/responses/Problem" }
  /api/v1/projects/{project_id}/tasks:
    parameters: [{ name: project_id, in: path, required: true, schema: { type: integer } }]
    get:
      summary: 締め切りの近い順に、タスクを返す
      parameters:
        - { name: status, in: query, schema: { $ref: "#/components/schemas/Status" } }
        - { name: limit, in: query, schema: { type: integer, minimum: 1, maximum: 100, default: 20 } }
        - { name: cursor, in: query, description: 前の応答の next_cursor, schema: { type: string } }
      responses:
        "200":
          description: タスクの一覧
          content: { application/json: { schema: { $ref: "#/components/schemas/TaskList" } } }
        default: { $ref: "#/components/responses/Problem" }
    post:
      summary: タスクを作る
      parameters:
        - name: Idempotency-Key
          in: header
          description: 送り直しても 2 件作らないための、毎回違う文字
          schema: { type: string }
      requestBody:
        content: { application/json: { schema: { $ref: "#/components/schemas/TaskInput" } } }
      responses:
        "201": { $ref: "#/components/responses/Task" }
        default: { $ref: "#/components/responses/Problem" }
  /api/v1/tasks/{id}:
    parameters: [{ $ref: "#/components/parameters/Id" }]
    get:
      summary: タスクを 1 件返す
      responses:
        "200": { $ref: "#/components/responses/Task" }
        default: { $ref: "#/components/responses/Problem" }
    patch:
      summary: 送った項目だけを変える
      requestBody:
        content: { application/json: { schema: { $ref: "#/components/schemas/TaskInput" } } }
      responses:
        "200": { $ref: "#/components/responses/Task" }
        default: { $ref: "#/components/responses/Problem" }
    delete:
      summary: タスクを消す
      responses:
        "204": { description: 消した }
        default: { $ref: "#/components/responses/Problem" }
  /api/v1/tasks/{task_id}/completion:
    parameters: [{ $ref: "#/components/parameters/TaskId" }]
    put:
      summary: 終わりにする。何度送っても結果は同じ
      responses:
        "200": { $ref: "#/components/responses/Task" }
        default: { $ref: "#/components/responses/Problem" }
    delete:
      summary: これからに戻す
      responses:
        "200": { $ref: "#/components/responses/Task" }
        default: { $ref: "#/components/responses/Problem" }
  /api/v1/tasks/{task_id}/comments:
    parameters: [{ $ref: "#/components/parameters/TaskId" }]
    get:
      summary: コメントを、書いた順に返す
      responses:
        "200":
          description: 一覧
          content: { application/json: { schema: { $ref: "#/components/schemas/CommentList" } } }
        default: { $ref: "#/components/responses/Problem" }
    post:
      summary: コメントを書く
      requestBody:
        content: { application/json: { schema: { $ref: "#/components/schemas/CommentInput" } } }
      responses:
        "201":
          description: 書いたコメント
          content: { application/json: { schema: { $ref: "#/components/schemas/Comment" } } }
        default: { $ref: "#/components/responses/Problem" }
components:
  securitySchemes:
    bearer: { type: http, scheme: bearer }
  parameters:
    Id: { name: id, in: path, required: true, schema: { type: integer } }
    TaskId: { name: task_id, in: path, required: true, schema: { type: integer } }
  responses:
    Task:
      description: タスク 1 件
      content: { application/json: { schema: { $ref: "#/components/schemas/Task" } } }
    SignedIn:
      description: トークンと、ログインした人
      content: { application/json: { schema: { $ref: "#/components/schemas/SignedIn" } } }
    CurrentUser:
      description: ログインしている人
      content: { application/json: { schema: { $ref: "#/components/schemas/CurrentUser" } } }
    Problem:
      description: 失敗
      content: { application/problem+json: { schema: { $ref: "#/components/schemas/Problem" } } }
  schemas:
    Status: { type: string, enum: [todo, doing, done], description: 値は、増えることがある }
    Person:
      type: object
      additionalProperties: false
      required: [id, name]
      properties:
        id: { type: integer }
        name: { type: string }
    SessionInput:
      type: object
      required: [email, password]
      properties:
        email: { type: string }
        password: { type: string }
    AppleSessionInput:
      type: object
      required: [identity_token, nonce]
      properties:
        identity_token: { type: string }
        nonce: { type: string, description: Apple に渡したハッシュの、元の値 }
        name: { type: string, description: 初めてのときだけ受け取れる名前 }
    PushTokenInput:
      type: object
      required: [push_token]
      properties:
        push_token: { type: string }
    SignedIn:
      type: object
      additionalProperties: false
      required: [token, user]
      properties:
        token: { type: string }
        user: { $ref: "#/components/schemas/Person" }
    CurrentUser:
      type: object
      additionalProperties: false
      required: [user]
      properties:
        user: { $ref: "#/components/schemas/Person" }
    Project:
      type: object
      additionalProperties: false
      required: [id, name, archived, progress]
      properties:
        id: { type: integer }
        name: { type: string }
        archived: { type: boolean }
        progress:
          type: object
          required: [done, total]
          properties:
            done: { type: integer }
            total: { type: integer }
    ProjectList:
      type: object
      additionalProperties: false
      required: [projects]
      properties:
        projects: { type: array, items: { $ref: "#/components/schemas/Project" } }
    Task:
      type: object
      additionalProperties: false
      required: [id, project_id, title, notes, status, due_on, completed_at, assignee, labels, comments_count]
      properties:
        id: { type: integer }
        project_id: { type: integer }
        title: { type: string }
        notes: { type: string }
        status: { $ref: "#/components/schemas/Status" }
        due_on: { type: [string, "null"], format: date }
        completed_at: { type: [string, "null"], format: date-time }
        assignee:
          oneOf:
            - $ref: "#/components/schemas/Person"
            - type: "null"
        labels: { type: array, items: { type: string } }
        comments_count: { type: integer }
    TaskList:
      type: object
      additionalProperties: false
      required: [tasks, next_cursor]
      properties:
        tasks: { type: array, items: { $ref: "#/components/schemas/Task" } }
        next_cursor: { type: [string, "null"], description: 続きがなければ null }
    TaskInput:
      type: object
      properties:
        title: { type: string, maxLength: 100 }
        notes: { type: string, maxLength: 5000 }
        status: { $ref: "#/components/schemas/Status" }
        due_on: { type: [string, "null"], format: date }
        assignee_id: { type: [integer, "null"], description: 同じプロジェクトのメンバー }
        labels: { type: array, items: { type: string, maxLength: 20 } }
    Comment:
      type: object
      additionalProperties: false
      required: [id, body, author, created_at]
      properties:
        id: { type: integer }
        body: { type: string }
        author: { $ref: "#/components/schemas/Person" }
        created_at: { type: string, format: date-time }
    CommentList:
      type: object
      additionalProperties: false
      required: [comments]
      properties:
        comments: { type: array, items: { $ref: "#/components/schemas/Comment" } }
    CommentInput:
      type: object
      required: [body]
      properties:
        body: { type: string, maxLength: 2000 }
    Problem:
      type: object
      required: [type, title, status]
      properties:
        type: { type: string }
        title: { type: string }
        status: { type: integer }
        minimum_version: { type: string, description: 426 のときだけ }
        errors:
          type: array
          items:
            type: object
            required: [field, code, message]
            properties:
              field: { type: string }
              code: { type: string }
              message: { type: string }
```

### アプリの通信の部分

Swift の例です。画面のコードは、自由に作ってください。

```swift
import Foundation

/// トークンの置き場所。アプリでは Keychain に、確かめるときはメモリーに置く
protocol TokenStore: AnyObject, Sendable {
    var token: String? { get set }
}

struct Problem: Decodable, Error {
    struct Field: Decodable { let field: String; let code: String; let message: String }

    let type: String
    let title: String
    let status: Int
    var errors: [Field]?
    var minimumVersion: String?
}

/// 画面が知りたいのは、「で、どうすればよいか」
enum ClientError: Error {
    case offline                       // つながらない。あとでやり直す
    case signedOut                     // ログインの画面へ
    case needsUpdate                   // 更新のお願いを出す
    case busy(seconds: Int)            // 待ってから
    case rejected(Problem)             // 欄の下や、お知らせに出す
    case broken(requestID: String?)    // サーバーの不具合。問い合わせ番号を出す
}

struct Person: Decodable, Equatable { let id: Int; let name: String }
struct Project: Decodable, Identifiable {
    struct Progress: Decodable { let done: Int; let total: Int }
    let id: Int
    let name: String
    let progress: Progress
}

struct TaskItem: Decodable, Identifiable {
    enum Status: String, Decodable {
        case todo, doing, done, unknown

        init(from decoder: Decoder) throws {
            self = Status(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
        }
    }

    let id: Int
    let title: String
    let status: Status
    let dueOn: String?
    let assignee: Person?
    let labels: [String]
    let commentsCount: Int
}

struct TasksClient: Sendable {
    let baseURL: URL
    let version: String
    let store: any TokenStore

    // MARK: ログイン

    func signIn(email: String, password: String) async throws -> Person {
        struct SignedIn: Decodable { let token: String; let user: Person }
        store.token = nil
        let result: SignedIn = try await send("POST", "session", body: ["email": email, "password": password])
        store.token = result.token
        return result.user
    }

    func signOut() async throws {
        try await sendIgnoringBody("DELETE", "session")
        store.token = nil
    }

    // MARK: タスク

    func projects() async throws -> [Project] {
        struct List: Decodable { let projects: [Project] }
        let list: List = try await send("GET", "projects")
        return list.projects
    }

    func tasks(projectID: Int, cursor: String?) async throws -> (tasks: [TaskItem], next: String?) {
        struct List: Decodable { let tasks: [TaskItem]; let nextCursor: String? }
        let query = cursor.map { [URLQueryItem(name: "cursor", value: $0)] } ?? []
        let list: List = try await send("GET", "projects/\(projectID)/tasks", query: query)
        return (list.tasks, list.nextCursor)
    }

    /// 返事が届かなくても、同じキーで 3 回まで送り直す。2 件はできない
    func createTask(projectID: Int, title: String, key: UUID = UUID()) async throws -> TaskItem {
        for attempt in 1... {
            do {
                return try await send(
                    "POST", "projects/\(projectID)/tasks", body: ["title": title],
                    headers: ["Idempotency-Key": key.uuidString]
                )
            } catch ClientError.offline where attempt < 3 {
                try await Task.sleep(for: .seconds(attempt))
            }
        }
        throw ClientError.offline
    }

    func setDone(_ done: Bool, taskID: Int) async throws -> TaskItem {
        try await send(done ? "PUT" : "DELETE", "tasks/\(taskID)/completion")
    }

    // MARK: 通信

    private func send<Response: Decodable>(
        _ method: String, _ path: String, query: [URLQueryItem] = [],
        body: [String: String]? = nil, headers: [String: String] = [:]
    ) async throws -> Response {
        let data = try await perform(method, path, query: query, body: body, headers: headers)
        return try Self.decoder.decode(Response.self, from: data)
    }

    private func sendIgnoringBody(_ method: String, _ path: String) async throws {
        _ = try await perform(method, path, query: [], body: nil, headers: [:])
    }

    private func perform(
        _ method: String, _ path: String, query: [URLQueryItem], body: [String: String]?, headers: [String: String]
    ) async throws -> Data {
        var url = baseURL.appending(path: path)
        if !query.isEmpty { url.append(queryItems: query) }
        var request = URLRequest(url: url, timeoutInterval: 15)
        request.httpMethod = method
        request.setValue(version, forHTTPHeaderField: "X-App-Version")
        if let token = store.token { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        if let body {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONEncoder().encode(body)
        }
        headers.forEach { request.setValue($1, forHTTPHeaderField: $0) }

        let answer: (Data, URLResponse)
        do {
            answer = try await URLSession.shared.data(for: request)
        } catch is URLError {
            throw ClientError.offline
        }
        guard let http = answer.1 as? HTTPURLResponse else { throw ClientError.offline }
        guard 200..<300 ~= http.statusCode else { throw error(from: http, answer.0) }
        return answer.0
    }

    private func error(from response: HTTPURLResponse, _ data: Data) -> ClientError {
        let problem = try? Self.decoder.decode(Problem.self, from: data)
        switch response.statusCode {
        case 401 where problem?.type == "/problems/unauthenticated": return .signedOut
        case 426: return .needsUpdate
        case 429: return .busy(seconds: Int(response.value(forHTTPHeaderField: "Retry-After") ?? "") ?? 60)
        case 400..<500: return problem.map(ClientError.rejected) ?? .broken(requestID: nil)
        default: return .broken(requestID: response.value(forHTTPHeaderField: "X-Request-Id"))
        }
    }

    private static var decoder: JSONDecoder {
        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        decoder.dateDecodingStrategy = .iso8601
        return decoder
    }
}
```

- 失敗を、状態コードではなく「アプリがすること」で分けました。画面は、`ClientError` の 6 つだけを知っていれば足ります
- トークンの置き場所は `TokenStore` として外に出しました。アプリでは Keychain を、確かめるときはメモリーを使います
- 送り直すのは、`Idempotency-Key` を付けた作成だけです。途中で切れて、届いたかどうか分からないときのためです
- `X-Request-Id` は、サーバーのログの番号です。「うまくいきません」という問い合わせに、この番号があると、1 行で原因にたどり着けます

これを動かして確かめるプログラムです。サーバーを起動してから実行します。

```swift
import Foundation

final class MemoryStore: TokenStore, @unchecked Sendable { var token: String? }

let store = MemoryStore()
let client = TasksClient(baseURL: URL(string: CommandLine.arguments.dropFirst().first ?? "http://localhost:3000/api/v1")!, version: "1.0.0", store: store)

func failure(_ name: String, _ work: () async throws -> Void) async {
    do { try await work(); print("\(name): 失敗するはずが、成功した") } catch { print("\(name): \(error)") }
}

await failure("ログイン前") { _ = try await client.projects() }
await failure("パスワード違い") { _ = try await client.signIn(email: "yamada@example.com", password: "chigau") }
print("ログイン:", try await client.signIn(email: "yamada@example.com", password: "kore-ha-temoto-dake").name)
let home = try await client.projects()[0]
print("プロジェクト:", home.name, home.progress)
let key = UUID()
let first = try await client.createTask(projectID: home.id, title: "Swift から", key: key)
let second = try await client.createTask(projectID: home.id, title: "Swift から", key: key)
print("同じキーで 2 回:", first.id == second.id)
print("完了:", try await client.setDone(true, taskID: first.id).status, try await client.setDone(false, taskID: first.id).status)
print("一覧:", try await client.tasks(projectID: home.id, cursor: nil).tasks.map(\.title))
await failure("題名が空") { _ = try await client.createTask(projectID: home.id, title: "") }
await failure("よそのもの") { _ = try await client.tasks(projectID: 0, cursor: nil) }
let old = TasksClient(baseURL: client.baseURL, version: "0.1", store: store)
await failure("古い版") { _ = try await old.projects() }
let nowhere = TasksClient(baseURL: URL(string: "http://127.0.0.1:9/")!, version: "1.0.0", store: store)
await failure("つながらない") { _ = try await nowhere.projects() }
try await client.signOut()
await failure("ログアウト後") { _ = try await client.projects() }
```

```text
ログイン前: signedOut
ログイン: 山田
プロジェクト: 家のこと Progress(done: 1, total: 3)
同じキーで 2 回: true
完了: done todo
つながらない: offline
ログアウト後: signedOut
```

出力は、一部だけを載せています。

---

[前へ：第7部 総合演習](capstone.md) ｜ [目次](../README.md) ｜ [次へ：第8部 セキュリティ](../part08/README.md)
