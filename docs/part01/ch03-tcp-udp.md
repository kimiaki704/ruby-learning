# 第 3 章　TCP と UDP：ソケットで会話する

## この章のゴール

- ポート、接続、ソケットの関係を説明できる
- TCP が保証することと、保証しないことを区別できる
- 複数の相手と同時に話す TCP サーバーを Ruby で書ける
- 「断られた」「返事が来ない」「途中で切れた」を見分けられる

## iOS の視点

駅で Wi-Fi から 5G に切り替わった瞬間に、通信が `networkConnectionLost`（-1005）で失敗することがあります。電波は入っているのに、なぜでしょうか。

TCP の接続は、両端の IP アドレスとポート番号の組で識別されます。回線が変わると端末の IP アドレスも変わるので、それまでの接続は使えなくなります。この章で、接続の正体を見ていきます。

## ポート番号：どのプログラムに届けるか

IP アドレスで届くのはマシンまでです。その中のどのプログラムに渡すかは、ポート番号（0〜65535）で決まります。

| ポート | 使うもの |
| --- | --- |
| 22 | SSH |
| 53 | DNS |
| 80、443 | HTTP、HTTPS |
| 3000 | 開発中の Rails |
| 5432 | PostgreSQL |
| 6379 | Redis |

待ち受ける側は、ポート番号を決めておきます。話しかける側のポートは、OS が空いている番号を自動で選びます。

1 本の接続は、次の 4 つの組で区別されます。

- クライアントの IP アドレスとポート
- サーバーの IP アドレスとポート

## 3 ウェイハンドシェイク

TCP では、データを送る前に「接続」を作ります。自分の声が相手に届き、相手の声も自分に届くことを、双方が確かめる手続きです。

![3 ウェイハンドシェイク · 番号は説明用の値](../images/ch03-1.png)

