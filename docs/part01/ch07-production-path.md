# 第 7 章　HTTP の進化と本番の経路

## この章のゴール

- HTTP/1.1、HTTP/2、HTTP/3 の違いを、下の層と結びつけて説明できる
- 本番の経路を図に描き、各部品の役割を説明できる
- 502・503・504 から、調べる場所を決められる
- タイムアウトとリトライを安全に設計できる

## iOS の視点

本番の API が、ときどき 502 や 504 を返すことがあります。ところが Rails のコードを検索しても、502 を返している場所は見つかりません。

返しているのは、Rails の手前にいる別のサーバーだからです。この章では、アプリと Rails の間に何がいるのかを見ていきます。

## HTTP の 3 つの版

HTTP/1.1 は、1 本の接続で 1 つずつしかリクエストを処理できません。前の応答が終わるまで、次は待ちます。ブラウザや `URLSession` は、同じ相手に数本の接続を並べて補ってきました。`httpMaximumConnectionsPerHost` は、その本数の設定です。

HTTP/2 と HTTP/3 は、1 本の接続で多数のリクエストを同時に扱います。

|  | HTTP/1.1 | HTTP/2 | HTTP/3 |
| --- | --- | --- | --- |
| 最初の標準化 | 1997 年 | 2015 年 | 2022 年 |
| メッセージの形 | 文字列 | 2 進数の形式 | 2 進数の形式 |
| 下の層 | TCP | TCP | QUIC（UDP の上） |
| 同時処理 | 1 つずつ | 多数 | 多数 |
| 弱点 | 待ち行列ができる | パケットが 1 つ失われると、全部が待つ | UDP を通さない網では使えない |

メソッド、ステータスコード、ヘッダーの意味は、どの版でも同じです。変わったのは運び方だけなので、第 5 章の知識はそのまま使えます。

HTTP/2 の弱点は、TCP から来ています。TCP は順番を守るので、途中の 1 つが失われると、後ろのデータは届いていても待たされます。HTTP/3 は QUIC を使い、リクエストごとに順番を管理します。

モバイルには、もう 1 つ大きな利点があります。QUIC の接続は、IP アドレスではなく ID で識別されます。両端が対応していれば、Wi-Fi から 5G に切り替わっても接続を続けられます。第 3 章の冒頭の問題への、新しい答えです。

