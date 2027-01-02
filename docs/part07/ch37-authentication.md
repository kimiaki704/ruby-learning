# 第 37 章　認証：「誰か」を確かめる

## この章のゴール

- パスワードを、漏れても読めない形で預かれる
- 画面のログインを作り、Cookie と表の関係を説明できる
- アプリにトークンを渡し、端末ごとに取り消せる
- 合い言葉の置き場所を、相手に合わせて選べる
- パスキーが盗まれにくい理由を説明できる

## iOS の視点

ログインしたあとのトークンを、Keychain に入れたことがあるはずです。次からは、それを付けて通信しました。

サーバーから見ると、ログインとは「次から自分だと分かる合い言葉を、1 つ渡す」ことです。HTTP は、1 回ごとに相手を忘れます。だから、毎回その合い言葉を見せてもらいます。

言葉を 2 つ、分けておきます。

- **認証**（authentication）：誰なのかを確かめる。この章と次の章
- **認可**（authorization）：その人が、してよいことかを決める。第 39 章

## パスワードを預かる

データベースは、いつか漏れるかもしれません。そのとき困らないように、**元に戻せない形**で預かります。使うのはハッシュです。同じ文字からは必ず同じ値になり、値から元の文字は計算できません。

ところが、ふつうのハッシュでは足りません。速すぎるからです。

```ruby
# ch37/hash_speed.rb　1 秒間に、何回試せるか
require "bcrypt"
require "digest"

def tries_per_second(count)
  start = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  count.times { |i| yield "aikotoba-#{i}" }
  (count / (Process.clock_gettime(Process::CLOCK_MONOTONIC) - start)).round
end

puts "SHA-256: #{tries_per_second(500_000) { |text| Digest::SHA256.hexdigest(text) }} 回"
puts "bcrypt : #{tries_per_second(10) { |text| BCrypt::Password.create(text, cost: 12) }} 回"
```

```text
SHA-256: 932636 回
bcrypt : 4 回
```

盗んだ人は、よくあるパスワードを片端からハッシュにして、同じ値を探します。SHA-256 なら、専用の機械で 1 秒に百億回以上試せます。bcrypt は、わざと遅く作られたハッシュです。ログインに 0.2 秒余分にかかるだけの違いが、盗んだ人には何十年もの差になります。

```ruby
# ch37/salt.rb
require "bcrypt"

first, second = Array.new(2) { BCrypt::Password.create("onaji-aikotoba") }
puts first, second
p first == "onaji-aikotoba", first == "chigau-aikotoba"
```

```text
$2a$12$s.DOzafIFPEz6ulAwt9C/.8LnuWYtoeUNgayzz/VGtfXceAqwHMRS
$2a$12$0Mmj9RFQGTNo8pHH9HixruEUNycSDhVwqdZ38sGkuzabqtyn250iu
true
false
```

同じパスワードなのに、値が違います。毎回違う**ソルト**を混ぜているからです。ソルトは値の中に入っているので、比べることはできます。前もって計算しておいた表で、全員分を一度に破ることは、できなくなります。

`12` は、遅さの目盛りです。1 増やすと、2 倍遅くなります。

### 決まりは、長さだけ

アメリカの標準（NIST SP 800-63B）は、いまは次のように勧めています。

- パスワードだけで守るなら、**15 文字以上**
- 「大文字と記号を混ぜる」は、求めない
- 「3 か月ごとに変える」も、求めない。漏れたと分かったときだけ変える
- 貼り付けと、パスワード管理の道具を許す
- 漏れたことのあるパスワードは断る（演習 37-5）

複雑さを求めると、人は `Passw0rd!` のような同じ工夫をします。長い文のほうが、覚えやすくて強いのです。

## 画面のログイン

Rails 8 には、ログインのひな形を作る `bin/rails generate authentication` があります。ただし `users` の表も新しく作るので、もう `users` がある私たちは、同じ形を手で足します。仕組みを知るのにも、そのほうが向いています。

`Gemfile` に `gem "bcrypt", "3.1.22"` を足して、`bundle install` します。

```ruby
# db/migrate/20261209100000_add_password_digest_to_users.rb
class AddPasswordDigestToUsers < ActiveRecord::Migration[8.1]
  def change
    add_column :users, :password_digest, :string
  end
end
```

