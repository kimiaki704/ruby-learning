# 第 1 部　総合演習

これまでの部品を 1 つにまとめ、ファイルを配信する HTTP サーバーを書きます。第 1 部の内容をどこまで自分のものにできたかが、はっきり分かる課題です。目安は半日から 1 日です。

## 課題

`final/public` に置いたファイルを、ブラウザと `curl` から見られるようにしてください。使えるのは Ruby の標準ライブラリだけです。

```bash
ruby final/server.rb --port 8080 --root final/public
```

## 仕様

| 項目 | 満たすこと |
| --- | --- |
| メソッド | GET と HEAD に応える。HEAD には本文を付けない。ほかは 405 と `Allow` |
| ファイル | 拡張子に合う `Content-Type` を付ける。`/docs/` のようなディレクトリでは、中の `index.html` を返す。なければ 404 |
| 不正なリクエスト | リクエスト行が読めない、または HTTP/1.1 なのに `Host` がなければ 400。ヘッダーの 1 行が 8 KB を超えたら 431 |
| 公開する範囲 | どんなパスを送られても、公開フォルダの外は見せない |
| キャッシュ | `ETag` を付ける。`If-None-Match` と一致したら 304 |
| 接続 | 1 本の接続で、続けて受け付ける。5 秒間次が来なければ切断する |
| 同時接続 | 5 本のスレッドで分担する（スレッドプール）。黙っている接続があっても、ほかのリクエストに応える |
| 記録 | 1 件を 1 行で出す。時刻、リクエスト行、ステータス、本文のバイト数、かかった時間 |
| 終了 | Ctrl+C を受けたら、処理中のリクエストを終えてから、終了コード 0 で終わる |

## 進め方

第 5 章の `http_server.rb` をコピーして始めます。一度に全部を書かず、あとに載せるテストを順に合格させてください。

1. ファイルを返す（テスト 01〜04）
2. 受け付けないリクエストを断る（05〜06）
3. 公開フォルダの外を守る（07）
4. 接続を使い回し、同時に応える（08〜09）
5. キャッシュと、長さの上限（10〜11）
6. 正常に終了する（12）

テストで確かめていない項目が 3 つあります。アクセスログ、5 秒での切断、終了時に処理中のリクエストを待つことです。確かめる方法も自分で考えてください。

## ヒント

- **公開する範囲。** `..` を文字列の置き換えで消す方法は、`%2e%2e` やシンボリックリンクに破られます。`File.realpath` で本当の場所を求めてから、公開フォルダの中かどうかを比べます。
- **比べ方。** 公開フォルダの側も `File.realpath` に通します。macOS の一時フォルダは、途中にシンボリックリンクがあるからです。`start_with?` には、末尾に `/` を付けた文字列を渡します。付けないと、隣の `public-old` まで中だと判断してしまいます。
- **スレッドプール。** `Thread::Queue` に接続を入れ、5 本のスレッドが順に取り出します。
- **シグナル。** `trap` の中でできることは限られます。`IO.pipe` に 1 文字書くだけにして、本体は `IO.select` で「新しい接続」と「終了の合図」の両方を待ちます。
- **テスト 11 が `Errno::ECONNRESET` で失敗するとき。** 届いたデータを読み残したまま `close` しています。OS はこれを異常な切断として相手に伝えるので、応答を読み切ってもらえません。

## 使い方のまとめ

オプションは、`optparse` で読みます。

```ruby
require "optparse"

options = { port: 8080 }
OptionParser.new do |parser|
  parser.on("--port PORT", Integer) { |port| options[:port] = port }
end.parse!   # コマンドに続けて書いた文字を読む
```

決まった数のスレッドで分担するには、`Thread::Queue` を使います。

```ruby
queue = Thread::Queue.new
workers = Array.new(2) do
  Thread.new do
    # 届くまで待つ。閉じられて、空になったら nil
    while (job = queue.pop)
      puts "#{job}を処理"
    end
  end
end

queue << "1 件目" << "2 件目"
queue.close            # もう増えないと伝える
workers.each(&:join)   # 残りが終わるのを待つ
```

接続と、終了の合図の両方を待つには、`IO.pipe` と `IO.select` を使います。

```ruby
# writer に書いたものを、reader から読める
reader, writer = IO.pipe

# 合図の中では、書くだけにする
trap("INT") { writer.write_nonblock(".") }

# どちらかが読めるようになるまで待つ
ready, = IO.select([server, reader])
ready.include?(reader)   # true なら、終了の合図が来た
```

