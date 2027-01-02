# 第 17 章　ミニフレームワーク：Rails の骨組みを自分で作る

## この章のゴール

- コントローラが「アクションごとの Rack アプリ」だと説明できる
- コントローラの `@todos` が、ビューで読める仕組みを説明できる
- Cookie に署名する理由と、署名では守れないものを言える
- 例外を 1 か所で受け止め、利用者とログに別々のものを見せられる
- Rails のソースコードから、目的の処理を探せる

## iOS の視点

UIKit は、`viewDidLoad` や `viewWillAppear` を、決まった順番で呼んでくれます。あなたは呼び出すコードを書かず、呼ばれる場所に処理を書くだけです。

ライブラリは自分が呼ぶもの、フレームワークは自分を呼ぶものです。Rails のコントローラも同じで、`index` を呼ぶのはあなたではありません。この章では、呼ぶ側を作ります。

## 全体の形

前の章のアプリでは、`TodoApp` の中に、HTML を返す処理や移動の処理が混ざっていました。どのアプリでも同じになる部分を取り出し、Mikan という名前のフレームワークにします。

![リクエストはミドルウェア、ルーター、フィルタ、アクション、ビューの順に進み、返事が来た道を戻る](../images/ch17-1.png)

```text
mikan/
├── lib/mikan.rb
├── lib/mikan/router.rb           第 16 章のルーターを移し、"todos#index" と書けるようにする
├── lib/mikan/view.rb             第 16 章のビューを育てる
├── lib/mikan/controller.rb       この章で書く
├── lib/mikan/error_pages.rb      この章で書く
└── test/mikan_test.rb
```

## コントローラ

先に、使う側のコードを見ます。Rails を触ったことがあれば、読めるはずです。

```ruby
# ch17/todo/todos_controller.rb
class TodosController < Mikan::Controller
  before_action :load_todos

  def index; end  # 画面を出すだけなら、中身は要らない

  def create
    @title = params["title"].to_s.strip
    if @title.length.between?(1, 100)
      STORE.add(@title)
      redirect_to "/todos", notice: "追加しました"
    else
      @error = "1〜100 文字で入力してください"
      render :index, status: 422
    end
  end

  def update
    raise Mikan::NotFound unless STORE.toggle(id)

    redirect_to "/todos"
  end

  def destroy
    raise Mikan::NotFound unless STORE.delete(id)

    redirect_to "/todos", notice: "削除しました"
  end

  private

  def load_todos = @todos = STORE.all
  def id = Integer(params["id"], 10, exception: false)
end
```

これを動かすフレームワークが、次のコードです。

```ruby
# mikan/lib/mikan/controller.rb
require "json"
require "rack"

module Mikan
  class Controller
    class << self
      attr_writer :views

      def views = @views || superclass.views

      # 「このアクションを動かす Rack アプリ」を返す
      def action(name) = ->(env) { new(env).process(name) }

      def before_action(*names) = own_filters.concat(names)

      # 親クラスの分を先に動かす
      def filters = (self == Controller ? [] : superclass.filters) + own_filters

      private

      def own_filters = @own_filters ||= []
    end

    # フレームワークの変数は @_ で始め、アプリの変数と分ける
    def initialize(env)
      @_request = Rack::Request.new(env)
      @flash = session.delete("flash")
    end

    def process(action)
      self.class.filters.each do |filter|
        send(filter)
        # フィルタが返事を決めたら、そこで終わる
        return @_response if @_response
      end
      public_send(action)
      @_response || render(action)  # 何も決めなければ、同じ名前の画面を返す
    end

    private

    def request = @_request
    def session = request.env["rack.session"] ||= {}
    def params = @_params ||= request.params.merge(request.env.fetch("router.params", {}))

    def render(name, status: 200)
      assigns = instance_variables.reject { |variable| variable.start_with?("@_") }
                                  .to_h { |variable| [variable, instance_variable_get(variable)] }
      view = View.new(self.class.views, assigns)
      folder = self.class.name.delete_suffix("Controller").downcase
      content = view.render("#{folder}/#{name}")
      respond(status, "text/html; charset=utf-8", view.render("layout") { content })
    end

    def json(value, status: 200) = respond(status, "application/json", JSON.generate(value))

    def redirect_to(path, notice: nil)
      session["flash"] = notice if notice
      @_response = [303, { "location" => path }, []]
    end

    def respond(status, type, body)
      @_response = [status, { "content-type" => type }, [body]]
    end
  end
end
```