```ruby
# db/migrate/20261209110000_create_sessions.rb
class CreateSessions < ActiveRecord::Migration[8.1]
  def change
    create_table :sessions do |t|
      t.references :user, null: false, foreign_key: true
      t.string :token_digest, index: { unique: true }  # アプリだけが持つ
      t.string :user_agent
      t.string :ip_address
      t.timestamps
    end
  end
end
```

`sessions` の 1 行が、1 台の端末での 1 回のログインです。行を消せば、その端末はログアウトします。

```ruby
# app/models/user.rb に足す
has_secure_password
has_many :sessions, dependent: :destroy

validates :password, length: { minimum: 15 }, allow_nil: true
```

`has_secure_password` は、`password` に入れた文字を bcrypt にかけ、`password_digest` に残します。元の文字は、どこにも残りません。bcrypt が見るのは 72 バイトまでなので、それより長いものは断ります。日本語なら 24 文字です。

```ruby
# app/models/current.rb
# このリクエストのあいだだけ、どこからでも読める値
class Current < ActiveSupport::CurrentAttributes
  attribute :session
  delegate :user, to: :session, allow_nil: true
end
```

`Current.user` で、いまログインしている人が分かります。リクエストが終わると空に戻るので、ほかの人の分と混ざりません。

```ruby
# app/controllers/concerns/authentication.rb
# 画面のログイン。bin/rails generate authentication が作るものと、ほぼ同じ形
module Authentication
  extend ActiveSupport::Concern

  included do
    before_action :require_authentication
    helper_method :authenticated?
  end

  class_methods do
    def allow_unauthenticated_access(**options)
      skip_before_action :require_authentication, **options
    end
  end

  private

  def authenticated? = resume_session.present?

  def require_authentication
    resume_session || request_authentication
  end

  def resume_session
    Current.session ||= find_session_by_cookie
  end

  def find_session_by_cookie
    Session.find_by(id: cookies.signed[:session_id]) if cookies.signed[:session_id]
  end

  # ログインの画面へ送り、終わったら見ようとしていたページに戻す
  def request_authentication
    session[:return_to_after_authenticating] = request.url if request.get?
    redirect_to new_session_path
  end

  def after_authentication_url
    session.delete(:return_to_after_authenticating) || root_url
  end

  def start_new_session_for(user)
    Current.session = user.sessions.create!(user_agent: request.user_agent, ip_address: request.remote_ip)
    cookies.signed.permanent[:session_id] = { value: Current.session.id, httponly: true, same_site: :lax }
  end

  def terminate_session
    Current.session.destroy!
    cookies.delete(:session_id)
  end
end
```

`ApplicationController` の先頭に `include Authentication` と書きます。これで、**全部のページが閉まりました**。開けるのは、`allow_unauthenticated_access` と書いた所だけです。「ここは守る」と 1 つずつ書く方式だと、新しいページを作ったときに書き忘れます。忘れても安全な向きに倒しておきます。

- `httponly` の Cookie は、JavaScript から読めません。XSS があっても、盗まれにくくなります
- `same_site: :lax` は、よそのサイトのフォームからは、この Cookie を送らないという指定です
- `cookies.signed` は、書き換えると読めなくなる印付きの Cookie です（第 17 章）。番号を 1 つずらして、ほかの人になることはできません

```ruby
# app/controllers/sessions_controller.rb
class SessionsController < ApplicationController
  allow_unauthenticated_access only: %i[new create]
  rate_limit to: 10, within: 3.minutes, only: :create,
    with: -> { redirect_to new_session_path, notice: t("notices.try_later") }

  def new
    @user = User.new
  end

  def create
    email, password = params.expect(session: %i[email password]).to_h.values_at(:email, :password)
    if (user = User.authenticate_by(email: email.to_s, password: password.to_s))
      start_new_session_for user
      redirect_to after_authentication_url
    else
      @user = User.new(email: email)
      @user.errors.add(:base, t("notices.wrong_credentials"))
      render :new, status: :unprocessable_content
    end
  end

  def destroy
    terminate_session
    redirect_to new_session_path, notice: t("notices.signed_out"), status: :see_other
  end
end
```

- `authenticate_by` は、メールアドレスがないときも、パスワードを計算したのと同じ時間をかけます。返事の速さから「登録があるか」を知られないためです
- 失敗の文も、どちらが違うのかを教えません
- `rate_limit` は、同じ場所から 3 分に 10 回までに抑えます。数はキャッシュに置かれます

