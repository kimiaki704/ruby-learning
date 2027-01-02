# 第 39 章　認可とアプリ連携：「してよいか」を決める

## この章のゴール

- 「見てよいものだけから探す」書き方で、ほかの人のデータを守れる
- 役割ごとにしてよいことを、1 か所にまとめられる
- 権限の表を、そのままテストにできる
- プッシュ通知の流れを説明し、サーバーから送れる
- 古いアプリを動かしたまま、サーバーを変えていける

## iOS の視点

アプリでは、権限のない人に「消す」ボタンを見せませんでした。サーバーから見ると、それは守りになっていません。ボタンがなくても、`curl` を使えば同じリクエストを送れるからです。**ボタンを隠すのは親切、サーバーで断るのが守り**です。

この章の後半では、いつも受け取る側だったプッシュ通知を、送る側に回ります。

## 番号を変えるだけで見えてしまう

いまのアプリは、ログインさえすれば、誰でも全部のプロジェクトを見られます。`/projects/1` の番号を 2 に変えるだけです。難しい攻撃ではありません。それなのに、Web の弱点の中でいちばん多く見つかっています（OWASP Top 10 の 1 位「アクセス制御の不備」）。

直すには、2 つのことが要ります。**誰が入っているか**の記録と、**そこからしか探さない**書き方です。

```ruby
# db/migrate/20261211100000_create_memberships.rb
class CreateMemberships < ActiveRecord::Migration[8.1]
  def up
    create_table :memberships do |t|
      t.references :project, null: false, foreign_key: true, index: false
      t.references :user, null: false, foreign_key: true
      t.string :role, null: false
      t.timestamps
      t.index %i[project_id user_id], unique: true
      t.check_constraint "role IN ('viewer', 'member', 'owner')"
    end

    # これまでは誰でも全部を触れた。全員を owner にしておき、あとで外す
    execute <<~SQL
      INSERT INTO memberships (project_id, user_id, role, created_at, updated_at)
      SELECT projects.id, users.id, 'owner', now(), now() FROM projects CROSS JOIN users
    SQL
  end

  def down = drop_table(:memberships)
end
```

```ruby
# app/models/membership.rb
# 誰が、どのプロジェクトに、どんな役割で入っているか
class Membership < ApplicationRecord
  belongs_to :project
  belongs_to :user

  enum :role, { viewer: "viewer", member: "member", owner: "owner" }, validate: true
  validates :user_id, uniqueness: { scope: :project_id }
end
```

```ruby
# app/models/project.rb に足す
has_many :memberships, dependent: :destroy
has_many :members, through: :memberships, source: :user

# app/models/user.rb に足す
has_many :memberships, dependent: :destroy
has_many :projects, through: :memberships

# 入っているプロジェクトのタスク
def visible_tasks = Task.where(project_id: memberships.select(:project_id))
```

プロジェクトを作った人は、最初の owner になります。`ProjectDraft` に `owner` を渡し、`project.memberships.new(user: owner, role: :owner)` を一緒に作ってください。

## 2 つの関門

![見てよいものから探し、見つからなければ 404。役割が足りなければ 403](../images/ch39-1.png)

