# 第 16 章　ルーティングとビュー：URL と HTML をつなぐ

## この章のゴール

- パスから値を取り出すルーターを書ける
- パラメータの 3 つの出どころと、型の罠を説明できる
- ERB テンプレートで HTML を組み立てられる
- エスケープが要る場所を見分け、忘れても安全な仕組みを作れる
- フォームの送信から画面の表示までを、二重送信に強い形で書ける

## iOS の視点

Universal Links を実装すると、`https://example.com/todos/12` のような URL を受け取り、どの画面を開くかを決めるコードを書きます。`pathComponents` を見て分岐し、`12` を取り出す。サーバーのルーティングは、これと同じ仕事です。

画面の考え方も似ています。SwiftUI では「画面は状態の関数」でした。サーバーのビューも、データを渡すと HTML が決まる関数です。違うのは、結果を文字列にして送ると、手を離れることです。あとから一部だけ書き換えることは、基本的にできません（第 34 章で、その続きを学びます）。

## ルーター

ルーターは、メソッドとパスから、担当のアプリを選びます。

```ruby
# ch16/router.rb
require "rack"
require "uri"

class Router
  Route = Data.define(:verb, :pattern, :app)

  def self.draw(&block)
    router = new
    router.instance_exec(&block)
    router
  end

  def initialize
    @routes = []
  end

  # get "/todos/:id", to: app のように書けるメソッドを、5 つ作る
  %w[GET POST PUT PATCH DELETE].each do |verb|
    define_method(verb.downcase) do |path, to:|
      @routes << Route.new(verb: verb, pattern: compile(path), app: to)
    end
  end

  # ルーターも Rack アプリ
  def call(env)
    matches = @routes.filter_map do |route|
      match = route.pattern.match(env["PATH_INFO"])
      [route, match] if match
    end
    return plain(404, "not found") if matches.empty?

    route, match = matches.find { |candidate, _| candidate.verb == env["REQUEST_METHOD"] }
    return plain(405, "method not allowed", "allow" => allowed(matches)) if route.nil?

    env["router.params"] = match.named_captures.transform_values { |value| URI.decode_uri_component(value) }
    route.app.call(env)
  end

  private

  # "/todos/:id" を、/\A\/todos\/(?<id>[^\/]+)\z/ に変える
  def compile(path)
    parts = path.split("/", -1).map do |part|
      part.start_with?(":") ? "(?<#{part.delete_prefix(":")}>[^/]+)" : Regexp.escape(part)
    end
    /\A#{parts.join("/")}\z/
  end

  def allowed(matches) = matches.map { |route, _| route.verb }.uniq.join(", ")

  def plain(status, text, headers = {})
    [status, { "content-type" => "text/plain" }.merge(headers), ["#{text}\n"]]
  end
end
```

`"/todos/:id"` という読みやすい書き方を、`compile` が正規表現に変えます。名前付きの `(?<id>…)` で囲むので、一致したときに `id` の値も取り出せます。

ルーターも `call(env)` に答えます。つまり、ルーターも Rack アプリの 1 つです。

### 気をつけること

- **先に書いたほうが勝つ。** `/todos/:id` を `/todos/new` より前に書くと、`new` という ID のページを探しに行く
- **404 と 405 を分ける。** パスがなければ 404。パスはあるがメソッドが違えば 405 で、使えるメソッドを `Allow` に書く（第 5 章）
- **デコードは、分けたあとに行う。** 先にデコードすると、値の中の `%2F` が区切りの `/` に化けてしまう

動きは、テストで確かめてあります。