```erb
<%# app/views/sessions/new.html.erb %>
<% content_for :title, "ログイン" %>
<h1>ログイン</h1>
<%= form_with model: @user, scope: :session, url: session_path, method: :post, builder: FieldBuilder, class: "form" do |form| %>
  <%= render "shared/errors", record: @user %>
  <%= form.field :email, as: :email, required: true, autocomplete: "username", autofocus: true %>
  <%= form.field :password, as: :password, required: true, autocomplete: "current-password" %>
  <%= form.submit "ログイン", class: "button primary" %>
<% end %>
<p><%= link_to "はじめての方は、登録へ", new_user_path %></p>
```

`autocomplete` の値は、iOS の `textContentType` に当たります。正しく書くと、iPhone の自動入力が働きます。

登録は、これまでの「メンバーを足す」を作り直します。`UsersController` に `allow_unauthenticated_access only: %i[new create]` を書き、`password` を受け取り、保存できたら `start_new_session_for @user` を呼びます。

コメントの「書いた人」を選ぶ欄は、もう要りません。フォームから消し、コントローラで決めます。

```ruby
# app/controllers/comments_controller.rb（一部）
def comment_params
  params.expect(comment: [:body]).merge(author: Current.user)
end
```

「誰が書いたか」を利用者に送らせると、書き換えて、ほかの人のふりができます。**送られてきたものではなく、ログインから決める**。これは、どの画面でも同じです。

リアルタイムの接続にも、同じ確認を足します。

```ruby
# app/channels/application_cable/connection.rb
module ApplicationCable
  class Connection < ActionCable::Connection::Base
    identified_by :current_user

    # 画面と同じ Cookie で、誰からの接続かを確かめる
    def connect
      self.current_user = Session.find_by(id: cookies.signed[:session_id])&.user || reject_unauthorized_connection
    end
  end
end
```

最後に、レイアウトの見出しに、名前と `button_to "ログアウト", session_path, method: :delete` を足してください。手元のデータは、`db/seeds.rb` の 2 人に `password` を足し、`bin/rails db:reset` で作り直します。`db/seeds.rb` の先頭には `return if Rails.env.production?` と書き、誰でも知っているパスワードが本番に入らないようにします。

## 落ちたテストを直す

テストを流すと、たくさん落ちます。閉まっている証拠です。テストの中でもログインできるようにします。

```ruby
# test/support/sign_in_helper.rb
# テストの中でログインする。fixtures の全員が、同じパスワードを持っている
module SignInHelper
  PASSWORD = "tesuto-dake-no-aikotoba"
  DIGEST = BCrypt::Password.create(PASSWORD, cost: BCrypt::Engine::MIN_COST)

  def sign_in_as(user)
    post session_url, params: { session: { email: user.email, password: PASSWORD } }
    assert_redirected_to root_url
  end
end
```

`test/fixtures/users.yml` の全員に `password_digest: <%= SignInHelper::DIGEST %>` を足します。`test_helper.rb` で読み込み、`ActionDispatch::IntegrationTest.include SignInHelper` と書けば、画面のテストの先頭に次の 1 行を足すだけで済みます。

```ruby
setup { sign_in_as users(:yamada) }
```

```ruby
# test/integration/sessions_test.rb
require "test_helper"

class SessionsTest < ActionDispatch::IntegrationTest
  test "ログインすると、見ようとしていたページに戻る" do
    get project_url(projects(:home))
    assert_redirected_to new_session_url
    post session_url, params: { session: { email: "YAMADA@example.com", password: SignInHelper::PASSWORD } }
    assert_redirected_to project_url(projects(:home))
    follow_redirect!
    assert_dom "h1", "家のこと"
  end

  test "メールアドレスとパスワードの、どちらが違うかは教えない" do
    [["yamada@example.com", "chigau-pasuwaado"], ["inai@example.com", SignInHelper::PASSWORD]].each do |email, password|
      post session_url, params: { session: { email: email, password: password } }
      assert_response 422
      assert_dom "[role=alert] li", "メールアドレスかパスワードが違います"
      assert_dom "input[type=password]:not([value])"
    end
    get root_url
    assert_redirected_to new_session_url
  end

  test "ログアウトすると、古い Cookie を持っていても入れない" do
    sign_in_as users(:yamada)
    stolen = cookies[:session_id]
    delete session_url
    cookies[:session_id] = stolen
    get root_url
    assert_redirected_to new_session_url
  end

  test "ログインせずに開けるページは、これだけ" do
    open_pages = Rails.application.routes.routes.filter_map do |route|
      next if route.internal || route.verb != "GET" || route.defaults[:controller].nil?

      path = route.path.spec.to_s.delete_suffix("(.:format)").gsub(/:\w+/, "1")
      get path
      path unless [redirect_to_login?, response.status == 401].any?
    end
    assert_equal ["/session/new", "/up", "/users/new"], open_pages.sort
  end

  private

  def redirect_to_login? = response.redirect? && response.location == new_session_url
end
```