**動かせる図**：[接続の始まり](https://kimiaki704.github.io/ruby-learning/part01/ch03-tcp-udp.html#ch03-handshake)

同時に、データに付ける番号の開始値も伝え合います。第 1 章の図にあった「② TCP 接続」の 1 往復が、これです。

実際のパケットを `tcpdump` で見ると、図のとおりに並んでいます。あとで作る echo サーバーに `hello` を送ったときの記録から、必要な列だけを抜き出しました。

```text
127.0.0.1.55240 > 127.0.0.1.4481: Flags [S],  seq 1132639984, length 0
127.0.0.1.4481 > 127.0.0.1.55240: Flags [S.], seq 591043321, ack 1132639985, length 0
127.0.0.1.55240 > 127.0.0.1.4481: Flags [.],  ack 1, length 0
127.0.0.1.55240 > 127.0.0.1.4481: Flags [P.], seq 1:7, ack 1, length 6
127.0.0.1.4481 > 127.0.0.1.55240: Flags [.],  ack 7, length 0
```

`S` は SYN、`.` は ACK、`P` はデータありを表します。先頭の 3 行がハンドシェイク、4 行目が `hello` と改行の 6 バイトです。自分で試すなら `sudo tcpdump -i lo0 -n 'tcp port 4481'` を使います（注意点は第 0 章にあります）。

## TCP が保証すること

| 保証 | しくみ |
| --- | --- |
| 順番どおりに届く | バイトに通し番号を付け、受け取った側が並べ直す |
| 失われたら送り直す | 受け取った側が「次は何番」と返事をする。返事がなければ再送する |
| 相手があふれない | 受け取れる残りの量を伝え合い、送る量を抑える（フロー制御） |
| 回線があふれない | 少しずつ送る量を増やし、失われ始めたら減らす（輻輳制御） |

次の 3 つは、保証しません。

- **相手のアプリが処理したこと。** 返事をするのは相手の OS です。アプリが受け取る前に落ちているかもしれません。「注文が確定した」と分かるのは、HTTP のレスポンスのように、アプリ同士で返事をもらったときだけです。
- **中身の秘密。** 盗み見を防ぐのは TLS の仕事です。
- **「1 回の送信」という区切り。** 次の節で見ます。

## バイトストリーム：区切りはない

次のコードは、1 つのプログラムの中で送信側と受信側の両方を動かします。

```ruby
# ch03/stream_demo.rb
require "socket"

server = TCPServer.new("127.0.0.1", 0)    # 0 を渡すと、空いているポートを OS が選ぶ
port = server.addr[1]

client = TCPSocket.new("127.0.0.1", port)
receiver = server.accept

client.write "HELLO"
client.write "WORLD"
sleep 0.1                                 # 2 回分が届くのを待つ
p receiver.readpartial(1024)              # 届いている分を読む

client.write "GOODBYE"
sleep 0.1
p receiver.readpartial(4)                 # 最大 4 バイトだけ読む
p receiver.readpartial(1024)              # 残りを読む
```

```text
"HELLOWORLD"
"GOOD"
"BYE"
```

2 回に分けて書いた `HELLO` と `WORLD` がつながり、1 回で書いた `GOODBYE` が 2 つに分かれました。TCP が運ぶのはバイトの列だけで、「ここまでが 1 つのメッセージ」という情報は運びません。

**動かせる図**：[読み書きの境目](https://kimiaki704.github.io/ruby-learning/part01/ch03-tcp-udp.html#ch03-stream)

だから、区切り方はアプリの層で決めます。主な方法は 2 つです。

| 方法 | 例 | 弱点 |
| --- | --- | --- |
| 区切り文字を決める | 1 行に 1 命令 | 中身に区切り文字を含められない |
| 先に長さを伝える | HTTP の `Content-Length` | 長さを間違えると、次のメッセージとずれる |

HTTP/1.1 は両方を使います。ヘッダーは改行で区切り、本文は長さで区切ります。第 5 章で、この考え方がそのまま出てきます。

## ソケット：プログラムから TCP を使う窓口

プログラムは、OS が用意した「ソケット」という窓口を通して TCP を使います。サーバー側の流れは 4 段階です。

1. 待ち受けを始める：`TCPServer.new(host, port)`
2. 接続を受け付ける：`server.accept`。接続ごとに、会話用のソケットが新しくできる
3. 読み書きする：`socket.gets`、`socket.write`
4. 閉じる：`socket.close`

クライアント側は `TCPSocket.new(host, port)` で接続し、同じように読み書きして閉じます。

### やってみよう：echo サーバー

受け取った行を、そのまま返すサーバーです。

```ruby
# ch03/echo_server.rb
require "socket"

server = TCPServer.new("127.0.0.1", 4481)
puts "127.0.0.1:4481 で待ち受け中"

loop do
  client = server.accept                  # 接続が来るまで、ここで止まる
  puts "接続: ポート #{client.peeraddr[1]} から"

  while (line = client.gets)              # 1 行読む。相手が切断したら nil
    client.puts "echo: #{line}"
  end

  puts "切断"
  client.close
end
```

別のターミナルで `nc 127.0.0.1 4481` を実行し、`hello` と打って Enter を押してください。`echo: hello` と返ってきます。この状態のまま 3 つ目のターミナルで、ソケットを観察します。

```bash
lsof -nP -iTCP:4481
```

```text
COMMAND   PID   NAME
ruby    14151   127.0.0.1:4481 (LISTEN)
ruby    14151   127.0.0.1:4481->127.0.0.1:56116 (ESTABLISHED)
nc      14160   127.0.0.1:56116->127.0.0.1:4481 (ESTABLISHED)
```

一部の列は省略しています。待ち受け用のソケット（LISTEN）と、会話用のソケット（ESTABLISHED）が別にあることに注目してください。1 本の接続が、両端のプロセスから 1 行ずつ見えています。

## 同時に何人と話せるか

echo サーバーに、`nc` をもう 1 つ繋いでみてください。2 人目には返事が来ません。

サーバーが 1 人目の入力を待って止まっていて、次の `accept` に戻れないからです。UI のメインスレッドを重い処理で止めてしまうのと、同じ構図です。接続ごとにスレッドを分けて解決します。

```ruby
# ch03/echo_server_threaded.rb
require "socket"

server = TCPServer.new("127.0.0.1", 4481)
puts "127.0.0.1:4481 で待ち受け中"

loop do
  client = server.accept
  Thread.new(client) do |socket|          # 接続ごとにスレッドを 1 本
    while (line = socket.gets)
      socket.puts "echo: #{line}"
    end
  ensure
    socket.close
  end
end
```

この作りにも弱点があります。接続が 1 万本来れば、スレッドも 1 万本できます。Rails で使う Puma は、数を決めたスレッドの集まり（スレッドプール）で処理します。同じ仕組みを、総合演習で自分でも作ります。

## 切断とエラーの読み方

相手が普通に接続を閉じると、`gets` は `nil` を返します。それ以外の終わり方は例外になります。

| 起きたこと | Ruby の例外 | アプリの `URLError` | よくある原因 |
| --- | --- | --- | --- |
| 接続を断られた | `Errno::ECONNREFUSED` | `cannotConnectToHost` | そのポートで誰も待ち受けていない |
| 返事が来ない | `IO::TimeoutError`、`Errno::ETIMEDOUT` | `timedOut` | 途中でパケットが捨てられている |
| 突然切られた | `Errno::ECONNRESET` | `networkConnectionLost` | 相手のプロセスが落ちた |
| 閉じた相手に書いた | `Errno::EPIPE` | `networkConnectionLost` | 相手が先に切断していた |
| ポートが使用中 | `Errno::EADDRINUSE` | なし | 前に起動したサーバーが残っている |

「断られた」と「返事が来ない」は、見る場所が違います。断られたなら、相手のマシンまでは届いています。サーバーの起動状態とポートを調べます。返事が来ないなら、ファイアウォールや経路を調べます。

### やってみよう：3 種類の失敗を起こす

```ruby
# ch03/connect_errors.rb
require "socket"

def try_connect(host, port)
  TCPSocket.new(host, port, connect_timeout: 3).close
  "接続できた"
rescue SystemCallError, IOError, SocketError => error
  "#{error.class}（#{error.message}）"
end

puts try_connect("127.0.0.1", 59999)        # 誰も待ち受けていないポート
puts try_connect("192.0.2.1", 80)           # 返事が来ないアドレス
puts try_connect("no-such-host.invalid", 80) # 存在しない名前
```

1 行目はすぐに断られ、2 行目は 3 秒待ってから時間切れになり、3 行目は名前解決で失敗します。`192.0.2.1` は文書の例のために予約されたアドレスで、実際のマシンはありません。ネットワークによっては、別のエラーになることもあります。

### ポートが使用中のとき

`Address already in use` が出たら、誰が使っているかを調べます。

```bash
lsof -nP -iTCP:3000 -sTCP:LISTEN
```

表示されたプロセスが自分の起動したサーバーだと確かめてから、そのターミナルで Ctrl+C を押します。ターミナルが見つからなければ、`kill` に PID を渡します。`kill -9` は後始末をさせずに止めるので、最後の手段です。

### タイムアウトは必ず決める

返事が来ない相手を待つ間、スレッドが 1 本ふさがります。外部に繋ぐコードでは、接続と読み書きの両方に制限時間を付けます。

```ruby
socket = TCPSocket.new(host, port, connect_timeout: 3)   # 接続の制限時間（秒）
socket.timeout = 5                                       # 読み書きの制限時間（秒）
```

## UDP：確かめずに送る

UDP は、宛先のポートを付けるだけの薄い層です。接続も、再送も、並べ直しもありません。

|  | TCP | UDP |
| --- | --- | --- |
| 接続の準備 | 1 往復かかる | いらない |
| 到達と順番の保証 | ある | ない |
| メッセージの区切り | ない | ある（1 回の送信が 1 つのまとまり） |
| 使いどころ | HTTP/1.1、HTTP/2、データベース接続 | DNS、音声・映像通話、HTTP/3 |

```ruby
# ch03/udp_demo.rb
require "socket"

server = UDPSocket.new
server.bind("127.0.0.1", 4482)

client = UDPSocket.new
client.send("HELLO", 0, "127.0.0.1", 4482)   # 接続の準備なしに、いきなり送る
client.send("WORLD", 0, "127.0.0.1", 4482)

p server.recvfrom(1024).first                 # 1 回の send が、1 回の受信に対応する
p server.recvfrom(1024).first

client.send("誰も聞いていない", 0, "127.0.0.1", 59999)
puts "送信側は、届いたかどうかを知らない"
```

`"HELLO"` と `"WORLD"` が別々に出てきます。最後の送信は、相手がいなくてもエラーになりません。

UDP は、劣った TCP ではありません。通話の音声は、遅れて届くくらいなら捨てたほうがましです。HTTP/3 は、UDP の上に自分たちの再送の仕組みを作り、TCP の弱点を避けています（第 7 章）。

## まとめ

- 接続は、両端の IP アドレスとポートの組で区別される
- TCP は順番と再送を引き受けるが、メッセージの区切りは伝えない
- サーバーは、待ち受け用と会話用のソケットを使い分ける
- 「断られた」ならサーバーの起動状態、「返事が来ない」なら経路を疑う

## 演習課題

### 3-1 ★ 接続を観察する

スレッド版の echo サーバーに `nc` を 2 つ繋ぎ、`lsof -nP -iTCP:4481` の出力を記録してください。1 行ずつ何を表すか書きます。`nc` の片方を終了すると、どの行が消えますか。

### 3-2 ★ 443 番の謎を説明する

1. サーバーの 443 番ポートは 1 つしかありません。それでも何万もの端末が同時に接続できるのはなぜですか。
2. 1 台の Mac から同じサイトに、2 本の接続を張れるのはなぜですか。

### 3-3 ★★ ミニ Redis を作る

キーと値を覚えるサーバー `KvsServer` を `ch03/kvs_server.rb` に書いてください。1 行が 1 つの命令で、1 行で返事をします。

| 命令 | 返事 |
| --- | --- |
| `SET greeting hello world` | `OK` |
| `GET greeting` | `VALUE hello world`、なければ `NOT_FOUND` |
| `DEL greeting` | `OK`、なければ `NOT_FOUND` |
| `INCR visits` | 数値として 1 足して `VALUE 1`。なければ 0 から始める。数値でなければ `ERROR not an integer` |
| `QUIT` | `BYE` と返して切断する |
| そのほか | `ERROR unknown command` |

条件は次の 3 つです。

- `KvsServer.new(port)`、`run`、待ち受け中の番号を返す `port` を持つ
- 複数の接続を同時に扱い、同じデータを見せる
- 複数のスレッドが同時に `INCR` しても数え漏れない。`Mutex` の `synchronize` を調べて使う

`nc` で一通り試せたら、`INCR` のロックを外して実験します。値を読む処理と書き戻す処理の間に `sleep 0.001` を入れ、次の 3-4 にある同時加算のテストを動かしてください。結果が 1000 にならない理由を説明できますか。

**使い方のまとめ**

- `lock = Mutex.new` を 1 つ用意し、`lock.synchronize { … }` で囲む：`{ }` の中に入れるのは、一度に 1 つのスレッドだけになる。`{ }` の値は、そのまま返ってくる
- `socket.gets(chomp: true)`：1 行読み、最後の改行を取る。相手が切断したら `nil`
- `"SET greeting hello world".split(" ", 3)` → `["SET", "greeting", "hello world"]`：3 つまでに分ける
- `{ "a" => "1" }.key?("a")` → `true`：そのキーがあるか
- `{ "a" => "1" }.fetch("b", "0")` → `"0"`：取り出す。なければ、代わりの値を返す
- `{ "a" => "1" }.delete("a")` → `"1"`：消して、その値を返す。なければ `nil`
- `if __FILE__ == $PROGRAM_NAME` … `end`：このファイルを直接動かしたときだけ実行する。テストから読み込んだときは動かない

命令ごとに分けるときは、配列の形で比べる `case` と `in` が使えます。`String` は「文字列なら何でも」という意味です。

```ruby
# 足りない分の変数は、nil になる
command, key, value = "GET greeting".split(" ", 3)

case [command, key, value]
in ["SET", String, String] then puts "SET のとき"
in ["GET", String, nil] then puts "GET のとき"
else puts "そのほか"
end
```

### 3-4 ★★ クライアントを作る

3-3 のサーバーを使う `KvsClient` を `ch03/kvs_client.rb` に書いてください。接続と読み書きに制限時間を付け、失敗したら `KvsClient::Error` を投げます。次のテストが、3-3 と 3-4 の合格判定です。

```ruby
# ch03/kvs_test.rb
require "minitest/autorun"
require_relative "kvs_server"
require_relative "kvs_client"

class KvsTest < Minitest::Test
  def setup
    server = KvsServer.new(0)
    @thread = Thread.new { server.run }
    @port = server.port
    @client = KvsClient.new(port: @port)
  end

  def teardown
    @client.close
    @thread.kill
  end

  def test_保存して取り出す
    @client.set("name", "Taro Yamada")
    assert_equal "Taro Yamada", @client.get("name")
  end

  def test_ないキーはnilになる
    assert_nil @client.get("nothing")
  end

  def test_削除する
    @client.set("a", "1")
    @client.delete("a")
    assert_nil @client.get("a")
  end

  def test_知らない命令はエラーになる
    raw = TCPSocket.new("127.0.0.1", @port)
    raw.puts "HELLO"
    assert_equal "ERROR unknown command\n", raw.gets
  ensure
    raw.close
  end

  def test_別の接続からも同じ値が見える
    other = KvsClient.new(port: @port)
    @client.set("shared", "yes")
    assert_equal "yes", other.get("shared")
  ensure
    other.close
  end

  def test_同時に加算しても数え漏れない
    threads = 10.times.map do
      Thread.new do
        client = KvsClient.new(port: @port)
        100.times { client.increment("count") }
        client.close
      end
    end
    threads.each(&:join)
    assert_equal "1000", @client.get("count")
  end

  def test_値に改行は入れられない
    assert_raises(ArgumentError) { @client.set("a", "1\nDEL b") }
  end
end
```

最後のテストは、なぜ必要なのでしょうか。`"1\nDEL b"` をそのまま送ると何が起きるか、考えてから試してください。

**使い方のまとめ**

- `class Error < StandardError; end`：`KvsClient` の中に書くと、`KvsClient::Error` という例外ができる。投げるときは `raise Error, "説明"`
- `rescue SystemCallError, SocketError => error`：並べたどれかの例外を受け取る。`Errno::…` は、どれも `SystemCallError` の仲間。`error.message` で説明を読める
- `def request(*parts)`：引数をいくつでも受け取り、配列にまとめる
- `"VALUE 3".delete_prefix("VALUE ")` → `"3"`：先頭の決まった文字を取り除く
- `"ERROR unknown command".start_with?("ERROR")` → `true`：その文字で始まるか
- `"1\nDEL b".match?(/[\r\n]/)` → `true`：正規表現に合う所があるか。`/[\r\n]/` は改行、`/\s/` は空白と改行

### 3-5 ★★★ NWConnection で繋ぐ

iOS アプリでも使う Network.framework の `NWConnection` で、ミニ Redis に繋いでください。アプリは作らず、`ch03/tap.swift` に書いて、ターミナルで動かします。

```swift
// ch03/tap.swift
import Foundation
import Network

final class TapCounter: @unchecked Sendable {
    // ここに start() と tap() を書く
}

let counter = TapCounter()
counter.start()
while readLine() != nil {                // Enter を押すたびに 1 回
    counter.tap()
}
Thread.sleep(forTimeInterval: 1)         // 最後の返事が届くのを待つ
```

`start()` で接続して受信を始め、`tap()` で `INCR taps` を送ります。返ってきた行は、`返事: VALUE 1` のように、1 行ずつ `返事:` を付けて表示してください。

- `readLine()` で待っているあいだ、メインスレッドは止まっています。`connection.start(queue:)` には、`.main` ではなく、自分で作った `DispatchQueue` を渡します。
- `receive` が返すデータは、1 行ちょうどとは限りません。

ミニ Redis を `ruby ch03/kvs_server.rb` で起動し、別のターミナルで `swift ch03/tap.swift` を動かして、Enter を何度か押します。終えるときは Ctrl+D です。次のように 3 回分を続けて送り、3 行とも `返事:` で始まれば成功です。届き方は毎回変わるので、何度か試してください。

```bash
printf '\n\n\n' | swift ch03/tap.swift
```

**使い方のまとめ**

`NWConnection` は、作る、始める、送る、受け取る、の順に使います。

```swift
let queue = DispatchQueue(label: "example")

// 相手を決める。まだつながらない
let connection = NWConnection(host: "127.0.0.1", port: 4483,
                              using: .tcp)

// つなぎ始める。結果は、渡した queue の上で届く
connection.start(queue: queue)

// 送る。{ } は、送る処理が済むと呼ばれる
let message = Data("GET a\n".utf8)
connection.send(content: message,
                completion: .contentProcessed { error in
    if let error { print("送れませんでした:", error) }
})

// 受け取る。1 バイト以上届くと、{ } が 1 回だけ呼ばれる
connection.receive(minimumIncompleteLength: 1, maximumLength: 4096) {
    data, _, isComplete, error in
    if let data { print(data.count, "バイト届いた") }
    if isComplete { print("相手が切断した") }
}
```

- `receive` は、1 回呼ぶと 1 回分しか受け取らない。続けて受け取るには、`{ }` の中でもう一度呼ぶ
- `buffer.append(data)`：`Data` の後ろに足す
- `buffer.firstIndex(of: UInt8(ascii: "\n"))`：はじめの改行の位置。なければ `nil`
- `String(decoding: buffer[..<end], as: UTF8.self)`：`end` の手前までを文字列にする
- `buffer.removeSubrange(...end)`：先頭から `end` までを取り除く

---

[前へ：第2章 IP](ch02-ip.md) ｜ [目次](../README.md) ｜ [次へ：第4章 DNS](ch04-dns.md)
