# 第 43 章　テスト戦略：何を、どの大きさで確かめるか

## この章のゴール

- よいテストの条件を、1 文で言える
- 単体・結合・E2E を、向き不向きで選び分けられる
- 境界と組み合わせの表から、確かめる値を選べる
- 代役（テストダブル）を、使う所と使わない所を分けて用意できる
- 落ちたり通ったりするテストの原因を見つけて、直せる

## iOS の視点

XCTest と XCUITest を書いたことがあれば、下地はもうあります。UI テストを増やしすぎて CI が 40 分かかるようになり、落ちても「もう一度流せば通るよ」と言われる。そんな経験はありませんか。

サーバーでも、同じことが起きます。違いは 2 つあります。

- 画面を動かさなくても、**リクエストを送れば、ほとんどのことを確かめられる**
- データベースという、大きくて速い本物が手元にある。代役にしなくてよい

テストは、第 2 部からずっと書いてきました。この章では、「何を、どれだけ書くか」を考えます。

## よいテストとは

**動きが変わったら落ちる。中身を書き換えただけなら、落ちない。** これだけです。

```ruby
# 中身を確かめている。変数の名前を変えただけで落ちる
assert_equal 1_280, cart.instance_variable_get(:@total)

# 動きを確かめている
assert_equal 1_280, cart.total
```

動きが変わっても落ちないテストは、役に立ちません。中身を直すたびに落ちるテストは、じゃまになって、やがて消されます。

テストが書きにくいときは、設計からの知らせです。準備に 30 行もかかるなら、その部品は、多くを知りすぎています（第 29 章）。

## 3 つの大きさ

![E2E は少なく、結合を厚く、単体は細かく。この教材のアプリで測った速さ付き](../images/ch43-1.png)

| 大きさ | 得意 | 苦手 |
| --- | --- | --- |
| 単体 | 条件が多い計算。落ちたとき、原因がすぐ分かる | 部品のつながり |
| 結合 | リクエストから、データベース、応答まで。権限や検証の抜け | JavaScript の動き |
| E2E | 本物のブラウザで、利用者の流れが最後まで通ること | 遅い。落ちた原因が分かりにくい |

選び方は、**確かめられる中で、いちばん小さいもの**です。

Rails のアプリでは、結合が厚くなります。モデルとコントローラの仕事の多くが、つなぐことだからです。E2E は、「これが止まったら仕事にならない」という流れだけを、5〜10 本に絞ります。

## どこから書くか

全部は書けません。**壊れたときの困り方**と、**壊れやすさ**を掛けて、大きい順に書きます。

- 先に書く：お金、権限、消える操作、外から届くデータ、何度も直している所
- あとでよい：見た目、一度しか使わない道具、フレームワークがしてくれること

`belongs_to` が動くかどうかは、Rails のテストが確かめています。確かめるのは、**自分が決めたこと**です。

## どの値で確かめるか

### 境界

「15 文字以上」なら、14 と 15 を試します。10 と 100 を試しても、`>` と `>=` の書き間違いには気づけません。間違いは、境目で起きるからです。

- 数：境目の 1 つ手前と、ちょうど。0 と 1
- 並び：空、1 つ、たくさん、最後の 1 つ
- 時刻：今日の終わりと、明日の始まり。月末、うるう日、夏時間のある国

### 組み合わせ

条件が 2 つ以上あるときは、表にします。送料の決まりが、次のとおりだとします。

> 600 円。北海道と沖縄は 1,200 円。合計が 5,000 円以上なら、600 円引く。冷蔵は、いつでも 300 円足す。合計は 1 円以上。

|  | 5,000 円より下 | 5,000 円以上 |
| --- | --- | --- |
| ふつうの所 | 600 | 0 |
| 遠い所 | 1,200 | 600 |
| ふつうの所、冷蔵 | 900 | 300 |

表にすると、「無料のときも、冷蔵の 300 円はかかるの？」という質問が、**書く前に**出てきます。仕様の穴を見つけるのも、テストの仕事です。

### カバレッジは、下限を見るもの

テストが通った行の割合を、カバレッジといいます。この送料に、思いつくまま 5 本のテストを書いてみました。1,000 円、8,000 円、北海道、冷蔵、マイナス 1 円。行も、枝分かれも、**100 %** です。

ところが、わざと壊した 7 種類の送料に、このテストを流すと、**1 つも落ちませんでした。** 境目の 5,000 円も、沖縄も、「遠い所で 5,000 円以上」も、試していないからです。