```ruby
# ch16/router_test.rb
require "minitest/autorun"
require_relative "router"

class RouterTest < Minitest::Test
  # どのルートに来たかと、取り出した値を返すアプリ
  def show(name) = ->(env) { [200, { "content-type" => "text/plain" }, ["#{name} #{env["router.params"]}"]] }

  def setup
    index, create, new_form, detail = %w[index create new show].map { |name| show(name) }
    router = Router.draw do
      get "/todos", to: index
      post "/todos", to: create
      get "/todos/new", to: new_form
      get "/todos/:id", to: detail
    end
    @client = Rack::MockRequest.new(Rack::Lint.new(router))
  end

  def test_メソッドとパスで選ぶ
    assert_equal "index {}", @client.get("/todos").body
    assert_equal "create {}", @client.post("/todos").body
  end

  def test_パスから値を取り出す
    assert_equal 'show {"id" => "12"}', @client.get("/todos/12").body
    assert_equal 'show {"id" => "牛乳"}', @client.get("/todos/%E7%89%9B%E4%B9%B3").body.force_encoding("UTF-8")
  end

  def test_先に書いたほうが勝つ
    assert_equal "new {}", @client.get("/todos/new").body
  end

  def test_パスがなければ404
    ["/", "/todos/", "/todos/1/edit", "/todosx"].each { |path| assert_equal 404, @client.get(path).status, path }
  end

  def test_メソッドだけ違えば405
    response = @client.delete("/todos")
    assert_equal [405, "GET, POST"], [response.status, response["allow"]]
  end
end
```

## パラメータ

利用者が送ってくる値には、3 つの出どころがあります。

| 出どころ | 例 | 読み方 |
| --- | --- | --- |
| パス | `/todos/12` の `12` | ルーターが取り出す |
| クエリ | `?q=牛乳&page=2` | `Rack::Request#params` |
| 本文 | フォーム、JSON | フォームは `params`。JSON は自分で `JSON.parse` する |

フォームでは、かっこを使って入れ子を表せます。Rails でおなじみの書き方は、Rack の決まりです。

```ruby
Rack::Utils.parse_nested_query("todo[title]=milk&todo[tags][]=a&todo[tags][]=b")
# => {"todo" => {"title" => "milk", "tags" => ["a", "b"]}}
```

### 型の罠

- **数字も文字列で届く。** `params["page"]` は `"2"`。計算する前に `Integer(value, 10, exception: false)` で変え、`nil` なら断る
- **文字列とは限らない。** `?page[]=1` と送られると配列に、`?page[a]=1` と送られると Hash になる。`strip` を呼んだところで例外になる
- **ないことがある。** 画面の `required` は、ブラウザの親切にすぎない。`curl` は守ってくれない

入力は、届いたところで検査します。奥へ通してからでは、どこで壊れたのか分からなくなります。

## HTML を組み立てる：ERB

HTML を文字列の連結で作ると、すぐに読めなくなります。ERB は、HTML の中に Ruby を埋め込むテンプレートです。

| 書き方 | 意味 |
| --- | --- |
| `<%= 式 %>` | 値を埋め込む |
| `<% 文 %>` | 実行するだけ。繰り返しや条件に使う |
| `<%# メモ %>` | コメント。HTML には出ない |
| `-%>` で終える | 行末の改行を出さない |

```html
<h1>やること（<%= todos.size %> 件）</h1>

<form method="post" action="/todos">
  <label>題名 <input name="title" value="<%= title %>" required maxlength="100"></label>
  <button>追加</button>
</form>
<% if error -%>
<p role="alert"><%= error %></p>
<% end -%>

<ul>
<% todos.each do |todo| -%>
  <li>
    <%= todo.done ? "済" : "未" %> <%= todo.title %>
    <form method="post" action="/todos/<%= todo.id %>">
      <button name="_method" value="PATCH">切り替え</button>
      <button name="_method" value="DELETE">削除</button>
    </form>
  </li>
<% end -%>
</ul>
```

## エスケープ：文字と命令を混ぜない

題名に `<b>牛乳</b>` と書いた人がいるとします。そのまま埋め込むと、ブラウザは `<b>` を命令として読みます。太字ならいたずらで済みますが、`<script>` なら、見た人のブラウザで好きなプログラムが動きます。クロスサイトスクリプティング（XSS）と呼ばれる攻撃です。

