# 第 3 部　解答と解説

先に自分の答えを書いてから読んでください。コードの解答は一例です。動きが仕様どおりなら、書き方が違っていても正解です。

## 第 14 章

### 14-1 の解答

| 番号 | 速くなるか | 理由 |
| --- | --- | --- |
| 1 | なる | ほとんどが通信の待ち時間。待つ間は GVL を手放す |
| 2 | ならない | 正規表現は Ruby の計算。GVL を持ったまま進む。プロセスを分ければ速くなる |
| 3 | なることが多い | ファイルの読み書きも待ち時間。ただし、同じディスクの速さが上限になる |
| 4 | ならない | 計算だけ。そもそも 10 万件なら、一瞬で終わる。先に測ること |

### 14-2 の解答

1. 50 × 0.1 ＝ 5 件が同時に動きます。余裕を見て 10 件とすると、2 ワーカー × 5 スレッドで足ります。
2. 200 × 0.3 ＝ 60 件です。余裕を見ると 90〜120 件。4 コアの 1 台で 4 × 5 ＝ 20 件なので、5〜6 台が要ります。
3. 200 × 3 ＝ 600 件です。用意した人数をはるかに超え、列が伸び続けます。遅い API と関係のない画面まで、全部遅くなります。

3 への備えは、人数を増やすことではありません。外部の API を呼ぶときに、短い制限時間を付けます（第 7 章）。全員が待たされるより、早く失敗するほうが被害は小さく済みます。

### 14-3 の解答

```ruby
# ch14/bank.rb
class Account
  attr_reader :id, :lock
  attr_accessor :balance

  def initialize(id:, balance:)
    @id = id
    @balance = balance
    @lock = Mutex.new
  end
end

module Bank
  # 送れたら true。残高が足りなければ、何も変えずに false
  def self.transfer(from:, to:, amount:)
    # いつも id の小さい順にロックする。順番がそろえば、待ち合いは起きない
    locks = [from, to].uniq.sort_by(&:id).map(&:lock)
    with_locks(locks) do
      next false if from.balance < amount

      sleep 0.001                              # 通信などの代わり
      from.balance -= amount
      to.balance += amount
      true
    end
  end

  def self.with_locks(locks, &block)
    return block.call if locks.empty?

    locks.first.synchronize { with_locks(locks.drop(1), &block) }
  end
  private_class_method :with_locks
end
```

- デッドロックは、2 人が**逆の順番で**ロックを取るときに起きる。全員が同じ順番で取れば、起きない
- `uniq` があるので、自分への送金でも同じロックを 2 回取らない。`Mutex` は、同じスレッドが 2 回ロックすると例外になる
- 残高の確認は、必ずロックの中で行う

### 14-4 の解答

```ruby
# ch14/parallel_map.rb
def parallel_map(items, threads:, &block)
  items = items.to_a
  jobs = Queue.new(items.each_index.to_a).close
  results = Array.new(items.size)

  workers = Array.new([threads, items.size].min) do
    Thread.new do
      # 例外は、下の value で受け取る
      Thread.current.report_on_exception = false
      while (index = jobs.pop)
        results[index] = block.call(items[index])
      end
    end
  end
  workers.each(&:value)  # 終わりを待つ。例外があれば投げ直す
  results
ensure
  workers&.each(&:kill)  # 失敗したら、残りも止める
end
```

- 番号を `Queue` に入れ、結果は番号の場所へ書く。終わる順番がばらばらでも、並びは元どおりになる
- `Thread#value` は、終わるのを待ち、スレッドの中で起きた例外をこちらで投げ直す。`join` も同じ
- 配列の別々の場所に書くので、ロックは要らない

### 14-5 の解答

```ruby
# ch14/connection_pool.rb
class ConnectionPool
  class TimeoutError < StandardError; end

  def initialize(size:, timeout: 5, &create)
    @size = size
    @timeout = timeout
    @create = create
    @created = 0
    @idle = Queue.new
    @lock = Mutex.new
  end

  def with
    connection = checkout
    yield connection
  ensure
    @idle.push(connection) if connection
  end

  private

  def checkout
    @idle.pop(true)                            # 空いていれば、すぐ受け取る
  rescue ThreadError                           # 空いていない
    create || @idle.pop(timeout: @timeout) ||
      raise(TimeoutError, "#{@timeout} 秒待っても接続が空きません（上限 #{@size}）")
  end

  # 上限に達していなければ、新しく作る
  def create
    @lock.synchronize do
      return if @created >= @size

      @created += 1
    end
    connect
  end

  # 作れなかったら、使った枠を戻す
  def connect
    @create.call
  rescue StandardError
    @lock.synchronize { @created -= 1 }
    raise
  end
end
```