カバレッジが低い所は、確かめていないと言い切れます。高い所は、何も言えません。数字を目標にせず、**抜けを探す地図**として使ってください。

本当に見張れているかは、わざと壊してみると分かります（演習 43-3、43-6）。

## テストのデータ

落ちたテストを開いた人は、あなたの頭の中を知りません。**なぜその答えになるかが、テストの中だけで分かる**ように書きます。

```ruby
# 分かりにくい。なぜ 0 円なのか、別のファイルを見ないと分からない
assert_equal 0, fee_for(orders(:one))

# 分かる。関係のある値だけが見えている
assert_equal 0, fee(total: 5_000)
```

関係のない値は、補助メソッドの初期値に隠します。`fee` は、都道府県を書かなければ「東京都」とみなします。

## 代役

本物の代わりに置く部品を、**テストダブル**といいます。

| 種類 | すること | 例 |
| --- | --- | --- |
| スタブ | 決まった答えを返す | 「403 を返す API」 |
| モック | 呼ばれ方を確かめる | 「1 回だけ呼ばれたか」 |
| フェイク | 簡単に作った本物 | 送った通知を、配列にためる `FakePush`（第 39 章） |

使うのは、**自分では決められないもの**だけにします。外の通信、いまの時刻、乱数、お金の動く仕事です。

自分のモデルやデータベースは、本物を使います。代役だらけのテストは、代役どうしの会話を確かめているだけで、本物が壊れても通ってしまいます。

### 通信は、いちばん薄い所で切る

演習 37-5 で、通信する所だけを `source` に切り出しました。どこで切るかで、テストの値打ちが変わります。

| 切る所 | 代役が返すもの | 確かめられること |
| --- | --- | --- |
| `PostalCode` を丸ごと | 住所 | 何も。いちばん大切な部品が消える |
| 通信の部品だけ | 相手が返す JSON の文字列 | 番号の直し方、JSON の読み方、失敗の扱い |

後ろの切り方なら、相手とのやりとり以外は全部、本物が動きます。

### 代役は、うそをつく

相手の API が変わっても、代役は昔のままです。テストは全部通り、本番だけが壊れます。

そこで、**同じテストを、代役と本物の両方に流します。** 代役のほうはいつも、本物のほうは 1 日に 1 回だけ。約束が破れたら、本物のほうが教えてくれます（演習 43-4）。

## 落ちたり、通ったりするテスト

いちばんやっかいなのが、これです。「もう一度流せば通る」に慣れると、本物の失敗も見逃します。

| 原因 | 例 | 直し方 |
| --- | --- | --- |
| 時刻 | 午後に落ちる。月末に落ちる | 時刻を外から渡す。Rails なら `travel_to` |
| 順番 | ほかのテストの残り物に頼っている | 毎回、自分で用意する |
| 並び | `ORDER BY` のない SQL の結果を、順番ごと比べる | 並び順を決めるか、並べ替えてから比べる |
| 待ち方 | `sleep 0.1` で、終わったことにする | 終わりの知らせを待つ。上限も付ける |
| 乱数 | たまに同じ値が出る | 種を決める。**本体の間違いのこともある** |
| 取り合い | 同じポートや、同じファイルを使う | 空いているものを、その場でもらう |

Minitest は、毎回順番を変えて実行します。残り物に頼るテストを、あぶり出すためです。落ちた順番は、`--seed` で再現できます。

```text
Run options: --seed 6565
```

直せないまま、残しておかないでください。消すか、直すかです。信じられないテストは、ないより悪いものです。

## いつ書くか

決まりは 1 つだけ、守ってください。**バグを直す前に、そのバグで落ちるテストを書く。** 直ったことの証拠になり、同じバグは二度と戻ってきません。

先に書くか、あとで書くかは、好みで決めてかまいません。入力と答えがはっきりしているものは、先に書くと、考えがまとまります。画面のように、作りながら決めるものは、あとからで十分です。

## まとめ

- 動きが変わったら落ち、中身を書き換えただけなら落ちない
- 確かめられる中で、いちばん小さい大きさを選ぶ
- 境目の両側と、組み合わせの表で、値を決める
- 代役は、自分で決められないものだけ。同じテストを本物にも流す
- 落ちたり通ったりするテストは、残さない

## 演習課題

### 43-1 ★ 大きさを選ぶ

それぞれ、単体・結合・E2E の、どれで確かめますか。理由も書いてください。