**動かせる図**：[2 つの関門](https://kimiaki704.github.io/ruby-learning/part07/ch39-authorization.html#ch39-gates)

```ruby
# app/controllers/concerns/authorization.rb
# 見てよいものだけから探し、してよいことだけをさせる
module Authorization
  extend ActiveSupport::Concern

  class Forbidden < StandardError; end

  included do
    rescue_from(Forbidden) { forbidden }
  end

  private

  def find_project(id) = Current.user.projects.find(id)
  def find_task(id) = Current.user.visible_tasks.find(id)

  def authorize!(action, project)
    raise Forbidden unless allowed_to?(action, project)
  end

  def allowed_to?(action, project)
    @policies ||= {}
    (@policies[project.id] ||= ProjectPolicy.new(Current.user, project)).allow?(action)
  end
end
```

`Project.find(params[:id])` は、「あるか」だけを調べます。`Current.user.projects.find(params[:id])` は、「自分のものの中にあるか」を調べます。ほかの人の番号を送られても、ないのと同じ 404 になります。403 だと、「その番号のプロジェクトはある」と教えてしまいます。

画面と API の両方の土台で、`include Authorization` します。探すところを全部書き換えたら、残っていないかを確かめます。

```bash
grep -rnE "(Project|Task|Comment)\.find" app/controllers
```

何も出なければ終わりです。この先も、`Project.find` は書きません。

### 役割で決める

|  | 見る | タスクを書く | コメントする | 名前を変える・消す・人を入れる |
| --- | --- | --- | --- | --- |
| viewer（見るだけ） | ○ |  |  |  |
| member（書ける） | ○ | ○ | ○ |  |
| owner（管理できる） | ○ | ○ | ○ | ○ |

表を、そのままコードにします。

```ruby
# app/models/project_policy.rb
# 役割ごとに、してよいこと。見るだけなら、メンバーであれば足りる
class ProjectPolicy
  RULES = {
    "viewer" => [],
    "member" => %i[edit_tasks comment],
    "owner" => %i[edit_tasks comment manage]
  }.freeze

  def initialize(user, project)
    @role = project.memberships.find_by(user: user)&.role
  end

  def allow?(action) = RULES.fetch(@role, []).include?(action)
end
```

`if user.owner?` を、あちこちに書かないでください。役割が 1 つ増えたときに、直す場所が分からなくなります。コントローラには、**何をしたいか**だけを書きます。

```ruby
class TasksController < ApplicationController
  before_action :set_task, only: %i[show edit update destroy]
  before_action :set_project, only: %i[new create]
  before_action -> { authorize!(:edit_tasks, @project) }, except: :show

  def show
    @comments = @task.comments.includes(:author).order(:id)
    @comment = Comment.new
  end

  # GET /projects/:project_id/tasks/new
  def new
    @task = @project.tasks.new
  end

  # POST /projects/:project_id/tasks
  def create
    @task = @project.tasks.new(task_params)
    if @task.save
      redirect_to @task.project, notice: t("notices.created", name: @task.title)
    else
      render :new, status: :unprocessable_content
    end
  end
```

ビューでも同じ `allowed_to?` を使い、押せないボタンを隠します。

```erb
<%= link_to "名前を変える", edit_project_path(@project) if allowed_to?(:manage, @project) %>
```

断るときの見せ方だけは、画面と API で違います。`ApplicationController` の `forbidden` は 403 のページを、`BaseController` の `forbidden` は `problem(:forbidden, …)` を返します。

この仕組みを広げた gem に、Pundit があります。考え方は同じなので、決まりが増えて手に負えなくなったら、移ってください。

## 漏れやすい所

`find` を直しただけでは、まだ漏れます。

- **選択肢。** 担当者を選ぶ欄に `User.order(:name)` と書いていました。全員の名前が見えます。`task.project.members` に直します。ラベルの候補も、そのプロジェクトで使っているものだけにします
- **送られてくる番号。** 担当者に、よそのプロジェクトの人の番号を送れます。モデルの検証を、「いる人か」から「メンバーか」に変えます
- **一覧の件数や、検索。** 「3 件見つかりました」だけでも、あることは伝わります
- **人の一覧。** 全員のメールアドレスが並ぶ `/users` は、もう要りません。消しました
- **リアルタイムの接続。** `turbo_stream_from @project` の名前は、署名されています。画面を見られない人は、名前を手に入れられません。それでも、抜けた人の開きっぱなしの画面には、合図が届き続けます。第 34 章で「中身ではなく、読み直しの合図だけを送る」としたのは、このためでもあります。読み直すと、404 になります

```ruby
# app/models/task.rb（一部）
validate :assignee_is_a_member, if: -> { assignee_id && (assignee_id_changed? || project_id_changed?) }
```

## 表を、そのままテストにする

権限のテストは、抜けやすい所です。「できること」は試しても、「できないこと」は試し忘れるからです。人と操作の表を作り、全部のマスを確かめます。

```ruby
require "test_helper"

# 誰が、何をできるか。表のとおりに、画面と API の両方を確かめる
class AuthorizationTest < ActionDispatch::IntegrationTest
  # よその人、見るだけ、書ける、管理できる
  PEOPLE = %i[tanaka suzuki sato yamada].freeze
  BEARER = ->(user) { { "Authorization" => "Bearer #{user.sessions.issue_token}" } }

  {
    "見る" => [[404, 200, 200, 200], -> { get project_url(projects(:home)) }],
    "タスクを見る" => [[404, 200, 200, 200], -> { get task_url(tasks(:milk)) }],
    "タスクを足す" => [[404, 403, 302, 302], -> { post project_tasks_url(projects(:home)), params: { task: { title: "卵" } } }],
    "タスクを変える" => [[404, 403, 303, 303], -> { patch task_url(tasks(:milk)), params: { task: { title: "豆乳" } } }],
    "完了にする" => [[404, 403, 303, 303], -> { post task_completion_url(tasks(:milk)) }],
    "コメントする" => [[404, 403, 302, 302], -> { post task_comments_url(tasks(:milk)), params: { comment: { body: "はい" } } }],
    "CSV を取り込む" => [[404, 403, 200, 200], -> { get new_project_import_url(projects(:home)) }],
    "名前を変える" => [[404, 403, 403, 303], -> { patch project_url(projects(:home)), params: { project: { name: "家" } } }],
    "しまう" => [[404, 403, 403, 303], -> { post project_archive_url(projects(:home)) }],
    "消す" => [[404, 403, 403, 303], -> { delete project_url(projects(:home)) }]
  }.each do |name, (expected, action)|
    test "画面：#{name}" do
      actual = PEOPLE.map do |person|
        sign_in_as users(person)
        instance_exec(&action)
        response.status
      end
      assert_equal expected, actual
    end
  end
```

`PEOPLE` の順番に、結果の数字が並んでいます。よその人は 404、見るだけの人は 403。新しい操作を足したら、1 行足します。API も同じ形で、もう 1 つ表を作ってください。

もう 1 つ、「どこにも出ない」ことを確かめるテストも役に立ちます。

```ruby
# test/integration/authorization_test.rb（一部）
test "よそのプロジェクトの名前も、ラベルも、人も、どこにも出ない" do
  secret = Project.create!(name: "秘密の計画")
  secret.memberships.create!(user: users(:tanaka), role: :owner)
  secret.tasks.create!(title: "極秘のタスク", assignee: users(:tanaka), label_names: "極秘")

  sign_in_as users(:yamada)
  [root_url, project_url(projects(:home)), new_project_task_url(projects(:home))].each do |url|
    get url
    assert_response :success
    assert_no_match(/秘密|極秘|田中/, response.body)
  end
end
```

どこの画面から漏れるかは、前もって分かりません。目立つ言葉を入れておき、どのページにも出てこないことを調べます。

## プッシュ通知

![アプリが宛先を受け取り、サーバーに預ける。サーバーは APNs に頼んで届けてもらう](../images/ch39-2.png)

サーバーから iPhone へ、直接はつなげません。必ず Apple のサーバー（APNs）に頼みます。Android なら、Google の FCM です。Flutter で両方に送るなら、FCM に任せると 1 つの書き方で済みます。ここでは、iOS の仕組みがよく見える APNs へ直接送ります。

### 宛先を預かる

宛先は、人ではなく<strong>ログイン（`sessions` の 1 行）</strong>に付けます。

```ruby
# app/controllers/api/v1/push_tokens_controller.rb
class Api::V1::PushTokensController < Api::V1::BaseController
  # PUT /api/v1/session/push_token　{ "push_token": "…" }　起動するたびに送ってよい
  def update
    push_token = params.expect(:push_token)
    Session.transaction do
      # 同じ端末で、前の人がログアウトせずに入れ替わっていたら、前の人の分を外す
      Session.where(push_token: push_token).where.not(id: Current.session.id).update_all(push_token: nil)
      Current.session.update!(push_token: push_token)
    end
    head :no_content
  end

  def destroy
    Current.session.update!(push_token: nil)
    head :no_content
  end
end
```

こうすると、ログアウトして行が消えれば、通知も止まります。人に付けておくと、機種を譲ったあとも、前の人の通知が届き続けます。

宛先は、アプリの入れ直しなどで変わります。アプリは、起動するたびに送ってください。

### 送る

```ruby
# app/models/push.rb
# 通知の送り口。本番では Apns、手元ではログ、テストでは偽物に差し替える
module Push
  Result = Data.define(:status, :reason) do
    # この端末には、もう届かない。覚えている宛先を消す
    def gone? = status == 410 || reason == "BadDeviceToken"
  end

  mattr_accessor :gateway, default: ->(_push_token, message) {
    Rails.logger.info("通知（手元なので送りません）: #{message}")
    Result.new(status: 200, reason: nil)
  }

  # message: { title:, body:, link: }
  def self.deliver(session, **message)
    result = gateway.call(session.push_token, message)
    session.update!(push_token: nil) if result.gone?
    result
  end
end
```

```ruby
# app/models/apns.rb
# Apple の通知サーバー（APNs）へ送る。HTTP/2 でしか受け付けてくれない
class Apns
  def initialize(key:, key_id:, team_id:, topic:, host: "api.push.apple.com", **options)
    @key = OpenSSL::PKey::EC.new(key)
    @key_id = key_id
    @team_id = team_id
    @topic = topic  # アプリの Bundle ID
    @host = host
    @options = options
  end

  def call(push_token, message)
    response = Typhoeus.post(
      "https://#{@host}/3/device/#{push_token}",
      http_version: :httpv2_0, connecttimeout: 3, timeout: 10, **@options,
      headers: {
        "authorization" => "bearer #{identity}", "apns-topic" => @topic, "apns-push-type" => "alert",
        "apns-collapse-id" => message[:link].first(64)  # 同じ通知はまとめる
      },
      body: { aps: { alert: message.slice(:title, :body), sound: "default" }, link: message[:link] }.to_json
    )
    reason = JSON.parse(response.body)["reason"] if response.body.present?
    Push::Result.new(status: response.code, reason: reason)
  end

  private

  # 自分が誰かを示す、署名した身分証。1 時間で切れ、20 分より短い間隔で作り直すと断られる
  def identity
    Rails.cache.fetch("apns/#{@key_id}", expires_in: 40.minutes) do
      JWT.encode({ iss: @team_id, iat: Time.now.to_i }, @key, "ES256", { kid: @key_id })
    end
  end
end
```

- APNs は HTTP/2 でしか話せません。Ruby の `Net::HTTP` は HTTP/1.1 までなので、`typhoeus` を使います（`Gemfile` に `gem "typhoeus", "1.8.0"`）
- 身分証は、第 38 章の JWT と同じ形です。こんどは、自分が署名する側です
- 410 は、「アプリが消された」という返事です。覚えておいても無駄なので、消します

```ruby
# app/models/comment_notification.rb
# コメントが付いたことを、関係のある人の端末に知らせる
class CommentNotification
  def initialize(comment)
    @comment = comment
    @task = comment.task
  end

  # 担当の人と、前にコメントした人。書いた本人と、もうメンバーでない人には送らない
  def recipients
    ids = [@task.assignee_id, *@task.comments.distinct.pluck(:author_id)] - [@comment.author_id]
    @task.project.members.where(id: ids)
  end

  def deliver
    Session.where(user: recipients).where.not(push_token: nil).find_each do |session|
      Push.deliver(session, title: @task.title, body: "#{@comment.author.name}：#{@comment.body.truncate(100)}", link: "/tasks/#{@task.id}")
    end
  end
end
```

`Comment` に `after_create_commit { CommentNotificationJob.perform_later(self) }` と書き、仕事はジョブに任せます。Apple の返事を待つあいだ、利用者を待たせないためです（第 45 章）。

`recipients` は、送る直前に**いまのメンバー**から選んでいます。抜けた人に、題名やコメントが届いてはいけません。通知の文は、ロック画面にも、Apple のサーバーにも残ります。人に見られて困るものは載せず、「新しいコメントがあります」だけにする手もあります。

鍵（`.p8` の中身）は環境変数で渡します。鍵がない手元では、ログに出るだけです。

## アプリと Web をつなぐ

メールの中の `https://…/tasks/5` を押すと、アプリが開くようにできます（ユニバーサルリンク）。同じ持ち主だと示すファイルを、決まった場所に置きます。

```ruby
# app/controllers/app_links_controller.rb
# アプリとこのサイトの持ち主が同じことを、iPhone に示す
class AppLinksController < ApplicationController
  allow_unauthenticated_access

  def show
    app = "#{ENV["APPLE_TEAM_ID"]}.#{ENV["APPLE_CLIENT_ID"]}"
    render json: {
      applinks: { details: [{ appIDs: [app], components: [{ "/": "/tasks/*" }, { "/": "/projects/*" }] }] },
      webcredentials: { apps: [app] }
    }
  end
end
```

```ruby
# config/routes.rb
get "/.well-known/apple-app-site-association", to: "app_links#show"
```

`webcredentials` は、パスキーとパスワードの自動入力に使われます。iPhone は、このファイルを Apple のサーバー経由で取りに行きます。ログインなしで、JSON として返してください。

## 古いアプリと付き合う

サーバーは、一瞬で全員が新しくなります。アプリは違います。何か月も前の版が、いつまでも話しかけてきます。

1. **最初の版から、版の番号を送る。** `X-App-Version: 1.4.0` のようなヘッダーです。あとから足しても、古い版には付きません
2. **最初の版から、止める手段を入れる。** サーバーが 426 を返したら、「更新してください」の画面を出すようにしておきます（演習 39-5）。危険な不具合が見つかったときの、最後の手段です
3. **足すだけの変更で進む。** 第 35 章の表のとおりです
4. **消す前に、数える。** 古い項目を使う版が、何人残っているかをログで調べます。「もう使われていないはず」を、数字で確かめてから消します

アプリの側にも、約束があります。知らない項目は読み飛ばし、知らない選択肢は「そのほか」として扱います。

```swift
enum Status: String, Decodable {
    case todo, doing, done, unknown

    init(from decoder: Decoder) throws {
        let text = try decoder.singleValueContainer().decode(String.self)
        self = Status(rawValue: text) ?? .unknown
    }
}
```

これを最初の版に入れておけば、サーバーで選択肢を増やしても、一覧が丸ごと消えることはありません。

## まとめ

- 「自分のものの中から」探す。見つからなければ 404
- してよいことは、役割の表に 1 か所だけ書く
- 権限のテストは、できないことまで表で確かめる
- 通知の宛先はログインに付け、届かなくなったら消す
- 版の番号と止める手段は、アプリの最初の版から入れておく

## 演習課題

### 39-1 ★ 何番が返るか

佐藤さん（member）が送りました。状態コードと、その理由を答えてください。

1. 入っていないプロジェクトの `GET /projects/9`
2. 入っているプロジェクトの `DELETE /projects/1`
3. 自分が書いたコメントの `DELETE`
4. 山田さんが書いたコメントの `DELETE`
5. ログアウトしたあとの `GET /api/v1/projects`
6. 担当者に、よそのプロジェクトの人の番号を入れた `PATCH /api/v1/tasks/5`

### 39-2 ★ 穴を探す

それぞれ、何ができてしまいますか。直してください。

```ruby
# 1
def destroy
  Comment.find(params[:id]).destroy!
end

# 2
params.expect(task: %i[title notes project_id])

# 3　ログインしていれば、誰でも呼べる
@project.memberships.create!(params.expect(membership: %i[user_id role]))

# 4
@tasks = Task.where("title LIKE ?", "%#{Task.sanitize_sql_like(params[:q])}%").limit(20)

# 5　アクションは、edit、update、destroy の 3 つ
before_action :authorize_manage, only: %i[edit destroy]
```

### 39-3 ★★ メンバーを管理する

`/projects/1/memberships` に、メンバーの一覧と、役割を変える・外すを作ってください。owner が 1 人もいないプロジェクトを、残してはいけません。

```ruby
# test/integration/memberships_test.rb
require "test_helper"

class MembershipsTest < ActionDispatch::IntegrationTest
  test "メンバーなら一覧を見られる。役割を変えられるのは、管理している人だけ" do
    assert_equal [404, 200], %i[tanaka suzuki].map { |person| as(person) { get project_memberships_url(projects(:home)) } }

    as(:sato) { change_role :home_suzuki, "member" }
    assert_response :forbidden
    as(:yamada) { change_role :home_suzuki, "member" }
    assert_redirected_to project_memberships_url(projects(:home))
    assert memberships(:home_suzuki).reload.member?
  end

  test "抜けると、もう見えない。ほかの人を外すのは、管理している人だけ" do
    as(:sato) { delete project_membership_url(projects(:home), memberships(:home_suzuki)) }
    assert_response :forbidden
    as(:sato) { delete project_membership_url(projects(:home), memberships(:home_sato)) }
    get project_url(projects(:home))
    assert_response :not_found
  end

  test "最後の 1 人の管理者は、抜けることも、降りることもできない" do
    as(:yamada) { delete project_membership_url(projects(:home), memberships(:home_yamada)) }
    assert_response 422
    as(:yamada) { change_role :home_yamada, "viewer" }
    assert_response 422
    assert_dom "[role=alert] li", "管理できる人が、いなくなってしまいます"

    as(:yamada) { change_role :home_sato, "owner" }
    as(:yamada) { delete project_membership_url(projects(:home), memberships(:home_yamada)) }
    assert_equal [users(:sato)], projects(:home).memberships.owner.map(&:user)
  end

  test "ない役割は断る。プロジェクトごと消すのは、できる" do
    as(:yamada) { change_role :home_sato, "king" }
    assert_response 422
    assert_difference(-> { Membership.count }, -3) { as(:yamada) { delete project_url(projects(:home)) } }
  end

  private

  def as(person)
    sign_in_as users(person)
    yield
    response.status
  end

  def change_role(name, role)
    patch project_membership_url(projects(:home), memberships(name)), params: { membership: { role: role } }
  end
end
```

**使い方のまとめ**

- `before_destroy :check_last_owner, unless: :destroyed_by_association`：消す直前に確かめる。`unless` は、親のプロジェクトごと消すときには確かめない、という意味
- `throw :abort`：消すのをやめる。`destroy` は `false` を返す
- `role_was`：変える前の値
- `project.memberships.owner.none?`：1 件もないか

### 39-4 ★★ 招待する

URL を送ると参加できる、招待を作ってください。owner が役割を選んで作り、3 日で切れ、1 回だけ使えます。

```ruby
# test/integration/invitations_test.rb
require "test_helper"

class InvitationsTest < ActionDispatch::IntegrationTest
  test "招待の URL から参加できる。使えるのは 1 回だけ" do
    url = invite
    sign_in_as users(:tanaka)
    get url
    assert_dom "h1", "「家のこと」への招待"
    patch url
    assert_redirected_to project_url(projects(:home))
    follow_redirect!
    assert_response :success

    get url
    assert_response :not_found
  end

  test "ログインしていなくても、終わったら招待の画面に戻る" do
    url = invite
    reset!
    get url
    post session_url, params: { session: { email: "tanaka@example.com", password: SignInHelper::PASSWORD } }
    assert_redirected_to url
  end

  test "3 日で切れる。でたらめな URL は使えない" do
    url = invite
    travel 73.hours
    sign_in_as users(:tanaka)
    [url, invitation_url("detarame")].each do |invalid|
      get invalid
      assert_response :not_found
    end
  end

  test "招待できるのは、管理している人だけ。管理する役割では、招待できない" do
    sign_in_as users(:sato)
    post project_invitations_url(projects(:home)), params: { invitation: { role: "viewer" } }
    assert_response :forbidden
    sign_in_as users(:yamada)
    post project_invitations_url(projects(:home)), params: { invitation: { role: "owner" } }
    assert_response 422
    assert_empty Invitation.all
  end

  test "もう入っている人が使っても、役割は下がらない" do
    url = invite
    patch url
    assert memberships(:home_yamada).reload.owner?
  end

  private

  def invite(role: "viewer")
    sign_in_as users(:yamada)
    post project_invitations_url(projects(:home)), params: { invitation: { role: role } }
    assert_response :success
    css_select("code").text
  end
end
```

なぜ、メールアドレスを入れてもらい、「登録済みの人だけ足す」という作りにしないのでしょうか。

**使い方のまとめ**

- `resources :invitations, only: %i[show update], param: :token`：パスの中の値を、`:id` ではなく `:token` という名前で受け取る
- `where(expires_at: Time.current..)`：「いま以降」。終わりを書かない範囲

### 39-5 ★★ 古いアプリを止める

環境変数 `MINIMUM_APP_VERSION` より古いアプリに、426 を返してください。

```ruby
# test/integration/api/v1/supported_app_test.rb
require "test_helper"

class Api::V1::SupportedAppTest < ApiTestCase
  setup { ENV["MINIMUM_APP_VERSION"] = "1.4.0" }
  teardown { ENV.delete("MINIMUM_APP_VERSION") }

  test "古いアプリには 426 を返し、必要な版を伝える" do
    get api_v1_projects_url, headers: { "X-App-Version" => "1.3.9" }
    assert_response :upgrade_required
    assert_equal ["/problems/upgrade-required", "1.4.0"], json.values_at("type", "minimum_version")
  end

  test "ログインする前でも知らせる" do
    @token = nil
    post api_v1_session_url, params: {}, headers: { "X-App-Version" => "1.0" }, as: :json
    assert_response :upgrade_required
  end

  test "1.10 は 1.4 より新しい。版が分からないときは、止めない" do
    ["1.4.0", "1.10.0", "2", nil, "beta?"].each do |version|
      get api_v1_projects_url, headers: { "X-App-Version" => version }.compact
      assert_response :success, version.inspect
    end
  end
end
```

**使い方のまとめ**

- `Gem::Version.new("1.10.0") > Gem::Version.new("1.9.0")` → `true`：版として比べる。文字のままだと、逆になる
- `Gem::Version.correct?("abc")` → `false`：版として読める形か

### 39-6 ★★★ 通知を最後まで

いまの作りでは、5 台のうち 3 台目で失敗すると、やり直したときに 1 台目と 2 台目にもう一度届きます。直してください。通知を切る設定（`memberships` の `muted`）も足します。

```ruby
# test/models/comment_notification_test.rb
require "test_helper"
require "support/fake_push"

class CommentNotificationTest < ActiveSupport::TestCase
  include ActiveJob::TestHelper

  setup do
    @before = Push.gateway
    @push = Push.gateway = FakePush.new
    { yamada: %w[yamada-iphone yamada-ipad], sato: %w[sato-iphone], tanaka: %w[tanaka-iphone] }.each do |person, tokens|
      tokens.each { |push_token| users(person).sessions.create!(push_token: push_token) }
    end
  end

  teardown { Push.gateway = @before }

  test "担当の人の全部の端末に届く。書いた本人と、抜けた人には届かない" do
    perform_enqueued_jobs { comment_by :sato }
    assert_equal %w[yamada-ipad yamada-iphone], receivers
    memberships(:home_yamada).delete
    perform_enqueued_jobs { comment_by :sato }
    assert_equal %w[yamada-ipad yamada-iphone], receivers
  end

  test "プロジェクトの通知を切った人には届かない" do
    memberships(:home_yamada).update!(muted: true)
    perform_enqueued_jobs { comment_by :sato }
    assert_empty receivers
  end

  test "一時的な失敗は、その端末の分だけをやり直す" do
    @push.define_singleton_method(:call) do |push_token, message|
      super(push_token, message)
      busy = push_token == "yamada-iphone" && sent.count { |sent_token, _| sent_token == push_token } < 3
      Push::Result.new(status: busy ? 503 : 200, reason: nil)
    end
    perform_enqueued_jobs { comment_by :sato }
    assert_equal({ "yamada-iphone" => 3, "yamada-ipad" => 1 }, receivers.tally)
  end

  test "届かなくなった宛先は消し、やり直さない" do
    @push.result = Push::Result.new(status: 410, reason: "Unregistered")
    2.times { perform_enqueued_jobs { comment_by :sato } }
    assert_equal %w[yamada-ipad yamada-iphone], receivers
  end

  test "送る前にログアウトした端末は、黙って飛ばす" do
    comment_by :sato
    perform_enqueued_jobs(only: CommentNotificationJob)
    users(:yamada).sessions.destroy_all
    assert_nothing_raised { perform_enqueued_jobs }
    assert_empty receivers
  end

  private

  def comment_by(person) = tasks(:milk).comments.create!(author: users(person), body: "低脂肪で")
  def receivers = @push.sent.map(&:first).sort
end
```

**使い方のまとめ**

```ruby
class PushJob < ApplicationJob
  # 間をあけて、5 回まで試す
  retry_on Push::TemporaryError, wait: :polynomially_longer, attempts: 5

  # 渡した行が消えていたら、あきらめる
  discard_on ActiveJob::DeserializationError

  def perform(session, message)
    # ここに、1 台に送る処理を書く
  end
end
```

`PushJob.perform_later(session, message)` と書くと、あとで動きます。くわしくは第 45 章で学びます。

---

[前へ：第38章 OAuth と OpenID Connect](ch38-oauth-oidc.md) ｜ [目次](../README.md) ｜ [次へ：第7部 総合演習](capstone.md)
