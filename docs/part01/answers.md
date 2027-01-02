# 第 0 部・第 1 部　解答と解説

先に自分の答えを書いてから読んでください。コードの解答は一例です。動きが仕様どおりなら、書き方が違っていても正解です。

Swift のコードは例です。実行して確かめたものではないので、動かないときは手元の Xcode に合わせて直してください。

## 第 0 章

### 0-1 の解答

`ruby-learning` の中では、mise が `mise.toml` を読んで `PATH` を切り替えます。だから `which ruby` は、mise が入れた Ruby を指します。ホームディレクトリには `mise.toml` がないので、macOS に最初から入っている `/usr/bin/ruby` に戻ります。

### 0-2 の解答

| 式 | 結果 | 理由 |
| --- | --- | --- |
| `0 ? "真" : "偽"` | `"真"` | 偽になるのは `nil` と `false` だけ |
| `"" ? "真" : "偽"` | `"真"` | 同じ理由。条件に文字列を直接書いたという警告も出る |
| `"12abc".to_i` | `12` | 読めるところまで読む |
| `"abc".to_i` | `0` | 読めなければ 0 |
| `Integer("12abc")` | `ArgumentError` | 全体が数値でなければ例外 |
| `nil.to_a` | `[]` | `nil` は空の配列になる |
| `{ port: 443 }["port"]` | `nil` | キーは文字列ではなく、シンボルの `:port` |

利用者が送ってきた値には `Integer()` を使います。`to_i` は、壊れた入力を黙って 12 や 0 に変えてしまうからです。例外にしたくなければ `Integer(text, exception: false)` と書きます。読めないときに `nil` が返るので、Swift の `Int("12abc")` と同じ感覚で使えます。

### 0-3 の解答

```ruby
# ch00/log_summary.rb
Entry = Struct.new(:time, :verb, :path, :status, :ms)

entries = File.readlines("#{__dir__}/access.log", chomp: true).map do |line|
  time, verb, path, status, ms = line.split(" ")
  Entry.new(time, verb, path, Integer(status), Integer(ms))
end

puts "件数: #{entries.size}"

entries.map(&:status).tally.sort.each do |status, count|
  puts "#{status}: #{count}"
end

slowest = entries.max_by(&:ms)
puts "最も遅い: #{slowest.verb} #{slowest.path} #{slowest.ms}ms"
```

`tally` は、値ごとの件数を Hash にします。`&:status` は `{ |entry| entry.status }` の省略で、Swift のキーパス `\.status` にあたります。`Struct` で名前を付けておくと、`line[3]` のような番号だらけのコードを避けられます。

## 第 1 章

### 1-1 の解答

次のように書けていれば十分です。

1. **名前解決。** `api.example.com` という名前から、サーバーの住所（IP アドレス）を調べる。
2. **TCP。** その住所のサーバーと、順番どおりに漏れなく話せる通り道を作る。
3. **TLS。** 相手が本物かを証明書で確かめ、盗み見されないように暗号の鍵を決める。
4. **HTTP。** 「一覧をください」と頼む。
5. **データベース。** サーバーは保管場所から一覧を取り出し、返事を作る。
6. アプリは受け取ったデータを読み取り、画面に並べる。

2 回目からは開いたままの通り道を使うので、1〜3 を省けます。

### 1-2 の解答

1. サイトによって違います。TCP と TLS が長ければ、サーバーが遠いと考えられます。最初の応答だけが長ければ、サーバー側の処理に時間がかかっています。
2. 短くなりやすいのは名前解決です。答えがキャッシュに残るからです。TCP と TLS は短くなりません。`curl` は毎回新しく起動するので、前の接続を使い回せないからです。

### 1-3 の解答

| コマンド | 終了コード | 失敗した段階 |
| --- | --- | --- |
| `no-such-host.invalid` | 6 | 名前解決 |
| `127.0.0.1:59999` | 7 | TCP 接続。誰も待ち受けていない |
| `expired.badssl.com` | 60 | TLS。証明書の期限切れ |
| `no-such-page` | 0（表示は 404） | HTTP。通信としては成功している |

4 つ目が落とし穴です。`curl` は、404 が返っても成功として終わります。スクリプトで失敗として扱いたいときは `--fail` を付けます。

### 1-4 の解答

```swift
// ch01/metrics.swift
import Foundation

final class MetricsLogger: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask,
                    didFinishCollecting metrics: URLSessionTaskMetrics) {
        for metric in metrics.transactionMetrics {
            print(metric.networkProtocolName ?? "不明", "接続の再利用:", metric.isReusedConnection)
            show("名前解決", metric.domainLookupStartDate, metric.domainLookupEndDate)
            show("TCP 接続", metric.connectStartDate, metric.secureConnectionStartDate ?? metric.connectEndDate)
            show("TLS", metric.secureConnectionStartDate, metric.secureConnectionEndDate)
            show("最初の応答", metric.requestStartDate, metric.responseStartDate)
            show("残りを受信", metric.responseStartDate, metric.responseEndDate)
        }
    }

    private func show(_ name: String, _ start: Date?, _ end: Date?) {
        guard let start, let end else {
            print(name, "省略")
            return
        }
        print(name, String(format: "%.0f ミリ秒", end.timeIntervalSince(start) * 1000))
    }
}

let url = URL(string: "https://example.com/")!
// 手元のキャッシュから返ると通信が起きないので、使わないように指定する
let request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData)
let logger = MetricsLogger()

for count in 1...2 {
    print("--- \(count) 回目 ---")
    _ = try await URLSession.shared.data(for: request, delegate: logger)
}
```

2 回目は `isReusedConnection` が `true` になり、名前解決・TCP 接続・TLS が省略されます。`networkProtocolName` に出る `h2` や `h3` の意味は、第 7 章で学びます。

`curl` でも同じことを確かめられます。URL を 2 つ並べると、2 回目の TCP 接続と TLS 完了が 0 になります。

```bash
curl -w "@ch01/timing.txt" -o /dev/null -o /dev/null -s https://example.com/ https://example.com/
```

### 1-5 の解答

1. **TCP 接続。** -1001 は返事が来なかったという意味です。携帯回線では繋がるので、社内のファイアウォールやプロキシが止めていないかを調べます。
2. **TLS。** 全員に同時に起きたので、端末ではなくサーバーの証明書の期限切れを疑います。
3. **名前解決。** 検証環境のホスト名の打ち間違いと、DNS の登録漏れを調べます。VPN の中でしか引けない名前のこともあります。
4. **TCP 接続。** 断られているので、サーバーが起動しているか、ポート番号が合っているかを見ます。実機なら、`localhost` が実機自身を指していないかも確かめます。
5. **HTTP の中身。** 通信は成功しています。本文を表示し、デコードの失敗や古いキャッシュを疑います。

## 第 2 章

### 2-1 の解答

| 範囲 | 最初 | 最後 | 個数 |
| --- | --- | --- | --- |
| 10.1.2.0/26 | 10.1.2.0 | 10.1.2.63 | 64 |
| 172.16.5.128/25 | 172.16.5.128 | 172.16.5.255 | 128 |
| 192.168.0.0/22 | 192.168.0.0 | 192.168.3.255 | 1,024 |
| 203.0.113.8/30 | 203.0.113.8 | 203.0.113.11 | 4 |

個数は、2 の（32 − `/` の後ろの数）乗です。10.1.2.70 は、1 の範囲に入りません。1 は 63 で終わり、70 は次の範囲（64〜127）のアドレスです。

### 2-2 の解答

次の 3 つが描けていれば正解です。

- iPhone と Mac は、同じ範囲のプライベートアドレスを 1 つずつ持つ
- ルーターは、家の中側と外側に 1 つずつアドレスを持つ。NAT はここで働く
- 外から見えるのは、`checkip.amazonaws.com` が返した 1 つだけ

### 2-3 の解答

1. iPhone の、家の中でのプライベートアドレスです。同じ Wi-Fi の中の通信は、NAT を通りません。
2. Safari からは繋がりません。`127.0.0.1` で待ち受けると、Mac 自身からの接続しか受け付けないからです。