防ぐ方法は、命令に使う文字を、表示用の書き方に変えることです。これをエスケープと呼びます。

| 文字 | 変えたあと |
| --- | --- |
| `<` | `&lt;` |
| `>` | `&gt;` |
| `&` | `&amp;` |
| `"` | `&quot;` |

### 忘れても安全にする

Ruby に付いてくる ERB は、エスケープしません。毎回自分で書く決まりにすると、いつか誰かが忘れます。そこで、**何も書かなければエスケープされる**仕組みを作ります。

```ruby
# ch16/view.rb
require "erb"

class View
  class SafeString < String; end  # 「もう HTML として安全」という印

  # 印がなければエスケープし、印を付けて返す
  def self.escape(value)
    value.is_a?(SafeString) ? value : SafeString.new(ERB::Util.html_escape(value.to_s))
  end

  # <%= %> の値を、必ず View.escape に通す
  class Compiler < ERB::Compiler
    def add_insert_cmd(out, content)
      out.push("#{@insert_cmd}(::View.escape((#{content})))")
    end
  end

  class Template < ERB
    def make_compiler(trim_mode) = Compiler.new(trim_mode)
  end

  def initialize(dir)
    @dir = dir
  end

  def render(name, layout: "layout", **locals)
    content = evaluate(name, locals)
    layout ? evaluate(layout, locals.merge(content: content)) : content
  end

  private

  def evaluate(name, locals)
    path = File.join(@dir, "#{name}.html.erb")
    template = Template.new(File.read(path), trim_mode: "-")
    template.filename = path  # エラーのとき、正しい行を表示する
    context = template_binding
    locals.each { |key, value| context.local_variable_set(key, value) }
    SafeString.new(template.result(context))
  end

  def template_binding = binding
end
```

- `<%= %>` の値は、必ず `View.escape` を通る
- 部品として作った HTML には、`SafeString` という印を付ける。印があれば、二重にエスケープしない
- Rails の `html_safe` と `raw` は、この印を付けるメソッド。利用者の入力に使ってはいけない

```ruby
# ch16/view_test.rb
require "minitest/autorun"
require "tmpdir"
require_relative "view"

class ViewTest < Minitest::Test
  def render(source, **locals)
    Dir.mktmpdir do |dir|
      File.write("#{dir}/page.html.erb", source)
      File.write("#{dir}/layout.html.erb", "<main><%= content %></main>")
      View.new(dir).render("page", **locals)
    end
  end

  def test_値をエスケープする
    assert_equal "<main><p>&lt;b&gt; &amp; &quot;</p></main>", render("<p><%= text %></p>", text: '<b> & "')
  end

  def test_印の付いた文字列はそのまま
    assert_equal "<main><b>太字</b></main>", render("<%= text %>", text: View::SafeString.new("<b>太字</b>"))
  end

  def test_繰り返しと条件
    source = "<% items.each do |item| -%>\n<li><%= item %></li>\n<% end -%>\n"
    assert_equal "<main><li>1</li>\n<li>2</li>\n</main>", render(source, items: [1, 2])
  end
end
```

### 場所によって、守り方が変わる

| 埋め込む場所 | 守り方 |
| --- | --- |
| 要素の中身 `<p><%= x %></p>` | エスケープ |
| 属性の値 `value="<%= x %>"` | エスケープし、必ず `"` で囲む |
| リンク先 `href="<%= x %>"` | エスケープに加えて、`http` か `https` で始まるかを検査する。`javascript:` は、エスケープしても動いてしまう |
| `<script>` の中 | 埋め込まない。`data-` 属性に入れて、JavaScript から読む（第 33 章） |

## フォームを受け取る

フォームの送信は、読むためのリクエストと書くためのリクエストを、決まった順番でつなぎます。

![POST で保存したあと 303 で一覧へ移動させ、ブラウザが GET で読み直す](../images/ch16-1.png)