### 魔法の種明かし

- **`TodosController.action(:index)` は、Rack アプリを返す。** 呼ばれるたびに新しいコントローラを 1 つ作り、`index` を動かす。だから、`@todos` がほかの人のリクエストと混ざらない。Rails にも、同じ名前のメソッドがある
- **`before_action` は、クラスの配列に名前を足すだけ。** リクエストが来ると、`process` が順番に呼ぶ。途中で返事が決まれば、アクションは動かない
- **`render` を書かなくても画面が出る。** アクションが終わっても返事がなければ、同じ名前の画面を返しているだけ
- **`@todos` がビューで読めるのは、コピーしているから。** `assigns` がインスタンス変数を集め、ビューの側に同じ名前で作り直す

ビューは、受け取った変数を自分のものにします。

```ruby
# mikan/lib/mikan/view.rb
require "erb"

module Mikan
  class View
    class SafeString < String; end

    class Compiler < ERB::Compiler
      def add_insert_cmd(out, content)
        out.push("#{@insert_cmd}(::Mikan::View.escape((#{content})))")
      end
    end

    class Template < ERB
      def make_compiler(trim_mode) = Compiler.new(trim_mode)
    end

    def self.escape(value)
      value.is_a?(SafeString) ? value : SafeString.new(ERB::Util.html_escape(value.to_s))
    end

    # assigns：コントローラのインスタンス変数。同じ名前で、こちらにも作る
    def initialize(dir, assigns = {})
      @_dir = dir
      assigns.each { |name, value| instance_variable_set(name, value) }
    end

    # テンプレートの中からも呼べる。ブロックを渡すと、テンプレートの yield で受け取れる
    def render(name, **locals, &)
      path = File.join(@_dir, "#{name}.html.erb")
      template = Template.new(File.read(path), trim_mode: "-")
      template.filename = path
      context = binding
      locals.each { |key, value| context.local_variable_set(key, value) }
      SafeString.new(template.result(context))
    end
  end
end
```

`render "todos/_todo", todo: todo` のように、テンプレートの中から別のテンプレートも呼べます。この部品をパーシャルと呼びます。レイアウトの `<%= yield %>` には、`render` に渡したブロックの値が入ります。

ルーターには、`"todos#index"` という書き方を足しました。

```ruby
def endpoint(target)
  return target if target.respond_to?(:call)

  controller, action = target.split("#")
  ->(env) { Object.const_get("#{controller.capitalize}Controller").action(action.to_sym).call(env) }
end
```

`const_get` に渡すのは、開発者がルートに書いた名前だけです。利用者の入力は入りません（第 13 章）。

## セッション：続きの会話にする

HTTP は、前のリクエストを覚えていません。同じ人だと分かるのは、Cookie を送り返してくれるからです（第 5 章）。

では、Cookie に `user_id=7` と書いておけば、ログインを覚えられるでしょうか。Cookie は利用者の手元にあるので、`user_id=1` に書き換えられます。

### やってみよう：署名を付ける

```ruby
# ch17/signed_cookie.rb
require "base64"
require "json"
require "openssl"

# 中身に「印鑑」を付けて Cookie に入れる。書き換えられたら nil を返す
class SignedCookie
  def initialize(secret)
    raise ArgumentError, "鍵が短すぎます" if secret.bytesize < 32

    @secret = secret
  end

  def dump(value)
    data = Base64.urlsafe_encode64(JSON.generate(value), padding: false)
    "#{data}.#{sign(data)}"
  end

  def load(cookie)
    data, signature = cookie.to_s.split(".", 2)
    return unless signature && OpenSSL.secure_compare(signature, sign(data))

    JSON.parse(Base64.urlsafe_decode64(data))
  end

  private

  def sign(data) = OpenSSL::HMAC.hexdigest("SHA256", @secret, data)
end

if __FILE__ == $PROGRAM_NAME
  signer = SignedCookie.new(ENV.fetch("SESSION_SECRET"))
  cookie = signer.dump({ user_id: 7 })
  puts cookie
  puts Base64.urlsafe_decode64(cookie.split(".").first)     # 鍵がなくても読める
  p signer.load(cookie)

  forged = "#{Base64.urlsafe_encode64('{"user_id":1}', padding: false)}.#{cookie.split(".").last}"
  p signer.load(forged)  # 中身を変えると、印鑑が合わない
end
```