`0.0.0.0` にしても繋がらないときは、macOS のファイアウォールで Ruby への接続を許可したかを確かめます。iPhone がゲスト用の Wi-Fi に繋がっていることもあります。

### 2-4 の解答

```ruby
# ch02/cidr.rb
class Cidr
  FULL = 0xffffffff                              # 32 ビットすべて 1

  attr_reader :network, :prefix

  def self.parse(text)
    address, prefix = text.split("/")
    new(address, Integer(prefix, 10))
  end

  # "192.168.1.10" を 32 ビットの整数にする
  def self.to_int(address)
    octets = address.split(".").map { |part| Integer(part, 10) }
    unless octets.size == 4 && octets.all? { |octet| octet.between?(0, 255) }
      raise ArgumentError, "IPv4 アドレスではありません: #{address}"
    end

    octets.reduce(0) { |sum, octet| (sum << 8) | octet }
  end

  # 32 ビットの整数を "192.168.1.10" の形に戻す
  def self.to_address(int)
    [24, 16, 8, 0].map { |shift| (int >> shift) & 0xff }.join(".")
  end

  def initialize(address, prefix)
    raise ArgumentError, "/0 から /32 で指定してください" unless prefix.between?(0, 32)

    @prefix = prefix
    @network = self.class.to_int(address) & mask
  end

  def mask = (FULL << (32 - prefix)) & FULL
  def size = 2**(32 - prefix)
  def first = self.class.to_address(network)
  def last = self.class.to_address(network + size - 1)
  def include?(address) = (self.class.to_int(address) & mask) == network
end
```

- `mask` は、先頭の `prefix` 個のビットだけが 1 の数です。アドレスと `&` を取ると、範囲の先頭が残ります。
- Ruby の整数は桁あふれしません。左にずらしたあと、`& FULL` で 32 ビットに切りそろえます。
- `Integer(part, 10)` の 10 は、10 進数として読む指定です。付けないと、`010` が 8 進数の 8 になります。

### 2-5 の解答

```ruby
# ch02/allowlist.rb
require_relative "cidr"

ALLOWED = ["203.0.113.0/24", "198.51.100.7/32"].map { |text| Cidr.parse(text) }

def allowed?(address)
  ALLOWED.any? { |cidr| cidr.include?(address) }
end

%w[203.0.113.200 198.51.100.7 198.51.100.8].each do |address|
  puts "#{address}: #{allowed?(address) ? "許可" : "拒否"}"
end
```

ログインの代わりにならない理由は 3 つあります。

- 1 つのアドレスを、NAT の内側の全員が共有している
- アドレスは変わる。本人が締め出され、別の人に割り当てられることもある
- 分かるのは「どこから来たか」で、「誰か」ではない

管理画面を会社からだけ開けるようにするなど、ログインに重ねる補助として使います。

## 第 3 章

### 3-1 の解答

```text
ruby  127.0.0.1:4481 (LISTEN)                         待ち受け用
ruby  127.0.0.1:4481->127.0.0.1:56116 (ESTABLISHED)   1 人目との会話用（サーバー側）
nc    127.0.0.1:56116->127.0.0.1:4481 (ESTABLISHED)   1 人目のクライアント側
ruby  127.0.0.1:4481->127.0.0.1:56120 (ESTABLISHED)   2 人目との会話用（サーバー側）
nc    127.0.0.1:56120->127.0.0.1:4481 (ESTABLISHED)   2 人目のクライアント側
```

接続 1 本が、両端から 1 行ずつ見えます。`nc` を片方終了すると、その接続の 2 行が消え、待ち受け用の行は残ります。

### 3-2 の解答

1. 接続は、両端の IP アドレスとポートの 4 つの組で区別されるからです。サーバー側が同じ 443 番でも、クライアントのアドレスかポートが違えば別の接続になります。
2. OS が、接続ごとに違うポートをクライアント側に割り当てるからです。

### 3-3 の解答

```ruby
# ch03/kvs_server.rb
require "socket"

class KvsServer
  MAX_LINE = 4096                              # 1 行の長さの上限（バイト）

  def initialize(port)
    @server = TCPServer.new("127.0.0.1", port)
    @store = {}
    @lock = Mutex.new
  end

  def port = @server.addr[1]

  def run
    loop do
      Thread.new(@server.accept) { |socket| handle(socket) }
    end
  end

  private

  def handle(socket)
    while (line = socket.gets("\n", MAX_LINE, chomp: true))
      reply = execute(line)
      socket.puts reply
      break if reply == "BYE"
    end
  rescue Errno::ECONNRESET, Errno::EPIPE
    # 相手が突然切断した。このスレッドを終えるだけでよい
  ensure
    socket.close
  end

  def execute(line)
    command, key, value = line.split(" ", 3)
    @lock.synchronize do
      case [command, key, value]
      in ["SET", String, String] then set(key, value)
      in ["GET", String, nil]    then get(key)
      in ["DEL", String, nil]    then @store.delete(key) ? "OK" : "NOT_FOUND"
      in ["INCR", String, nil]   then increment(key)
      in ["QUIT", nil, nil]      then "BYE"
      else "ERROR unknown command"
      end
    end
  end

  def set(key, value)
    @store[key] = value
    "OK"
  end

  def get(key)
    @store.key?(key) ? "VALUE #{@store[key]}" : "NOT_FOUND"
  end

  def increment(key)
    number = Integer(@store.fetch(key, "0"), 10) + 1
    @store[key] = number.to_s
    "VALUE #{number}"
  rescue ArgumentError
    "ERROR not an integer"
  end
end

if __FILE__ == $PROGRAM_NAME
  puts "127.0.0.1:4483 で待ち受け中"
  KvsServer.new(4483).run
end
```

`INCR` は「読む、1 足す、書き戻す」の 3 段階です。途中に別のスレッドが割り込むと、2 本が同じ値を読み、同じ値を書きます。2 回足したのに、1 しか増えません。

手元の実験では、ロックを外して `sleep 0.001` を入れると、1000 になるはずの値が 113 でした。`sleep` がなければ、ロックなしでも 1000 になりました。割り込みがたまたま起きなかっただけです。テストに 1 度合格しても、並行処理が正しいとは言えません。

データを触る前に必ずロックを取り、終わるまで離さないのが基本です。本物の Redis は、命令を 1 本のスレッドで順番に実行して、この問題を避けています。

### 3-4 の解答

```ruby
# ch03/kvs_client.rb
require "socket"

class KvsClient
  class Error < StandardError; end

  def initialize(host: "127.0.0.1", port: 4483, timeout: 2)
    @socket = TCPSocket.new(host, port, connect_timeout: timeout)
    @socket.timeout = timeout                  # 読み書きの制限時間
  rescue SystemCallError, IOError, SocketError => error
    raise Error, "接続できません: #{error.message}"
  end

  def set(key, value) = request("SET", key, value)
  def delete(key) = request("DEL", key)
  def increment(key) = Integer(request("INCR", key).delete_prefix("VALUE "), 10)

  def get(key)
    reply = request("GET", key)
    reply == "NOT_FOUND" ? nil : reply.delete_prefix("VALUE ")
  end

  def close = @socket.close

  private

  def request(*parts)
    if parts.any? { |part| part.to_s.match?(/[\r\n]/) } || parts[1].to_s.match?(/\s/)
      raise ArgumentError, "キーに空白、キーと値に改行は使えません"
    end

    @socket.puts parts.join(" ")
    reply = @socket.gets(chomp: true)
    raise Error, "サーバーが切断しました" if reply.nil?
    raise Error, reply if reply.start_with?("ERROR")

    reply
  rescue IO::TimeoutError
    raise Error, "応答が時間内に返りませんでした"
  rescue SystemCallError => error
    raise Error, "通信に失敗しました: #{error.message}"
  end
end
```

`"1\nDEL b"` をそのまま送ると、サーバーには `SET a 1` と `DEL b` の 2 行が届きます。値を保存しただけのつもりが、`b` まで消えます。

利用者の入力を命令の文字列に埋め込むと、別の命令を差し込まれます。SQL インジェクションも、まったく同じ構図です。

日本語の値を比べるときは注意が要ります。ソケットから読んだ文字列は、文字コードの分からないバイト列として扱われます。`force_encoding("UTF-8")` を付けてから比べてください。

