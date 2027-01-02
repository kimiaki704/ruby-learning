# 第 15 章　Rack：サーバーとアプリの約束

## この章のゴール

- Rack アプリの 3 つの約束を説明し、最小のアプリを書ける
- HTTP のリクエストが、`env` のどこに入るかを言える
- 自作のサーバーで、Rack アプリを動かせる
- ミドルウェアを書き、`use` の順番の意味を説明できる
- サーバーを起動せずに、アプリをテストできる

## iOS の視点

API クライアントを作るとき、共通の処理を一か所にまとめたことがあるはずです。

- 認証トークンを付ける
- 401 が返ったら、更新してやり直す
- 通信のログを残す

Alamofire の `RequestInterceptor` や、Dio の `Interceptor` がその場所です。サーバー側にも同じものがあり、ミドルウェアと呼びます。違うのは向きだけです。クライアントは送る前に手を加え、サーバーは受け取ったあとに手を加えます。

## なぜ約束が必要か

Web サーバーの仕事は、HTTP を読み書きすることです。フレームワークの仕事は、返す中身を決めることです。間の約束がばらばらだと、サーバーが 3 つ、フレームワークが 3 つあれば、9 通りのつなぎ方が要ります。

Rack は、その間を 1 つに決めた約束です。

![Puma・Falcon・自作サーバーと、Rails・Sinatra・自作フレームワークが、Rack という 1 つの約束でつながる](../images/ch15-1.png)

## 3 つの約束

```ruby
# ch15/hello.ru
run ->(env) { [200, { "content-type" => "text/plain" }, ["Hello, #{env["PATH_INFO"]}\n"]] }
```

これで完全な Web アプリです。約束は 3 つしかありません。

1. アプリは、`call` に答えるもの。lambda でも、クラスのインスタンスでもよい
2. `call` は、リクエストを表す `env` という Hash を 1 つ受け取る
3. `call` は、`[ステータス, ヘッダー, 本文]` の 3 つを配列で返す

細かい決まりもあります。

- ステータスは整数。ヘッダーは Hash で、名前は**小文字**で書く（Rack 3 から）
- 本文は `each` に答えるもの。配列なら、要素が順番に送られる
- 本文が `close` に答えるなら、サーバーは送り終えたあとに必ず呼ぶ

### やってみよう：Puma で動かす

拡張子の `.ru` は、rackup の略です。中身は Ruby のコードで、`run` に最後のアプリを渡します。

```bash
bundle exec puma ch15/hello.ru -b tcp://127.0.0.1:9292
curl http://127.0.0.1:9292/world
```

```text
Hello, /world
```

`-b` を省くと、同じネットワークのほかの端末からも接続できる設定になることがあります（第 2 章の `0.0.0.0`）。手元で試すときは、`127.0.0.1` を必ず書いてください。

## env を見る

```ruby
# ch15/env.ru
run(lambda do |env|
  lines = env.reject { |key, _| key.start_with?("rack.", "puma.") }
             .sort.map { |key, value| "#{key} = #{value.inspect}\n" }
  lines << "本文 = #{env["rack.input"]&.read.inspect}\n"
  [200, { "content-type" => "text/plain; charset=utf-8" }, lines]
end)
```

`puma` に `ch15/env.ru` を渡して起動し、アプリらしいリクエストを送ります。

```bash
curl -H 'X-App-Version: 3.2.0' -H 'Content-Type: application/json' \
  -d '{"title":"牛乳"}' 'http://127.0.0.1:9292/todos?draft=1'
```

```text
CONTENT_LENGTH = "18"
CONTENT_TYPE = "application/json"
GATEWAY_INTERFACE = "CGI/1.2"
HTTP_ACCEPT = "*/*"
HTTP_HOST = "127.0.0.1:9292"
HTTP_USER_AGENT = "curl/8.5.0"
HTTP_X_APP_VERSION = "3.2.0"
PATH_INFO = "/todos"
QUERY_STRING = "draft=1"
REMOTE_ADDR = "127.0.0.1"
REQUEST_METHOD = "POST"
REQUEST_PATH = "/todos"
REQUEST_URI = "/todos?draft=1"
SCRIPT_NAME = ""
SERVER_NAME = "127.0.0.1"
SERVER_PORT = "9292"
SERVER_PROTOCOL = "HTTP/1.1"
SERVER_SOFTWARE = "puma 8.0.2 Into the Arena"
本文 = "{\"title\":\"\xE7\x89\x9B\xE4\xB9\xB3\"}"
```

