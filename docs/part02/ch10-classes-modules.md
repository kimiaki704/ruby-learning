# 第 10 章　クラスとモジュール：ふるまいを組み立てる

## この章のゴール

- クラスの中のデータを守り、外に見せる操作を選べる
- 金額やバージョンのような値を、`Data` で表せる
- メソッドが探される順番を説明できる
- 継承、モジュール、部品として持つ書き方を使い分けられる
- 時計や通信相手を外から渡し、テストしやすい形に書ける

## iOS の視点

第 6 章の演習で、TODO サーバーを HTTPS にしました。もとの処理に、`TCPSocket` の代わりに `SSLSocket` を渡しただけです。HTTP を読み書きするコードは、1 行も変えていません。

Swift なら、2 つの型が同じ protocol に準拠していなければ、差し替えられません。Ruby は型の宣言を見ません。`gets` と `write` に答えられる相手なら、何でも使えます。この考え方をダックタイピングと呼びます。

| Swift | Ruby |
| --- | --- |
| `struct` | `Data`（書き換えられない値） |
| `class` | `class` |
| `init(title:)` | `def initialize(title:)`。作るときは `new` を呼ぶ |
| `private(set) var balance` | `attr_reader :balance` |
| `static func` | `def self.名前` |
| `protocol` | 宣言はない。必要なメソッドに答えられればよい |
| protocol の `extension` | モジュールを `include` する |
| 既存の型への `extension` | クラスを開き直す |
| `override` | 目印はない。同じ名前で定義すると上書きになる |

## クラスを書く

### やってみよう：口座のクラス

```ruby
# ch10/account.rb
class Account
  class InsufficientFunds < StandardError; end   # 中に、関係するクラスを置ける

  attr_reader :balance                           # 読むだけのメソッドを作る

  def self.open_with_bonus = new(balance: 1000)  # Swift の static func

  def initialize(balance: 0)
    @balance = balance
  end

  def withdraw(amount)
    check(amount)
    raise InsufficientFunds, "残高が足りません" if amount > balance

    @balance -= amount
  end

  private                                        # ここから下は、外から呼べない

  def check(amount)
    raise ArgumentError, "金額は正の整数にしてください" unless amount.is_a?(Integer) && amount.positive?
  end
end

account = Account.open_with_bonus
account.withdraw(300)
puts account.balance

begin
  account.check(100)
rescue NoMethodError => error
  puts error.message
end
```

```text
700
private method 'check' called for an instance of Account
```

`@balance` は、外からは見えません。読ませたいものだけ `attr_reader` で公開します。書き込みも許すなら `attr_accessor` ですが、必要になるまで使わないでください。残高を外から直接書き換えられると、`withdraw` の検査が無意味になります。

### 書き換えるときの `self.`

```ruby
# ch10/setter.rb
class Task
  attr_accessor :title        # title と title= の 2 つのメソッドを作る

  def initialize(title)
    @title = title
  end

  def rename_wrong(new_title)
    title = new_title         # ローカル変数 title を作っただけ
  end

  def rename(new_title)
    self.title = new_title    # メソッド title= を呼ぶ
  end
end

task = Task.new("牛乳を買う")
task.rename_wrong("卵を買う")
puts task.title
task.rename("卵を買う")
puts task.title
```

```text
牛乳を買う
卵を買う
```

`title = …` は、ローカル変数への代入として読まれます。Rails のモデルでも起きる、よくある間違いです。`ruby -w` で動かすと、使われていない変数として警告してくれます。

### private は「自分自身からだけ」

Swift の `private` とは、範囲の決め方が違います。

- 呼べるのは、`check(100)` や `self.check(100)` のように、自分自身に対してだけ
- 子クラスからも呼べる
- 同じクラスでも、別のインスタンスには呼べない
- `account.send(:check, 100)` と書けば、外からでも呼べる