### 3-5 の解答

```swift
// ch03/tap.swift
import Foundation
import Network

// buffer には queue の上でだけ触るので、ほかのスレッドとぶつからない
final class TapCounter: @unchecked Sendable {
    private let queue = DispatchQueue(label: "mini-redis")
    private let connection = NWConnection(host: "127.0.0.1", port: 4483, using: .tcp)
    private var buffer = Data()

    func start() {
        connection.start(queue: queue)
        receive()
    }

    func tap() {
        connection.send(content: Data("INCR taps\n".utf8), completion: .contentProcessed { _ in })
    }

    private func receive() {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 4096) { data, _, isComplete, error in
            if let data { self.buffer.append(data) }
            self.takeLines()
            if isComplete || error != nil {
                print("切断されました")
            } else {
                self.receive()
            }
        }
    }

    // 改行が見つかるまで、届いた分をためておく
    private func takeLines() {
        while let end = buffer.firstIndex(of: UInt8(ascii: "\n")) {
            print("返事:", String(decoding: buffer[..<end], as: UTF8.self))
            buffer.removeSubrange(...end)
        }
    }
}

let counter = TapCounter()
counter.start()
while readLine() != nil {                // Enter を押すたびに 1 回
    counter.tap()
}
Thread.sleep(forTimeInterval: 1)         // 最後の返事が届くのを待つ
```

要点は `buffer` です。`receive` が返すのは「1 行」ではなく「いま届いている分」です。半分だけのことも、2 行分のこともあります。`stream_demo.rb` で見たことが、`NWConnection` でも起きます。

アプリの画面に出すときは、`print` の代わりに、画面が見ている値を書きかえます。メインスレッドを止めないので、`start(queue: .main)` で動きます。

## 第 4 章

### 4-1 の解答

表の内容は選んだドメインによって違います。TXT は次のように読みます。

| 値の例 | 分かること |
| --- | --- |
| `v=spf1 include:_spf.google.com ~all` | Google の仕組みでメールを送っている |
| `google-site-verification=...` | Google のサービスで、ドメインの所有確認をした |
| `MS=ms...` | Microsoft 365 で、ドメインの所有確認をした |

NS からは、DNS を任せている会社が分かります。DNS の内容は誰でも読めるので、社外に見せたくない情報は書きません。

### 4-2 の解答

1. 約 5 ずつ減ります。フルリゾルバが、覚えている答えの残り時間を返すからです。0 になると権威サーバーに聞き直し、もとの値に戻ります。
2. 別々のリゾルバが、別々の時刻に答えを覚えたからです。同じ `8.8.8.8` に続けて聞いても、値が行ったり来たりすることがあります。1 つのアドレスの裏に、キャッシュを別に持つサーバーが何台もいるためです。

### 4-3 の解答

| 日時 | 作業 | 確かめること |
| --- | --- | --- |
| 今日 | 新しいサーバーを、DNS を変えずに試す（下の `curl --resolve`） | 証明書と、主な API |
| 今日 | TTL を 86400 から 300 に下げる | 権威サーバーに `dig` で聞き、300 が返る |
| 1〜2 日後 | 1 日以上待つ | どのリゾルバに聞いても、TTL が 300 以下 |
| 3 日後 10:00 | A レコードを新しいアドレスに変える | 権威サーバーが新しい値を返す |
| 10:05 から | 新旧両方のアクセスログとエラー率を見る | 古いほうへのアクセスが減っていく |
| 問題が出たら | A レコードをもとに戻す | 5 分ほどで、大半が古いサーバーに戻る |
| 1 週間後 | TTL を戻し、古いサーバーを止める | 古いほうへのアクセスがなくなっている |

```bash
# api.example.com を、このコマンドの中だけ 203.0.113.20 として扱う
curl --resolve api.example.com:443:203.0.113.20 https://api.example.com/todos
```

戻せるのは、古いサーバーを動かしたままにしているからです。切り替えの間は新旧の両方に書き込みが届くので、両方が同じデータベースを見るようにしておきます。

### 4-4 の解答

```ruby
# ch04/dns_report.rb
require "resolv"

IN = Resolv::DNS::Resource::IN

# レコードの種類ごとに、表示のしかたを決めておく
TYPES = {
  "A"    => [IN::A,    ->(r) { r.address.to_s }],
  "AAAA" => [IN::AAAA, ->(r) { r.address.to_s }],
  "MX"   => [IN::MX,   ->(r) { "#{r.preference} #{r.exchange}" }],
  "TXT"  => [IN::TXT,  ->(r) { r.strings.join }],
  "NS"   => [IN::NS,   ->(r) { r.name.to_s }]
}.freeze

def report(dns, domain)
  TYPES.each do |label, (type, formatter)|
    records = dns.getresources(domain, type)
    puts format("%-5s（なし）", label) if records.empty?
    records.each do |record|
      puts format("%-5s TTL=%-6d %s", label, record.ttl, formatter.call(record))
    end
  end
end

if __FILE__ == $PROGRAM_NAME
  Resolv::DNS.open do |dns|
    dns.timeouts = 3
    report(dns, ARGV.fetch(0, "example.com"))
  end
end
```

`->(r) { ... }` は、変数に入れられるクロージャです。違いを表にまとめたので、種類を増やすときは 1 行足すだけで済みます。`dns.timeouts` で、返事がないときに待つ時間を決めています。

### 4-5 の解答

```ruby
# ch04/mini_dig.rb
require "socket"
require "securerandom"

TYPE_A = 1
CLASS_IN = 1
RECURSION_DESIRED = 0x0100

def build_query(id, name)
  header = [id, RECURSION_DESIRED, 1, 0, 0, 0].pack("n6")
  labels = name.split(".").map { |label| [label.bytesize, label].pack("Ca*") }
  header + labels.join + "\0" + [TYPE_A, CLASS_IN].pack("n2")
end

# 名前の部分を読み飛ばし、次の位置を返す
def skip_name(data, offset)
  loop do
    length = data.getbyte(offset)
    return offset + 1 if length.zero?               # 名前の終わり
    return offset + 2 if length & 0xc0 == 0xc0      # 圧縮（別の場所を指す 2 バイト）

    offset += 1 + length
  end
end

def parse_response(data, expected_id)
  id, flags, questions, answers = data.unpack("n4")
  raise "ID が一致しません" unless id == expected_id
  raise "エラー応答です（RCODE=#{flags & 0xf}）" unless (flags & 0xf).zero?

  offset = 12                                        # ヘッダーは 12 バイト
  questions.times { offset = skip_name(data, offset) + 4 }

  answers.times.filter_map do
    offset = skip_name(data, offset)
    type, _class, ttl, length = data[offset, 10].unpack("nnNn")
    value = data[offset + 10, length]
    offset += 10 + length
    { ttl: ttl, address: value.unpack("C4").join(".") } if type == TYPE_A
  end
end

def lookup(name, server, port: 53)
  id = SecureRandom.random_number(0x10000)
  socket = UDPSocket.new
  socket.connect(server, port)
  socket.send(build_query(id, name), 0)
  raise "応答がありません" unless socket.wait_readable(3)

  parse_response(socket.recv(4096), id)
ensure
  socket&.close
end

if __FILE__ == $PROGRAM_NAME
  name = ARGV.fetch(0, "example.com")
  lookup(name, ARGV.fetch(1, "1.1.1.1")).each do |answer|
    puts "#{name}  TTL=#{answer[:ttl]}  #{answer[:address]}"
  end
end
```

- UDP は誰でも送りつけられるので、偽の応答がまざるおそれがあります。ID を乱数にし、`connect` で相手を固定して、違うものを弾きます。
- UDP には再送がありません。応答が来ない場合に備えて、`wait_readable(3)` で待ち時間を区切ります。
- 応答が大きすぎて切り詰められたとき、本物の `dig` は TCP で聞き直します。この解答は対応していません。

## 第 5 章

### 5-1 の解答

1. 200 と、いまの時刻の JSON
2. 405。ただし、必要な `Allow` ヘッダーがありません
3. 404
4. 何も返らず、サーバー側に `NoMethodError` が出ます