第 5 章で読んだ HTTP のメッセージが、Hash に並び替えられただけです。

| HTTP | env のキー |
| --- | --- |
| `POST` | `REQUEST_METHOD` |
| `/todos` | `PATH_INFO` |
| `draft=1` | `QUERY_STRING` |
| `Host: …` | `HTTP_HOST` |
| `X-App-Version: 3.2.0` | `HTTP_X_APP_VERSION`（大文字にし、`-` を `_` に変え、`HTTP_` を付ける） |
| `Content-Type`、`Content-Length` | `CONTENT_TYPE`、`CONTENT_LENGTH`（この 2 つだけ `HTTP_` が付かない） |
| 本文 | `rack.input`（読み出すもの）。文字コードの名札はない |

`env` を直接読むのは手間なので、`Rack::Request` で包むのがふつうです。

```ruby
request = Rack::Request.new(env)
request.get?                  # GET かどうか
request.path                  # "/todos"
request.params["draft"]       # "1"。クエリとフォームの両方を読む
request.cookies["theme"]
```

## 自作のサーバーで Rack を話す

第 1 部で書いたサーバーは、返す中身もサーバーの中に書いていました。Rack を話せるようにすると、どのアプリでも動かせるようになります。必要なのは 2 つの変換だけです。

```ruby
# ch15/tiny_server.rb
# 使い方: bundle exec ruby ch15/tiny_server.rb ch15/hello.ru
require "rack"
require "socket"
require "stringio"
require_relative "../ch14/pool"

class TinyServer
  def initialize(app, port: 8080)
    @app = app
    @server = TCPServer.new("127.0.0.1", port)
    @pool = ThreadPool.new(size: 5, queue_size: 50)
  end

  def run
    loop do
      socket = @server.accept
      @pool.submit { serve(socket) }
    end
  end

  private

  def serve(socket)
    socket.timeout = 5
    env = read_request(socket)
    return if env.nil?

    status, headers, body = @app.call(env)
    write_response(socket, status, headers, body)
  ensure
    body.close if body.respond_to?(:close)     # 閉じるのも約束の 1 つ
    socket.close
  end

  # HTTP の文字列を、env という Hash に変える
  def read_request(socket)
    verb, target, version = socket.gets("\r\n", 8192)&.split
    return if version.nil?

    path, query = target.split("?", 2)
    env = {
      "REQUEST_METHOD" => verb, "SCRIPT_NAME" => "", "PATH_INFO" => path, "QUERY_STRING" => query.to_s,
      "SERVER_NAME" => "localhost", "SERVER_PORT" => @server.local_address.ip_port.to_s,
      "SERVER_PROTOCOL" => version, "REMOTE_ADDR" => socket.remote_address.ip_address,
      "rack.url_scheme" => "http", "rack.errors" => $stderr
    }
    read_headers(socket, env)
    env["rack.input"] = StringIO.new(socket.read(env["CONTENT_LENGTH"].to_i).b)
    env
  end

  def read_headers(socket, env)
    while (line = socket.gets("\r\n", 8192)&.chomp) && !line.empty?
      name, value = line.split(":", 2)
      key = name.upcase.tr("-", "_")
      key = "HTTP_#{key}" unless %w[CONTENT_TYPE CONTENT_LENGTH].include?(key)
      env[key] = value.to_s.strip
    end
  end

  # 3 つ組を、HTTP の文字列に戻す
  def write_response(socket, status, headers, body)
    socket.write "HTTP/1.1 #{status} #{Rack::Utils::HTTP_STATUS_CODES[status]}\r\n"
    headers.each { |name, value| Array(value).each { |one| socket.write "#{name}: #{one}\r\n" } }
    socket.write "connection: close\r\n\r\n"
    body.each { |chunk| socket.write chunk }
  end
end

if __FILE__ == $PROGRAM_NAME
  app = Rack::Builder.parse_file(ARGV.fetch(0))
  TinyServer.new(Rack::Lint.new(app)).run      # Lint が、約束破りを見つける
end
```

```bash
bundle exec ruby ch15/tiny_server.rb ch15/hello.ru
curl http://127.0.0.1:8080/world
```