最後の点から分かるように、Ruby の `private` は攻撃を防ぐ壁ではありません。「変えるかもしれないので、使わないで」と伝える印です。

### ログに出してよいものを選ぶ

`p` やエラーログは、何もしなければすべてのインスタンス変数を表示します。パスワードがログに残る事故は、こうして起きます。Ruby 4.0 では、表示する変数を選べます。

```ruby
# ch10/db_config.rb
class DbConfig
  def initialize(host:, password:)
    @host = host
    @password = password
  end

  private

  def instance_variables_to_inspect = [:@host]  # p やログに出すものだけを選ぶ
end

p DbConfig.new(host: "db.example.com", password: ENV.fetch("DB_PASSWORD", "未設定"))
```

```text
#<DbConfig:0x00007f29d1fdad20 @host="db.example.com">
```

## 値を表すクラス：Data

金額、期間、バージョン番号。こうした値は、作ったあとに変わらないほうが安全です。`Data` は、書き換えられない値のクラスを作ります。

```ruby
# ch10/money.rb
Money = Data.define(:amount, :currency) do
  def initialize(amount:, currency: "JPY")
    super(amount: Integer(amount), currency: currency)  # 作る前に検査と変換
  end

  def +(other)
    raise ArgumentError, "通貨が違います" unless currency == other.currency

    with(amount: amount + other.amount)                 # 一部を変えた新しい値
  end

  def to_s = "#{amount} #{currency}"
end

price = Money.new(amount: 1000)
fee = Money.new(amount: "500")

puts price + fee
p price
p price == Money.new(amount: 1000)                      # 中身が同じなら等しい

begin
  price.instance_variable_set(:@amount, 0)
rescue FrozenError => error
  puts error.message
end
```

```text
1500 JPY
#<data Money amount=1000, currency="JPY">
true
can't modify frozen Money: #<data Money amount=1000, currency="JPY">
```

`+` も、ふつうのメソッドとして定義できます。`price + fee` は `price.+(fee)` と同じ意味です。

似たものに `Struct` があります。

|  | `Data` | `Struct` |
| --- | --- | --- |
| 作ったあとの書き換え | できない | できる |
| 値が足りないとき | エラー | `nil` が入る |
| `==` | 中身を比べる | 中身を比べる |

迷ったら `Data` を選んでください。`Struct` は、古いコードでよく見かけます。

## メソッドはどこから来るか

継承もモジュールも、メソッドを探す列に並べる仕組みです。

![メソッドの探し方 · 下の lookup.rb の例](../images/ch10-1.png)

```ruby
# ch10/lookup.rb
module Loud
  def greet = "#{super}!!"
end

class User
  def greet = "こんにちは"
end

class Admin < User
  include Loud
end

admin = Admin.new
puts admin.greet
p Admin.ancestors
```

```text
こんにちは!!
[Admin, Loud, User, Object, Kernel, BasicObject]
```

`ancestors` は、探される順番そのものです。`super` は、列の次にある同じ名前のメソッドを呼びます。

Rails のコードで「このメソッドはどこにあるのか」と思ったら、本人に聞けます。`admin.method(:greet).owner` は定義したクラスかモジュールを、`source_location` はファイル名と行番号を返します。

### モジュールの入れ方

| 書き方 | 入る場所 | 使いどころ |
| --- | --- | --- |
| `include` | 自分のクラスのすぐ次 | 共通の機能を足す |
| `prepend` | 自分のクラスの手前 | もとのメソッドの前後に処理を足す |
| `extend` | クラス自身 | `User.find` のようなクラスのメソッドを足す |

### やってみよう：each を 1 つ書いて、数十個手に入れる

```ruby
# ch10/team.rb
class Team
  include Enumerable    # each があれば、残りは Enumerable が用意する

  def initialize(*names)
    @names = names
  end

  def each(&block)
    @names.each(&block)
    self
  end
end

team = Team.new("山田", "佐藤", "鈴木")
p team.map(&:length)
p team.include?("佐藤")
p team.sort.first
p team.each_slice(2).to_a
```