4 では、`HELLO` を空白で区切っても 2 語目がありません。`target` が `nil` になり、`nil.split` で失敗しました。送った側の問題なので、本来は 400 を返します。

### 5-2 の解答

|  | コード | 補足 |
| --- | --- | --- |
| 1 | 201 | `Location` に新しい URL を入れる |
| 2 | 204 | 本文は付けない |
| 3 | 400 | JSON として読めない |
| 4 | 422 | 形は正しいが、内容を受け入れられない |
| 5 | 401 | 誰だか分からない |
| 6 | 403 | あること自体を知られたくなければ 404 |
| 7 | 404 |  |
| 8 | 405 | `Allow: GET, POST` を付ける |
| 9 | 429 | `Retry-After` で待つ秒数を伝える |
| 10 | 503 | 例外を処理していなければ 500 になる |

3 と 4 をどちらも 400 にする API もあります。大事なのは、1 つの API の中でそろえることです。

### 5-3 の解答

1 行目が `304` になれば成功です。`-I` ではもともと本文が返らないので、次のコマンドで受信した量も見比べてください。

```bash
curl -s -o /dev/null -w '%{http_code} %{size_download}\n' URL
curl -s -o /dev/null -w '%{http_code} %{size_download}\n' -H 'If-None-Match: "（ETag の値）"' URL
```

2 行目は `304 0` になります。`ETag` が `W/` で始まる場合は、`W/` も含めて送ります。

### 5-4 の解答

```ruby
# ch05/todo_server.rb
require "socket"
require "json"

class TodoServer
  MAX_BODY = 64 * 1024
  STATUS_TEXT = {
    200 => "OK", 201 => "Created", 204 => "No Content",
    400 => "Bad Request", 404 => "Not Found", 405 => "Method Not Allowed",
    413 => "Content Too Large", 415 => "Unsupported Media Type",
    422 => "Unprocessable Content", 500 => "Internal Server Error"
  }.freeze

  Request = Struct.new(:verb, :path, :headers, :body)

  # 処理の途中から、エラー応答に切り替えるための例外
  class HttpError < StandardError
    attr_reader :status, :headers

    def initialize(status, message, headers = {})
      super(message)
      @status = status
      @headers = headers
    end
  end

  def initialize(port)
    @server = TCPServer.new("127.0.0.1", port)
    @todos = {}
    @last_id = 0
    @lock = Mutex.new
  end

  def port = @server.addr[1]

  def run
    loop { Thread.new(@server.accept) { |socket| handle(socket) } }
  end

  private

  def handle(socket)
    status, data, headers = respond(socket)
    write_response(socket, status, data, headers || {})
  rescue SystemCallError
    # 相手が先に切断した
  ensure
    socket.close
  end

  def respond(socket)
    request = read_request(socket)
    @lock.synchronize { route(request) }
  rescue HttpError => error
    [error.status, { error: error.message }, error.headers]
  rescue StandardError => error
    warn error.full_message                            # 詳細はサーバーのログに残す
    [500, { error: "サーバーでエラーが起きました" }]   # 利用者には詳細を見せない
  end

  def read_request(socket)
    verb, target, version = socket.gets.to_s.split(" ")
    raise HttpError.new(400, "リクエスト行が不正です") unless version&.start_with?("HTTP/1.")

    headers = {}
    while (line = socket.gets&.chomp) && !line.empty?
      name, value = line.split(":", 2)
      raise HttpError.new(400, "ヘッダーが不正です") if value.nil?

      headers[name.downcase] = value.strip
    end

    length = Integer(headers.fetch("content-length", "0"), 10, exception: false)
    raise HttpError.new(400, "Content-Length が不正です") if length.nil? || length.negative?
    raise HttpError.new(413, "本文が大きすぎます") if length > MAX_BODY

    Request.new(verb, target.split("?").first, headers, socket.read(length))
  end

  def route(request)
    case [request.verb, request.path]
    in ["GET", "/todos"]
      [200, @todos.values]
    in ["POST", "/todos"]
      todo = create(parse_json(request))
      [201, todo, { "Location" => "/todos/#{todo[:id]}" }]
    in [_, "/todos"]
      raise HttpError.new(405, "使えないメソッドです", "Allow" => "GET, POST")
    in [_, %r{\A/todos/(\d+)\z}]
      route_item(request, $1.to_i)
    else
      raise HttpError.new(404, "見つかりません")
    end
  end

  def route_item(request, id)
    todo = @todos[id]
    raise HttpError.new(404, "見つかりません") if todo.nil?

    case request.verb
    when "GET"
      [200, todo]
    when "PATCH"
      [200, update(todo, parse_json(request))]
    when "DELETE"
      @todos.delete(id)
      [204, nil]
    else
      raise HttpError.new(405, "使えないメソッドです", "Allow" => "GET, PATCH, DELETE")
    end
  end

  def parse_json(request)
    unless request.headers["content-type"].to_s.start_with?("application/json")
      raise HttpError.new(415, "Content-Type は application/json にしてください")
    end

    data = JSON.parse(request.body)
    raise HttpError.new(422, "オブジェクトを送ってください") unless data.is_a?(Hash)

    data
  rescue JSON::ParserError
    raise HttpError.new(400, "JSON として読めません")
  end

  def create(data)
    @last_id += 1
    @todos[@last_id] = { id: @last_id, title: valid_title(data["title"]), done: false }
  end

  # 検査に全部通ってから、まとめて反映する
  def update(todo, data)
    changes = {}
    changes[:title] = valid_title(data["title"]) if data.key?("title")
    changes[:done] = valid_done(data["done"]) if data.key?("done")
    todo.merge!(changes)
  end

  def valid_title(title)
    return title if title.is_a?(String) && title.length.between?(1, 100)

    raise HttpError.new(422, "title は 1〜100 文字の文字列にしてください")
  end

  def valid_done(done)
    return done if [true, false].include?(done)

    raise HttpError.new(422, "done は true か false にしてください")
  end

  def write_response(socket, status, data, headers)
    body = data.nil? ? "" : JSON.generate(data)
    socket.write "HTTP/1.1 #{status} #{STATUS_TEXT.fetch(status)}\r\n"
    headers.each { |name, value| socket.write "#{name}: #{value}\r\n" }
    unless status == 204                               # 204 は本文を持たない
      socket.write "Content-Type: application/json; charset=utf-8\r\n"
      socket.write "Content-Length: #{body.bytesize}\r\n"
    end
    socket.write "Connection: close\r\n\r\n"
    socket.write body
  end
end

if __FILE__ == $PROGRAM_NAME
  puts "http://127.0.0.1:8080/todos で待ち受け中"
  TodoServer.new(8080).run
end
```

- 失敗はすべて `HttpError` として投げ、`respond` の 1 か所で応答に変えています。どこで失敗しても、形がそろいます。
- ロックを取るのは、リクエストを読み終えてからです。通信の遅い相手がいても、ほかの人を待たせません。
- `update` は、検査に全部通ってから反映します。1 つずつ書き換えると、途中で失敗したときに半分だけ変わった状態が残ります。
- 500 の詳細は、利用者には返しません。内部の構造が、攻撃の手がかりになるからです。

### 5-5 の解答