1. 送料の計算
2. 見るだけの人が、タスクを消そうとすると 403 になる
3. CSV の 3 行目がおかしいと、「3 行目」と出る
4. 締め切りの近い順に並ぶ
5. 登録してから、最初のタスクを終わらせるまで
6. 「消す」を押すと、確認が出て、やめると消えない
7. 外の決済サービスが止まっているとき、注文は残り、あとでやり直せる
8. ボタンの色

### 43-2 ★ 値を選ぶ

次の決まりを確かめる値を、できるだけ少なく選んでください。

1. 名前は 1 文字以上、50 文字まで。前後の空白は消す
2. 締め切りが昨日までで、終わっていないものは「期限切れ」
3. 1 ページに 20 件。20 件より多ければ「次へ」を出す

### 43-3 ★★ 壊れた送料を見つける

本文の送料の決まりに、テストを書いてください。次の 3 つのファイルを写します。`broken_fees.rb` には、わざと間違えた実装が 7 つ入っています。**写したら、読まないでください。**

```ruby
# ch43/shipping_fee.rb　送料を決める
module ShippingFee
  FAR = %w[北海道 沖縄県].freeze
  FREE_FROM = 5_000

  def self.call(total:, prefecture:, cool: false)
    raise ArgumentError, "合計は 1 円以上です" unless total > 0

    fee = FAR.include?(prefecture) ? 1_200 : 600
    fee -= 600 if total >= FREE_FROM
    cool ? fee + 300 : fee
  end
end
```

```ruby
# ch43/broken_fees.rb　環境変数 BROKEN の番号で、わざと壊した送料に差し替える
require_relative "shipping_fee"

BROKEN_FEES = {
  1 => ->(total, prefecture, cool) { fee(prefecture, total > 5_000) + (cool ? 300 : 0) },
  2 => ->(total, prefecture, cool) { fee(prefecture, total >= 5_000) + (cool && total < 5_000 ? 300 : 0) },
  3 => ->(total, prefecture, cool) { fee(prefecture.sub("沖縄県", "東京都"), total >= 5_000) + (cool ? 300 : 0) },
  4 => ->(total, prefecture, cool) { (total >= 5_000 ? 0 : fee(prefecture, false)) + (cool ? 300 : 0) },
  5 => ->(total, prefecture, cool) { fee(prefecture, total + (cool ? 300 : 0) >= 5_000) + (cool ? 300 : 0) },
  6 => ->(total, prefecture, cool) { fee(prefecture, total >= 5_000) + (cool ? (prefecture == "北海道" ? 600 : 300) : 0) },
  7 => ->(total, prefecture, cool) { total.zero? ? 600 : fee(prefecture, total >= 5_000) + (cool ? 300 : 0) }
}.freeze

def fee(prefecture, free) = (%w[北海道 沖縄県].include?(prefecture) ? 1_200 : 600) - (free ? 600 : 0)

if (broken = BROKEN_FEES[ENV["BROKEN"].to_i])
  ShippingFee.define_singleton_method(:call) do |total:, prefecture:, cool: false|
    raise ArgumentError if total.negative? || (total.zero? && ENV["BROKEN"] != "7")

    broken.call(total, prefecture, cool)
  end
end
```

```ruby
# ch43/judge.rb　テストを、正しい実装と、壊れた実装に流す
require "open3"
require "rbconfig"

test_file = File.join(__dir__, "shipping_fee_test.rb")
results = (0..7).to_h do |number|
  _, status = Open3.capture2e({ "BROKEN" => number.to_s }, RbConfig.ruby, test_file)
  [number, status.success?]
end

puts results[0] ? "正しい実装: 通りました" : "正しい実装なのに、落ちました"
missed = results.select { |number, passed| number.positive? && passed }.keys
puts missed.empty? ? "壊れた 7 つを、全部見つけました" : "見逃した番号: #{missed.join("、")}"
exit results[0] && missed.empty?
```

`ch43/shipping_fee_test.rb` を作り、`require_relative "broken_fees"` と書いてから、`ruby ch43/judge.rb` で確かめます。正しい実装では通り、7 つ全部で落ちれば合格です。

### 43-4 ★★ 郵便番号から住所を引く