- 接続を作る処理は、ロックの外で行う。中で行うと、1 本作る間、全員が止まる
- `ensure` で返すので、例外が起きても接続は迷子にならない
- 待ち時間に上限があるので、接続が足りないことに気づける。上限がないと、理由も分からず固まる

### 14-6 の解答

```ruby
# ch14/prefork.rb
require "socket"

WORKERS = Integer(ENV.fetch("WORKERS", "2"))
server = TCPServer.new("127.0.0.1", Integer(ENV.fetch("PORT", "8080")))
$stdout.sync = true

# 子プロセス。親が開いたソケットを引き継ぎ、1 件ずつ答える
def serve(server)
  stopping = false
  trap("TERM") { stopping = true }
  trap("INT", "IGNORE")                       # Ctrl+C は親だけが受け取る
  until stopping
    next unless server.wait_readable(0.2)  # 0.2 秒ごとに、停止の合図を確かめる

    socket = server.accept_nonblock(exception: false)
    next if socket == :wait_readable          # ほかの子が先に受け取った

    socket.gets
    socket.write "HTTP/1.1 200 OK\r\nContent-Length: 6\r\nConnection: close\r\n\r\n#{format("%05d", Process.pid)}\n"
    socket.close
  end
end

start = -> { fork { serve(server) }.tap { |pid| puts "ワーカー #{pid} を起動" } }
pids = Array.new(WORKERS) { start.call }
stopping = false
%w[TERM INT].each { |signal| trap(signal) { stopping = true } }

until stopping
  pid = Process.wait(-1, Process::WNOHANG)  # 終わった子がいるか、待たずに調べる
  if pid
    puts "ワーカー #{pid} が終了。作り直します"
    pids[pids.index(pid)] = start.call
  end
  sleep 0.1
end

pids.each { |pid| Process.kill("TERM", pid) }
pids.each { |pid| Process.wait(pid) }
puts "全員が終わりました"
```

親は `accept` をしません。接続を受け取った子が何をしていても、親は巻き込まれずに見張りを続けられます。シグナルを受け取った側では、変数を変えるだけにします。シグナルはどの行の途中でも割り込むので、そこで重い仕事をすると、別の不具合を呼びます。

## 第 15 章

### 15-1 の解答

| キー | 値 |
| --- | --- |
| `REQUEST_METHOD` | `"PUT"` |
| `PATH_INFO` | `"/todos/12"` |
| `QUERY_STRING` | `"from=app&from=web"`。読み解く前の文字列がそのまま入る |
| `HTTP_AUTHORIZATION` | `"Bearer abc"` |
| `CONTENT_TYPE` | `"application/x-www-form-urlencoded"`。`curl -d` が自動で付ける |
| `CONTENT_LENGTH` | `"6"`。数字だが、文字列で入る |

`Rack::Request#params` で読むと、`from` は `"web"` になります。同じ名前が 2 つあると、後ろが勝ちます。

### 15-2 の解答

左は 1 秒を超えます。`AccessLog` が外側なので、`Slow` の時間も含みます。右は、アプリの時間だけです。`Slow` は `AccessLog` の外側にあるので、眠っていた 1 秒は記録されません。

「ログでは速い」とき、疑うのは計測の外側です。外側のミドルウェア、Puma の待ち行列、ロードバランサー、回線の順に見ていきます。

### 15-3 の解答

```ruby
# ch15/maintenance.rb
class Maintenance
  def initialize(app, flag:, except: ["/healthz"])
    @app = app
    @flag = flag
    @except = except
  end

  def call(env)
    return @app.call(env) if @except.include?(env["PATH_INFO"]) || !File.exist?(@flag)

    headers = { "content-type" => "text/plain; charset=utf-8", "retry-after" => "300" }
    # 内側は呼ばずに、ここで折り返す
    [503, headers, ["ただいまメンテナンス中です\n"]]
  end
end
```

`/healthz` を通すのは、ロードバランサーが「このサーバーは死んだ」と判断して、全台を切り離すのを防ぐためです（第 7 章）。

### 15-4 の解答