```ruby
# ch05/http_client.rb
require "socket"
require "uri"

class HttpClient
  class Error < StandardError; end
  Response = Struct.new(:status, :headers, :body)

  def initialize(timeout: 5)
    @timeout = timeout
  end

  def get(url)
    uri = URI.parse(url)
    raise ArgumentError, "http:// の URL だけに対応しています" unless uri.scheme == "http"

    socket = TCPSocket.new(uri.hostname, uri.port, connect_timeout: @timeout)
    socket.timeout = @timeout
    socket.write "GET #{uri.request_uri} HTTP/1.1\r\n"
    socket.write "Host: #{uri.host}:#{uri.port}\r\n"
    socket.write "Connection: close\r\n\r\n"
    read_response(socket)
  ensure
    socket&.close
  end

  private

  def read_response(socket)
    status_line = socket.gets(chomp: true) or raise Error, "応答がありません"
    _version, status, _reason = status_line.split(" ", 3)
    headers = {}
    while (line = socket.gets(chomp: true)) && !line.empty?
      name, value = line.split(":", 2)
      headers[name.downcase] = value.strip
    end
    Response.new(status.to_i, headers, read_body(socket, headers).force_encoding("UTF-8"))
  end

  # 本文の終わりを知る方法は 3 通りある
  def read_body(socket, headers)
    if headers["transfer-encoding"].to_s.downcase == "chunked"
      read_chunks(socket)
    elsif headers.key?("content-length")
      read_exactly(socket, headers["content-length"].to_i)
    else
      socket.read                                  # 切断されるまで読む
    end
  end

  def read_chunks(socket)
    body = "".b
    loop do
      line = socket.gets(chomp: true) or raise Error, "本文が途中で切れました"
      size = line.to_i(16)                         # サイズは 16 進数
      break if size.zero?

      body << read_exactly(socket, size)
      socket.gets                                  # チャンクの後ろの改行を読み捨てる
    end
    body
  end

  # 決まった長さを読む。足りなければ、途中で切断されたと分かる
  def read_exactly(socket, length)
    data = socket.read(length).to_s
    raise Error, "本文が途中で切れました" if data.bytesize < length

    data
  end
end

if __FILE__ == $PROGRAM_NAME
  response = HttpClient.new.get(ARGV.fetch(0))
  puts response.status
  response.headers.each { |name, value| puts "#{name}: #{value}" }
  puts
  puts response.body
end
```

`read_exactly` が、先に長さを伝える方式の利点です。届くはずの量が分かるので、途中で切れたことに気づけます。切断まで読む方式では、半分の本文を全部だと思い込んでしまいます。

### 5-6 の解答

```swift
// ch05/todo_client.swift
import Foundation

struct Todo: Codable, Identifiable {
    let id: Int
    let title: String
    let done: Bool
}

struct TodoAPI {
    struct Failure: LocalizedError {
        let status: Int
        let message: String
        var errorDescription: String? { "\(message)（\(status)）" }
    }

    private let base = URL(string: "http://localhost:8080")!

    func list() async throws -> [Todo] {
        try await send(URLRequest(url: base.appending(path: "todos")), expecting: 200)
    }

    func create(title: String) async throws -> Todo {
        var request = URLRequest(url: base.appending(path: "todos"))
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode(["title": title])
        return try await send(request, expecting: 201)
    }

    private func send<T: Decodable>(_ request: URLRequest, expecting expected: Int) async throws -> T {
        let (data, response) = try await URLSession.shared.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        guard status == expected else {                // 404 や 422 は、自分で失敗に変える
            let body = try? JSONDecoder().decode([String: String].self, from: data)
            throw Failure(status: status, message: body?["error"] ?? "不明なエラー")
        }
        return try JSONDecoder().decode(T.self, from: data)
    }
}

let api = TodoAPI()
do {
    // 文字を渡したときは、それをタイトルにして追加する
    if CommandLine.arguments.count > 1 {
        let todo = try await api.create(title: CommandLine.arguments[1])
        print("追加:", todo.title)
    }
    for todo in try await api.list() {
        print(todo.id, todo.done ? "済" : "未", todo.title)
    }
} catch {
    print("失敗:", error.localizedDescription)
}
```

`URLSession` は、404 や 422 が返っても失敗にしません。`send` でステータスを確かめ、サーバーが返した理由を `Failure` に入れています。失敗の形をサーバー側でそろえておくと、アプリ側の処理が 1 か所で済みます。

`TodoAPI` は、そのままアプリに入れて使えます。

### 5-7 の解答

`http_server.rb` から変えるのは 2 か所だけです。`write_response` に引数を増やし、`Connection` の値を切り替えます。

```ruby
def write_response(socket, status, data, keep_alive)
  body = JSON.generate(data)
  socket.write "HTTP/1.1 #{status} #{STATUS_TEXT.fetch(status)}\r\n"
  socket.write "Content-Type: application/json; charset=utf-8\r\n"
  socket.write "Content-Length: #{body.bytesize}\r\n"       # 文字数ではなくバイト数
  socket.write "Connection: #{keep_alive ? "keep-alive" : "close"}\r\n"
  socket.write "\r\n"
  socket.write body
end
```

接続を扱うスレッドは、切断するまで繰り返す形にします。

```ruby
loop do
  Thread.new(server.accept) do |socket|
    socket.timeout = 5                                   # 次のリクエストを待つ上限（秒）

    while (request = read_request(socket))
      keep_alive = request[:headers]["connection"].to_s.downcase != "close"
      status, data = route(request)
      write_response(socket, status, data, keep_alive)
      break unless keep_alive
    end
  rescue IO::TimeoutError, SystemCallError
    # 待ち時間切れ、または相手の切断
  ensure
    socket.close
  end
end
```

接続を使い回すと、`Content-Length` の正しさがいっそう大事になります。1 バイトでもずれると、次のメッセージの先頭と混ざるからです。

## 第 6 章

### 6-1 の解答

残り日数は、`notAfter` から今日を引いて求めます。2026 年 3 月 15 日から後に発行されたものなら、有効期間は 200 日以下のはずです。それより前に発行された、もっと長いものが残っていることもあります。

### 6-2 の解答

> 鍵マークは、途中の誰かが会話を盗み見たり書き換えたりできないことを示しています。アドレス欄に書かれた名前の持ち主と話していることも確かです。ただし、その持ち主が正直かどうかや、受け取った情報を大切に扱うかどうかは保証しません。

