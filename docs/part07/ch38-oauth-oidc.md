# 第 38 章　OAuth と OpenID Connect：ほかのサービスに確かめてもらう

## この章のゴール

- OAuth と OpenID Connect の違いを、1 文ずつで説明できる
- 認可コードフローの各段階が、何を防いでいるかを言える
- 自分のアプリに「Google でログイン」を足せる
- アカウントを、安全につなげられる
- iOS アプリから受け取った ID トークンを、サーバーで確かめられる

## iOS の視点

`ASWebAuthenticationSession` を開くと、Google の画面が出て、ログインすると自分のアプリに戻ってきました。Sign in with Apple のボタンは、数行で動きました。その裏で、どんなやり取りがあったのでしょうか。

この章では、裏側を自分の手で作ります。相手役の小さなサーバーも手元で動かすので、Google への登録は要りません。

## 2 つの約束

昔のアプリには、「ほかのサービスのパスワードを入れてください」という画面がありました。渡した相手は、何でもできてしまいます。それを、**パスワードを渡さずに、一部だけ任せる**形に変えたのが OAuth です。

- **OAuth 2.0**：「このアプリに、カレンダーを見せてよい」という**許可**の約束
- **OpenID Connect**（OIDC）：OAuth に「この人は誰か」を足した、**ログイン**のための約束

| 受け取るもの | 何のためか | 誰が読むか |
| --- | --- | --- |
| ID トークン | 誰がログインしたかを知る | 自分のサーバー |
| アクセストークン | 相手の API を呼ぶ | 相手の API。自分は中身を見ない |
| 更新トークン | 新しいアクセストークンをもらう | 相手のサーバーだけ |

ログインに使うのは、ID トークンだけです。アクセストークンを「誰か」の証拠にしないでください。ほかのアプリがもらったものを、持ち込まれるおそれがあります。

## 行って、戻ってくる

![ブラウザが Google へ行き、引換券を持って戻る。サーバー同士で ID トークンに替える](../images/ch38-1.png)