`hello.ru` は 1 文字も変えていません。Puma で動いたものが、自分で書いたサーバーでも動きます。

`Rack::Lint` は、約束が守られているかを両側から調べる見張り役です。開発中に挟んでおくと、ヘッダー名の大文字のような間違いを、その場で教えてくれます。

このサーバーは学習用です。大きすぎる本文や、少しずつ送ってくる相手への備えがありません。本番では Puma を使います。

## ミドルウェア

ミドルウェアは、アプリを 1 つ受け取り、包んだものを返す Rack アプリです。自分も `call` に答えるので、何枚でも重ねられます。

```ruby
# ch15/request_id.rb
require "securerandom"

class RequestId
  def initialize(app)
    @app = app                                    # 内側のアプリ
  end

  def call(env)
    id = env["lab.request_id"] = SecureRandom.uuid        # 行き：env に足す
    status, headers, body = @app.call(env)
    headers["x-request-id"] = id                          # 帰り：ヘッダーに足す
    [status, headers, body]
  end
end
```

`@app.call(env)` の前に書いたことは行きに、後に書いたことは帰りに動きます。

ログを書くミドルウェアは、もう少し工夫が要ります。本文は `call` が戻ったあとに送られるので、送り終わるのを待ってから書きます。

```ruby
# ch15/access_log.rb
require "rack"
require "time"

class AccessLog
  def initialize(app, output: $stdout)
    @app = app
    @output = output
  end

  def call(env)
    started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
    status, headers, body = @app.call(env)
    # 本文を送り終えて close されたときに、1 行書く
    [status, headers, Rack::BodyProxy.new(body) { write(env, status, headers, started) }]
  end

  private

  def write(env, status, headers, started)
    ms = (Process.clock_gettime(Process::CLOCK_MONOTONIC) - started) * 1000
    target = Rack::Request.new(env).fullpath
    bytes = headers["content-length"] || 0
    @output.puts "#{Time.now.iso8601} #{env["REQUEST_METHOD"]} #{target} #{status} #{bytes} #{ms.round(1)}ms"
  end
end
```

重ねるには、`use` を並べます。

```ruby
# ch15/app.ru
require_relative "access_log"
require_relative "request_id"

$stdout.sync = true              # ファイルに流しても、すぐ書き出す

use AccessLog                    # いちばん外側。全部終わってから記録する
use Rack::ContentLength
use RequestId                    # いちばん内側

run(lambda do |env|
  case env["PATH_INFO"]
  when "/" then [200, { "content-type" => "text/plain" }, ["hello\n"]]
  else [404, { "content-type" => "text/plain" }, ["not found\n"]]
  end
end)
```

![行きの env は外側のミドルウェアから順に中へ進み、帰りの 3 つ組は内側から順に外へ戻る](../images/ch15-2.png)