郵便番号を調べる API（[zipcloud](https://zipcloud.ibsnet.co.jp/doc/api)）を使う `PostalCode` を書いてください。

```ruby
# ch43/postal_code_test.rb
require "minitest/autorun"
require_relative "postal_code"

# 手元の代役。決まった番号だけを知っている
class FakePostalSource
  KNOWN = { "7830060" => %w[高知県 南国市 蛍が丘] }.freeze

  attr_reader :asked

  def initialize = @asked = []

  def fetch(digits)
    @asked << digits
    found = KNOWN[digits]&.then { |parts| [%w[address1 address2 address3].zip(parts).to_h] }
    JSON.generate(status: 200, message: nil, results: found)
  end
end

# 代役と本物の、両方が守る約束
module PostalSourceContract
  def test_知っている番号なら_住所が入った_JSON_を返す
    result = JSON.parse(source.fetch("7830060"))
    assert_equal 200, result["status"]
    assert_equal %w[高知県 南国市 蛍が丘], result["results"].first.values_at("address1", "address2", "address3")
  end

  def test_ない番号なら_results_は_null
    result = JSON.parse(source.fetch("0000000"))
    assert_equal [200, nil], result.values_at("status", "results")
  end
end

class FakePostalSourceTest < Minitest::Test
  include PostalSourceContract

  def source = FakePostalSource.new
end

# 本物へは、ふだんは行かない。REAL=1 を付けたときだけ
class HttpPostalSourceTest < Minitest::Test
  include PostalSourceContract

  def setup = (skip "REAL=1 で実行します" unless ENV["REAL"])
  def source = PostalCode::HttpSource.new
end

class PostalCodeTest < Minitest::Test
  def test_住所を_1_つの文字にする
    assert_equal "高知県南国市蛍が丘", PostalCode.new(source: FakePostalSource.new).address("7830060")
  end

  def test_書き方の違いは_直してからたずねる
    fake = FakePostalSource.new
    ["783-0060", " 7830060 ", "７８３－００６０"].each { |code| PostalCode.new(source: fake).address(code) }
    assert_equal ["7830060"], fake.asked.uniq
  end

  def test_見つからなければ_nil
    assert_nil PostalCode.new(source: FakePostalSource.new).address("0000000")
  end

  def test_形がおかしければ_たずねない
    fake = FakePostalSource.new
    ["", "12", "12345678", "abcdefg", nil].each do |code|
      assert_raises(PostalCode::Invalid) { PostalCode.new(source: fake).address(code) }
    end
    assert_empty fake.asked
  end

  def test_相手の調子が悪いことは_呼ぶ側に_1_種類で伝える
    ["<html>503</html>", '{"status":500,"message":"エラー","results":null}'].each do |body|
      source = Object.new.tap { |object| object.define_singleton_method(:fetch) { |_| body } }
      assert_raises(PostalCode::Unavailable) { PostalCode.new(source:).address("7830060") }
    end
  end

  def test_つながらないときも_同じ例外
    closed = TCPServer.open("127.0.0.1", 0) { |server| server.addr[1] }
    source = PostalCode::HttpSource.new("http://127.0.0.1:#{closed}")
    assert_raises(PostalCode::Unavailable) { PostalCode.new(source:).address("7830060") }
  end
end
```

`PostalSourceContract` は、代役と本物の両方に流れます。ふだんは代役だけです。`REAL=1 ruby ch43/postal_code_test.rb` とすると、本物にも聞きに行きます。相手に迷惑をかけないよう、続けて何度も流さないでください。

### 43-5 ★★ ときどき落ちるテスト

次のテストには、「ときどき落ちる」原因が 5 つ入っています。1 つずつ言い当てて、直してください。本体のほうを直してもかまいません。

```ruby
# ch43/flaky_test.rb　ときどき落ちるテスト。直すためのコード
require "minitest/autorun"
require "socket"
require "tmpdir"

class Greeting
  def self.message = Time.now.hour < 12 ? "おはようございます" : "こんにちは"
end

class Counter
  @@count = 0
  def self.up = @@count += 1
  def self.count = @@count
end

class Coupon
  def self.issue = format("%04d", rand(10_000))
end

class Notifier
  def initialize = @sent = []
  attr_reader :sent

  def deliver(text) = Thread.new { sleep(rand / 50) and @sent << text }
end

class FlakyTest < Minitest::Test
  def test_1_あいさつ = assert_equal("おはようございます", Greeting.message)

  def test_2_数える前は_0 = assert_equal(0, Counter.count)

  def test_2_数えると増える
    Counter.up
    assert_equal 1, Counter.count
  end

  def test_3_クーポンは重ならない
    codes = Array.new(100) { Coupon.issue }
    assert_equal codes.uniq, codes
  end

  def test_4_知らせが届く
    notifier = Notifier.new
    notifier.deliver("牛乳を買う")
    sleep 0.01
    assert_equal ["牛乳を買う"], notifier.sent
  end

  def test_5_待ち受ける
    server = TCPServer.new("127.0.0.1", 9_345)
    client = TCPSocket.new("127.0.0.1", 9_345)
    assert_equal 9_345, client.peeraddr[1]
  ensure
    [client, server].compact.each(&:close)
  end
end
```

```ruby
# ch43/repeat.rb　テストを、順番を変えながら何度も流す。例: ruby ch43/repeat.rb ch43/flaky_test.rb 30
require "open3"
require "rbconfig"

file = ARGV.fetch(0)
times = ARGV.fetch(1, 30).to_i
failures = Hash.new { |hash, name| hash[name] = [] }
times.times do |seed|
  output, = Open3.capture2e(RbConfig.ruby, file, "--seed", seed.to_s)
  output.scan(/^\S+Test#(test_\S+)/).flatten.uniq.each { |name| failures[name] << seed }
end
failures.sort.each { |name, seeds| puts "#{name}: #{seeds.size}/#{times} 回（例: --seed #{seeds.first}）" }
puts "#{times} 回、1 度も落ちませんでした" if failures.empty?
exit failures.empty?
```

手元で 30 回流したところ、落ちたのは 3 つでした。残りの 2 つは、流した時刻と、まわりの様子によって落ちます。どんなときでしょうか。

**使い方のまとめ**

- `SecureRandom.alphanumeric(10)`：英字と数字だけの、でたらめな 10 文字。`require "securerandom"` が要る
- `thread.join(5)`：5 秒まで、終わるのを待つ。終わらなければ `nil` が返る
- `TCPServer.new("127.0.0.1", 0)`：空いている番号を、OS に選んでもらう。選ばれた番号は `server.addr[1]`

### 43-6 ★★★ テストをテストする

43-3 では、壊れた実装を人が用意しました。これを、自動で作ります。コードを 1 か所だけ変えたもの（変異体）を作り、テストが気づくかを見る、ミューテーションテストです。

```ruby
# ch43/mutator_test.rb
require "minitest/autorun"
require_relative "mutator"

class MutatorTest < Minitest::Test
  def test_1_か所ずつ変える
    assert_equal ["a >= 1", "a > 2"], codes("a > 1")
    assert_equal ["a < 5_000", "a <= 5001"], codes("a <= 5_000")
  end

  def test_かつと_またはを_入れ替える
    assert_equal ["a || b"], codes("a && b")
    assert_equal ["a && b || c", "a || b && c"].sort, codes("a || b || c").sort
  end

  def test_真偽と_足し算引き算
    assert_equal ["x = false"], codes("x = true")
    assert_equal ["a - b"], codes("a + b")
    assert_empty codes("-a")
  end

  def test_日本語があっても_ずれない
    mutant = Mutator.new("# 送料\nname = \"沖縄県\"; free = total > 0\n").mutants.first
    assert_equal [2, ">", ">="], [mutant.line, mutant.from, mutant.to]
    assert_includes mutant.code, "name = \"沖縄県\"; free = total >= 0"
  end

  def test_文字やコメントの中は_変えない
    assert_empty codes("\"1 > 0\" # 1 > 0")
  end

  private

  def codes(code) = Mutator.new(code).mutants.map(&:code)
end
```

合格したら、変異体ごとにテストを流し、**気づかれなかったもの**を報告する `ch43/survivors.rb` も書いてください。43-3 のテストに向けて走らせます。

**使い方のまとめ**

```ruby
require "prism"

class Finder < Prism::Visitor
  def visit_call_node(node)
    place = node.message_loc   # 「>」のような、名前の部分
    p [node.name, place.slice, place.start_offset, place.length]
    super
  end
end

Prism.parse("a > 1").value.accept(Finder.new)
```

```text
[:>, ">", 2, 1]
[:a, "a", 0, 1]
```

- `visit_and_node`、`visit_or_node`：`&&` と `||`。記号の場所は `node.operator_loc`
- `visit_true_node`、`visit_false_node`、`visit_integer_node`：`true`、`false`、整数。整数の値は `node.value`
- `start_offset` と `length`：文字ではなく、バイトで数える。日本語があるときは、`code.b` にしてから切りはりする
- `FileUtils.cp_r("ch43/.", dir)`：フォルダーの中身を、全部写す。`require "fileutils"` が要る
- `spawn("ruby", file, out: File::NULL, err: File::NULL)`：別のプロセスで動かし、出力を捨てる。終わり方は `Process.wait2(pid).last.success?`

---

[前へ：第9部 品質と性能](README.md) ｜ [目次](../README.md) ｜ [次へ：第44章 Rails のテスト](ch44-rails-testing.md)