```ruby
# ch15/rate_limit.rb
require "rack"

# 相手の IP アドレスごとに、period 秒あたり limit 回まで通す
class RateLimit
  def initialize(app, limit:, period:, clock: -> { Process.clock_gettime(Process::CLOCK_MONOTONIC) })
    @app = app
    @limit = limit
    @period = period
    @clock = clock
    @lock = Mutex.new
    @counts = Hash.new(0)
  end

  def call(env)
    now = @clock.call
    return @app.call(env) if count(Rack::Request.new(env).ip, now) <= @limit

    wait = (@period - (now % @period)).ceil
    [429, { "content-type" => "text/plain", "retry-after" => wait.to_s }, ["too many requests\n"]]
  end

  private

  def count(ip, now)
    window = now.div(@period)
    @lock.synchronize do                         # 複数のスレッドが同時に来る
      if window != @window  # 期間が変わったら、全員分を捨てる
        @window = window
        @counts.clear
      end
      @counts[ip] += 1
    end
  end
end
```

- 数え方は「期間で区切る」方式。区切りの直前と直後に上限まで送れば、短い時間に 2 倍まで通ってしまう。気になるときは、区切りをずらしながら数える
- 数は 1 つのプロセスのメモリにある。ワーカーが 2 つなら、実際の上限は 2 倍になる。本番では、Redis のような共有の場所で数える（第 41 章）
- ロードバランサーの後ろでは、全員の `REMOTE_ADDR` が同じになる。`Rack::Request#ip` は `X-Forwarded-For` も見るが、信頼できる中継からのものだけを使う（第 7 章）

### 15-5 の解答

```ruby
# ch15/etag.rb
require "digest"

class Etag
  def initialize(app)
    @app = app
  end

  def call(env)
    status, headers, body = @app.call(env)
    return [status, headers, body] unless status == 200 && %w[GET HEAD].include?(env["REQUEST_METHOD"])

    chunks = read(body)
    tag = headers["etag"] = %("#{Digest::SHA256.hexdigest(chunks.join)[0, 32]}")
    return [200, headers, chunks] unless env["HTTP_IF_NONE_MATCH"].to_s.split(/,\s*/).include?(tag)

    # 304 には本文がない。本文についてのヘッダーも外す
    [304, headers.except("content-type", "content-length"), []]
  end

  private

  def read(body)
    chunks = []
    body.each { |chunk| chunks << chunk }
    chunks
  ensure
    body.close if body.respond_to?(:close)
  end
end
```

減らせるのは、本文を送る時間です。HTML や JSON を作る時間は減りません。中身を作ってからでないと、比べられないからです。作る時間まで減らすには、更新時刻だけを先に調べます（第 46 章）。

### 15-6 の解答

```ruby
# ch15/mini_builder.rb
class MiniBuilder
  def self.build(&block)
    builder = new
    builder.instance_exec(&block)
    builder.to_app
  end

  def initialize
    @wrappers = []
    @maps = {}
  end

  # 「内側のアプリを受け取って包む処理」として覚えておく
  def use(middleware, *args, **options, &block)
    @wrappers << ->(app) { middleware.new(app, *args, **options, &block) }
  end

  def run(app)
    @app = app
  end

  def map(prefix, &block)
    @maps[prefix] = self.class.build(&block)
  end

  def to_app
    inner = @maps.empty? ? @app : method(:dispatch)
    # 内側から順に包む
    @wrappers.reverse.inject(inner) { |app, wrap| wrap.call(app) }
  end

  private

  def dispatch(env)
    path = env["PATH_INFO"]
    prefix, app = @maps.find { |key, _| path == key || path.start_with?("#{key}/") }
    return @app.call(env) if app.nil?

    # 一致した部分を PATH_INFO から SCRIPT_NAME へ移す
    app.call(env.merge("SCRIPT_NAME" => env["SCRIPT_NAME"] + prefix, "PATH_INFO" => path.delete_prefix(prefix)))
  end
end
```

`inject` の `reverse` が要点です。内側から包んでいくので、最後に包んだもの、つまり最初の `use` がいちばん外側になります。`SCRIPT_NAME` に移しておくと、アプリは自分がどこに置かれたかを知り、正しいリンクを作れます。

## 第 16 章

### 16-1 の解答

| リクエスト | 結果 |
| --- | --- |
| `GET /posts/archive` | `show`。`id` に `"archive"` が入る。`archive` を先に書く必要がある |
| `GET /posts/1/likes` | 405。パスは一致するが、`POST` しかない |
| `GET /about` | `static`。`page` は `"about"` |
| `GET /posts/` | 404。末尾の `/` の後ろが空なので、`:id` に一致しない |
| `DELETE /posts/1` | 405。`Allow: GET` が付く |

### 16-2 の解答

安全なのは ① と ⑤ です。