鍵は、コードに書かずに環境変数で渡します。

```bash
export SESSION_SECRET=$(ruby -rsecurerandom -e 'puts SecureRandom.hex(64)')
ruby ch17/signed_cookie.rb
```

```text
eyJ1c2VyX2lkIjo3fQ.02ea59df1e6813b52358aa5d0aa7832ebff61e96bfcabb84cd0562e710ec8d1d
{"user_id":7}
{"user_id" => 7}
nil
```

HMAC は、鍵を知っている人だけが計算できる印鑑です。中身を 1 文字でも変えると、合わなくなります。

ただし、署名で守れるのは改ざんだけです。

| 心配ごと | 署名 | 暗号化 |
| --- | --- | --- |
| 中身を書き換えられる | 防げる | 防げる |
| 中身を読まれる | 防げない | 防げる |
| Cookie ごと盗まれ、本人のふりをされる | 防げない | 防げない |

3 つ目を防ぐのは、Cookie の属性と HTTPS です。JavaScript から読めなくする `HttpOnly`、HTTPS だけで送る `Secure`、よそのサイトからは送らない `SameSite` を付けます。

実際のアプリでは、暗号化まで行う `rack-session` を使います。`Gemfile` に `gem "rack-session", "2.1.2"` を足してください。

```ruby
# ch17/todo/config.ru
require "rack/session"
require_relative "../../ch16/todo_store"
require_relative "../../mikan/lib/mikan"
require_relative "todos_controller"

STORE = TodoStore.new
Mikan::Controller.views = "#{__dir__}/views"
production = ENV["APP_ENV"] == "production"

use Mikan::ErrorPages, debug: !production
use Rack::MethodOverride
use Rack::Session::Cookie, key: "mikan.session", secrets: ENV.fetch("SESSION_SECRET"),
                           same_site: :lax, secure: production

run(Mikan::Router.draw do
  get "/todos", to: "todos#index"
  post "/todos", to: "todos#create"
  patch "/todos/:id", to: "todos#update"
  delete "/todos/:id", to: "todos#destroy"
end)
```

### お知らせ（flash）

「追加しました」は、移動した先の画面で 1 回だけ出したいものです。Mikan は、`redirect_to` のときにセッションへ入れ、次のリクエストの始めに取り出して消します。Rails の `flash` も、同じ考え方です。

## エラーを受け止める

アクションの中で例外が起きたとき、何を見せるべきでしょうか。

- 利用者には、起きたことだけを短く伝える。内部の情報は、攻撃の手がかりになる
- 開発者には、原因の行まで全部残す

```ruby
# mikan/lib/mikan/error_pages.rb
module Mikan
  # どこかで起きた例外を、最後に受け止めるミドルウェア
  class ErrorPages
    def initialize(app, debug: false)
      @app = app
      @debug = debug
    end

    def call(env)
      @app.call(env)
    rescue NotFound
      page(404, "ページが見つかりません")
    rescue StandardError => error
      # 詳しいことはログへ
      env["rack.errors"].puts error.full_message(highlight: false)
      page(500, @debug ? error.full_message(highlight: false) : "エラーが起きました")
    end

    private

    def page(status, text)
      html = "<!doctype html><meta charset=\"utf-8\"><title>#{status}</title><pre>#{View.escape(text)}</pre>"
      [status, { "content-type" => "text/html; charset=utf-8" }, [html]]
    end
  end
end
```

`Mikan::NotFound` を投げれば、どこからでも 404 にできます。Rails で `Todo.find(999)` が 404 になるのも、`ActiveRecord::RecordNotFound` をミドルウェアが受け止めるからです。

### 動かす

```bash
bundle exec puma ch17/todo/config.ru -b tcp://127.0.0.1:9292
```