最後のテストは、全部のルートを開いて回り、ログインなしで見られるものを並べています。うっかり開けてしまうと、ここで気づけます。

「問い合わせは 10 回まで」のテストは、2 回増えて落ちます。どのページでも、`sessions` と `users` を 1 回ずつ読むようになったからです。上限を 12 回に直してください。

## アプリのログイン

アプリには、Cookie の代わりにトークンを渡します。

![ブラウザは署名した Cookie、アプリはトークン。どちらも sessions の 1 行を指す](../images/ch37-1.png)

```ruby
# app/models/session.rb
# 1 台の端末での、1 回のログイン。行を消せば、その端末はログアウトする
class Session < ApplicationRecord
  belongs_to :user

  # アプリに渡すトークンを作る。元の文字は、ここで返すときしか手に入らない
  def self.issue_token(**attributes)
    token = SecureRandom.urlsafe_base64(32)
    create!(token_digest: digest(token), **attributes)
    token
  end

  def self.find_by_token(token) = find_by(token_digest: digest(token))
  def self.digest(token) = Digest::SHA256.hexdigest(token)
end
```

トークンは、推測できない 43 文字です。データベースにはハッシュだけを残すので、表が漏れても、そのままでは使えません。こちらは SHA-256 で足ります。人が考えたパスワードと違い、片端から試しても当たらない長さだからです。

```ruby
# app/controllers/concerns/token_authentication.rb
# アプリのログイン。Authorization: Bearer … で届いたトークンを確かめる
module TokenAuthentication
  extend ActiveSupport::Concern

  included do
    include ActionController::HttpAuthentication::Token::ControllerMethods
    before_action :require_token
  end

  private

  def require_token
    Current.session = authenticate_with_http_token { |token| Session.find_by_token(token) }
    return if Current.session

    response.set_header("WWW-Authenticate", "Bearer")
    problem :unauthorized, "unauthenticated", "ログインしてください"
  end
end
```

```ruby
# app/controllers/api/v1/sessions_controller.rb
class Api::V1::SessionsController < Api::V1::BaseController
  skip_before_action :require_token, only: :create
  rate_limit to: 10, within: 3.minutes, only: :create, with: :too_many_requests

  # GET /api/v1/session　起動したときに、トークンがまだ使えるかを確かめる
  def show
    render json: { user: Api::V1::UserSerializer.new(Current.user) }
  end

  # POST /api/v1/session　{ "email": "…", "password": "…" }
  def create
    user = User.authenticate_by(email: params[:email].to_s, password: params[:password].to_s)
    return problem(:unauthorized, "wrong-credentials", "メールアドレスかパスワードが違います") unless user

    token = user.sessions.issue_token(user_agent: request.user_agent, ip_address: request.remote_ip)
    render json: { token: token, user: Api::V1::UserSerializer.new(user) }, status: :created
  end

  # DELETE /api/v1/session　この端末だけ、ログアウトする
  def destroy
    Current.session.destroy!
    head :no_content
  end

  private

  def too_many_requests
    response.set_header("Retry-After", 3.minutes.to_i.to_s)
    problem :too_many_requests, "too-many-requests", "しばらく待ってから、もう一度試してください"
  end
end
```

`BaseController` に `include TokenAuthentication` を足すと、API も全部閉まります。401 が返ったら、アプリはログインの画面を出します（第 35 章の表）。`type` が違うので、「期限が切れた」と「パスワードが違う」を区別できます。