- **②** は、印を付けたのでエスケープされない。利用者の入力に `SafeString` を付けてはいけない
- **③** は、`javascript:` で始まる値を入れられる。`http` か `https` かを検査する
- **④** は、引用符がない。空白を入れるだけで、`onfocus=…` のような別の属性を足せる。`value="<%= name %>"` と書く

### 画面のファイル

本文で省いた、第 16 章のアプリの残りです。

```html
<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>やること</title>
</head>
<body>
<%= content %>
</body>
</html>
```

```ruby
# ch16/todo_store.rb
class TodoStore
  Todo = Data.define(:id, :title, :done)

  def initialize
    @todos = {}
    @next_id = 0
    @lock = Mutex.new
  end

  def all = @lock.synchronize { @todos.values }

  def add(title)
    @lock.synchronize { @todos[@next_id += 1] = Todo.new(id: @next_id, title: title, done: false) }
  end

  def toggle(id)
    @lock.synchronize { @todos[id] &&= @todos[id].with(done: !@todos[id].done) }
  end

  def delete(id) = @lock.synchronize { @todos.delete(id) }
end
```

### 16-3 の解答

```ruby
# ch16/router_plus.rb
require_relative "router"

class RouterPlus < Router
  %w[GET POST PUT PATCH DELETE].each do |verb|
    define_method(verb.downcase) do |path, to:, **constraints|
      @routes << Route.new(verb: verb, pattern: compile("#{@prefix}#{path}", constraints), app: to)
    end
  end

  def scope(prefix, &block)
    outer = @prefix
    @prefix = "#{outer}#{prefix}"
    instance_exec(&block)
  ensure
    @prefix = outer                                # 入れ子でも、外側の値に戻る
  end

  def call(env)
    return super unless env["REQUEST_METHOD"] == "HEAD"

    status, headers, body = super(env.merge("REQUEST_METHOD" => "GET"))
    body.close if body.respond_to?(:close)
    [status, headers, []]
  end

  private

  def compile(path, constraints)
    parts = path.split("/", -1).map do |part|
      next Regexp.escape(part) unless part.start_with?(":")

      name = part.delete_prefix(":")
      "(?<#{name}>#{constraints.fetch(name.to_sym, "[^/]+")})"
    end
    /\A#{parts.join("/")}\z/
  end
end
```

`scope` が、終わるときに `@prefix` を元へ戻している点に注目してください。`ensure` に書いてあるので、ブロックの中で例外が起きても戻ります。

### 16-4 の解答

```ruby
# ch16/nested_params.rb
require "uri"

module NestedParams
  class Error < StandardError; end

  MAX_DEPTH = 32

  def self.parse(query)
    URI.decode_www_form(query).each_with_object({}) do |(name, value), result|
      keys = name.scan(/[^\[\]]+|\[\]/)  # "a[b][]" → ["a", "b", "[]"]
      raise Error, "入れ子が深すぎます" if keys.size > MAX_DEPTH

      store(result, keys, value) unless keys.empty?
    end
  end

  # keys の道筋どおりに Hash を掘り、最後の場所へ value を入れる
  def self.store(hash, keys, value)
    key, *rest = keys
    if rest.empty?
      raise Error, "#{key} の形が食い違っています" if hash[key].is_a?(Enumerable)

      hash[key] = value
    elsif rest == ["[]"]
      list = hash[key] ||= []
      raise Error, "#{key} の形が食い違っています" unless list.is_a?(Array)

      list << value
    else
      child = hash[key] ||= {}
      raise Error, "#{key} の形が食い違っています" unless child.is_a?(Hash)

      store(child, rest, value)
    end
  end
  private_class_method :store
end
```

深い入れ子を断るのは、相手が小さなリクエストで、こちらに大きな仕事をさせられるからです。1 万段の入れ子は数十 KB で送れますが、たどる側は深い再帰でスタックを使い切ります。外から来るデータには、大きさ・深さ・個数の上限を付けます。

### 16-5 の解答

```ruby
# ch16/helpers.rb
require "uri"
require_relative "view"

module Helpers
  def link_to(text, url)
    raise ArgumentError, "使えない URL です: #{url}" unless [nil, "http", "https"].include?(URI(url).scheme&.downcase)

    tag("a", text, href: url)
  rescue URI::InvalidURIError
    raise ArgumentError, "URL として読めません: #{url}"
  end

  def pager(page:, last:)
    parts = ["#{page} / #{last}"]
    parts.unshift(link_to("前へ", "?page=#{page - 1}")) if page > 1
    parts.push(link_to("次へ", "?page=#{page + 1}")) if page < last
    tag("nav", View::SafeString.new(parts.map { |part| View.escape(part) }.join(" ")))
  end

  private

  def tag(name, content, **attributes)
    pairs = attributes.map { |key, value| %( #{key}="#{View.escape(value)}") }
    View::SafeString.new("<#{name}#{pairs.join}>#{View.escape(content)}</#{name}>")
  end
end
```