```text
[2, 2, 2]
true
"佐藤"
[["山田", "佐藤"], ["鈴木"]]
```

同じ仕組みのモジュールに `Comparable` があります。大小を比べる `<=>` を 1 つ書くと、`<`、`>=`、`between?` などが使えるようになります。

### 継承より、部品として持つ

継承を使うのは、「A は B の一種だ」と言い切れるときだけにします。機能を借りたいだけなら、その機能を持つオブジェクトを、部品として中に持ちます。

モジュールも増やしすぎに注意してください。十個も `include` したクラスでは、メソッドがどこから来たのか、読む人が追えなくなります。

### 既存のクラスを開き直す

```ruby
class Integer
  def minutes = self * 60
end

5.minutes        # 300
```

Rails の `3.days` も、この方法で足されています。Swift の `extension` に似ていますが、もとからあるメソッドの上書きまでできてしまいます。プログラム全体に影響するので、自分のコードでは避けてください。

## ダックタイピングと protocol の違い

行数を数えるメソッドに、種類の違う 3 つのものを渡してみます。

```ruby
# ch10/line_counter.rb
require "stringio"

def count_lines(source)
  source.each_line.count                             # 必要なのは each_line だけ
end

File.open(__FILE__) { |file| puts count_lines(file) }   # ファイル
puts count_lines(StringIO.new("a\nb\nc\n"))             # ファイルに見せた文字列
puts count_lines("a\nb\n")                              # 文字列そのもの

begin
  count_lines(42)
rescue NoMethodError => error
  puts error.message
end
```

```text
16
3
2
undefined method 'each_line' for an instance of Integer
```

`count_lines` は、相手が何者かを調べていません。`each_line` に答えられれば動き、答えられなければ、その場で失敗します。

|  | Swift の protocol | Ruby |
| --- | --- | --- |
| 準拠の宣言 | 必要 | いらない |
| 合わない相手に気づくとき | コンパイルしたとき | 実行したとき |
| 標準のクラスを差し替える | 準拠を追加する | 同じ名前のメソッドがあればよい |

気づくのが遅いぶんは、テストで補います。`is_a?(File)` のように種類を調べると、`StringIO` を渡せなくなり、テストまで書きにくくなります。

`StringIO` は、メモリの中の文字列を、ファイルやソケットのように読み書きできるクラスです。この後の章でも、テストのたびに使います。

## 外から渡す：テストしやすい形

今の時刻、乱数、通信、ファイル。この 4 つは、実行のたびに結果が変わります。クラスの中で直接呼ぶと、テストで結果を決められません。

```ruby
# ch10/shop.rb
class Shop
  def initialize(clock: -> { Time.now })             # ふだんは本物の時計を使う
    @clock = clock
  end

  def open? = @clock.call.hour.between?(9, 17)
end

morning = Shop.new(clock: -> { Time.new(2026, 12, 25, 10, 0) })
night = Shop.new(clock: -> { Time.new(2026, 12, 25, 22, 0) })
p morning.open?
p night.open?
```

```text
true
false
```

外から受け取り、本物を既定値にしておきます。使う側は `Shop.new` だけで済み、テストのときだけ時刻を固定できます。演習 9-4 の `TtlCache` も、同じ形でした。

アプリのテストで、API クライアントを偽物に差し替えるのと同じ考え方です。Ruby では protocol を用意する必要がなく、lambda を 1 つ渡すだけで済みます。

## まとめ

- 公開するのは必要な操作だけにする。変わらない値には `Data` を使う
- メソッドは `ancestors` の順に探される。`super` は列の次を呼ぶ
- 継承は「A は B の一種」と言えるときだけ。機能を借りるなら、部品として持つ
- 種類ではなく、何に答えられるかで受け取る
- 時刻や通信は外から渡し、本物を既定値にしておく