```text
$ curl -X POST http://localhost:3000/api/v1/session \
    -H "Content-Type: application/json" -d '{"email":"…","password":"…"}'
{"token":"…43 文字…","user":{"id":1,"name":"山田"}}

$ curl http://localhost:3000/api/v1/projects -H "Authorization: Bearer …"
```

```ruby
# test/support/api_test_case.rb
# API のテストの土台。@token があれば、毎回ヘッダーに付けて送る
class ApiTestCase < ActionDispatch::IntegrationTest
  include OpenapiAssertions

  setup { @token = users(:yamada).sessions.issue_token }

  private

  def json = response.parsed_body

  %i[get post patch put delete].each do |verb|
    define_method(verb) do |url, headers: {}, **options|
      headers = { "Authorization" => "Bearer #{@token}", **headers } if @token
      super(url, headers: headers, **options)
    end
  end
end
```

API のテストは `ApiTestCase` を継ぐように直すと、トークンが自動で付きます。

```ruby
# test/integration/api/v1/sessions_test.rb
require "test_helper"

class Api::V1::SessionsTest < ApiTestCase
  test "ログインして受け取ったトークンで、ほかの API を呼べる" do
    @token = nil
    post api_v1_session_url, params: { email: "yamada@example.com", password: SignInHelper::PASSWORD }, as: :json
    assert_response :created
    assert_equal "山田", json.dig("user", "name")

    @token = json["token"]
    get api_v1_projects_url
    assert_response :success
    assert_not_includes Session.pluck(:token_digest), @token
  end

  test "間違ったパスワードと、だめなトークンは 401" do
    post api_v1_session_url, params: { email: "yamada@example.com", password: "chigau" }, as: :json
    assert_response :unauthorized
    assert_equal "/problems/wrong-credentials", json["type"]

    [nil, "detarame"].each do |token|
      @token = token
      get api_v1_projects_url
      assert_response :unauthorized
      assert_equal "Bearer", response.headers["WWW-Authenticate"]
    end
  end

  test "ログアウトすると、その端末のトークンだけが使えなくなる" do
    other = users(:yamada).sessions.issue_token
    delete api_v1_session_url
    assert_response :no_content
    get api_v1_session_url
    assert_response :unauthorized

    @token = other
    get api_v1_session_url
    assert_response :success
  end
end
```

### どこに置くか

| 相手 | 置く場所 | 避ける場所と理由 |
| --- | --- | --- |
| ブラウザ | `HttpOnly` の Cookie | `localStorage`。ページの中の JavaScript が、どれでも読める |
| iOS | Keychain。この端末だけ、という設定で | `UserDefaults`。暗号化されず、バックアップにも入る |
| Android | Keystore で守られた保存場所。Flutter なら専用のパッケージ | ふつうの設定ファイル |

ログやエラーの報告にも、書き出さないでください。Rails は `password` や `token` という名前の値を、ログでは `[FILTERED]` に変えます。アプリの側の `print` は、自分で気をつけます。

### JWT ではいけないのか

JWT は、中身に「誰か」と「いつまでか」を書いて署名した文字列です。サーバーは表を見なくても、署名だけで確かめられます。

|  | 表を見るトークン | JWT |
| --- | --- | --- |
| 確かめ方 | 毎回、表を引く | 署名を計算する |
| すぐに取り消す | 行を消すだけ | できない。期限が切れるのを待つ |
| 向いている所 | 自分のアプリのログイン | 別々のサービスのあいだ。次の章の ID トークン |

「端末をなくしたので、いますぐ止めたい」に応えられるのは、左です。自分のアプリと自分のサーバーなら、左で始めてください。索引の付いた表を 1 回引くだけなので、速さが問題になることは、ほとんどありません。

## パスキー

どれだけ丁寧に預かっても、パスワードには弱点が残ります。使い回されること、そして、そっくりな偽サイトに打ち込まれることです。**パスキー**は、その両方をなくします。

端末の中で、秘密鍵と公開鍵の組を作ります（第 6 章）。サーバーに渡すのは公開鍵だけです。ログインのたびに、サーバーが出した問題へ、秘密鍵で署名して返します。

![端末が秘密鍵で問題に署名し、サーバーが公開鍵で確かめる](../images/ch37-2.png)