`URLSession` は iOS 15 から HTTP/3 に[対応しています](https://developer.apple.com/documentation/technotes/tn3102-http3-in-your-app)。サーバーは、DNS の HTTPS レコードか `Alt-Svc` ヘッダーで、対応していることを知らせます。

### やってみよう：どの版で話しているか

```bash
curl -s -o /dev/null -w '%{http_version}\n' https://www.google.com/
curl -s -o /dev/null -w '%{http_version}\n' --http1.1 https://www.google.com/
curl -sI https://www.google.com/ | grep -i alt-svc
```

1 行目は `2`、2 行目は `1.1` になります。3 行目に `h3` と出たら、HTTP/3 でも話せるというお知らせです。

## 本番の経路

構成はサービスによって違いますが、よくある形は次のとおりです。

![本番の経路の一例](../images/ch07-1.png)

アプリサーバーを複数置くのは、1 台が落ちても続けられるようにするためです。1 台ずつ入れ替えれば、サービスを止めずに新しい版も出せます。

その代わり、同じ利用者の次のリクエストは、別の台に届くかもしれません。ログイン状態やアップロードされたファイルを、アプリサーバーのメモリやディスクに置いてはいけません。第 5 章の TODO API はメモリに持っていたので、2 台に増やすと破綻します。データベースが必要になる理由の 1 つです。

ロードバランサーには 2 種類あります。L4 は TCP の接続をそのまま振り分けます。L7 は HTTP の中身を読み、パスやホスト名に応じて振り分けます。

## 中継が付け加えるヘッダー

アプリサーバーから見ると、接続元はいつもロードバランサーです。TLS も手前で終わっています。失われた情報は、中継がヘッダーで伝えます。

| ヘッダー | 伝えること |
| --- | --- |
| `X-Forwarded-For` | 利用者の IP アドレス。中継を通るたびに、後ろへ書き足される |
| `X-Forwarded-Proto` | もとの通信が `https` だったか |
| `X-Request-Id` | 1 つのリクエストを追いかけるための番号 |

`X-Forwarded-For` は、利用者が自分で付けて送ることもできます。信じてよいのは、自分が管理する中継が書いた部分だけです。Rails の `request.remote_ip` は、信頼する中継のアドレスを除いて判断します。手前に中継がない構成では、[値を偽装できてしまいます](https://edgeapi.rubyonrails.org/classes/ActionDispatch/RemoteIp.html)。

## 502・503・504 の読み方

| コード | 中継から見て起きたこと | 調べる場所 |
| --- | --- | --- |
| 502 Bad Gateway | アプリサーバーに繋がらない。応答が壊れていた | プロセスが落ちていないか。デプロイの直後ではないか |
| 503 Service Unavailable | 振り分け先が 1 台もない。受け付けを断っている | ヘルスチェックの結果、メンテナンスの設定 |
| 504 Gateway Timeout | 待っても応答が来ない | 遅いクエリ、外部 API の待ち時間 |

500 は Rails が返すので、Rails のログに例外が残ります。502 や 504 は、Rails のログに何も残らないことがあります。先に中継のログを見てください。

**動かせる図**：[502・503・504](https://kimiaki704.github.io/ruby-learning/part01/ch07-production-path.html#ch07-balancer)

## タイムアウトは外側ほど長く

アプリ、ロードバランサー、Rails、データベースは、それぞれ次の相手の返事を待っています。内側が先に諦めるように、制限時間を決めます。

たとえば、アプリは 30 秒、ロードバランサーは 25 秒、Rails から外部 API へは 5 秒とします。逆にすると、利用者がとっくに諦めたリクエストを、サーバーが処理し続けることになります。

## 安全なリトライ

一時的な失敗は、時間をおいて送り直すと成功することがあります。ただし、やり方を誤ると被害を広げます。次の 4 つを守ります。

1. **冪等なリクエストだけを送り直す。** 理由は第 5 章で見ました。
2. **一時的な失敗だけを対象にする。** 接続の失敗、時間切れ、429、502、503、504 です。400 や 404 は、何度送っても同じです。
3. **間隔を倍々に広げ、乱数でばらす。** 全員が同時に 1 秒後へ送り直すと、立ち直りかけたサーバーがまた倒れます。
4. **回数に上限を付ける。** 3〜4 回が目安です。`Retry-After` があれば従います。

アプリ側の通信処理にも、そのまま使える考え方です。

## サーバーから知らせる方法

HTTP は、クライアントから話しかける仕組みです。サーバー側の変化を届ける方法は 4 つあります。

| 方法 | 仕組み | 向いている場面 |
| --- | --- | --- |
| ポーリング | 一定の間隔で聞く | 数十秒の遅れが許される |
| SSE | レスポンスを閉じずに、少しずつ送り続ける | 通知、進み具合、生成中の文章 |
| WebSocket | HTTP で始め、双方向の通信に切り替える | チャット、共同編集 |
| プッシュ通知 | OS が張っている接続を使う | アプリが動いていないとき |

### やってみよう：SSE で少しずつ送る

```ruby
# ch07/sse_server.rb
require "socket"

server = TCPServer.new("127.0.0.1", 8080)
puts "http://127.0.0.1:8080 で待ち受け中"

loop do
  Thread.new(server.accept) do |socket|
    while (line = socket.gets) && line != "\r\n"
    end

    socket.write "HTTP/1.1 200 OK\r\n"
    socket.write "Content-Type: text/event-stream\r\n"
    socket.write "Cache-Control: no-cache\r\n"
    socket.write "Connection: close\r\n\r\n"
    5.times do |i|
      socket.write "data: #{i + 1} 件目のお知らせ\n\n"    # 空行までが 1 件
      sleep 1
    end
  rescue SystemCallError
    # 相手が先に切断した
  ensure
    socket.close
  end
end
```

`curl -N http://127.0.0.1:8080/` を実行すると、1 秒ごとに 1 件ずつ届きます。第 5 章のサーバーと違うのは、`Content-Length` を付けずに書き続けることだけです。

## やってみよう：ロードバランサーを書く

振り分け先になるサーバーと、手前に立つロードバランサーを作ります。

```ruby
# ch07/backend.rb
require "socket"

port = Integer(ARGV.fetch(0))
server = TCPServer.new("127.0.0.1", port)
$stdout.sync = true
puts "backend #{port} 起動"

loop do
  Thread.new(server.accept) do |socket|
    head = []
    while (line = socket.gets(chomp: true)) && !line.empty?
      head << line
    end
    next if head.empty?

    puts head.first, head.grep(/\Ax-/i)              # 届いたリクエスト行と X- ヘッダーを表示
    sleep 10 if head.first.include?(" /slow ")       # 504 を体験するための遅い処理

    body = "backend #{port} が答えました\n"
    socket.write "HTTP/1.1 200 OK\r\n"
    socket.write "Content-Type: text/plain; charset=utf-8\r\n"
    socket.write "Content-Length: #{body.bytesize}\r\n"
    socket.write "Connection: close\r\n\r\n"
    socket.write body
  rescue SystemCallError
    # 相手が先に切断した
  ensure
    socket.close
  end
end
```

```ruby
# ch07/load_balancer.rb
require "socket"

class LoadBalancer
  READ_TIMEOUT = 3                                    # バックエンドの応答を待つ上限（秒）

  def initialize(port, backends)
    @server = TCPServer.new("127.0.0.1", port)
    @backends = backends
    @count = 0
    @lock = Mutex.new
  end

  def run
    loop { Thread.new(@server.accept) { |client| handle(client) } }
  end

  private

  def handle(client)
    head, body = read_request(client)
    return if head.nil?

    client.write forward(next_backend, head, body, client.peeraddr[3])
  rescue SystemCallError
    # クライアントが先に切断した
  ensure
    client.close
  end

  # 順番に 1 台ずつ選ぶ（ラウンドロビン）
  def next_backend
    @lock.synchronize do
      @count += 1
      @backends[@count % @backends.size]
    end
  end

  def read_request(client)
    head = []
    while (line = client.gets(chomp: true)) && !line.empty?
      head << line
    end
    return if head.empty?

    length = head.grep(/\Acontent-length:/i).first.to_s[/\d+/].to_i
    [head, client.read(length)]
  end

  # バックエンドへ転送し、返ってきたレスポンスを返す
  def forward(backend, head, body, client_ip)
    request_line, *headers = head
    headers.reject! { |line| line.match?(/\A(connection|x-forwarded-for):/i) }
    headers << "X-Forwarded-For: #{client_ip}" << "Connection: close"

    socket = TCPSocket.new(*backend, connect_timeout: 1)
    socket.timeout = READ_TIMEOUT
    socket.write [request_line, *headers].join("\r\n"), "\r\n\r\n", body
    response = socket.read
    response.empty? ? error_response(502, "Bad Gateway") : response
  rescue IO::TimeoutError
    error_response(504, "Gateway Timeout")            # 待っても返事がない
  rescue SystemCallError
    error_response(502, "Bad Gateway")                # 接続できない、途中で切れた
  ensure
    socket&.close
  end

  def error_response(status, reason)
    "HTTP/1.1 #{status} #{reason}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
  end
end

if __FILE__ == $PROGRAM_NAME
  puts "http://127.0.0.1:8080 で待ち受け中"
  LoadBalancer.new(8080, [["127.0.0.1", 9001], ["127.0.0.1", 9002]]).run
end
```

ターミナルを 4 つ開き、`ruby ch07/backend.rb 9001`、`ruby ch07/backend.rb 9002`、`ruby ch07/load_balancer.rb` を起動します。残りの 1 つで、次を試します。

1. `curl -i http://127.0.0.1:8080/` を 4 回実行する。2 台が交互に答えます。
2. `curl -i http://127.0.0.1:8080/slow` を実行する。3 秒後に 504 が返ります。
3. 片方の backend を Ctrl+C で止め、もう 4 回実行する。2 回に 1 回、502 になります。
4. `curl -H 'X-Forwarded-For: 1.2.3.4' http://127.0.0.1:8080/` を実行する。backend には `127.0.0.1` と表示されます。利用者が付けた値を捨て、自分で確かめた値に書き換えているからです。

## まとめ

- HTTP の意味は全部の版で同じ。HTTP/3 は UDP の上で動き、回線の切り替わりに強い
- 502・504 は中継が返す。先に中継のログを見る
- 制限時間は外側ほど長く。リトライは冪等なものだけ、間隔を広げて、上限を付ける

## 演習課題

### 7-1 ★ 手前に何がいるかを推測する

サイトを 3 つ選び、HTTP の版と、`curl -sI` で見える `server`、`via`、`x-cache`、`alt-svc` などのヘッダーを調べてください。手前に CDN がいるかどうかを、根拠つきで答えます。

### 7-2 ★ 障害を切り分ける

次の報告について、最初に調べる場所と理由を答えてください。

1. デプロイの直後に 1 分だけ 502 が出て、自然に直った
2. 月末の集計画面でだけ 504 が出る
3. すべての画面が 503。Rails のログには何も出ていない
4. ある画面だけ 500 が出る
5. Rails のログでは、全員の IP アドレスが同じになっている
6. 画像を差し替えたのに、利用者には古い画像が見える
7. サーバーを 2 台に増やしてから、ときどき未ログインに戻る

### 7-3 ★★ リクエストに番号を付ける

ロードバランサーがリクエストごとに `X-Request-Id` を作り、backend と利用者の両方に伝えるようにしてください。ロードバランサーの表示にも、番号・リクエスト行・振り分け先・ステータスを出します。問い合わせを受けたとき、この番号がどう役立つかも書いてください。

**使い方のまとめ**

- `SecureRandom.uuid`：重ならない番号を作る。`require "securerandom"` が要る
- `["a: 1", "b: 2"].reject { |line| line.start_with?("a") }` → `["b: 2"]`：条件に合うものを除いた、新しい配列
- `"a-b-c".sub("-", "+")` → `"a+b-c"`：はじめの 1 か所だけを置きかえる
- `"HTTP/1.1 200 OK"[/\d{3}/]` → `"200"`：正規表現に合う部分を取り出す
- `class SmartBalancer < LoadBalancer` と `super`：もとのクラスを受けつぎ、変えたいメソッドだけを書き直す。`super` とだけ書くと、同じ引数でもとのメソッドを呼ぶ

### 7-4 ★★ 落ちた台を外す

2 秒ごとに各 backend の `/healthz` を呼び、答えない台を振り分けの対象から外してください。復帰したら対象に戻します。1 台も残っていなければ 503 を返します。

**使い方のまとめ**

- `Thread.new { loop { …; sleep 2 } }`：2 秒ごとに繰り返す仕事を、別のスレッドで動かす
- `[1, 2, 3].select { |n| n > 1 }` → `[2, 3]`：条件に合うものだけの、新しい配列
- `TCPSocket.new(*["127.0.0.1", 9001], connect_timeout: 1)`：`*` を付けると、配列の中身がばらばらの引数になる

### 7-5 ★★ 安全に送り直すクライアントを作る

本文の 4 つの決まりを守る `RetryClient` を `ch07/retry_client.rb` に書いてください。通信には `net/http` を使います。待つ処理を外から差し替えられるようにすると、テストが速くなります。次のテストに合格すれば完成です。

```ruby
# ch07/retry_client_test.rb
require "minitest/autorun"
require "socket"
require_relative "retry_client"

class RetryClientTest < Minitest::Test
  # 決めた順番でステータスを返すサーバー
  def with_server(*replies)
    server = TCPServer.new("127.0.0.1", 0)
    count = 0
    thread = Thread.new do
      loop do
        socket = server.accept
        while (line = socket.gets) && line != "\r\n"
        end
        status, extra = replies[count] || replies.last
        count += 1
        socket.write "HTTP/1.1 #{status} X\r\n#{extra}Content-Length: 0\r\nConnection: close\r\n\r\n"
        socket.close
      end
    end
    yield "http://127.0.0.1:#{server.addr[1]}/", -> { count }
  ensure
    thread.kill
    server.close
  end

  def setup
    @waits = []
    @client = RetryClient.new(sleeper: ->(seconds) { @waits << seconds })
  end

  def test_一時的な失敗のあとに成功する
    with_server(503, 502, 200) do |url, count|
      assert_equal "200", @client.get(url).code
      assert_equal 3, count.call
      assert_equal 2, @waits.size
    end
  end

  def test_上限まで試したら最後の応答を返す
    with_server(503) do |url, count|
      assert_equal "503", @client.get(url).code
      assert_equal 4, count.call
    end
  end

  def test_クライアント側の誤りは再試行しない
    with_server(404) do |url, count|
      assert_equal "404", @client.get(url).code
      assert_equal 1, count.call
    end
  end

  def test_POSTは再試行しない
    with_server(503) do |url, count|
      uri = URI(url)
      request = Net::HTTP::Post.new(uri, "Content-Type" => "application/json")
      assert_equal "503", @client.perform(uri, request).code
      assert_equal 1, count.call
    end
  end

  def test_RetryAfterに従う
    with_server([503, "Retry-After: 3\r\n"], 200) do |url, _count|
      @client.get(url)
      assert_equal [3], @waits
    end
  end

  def test_接続できないときは最後に例外を投げる
    assert_raises(Errno::ECONNREFUSED) { @client.get("http://127.0.0.1:59999/") }
    assert_equal 3, @waits.size
    assert @waits.each_with_index.all? { |wait, i| wait <= 0.5 * 2**i }
  end
end
```

**使い方のまとめ**

```ruby
require "net/http"

uri = URI("http://127.0.0.1:8080/")
request = Net::HTTP::Get.new(uri)   # request.method は "GET"

# max_retries を 0 にすると、勝手に送り直さない
options = { open_timeout: 2, read_timeout: 5, max_retries: 0 }
response = Net::HTTP.start(uri.host, uri.port, **options) do |http|
  http.request(request)
end

response.code             # "200"。数ではなく文字列
response["Retry-After"]   # ヘッダー。なければ nil
```

- `Timeout::Error`：時間切れの例外。つなぐときの `Net::OpenTimeout` も、読むときの `Net::ReadTimeout` も、この仲間
- `rescue *ERRORS`：配列 `ERRORS` に並べた例外のどれかなら、受け取る
- `raise`：`rescue` の中で、これだけを書くと、受け取った例外をもう一度投げる
- `rand * 4`：0 以上 4 未満の、でたらめな数
- `[8.0, 0.5 * 2**3].min` → `4.0`：小さいほう
- `->(seconds) { sleep(seconds) }`：処理を、値として持っておく書き方。`sleeper.call(3)` で動かす

### 7-6 ★★★ WebSocket サーバーを自作する

受け取った文字列に `echo: ` を付けて返す `ch07/websocket_server.rb` を書いてください。仕様は [RFC 6455](https://www.rfc-editor.org/rfc/rfc6455) の 4 章と 5 章です。

1. HTTP の GET として始まります。`Sec-WebSocket-Key` の値に `258EAFA5-E914-47DA-95CA-C5AB0DC85B11` をつなげ、SHA-1 を Base64 にした値を `Sec-WebSocket-Accept` に入れて、101 を返します。
2. 計算の確認用：キーが `dGhlIHNhbXBsZSBub25jZQ==` なら、答えは `s3pPLMBiTxaQ9kYGzzhZRbK+xOo=` です。
3. その後は、種類・長さ・本文からなるフレームでやり取りします。クライアントから届く本文は、4 バイトの値でマスクされています。

繋ぐ側は、アプリでも使う `URLSessionWebSocketTask` です。次の内容を `ch07/echo_client.swift` に写し、サーバーを起動してから、別のターミナルで `swift ch07/echo_client.swift` を動かします。

```swift
// ch07/echo_client.swift
import Foundation

let task = URLSession.shared.webSocketTask(with: URL(string: "ws://localhost:8082")!)
task.resume()
for text in ["こんにちは", String(repeating: "長", count: 100)] {
    try await task.send(.string(text))
    if case .string(let reply) = try await task.receive() {
        print(reply)
    }
}
task.cancel(with: .normalClosure, reason: nil)
```

`echo: こんにちは` と、`echo: ` の後ろに「長」が 100 個並んだ行が出れば成功です。2 つ目は 300 バイトあり、長さの書き方が 1 つ目と変わります。

**使い方のまとめ**

フレームは、次の順に並んでいます。

| 位置 | 中身 |
| --- | --- |
| 1 バイト目 | `0x80` に、種類を足した数。種類は、文字が 1、終了が 8、ping が 9、pong が 10 |
| 2 バイト目 | いちばん上のビットは、マスクがあれば 1。下の 7 ビットは長さ |
| 続き | 長さが 126 なら、次の 2 バイトが本当の長さ。127 なら、次の 8 バイトが本当の長さ |
| マスク | 4 バイト。クライアントから届くものにだけ付く。サーバーから送るときは付けない |
| 本文 | `i` 番目のバイトは、マスクの `i % 4` 番目と `^` で計算すると元に戻る |

- `[Digest::SHA1.digest("abc")].pack("m0")` → `"qZk+NkcGgWq6PiVxeFDCbJzQ2J0="`：SHA-1 を計算して、Base64 にする。`require "digest"` が要る
- `"\x81\x85".unpack("C2")` → `[129, 133]`：1 バイトずつ、整数として読む
- `"\x01\x2C".unpack1("n")` → `300`：2 バイトの整数を 1 つ読む。8 バイトなら `"Q>"`
- `[129, 5].pack("C2")` → `"\x81\x05"`：整数を、1 バイトずつ並べる
- `"abc".bytes` → `[97, 98, 99]`：バイトの配列にする。`pack("C*")` で文字列に戻る
- `97 ^ 1` → `96`：排他的論理和。同じ数ともう一度計算すると、元に戻る
- `[10, 20].each_with_index.map { |n, i| n + i }` → `[10, 21]`：番号を付けて、1 つずつ変える
- `"echo: ".b + payload`：文字コードの違う文字列はつなげないことがあるので、バイトの並びにそろえる

---

[前へ：第6章 TLS と HTTPS](ch06-tls.md) ｜ [目次](../README.md) ｜ [次へ：第1部 総合演習](capstone.md)