ビューのファイル 3 つは、解答にあります。フレームワークのテストも付けておきます。

```ruby
# mikan/test/mikan_test.rb
require "minitest/autorun"
require "tmpdir"
require_relative "../lib/mikan"

class NotesController < Mikan::Controller
  before_action :check_key

  def index = @note = "<メモ>"
  def data = json({ id: params["id"], page: params["page"] })
  def create = redirect_to("/notes", notice: "保存しました")
  def broken = raise("秘密の情報")

  private

  def check_key
    respond(403, "text/plain", "だめ") if params["key"] == "bad"
  end
end

class MikanTest < Minitest::Test
  def setup
    @dir = Dir.mktmpdir
    Dir.mkdir("#{@dir}/notes")
    File.write("#{@dir}/layout.html.erb", "[<%= @flash %>|<%= yield %>]")
    File.write("#{@dir}/notes/index.html.erb", '<%= @note %><%= render "notes/_end", mark: "。" %>')
    File.write("#{@dir}/notes/_end.html.erb", "<%= mark %>")
    Mikan::Controller.views = @dir
    router = Mikan::Router.draw do
      get "/notes", to: "notes#index"
      post "/notes", to: "notes#create"
      get "/notes/:id/data", to: "notes#data"
      get "/broken", to: "notes#broken"
    end
    @client = Rack::MockRequest.new(Rack::Lint.new(Mikan::ErrorPages.new(router)))
  end

  def teardown = FileUtils.remove_entry(@dir)

  def test_画面にインスタンス変数とパーシャルを渡せる
    assert_equal "[|&lt;メモ&gt;。]", @client.get("/notes").body.force_encoding("UTF-8")
  end

  def test_フィルタが返事をしたらアクションは動かない
    response = @client.get("/notes?key=bad")
    assert_equal 403, response.status
    assert_equal "だめ", response.body.force_encoding("UTF-8")
  end

  def test_パスとクエリの両方をparamsで読める
    assert_equal '{"id":"7","page":"2"}', @client.get("/notes/7/data?page=2").body
  end

  def test_お知らせは次の1回だけ表示される
    session = {}
    @client.post("/notes", "rack.session" => session)
    bodies = Array.new(2) { @client.get("/notes", "rack.session" => session).body.force_encoding("UTF-8") }
    assert_match(/\A\[保存しました\|/, bodies.first)
    assert_match(/\A\[\|/, bodies.last)
  end

  def test_エラーの中身を利用者に見せない
    errors = StringIO.new
    response = @client.get("/broken", "rack.errors" => errors)
    assert_equal 500, response.status
    refute_includes response.body.force_encoding("UTF-8"), "秘密"
    assert_includes errors.string, "秘密の情報"
  end
end
```

## Rails のソースコードを読む

Mikan を書いたあなたは、Rails の地図をもう持っています。

| Mikan | Rails の場所 | 増えていること |
| --- | --- | --- |
| `Router` | `actionpack` の `action_dispatch/routing` と `journey` | `resources`、逆向きに URL を作る機能 |
| `Controller.action` と `process` | `action_controller/metal.rb` | 部品を 1 つずつ `include` して組み立てる |
| `before_action` | `abstract_controller/callbacks.rb` | `only:`、`around_action` |
| `View` | `actionview` | 画面の変換結果を覚えておく、多言語対応 |
| `ErrorPages` | `action_dispatch/middleware/show_exceptions.rb` | 例外とステータスの対応表 |

### 探し方の 4 手

1. **メソッドの場所を本人に聞く。** コンソールで `TodosController.instance_method(:redirect_to).source_location`
2. **順番を見る。** `TodosController.ancestors` で、どのモジュールが混ざっているかが分かる
3. **止めて、来た道を見る。** 気になる場所に `binding.irb` を置き、`caller.first(20)` を読む
4. **小さく読む。** 1 つのメソッドを読み終えたら、呼んでいる先を 1 つだけ追う。全部を読もうとしない

gem のソースは、手元にあります。`bundle show actionpack` が場所を教えてくれます。

## まとめ