**動かせる図**：[303 での移動](https://kimiaki704.github.io/ruby-learning/part03/ch16-routing-views.html#ch16-prg)

保存した直後に、そのまま HTML を返してはいけません。利用者が再読み込みすると、ブラウザは同じ POST をもう一度送ります。303 で移動させておけば、再読み込みされるのは GET です。

入力に誤りがあったときは、422 で同じ画面を返します。利用者が打った文字は、消さずに残します。

```ruby
# ch16/todo_app.rb
require "rack"

class TodoApp
  def initialize(store:, view:)
    @store = store
    @view = view
  end

  def index(_env) = page(200, title: "", error: nil)

  def create(env)
    title = Rack::Request.new(env).params["title"].to_s.strip
    return page(422, title: title, error: "1〜100 文字で入力してください") unless title.length.between?(1, 100)

    @store.add(title)
    redirect("/todos")
  end

  def toggle(env) = @store.toggle(id(env)) ? redirect("/todos") : not_found
  def delete(env) = @store.delete(id(env)) ? redirect("/todos") : not_found

  private

  # 数字でなければ nil。存在しない ID と同じ扱いになる
  def id(env) = Integer(env["router.params"]["id"], 10, exception: false)

  def page(status, **locals)
    html = @view.render("index", todos: @store.all, **locals)
    [status, { "content-type" => "text/html; charset=utf-8" }, [html]]
  end

  def redirect(path) = [303, { "location" => path }, []]
  def not_found = [404, { "content-type" => "text/plain" }, ["not found\n"]]
end
```

HTML のフォームが送れるのは GET と POST だけです。削除のボタンは `_method=DELETE` という値を一緒に送り、`Rack::MethodOverride` がメソッドを読み替えます。

```ruby
# ch16/todo.ru
require_relative "router"
require_relative "todo_app"
require_relative "todo_store"
require_relative "view"

todos = TodoApp.new(store: TodoStore.new, view: View.new("#{__dir__}/views"))

use Rack::MethodOverride  # フォームの _method=DELETE を、DELETE に読み替える

run(Router.draw do
  get "/todos", to: todos.method(:index)
  post "/todos", to: todos.method(:create)
  patch "/todos/:id", to: todos.method(:toggle)
  delete "/todos/:id", to: todos.method(:delete)
end)
```

```bash
bundle exec puma ch16/todo.ru -b tcp://127.0.0.1:9292
```

ブラウザで `http://127.0.0.1:9292/todos` を開き、題名に `<b>牛乳</b>` と入れてみてください。太字にならず、書いたとおりに表示されれば成功です。レイアウト `views/layout.html.erb` と、値を覚えておく `todo_store.rb` は、解答にあります。

このアプリには、まだ穴があります。よそのサイトに置かれたフォームから送られても、区別できません。次の章でふさぎます。

## まとめ

- ルーターは、メソッドとパスで担当を選ぶ。先に書いたほうが勝つ
- パラメータは文字列とは限らない。届いたところで型を検査する
- `<%= %>` が必ずエスケープする仕組みにして、忘れる余地をなくす
- リンク先と `<script>` の中は、エスケープだけでは守れない
- 書き込んだら 303 で移動させる。誤りは 422 で、入力を残して返す

## 演習課題

### 16-1 ★ どのルートに来るか

次の順に書いたとき、下の 5 つはどうなりますか。

```ruby
get "/posts/:id", to: show
get "/posts/archive", to: archive
post "/posts/:id/likes", to: like
get "/:page", to: static
```

`GET /posts/archive`、`GET /posts/1/likes`、`GET /about`、`GET /posts/`、`DELETE /posts/1`

### 16-2 ★ 安全な埋め込みを選ぶ

`name` は利用者が決めた文字列です。この章の `View` を使うとき、安全なものはどれですか。危ないものは、理由と直し方を書いてください。

```erb
① <p><%= name %></p>
② <p><%= View::SafeString.new(name) %></p>
③ <a href="<%= name %>">サイト</a>
④ <input value=<%= name %>>
⑤ <div data-name="<%= name %>"></div>
```

### 16-3 ★★ ルーターを育てる

`Router` を継承した `RouterPlus` を作り、値の条件・まとめて前に付けるパス・HEAD に対応させてください。

```ruby
# ch16/router_plus_test.rb
require "minitest/autorun"
require_relative "router_plus"

class RouterPlusTest < Minitest::Test
  def show(name) = ->(env) { [200, { "content-type" => "text/plain" }, ["#{name} #{env["router.params"]}"]] }

  def setup
    index = show("index")
    detail = show("detail")
    report = show("report")
    router = RouterPlus.draw do
      get "/todos", to: index
      get "/todos/:id", to: detail, id: /\d+/          # 数字のときだけ一致する
      scope "/admin" do
        get "/reports/:year", to: report, year: /\d{4}/
      end
      get "/todos", to: report  # 後ろにあるので、呼ばれない
    end
    @client = Rack::MockRequest.new(Rack::Lint.new(router))
  end

  def test_条件に合うときだけ一致する
    assert_equal 'detail {"id" => "12"}', @client.get("/todos/12").body
    assert_equal 404, @client.get("/todos/abc").status
    assert_equal 404, @client.get("/todos/12abc").status
  end

  def test_scopeで前に付ける
    assert_equal 'report {"year" => "2026"}', @client.get("/admin/reports/2026").body
    assert_equal 404, @client.get("/reports/2026").status
  end

  def test_HEADはGETと同じで本文がない
    response = @client.request("HEAD", "/todos")
    assert_equal [200, ""], [response.status, response.body]
    assert_equal "text/plain", response["content-type"]
  end

  def test_先に書いたほうが勝つのは同じ
    assert_equal "index {}", @client.get("/todos").body
  end
end
```

**使い方のまとめ**

- `"id".to_sym` → `:id`：文字列をシンボルにする

### 16-4 ★★ 入れ子のパラメータを読み解く

`Rack::Utils.parse_nested_query` を使わずに、同じ働きを作ります。

```ruby
# ch16/nested_params_test.rb
require "minitest/autorun"
require_relative "nested_params"

class NestedParamsTest < Minitest::Test
  def test_平らな値
    assert_equal({ "q" => "牛乳", "page" => "2" }, NestedParams.parse("q=%E7%89%9B%E4%B9%B3&page=2"))
  end

  def test_入れ子
    expected = { "todo" => { "title" => "牛乳", "place" => { "name" => "駅前" } } }
    query = URI.encode_www_form("todo[title]" => "牛乳", "todo[place][name]" => "駅前")
    assert_equal expected, NestedParams.parse(query)
  end

  def test_配列
    assert_equal({ "tags" => %w[a b] }, NestedParams.parse("tags[]=a&tags[]=b"))
  end

  def test_空と値なし
    assert_equal({}, NestedParams.parse(""))
    assert_equal({ "q" => "" }, NestedParams.parse("q="))
  end

  def test_形が食い違えば例外
    ["a=1&a[b]=2", "a[]=1&a[b]=2", "a[b]=1&a=2&a[c]=3"].each do |query|
      assert_raises(NestedParams::Error, query) { NestedParams.parse(query) }
    end
  end

  def test_深すぎる入れ子を断る
    assert_raises(NestedParams::Error) { NestedParams.parse("a#{"[b]" * 50}=1") }
  end
end
```

最後の「深すぎる入れ子」は、なぜ断る必要があるのでしょうか。

**使い方のまとめ**

- `URI.decode_www_form("a=1&b=%E3%81%82")` → `[["a", "1"], ["b", "あ"]]`：`%` で書かれた文字を戻し、名前と値の組にする。`require "uri"` が要る
- `["a", "b"].each_with_object({}) { |key, hash| hash[key] = 1 }` → `{"a" => 1, "b" => 1}`：入れ物を渡しながら回し、最後にその入れ物を返す

### 16-5 ★★ 画面の部品

リンクとページ送りを作るヘルパーを書いてください。

```ruby
# ch16/helpers_test.rb
require "minitest/autorun"
require_relative "helpers"

class HelpersTest < Minitest::Test
  include Helpers

  def test_文字と属性の両方をエスケープする
    assert_equal '<a href="/todos?q=1&amp;p=2">&lt;牛乳&gt;</a>', link_to("<牛乳>", "/todos?q=1&p=2")
  end

  def test_結果には印が付いている
    assert_kind_of View::SafeString, link_to("a", "/")
  end

  def test_httpとhttpsと相対パスだけを許す
    ["https://example.com/", "/todos", "?page=2"].each { |url| assert_includes link_to("a", url), "href=" }
    ["javascript:alert(1)", " JavaScript:alert(1)", "data:text/html,x", '/" onclick="x'].each do |url|
      assert_raises(ArgumentError, url) { link_to("a", url) }
    end
  end

  def test_ページ送り
    assert_equal '<nav><a href="?page=1">前へ</a> 2 / 3 <a href="?page=3">次へ</a></nav>', pager(page: 2, last: 3)
    assert_equal "<nav>1 / 1</nav>", pager(page: 1, last: 1)
  end
end
```

**使い方のまとめ**

- `URI("https://example.com/a").scheme` → `"https"`：URL の種類。`/a` のように種類がなければ `nil`。読めない URL なら `URI::InvalidURIError` になる。`require "uri"` が要る
- `[2, 3].unshift(1)` → `[1, 2, 3]`：先頭に足す

### 16-6 ★★★ ERB を自作する

テンプレートを読み、文字列を組み立てる Ruby のコードに変える `TinyErb` を作ります。

```ruby
# ch16/tiny_erb_test.rb
require "minitest/autorun"
require_relative "tiny_erb"

class TinyErbTest < Minitest::Test
  def render(source, **locals) = TinyErb.new(source).render(**locals)

  def test_文字だけ
    assert_equal "引用符 \" と \\ と \#{x}\n", render("引用符 \" と \\ と \#{x}\n")
  end

  def test_値を埋めてエスケープする
    assert_equal "<p>&lt;1&gt; 3</p>", render("<p><%= a %> <%= 1 + 2 %></p>", a: "<1>")
  end

  def test_繰り返し
    assert_equal "[1][2]", render("<% items.each do |i| %>[<%= i %>]<% end %>", items: [1, 2])
  end

  def test_コメントは消える
    assert_equal "ab", render("a<%# メモ %>b")
  end

  def test_閉じていなければ例外
    assert_raises(TinyErb::SyntaxError) { TinyErb.new("a <%= b") }
  end
end
```

標準ライブラリの `StringScanner` が役に立ちます。

**使い方のまとめ**

```ruby
require "strscan"

scanner = StringScanner.new("<p><%= a %></p>")
p scanner.scan(/[^<]+/)           # いまの位置から合わなければ nil
p scanner.scan(/<p>/)             # 合えば、その分だけ先へ進む
p scanner.scan(/<%(=?)(.*?)%>/)
p scanner[1], scanner[2]          # 最後に合った ( ) の中身
p scanner.eos?                    # 終わりまで読んだか

place = Object.new.instance_eval { binding }   # コードを動かす場所
place.local_variable_set(:a, 1)
p place.eval("a + 1")
```

```text
nil
"<p>"
"<%= a %>"
"="
" a "
false
2
```

- `"a\"b\n".dump` → `"\"a\\\"b\\n\""`：文字列を、Ruby のコードにそのまま書ける形にする
- `ERB::Escape.html_escape("<1>")` → `"&lt;1&gt;"`：HTML の印を、ただの文字に変える。`require "erb/escape"` が要る

---

[前へ：第15章 Rack](ch15-rack.md) ｜ [目次](../README.md) ｜ [次へ：第17章 ミニフレームワーク](ch17-mini-framework.md)