`tag` を通すと、必ずエスケープされます。安全な部品を 1 つ作り、ほかの部品はそれを組み合わせて作るのがこつです。

### 16-6 の解答

```ruby
# ch16/tiny_erb.rb
require "erb/escape"
require "strscan"

# テンプレートを、文字列を組み立てる Ruby のコードに変える
class TinyErb
  class SyntaxError < StandardError; end

  attr_reader :code

  def initialize(source)
    @code = compile(StringScanner.new(source))
  end

  # テンプレートは開発者が書くコードなので、実行してよい。利用者の入力を渡してはいけない
  def render(**locals)
    context = Object.new.instance_eval { binding }
    locals.each { |name, value| context.local_variable_set(name, value) }
    context.eval(@code)
  end

  private

  def compile(scanner)
    lines = ["out = +''"]
    until scanner.eos?
      text = scanner.scan(/(?:(?!<%).)+/m)
      lines << "out << #{text.dump}" if text
      lines << tag(scanner) unless scanner.eos?
    end
    [*lines, "out"].join("\n")
  end

  def tag(scanner)
    scanner.scan(/<%([=#]?)(.*?)%>/m) || raise(SyntaxError, "<% が閉じていません")
    case scanner[1]
    when "=" then "out << ERB::Escape.html_escape((#{scanner[2]}))"
    when "#" then ""
    else scanner[2]
    end
  end
end
```

次のテンプレートは、下のコードに変わります。

```erb
<ul>
<% items.each do |i| %>
<li><%= i %></li>
<% end %>
</ul>
```

```ruby
out = +''
out << "<ul>\n"
 items.each do |i| 
out << "\n<li>"
out << ERB::Escape.html_escape(( i ))
out << "</li>\n"
 end 
out << "\n</ul>"
out
```

本物の ERB も、同じことをしています。Rails はさらに、変換した結果をメソッドとして覚えておき、2 回目からは変換しません。

## 第 17 章

### 17-1 の解答

1. 読めません。`rack-session` は暗号化しているからです。`signed_cookie.rb` は署名だけなので、鍵がなくても読めます。
2. エラーにはならず、セッションが空になります。改ざんされた Cookie は、初めて来た人と同じ扱いです。
3. 全員のセッションが切れます。ログインがあるアプリなら、全員がログアウトします。鍵を替えるときは、しばらく古い鍵も受け付ける設定にします。`secrets:` に配列で渡すと、先頭で作り、残りも読めます。

### 17-2 の解答

1. `config.ru` のミドルウェアを、`ErrorPages`、`MethodOverride`、`Session::Cookie` の順に通る
2. `Router#call` が `POST /todos` を見つけ、`TodosController.action(:create)` を呼ぶ
3. `Controller#process` が、まず `load_todos` を動かし、`@todos` に一覧を入れる
4. `create` が題名を調べ、`@error` に理由を入れて、`render :index, status: 422` を呼ぶ
5. `render` がインスタンス変数を集め、`View` に渡す
6. `todos/index.html.erb` と、件数ぶんの `todos/_todo.html.erb` が HTML になる
7. `layout.html.erb` の `yield` に差し込まれ、422 の 3 つ組になる
8. セッションが Cookie を付け、来た道を戻る

### 画面のファイル

```html
<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>やること</title>
</head>
<body>
<% if @flash -%>
<p role="status"><%= @flash %></p>
<% end -%>
<%= yield %>
</body>
</html>
```

```html
<h1>やること（<%= @todos.size %> 件）</h1>

<form method="post" action="/todos">
  <label>題名 <input name="title" value="<%= @title %>" required maxlength="100"></label>
  <button>追加</button>
</form>
<% if @error -%>
<p role="alert"><%= @error %></p>
<% end -%>

<ul>
<% @todos.each do |todo| -%>
  <%= render "todos/_todo", todo: todo %>
<% end -%>
</ul>
```

```html
<li>
  <%= todo.done ? "済" : "未" %> <%= todo.title %>
  <form method="post" action="/todos/<%= todo.id %>">
    <button name="_method" value="PATCH">切り替え</button>
    <button name="_method" value="DELETE">削除</button>
  </form>
</li>
```

### 17-3 の解答

