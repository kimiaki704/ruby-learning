# 第 14 章　並行処理：大勢を同時にさばく

## この章のゴール

- プロセスとスレッドの違いを、メモリの共有から説明できる
- スレッドを増やして速くなる処理と、ならない処理を見分けられる
- 同時に動くと壊れるコードを見つけ、ロックで直せる
- 上限のあるスレッドプールを書ける
- Puma のプロセス数とスレッド数を、計算して決められる

## iOS の視点

アプリの利用者は 1 人です。並行処理の目的は、画面を固まらせないことでした。重い仕事をメインスレッドから外せば、それで足ります。

サーバーの利用者は大勢です。A さんのリクエストがデータベースの返事を待つ間に、B さんのリクエストを進めないと、全員が待たされます。

書き方も違います。Swift の `await` は、待つ間にスレッドを手放します。Ruby の Web サーバーは、多くの場合、1 つのリクエストに 1 本のスレッドを割り当て、待つ間もそのまま止めておきます。だから、サーバー側の Ruby に `async` や `await` は出てきません。その代わり、スレッドの本数がそのまま「同時に相手をできる人数」になります。

もう 1 つ、大きな違いがあります。Swift 6 は、データ競合をコンパイル時に見つけてくれます。Ruby は、何も言ってくれません。

## なぜ同時に動かすのか

1 件のリクエストに 200 ミリ秒かかるとします。1 件ずつ順番に処理すると、1 秒に 5 件が限界です。

ところが、その 200 ミリ秒の大半は、データベースやほかの API の返事を待つ時間です。待っている間、サーバーの CPU は暇をしています。

![1 スレッドでは待ち時間が順番に並び、3 スレッドでは待ち時間が重なって全体が短くなる](../images/ch14-1.png)

## プロセスとスレッド

同時に動かす方法は 2 つあります。

|  | プロセス | スレッド |
| --- | --- | --- |
| たとえると | 別々の家 | 同じ家に住む人 |
| メモリ | 分かれている | 共有している |
| 作る重さ | 重い | 軽い |
| 1 つが落ちたとき | ほかは無事 | 全員が道連れになることがある |
| Ruby で作る | `fork { … }` | `Thread.new { … }` |

### やってみよう：共有の違いを見る

```ruby
# ch14/share.rb
count = 0

Process.wait(fork { count += 1 })       # 子プロセスで足す
puts "プロセスのあと: #{count}"

Thread.new { count += 1 }.join          # 別のスレッドで足す
puts "スレッドのあと: #{count}"
```

```text
プロセスのあと: 0
スレッドのあと: 1
```

`fork` は、いまのプロセスの複製を作ります。子が足したのは複製の `count` なので、親からは見えません。スレッドは同じ変数を見ています。

`join` と `Process.wait` は、相手が終わるまで待つ命令です。

## GVL：計算できるのは 1 人ずつ

Ruby には、大事な制限があります。1 つのプロセスの中で Ruby のコードを実行できるスレッドは、同時に 1 本だけです。この順番待ちの札を GVL（Global VM Lock）と呼びます。

ただし、待つときは札を手放します。

### やってみよう：待ちと計算を比べる

```ruby
# ch14/gvl.rb
def measure(label)
  started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  yield
  puts format("%-22s %.2f 秒", label, Process.clock_gettime(Process::CLOCK_MONOTONIC) - started)
end

wait = -> { sleep 0.5 }                                # DB の返事を待つ代わり
calc = -> { 12_000_000.times { |n| n * n } }           # Ruby の計算

{ "待つだけ" => wait, "計算だけ" => calc }.each do |name, work|
  measure("#{name} 順番に 4 回") { 4.times { work.call } }
  measure("#{name} 4 スレッド") { Array.new(4) { Thread.new { work.call } }.each(&:join) }
  measure("#{name} 4 プロセス") { Array.new(4) { fork { work.call } }.each { |pid| Process.wait(pid) } }
end
```

次は、CPU が 2 コアのマシンで実行した例です。

```text
待つだけ 順番に 4 回           2.00 秒
待つだけ 4 スレッド            0.50 秒
待つだけ 4 プロセス            0.51 秒
計算だけ 順番に 4 回           1.24 秒
計算だけ 4 スレッド            1.20 秒
計算だけ 4 プロセス            0.53 秒
```