- **漏れても困らない。** サーバーにあるのは、公開してもよい鍵だけ
- **偽サイトで使えない。** 署名の中に、いまいるサイトの名前が入る。名前を入れるのは人ではなく、ブラウザや OS
- **盗み見ても使えない。** 問題は毎回変わる

iOS では `ASAuthorizationPlatformPublicKeyCredentialProvider` を使います。アプリとサイトの持ち主が同じことを、`https://ドメイン/.well-known/apple-app-site-association` のファイルで示します（第 39 章）。Ruby には、検証を引き受ける `webauthn` という gem があります。いちばん大事な所は、演習 37-6 で自分の手で作ります。

## まとめ

- パスワードは、ソルト入りの遅いハッシュで預かる。決まりは長さだけ
- 全部閉めてから、必要なページだけ開ける
- 「誰か」は、送られてきた値ではなく、ログインから決める
- アプリのトークンはハッシュで残し、端末ごとに消せるようにする
- パスキーなら、サーバーに秘密を預けずに済む

## 演習課題

### 37-1 ★ 預かり方を選ぶ

次の預かり方の、よくない所を答えてください。よいものも 1 つあります。

1. 暗号化して、鍵を同じデータベースに置く
2. SHA-256 でハッシュにする
3. 全員に同じソルトを混ぜて、SHA-256 を 1 万回くり返す
4. bcrypt（目盛り 12）
5. 先頭の 2 文字だけ、確認のために平文でも残す

### 37-2 ★ 何が起きるか

いまのアプリでは、それぞれどうなりますか。困るものには、直し方も書いてください。

1. ログアウトしたあと、ブラウザの「戻る」を押す
2. パスワードを盗まれた人が、パスワードを変える
3. iPhone をなくした
4. 半年使っていない端末から、API を呼ぶ
5. ほかの人のメールアドレスで登録する

### 37-3 ★★ ログイン中の端末

自分がログインしている端末を並べ、覚えのないものを切れるようにしてください。

```ruby
# test/integration/logins_test.rb
require "test_helper"

class LoginsTest < ActionDispatch::IntegrationTest
  setup { sign_in_as users(:yamada) }

  test "自分の端末だけが並び、いまの端末が分かる" do
    users(:yamada).sessions.issue_token(user_agent: "TaskApp/1.0 (iPhone)", ip_address: "203.0.113.5")
    users(:sato).sessions.issue_token(user_agent: "佐藤さんの端末")
    get logins_url
    assert_dom "tbody tr", 2
    assert_dom "tbody th", "TaskApp/1.0 (iPhone)"
    assert_dom "tbody th", /この端末/, 1
    assert_not_includes response.body, "佐藤さんの端末"
  end

  test "切った端末は、次から入れない" do
    token = users(:yamada).sessions.issue_token
    delete login_url(users(:yamada).sessions.last)
    assert_redirected_to logins_url
    get api_v1_projects_url, headers: { "Authorization" => "Bearer #{token}" }
    assert_response :unauthorized
  end

  test "ほかの人の端末は切れない" do
    users(:sato).sessions.issue_token
    assert_no_difference -> { Session.count } do
      delete login_url(users(:sato).sessions.last)
    end
    assert_response :not_found
  end
end
```

### 37-4 ★★ パスワードの再設定

メールで届いたリンクから、新しいパスワードを決められるようにしてください。Rails 8 の `has_secure_password` には、`user.password_reset_token` と `User.find_by_password_reset_token` が付いています。15 分で切れ、パスワードを変えると使えなくなる文字列です。