**動かせる図**：[OAuth の流れ](https://kimiaki704.github.io/ruby-learning/part07/ch38-oauth-oidc.html#ch38-oauth)

ID トークンを、直接ブラウザに持たせないのがポイントです。URL は、履歴にもログにも残ります。そこで、すぐに使えなくなる**引換券**（code）だけを持って帰り、本物はサーバー同士で受け取ります。

それでも、途中をねらわれます。守りは 5 つあります。

| 守り | 防ぐこと |
| --- | --- |
| `state` | 攻撃する人が、自分の帰りの URL を、ほかの人に踏ませること |
| PKCE（`verifier`） | 盗んだ引換券を、ほかの人が使うこと |
| `nonce` | 前に使われた ID トークンを、もう一度使うこと |
| 戻り先の完全一致 | 引換券を、よそのサイトへ送らせること |
| 引換券は 1 回、短い時間だけ | あとから見つけた引換券を使うこと |

**PKCE** は「ピクシー」と読みます。出かける前に、長い文字（verifier）を作り、そのハッシュだけを相手に預けます。引換券を替えるときに、元の文字を見せます。ハッシュから元の文字は計算できないので、引換券だけを盗んでも使えません。

もともとは、合い言葉を隠しておけないアプリのための仕組みでした。いまの標準（RFC 9700）では、サーバーで動く Web アプリにも勧めています。

## 練習用の相手

Google の代わりをするサーバーです。人を選ぶだけで、パスワードは聞きません。手元だけで使ってください。

`Gemfile` に `gem "jwt", "3.4.0"` を足して、`bundle install` します。

```ruby
# test/support/practice_idp.rb
require "jwt"
require "openssl"
require "rack"
require "securerandom"

# 練習用の「Google の代わり」。手元とテストだけで使う。パスワードも聞かない
class PracticeIdp
  PEOPLE = {
    "1001" => { name: "高橋", email: "takahashi@example.com", email_verified: true },
    "1002" => { name: "山田", email: "yamada@example.com", email_verified: true }
  }.freeze

  attr_accessor :issuer

  def initialize(client_id:, client_secret:, redirect_uri:, issuer: nil)
    @issuer = issuer
    @client = { client_id: client_id, client_secret: client_secret, redirect_uri: redirect_uri }
    @key = OpenSSL::PKey::RSA.new(2048)
    @codes = {}
  end

  def call(env)
    request = Rack::Request.new(env)
    params = request.params.transform_keys(&:to_sym)
    case [request.request_method, request.path_info]
    when %w[GET /.well-known/openid-configuration] then json(settings)
    when %w[GET /jwks] then json({ keys: [JWT::JWK.new(@key, { kid: "k1", use: "sig", alg: "RS256" }).export] })
    when %w[GET /authorize] then choose(params)
    when %w[POST /authorize] then approve(params)
    when %w[POST /token] then exchange(params)
    else [404, {}, []]
    end
  end

  def id_token(sub, **claims)
    now = Time.now.to_i
    payload = { iss: @issuer, aud: @client[:client_id], sub: sub, iat: now, exp: now + 600, **PEOPLE.fetch(sub, {}), **claims }
    JWT.encode(payload, @key, "RS256", { kid: "k1" })
  end

  private

  def settings
    { issuer: @issuer, jwks_uri: "#{@issuer}/jwks",
      authorization_endpoint: "#{@issuer}/authorize", token_endpoint: "#{@issuer}/token" }
  end

  # 誰としてログインするかを選ぶ画面。知らないアプリや、登録していない戻り先は断る
  def choose(params)
    known = params.values_at(:client_id, :redirect_uri) == @client.values_at(:client_id, :redirect_uri)
    return [400, { "content-type" => "text/plain; charset=utf-8" }, ["登録していないアプリか、戻り先です"]] unless known

    hidden = params.map { |name, value| %(<input type="hidden" name="#{name}" value="#{Rack::Utils.escape_html(value)}">) }
    buttons = PEOPLE.map { |sub, person| %(<p><button name="sub" value="#{sub}">#{person[:name]}（#{person[:email]}）</button></p>) }
    html = %(<!DOCTYPE html><html lang="ja"><title>練習用のログイン</title><h1>どの人としてログインしますか</h1>
             <form method="post" action="/authorize">#{hidden.join}#{buttons.join}</form></html>)
    [200, { "content-type" => "text/html; charset=utf-8" }, [html]]
  end

  # 引換券を持たせて、アプリへ戻す
  def approve(params)
    code = SecureRandom.urlsafe_base64(32)
    @codes[code] = params.merge(expires_at: Time.now + 60)
    [302, { "location" => "#{@client[:redirect_uri]}?#{URI.encode_www_form(code: code, state: params[:state])}" }, []]
  end

  # サーバー同士の通信。引換券を ID トークンに替える
  def exchange(params)
    grant = @codes.delete(params[:code])  # 1 回しか使えない
    challenge = [Digest::SHA256.digest(params[:code_verifier].to_s)].pack("m0").tr("+/", "-_").delete("=")
    valid = grant && grant[:expires_at] > Time.now && params.slice(:client_id, :client_secret, :redirect_uri) == @client &&
            grant[:code_challenge] == challenge
    return json({ error: "invalid_grant" }, 400) unless valid

    json({ access_token: SecureRandom.hex(16), token_type: "Bearer", expires_in: 600, id_token: id_token(grant[:sub], nonce: grant[:nonce]) })
  end

  def json(data, status = 200) = [status, { "content-type" => "application/json" }, [JSON.generate(data)]]
end
```

```ruby
# script/practice_idp.ru
# bundle exec rackup script/practice_idp.ru -p 9393
require_relative "../test/support/practice_idp"

run PracticeIdp.new(
  issuer: "http://localhost:9393", client_id: "taskapp", client_secret: "renshuu-dake",
  redirect_uri: "http://localhost:3000/auth/google/callback"
)
```

```bash
bundle exec rackup script/practice_idp.ru -p 9393
```

相手の仕事は、これで全部です。本物の Google も、同じ順番で答えます。違うのは、ログインの確かめ方と、規模です。

## アプリの側

相手の側の番号と、自分の `users` を結ぶ表を作ります。

```ruby
# db/migrate/20261210100000_create_identities.rb
class CreateIdentities < ActiveRecord::Migration[8.1]
  def change
    create_table :identities do |t|
      t.references :user, null: false, foreign_key: true
      t.string :provider, null: false  # "google" や "apple"
      t.string :uid, null: false       # 相手の側の、変わらない番号（sub）
      t.timestamps
      t.index %i[provider uid], unique: true
    end
  end
end
```

`users` に `google_id` を足す方法もありますが、別の表なら、Apple も GitHub も同じ形で足せます。

```ruby
# app/models/openid_provider.rb
require "net/http"

# OpenID Connect の相手（Google など）と、決まりどおりに話す
class OpenidProvider
  class Error < StandardError; end

  def self.google
    new(
      issuer: ENV.fetch("GOOGLE_ISSUER", "https://accounts.google.com"),
      client_id: ENV.fetch("GOOGLE_CLIENT_ID"),
      client_secret: ENV.fetch("GOOGLE_CLIENT_SECRET")
    )
  end

  def initialize(issuer:, client_id:, client_secret: nil)
    @issuer = issuer
    @client_id = client_id
    @client_secret = client_secret
  end

  # 行き：利用者を送り出す先
  def authorization_url(redirect_uri:, state:, nonce:, verifier:)
    query = {
      response_type: "code", client_id: @client_id, redirect_uri: redirect_uri, scope: "openid email profile",
      state: state, nonce: nonce, code_challenge: challenge(verifier), code_challenge_method: "S256"
    }
    "#{settings.fetch("authorization_endpoint")}?#{query.to_query}"
  end

  # 帰り：引換券（code）を ID トークンに替え、中身を確かめる
  def claims(code:, redirect_uri:, nonce:, verifier:)
    answer = request(Net::HTTP::Post, settings.fetch("token_endpoint"), {
      grant_type: "authorization_code", code: code, redirect_uri: redirect_uri,
      client_id: @client_id, client_secret: @client_secret, code_verifier: verifier
    })
    verify(answer.fetch("id_token"), nonce: nonce)
  end

  # 誰が出したか、うち宛てか、期限は切れていないか、うちが頼んだ分か
  def verify(id_token, nonce:)
    claims, = JWT.decode(id_token, nil, true, {
      algorithms: ["RS256"], jwks: method(:keys), required_claims: %w[exp sub],
      iss: @issuer, verify_iss: true, aud: @client_id, verify_aud: true
    })
    raise Error, "nonce が違います" unless ActiveSupport::SecurityUtils.secure_compare(claims["nonce"].to_s, nonce)

    claims
  rescue JWT::DecodeError => error
    raise Error, error.message
  end

  private

  def challenge(verifier) = Base64.urlsafe_encode64(Digest::SHA256.digest(verifier), padding: false)

  # 相手の URL の一覧。決まった場所に置いてある
  def settings
    Rails.cache.fetch("openid/#{@issuer}/settings", expires_in: 1.hour) do
      request(Net::HTTP::Get, "#{@issuer}/.well-known/openid-configuration")
    end
  end

  # 相手の公開鍵。知らない番号の鍵で署名されていたら、取り直す
  def keys(options)
    Rails.cache.fetch("openid/#{@issuer}/keys", expires_in: 1.hour, force: options[:kid_not_found]) do
      request(Net::HTTP::Get, settings.fetch("jwks_uri"))
    end
  end

  def request(method, url, form = nil)
    uri = URI(url)
    request = method.new(uri, "Accept" => "application/json")
    request.set_form_data(form) if form
    response = Net::HTTP.start(uri.host, uri.port, use_ssl: uri.scheme == "https", open_timeout: 3, read_timeout: 5) do |http|
      http.request(request)
    end
    raise Error, "#{uri.path} が #{response.code} を返しました" unless response.is_a?(Net::HTTPSuccess)

    JSON.parse(response.body)
  rescue SocketError, SystemCallError, Timeout::Error, OpenSSL::SSL::SSLError, JSON::ParserError => error
    raise Error, error.class.name
  end
end
```

- 相手の URL は、`/.well-known/openid-configuration` に並んでいます。書いておくのは、`issuer` の 1 つだけです
- 公開鍵は、ときどき変わります。知らない番号の鍵が出てきたら、取り直します
- `algorithms: ["RS256"]` は、必ず書いてください。書かないと、相手の言う「署名の方法」を信じることになります（演習 38-4）
- 通信には、待つ時間の上限を付けました。Google が遅いときに、こちらのサーバーまで詰まるのを防ぎます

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
    start_new_session_for Identity.sign_in("google", claims)
    redirect_to after_authentication_url
  rescue OpenidProvider::Error => error
    logger.warn("Google でのログインに失敗: #{error.message}")
    give_up("failed")
  rescue Identity::EmailTaken, Identity::EmailUnverified => error
    give_up(error.class.name.demodulize.underscore)
  end

  private

  def provider = OpenidProvider.google
  def give_up(reason) = redirect_to(new_session_path, notice: t("notices.google.#{reason}"))
end
```

`state`、`nonce`、`verifier` は、送り出すときにセッションへ控え、戻ってきたら 1 回で捨てます。

```ruby
# config/routes.rb
post "auth/google", to: "google_sessions#create", as: :google_sign_in
get "auth/google/callback", to: "google_sessions#callback", as: :google_callback
```

```erb
<%# app/views/sessions/new.html.erb に足す %>
<%= button_to "Google でログイン", google_sign_in_path, class: "button", data: { turbo: false } %>
```

始めるときも、リンクではなくボタンにします。リンクだと、ほかのサイトから勝手に始めさせられるからです。よそのサイトへ移るので、Turbo は切っておきます。

## 同じ人だと、どう決めるか

```ruby
# app/models/identity.rb
# 「Google の 1001 番の人」が、このアプリの誰なのか
class Identity < ApplicationRecord
  class EmailUnverified < StandardError; end
  class EmailTaken < StandardError; end

  belongs_to :user

  # 初めての人なら、登録も済ませる
  def self.sign_in(provider, claims)
    identity = find_by(provider: provider, uid: claims.fetch("sub"))
    return identity.user if identity

    raise EmailUnverified unless claims["email_verified"].to_s == "true"
    raise EmailTaken if User.exists?(email: claims["email"])

    transaction do
      # パスワードは、誰も知らない文字にしておく。要るときは、メールで決め直せる
      user = User.create!(name: claims["name"].presence || "名前なし", email: claims["email"], password: SecureRandom.base58(40))
      user.identities.create!(provider: provider, uid: claims["sub"])
      user
    end
  end
end
```

**手がかりは `sub` だけです。** メールアドレスではいけません。アドレスは変わることがあり、別の人に割り当て直されることもあります。

「同じアドレスの人がもういるなら、つないであげる」のも危険です。次のことが起きます。

1. 攻撃する人が、あなたのアドレスで、先に登録しておく（第 37 章のままだと、できてしまいます）
2. あなたが「Google でログイン」を押す
3. 同じアドレスなので、攻撃する人が作ったアカウントにつながる
4. 攻撃する人は、自分で決めたパスワードで、いつでも中を見られる

だから、勝手にはつなぎません。いちどパスワードでログインしてもらい、そのあとで、本人につないでもらいます（演習 38-5）。

## 動かす

合い言葉は、コードに書かずに環境変数で渡します。

```bash
GOOGLE_ISSUER=http://localhost:9393 GOOGLE_CLIENT_ID=taskapp \
  GOOGLE_CLIENT_SECRET=renshuu-dake bin/rails server
```

ログインの画面で「Google でログイン」を押し、高橋さんを選んでください。初めてなら登録も済み、そのままログインします。山田さんを選ぶと、「登録済みです」と断られます。

本物の Google につなぐときは、`GOOGLE_ISSUER` を消し、Google Cloud の管理画面で発行した `GOOGLE_CLIENT_ID` と `GOOGLE_CLIENT_SECRET` を渡します。そのとき、戻り先として `http://localhost:3000/auth/google/callback` を登録します。画面の手順は変わるので、[公式の説明](https://developers.google.com/identity/openid-connect/openid-connect)で確かめてください。

テストでも、練習用の相手を本物のサーバーとして動かします。

```ruby
# test/support/idp_helper.rb
require "puma"
require "puma/server"
require_relative "practice_idp"

# 練習用の相手を、テストのあいだだけ、本物のサーバーとして動かす
module IdpHelper
  CLIENT = { client_id: "taskapp", client_secret: "tesuto-dake" }.freeze

  def start_idp(name)
    idp = PracticeIdp.new(**CLIENT, redirect_uri: google_callback_url)
    @idp_server = Puma::Server.new(idp)
    @idp_server.add_tcp_listener("127.0.0.1", 0)
    @idp_server.run
    idp.issuer = "http://127.0.0.1:#{@idp_server.connected_ports.first}"
    ENV.update("#{name}_ISSUER" => idp.issuer, "#{name}_CLIENT_ID" => CLIENT[:client_id], "#{name}_CLIENT_SECRET" => CLIENT[:client_secret])
    idp
  end

  def after_teardown
    @idp_server&.stop(true)
    super
  end
end
```

```ruby
# test/integration/google_sign_in_test.rb
require "test_helper"
require "support/idp_helper"

class GoogleSignInTest < ActionDispatch::IntegrationTest
  include IdpHelper

  setup { @idp = start_idp("GOOGLE") }

  test "初めての人は、登録とログインが一度に済む。2 回目は、同じ人になる" do
    assert_difference -> { User.count }, 1 do
      2.times do
        reset!  # 新しいブラウザのつもり
        visit_google_as "1001"
      end
    end
    assert_redirected_to root_url
    follow_redirect!
    assert_dom ".account", /高橋/
    assert_equal 2, User.find_by!(email: "takahashi@example.com").sessions.count
  end

  test "同じメールアドレスの人がもういたら、勝手につながない" do
    assert_no_difference -> { Identity.count } do
      visit_google_as "1002"
    end
    follow_redirect!
    assert_dom ".notice", /登録済みです/
  end

  test "送り出した覚えのない帰りは、受け付けない" do
    get google_callback_url(state: "nise", code: "nise")
    assert_redirected_to new_session_url

    # 攻撃する人が、自分の引換券を、ほかの人に踏ませる
    attacker = go_to_google_as("1001")
    reset!
    get attacker
    assert_redirected_to new_session_url
    assert_empty Session.all
  end

  test "同じ帰りの URL は、2 回使えない" do
    back = go_to_google_as("1001")
    get back
    assert_redirected_to root_url
    delete session_url
    get back
    assert_redirected_to new_session_url
  end

  test "やめて戻ってきても、壊れない" do
    post google_sign_in_url
    get google_callback_url(state: query(response.location)["state"], error: "access_denied")
    follow_redirect!
    assert_dom ".notice", "ログインをやめました"
  end

  private

  def visit_google_as(sub) = get(go_to_google_as(sub))

  # ブラウザの代わりに、相手の画面で人を選ぶ。戻り先の URL を返す
  def go_to_google_as(sub)
    post google_sign_in_url
    form = query(response.location).merge("sub" => sub)
    Net::HTTP.post_form(URI("#{@idp.issuer}/authorize"), form)["location"]
  end

  def query(url) = URI.decode_www_form(URI(url).query).to_h
end
```

### 自分で書くか、gem に任せるか

仕組みを知るために、手で書きました。公開するサービスでは、`omniauth` と、相手ごとの gem（Google なら `omniauth-google-oauth2`）を使うのが無難です。相手が増えたときや、標準が変わったときに、多くの人の目で直されるからです。この章を終えていれば、設定の 1 行ずつの意味が分かるはずです。

## アプリからのログイン

iOS や Flutter では、2 つの作り方があります。

|  | 端末の中で ID トークンをもらう | Web のログインを開く |
| --- | --- | --- |
| 使うもの | Sign in with Apple、Google の公式 SDK | `ASWebAuthenticationSession` |
| サーバーの仕事 | 届いた ID トークンを確かめ、自分のトークンを返す | この章の Web 版と同じ。最後にアプリへ引換券で戻す |
| 向いている場面 | 決まった 1〜2 社 | 会社ごとの認証基盤など、相手が多いとき |

どちらでも、守ることは同じです。

- **アプリの中に、`client_secret` を入れない。** 取り出されます。だから PKCE があります
- **届いた ID トークンは、必ずサーバーで確かめる。** アプリが「この人は 1001 番です」と送ってきても、信じてはいけません
- **自分のトークンに替えて返す。** 相手の ID トークンを、毎回の通信に使い回しません

アプリの中の `WKWebView` で、相手のログイン画面を開いてはいけません。打ち込んだパスワードを、アプリが読めてしまうからです。Google は、これを断っています。

App Store で配るなら、決まりも 2 つ関係します。Google などのログインを使うときは、名前とメールアドレスしか集めず、アドレスを隠せるログインも並べること（審査の指針 4.8。Sign in with Apple が当てはまります）。そして、登録ができるなら、アプリの中から退会もできること（5.1.1）です。例外もあるので、[原文](https://developer.apple.com/app-store/review/guidelines/)で確かめてください。

## まとめ

- OAuth は許可、OpenID Connect はログインの約束
- ブラウザには引換券だけを持たせ、本物はサーバー同士で受け取る
- `state`、PKCE、`nonce` は、送り出すときに控え、1 回で捨てる
- 同じ人かどうかは `sub` で決める。メールアドレスで勝手につながない
- アプリから届いた ID トークンも、サーバーで確かめてから、自分のトークンに替える

## 演習課題

### 38-1 ★ どれを使うか

ID トークン、アクセストークン、更新トークン、自分のアプリのトークン。次の場面では、どれを使いますか。

1. サーバーが、ログインした人の番号を知る
2. サーバーが、利用者の Google カレンダーの予定を読む
3. iOS アプリが、タスクの一覧をもらう
4. 夜中の処理で、カレンダーを読もうとしたら、期限が切れていた

### 38-2 ★ 抜けた守り

次の作りには、守りが 1 つずつ欠けています。何が起きるかと、直し方を答えてください。

1. `state` を、毎回同じ `"login"` にしている
2. 戻り先を「`https://app.example` で始まればよい」としている
3. ID トークンの中身を読むだけで、署名を確かめていない
4. `aud` を確かめていない
5. `/api/v1/login?google_id=1001` で、自分のトークンを返す

### 38-3 ★★ 手で 1 周する

Rails を使わずに、`curl` とブラウザだけで ID トークンを手に入れてください。

```bash
V=$(openssl rand -hex 32)
C=$(printf %s "$V" | openssl dgst -sha256 -binary | openssl base64 | tr '+/' '-_' | tr -d '=')
```

`C` が、verifier のハッシュです。`/authorize` に必要なものを付けた URL を組み立て、ブラウザで開きます。戻り先のページは開けませんが、アドレス欄に引換券が見えます。60 秒以内に `/token` へ送ってください。

1. 受け取った ID トークンの、真ん中の部分を読む
2. 同じ引換券を、もう一度送る
3. `V` を 1 文字変えて送る
4. 引換券を、61 秒待ってから送る

### 38-4 ★★ ID トークンを自分で確かめる

`jwt` を使わず、`openssl` だけで確かめてください。

```ruby
# ch38/id_token_test.rb
require "minitest/autorun"
require_relative "id_token"

class IdTokenTest < Minitest::Test
  KEY = OpenSSL::PKey::RSA.new(2048)
  CLAIMS = { iss: "https://idp.example", aud: "taskapp", sub: "1001", nonce: "n1", exp: Time.now.to_i + 600 }.freeze

  def setup
    @checker = IdToken.new(issuer: "https://idp.example", audience: "taskapp", keys: { "k1" => KEY.public_key })
  end

  def test_正しいものは_中身を返す
    assert_equal "1001", verify(sign(CLAIMS))["sub"]
  end

  def test_中身を書き換えると断る
    header, _, signature = sign(CLAIMS).split(".")
    assert_invalid [header, part(CLAIMS.merge(sub: "1002")), signature].join(".")
  end

  def test_期限切れ_よそのアプリ宛て_違う相手が出したもの_頼んだ覚えのないものは断る
    changes = [{ exp: Time.now.to_i - 1 }, { aud: "hoka-no-app" }, { iss: "https://nise.example" }, { nonce: "n2" }, { exp: nil }]
    changes.each { |change| assert_invalid sign(CLAIMS.merge(change)) }
  end

  def test_署名なしは断る
    assert_invalid "#{part(alg: "none", kid: "k1")}.#{part(CLAIMS)}."
  end

  # 公開鍵は誰でも手に入る。それを合い言葉にした署名を、信じてはいけない
  def test_相手の言う署名の方法を信じない
    signed = "#{part(alg: "HS256", kid: "k1")}.#{part(CLAIMS)}"
    signature = OpenSSL::HMAC.digest("SHA256", KEY.public_key.to_pem, signed)
    assert_invalid "#{signed}.#{encode(signature)}"
  end

  def test_知らない鍵と_形のおかしなものは断る
    assert_invalid sign(CLAIMS, kid: "k9")
    ["", "a.b", "a.b.c", "#{part({})}.#{part([])}.x"].each { |token| assert_invalid token }
  end

  private

  def verify(token) = @checker.verify(token, nonce: "n1")
  def assert_invalid(token) = assert_raises(IdToken::Invalid, token) { verify(token) }

  def sign(claims, kid: "k1")
    signed = "#{part(alg: "RS256", kid:)}.#{part(claims)}"
    "#{signed}.#{encode(KEY.sign("SHA256", signed))}"
  end

  def part(data) = encode(JSON.generate(data))
  def encode(bytes) = [bytes].pack("m0").tr("+/", "-_").delete("=")
end
```

`test_相手の言う署名の方法を信じない` が、昔いくつものライブラリにあった有名な穴です。なぜ通ってしまうのかも、説明してください。

**使い方のまとめ**

- `"-_".tr("-_", "+/")` → `"+/"`：文字を 1 つずつ置きかえる。JWT の Base64 は、`+` と `/` の代わりに `-` と `_` を使う
- `"YQ".ljust(4, "=")` → `"YQ=="`：足りない分を、右に足す。JWT では、終わりの `=` が省いてある
- `"YQ==".unpack1("m0")` → `"a"`：Base64 を戻す。形がおかしければ `ArgumentError` になる
- `"a.b.c".rpartition(".")` → `["a.b", ".", "c"]`：最後の区切りで、前、区切り、後ろに分ける
- `key.verify("SHA256", signature, data)`：署名が合っていれば `true`

### 38-5 ★★ つなぐ、外す

パスワードで登録した人が、あとから Google をつなげるようにしてください。`callback` に来たとき、もうログインしていれば、つなぐという意味になります。

```ruby
# test/integration/identities_test.rb
require "test_helper"
require "support/idp_helper"

class IdentitiesTest < ActionDispatch::IntegrationTest
  include IdpHelper

  setup do
    @idp = start_idp("GOOGLE")
    sign_in_as users(:yamada)
  end

  test "ログインしてからつなぐと、次からは Google でも同じ人になる" do
    come_back_from_google_as "1002"
    assert_redirected_to identities_url
    delete session_url
    come_back_from_google_as "1002"
    assert_equal users(:yamada), Session.last.user
  end

  test "ほかの人がつないだ Google は、つなげない" do
    users(:sato).identities.create!(provider: "google", uid: "1002")
    come_back_from_google_as "1002"
    follow_redirect!
    assert_dom ".notice", /ほかの人とつながっています/
    assert_empty users(:yamada).identities
  end

  test "外せる。ほかの人のものは外せない" do
    mine, his = [users(:yamada), users(:sato)].map { |user| user.identities.create!(provider: "google", uid: user.id.to_s) }
    delete identity_url(mine)
    assert_redirected_to identities_url
    delete identity_url(his)
    assert_response :not_found
    assert_equal [his], Identity.all
  end

  private

  def come_back_from_google_as(sub)
    post google_sign_in_url
    form = URI.decode_www_form(URI(response.location).query).to_h.merge("sub" => sub)
    get Net::HTTP.post_form(URI("#{@idp.issuer}/authorize"), form)["location"]
  end
end
```

**使い方のまとめ**

- `create_or_find_by!(provider: "google", uid: "1") { |new| new.user = user }`：まず作ってみて、もうあれば、それを返す。`{ }` は、作るときだけ動く。重なりを断る索引があるときに使う

### 38-6 ★★★ Sign in with Apple

iOS アプリから ID トークンを受け取り、ログインさせる API を作ってください。アプリの側は、次の順番で動きます。

1. ランダムな `nonce` を作り、その SHA-256 を `request.nonce` に入れて、Sign in with Apple を呼ぶ
2. 受け取った `identityToken` と、**元の** `nonce`、名前をサーバーに送る

名前は、初めてのときしか受け取れません。ID トークンの宛先（`aud`）は、アプリの Bundle ID です。

```ruby
# test/integration/api/v1/apple_session_test.rb
require "test_helper"
require "support/idp_helper"

class Api::V1::AppleSessionTest < ApiTestCase
  include IdpHelper

  setup do
    @apple = start_idp("APPLE")
    @token = nil
  end

  test "初めての人は登録され、受け取ったトークンで API を呼べる" do
    sign_in "1001", name: "高橋 一郎"
    assert_response :created
    assert_equal "高橋 一郎", json.dig("user", "name")

    @token = json["token"]
    get api_v1_session_url
    assert_response :success
  end

  test "2 回目は、名前が届かなくても同じ人になる" do
    sign_in "1001", name: "高橋 一郎"
    assert_no_difference(-> { User.count }) { sign_in "1001" }
    assert_equal "高橋 一郎", json.dig("user", "name")
  end

  test "nonce が合わないもの、よそのアプリ宛てのものは 401" do
    post api_v1_apple_session_url, params: { identity_token: token_for("1001", "a"), nonce: "b" }, as: :json
    assert_response :unauthorized
    post api_v1_apple_session_url, params: { identity_token: token_for("1001", "a", aud: "com.example.other"), nonce: "a" }, as: :json
    assert_response :unauthorized
    assert_equal "/problems/apple-sign-in-failed", json["type"]
  end

  test "同じメールアドレスの人がもういたら 409" do
    sign_in "1002"
    assert_response :conflict
  end

  private

  def sign_in(sub, name: nil)
    nonce = SecureRandom.hex
    post api_v1_apple_session_url, params: { identity_token: token_for(sub, nonce), nonce: nonce, name: name }, as: :json
  end

  def token_for(sub, nonce, **claims)
    @apple.id_token(sub, nonce: Digest::SHA256.hexdigest(nonce), **claims)
  end
end
```

---

[前へ：第37章 認証](ch37-authentication.md) ｜ [目次](../README.md) ｜ [次へ：第39章 認可とアプリ連携](ch39-authorization.md)