ファイルと URL を扱う道具です。

- `File.join("public", "/docs/")` → `"public/docs/"`：`/` が重ならないようにつなぐ
- `File.realpath(path)`：`..` とリンクをたどった、本当の場所。なければ `Errno::ENOENT` になる
- `File.directory?(path)`、`File.file?(path)`、`File.readable?(path)`：フォルダーか、ふつうのファイルか、読めるか
- `File.binread(path)`：文字に直さず、バイトの並びのまま全部読む。画像にも使える
- `File.extname("logo.PNG").downcase` → `".png"`：拡張子を、小文字にそろえる
- `URI.decode_uri_component("/%E3%81%82")` → `"/あ"`：`%` で書かれた文字を戻す。形がおかしければ `ArgumentError` になる。`require "uri"` が要る

そのほかの道具です。

- `/\A([A-Z]+) (\S+)\z/.match("GET /a").captures` → `["GET", "/a"]`：正規表現の `( )` に入った文字の配列。合わなければ、`match` が `nil` を返す
- `{ "A" => 1 }.merge({ "B" => 2 })` → `{"A" => 1, "B" => 2}`：2 つを合わせた、新しい Hash
- `Digest::SHA256.hexdigest("abc")[0, 16]` → `"ba7816bf8f01cfea"`：中身から決まる文字列。`ETag` に使える。`require "digest"` が要る
- `Time.now.httpdate`、`Time.now.iso8601`：`Date` ヘッダーの形と、記録に向いた形。`require "time"` が要る
- `Process.clock_gettime(Process::CLOCK_MONOTONIC)`：かかった時間を測るための時計。始めと終わりで読み、引き算すると秒になる
- `1.2345.round(1)` → `1.2`：小数点から下 1 桁までにする

## 余力があれば

- 大きなファイルを、全部メモリに読み込まずに返す
- 黙った接続を 5 本張ると、ほかのリクエストはどうなるか調べる。原因と対策も考える
- 第 6 章の証明書を使い、HTTPS に対応する

## 受け入れテスト

次の内容を `final/acceptance_test.rb` に保存します。空いているポートでサーバーを起動し、1 件ごとに止めるテストです。

```bash
ruby final/acceptance_test.rb                  # 全部
ruby final/acceptance_test.rb -n /test_01/     # 1 件だけ
```

12 件すべてに合格したら完成です。