だから、鍵マークより先に、アドレス欄の名前が正しいかを見ます。Chrome は 2023 年に、[同じ誤解を避けるために](https://blog.chromium.org/2023/05/an-update-on-lock-icon.html)鍵マークを別のアイコンに変えました。

### 6-3 の解答

| URL | エラー文の例 | 止まった項目 |
| --- | --- | --- |
| `expired` | `certificate has expired` | 3（有効期間） |
| `wrong.host` | `no alternative certificate subject name matches` | 2（名前） |
| `self-signed` | `self-signed certificate` | 1（信頼するルートに行き着かない） |

どれも通信路は壊れていません。相手が本物だと確かめられないので、クライアントが自分から切っています。

### 6-4 の解答

```ruby
# ch06/cert_check.rb
require "socket"
require "openssl"

WARN_DAYS = 14

def fetch_certificate(host, port)
  context = OpenSSL::SSL::SSLContext.new
  context.set_params                          # 証明書とホスト名を検証する既定値を使う

  tcp = TCPSocket.new(host, port, connect_timeout: 5)
  tls = OpenSSL::SSL::SSLSocket.new(tcp, context)
  tls.hostname = host                         # SNI。検証するホスト名にもなる
  tls.connect
  tls.peer_cert
ensure
  tcp&.close
end

def check(target)
  host, port = target.split(":")
  cert = fetch_certificate(host, (port || 443).to_i)
  days = ((cert.not_after - Time.now) / (24 * 60 * 60)).floor
  puts "#{days < WARN_DAYS ? "注意" : "正常"}  #{target}  残り #{days} 日（#{cert.not_after.getlocal.strftime("%Y-%m-%d")} まで）"
  days >= WARN_DAYS
rescue OpenSSL::SSL::SSLError, SystemCallError, IOError, SocketError => error
  puts "失敗  #{target}  #{error.message}"
  false
end

abort "使い方: ruby ch06/cert_check.rb ホスト名..." if ARGV.empty?
exit ARGV.map { |target| check(target) }.all?   # 1 つでも問題があれば終了コード 1
```

- 期限切れの証明書は、検証で止まるので「失敗」になります。利用者から見れば繋がらない状態なので、これで正しい判定です。
- 14 日前に知らせるのは、自動更新が失敗していた場合に、人が直す時間を残すためです。
- 毎日 1 回動かし、終了コードが 0 以外なら通知するようにすれば、期限の監視になります。

### 6-5 の解答

```ruby
# ch06/https_todo_server.rb
require "openssl"
require_relative "../ch05/todo_server"

class HttpsTodoServer < TodoServer
  def initialize(port, certificate:, key:)
    super(port)
    @context = OpenSSL::SSL::SSLContext.new
    @context.min_version = OpenSSL::SSL::TLS1_2_VERSION
    @context.add_certificate(certificate, key)
  end

  private

  # TCP の接続を TLS で包んでから、もとの処理に渡す
  def handle(tcp)
    tls = OpenSSL::SSL::SSLSocket.new(tcp, @context)
    tls.sync_close = true                     # TLS を閉じたら TCP も閉じる
    tls.accept
    super(tls)
  rescue OpenSSL::SSL::SSLError, SystemCallError => error
    warn "TLS の通信に失敗: #{error.message}"
    tcp.close
  end
end

if __FILE__ == $PROGRAM_NAME
  certs = "#{__dir__}/certs"
  puts "https://localhost:8443/todos で待ち受け中"
  HttpsTodoServer.new(
    8443,
    certificate: OpenSSL::X509::Certificate.new(File.read("#{certs}/server.pem")),
    key: OpenSSL::PKey.read(File.read("#{certs}/server.key.pem"))
  ).run
end
```

```bash
curl --cacert ch06/certs/ca.pem https://localhost:8443/todos
```

リクエストの読み方も、振り分けも、レスポンスの書き方も、1 行も変えていません。TLS の層が、暗号化された通信を普通のバイトの列に見せてくれるからです。下の層を差し替えても、上の層は変わりません。第 1 章で見た「層に分ける利点」が、ここで効いています。

### 6-6 の解答

`make_certs.rb` の最後に、次の部分を加えます。

```ruby
# ③ クライアント証明書（演習 6-6 で追加）
client_key = new_key
client = build_certificate(
  name: "batch-server-01", key: client_key, issuer: ca, issuer_key: ca_key, days: 7, usage: "clientAuth"
)
save("client", client, client_key)
```

サーバーは、証明書を出すように求め、自分の認証局の署名かどうかを確かめます。

```ruby
# ch06/mtls_server.rb
require "socket"
require "openssl"

certs = "#{__dir__}/certs"
context = OpenSSL::SSL::SSLContext.new
context.min_version = OpenSSL::SSL::TLS1_2_VERSION
context.add_certificate(
  OpenSSL::X509::Certificate.new(File.read("#{certs}/server.pem")),
  OpenSSL::PKey.read(File.read("#{certs}/server.key.pem"))
)

# サーバー側からも、相手の証明書を求めて検証する
context.ca_file = "#{certs}/ca.pem"
context.verify_mode = OpenSSL::SSL::VERIFY_PEER | OpenSSL::SSL::VERIFY_FAIL_IF_NO_PEER_CERT

server = TCPServer.new("127.0.0.1", 8444)
puts "https://localhost:8444 で待ち受け中（クライアント証明書が必要）"

loop do
  Thread.new(server.accept) do |tcp|
    tls = OpenSSL::SSL::SSLSocket.new(tcp, context)
    tls.accept
    while (line = tls.gets) && line != "\r\n"
    end
    name = tls.peer_cert.subject.to_a.find { |key, _value, _type| key == "CN" }[1]
    body = "#{name} として認識しました\n"
    tls.write "HTTP/1.1 200 OK\r\nContent-Type: text/plain; charset=utf-8\r\n"
    tls.write "Content-Length: #{body.bytesize}\r\nConnection: close\r\n\r\n#{body}"
    tls.close
  rescue OpenSSL::SSL::SSLError, SystemCallError => error
    puts "拒否: #{error.message}"
  ensure
    tcp.close
  end
end
```

証明書を作り直し、別のターミナルで `ruby ch06/mtls_server.rb` を起動します。そのうえで、証明書なしと証明書ありの両方を試します。

```bash
ruby ch06/make_certs.rb
curl --cacert ch06/certs/ca.pem https://localhost:8444/     # 断られる
curl --cacert ch06/certs/ca.pem \
     --cert ch06/certs/client.pem --key ch06/certs/client.key.pem \
     https://localhost:8444/                                # batch-server-01 として認識しました
```

`VERIFY_FAIL_IF_NO_PEER_CERT` を付け忘れると、証明書を出さない相手まで通してしまいます。パスワードと違い、秘密鍵そのものは通信路を流れないので、盗み見されても使い回せません。

## 第 7 章

### 7-1 の解答

次のようなヘッダーが手がかりになります。

| ヘッダーの例 | 読み取れること |
| --- | --- |
| `server: cloudflare` | Cloudflare が答えている |
| `via: 1.1 ... (CloudFront)` | Amazon CloudFront を通っている |
| `x-cache: Hit from cloudfront` | CDN が手元の控えから返した。`Miss` なら奥のサーバーまで取りに行った |
| `alt-svc: h3=":443"` | HTTP/3 でも話せる |

手がかりを消しているサイトもあります。見つからないことは、CDN がない証拠にはなりません。

### 7-2 の解答

1. **デプロイの手順。** 古いプロセスが止まり、新しいプロセスが準備できるまでの間に振り分けられています。1 台ずつ入れ替え、準備が済んでから振り分けます。
2. **遅いクエリ。** 月末はデータが多く、制限時間を超えています。Rails のログの処理時間と、データベースのログを見ます。
3. **中継の設定と、ヘルスチェックの結果。** Rails まで届いていません。
4. **Rails のログの例外。** 500 は Rails が返しています。
5. **信頼する中継の設定。** ロードバランサーのアドレスを、利用者のものとして記録しています。
6. **CDN のキャッシュ。** `Cache-Control` を見ます。ファイル名に版を含めると、差し替えがすぐに反映されます。
7. **ログイン状態の置き場所。** 片方のサーバーのメモリにしかありません。2 台が共有する場所に移します。

### 7-3 と 7-4 の解答

本文の `LoadBalancer` を引き継ぎ、変わる部分だけを書きます。

```ruby
# ch07/smart_balancer.rb
require "securerandom"
require_relative "load_balancer"

class SmartBalancer < LoadBalancer
  CHECK_INTERVAL = 2

  def initialize(port, backends)
    super
    @healthy = backends
  end

  def run
    Thread.new do
      loop do
        check_backends
        sleep CHECK_INTERVAL
      end
    end
    super
  end

  private

  # 応答した台だけを、振り分けの対象にする
  def check_backends
    healthy = @backends.select { |backend| alive?(backend) }
    puts "正常: #{healthy.map(&:last)}" if healthy != @healthy
    @lock.synchronize { @healthy = healthy }
  end

  def alive?(backend)
    socket = TCPSocket.new(*backend, connect_timeout: 1)
    socket.timeout = 1
    socket.write "GET /healthz HTTP/1.1\r\nHost: health-check\r\nConnection: close\r\n\r\n"
    socket.gets.to_s.include?(" 200 ")
  rescue SystemCallError, IOError
    false
  ensure
    socket&.close
  end

  def next_backend
    @lock.synchronize do
      @count += 1
      @healthy[@count % @healthy.size] unless @healthy.empty?
    end
  end

  def forward(backend, head, body, client_ip)
    request_id = SecureRandom.uuid
    head = head.reject { |line| line.match?(/\Ax-request-id:/i) } << "X-Request-Id: #{request_id}"
    response = backend ? super : error_response(503, "Service Unavailable")
    puts "#{request_id} #{head.first} -> #{backend&.last || "なし"} #{response[/\d{3}/]}"
    response.sub("\r\n", "\r\nX-Request-Id: #{request_id}\r\n")
  end
end

if __FILE__ == $PROGRAM_NAME
  $stdout.sync = true
  puts "http://127.0.0.1:8080 で待ち受け中"
  SmartBalancer.new(8080, [["127.0.0.1", 9001], ["127.0.0.1", 9002]]).run
end
```

- **番号の使いみち。** 利用者から番号を聞けば、ロードバランサーと backend のログから、その 1 件だけを探せます。アプリのエラー画面に出しておくと、調査が速くなります。
- **番号の作り方。** 利用者が送ってきた `X-Request-Id` は捨てています。ログに好きな文字列を書かせないためです。
- **切り離しの遅れ。** 確認は 2 秒おきなので、落ちてから外れるまでの間は 502 が出ることがあります。
- **`/healthz` の中身。** 重い処理は入れません。データベースの確認まで入れると、少し遅くなっただけで全部の台が外れ、全体が 503 になることがあります。

### 7-5 の解答

```ruby
# ch07/retry_client.rb
require "net/http"

class RetryClient
  RETRYABLE_STATUS = [429, 502, 503, 504].freeze
  RETRYABLE_ERRORS = [SystemCallError, IOError, Timeout::Error].freeze
  IDEMPOTENT = %w[GET HEAD PUT DELETE].freeze

  def initialize(max_attempts: 4, base: 0.5, cap: 8.0, sleeper: ->(seconds) { sleep(seconds) })
    @max_attempts = max_attempts
    @base = base
    @cap = cap
    @sleeper = sleeper
  end

  def get(url)
    uri = URI(url)
    perform(uri, Net::HTTP::Get.new(uri))
  end

  def perform(uri, request)
    (1..@max_attempts).each do |attempt|
      last = attempt == @max_attempts || !IDEMPOTENT.include?(request.method)
      begin
        response = send_once(uri, request)
        return response if last || !RETRYABLE_STATUS.include?(response.code.to_i)
      rescue *RETRYABLE_ERRORS
        raise if last
      end

      wait = wait_seconds(attempt, response)
      return response if wait > @cap                # 長く待つよう言われたら、あきらめる
      @sleeper.call(wait)
    end
  end

  private

  def send_once(uri, request)
    options = { use_ssl: uri.scheme == "https", open_timeout: 2, read_timeout: 5, max_retries: 0 }
    Net::HTTP.start(uri.host, uri.port, **options) { |http| http.request(request) }
  end

  def wait_seconds(attempt, response)
    retry_after = response && response["Retry-After"].to_i
    return retry_after if retry_after&.positive?

    rand * [@cap, @base * 2**(attempt - 1)].min     # 上限を倍々に広げ、その中で乱数にする
  end
end
```

- `max_retries: 0` は、`Net::HTTP` 自身の自動再送を切る指定です。切らないと、思ったより多く送ってしまいます。
- 証明書のエラーは、送り直しても直らないので対象に入れていません。
- `Retry-After` には、秒数のほかに日時で書く形もあります。この解答が従うのは秒数だけです。

### 7-6 の解答

```ruby
# ch07/websocket_server.rb
require "socket"
require "digest"

GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"       # 仕様（RFC 6455）で決められた文字列
MAX_PAYLOAD = 60_000
TEXT = 0x1
CLOSE = 0x8
PING = 0x9
PONG = 0xa

# HTTP の GET として始まり、101 を返した時点で WebSocket に切り替わる
def handshake(socket)
  headers = {}
  socket.gets
  while (line = socket.gets(chomp: true)) && !line.empty?
    name, value = line.split(":", 2)
    headers[name.downcase] = value.strip
  end

  accept = [Digest::SHA1.digest(headers.fetch("sec-websocket-key") + GUID)].pack("m0")
  socket.write "HTTP/1.1 101 Switching Protocols\r\n"
  socket.write "Upgrade: websocket\r\n"
  socket.write "Connection: Upgrade\r\n"
  socket.write "Sec-WebSocket-Accept: #{accept}\r\n\r\n"
end

def read_frame(socket)
  first, second = socket.read(2)&.unpack("C2")
  return if second.nil?

  length = second & 0x7f
  length = socket.read(2).unpack1("n") if length == 126
  length = socket.read(8).unpack1("Q>") if length == 127
  raise "メッセージが大きすぎます" if length > MAX_PAYLOAD
  raise "マスクされていません" if (second & 0x80).zero?

  mask = socket.read(4).bytes
  payload = socket.read(length).bytes.each_with_index.map { |byte, i| byte ^ mask[i % 4] }
  [first & 0x0f, payload.pack("C*")]
end

def write_frame(socket, opcode, payload)
  size = payload.bytesize
  header = size < 126 ? [0x80 | opcode, size].pack("C2") : [0x80 | opcode, 126, size].pack("C2n")
  socket.write header, payload
end

server = TCPServer.new("127.0.0.1", 8082)
puts "ws://127.0.0.1:8082 で待ち受け中"

loop do
  Thread.new(server.accept) do |socket|
    handshake(socket)
    while (opcode, payload = read_frame(socket))
      case opcode
      when TEXT then write_frame(socket, TEXT, "echo: ".b + payload)
      when PING then write_frame(socket, PONG, payload)
      when CLOSE
        write_frame(socket, CLOSE, payload)
        break
      end
    end
  rescue StandardError => error
    puts "切断: #{error.message}"
  ensure
    socket.close
  end
end
```

TCP には区切りがないので、WebSocket も自分で長さを伝えています。長さは、125 までなら 7 ビットに入ります。それより長ければ、続く 2 バイトか 8 バイトに書きます。この解答は、分割して送られたメッセージには対応していません。

`echo_client.swift` の中身は、そのままアプリでも使えます。暗号化していない `ws://` で繋ぐので、アプリでは 5-6 と同じ `NSAllowsLocalNetworking` の設定が要ります。

## 総合演習

### 参考実装

受け入れテスト 12 件に合格する実装の一例です。

```ruby
# final/server.rb
require "digest"
require "optparse"
require "socket"
require "time"
require "uri"

class HttpError < StandardError
  attr_reader :status, :headers

  def initialize(status, headers = {})
    super("HTTP #{status}")
    @status = status
    @headers = headers
  end
end

# ── リクエストを読む ──────────────────────────────
class Request
  MAX_LINE = 8192
  MAX_HEADERS = 100
  MAX_BODY = 1024 * 1024
  REQUEST_LINE = %r{\A([A-Z]+) (/[\x21-\x7e]*) HTTP/1\.([01])\z}
  HEADER_LINE = /\A([!#$%&'*+\-.^_`|~0-9A-Za-z]+):[ \t]*(.*?)[ \t]*\z/

  attr_reader :verb, :target, :headers

  # 次のリクエストを読む。相手が切断していたら nil
  def self.read(socket)
    line = read_line(socket, 414)
    line && new(line, socket)
  end

  def self.read_line(socket, too_long)
    line = socket.gets("\n", MAX_LINE)
    raise HttpError, too_long if line && line.bytesize >= MAX_LINE

    line&.chomp
  end

  def initialize(first_line, socket)
    match = REQUEST_LINE.match(first_line) or raise HttpError, 400
    @verb, @target, @minor_version = match.captures
    @headers = read_headers(socket)
    raise HttpError, 400 if @minor_version == "1" && !headers.key?("host")

    discard_body(socket)
  end

  def keep_alive?
    connection = headers.fetch("connection", "").downcase
    @minor_version == "1" ? connection != "close" : connection == "keep-alive"
  end

  private

  def read_headers(socket)
    headers = {}
    while (line = self.class.read_line(socket, 431)) && !line.empty?
      match = HEADER_LINE.match(line) or raise HttpError, 400
      name = match[1].downcase
      raise HttpError, 400 if headers.key?(name) && %w[host content-length].include?(name)
      raise HttpError, 431 if headers.size >= MAX_HEADERS

      headers[name] = match[2]
    end
    headers
  end

  # 本文は使わないが、読み捨てないと次のリクエストの先頭とまざる
  def discard_body(socket)
    raise HttpError, 501 if headers.key?("transfer-encoding")

    length = Integer(headers.fetch("content-length", "0"), 10, exception: false)
    raise HttpError, 400 if length.nil? || length.negative?
    raise HttpError, 413 if length > MAX_BODY

    socket.read(length)
  end