| 仕事 | スレッドを増やすと | プロセスを増やすと |
| --- | --- | --- |
| 待つ（データベース、通信、ファイル） | 速くなる | 速くなる |
| Ruby で計算する | 速くならない | コアの数まで速くなる |

Web アプリの仕事は待ち時間が中心なので、GVL があってもスレッドはよく効きます。

**動かせる図**：[スレッドと GVL](https://kimiaki704.github.io/ruby-learning/part03/ch14-concurrency.html#ch14-threads)

## 同時に動くと壊れるコード

在庫が 1 つの商品を、10 人が同時に買います。

```ruby
# ch14/race.rb
class Shop
  attr_reader :stock, :sold

  def initialize
    @stock = 1
    @sold = 0
    @lock = Mutex.new
  end

  def buy
    return unless @stock.positive?      # ① 在庫を確かめる

    sleep 0.01                          # 支払いなど、時間のかかる処理
    @stock -= 1                         # ② 在庫を減らす
    @sold += 1
  end

  def buy_safely = @lock.synchronize { buy }
end

%i[buy buy_safely].each do |action|
  shop = Shop.new
  Array.new(10) { Thread.new { shop.public_send(action) } }.each(&:join)
  puts "#{action}: 売れた数 #{shop.sold}、在庫 #{shop.stock}"
end
```

```text
buy: 売れた数 10、在庫 -9
buy_safely: 売れた数 1、在庫 0
```

1 つしかない商品が 10 個売れました。全員が ① を通り抜けてから、② へ進んだからです。このように、動く順番によって結果が変わる不具合を競合状態と呼びます。

GVL があっても、競合状態は防げません。札は、処理の途中でも別のスレッドに渡るからです。

`Mutex` の `synchronize` は、中に入れるスレッドを 1 本に絞ります。Swift の `actor` を、自分で書いていると考えてください。

### 守り方の順番

ロックは最後の手段です。次の順に考えます。

1. **共有しない。** リクエストごとに新しいオブジェクトを作る。
2. **変えない。** 共有するものは `freeze` する。設定は起動時に作って、あとは読むだけにする。
3. **安全な部品に任せる。** スレッド間の受け渡しには、`Queue` を使う。
4. **ロックする。** 「確かめてから変える」の全体を、1 つの `synchronize` に入れる。

`Mutex` で守れるのは、1 つのプロセスの中だけです。サーバーが複数のプロセスで動くなら、在庫はデータベースで守ります（第 22 章）。

## スレッドプール：人数の上限を決める

第 3 章のサーバーは、接続のたびにスレッドを作っていました。1 万人が来れば、1 万本できます。メモリが尽きるか、データベースが悲鳴を上げます。

そこで、先に決まった人数の作業員を用意し、仕事を列に並べます。

```ruby
# ch14/pool.rb
class ThreadPool
  def initialize(size:, queue_size:)
    @queue = SizedQueue.new(queue_size)          # 待ち行列にも上限を付ける
    @workers = Array.new(size) { Thread.new { work } }
  end

  def submit(&job) = @queue.push(job)            # 満杯なら、空くまで待つ

  def shutdown
    @queue.close                                 # もう受け付けない
    @workers.each(&:join)                        # 残りを片づけてから終わる
  end

  private

  def work
    while (job = @queue.pop)                     # close されて空になると nil
      begin
        job.call
      rescue StandardError => error
        warn "仕事が失敗しました: #{error.message}"   # ワーカーは生かしておく
      end
    end
  end
end

if __FILE__ == $PROGRAM_NAME
  pool = ThreadPool.new(size: 3, queue_size: 10)
  started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  9.times do |i|
    pool.submit do
      raise "4 番目だけ失敗" if i == 3

      sleep 0.2
    end
  end
  pool.shutdown
  puts format("9 件を %.1f 秒で処理", Process.clock_gettime(Process::CLOCK_MONOTONIC) - started)
end
```

```text
仕事が失敗しました: 4 番目だけ失敗
9 件を 0.6 秒で処理
```

- `SizedQueue` は、満杯になると `push` した側を待たせる。列が無限に伸びるのを防ぐ
- `pop` は、仕事が来るまで眠って待つ
- 例外は作業員の中で受け止める。受け止めないと、その作業員はいなくなる
- `shutdown` は、受け付けを閉じてから残りを片づける。第 1 部の総合演習で書いた安全な終了と、同じ形

## Puma の仕組み

Rails で標準の Web サーバーは Puma です。これまでに出てきた部品だけでできています。

![マスターが複数のワーカープロセスを作り、それぞれのワーカーがリアクターと複数のスレッドを持つ](../images/ch14-2.png)

- **ワーカー**：`fork` したプロセス。CPU のコアを使い切るためにある。1 つ落ちても、マスターが作り直す
- **スレッド**：ワーカーの中の作業員。待ち時間を重ねるためにある
- **リアクター**：リクエストを受け取り終えるまで面倒を見る係。回線の遅い相手が、作業員を占領するのを防ぐ

### やってみよう：組み合わせを変えて測る

`Gemfile` に 2 行足して、`bundle install` を実行します。

```ruby
gem "puma", "8.2.0"
gem "rack", "3.2.9"
```

2026 年 12 月 23 日に、セキュリティの修正を含む Puma 8.2.1 が出ました。公開から 14 日がたったら、8.2.1 に上げてください。

1 件に 0.2 秒かかるアプリを用意します。書き方は次の章で説明するので、いまは写すだけで構いません。

```ruby
# ch14/slow.ru
run(lambda do |_env|
  sleep 0.2                                    # データベースを待つ代わり
  [200, { "content-type" => "text/plain" }, ["ok\n"]]
end)
```

負荷をかける道具も、スレッドで書けます。

```ruby
# ch14/load.rb
# 使い方: ruby ch14/load.rb URL 件数 同時数
require "net/http"

uri = URI(ARGV.fetch(0))
jobs = Queue.new(Array.new(Integer(ARGV.fetch(1)), true)).close
now = -> { Process.clock_gettime(Process::CLOCK_MONOTONIC) }
results = Queue.new

started = now.call
Array.new(Integer(ARGV.fetch(2))) do
  Thread.new do
    while jobs.pop
      sent = now.call
      code = Net::HTTP.get_response(uri).code
      results << [code, now.call - sent]
    end
  end
end.each(&:join)
elapsed = now.call - started

rows = Array.new(results.size) { results.pop }
times = rows.map(&:last).sort
puts "結果: #{rows.map(&:first).tally}"
puts format("全体 %.2f 秒、毎秒 %.1f 件、p95 %.2f 秒",
            elapsed, rows.size / elapsed, times[(times.size * 0.95).ceil - 1])
```

別のターミナルでサーバーを起動し、10 人が同時に、合計 50 件を送ります。

```bash
bundle exec puma ch14/slow.ru -b tcp://127.0.0.1:9292 -w 0 -t 1:1
ruby ch14/load.rb http://127.0.0.1:9292/ 50 10
```

`-w` がワーカーの数、`-t` がスレッド数の下限と上限です。値を変えて測ると、次のようになりました。

| ワーカー × スレッド | 全体 | 毎秒 | p95 |
| --- | --- | --- | --- |
| 1 × 1 | 10.04 秒 | 5.0 件 | 2.01 秒 |
| 1 × 5 | 2.01 秒 | 24.8 件 | 0.40 秒 |
| 2 × 5 | 1.22 秒 | 41.1 件 | 0.39 秒 |

1 × 1 では、処理は 0.2 秒なのに、利用者は 2 秒待っています。差の 1.8 秒は、列に並んでいた時間です。サーバーが遅いと言われたら、処理が遅いのか、列が長いのかを分けて考えてください。

### 数を決める

必要な人数は、かけ算で見積もれます。

> 同時に処理する件数 ＝ 1 秒あたりの件数 × 1 件にかかる秒数

毎秒 100 件が来て、1 件に 0.2 秒かかるなら、平均で 20 件が同時に動きます。余裕を見て、その 1.5〜2 倍を用意します。

| 設定 | 最初の目安 | 増やしすぎると |
| --- | --- | --- |
| ワーカー | CPU のコア数 | メモリが足りなくなる |
| スレッド | 3〜5（Rails の既定は 3） | GVL の取り合いで、1 件ごとの時間が延びる |

ワーカー × スレッドの数だけ、データベースへの接続も必要です（第 23 章）。片方だけ増やすと、次はデータベースが詰まります。

## 名前だけ知っておくもの

| 名前 | 特徴 | 出会う場面 |
| --- | --- | --- |
| Fiber | スレッドより軽い。待つときに自分から譲る | 大量の通信をさばく Falcon や async gem |
| Ractor | GVL を分け、本当に同時に計算する | Ruby 4.0 でも実験的。使うと警告が出る |

どちらも、ふつうの Rails アプリでは意識しなくて済みます。

## まとめ

- プロセスはメモリを分け、スレッドは共有する
- GVL があるので、スレッドが効くのは待ち時間。計算を速くするならプロセス
- 「確かめてから変える」は、同時に動くと壊れる。共有しない、変えない、最後にロック
- 人数には上限を付ける。列にも上限を付ける
- 必要な同時処理数は、毎秒の件数 × 1 件の秒数

## 演習課題

### 14-1 ★ 速くなるかを予想する

次の仕事を 4 本のスレッドに分けると、速くなるでしょうか。理由も書いてください。

1. 4 つの API を呼び、結果をまとめる
2. 100 万行のログを、正規表現で 1 行ずつ読み解く
3. 4 つの大きなファイルを、別々の場所へコピーする
4. 10 万件の商品の税込価格を計算する

### 14-2 ★ 人数を見積もる

次のサービスに必要なワーカーとスレッドの数を、計算してください。1 台に積める CPU は 4 コアで、スレッドは 5 本とします。

1. 毎秒 50 件、1 件 0.1 秒
2. 毎秒 200 件、1 件 0.3 秒
3. 2 のサービスで、呼び出している外部 API が遅くなり、1 件 3 秒になった。何が起きますか

### 14-3 ★★ 口座の間で送金する

次のテストに合格する `ch14/bank.rb` を書いてください。口座ごとに `Mutex` を持たせ、送るほうと受け取るほうの両方をロックします。

```ruby
# ch14/bank_test.rb
require "minitest/autorun"
require "timeout"
require_relative "bank"

class BankTest < Minitest::Test
  def setup
    @a = Account.new(id: 1, balance: 1_000)
    @b = Account.new(id: 2, balance: 1_000)
  end

  def test_送金する
    assert Bank.transfer(from: @a, to: @b, amount: 300)
    assert_equal [700, 1_300], [@a.balance, @b.balance]
  end

  def test_足りなければ何も変えない
    refute Bank.transfer(from: @a, to: @b, amount: 1_001)
    assert_equal [1_000, 1_000], [@a.balance, @b.balance]
  end

  def test_同時に送っても残高が合う
    Array.new(20) { Thread.new { Bank.transfer(from: @a, to: @b, amount: 100) } }.each(&:join)
    assert_equal [0, 2_000], [@a.balance, @b.balance]
  end

  def test_互いに送り合っても止まらない
    Timeout.timeout(5) do
      left = Thread.new { 20.times { Bank.transfer(from: @a, to: @b, amount: 1) } }
      right = Thread.new { 20.times { Bank.transfer(from: @b, to: @a, amount: 1) } }
      [left, right].each(&:join)
    end
    assert_equal 2_000, @a.balance + @b.balance
  end

  def test_自分への送金でも止まらない
    Timeout.timeout(1) { assert Bank.transfer(from: @a, to: @a, amount: 10) }
    assert_equal 1_000, @a.balance
  end
end
```

「互いに送り合っても止まらない」に苦戦するはずです。A をロックして B を待つ人と、B をロックして A を待つ人が、にらみ合って動けなくなる状態をデッドロックと呼びます。

**使い方のまとめ**

- `[1, 2, 3].drop(1)` → `[2, 3]`：はじめの 1 つを除いた残り

### 14-4 ★★ 同時に動かす map

順番を保ったまま、決まった人数で処理する `parallel_map` を書いてください。

```ruby
# ch14/parallel_map_test.rb
require "minitest/autorun"
require_relative "parallel_map"

class ParallelMapTest < Minitest::Test
  def test_もとの順番で返す
    result = parallel_map([3, 1, 2], threads: 3) do |n|
      sleep n * 0.01
      n * 10
    end
    assert_equal [30, 10, 20], result
  end

  def test_同時に動くのは上限まで
    running = 0
    peak = 0
    lock = Mutex.new
    parallel_map(1..12, threads: 4) do
      lock.synchronize { peak = [peak, running += 1].max }
      sleep 0.01
      lock.synchronize { running -= 1 }
    end
    assert_equal 4, peak
  end

  def test_例外を呼び出し側へ伝える
    error = assert_raises(ArgumentError) do
      parallel_map([1, 2, 3], threads: 2) { |n| n == 2 ? raise(ArgumentError, "2 はだめ") : n }
    end
    assert_equal "2 はだめ", error.message
  end

  def test_空でも動く
    assert_empty parallel_map([], threads: 3) { raise "呼ばれないはず" }
  end
end
```

**使い方のまとめ**

- `["a", "b"].each_index.to_a` → `[0, 1]`：番号だけを取り出す
- `Thread.current.report_on_exception = false`：このスレッドで起きた例外を、画面に出さない。`value` で受け取れば、例外そのものは伝わる

### 14-5 ★★ 接続プール

データベースへの接続は、作るのに時間がかかり、数にも上限があります。作った接続を使い回す `ConnectionPool` を書いてください。第 23 章で、本物の接続に使います。

```ruby
# ch14/connection_pool_test.rb
require "minitest/autorun"
require_relative "connection_pool"

class ConnectionPoolTest < Minitest::Test
  def setup
    @created = 0
    @pool = ConnectionPool.new(size: 2, timeout: 0.05) { "接続#{@created += 1}" }
  end

  def test_使い終わった接続を使い回す
    3.times { @pool.with { |connection| assert_equal "接続1", connection } }
    assert_equal 1, @created
  end

  def test_必要になるまで作らない
    assert_equal 0, @created
  end

  def test_全部使用中なら待ってからあきらめる
    @pool.with do
      @pool.with do
        assert_raises(ConnectionPool::TimeoutError) { @pool.with { flunk } }
      end
    end
  end

  def test_例外が起きても返ってくる
    2.times { assert_raises(RuntimeError) { @pool.with { raise "失敗" } } }
    assert_equal 1, @created
  end

  def test_待っている間に空けば使える
    holders = Array.new(2) { Thread.new { @pool.with { sleep 0.02 } } }
    sleep 0.005
    assert(@pool.with { true })
    holders.each(&:join)
    assert_equal 2, @created
  end
end
```

ヒント：`Queue#pop(timeout: 秒)` は、時間切れになると `nil` を返します。

**使い方のまとめ**

- `queue.pop(true)`：空なら、待たずに `ThreadError` になる
- `raise`：`rescue` の中で、これだけを書くと、受け取った例外をもう一度投げる

### 14-6 ★★★ ワーカーを作り直すサーバー

Puma のマスターを、小さく作ります。次の動きをする `ch14/prefork.rb` を書いてください。

- 親が `TCPServer` を開いてから、子を 2 つ `fork` する。子は、引き継いだソケットで接続を受け取る
- 返事の本文に、自分のプロセス ID を入れる
- `kill -KILL` で子を 1 つ止めると、親が気づいて新しい子を作る
- 親に `TERM` を送ると、子が仕事を終えるのを待ってから、全員が終わる

`Process.wait(-1, Process::WNOHANG)` は、終わった子がいればその ID を、いなければ `nil` をすぐに返します。

**使い方のまとめ**

- `server.wait_readable(0.2)`：0.2 秒まで、接続が来るのを待つ。来なければ `nil`
- `server.accept_nonblock(exception: false)`：待たずに受け取る。ほかの子が先に受け取っていたら、`:wait_readable` が返る
- `Process.kill("TERM", pid)`、`Process.wait(pid)`：合図を送る、終わるのを待つ

---

[前へ：第3部 Web サーバーと Rack](README.md) ｜ [目次](../README.md) ｜ [次へ：第15章 Rack](ch15-rack.md)