## 演習課題

### 10-1 ★ 呼ばれる順番

何が表示されるか、予想してから実行してください。次に `Cached` の `include` を `prepend` に変えるとどうなるか、もう一度予想します。

```ruby
# ch10/who.rb
module Logged
  def who = "Logged > #{super}"
end

module Cached
  def who = "Cached > #{super}"
end

class Base
  def who = "Base"
end

class Child < Base
  include Logged
  include Cached

  def who = "Child > #{super}"
end

puts Child.new.who
```

### 10-2 ★ private はどこまで呼べるか

(a) から (e) のうち、例外になるのはどれですか。理由も書いてください。

```ruby
# ch10/secret.rb
class Parent
  private

  def secret = "秘密"
end

class Child < Parent
  def by_name = secret
  def by_self = self.secret
  def of(other) = other.secret
end

child = Child.new
tries = {
  "(a)" => -> { child.by_name },
  "(b)" => -> { child.by_self },
  "(c)" => -> { child.of(Child.new) },
  "(d)" => -> { child.secret },
  "(e)" => -> { child.send(:secret) }
}
tries.each do |label, action|
  puts "#{label} #{action.call}"
rescue NoMethodError => error
  puts "#{label} #{error.class}"
end
```

### 10-3 ★★ アプリのバージョンを比べる

強制アップデートの判定に使う `AppVersion` を、`Data` と `Comparable` で書いてください。文字列のまま比べると、`"1.10.0"` は `"1.9.3"` より小さいことになってしまいます。

```ruby
# ch10/app_version_test.rb
require "minitest/autorun"
require_relative "app_version"

class AppVersionTest < Minitest::Test
  def v(text) = AppVersion.parse(text)

  def test_数として比べる
    assert_operator v("1.10.0"), :>, v("1.9.3")  # 文字列のまま比べると逆になる
    assert_operator v("2.0.0"), :>, v("1.99.99")
  end

  def test_足りない桁は0とみなす
    assert_equal v("2.0.0"), v("2")
    assert_equal "2.1.0", v("2.1").to_s
  end

  def test_並べ替えと範囲
    assert_equal %w[1.2.0 1.9.3 1.10.0], %w[1.10.0 1.2.0 1.9.3].map { |t| v(t) }.sort.map(&:to_s)
    assert v("1.5.0").between?(v("1.0.0"), v("2.0.0"))
  end

  def test_Hashのキーになる
    notes = { v("2.0") => "新しい画面" }
    assert_equal "新しい画面", notes[v("2.0.0")]
  end

  def test_書き換えられない
    refute_respond_to v("1.0.0"), :major=
  end

  def test_読めない文字列は例外にする
    ["", "1.", "1.2.3.4", "1.a", "v1.0", "1.0\n"].each do |text|
      assert_raises(ArgumentError, text.inspect) { v(text) }
    end
  end

  def test_違う型とは比べられない
    assert_raises(ArgumentError) { v("1.0.0") < "2.0.0" }
  end
end
```

### 10-4 ★★ ログを Enumerable にする

演習 8-4 の `parse_line` を使い、アクセスログ全体を表す `AccessLog` を書いてください。`each` を 1 つ定義すれば、残りは `Enumerable` が用意してくれます。1 件を表す `Entry` は `Data` で作り、`500` 以上なら真になる `error?` を持たせます。