```ruby
# ch17/filtered_controller.rb
require_relative "../mikan/lib/mikan"

class FilteredController < Mikan::Controller
  Filter = Data.define(:kind, :name, :only, :except) do
    def for?(action) = (only.nil? || only.include?(action)) && !except.include?(action)
  end

  class << self
    def before_action(*names, only: nil, except: []) = add(:before, names, only, except)
    def after_action(*names, only: nil, except: []) = add(:after, names, only, except)

    def filters = (self == FilteredController ? [] : superclass.filters) + own_filters

    private

    def add(kind, names, only, except)
      own_filters.concat(names.map { |name| Filter.new(kind: kind, name: name, only: only, except: except) })
    end
  end

  def process(action)
    before, after = self.class.filters.select { |filter| filter.for?(action) }.partition { |f| f.kind == :before }
    before.each do |filter|
      send(filter.name)
      return @_response if @_response
    end
    public_send(action)
    render(action) unless @_response
    # あとの処理は、内側から外側へ
    after.reverse_each { |filter| send(filter.name) }
    @_response
  end
end
```

`after_action` を逆の順番で動かすのは、玉ねぎの形にそろえるためです。先に登録したものほど、外側になります。

### 17-4 の解答

```ruby
# ch17/rescuable_controller.rb
require_relative "../mikan/lib/mikan"

class RescuableController < Mikan::Controller
  class << self
    def rescue_from(*errors, with:)
      # あとから書いたものを先頭へ
      errors.each { |error| own_handlers.unshift([error, with]) }
    end

    # 自分の分を先に、親の分をあとに探す
    def handlers = own_handlers + (self == RescuableController ? [] : superclass.handlers)

    private

    def own_handlers = @own_handlers ||= []
  end

  def process(action)
    super
  rescue StandardError => error
    _, handler = self.class.handlers.find { |type, _| error.is_a?(type) }
    raise if handler.nil?

    send(handler, error)
    @_response
  end
end
```

`rescue_from StandardError` を最後に書くと、先頭に入るので、すべての例外を受け取ってしまいます。広いものを先に、狭いものをあとに書きます。Rails でも同じです。

### 17-5 の解答

```ruby
# ch17/csrf_protection.rb
require "openssl"
require "rack"
require "securerandom"

class CsrfProtection
  SAFE = %w[GET HEAD OPTIONS TRACE].freeze

  # フォームに埋め込む値。セッションごとに 1 つ
  def self.token(env) = env.fetch("rack.session")["csrf_token"] ||= SecureRandom.hex(32)

  def initialize(app)
    @app = app
  end

  def call(env)
    return @app.call(env) if SAFE.include?(env["REQUEST_METHOD"]) || valid?(env)

    [403, { "content-type" => "text/plain; charset=utf-8" }, ["もう一度、画面を開き直してください\n"]]
  end

  private

  def valid?(env)
    expected = env.fetch("rack.session")["csrf_token"]
    given = env["HTTP_X_CSRF_TOKEN"] || Rack::Request.new(env).params["csrf_token"]
    expected.is_a?(String) && given.is_a?(String) && OpenSSL.secure_compare(given, expected)
  end
end
```

- よそのサイトは、こちらの画面を読めない。だから、埋め込まれた合言葉を知らない
- 比べるときは `==` ではなく `OpenSSL.secure_compare` を使う。`==` は違う文字が見つかった時点で終わるので、かかった時間から少しずつ当てられるおそれがある
- `SameSite=Lax` は、`GET` での移動には Cookie を付ける。誰かが `GET` で書き込む処理を作ると、守れない。同じドメインの別のアプリからの送信も防げない。守りは 1 枚に頼らない

### 17-6 の解答

```ruby
# ch17/reloader.rb
# 開発用。dir の中のファイルが変わっていたら、クラスを消してから読み直す
class Reloader
  def initialize(app, dir:)
    @app = app
    @dir = dir
    @loaded = {}
    @lock = Mutex.new
  end

  def call(env)
    @lock.synchronize { reload }
    @app.call(env)
  end

  private

  def reload
    Dir.glob("#{@dir}/*.rb").each do |path|
      time = File.mtime(path)
      next if @loaded[path] == time

      # todos_controller → TodosController
      name = File.basename(path, ".rb").split("_").map(&:capitalize).join
      Object.send(:remove_const, name) if Object.const_defined?(name)
      load path  # require と違い、何度でも読み込む
      @loaded[path] = time
    end
  end
end
```

消さずに `load` すると、同じクラスの定義に書き足されます。テストのクラスでは `LINES` が新しく代入されるので、警告が出るだけで済みます。`before_action` は配列に足す処理なので、読み直すたびに同じフィルタが増えていきます。