- フレームワークは、自分のコードを決まった順番で呼ぶもの
- コントローラは、リクエストごとに新しく作られる。アクションは Rack アプリになる
- 署名は改ざんを防ぐ。中身を隠すのは暗号化、盗難を防ぐのは Cookie の属性と HTTPS
- 例外は外側の 1 か所で受け止め、利用者には短く、ログには詳しく
- Rails を読むときは、`source_location` と `ancestors` から始める

## 演習課題

### 17-1 ★ Cookie を調べる

Todo アプリの Cookie を、ブラウザの開発者ツールか `curl -i` で見てください。

1. 値を Base64 として読み解くと、中身は読めますか。`signed_cookie.rb` の場合と比べてください
2. 値の途中の 1 文字を変えて送ると、どうなりますか
3. `SESSION_SECRET` を変えてサーバーを起動し直すと、利用者には何が起きますか

### 17-2 ★ 道順を説明する

題名を空にして「追加」を押してから、エラーの画面が出るまでを、通ったファイルとメソッドの順に書いてください。`config.ru` から始めます。

### 17-3 ★★ フィルタに条件を付ける

`Mikan::Controller` を継承した `FilteredController` に、`only:`・`except:` と `after_action` を足してください。

```ruby
# ch17/filtered_controller_test.rb
require "minitest/autorun"
require_relative "filtered_controller"

class FilteredControllerTest < Minitest::Test
  class Base < FilteredController
    before_action :login, except: [:index]
    after_action :stamp

    def index = respond(200, "text/plain", "index")
    def show = respond(200, "text/plain", "show")
    def edit = respond(200, "text/plain", "edit")

    private

    def login
      respond(401, "text/plain", "ログインしてください") unless params["user"]
    end

    def stamp = @_response[1]["x-stamp"] = "ok"
  end

  class Child < Base
    before_action :owner, only: %i[edit]

    private

    def owner
      respond(403, "text/plain", "編集できません") if params["user"] != "owner"
    end
  end

  def get(controller, action, query = "")
    Rack::MockRequest.new(Rack::Lint.new(controller.action(action))).get("/?#{query}")
  end

  def test_exceptに書いたアクションでは動かない
    assert_equal 200, get(Base, :index).status
    assert_equal 401, get(Base, :show).status
  end

  def test_onlyに書いたアクションだけで動く
    assert_equal 200, get(Child, :show, "user=a").status
    assert_equal 403, get(Child, :edit, "user=a").status
    assert_equal 200, get(Child, :edit, "user=owner").status
  end

  def test_親のフィルタが先に動く
    assert_equal 401, get(Child, :edit).status
  end

  def test_after_actionは返事が決まったあとに動く
    assert_equal "ok", get(Base, :index)["x-stamp"]
    assert_nil get(Base, :show)["x-stamp"], "途中で終わったら動かない"
  end
end
```

**使い方のまとめ**

- `[1, 2, 3].reverse_each.to_a` → `[3, 2, 1]`：後ろから順に回す

### 17-4 ★★ rescue\_from

例外の種類ごとに、受け止めるメソッドを決められるようにしてください。

```ruby
# ch17/rescuable_controller_test.rb
require "minitest/autorun"
require_relative "rescuable_controller"

class RescuableControllerTest < Minitest::Test
  class PaymentError < StandardError; end
  class CardError < PaymentError; end

  class Base < RescuableController
    rescue_from StandardError, with: :oops
    rescue_from PaymentError, with: :payment

    def card = raise(CardError, "期限切れ")
    def bug = raise("想定外")

    private

    def oops(_error) = respond(500, "text/plain", "oops")
    def payment(error) = respond(402, "text/plain", error.message)
  end

  class Child < Base
    rescue_from CardError, with: :card_error

    private

    def card_error(_error) = respond(422, "text/plain", "card")
  end

  class Plain < RescuableController
    def bug = raise("だれも受け取らない")
  end

  def get(controller, action) = Rack::MockRequest.new(controller.action(action)).get("/")

  def test_子孫の例外も捕まえる
    response = get(Base, :card)
    assert_equal 402, response.status
    assert_equal "期限切れ", response.body.force_encoding("UTF-8")
  end

  def test_あとに書いたものから順に探す
    assert_equal 500, get(Base, :bug).status
    assert_equal 422, get(Child, :card).status
    assert_equal 500, get(Child, :bug).status
  end

  def test_当てはまらなければ外へ投げる
    assert_raises(RuntimeError) { get(Plain, :bug) }
  end
end
```