end

Response = Struct.new(:status, :headers, :body)

# ── ファイルを返す ────────────────────────────────
class StaticFiles
  TYPES = {
    ".html" => "text/html; charset=utf-8", ".css" => "text/css; charset=utf-8",
    ".js" => "text/javascript; charset=utf-8", ".json" => "application/json; charset=utf-8",
    ".txt" => "text/plain; charset=utf-8", ".svg" => "image/svg+xml",
    ".png" => "image/png", ".jpg" => "image/jpeg"
  }.freeze

  def initialize(root)
    @root = File.realpath(root)
  end

  def call(request)
    raise HttpError.new(405, "Allow" => "GET, HEAD") unless %w[GET HEAD].include?(request.verb)

    path = resolve(request.target)
    body = File.binread(path)
    etag = %("#{Digest::SHA256.hexdigest(body)[0, 16]}")
    known = request.headers.fetch("if-none-match", "").split(",").map(&:strip)
    return Response.new(304, { "ETag" => etag }, "") if known.include?(etag)

    type = TYPES.fetch(File.extname(path).downcase, "application/octet-stream")
    Response.new(200, { "Content-Type" => type, "ETag" => etag }, body)
  end

  private

  # URL のパスを、公開フォルダの中の実在するファイルに対応づける
  def resolve(target)
    path = URI.decode_uri_component(target.split("?", 2).first)
    raise HttpError, 400 if path.include?("\0")

    path = File.join(@root, path)
    path = File.join(path, "index.html") if File.directory?(path)
    real = File.realpath(path)                       # .. とシンボリックリンクを解決した本当の場所
    inside = real.start_with?("#{@root}/")
    raise HttpError, 404 unless inside && File.file?(real) && File.readable?(real)

    real
  rescue SystemCallError
    raise HttpError, 404
  rescue ArgumentError
    raise HttpError, 400                             # % の使い方が正しくない
  end