```ruby
# test/integration/passwords_test.rb
require "test_helper"

class PasswordsTest < ActionDispatch::IntegrationTest
  include ActionMailer::TestHelper

  NEW_PASSWORD = "atarashii-nagai-aikotoba"

  test "メールのリンクから、新しいパスワードを決められる" do
    perform_enqueued_jobs { post password_url, params: { email: "YAMADA@example.com" } }
    mail = ActionMailer::Base.deliveries.last
    assert_equal ["yamada@example.com"], mail.to
    link = mail.text_part&.decoded || mail.body.decoded
    get link[%r{http://\S+}]
    assert_dom "input[type=password]"

    token = css_select("input[name=token]").first["value"]
    patch password_url, params: { token: token, user: { password: NEW_PASSWORD } }
    assert_redirected_to new_session_url
    assert_equal users(:yamada), User.authenticate_by(email: "yamada@example.com", password: NEW_PASSWORD)

    # 使ったリンクは、もう使えない
    patch password_url, params: { token: token, user: { password: "mouichido-kaeru-aikotoba" } }
    assert_redirected_to new_password_url
  end

  test "変えたら、全部の端末からログアウトする" do
    users(:yamada).sessions.issue_token
    patch password_url, params: { token: users(:yamada).password_reset_token, user: { password: NEW_PASSWORD } }
    assert_empty users(:yamada).sessions
  end

  test "登録のないアドレスでも、同じ返事をする。メールは送らない" do
    assert_no_emails { post password_url, params: { email: "inai@example.com" } }
    unknown = [response.status, response.location, flash[:notice]]
    post password_url, params: { email: "yamada@example.com" }
    assert_equal unknown, [response.status, response.location, flash[:notice]]
  end

  test "リンクは 15 分で切れる" do
    token = users(:yamada).password_reset_token
    travel 16.minutes
    get edit_password_url(token: token)
    assert_redirected_to new_password_url
  end
end
```

メールは `ApplicationMailer` を継いで作ります（くわしくは第 45 章）。リンクの URL には、`/password/edit?token=…` のように、`token` という名前で入れてください。`/password/…/edit` と、道の途中に入れないのはなぜでしょうか。

### 37-5 ★★ 漏れたパスワードを断る