### 17-5 ★★ よそのサイトからの送信を断る

ログイン中の人が、悪意のあるサイトを開いたとします。そのサイトのフォームが、あなたのアプリへ勝手に送信すると、本人の操作に見えてしまいます。クロスサイトリクエストフォージェリ（CSRF）と呼ばれる攻撃です。

自分の画面にだけ合言葉を埋め込み、送信のときに確かめるミドルウェアを書いてください。

```ruby
# ch17/csrf_protection_test.rb
require "minitest/autorun"
require "rack"
require_relative "csrf_protection"

class CsrfProtectionTest < Minitest::Test
  def setup
    @session = {}
    inner = ->(env) { [200, { "content-type" => "text/plain" }, [CsrfProtection.token(env)]] }
    @client = Rack::MockRequest.new(Rack::Lint.new(CsrfProtection.new(inner)))
    @token = @client.get("/", "rack.session" => @session).body
  end

  def post(**options) = @client.post("/", "rack.session" => @session, **options).status

  def test_合言葉は同じセッションで変わらない
    assert_equal @token, @client.get("/", "rack.session" => @session).body
    assert_operator @token.length, :>=, 32
  end

  def test_合言葉がなければ403
    assert_equal 403, post
    assert_equal 403, post(params: { "csrf_token" => "ちがう" })
  end

  def test_フォームかヘッダーで送れば通る
    assert_equal 200, post(params: { "csrf_token" => @token })
    assert_equal 200, post("HTTP_X_CSRF_TOKEN" => @token)
  end

  def test_ほかの人のセッションの合言葉は使えない
    status = @client.post("/", "rack.session" => {}, params: { "csrf_token" => @token }).status
    assert_equal 403, status
  end
end
```

`SameSite=Lax` の Cookie だけでも、多くの場合は防げます。それでも合言葉を使う理由を考えてください。

### 17-6 ★★★ 自動で読み直す

コードを直すたびにサーバーを再起動するのは面倒です。ファイルが変わったら読み直すミドルウェアを書いてください。

```ruby
# ch17/reloader_test.rb
require "minitest/autorun"
require "rack"
require "tmpdir"
require_relative "reloader"

class ReloaderTest < Minitest::Test
  def setup
    @dir = Dir.mktmpdir
    write("一", at: 100)
    app = ->(_env) { [200, { "content-type" => "text/plain" }, [Object.const_get(:SampleGreeting).text]] }
    @client = Rack::MockRequest.new(Reloader.new(app, dir: @dir))
  end

  def teardown
    FileUtils.remove_entry(@dir)
    Object.send(:remove_const, :SampleGreeting) if Object.const_defined?(:SampleGreeting)
  end

  def write(text, at:)
    path = "#{@dir}/sample_greeting.rb"
    File.write(path, "class SampleGreeting\n  LINES = []\n  LINES << \"#{text}\"\n  def self.text = LINES.join\nend\n")
    File.utime(at, at, path)
  end

  def body = @client.get("/").body.force_encoding("UTF-8")

  def test_変わったときだけ読み直す
    assert_equal "一", body
    first = Object.const_get(:SampleGreeting)
    body
    assert_same first, Object.const_get(:SampleGreeting)

    write("二", at: 200)
    assert_equal "二", body
    refute_same first, Object.const_get(:SampleGreeting)
  end
end
```

古いクラスを消さずに `load` すると、テストの `LINES` はどうなりますか。`before_action` で同じことが起きると、何が困るでしょうか。

**使い方のまとめ**

- `File.mtime(path)`：そのファイルを、最後に書きかえた時刻
- `File.basename("app/todos_controller.rb", ".rb")` → `"todos_controller"`：フォルダーと、終わりの `.rb` を除いた名前
- `"todos_controller".split("_").map(&:capitalize).join` → `"TodosController"`：ファイルの名前から、クラスの名前を作る

---

[前へ：第16章 ルーティングとビュー](ch16-routing-views.md) ｜ [目次](../README.md) ｜ [次へ：第3部 総合演習](capstone.md)