```ruby
# final/acceptance_test.rb
require "minitest/autorun"
require "net/http"
require "socket"
require "tmpdir"

class AcceptanceTest < Minitest::Test
  # テストごとに、空いているポートでサーバーを起動する
  def setup
    @dir = Dir.mktmpdir
    Dir.mkdir("#{@dir}/public")
    Dir.mkdir("#{@dir}/public/docs")
    File.write("#{@dir}/public/index.html", "<h1>トップ</h1>")
    File.write("#{@dir}/public/docs/index.html", "<h1>文書</h1>")
    File.write("#{@dir}/public/data.json", '{"ok":true}')
    File.write("#{@dir}/secret.txt", "見えてはいけない")
    File.symlink("#{@dir}/secret.txt", "#{@dir}/public/link.txt")

    @port = Addrinfo.tcp("127.0.0.1", 0).bind { |socket| socket.local_address.ip_port }
    command = [RbConfig.ruby, "#{__dir__}/server.rb", "--port", @port.to_s, "--root", "#{@dir}/public"]
    @pid = spawn(*command, out: File::NULL)
    wait_until_ready
  end

  def teardown
    Process.kill("KILL", @pid)
    Process.wait(@pid)
  rescue Errno::ESRCH, Errno::ECHILD
    # すでに終了している
  ensure
    FileUtils.remove_entry(@dir)
  end

  def wait_until_ready
    50.times do
      return TCPSocket.new("127.0.0.1", @port).close
    rescue Errno::ECONNREFUSED
      sleep 0.1
    end
    flunk "サーバーが起動しません"
  end

  def get(path, headers = {})
    Net::HTTP.start("127.0.0.1", @port) { |http| http.get(path, headers) }
  end

  # 生の文字列を送り、切断されるまでの応答を受け取る
  def raw(text)
    socket = TCPSocket.new("127.0.0.1", @port)
    socket.timeout = 8
    socket.write text
    socket.read
  ensure
    socket.close
  end

  def test_01_トップページを返す
    response = get("/")
    assert_equal "200", response.code
    assert_equal "text/html; charset=utf-8", response["Content-Type"]
    assert_equal "<h1>トップ</h1>", response.body.force_encoding("UTF-8")
  end

  def test_02_ディレクトリとJSONを返す
    assert_equal "200", get("/docs/").code
    assert_match %r{\Aapplication/json}, get("/data.json?x=1")["Content-Type"]
  end

  def test_03_ないファイルは404
    assert_equal "404", get("/nothing.html").code
  end

  def test_04_HEADは本文を返さない
    head = Net::HTTP.start("127.0.0.1", @port) { |http| http.head("/") }
    assert_equal "200", head.code
    assert_equal get("/")["Content-Length"], head["Content-Length"]
    refute_includes raw("HEAD / HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n"), "<h1>"
  end

  def test_05_POSTは405
    response = Net::HTTP.start("127.0.0.1", @port) { |http| http.post("/", "a=1", "Content-Type" => "text/plain") }
    assert_equal "405", response.code
    assert_equal "GET, HEAD", response["Allow"]
  end

  def test_06_壊れたリクエストは400
    assert_match(/\AHTTP\/1\.1 400 /, raw("HELLO\r\n\r\n"))
    assert_match(/\AHTTP\/1\.1 400 /, raw("GET / HTTP/1.1\r\n\r\n"))   # Host がない
  end

  def test_07_公開フォルダの外は見せない
    ["/../secret.txt", "/%2e%2e/secret.txt", "/docs/../../secret.txt", "/link.txt"].each do |path|
      response = raw("GET #{path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n")
      assert_match(/\AHTTP\/1\.1 40[04] /, response, path)
      refute_includes response.force_encoding("UTF-8"), "見えてはいけない"
    end
  end

  def test_08_1本の接続で続けて受け付ける
    one = "GET /data.json HTTP/1.1\r\nHost: x\r\n\r\n"
    last = "GET /data.json HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n"
    assert_equal 2, raw(one + last).scan("HTTP/1.1 200 OK").size
  end

  def test_09_黙っている接続があっても他に応答する
    idle = TCPSocket.new("127.0.0.1", @port)
    started = Time.now
    assert_equal "200", get("/").code
    assert_operator Time.now - started, :<, 1
  ensure
    idle.close
  end

  def test_10_変わっていなければ304
    etag = get("/")["ETag"]
    response = get("/", "If-None-Match" => etag)
    assert_equal "304", response.code
    assert_nil response.body
  end

  def test_11_長すぎるヘッダーは431
    response = raw("GET / HTTP/1.1\r\nHost: x\r\nX-Long: #{"a" * 9000}\r\n\r\n")
    assert_match(/\AHTTP\/1\.1 431 /, response)
  end

  def test_12_シグナルを受けたら正常に終了する
    Process.kill("INT", @pid)
    _pid, status = Process.wait2(@pid)
    assert_equal 0, status.exitstatus
  end
end
```

## 修了チェック

資料を見ずに、声に出すか文章で答えてください。言葉に詰まったら、かっこの中の章に戻ります。

1. アプリで通信エラーが起きました。DNS・TCP・TLS・HTTP のどこで失敗したかを、どう見分けますか（第 1 章）
2. `127.0.0.1` と `0.0.0.0` で待ち受けるのは、何が違いますか（第 2 章）
3. 外のインターネットから、家の中の Mac に直接繋がらないのはなぜですか（第 2 章）
4. TCP が保証することと、保証しないことを 2 つずつ挙げてください（第 3 章）
5. TCP で受け取ったデータから、メッセージを 1 件ずつ取り出すには何が必要ですか（第 3 章）
6. サーバーを引っ越す前に、DNS の TTL を下げるのはなぜですか（第 4 章）
7. PUT は送り直してよく、POST はそのままでは危険なのはなぜですか（第 5 章）
8. 401 と 403、400 と 422 はどう使い分けますか（第 5 章）
9. ログインに使う Cookie に付ける 3 つの属性と、その効果を説明してください（第 5 章）
10. アプリは、繋いだ相手が本物のサーバーだと、どうやって確かめていますか（第 6 章）
11. 502 と 504 が出たとき、それぞれ最初にどこを見ますか（第 7 章）
12. アプリサーバーを 1 台から 2 台に増やす前に、何を直しておく必要がありますか（第 7 章）

全部に答えられたら、第 1 部は修了です。

---

[前へ：第7章 本番の経路](ch07-production-path.md) ｜ [目次](../README.md) ｜ [次へ：第1部 解答](answers.md)