Rails で同じ仕事をするのは、Zeitwerk という gem です。ファイル名からクラス名を決める点も同じです。だから Rails では、`todos_controller.rb` に `TodosController` を書く決まりになっています。

## 総合演習

受け入れテスト 12 件に合格する、参考実装です。ビューを除くと、170 行ほどです。

### 入口

```ruby
# memo/config.ru
require "rack/session"
require_relative "../ch15/access_log"
require_relative "../ch15/etag"
require_relative "../ch15/request_id"
require_relative "../ch17/csrf_protection"
require_relative "../mikan/lib/mikan"
require_relative "api_controller"
require_relative "note_store"
require_relative "notes_controller"

STORE = NoteStore.new(ENV.fetch("NOTES_FILE", "#{__dir__}/notes.json"))
Mikan::Controller.views = "#{__dir__}/views"
app_env = ENV.fetch("APP_ENV", "development")
$stdout.sync = true

use AccessLog unless app_env == "test"
use Rack::ContentLength
use RequestId
use Mikan::ErrorPages, debug: app_env == "development"
use Etag
use Rack::MethodOverride
use Rack::Session::Cookie, key: "memo.session", secrets: ENV.fetch("SESSION_SECRET"),
                           same_site: :lax, secure: app_env == "production"
use CsrfProtection

run(Mikan::Router.draw do
  get "/notes", to: "notes#index"
  post "/notes", to: "notes#create"
  get "/notes/new", to: "notes#new"
  get "/notes/:id", to: "notes#show"
  patch "/notes/:id", to: "notes#update"
  delete "/notes/:id", to: "notes#destroy"
  get "/notes/:id/edit", to: "notes#edit"
  get "/api/notes", to: "api#index"
  get "/api/notes/:id", to: "api#show"
end)
```

- `AccessLog` は、すべてを記録するので最も外側
- `ErrorPages` は、`RequestId` の内側に置く。500 の応答にも、リクエスト ID が付く
- `Etag` は、`ErrorPages` の内側に置く。エラーのページには付けない
- `CsrfProtection` は、セッションを読むので、セッションより内側

### 保存

```ruby
# memo/note_store.rb
require "json"
require "time"
require_relative "../ch12/atomic_file"

# メモを 1 つの JSON ファイルに保存する。複数のプロセスから使ってよい
class NoteStore
  Note = Data.define(:id, :title, :body, :updated_at) do
    def errors
      list = []
      list << "題名は 1〜100 文字で入力してください" unless title.strip.length.between?(1, 100)
      list << "本文は 10,000 文字までです" if body.length > 10_000
      list
    end
  end

  def initialize(path)
    @path = path
  end

  # 新しい順。query があれば、題名か本文に含むものだけ
  def search(query = "")
    notes = parse(File.exist?(@path) ? File.read(@path) : "")
    notes = notes.select { |note| note.title.include?(query) || note.body.include?(query) } unless query.empty?
    notes.sort_by { |note| [note.updated_at, note.id] }.reverse
  end

  def find(id) = search.find { |note| note.id == id }

  def create(title:, body:)
    change do |notes|
      note = Note.new(id: (notes.map(&:id).max || 0) + 1, title: title, body: body, updated_at: now)
      [notes + [note], note]
    end
  end

  def update(id, title:, body:)
    change do |notes|
      note = notes.find { |candidate| candidate.id == id }&.with(title: title, body: body, updated_at: now)
      [notes.map { |old| old.id == id ? note : old }, note]
    end
  end

  def delete(id)
    change { |notes| notes.partition { |note| note.id != id }.then { |rest, removed| [rest, removed.first] } }
  end

  private

  def now = Time.now.utc.iso8601(6)

  # ブロックは [新しい一覧, 戻り値] を返す
  def change
    result = nil
    AtomicFile.update(@path) do |text|
      notes, result = yield(parse(text))
      JSON.generate(notes.map(&:to_h))
    end
    result
  end

  def parse(text) = text.empty? ? [] : JSON.parse(text, symbolize_names: true).map { |row| Note.new(**row) }
end
```

- 検査は、保存するかどうかを決める前に行う。`Note` 自身が `errors` を持つので、画面にもそのまま使える
- 読み書きの競合は `AtomicFile` が防ぐ。`change` の中で読み直すので、ほかの人の書き込みを消さない

### 画面と API