end

# ── 接続を受け付ける ──────────────────────────────
class Server
  WORKERS = 5
  IDLE_TIMEOUT = 5
  REASONS = {
    200 => "OK", 304 => "Not Modified", 400 => "Bad Request", 404 => "Not Found",
    405 => "Method Not Allowed", 413 => "Content Too Large", 414 => "URI Too Long",
    431 => "Request Header Fields Too Large", 500 => "Internal Server Error", 501 => "Not Implemented"
  }.freeze

  def initialize(port, app)
    @server = TCPServer.new("127.0.0.1", port)
    @app = app
    @queue = Thread::Queue.new
    @stopping = false
  end

  def run
    stop_reader, stop_writer = IO.pipe
    %w[INT TERM].each { |signal| trap(signal) { stop_writer.write_nonblock(".") } }
    workers = Array.new(WORKERS) { Thread.new { work } }

    loop do
      ready, = IO.select([@server, stop_reader])
      break if ready.include?(stop_reader)

      @queue << @server.accept
    end

    @stopping = true
    @server.close                                    # ① 新しい接続を受け付けない
    @queue.close                                     # ② 残りがなくなったらワーカーは終わる
    workers.each(&:join)                             # ③ 処理中のリクエストを待つ
  end

  private

  def work
    while (socket = @queue.pop)
      serve(socket)
    end
  end

  # 1 本の接続で、リクエストを順に処理する
  def serve(socket)
    socket.timeout = IDLE_TIMEOUT
    loop do
      request = nil
      started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
      response = respond { (request = Request.read(socket)) && @app.call(request) }
      break if response.nil?

      keep_alive = request&.keep_alive? && !@stopping
      write(socket, response, keep_alive, request&.verb == "HEAD")
      log(request, response, started)
      break unless keep_alive
    end
  rescue IOError, SystemCallError
    # 待ち時間切れ、または相手の切断
  rescue StandardError => error
    warn error.full_message                          # ワーカーを止めないために記録だけする
  ensure
    socket.close
  end

  # 例外を、対応するエラー応答に変える
  def respond
    yield
  rescue HttpError => error
    error_response(error.status, error.headers)
  rescue IOError, SystemCallError
    raise
  rescue StandardError => error
    warn error.full_message
    error_response(500)
  end

  def error_response(status, headers = {})
    body = "#{status} #{REASONS.fetch(status)}\n"
    Response.new(status, { "Content-Type" => "text/plain; charset=utf-8" }.merge(headers), body)
  end

  def write(socket, response, keep_alive, head_only)
    headers = response.headers.merge(
      "Date" => Time.now.httpdate, "Connection" => keep_alive ? "keep-alive" : "close"
    )
    headers["Content-Length"] = response.body.bytesize unless response.status == 304

    socket.write "HTTP/1.1 #{response.status} #{REASONS.fetch(response.status)}\r\n"
    headers.each { |name, value| socket.write "#{name}: #{value}\r\n" }
    socket.write "\r\n"
    socket.write response.body unless head_only
  end

  def log(request, response, started)
    ms = ((Process.clock_gettime(Process::CLOCK_MONOTONIC) - started) * 1000).round(1)
    line = request ? "#{request.verb} #{request.target}" : "-"
    puts "#{Time.now.iso8601} #{line} #{response.status} #{response.body.bytesize} #{ms}ms"
  end
end

options = { port: 8080, root: "#{__dir__}/public" }
OptionParser.new do |parser|
  parser.on("--port PORT", Integer) { |port| options[:port] = port }
  parser.on("--root DIR") { |dir| options[:root] = dir }
end.parse!

$stdout.sync = true
puts "http://127.0.0.1:#{options[:port]} で待ち受け中"
Server.new(options[:port], StaticFiles.new(options[:root])).run
```

3 つのクラスに、仕事を分けてあります。

- **`Request`** は、受け取った文字列を疑う係です。形、長さ、個数をここで調べるので、後ろの処理は安心して使えます。
- **`StaticFiles`** は、リクエストを受け取ってレスポンスを返すだけです。ソケットのことを知りません。
- **`Server`** は、接続とスレッドを管理します。返す中身のことを知りません。

Puma と Rails も、同じように分かれています。間をつなぐ引数と戻り値の約束が Rack で、第 3 部で学びます。

### テストにない項目の確かめ方

- **5 秒での切断。** `time ruby -rsocket -e 'TCPSocket.new("127.0.0.1", 8080).read'` を実行します。何も送らずに切断を待つだけなので、約 5 秒で終われば成功です。
- **処理中のリクエストを待つ。** `call` の先頭に `sleep 3` を入れて起動します。`curl` を実行し、返事が来る前にサーバー側で Ctrl+C を押します。`curl` に本文が届いてからサーバーが終われば成功です。

### 黙った接続を 5 本張るとどうなるか

5 本のスレッドが全部、次のリクエストを待ってふさがります。手元で試すと、6 本目の返事が来たのは約 5 秒後でした。最初の接続が時間切れになるまで、順番が回ってこないからです。

対策は、「待つ仕事」と「処理する仕事」を分けることです。1 本のスレッドが `IO.select` で全部の接続を見張り、データの届いた接続だけをワーカーに渡します。Puma もこの作りです。

### 修了チェックの要点

1. エラーの種類で分ける。`URLError` なら、-1003 は名前解決、-1004 と -1001 は TCP、-1202 などは TLS。ステータスコードが返っていれば、HTTP まで届いている。
2. `127.0.0.1` は自分のマシンからだけ繋がる。`0.0.0.0` は、そのマシンが持つすべてのアドレスで待ち受けるので、外からも繋がる。
3. プライベートアドレスは、インターネットの上では宛先になれない。NAT の対応表も、内側から話しかけたときにしか作られない。
4. 保証するのは、順番と再送。保証しないのは、相手のアプリが処理したこと、メッセージの区切り、中身の秘密。
5. 区切りの約束。改行などの文字で区切るか、先に長さを伝える。届いた分をためておく場所も要る。
6. 古い答えを覚えたリゾルバが、TTL の間は古いサーバーを案内するから。もとの TTL の分だけ前もって下げる。
7. PUT は何回送っても結果が同じ。POST は送った回数だけ処理される。重複しない ID を付ければ、POST も安全に送り直せる。
8. 401 は誰だか分からない、403 は分かるが許可しない。400 は形が壊れている、422 は形は正しいが内容を受け入れられない。
9. `HttpOnly` は JavaScript から読めなくする。`Secure` は HTTPS のときだけ送る。`SameSite` は、別のサイトから送られる POST などに付けない。
10. 証明書の署名を、OS が信頼するルートまでたどる。名前と有効期間を確かめる。さらに、証明書に対応する秘密鍵を持っていることを、接続ごとの署名で確かめる。
11. どちらも先に中継のログを見る。502 なら、アプリサーバーが落ちていないか、デプロイの直後ではないか。504 なら、遅いクエリや外部 API。
12. メモリやディスクに置いた状態を、全部の台が共有する場所に移す。ログイン状態と、アップロードされたファイルが代表。

---

[前へ：第1部 総合演習](capstone.md) ｜ [目次](../README.md) ｜ [次へ：第2部 Ruby](../part02/README.md)