```ruby
# ch10/access_log_test.rb
require "minitest/autorun"
require "stringio"
require_relative "access_log"

class AccessLogTest < Minitest::Test
  TEXT = <<~LOG
    2026-12-25T09:00:00+09:00 GET /todos 200 512 12.3ms
    2026-12-25T09:00:01+09:00 POST /todos 201 47 31.0ms
    これは壊れた行です
    2026-12-25T09:00:02+09:00 GET /todos/1 500 21 1203.5ms
  LOG

  def setup
    @log = AccessLog.new(StringIO.new(TEXT))
  end

  def test_壊れた行を飛ばして数える
    assert_equal 3, @log.count
  end

  def test_Enumerableのメソッドが使える
    assert_equal ["/todos", "/todos", "/todos/1"], @log.map(&:path)
    assert_equal 1203.5, @log.max_by(&:ms).ms
    assert_equal({ 200 => 1, 201 => 1, 500 => 1 }, @log.map(&:status).tally)
  end

  def test_エントリに聞ける
    assert_equal [false, false, true], @log.map(&:error?)
  end

  def test_何度でも読める
    assert_equal @log.count, @log.count
    assert_equal "/todos", @log.first.path
  end

  def test_文字列も渡せる
    assert_equal 3, AccessLog.new(TEXT).count
  end
end
```

「何度でも読める」のテストは、おそらく最初は失敗します。ファイルや `StringIO` が、読み終えた位置を覚えているからです。先頭へ戻すメソッドを探してください。

**使い方のまとめ**

- `[].respond_to?(:rewind)` → `false`：そのメソッドを持っているか

### 10-5 ★★ 出力の形式を差し替える

集計結果を、文章・JSON・LTSV（`名前:値` をタブでつないだ形）の 3 通りで出せるようにしてください。それぞれを `render(rows)` に答えるクラスにします。形式の名前からクラスを選ぶ `Reports.build` も作ります。

```ruby
# ch10/reports_test.rb
require "minitest/autorun"
require_relative "reports"

class ReportsTest < Minitest::Test
  ROWS = [{ path: "/todos", count: 120, p95: 31.04 }, { path: "/login", count: 8, p95: 210.0 }].freeze

  def test_文章の形
    assert_equal "   120      31.0ms  /todos\n     8     210.0ms  /login\n", Reports.build("text").render(ROWS)
  end

  def test_JSONの形
    assert_equal ROWS, JSON.parse(Reports.build("json").render(ROWS), symbolize_names: true)
  end

  def test_LTSVの形
    assert_equal "path:/todos\tcount:120\tp95:31.04", Reports.build("ltsv").render(ROWS).lines(chomp: true).first
  end

  def test_どの形式も空の表を扱える
    %w[text json ltsv].each do |name|
      assert_kind_of String, Reports.build(name).render([])
    end
  end

  def test_知らない形式は例外にする
    error = assert_raises(ArgumentError) { Reports.build("Kernel") }
    assert_match(/text、json、ltsv/, error.message)
  end
end
```

`Object.const_get(name).new` と書けば、名前からクラスを直接作れます。利用者が形式を指定できるとき、この書き方はなぜ危険でしょうか。

**使い方のまとめ**

- `{ csv: 1, json: 2 }.keys` → `[:csv, :json]`：キーだけの配列
- `JSON.pretty_generate(rows)`：人が読みやすいように、改行と字下げを付けた JSON にする

### 10-6 ★★★ キャッシュに上限を付ける

演習 9-4 の `TtlCache` は、キーが増え続けるとメモリを使い切ります。`ch10/ttl_cache.rb` に、次の条件を満たす版を書いてください。

- `TtlCache.new(max_size: 1000)` のように上限を受け取る。超えたら、最も長く使われていないものから捨てる
- 複数のスレッドから使っても壊れない。`Mutex` で守る
- 1 つのキーの計算が遅くても、ほかのキーの読み書きを止めない

ヒント：Hash は、入れた順に並びます。一度消して入れ直すと、最後に移ります。

**使い方のまとめ**

- `{ a: 1, b: 2 }.shift` → `[:a, 1]`：先頭の組を取り出し、元の Hash から消す

`Mutex` の使い方は、演習 3-3 にまとめてあります。

---

[前へ：第9章 メソッドとブロック](ch09-methods-blocks.md) ｜ [目次](../README.md) ｜ [次へ：第11章 コレクション](ch11-collections.md)