```ruby
# memo/notes_controller.rb
class NotesController < Mikan::Controller
  PER_PAGE = 10

  before_action :prepare_token

  def index
    @query = text("q")
    notes = STORE.search(@query)
    @last = [notes.size.ceildiv(PER_PAGE), 1].max
    @page = (Integer(text("page"), 10, exception: false) || 1).clamp(1, @last)
    @notes = notes.slice((@page - 1) * PER_PAGE, PER_PAGE)
  end

  def show = @note = find
  def edit = @note = find
  def new = @note = input

  def create
    @note = input
    @errors = @note.errors
    return render(:new, status: 422) if @errors.any?

    saved = STORE.create(title: @note.title, body: @note.body)
    redirect_to "/notes/#{saved.id}", notice: "保存しました"
  end

  def update
    @note = input(find.id)
    @errors = @note.errors
    return render(:edit, status: 422) if @errors.any?

    STORE.update(@note.id, title: @note.title, body: @note.body)
    redirect_to "/notes/#{@note.id}", notice: "保存しました"
  end

  def destroy
    STORE.delete(find.id)
    redirect_to "/notes", notice: "削除しました"
  end

  private

  def prepare_token = @token = CsrfProtection.token(request.env)

  # 配列や Hash が送られてきても、文字列として扱う
  def text(name) = params[name].is_a?(String) ? params[name] : ""

  def input(id = nil)
    NoteStore::Note.new(id: id, title: text("title"), body: text("body"), updated_at: nil)
  end

  def find = STORE.find(Integer(params["id"], 10, exception: false)) || raise(Mikan::NotFound)
end
```

`clamp` のおかげで、`page` が 0 でも 999999 でも、最後のページに収まります。`text` は、配列や Hash が来たときに空文字列へ逃がします。

```ruby
# memo/api_controller.rb
class ApiController < Mikan::Controller
  def index = json({ notes: STORE.search.map(&:to_h) })

  def show
    note = STORE.find(Integer(params["id"], 10, exception: false))
    return json(note.to_h) if note

    json({ error: { code: "not_found", message: "メモが見つかりません" } }, status: 404)
  end
end
```

### ビュー

レイアウトは、第 17 章の `<title>` を変えただけです。

```html
<h1>メモ帳</h1>
<p><a href="/notes/new">新しく書く</a></p>

<form action="/notes">
  <label>検索 <input type="search" name="q" value="<%= @query %>"></label>
  <button>探す</button>
</form>

<ul>
<% @notes.each do |note| -%>
  <li><a href="/notes/<%= note.id %>"><%= note.title %></a></li>
<% end -%>
</ul>

<nav>
<% if @page > 1 -%>
  <a href="?<%= URI.encode_www_form(q: @query, page: @page - 1) %>">前へ</a>
<% end -%>
  <%= @page %> / <%= @last %>
<% if @page < @last -%>
  <a href="?<%= URI.encode_www_form(q: @query, page: @page + 1) %>">次へ</a>
<% end -%>
</nav>
```

```html
<h1><%= @note.title %></h1>
<pre><%= @note.body %></pre>
<p>更新：<%= @note.updated_at %></p>
<p><a href="/notes/<%= @note.id %>/edit">編集</a> <a href="/notes">一覧へ</a></p>

<form method="post" action="/notes/<%= @note.id %>">
  <input type="hidden" name="csrf_token" value="<%= @token %>">
  <button name="_method" value="DELETE">削除</button>
</form>
```

```html
<% Array(@errors).each do |error| -%>
<p role="alert"><%= error %></p>
<% end -%>
<form method="post" action="<%= path %>">
  <input type="hidden" name="csrf_token" value="<%= @token %>">
  <input type="hidden" name="_method" value="<%= verb %>">
  <p><label>題名 <input name="title" value="<%= note.title %>" required maxlength="100"></label></p>
  <p><label>本文 <textarea name="body" rows="10" maxlength="10000"><%= note.body %></textarea></label></p>
  <button>保存</button>
</form>
```

```html
<h1>新しいメモ</h1>
<%= render "notes/_form", note: @note, path: "/notes", verb: "POST" %>
```

```html
<h1>メモの編集</h1>
<%= render "notes/_form", note: @note, path: "/notes/#{@note.id}", verb: "PATCH" %>
```

### 仕上げの答え

メモが 10 万件になると、1 件を読むだけでも、ファイル全体を読み、全部を JSON から戻します。しかも、書き込みは 1 人ずつです。必要なのは、欲しい行だけをすぐに見つけ、違う行なら同時に書ける保存先です。それがデータベースです。

---

[前へ：第3部 総合演習](capstone.md) ｜ [目次](../README.md) ｜ [次へ：第4部 データベース](../part04/README.md)