**動かせる図**：[ミドルウェア](https://kimiaki704.github.io/ruby-learning/part03/ch15-rack.html#ch15-onion)

### 順番には意味がある

`use` は、上に書いたものほど外側です。`AccessLog` は `content-length` をログに書くので、それを付ける `ContentLength` より外側に置く必要があります。逆にすると、バイト数がいつも 0 になります。

迷ったら、次の順に考えてください。

1. 記録するもの（すべてを見たいので、いちばん外）
2. 断るもの（メンテナンス、回数制限。早く断るほど安い）
3. 手助けするもの（セッション、メソッドの読み替え）
4. アプリ

## 用意されているミドルウェア

| 名前 | 役目 |
| --- | --- |
| `Rack::ETag`、`Rack::ConditionalGet` | 中身が同じなら 304 を返す（第 5 章） |
| `Rack::Deflater` | 本文を圧縮する |
| `Rack::Static` | 画像や CSS をそのまま返す |
| `Rack::MethodOverride` | フォームの `_method=DELETE` を DELETE として扱う（第 16 章） |
| `Rack::Session::Cookie` | セッション。`rack-session` という別の gem に入っている（第 17 章） |

Rails アプリの正体も、20 枚ほどのミドルウェアを重ねた Rack アプリです。`bin/rails middleware` と打つと、一覧が見られます。

## サーバーなしでテストする

アプリは `call` を持つだけのものなので、テストから直接呼べます。

```ruby
# ch15/app_test.rb
require "minitest/autorun"
require "rack"

class AppTest < Minitest::Test
  # サーバーを起動せずに、アプリを直接呼ぶ
  def get(path)
    response = nil
    log, = capture_io do
      app = Rack::Builder.parse_file("#{__dir__}/app.ru")
      response = Rack::MockRequest.new(Rack::Lint.new(app)).get(path)
    end
    [response, log]
  end

  def test_トップページ
    response, log = get("/?from=test")
    assert_equal [200, "hello\n"], [response.status, response.body]
    assert_match(/\A\h{8}-/, response["x-request-id"])
    assert_match(%r{ GET /\?from=test 200 6 \d+\.\d+ms$}, log)
  end

  def test_知らないパス
    response, = get("/nothing")
    assert_equal 404, response.status
  end
end
```

ポートも、通信も、起動を待つ時間も要りません。Rails のテストが速いのも、同じ仕組みを使っているからです。

## まとめ

- Rack アプリは、`env` を受け取り、`[ステータス, ヘッダー, 本文]` を返すもの
- `env` は、HTTP のメッセージを Hash に並び替えたもの
- ミドルウェアは、アプリを包むアプリ。上に書いた `use` が外側
- `Rack::Lint` で約束破りを見つけ、`Rack::MockRequest` でサーバーなしにテストする

## 演習課題

### 15-1 ★ env を予想する

次のコマンドを送ったとき、`env` の 6 つの値はどうなりますか。予想してから、`ch15/env.ru` で確かめてください。

```bash
curl -X PUT -H 'Authorization: Bearer abc' -d 'done=1' 'http://127.0.0.1:9292/todos/12?from=app&from=web'
```

`REQUEST_METHOD`、`PATH_INFO`、`QUERY_STRING`、`HTTP_AUTHORIZATION`、`CONTENT_TYPE`、`CONTENT_LENGTH`

### 15-2 ★ 順番を入れ替える

`Slow` は 1 秒眠ってから内側を呼ぶミドルウェアです。`AccessLog` に記録される時間は、2 つでどう違いますか。

```ruby
use AccessLog                          use Slow
use Slow                               use AccessLog
run app                                run app
```

「ログでは速いのに、利用者は遅いと言う」とき、何を疑いますか。

### 15-3 ★★ メンテナンス中の画面

ファイルが 1 つ置かれている間だけ、503 を返すミドルウェアを書いてください。

```ruby
# ch15/maintenance_test.rb
require "minitest/autorun"
require "rack"
require "tmpdir"
require_relative "maintenance"

class MaintenanceTest < Minitest::Test
  def setup
    @dir = Dir.mktmpdir
    @flag = File.join(@dir, "maintenance.txt")
    inner = ->(_env) { [200, { "content-type" => "text/plain" }, ["ふだん"]] }
    @client = Rack::MockRequest.new(Rack::Lint.new(Maintenance.new(inner, flag: @flag)))
  end

  def teardown = FileUtils.remove_entry(@dir)

  def test_ファイルがなければ通す
    assert_equal 200, @client.get("/").status
  end

  def test_ファイルがあれば503
    File.write(@flag, "")
    response = @client.get("/todos")
    assert_equal 503, response.status
    assert_equal "300", response["retry-after"]
  end

  def test_監視用のパスは通す
    File.write(@flag, "")
    assert_equal 200, @client.get("/healthz").status
  end
end
```

### 15-4 ★★ 回数を制限する

同じ相手から短い時間に何度も来たら、断るミドルウェアを書いてください。

```ruby
# ch15/rate_limit_test.rb
require "minitest/autorun"
require "rack"
require_relative "rate_limit"

class RateLimitTest < Minitest::Test
  def setup
    @now = 0
    inner = ->(_env) { [200, { "content-type" => "text/plain" }, ["ok"]] }
    app = RateLimit.new(inner, limit: 3, period: 60, clock: -> { @now })
    @client = Rack::MockRequest.new(Rack::Lint.new(app))
  end

  def statuses(count, ip: "192.0.2.1")
    Array.new(count) { @client.get("/", "REMOTE_ADDR" => ip).status }
  end

  def test_上限を超えたら429
    assert_equal [200, 200, 200, 429], statuses(4)
  end

  def test_待つ秒数を伝える
    @now = 45
    statuses(3)
    assert_equal "15", @client.get("/", "REMOTE_ADDR" => "192.0.2.1")["retry-after"]
  end

  def test_相手ごとに数える
    statuses(3)
    assert_equal [200], statuses(1, ip: "192.0.2.2")
  end

  def test_次の期間になれば戻る
    statuses(4)
    @now = 60
    assert_equal [200], statuses(1)
  end
end
```

`@now` から時計を渡しているのは、第 10 章と同じ工夫です。スレッドが同時に来ることも忘れないでください。

**使い方のまとめ**

- `counts.clear`：Hash の中身を、全部消す
- `107.div(60)` → `1`、`107 % 60` → `47`：割り算の商と余り。時刻を期間で割ると、いま何番目の期間か、始まって何秒たったかが分かる

### 15-5 ★★ ETag を自作する

`Rack::ETag` を使わずに、同じ働きをするミドルウェアを書いてください。

```ruby
# ch15/etag_test.rb
require "minitest/autorun"
require "rack"
require_relative "etag"

class EtagTest < Minitest::Test
  def setup
    @body = "牛乳"
    @status = 200
    inner = ->(_env) { [@status, { "content-type" => "text/plain" }, [@body]] }
    @client = Rack::MockRequest.new(Rack::Lint.new(Etag.new(inner)))
  end

  def test_中身が同じなら304
    tag = @client.get("/")["etag"]
    response = @client.get("/", "HTTP_IF_NONE_MATCH" => tag)
    assert_equal [304, "", tag], [response.status, response.body, response["etag"]]
  end

  def test_中身が変われば200
    tag = @client.get("/")["etag"]
    @body = "卵"
    response = @client.get("/", "HTTP_IF_NONE_MATCH" => tag)
    assert_equal 200, response.status
    refute_equal tag, response["etag"]
  end

  def test_失敗やPOSTには付けない
    assert_nil @client.post("/")["etag"]
    @status = 500
    assert_nil @client.get("/")["etag"]
  end
end
```

304 で減らせるのは、何の時間でしょうか。減らせないものも考えてください。

**使い方のまとめ**

- `Digest::SHA256.hexdigest("abc")[0, 8]` → `"ba7816bf"`：中身から決まる文字列を作る。中身が同じなら、いつも同じになる。`require "digest"` が要る

### 15-6 ★★★ use と run と map を自作する

`config.ru` を読む側を作ります。`map` は、パスの先頭で別のアプリに振り分ける命令です。

```ruby
# ch15/mini_builder_test.rb
require "minitest/autorun"
require "rack"
require_relative "mini_builder"

class MiniBuilderTest < Minitest::Test
  # 本文の前後に印を付ける
  class Tag
    def initialize(app, name:)
      @app = app
      @name = name
    end

    def call(env)
      status, headers, body = @app.call(env)
      [status, headers, ["<#{@name}>", *body, "</#{@name}>"]]
    end
  end

  SHOW = ->(env) { [200, { "content-type" => "text/plain" }, [env["SCRIPT_NAME"], "|", env["PATH_INFO"]]] }

  def get(app, path) = Rack::MockRequest.new(Rack::Lint.new(app)).get(path).body

  def test_先に書いたuseが外側になる
    app = MiniBuilder.build do
      use Tag, name: "a"
      use Tag, name: "b"
      run SHOW
    end
    assert_equal "<a><b>|/x</b></a>", get(app, "/x")
  end

  def test_mapで振り分ける
    app = MiniBuilder.build do
      map("/api") { run SHOW }
      run ->(_env) { [200, { "content-type" => "text/plain" }, ["それ以外"]] }
    end
    assert_equal "/api|/todos", get(app, "/api/todos")
    assert_equal "/api|", get(app, "/api")
    assert_equal "それ以外", get(app, "/apiary")
  end
end
```

ヒント：`use` の時点では、内側のアプリがまだ決まっていません。「内側を受け取ったら包む処理」を lambda で覚えておきます。

**使い方のまとめ**

- `[1, 2, 3].inject(10) { |sum, n| sum + n }` → `16`：`reduce` の別の名前。前の結果を次へ渡しながら計算する

---

[前へ：第14章 並行処理](ch14-concurrency.md) ｜ [目次](../README.md) ｜ [次へ：第16章 ルーティングとビュー](ch16-routing-views.md)