[Have I Been Pwned](https://haveibeenpwned.com/API/v3) は、漏れたパスワードの一覧を公開しています。パスワードそのものを送らずに調べられます。SHA-1 の先頭 5 文字だけを送ると、同じ 5 文字で始まるものが、残りの文字と回数で何百件も返ってきます。その中に自分のものがあるかを、手元で探します。

```ruby
# test/models/breached_password_test.rb
require "test_helper"

class BreachedPasswordTest < ActiveSupport::TestCase
  PASSWORD = "passwordpassword"
  DIGEST = Digest::SHA1.hexdigest(PASSWORD).upcase

  setup { @asked = [] }
  teardown { BreachedPassword.source = NOT_BREACHED }

  test "一覧にあれば、登録を断る。送るのは先頭の 5 文字だけ" do
    answer "0018A45C4D1DEF81644B54AB7F969B88D65:3\r\n#{DIGEST[5..]}:861\r\n"
    user = User.new(name: "鈴木", email: "suzuki@example.com", password: PASSWORD)
    assert user.invalid?
    assert_equal [:password], user.errors.attribute_names
    assert_equal [DIGEST[0, 5]], @asked
  end

  test "一覧になければ通す。0 回の行は、かさ増しなので無視する" do
    answer "#{DIGEST[5..]}:0\r\n"
    assert_not BreachedPassword.include?(PASSWORD)
  end

  test "相手が遅い、止まっているときは、登録を止めない" do
    [Net::ReadTimeout, Errno::ECONNREFUSED, SocketError].each do |error|
      BreachedPassword.source = ->(_prefix) { raise error }
      assert_not BreachedPassword.include?(PASSWORD)
    end
  end

  private

  def answer(text)
    BreachedPassword.source = ->(prefix) { @asked << prefix and text }
  end
end
```

`NOT_BREACHED` は、何も返さない偽物です。`test_helper.rb` に次のように置き、テストが外へ通信しないようにします。

```ruby
BreachedPassword.source = NOT_BREACHED = ->(_prefix) { "" }
```

**使い方のまとめ**

- `https://api.pwnedpasswords.com/range/先頭の5文字` を GET すると、`残りの文字:回数` の行が並んで返る。ヘッダー `Add-Padding: true` を付けると、回数が 0 の、かさ増しの行が混ざる
- `Digest::SHA1.hexdigest("abc").upcase` → `"A9993E364706816ABA3E25717850C26C9CD0D89D"`：大文字にそろえる
- `"ABCDEFG"[0, 5]` → `"ABCDE"`、`"ABCDEFG"[5..]` → `"FG"`：はじめの 5 文字と、その残り
- `http.get("/range/ABCDE", "Add-Padding" => "true")`：ヘッダーを付けて GET する
- `response.value`：200 番台でなければ、`Net::ProtocolError` の仲間の例外を投げる
- `class_attribute :source, default: ->(prefix) { … }`：クラスに付ける、あとから差し替えられる値

### 37-6 ★★★ パスキーを確かめる

署名を確かめる `Passkey` を書いてください。使うのは Ruby に付いてくる `openssl` だけです。テストの中の `FakeAuthenticator` が、iPhone の代わりをします。

```ruby
# ch37/passkey/passkey_test.rb
require "minitest/autorun"
require_relative "passkey"

# iPhone の代わり。秘密鍵を持ち、署名だけを渡す
class FakeAuthenticator
  def initialize = @key = OpenSSL::PKey::EC.generate("prime256v1")

  def public_key = @key.public_to_der

  def sign(challenge:, type: "webauthn.get", origin: "https://tasks.example.com",
           rp_id: "tasks.example.com", flags: 0x05)
    client_data = JSON.generate(type:, challenge:, origin:)
    auth_data = Digest::SHA256.digest(rp_id) + [flags, 0].pack("CN")
    signature = @key.sign("SHA256", auth_data + Digest::SHA256.digest(client_data))
    { client_data:, auth_data:, signature: }
  end
end

class PasskeyTest < Minitest::Test
  def setup
    @passkey = Passkey.new(rp_id: "tasks.example.com", origin: "https://tasks.example.com")
    @phone = FakeAuthenticator.new
  end

  def test_正しい署名なら通る
    assert login(@phone.sign(challenge: "c1"))
  end

  def test_別の問題への署名は使い回せない
    assert_invalid @phone.sign(challenge: "c0")
  end

  def test_そっくりな偽サイトで作った署名は使えない
    assert_invalid @phone.sign(challenge: "c1", origin: "https://tasks-example.com")
    assert_invalid @phone.sign(challenge: "c1", rp_id: "tasks-example.com")
  end

  def test_ほかの人の鍵では通らない
    assert_invalid FakeAuthenticator.new.sign(challenge: "c1")
  end

  def test_本人の確認をしていない署名は断る
    # 触っただけで、顔や指では確かめていない
    assert_invalid @phone.sign(challenge: "c1", flags: 0x01)
  end

  def test_登録のための署名では_ログインできない
    assert_invalid @phone.sign(challenge: "c1", type: "webauthn.create")
  end

  def test_1_バイトでも書き換えたら通らない
    sent = @phone.sign(challenge: "c1")
    sent[:auth_data] = sent[:auth_data].dup.tap { |data| data.setbyte(-1, 1) }
    assert_invalid sent
  end

  def test_壊れた入力でも_Invalid_になる
    assert_invalid({ client_data: "{", auth_data: "", signature: "x" })
  end

  private

  def login(sent) = @passkey.verify_login(**sent, public_key: @phone.public_key, challenge: "c1")
  def assert_invalid(sent) = assert_raises(Passkey::Invalid) { login(sent) }
end
```

届くものは 3 つです。

- `client_data`：JSON。`type`、`challenge`（問題）、`origin`（サイト）が入っている
- `auth_data`：バイトの並び。先頭の 32 バイトは、サイトの名前の SHA-256。次の 1 バイトは旗で、1 の位が「触った」、4 の位が「本人と確かめた」
- `signature`：`auth_data` と、`client_data` の SHA-256 をつないだものへの署名

合格したら、解答のページにある画面とつないで、本物の Touch ID や iPhone で試してください。

**使い方のまとめ**

- `"あいう".byteslice(0, 3)` → `"あ"`：文字ではなく、バイトで数えて切り出す
- `"\x05".getbyte(0)` → `5`：その位置の 1 バイトを、整数で読む
- `5.allbits?(0b100)` → `true`：決めた位のビットが、全部 1 か
- `key = OpenSSL::PKey.read(public_key)`：届いた公開鍵を読む。読めなければ `OpenSSL::PKey::PKeyError` になる
- `key.verify("SHA256", signature, data)`：署名が合っていれば `true`
- `key.group.curve_name`：だ円曲線の鍵の種類。ES256 なら `"prime256v1"`
- `OpenSSL.secure_compare(a, b)`：かかる時間から中身を推測されないように比べる

---

[前へ：第36章 API の実装とスキーマ](ch36-api-implementation.md) ｜ [目次](../README.md) ｜ [次へ：第38章 OAuth と OpenID Connect](ch38-oauth-oidc.md)
