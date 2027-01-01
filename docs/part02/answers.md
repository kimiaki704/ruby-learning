# 第 2 部　解答と解説

先に自分の答えを書いてから読んでください。コードの解答は一例です。動きが仕様どおりなら、書き方が違っていても正解です。

## 第 8 章

### 8-1 の解答

| 番号 | 表示 | 理由 |
| --- | --- | --- |
| ① | `[1, 2, 3]` | `b` は 2 枚目の名札。`<<` は、指している配列そのものを書き換える |
| ② | `[1, 2]` | `d += [3]` は新しい配列を作り、`d` を付け替える |
| ③ | `{tags: ["ios", "ruby"]}` | `dup` の複製は 1 段だけ。`tags` の配列は共有したまま。`name` は複製した側にだけ入る |
| ④ | `"真"` | 偽になるのは `nil` と `false` だけ |
| ⑤ | `true` | `\|\|` は `false` も置き換える |
| ⑥ | `nil` | 文字列の `"limit"` とシンボルの `:limit` は、別のキー |
| ⑦ | `true` | `^` と `$` は行ごとに調べるので、1 行目だけで合格する |
| ⑧ | `true` と `false` | 左がクラスなら「その種類か」を調べる。左が `5` なら「5 と等しいか」になる |

### 8-2 の解答

実際の出力は、`[["会議"], ["会議"], ["会議"]]` と `[[], [], []]` です。

- `Array.new(3, [])` は、1 つの配列に名札を 3 枚付ける。どの要素に足しても、同じ配列が変わる
- `settings = SETTINGS` は名札が増えただけ。A さんのために入れた `3` が、定数に残る

```ruby
# ch08/week_fixed.rb
SETTINGS = { days: 5, start: "月" }.freeze  # 書き換えたら、その場で例外になる

def new_schedule(days)
  settings = SETTINGS.merge({ days: days }.compact)
  Array.new(settings[:days]) { [] }         # 要素ごとに、新しい配列を作る
end

alice = new_schedule(3)
alice[0] << "会議"
p alice
p new_schedule(nil)
```

`compact` は、値が `nil` のキーを取り除いた新しい Hash を返します。`days` が `nil` なら空の Hash になり、`merge` しても既定値のままです。

### 8-3 の解答

1. 3 行目です。`port` を `prot` と打ち間違えています。7 行目の `config[:port]` が `nil` で、`config` は 12 行目から渡されたものです。それは 11 行目の `load_config` が返した Hash なので、3 行目に行き着きます。
2. 7 行目を `config.fetch(:port) + 1` に変えます。似た名前のキーまで教えてくれます。

```text
ch08/broken.rb:7:in 'Hash#fetch': key not found: :port (KeyError)
Did you mean?  :prot
```

### 8-4 の解答

```ruby
# ch08/log_line.rb
LOG_LINE = /\A(?<time>\S+) (?:(?<verb>[A-Z]+) (?<target>\S+)|-) (?<status>\d{3}) (?<bytes>\d+) (?<ms>\d+(?:\.\d+)?)ms\z/

# アクセスログの 1 行を Hash にする。形が違えば nil
def parse_line(line)
  match = LOG_LINE.match(line.chomp)
  return if match.nil?

  path, query = match[:target]&.split("?", 2)
  {
    time: match[:time],
    verb: match[:verb],
    path: path,
    query: query,
    status: Integer(match[:status], 10),
    bytes: Integer(match[:bytes], 10),
    ms: Float(match[:ms])
  }
end
```

- `(?:メソッドとパス|-)` の部分で、2 通りの形を 1 つの正規表現にまとめている。`?:` は「名前や番号を付けずに囲む」という意味
- `-` の行では `match[:target]` が `nil` になる。`&.` のおかげで、`path` と `query` の両方が `nil` になる
- `"x\n#{LINE}"` は、2 行目だけ形の合う文字列。`\A` の代わりに `^` を使うと通ってしまう

### 8-5 の解答

```ruby
# ch08/duration.rb
UNITS = { "d" => 86_400, "h" => 3_600, "m" => 60, "s" => 1 }.freeze

# "1h30m" → 5400
def parse_duration(text)
  raise ArgumentError, "時間の表記ではありません: #{text}" unless text.match?(/\A(?:\d+[dhms])+\z/)

  text.scan(/(\d+)([dhms])/).sum { |number, unit| Integer(number, 10) * UNITS.fetch(unit) }
end

# 5400 → "1h30m"
def format_duration(seconds)
  return "0s" if seconds.zero?

  parts = UNITS.map do |unit, size|
    count, seconds = seconds.divmod(size)      # 商と余りを同時に受け取る
    count.zero? ? "" : "#{count}#{unit}"
  end
  parts.join
end
```

- `scan` は、当てはまる部分をすべて取り出す。`"1h30m"` なら `[["1", "h"], ["30", "m"]]`
- Hash は書いた順に並ぶ。大きい単位から書いておけば、その順で割っていける
- 先に全体の形を検査するので、`"1h 30m"` や `"5m\n"` は入口で止まる

### 8-6 の解答

```ruby
# ch08/calculator.rb
class Calculator
  TOKEN = /\d+(?:\.\d+)?|\S/                    # 数、またはそれ以外の 1 文字

  def initialize(text)
    @tokens = text.scan(TOKEN)
  end

  def run
    value = expression
    fail_at(@tokens.first) unless @tokens.empty?  # 読み残しは、式の間違い
    value.denominator == 1 ? value.to_i : value.to_f
  end

  private

  # 足し算と引き算。掛け算よりあとに計算する
  def expression
    value = term
    while ["+", "-"].include?(@tokens.first)
      value = @tokens.shift == "+" ? value + term : value - term
    end
    value
  end

  # 掛け算と割り算
  def term
    value = factor
    while ["*", "/"].include?(@tokens.first)
      value = @tokens.shift == "*" ? value * factor : value / factor
    end
    value
  end

  # 数、符号、かっこ
  def factor
    token = @tokens.shift
    case token
    when /\A\d/ then Rational(token)              # 分数で持つと、誤差が出ない
    when "-"    then -factor
    when "("
      value = expression
      closing = @tokens.shift
      closing == ")" ? value : fail_at(closing)
    else fail_at(token)
    end
  end

  def fail_at(token)
    raise ArgumentError, token ? "ここが読めません: #{token}" : "式が途中で終わっています"
  end
end

if __FILE__ == $PROGRAM_NAME
  puts Calculator.new(ARGV.join(" ")).run
end
```

`expression` が `term` を、`term` が `factor` を呼びます。深いところから計算が終わるので、掛け算が足し算より先になります。かっこの中では `expression` に戻ります。文法の段ごとにメソッドを作るこの書き方を、再帰下降構文解析と呼びます。

`"system('ls')"` を渡しても、`s` が読めずに止まります。`eval` なら、本当にコマンドが実行されます。

```ruby
# ch08/calculator_test.rb
require "minitest/autorun"
require_relative "calculator"

class CalculatorTest < Minitest::Test
  def calc(text) = Calculator.new(text).run

  def test_四則演算と優先順位
    assert_equal 7, calc("1 + 2 * 3")
    assert_equal 9, calc("(1 + 2) * 3")
    assert_equal 2, calc("10 - 5 - 3")
    assert_equal 2, calc("16 / 4 / 2")
  end

  def test_符号と小数
    assert_equal(-1, calc("-3 + 2"))
    assert_equal 0.3, calc("0.1 + 0.2")
    assert_equal 0.5, calc("1 / 2")
  end

  def test_読めない式は例外にする
    ["", "1 +", "(1 + 2", "1 2", "1 + a", "system('ls')"].each do |text|
      assert_raises(ArgumentError, text) { calc(text) }
    end
  end

  def test_ゼロで割る
    assert_raises(ZeroDivisionError) { calc("1 / 0") }
  end
end
```

## 第 9 章

### 9-1 の解答

```ruby
class Todo < ApplicationRecord
  belongs_to(:user)
  validates(:title, presence: true, length: { maximum: 100 })
  scope(:recent, -> { order(created_at: :desc) })
  before_save(:strip_title, if: :title_changed?)
end
```

| メソッド | 位置引数 | キーワード引数 |
| --- | --- | --- |
| `belongs_to` | `:user` | なし |
| `validates` | `:title` | `presence:`、`length:` |
| `scope` | `:recent` と lambda | なし |
| `before_save` | `:strip_title` | `if:` |

`scope` に `order(…)` をそのまま渡すと、クラスを読み込んだときに 1 回だけ実行されます。条件に今の時刻を使っていたら、サーバーを起動した時刻のまま固まります。Rails は、呼び出せないものを `scope` に渡すと例外を投げて、この間違いを防いでいます。

### 9-2 の解答

| メソッド | 戻り値 | 理由 |
| --- | --- | --- |
| `a` | `2` | `return` は、ブロックを書いたメソッド `a` ごと終える |
| `b` | `:end` | `next` は、今の 1 回だけを終える |
| `c` | `[200, :end]` | `break` は `each` を終える。渡した値が `each` の戻り値になる |
| `d` | `:end` | lambda の `return` は、lambda だけを終える |
| `e` | `20` | proc の `return` は、書かれたメソッド `e` ごと終える |

### 9-3 の解答

```ruby
# ch09/with_retry.rb
def with_retry(attempts: 3, on: [IOError, SystemCallError], base: 0.5, sleeper: ->(seconds) { sleep(seconds) })
  attempt = 1
  begin
    yield attempt
  rescue *on
    raise if attempt == attempts    # 最後の失敗は、そのまま呼び出し側へ

    sleeper.call(rand * base * 2**(attempt - 1))
    attempt += 1
    retry                           # begin の先頭からやり直す
  end
end
```

- 引数なしの `raise` は、いま捕まえている例外を、そのまま投げ直す
- `SystemCallError` は、`Errno::ECONNREFUSED` など `Errno` の仲間たちの親にあたる。親を書けば、まとめて捕まえられる
- 待ち時間を乱数にするのは、全員が同じ瞬間にやり直すのを避けるため（第 7 章）
- 決済のように、2 回実行されると困る処理をそのまま囲んではいけない。冪等にしてから使う

### 9-4 の解答

```ruby
# ch09/ttl_cache.rb
class TtlCache
  def initialize(clock: -> { Process.clock_gettime(Process::CLOCK_MONOTONIC) })
    @clock = clock
    @entries = {}
  end

  # 覚えている値を返す。なければブロックで計算し、ttl 秒のあいだ覚える
  def fetch(key, ttl:)
    value, expires_at = @entries[key]
    return value if expires_at && @clock.call < expires_at

    value = yield
    @entries[key] = [value, @clock.call + ttl]
    value
  end

  def delete(key)
    @entries.delete(key)
    nil
  end
end
```

- 覚えているかどうかは、値ではなく期限の有無で判断する。`@entries[key] ||= yield` と書くと、`nil` になる計算を毎回やり直してしまう
- 存在しない ID を何度も調べられると、そのたびにデータベースへ問い合わせが走る。`nil` を覚えるのは、それを防ぐため
- `yield` が例外を投げると次の行に進まない。だから、失敗は覚えない

### 9-5 の解答

```ruby
# ch09/my_enum.rb
def my_map(items)
  result = []
  items.each { |item| result << yield(item) }
  result
end

def my_select(items)
  result = []
  items.each { |item| result << item if yield(item) }
  result
end

def my_reduce(items, initial)
  value = initial
  items.each { |item| value = yield(value, item) }
  value
end

def my_group_by(items)
  my_reduce(items, {}) do |groups, item|
    (groups[yield(item)] ||= []) << item
    groups
  end
end
```

`my_group_by` は、`my_reduce` の上に作れました。「1 件ずつ見ながら、結果を育てる」処理は、どれも `reduce` で書けます。ただし読みやすさでは、専用のメソッドが勝ります。

### 9-6 の解答

```ruby
# ch09/html.rb
require "cgi/escape"

class Html
  TAGS = %i[div h1 p ul li a].freeze

  def self.build(&block)
    builder = new
    builder.instance_exec(&block)
    builder.to_s
  end

  def initialize
    @output = "".dup
  end

  # div や h1 など、タグの名前ごとに同じ形のメソッドを作る
  TAGS.each do |tag|
    define_method(tag) do |text = nil, **attributes, &block|
      list = attributes.map { |name, value| %( #{name}="#{escape(value)}") }
      @output << "<#{tag}#{list.join}>"
      @output << escape(text) if text
      instance_exec(&block) if block
      @output << "</#{tag}>"
    end
  end

  def to_s = @output

  private

  def escape(value) = CGI.escapeHTML(value.to_s)
end
```

`define_method` は、名前を値で渡してメソッドを作ります。本体はブロックなので、外の `tag` を捕まえています。`%i[…]` はシンボルの配列、`%(…)` は中に `"` を書ける文字列です。

エスケープで防げるのは、HTML の形を壊されることだけです。`href` に `javascript:` で始まる値を渡されると、エスケープしても危険なままです。URL の検査は、第 8 部で扱います。

```ruby
# ch09/html_test.rb
require "minitest/autorun"
require_relative "html"

class HtmlTest < Minitest::Test
  def test_タグを入れ子にできる
    html = Html.build do
      div(class: "card") do
        h1 "買い物"
        ul { %w[牛乳 卵].each { |name| li name } }
      end
    end
    assert_equal '<div class="card"><h1>買い物</h1><ul><li>牛乳</li><li>卵</li></ul></div>', html
  end

  def test_中身と属性をエスケープする
    assert_equal "<p>&lt;script&gt;</p>", Html.build { p "<script>" }
    assert_equal '<a href="&quot; onclick=&quot;">x</a>', Html.build { a "x", href: '" onclick="' }
  end

  def test_知らないタグはエラーになる
    assert_raises(NoMethodError) { Html.build { marquee "x" } }
  end
end
```

## 第 10 章

### 10-1 の解答

```text
Child > Cached > Logged > Base
```

`include` したモジュールは、自分のクラスのすぐ次に入ります。あとから書いた `Cached` が、先に書いた `Logged` より手前に来ます。

`Cached` を `prepend` に変えると、自分のクラスより手前に入ります。

```text
Cached > Child > Logged > Base
```

### 10-2 の解答

例外になるのは (c) と (d) です。

| 場所 | 結果 | 理由 |
| --- | --- | --- |
| (a) | 呼べる | 子クラスの中から、相手を書かずに呼んでいる |
| (b) | 呼べる | `self.` を付けても、自分自身への呼び出し |
| (c) | 例外 | 同じクラスでも、相手は別のインスタンス |
| (d) | 例外 | クラスの外からの呼び出し |
| (e) | 呼べる | `send` は `private` を無視する |

公開しているメソッドだけを名前で呼びたいときは、`public_send` を使います。

### 10-3 の解答

```ruby
# ch10/app_version.rb
AppVersion = Data.define(:major, :minor, :patch) do
  include Comparable    # <=> があれば、< や between? が使える

  def self.parse(text)
    raise ArgumentError, "バージョンとして読めません: #{text}" unless text.match?(/\A\d+(?:\.\d+){0,2}\z/)

    major, minor, patch = text.split(".").map { |part| Integer(part, 10) }
    new(major: major, minor: minor || 0, patch: patch || 0)
  end

  def <=>(other)
    return unless other.is_a?(AppVersion)  # 比べられない相手には nil を返す

    [major, minor, patch] <=> [other.major, other.minor, other.patch]
  end

  def to_s = "#{major}.#{minor}.#{patch}"
end
```

- 配列どうしの `<=>` は、先頭から順に比べる。バージョンの比べ方と同じになる
- `Data` は、中身が同じなら Hash のキーとしても同じものとみなされる
- `<=>` が `nil` を返すと、`Comparable` の `<` が `ArgumentError` にしてくれる

### 10-4 の解答

```ruby
# ch10/access_log.rb
require_relative "../ch08/log_line"

class AccessLog
  include Enumerable

  Entry = Data.define(:time, :verb, :path, :query, :status, :bytes, :ms) do
    def error? = status >= 500
  end

  # source は each_line を持っていれば、何でもよい
  def initialize(source)
    @source = source
  end

  def each
    @source.rewind if @source.respond_to?(:rewind)  # 2 回目も先頭から読み直す
    @source.each_line do |line|
      attributes = parse_line(line)
      yield Entry.new(**attributes) if attributes
    end
    self
  end
end
```

文字列には `rewind` がないので、`respond_to?` で確かめてから呼んでいます。`is_a?(File)` で調べると、`StringIO` を渡したテストが失敗します。

### 10-5 の解答

```ruby
# ch10/reports.rb
require "json"

module Reports
  class Text
    def render(rows)
      rows.map { |row| format("%6d  %8.1fms  %s", row[:count], row[:p95], row[:path]) }.join("\n") + "\n"
    end
  end

  class Json
    def render(rows) = "#{JSON.pretty_generate(rows)}\n"
  end

  class Ltsv
    def render(rows)
      rows.map { |row| row.map { |key, value| "#{key}:#{value}" }.join("\t") + "\n" }.join
    end
  end

  FORMATS = { "text" => Text, "json" => Json, "ltsv" => Ltsv }.freeze

  def self.build(name)
    FORMATS.fetch(name) { raise ArgumentError, "使える形式は #{FORMATS.keys.join("、")} です" }.new
  end
end
```

新しい形式は、クラスを 1 つ書いて `FORMATS` に足すだけです。使う側のコードは変わりません。

`Object.const_get(name)` を使うと、利用者の入力で、プログラムの中にある好きなクラスを作れてしまいます。使ってよいものを表にして、その中からだけ選びます。

### 10-6 の解答

```ruby
# ch10/ttl_cache.rb
class TtlCache
  Entry = Data.define(:value, :expires_at)

  def initialize(max_size: 1000, clock: -> { Process.clock_gettime(Process::CLOCK_MONOTONIC) })
    @max_size = max_size
    @clock = clock
    @entries = {}
    @lock = Mutex.new
  end

  def fetch(key, ttl:)
    entry = read(key)
    return entry.value if entry

    value = yield                     # 計算はロックの外で行う
    write(key, Entry.new(value: value, expires_at: @clock.call + ttl))
    value
  end

  def delete(key)
    @lock.synchronize { @entries.delete(key) }
    nil
  end

  def size = @lock.synchronize { @entries.size }

  private

  def read(key)
    @lock.synchronize do
      entry = @entries.delete(key)    # いったん外し、
      next if entry.nil? || @clock.call >= entry.expires_at

      @entries[key] = entry           # 最後に入れ直すと「最近使った」になる
    end
  end

  def write(key, entry)
    @lock.synchronize do
      @entries.delete(key)
      @entries[key] = entry
      @entries.shift while @entries.size > @max_size  # 先頭が、いちばん古い
    end
  end
end
```

- 計算をロックの中で行うと、1 つの遅い計算が、全員の読み書きを止める
- 計算を外に出すと、同じキーを 2 つのスレッドが同時に計算することがある。結果が同じなら困らないので、ここでは許している
- 同じ計算の重複も防ぎたければ、キーごとにロックを分ける

```ruby
# ch10/ttl_cache_test.rb
require "minitest/autorun"
require_relative "ttl_cache"

class TtlCacheTest < Minitest::Test
  def setup
    @now = 0
    @cache = TtlCache.new(max_size: 2, clock: -> { @now })
  end

  # まだ覚えていれば nil、計算し直したら :computed
  def touch(key)
    result = nil
    @cache.fetch(key, ttl: 60) { result = :computed }
    result
  end

  def test_上限を超えたら最も長く使っていないものを捨てる
    touch(:a)
    touch(:b)
    touch(:a)                       # a を使ったので、いちばん古いのは b
    touch(:c)                       # 3 つ目を入れると、b が押し出される
    assert_equal 2, @cache.size
    assert_nil touch(:a)
    assert_equal :computed, touch(:b)
  end

  def test_期限が切れたものは数に残らない
    touch(:a)
    @now = 60
    assert_equal :computed, touch(:a)
    assert_equal 1, @cache.size
  end

  def test_nilも覚える
    calls = 0
    2.times { @cache.fetch(:none, ttl: 60) { calls += 1; nil } }
    assert_equal 1, calls
  end

  def test_遅い計算がほかのキーを止めない
    started = Queue.new
    finish = Queue.new
    slow = Thread.new { @cache.fetch(:slow, ttl: 60) { started << true; finish.pop } }
    started.pop                     # slow の計算が始まるまで待つ
    assert_equal :computed, touch(:fast)
    finish << "終わり"
    assert_equal "終わり", slow.value
  end

  def test_同時に使っても壊れない
    threads = Array.new(8) do |n|
      Thread.new { 500.times { |i| @cache.fetch([n, i % 5], ttl: 60) { i } } }
    end
    threads.each(&:join)
    assert_operator @cache.size, :<=, 2
  end
end
```

## 第 11 章

### 11-1 の解答

```ruby
# ch11/swift_port.rb
Todo = Data.define(:id, :title, :tags, :minutes, :done)

TODOS = [
  Todo.new(id: 1, title: "牛乳を買う", tags: ["買い物"], minutes: 20, done: false),
  Todo.new(id: 2, title: "請求書を送る", tags: ["仕事", "急ぎ"], minutes: 15, done: false),
  Todo.new(id: 3, title: "本を返す", tags: ["買い物"], minutes: 30, done: true),
  Todo.new(id: 4, title: "議事録を書く", tags: ["仕事"], minutes: 45, done: false)
].freeze

p TODOS.reject(&:done).map(&:title)                               # ①
p TODOS.sum(&:minutes)                                            # ②
p TODOS.flat_map(&:tags).uniq.sort                                # ③
p TODOS.to_h { |todo| [todo.id, todo.title] }                     # ④
p TODOS.group_by { |todo| todo.tags.first }.transform_values(&:size)  # ⑤
p TODOS.reject(&:done).max_by(&:minutes)&.title                   # ⑥
```

```text
["牛乳を買う", "請求書を送る", "議事録を書く"]
110
["仕事", "急ぎ", "買い物"]
{1 => "牛乳を買う", 2 => "請求書を送る", 3 => "本を返す", 4 => "議事録を書く"}
{"買い物" => 2, "仕事" => 2}
"議事録を書く"
```

⑤は、数えるだけなら `TODOS.map { |todo| todo.tags.first }.tally` でも同じ結果になります。

### 11-2 の解答

| 番号 | 理由 |
| --- | --- |
| ① | `Hash.new([])` の配列を、すべてのキーが共有している。`<<` は共有の配列に足すだけで、Hash には何も入らない |
| ② | 消すと後ろが前に詰まり、次の要素を飛ばす。結果は `[4, 5, 8]` になる |
| ③ | `sort!` と `reverse!` は、`scores` そのものを書き換える |
| ④ | 空の配列の `last` は `nil`。`nil[:amount]` が `NoMethodError` になる |

```ruby
# ch11/traps_fixed.rb
# ① キーごとに新しい配列を作って、Hash に入れる
index = Hash.new { |hash, tag| hash[tag] = [] }
{ 1 => ["ruby", "rails"], 2 => ["ruby"] }.each do |id, tags|
  tags.each { |tag| index[tag] << id }
end
p index

# ② 消しながら回らず、残すものを集める
numbers = [2, 4, 5, 6, 8].reject(&:even?)
p numbers

# ③ ! のないメソッドは、もとの配列を変えない
scores = [70, 95, 80]
ranking = scores.sort.reverse
p ranking
p scores

# ④ 空の配列の last は nil
orders = []
latest = orders.last
puts latest ? "最新: #{latest[:amount]} 円" : "注文はありません"
```

### 11-3 の解答

```ruby
# ch11/path_stats.rb
module PathStats
  Row = Data.define(:path, :count, :errors, :average, :p95) do
    def error_rate = errors.fdiv(count)
  end

  ID = /\A(?:\d+|\h{8}-\h{4}-\h{4}-\h{4}-\h{12})\z/      # 数字、または UUID

  # "/todos/12/comments" → "/todos/:id/comments"
  def self.normalize(path)
    path.split("/", -1).map { |part| part.match?(ID) ? ":id" : part }.join("/")
  end

  # 小さい順に並べて、95% 目にある値
  def self.percentile(values, percent)
    sorted = values.sort
    sorted[(sorted.size * percent / 100.0).ceil - 1]
  end

  # entries の要素は、path・status・ms に答えられれば何でもよい
  def self.build(entries)
    rows = entries.group_by { |entry| normalize(entry.path) }.map do |path, list|
      times = list.map(&:ms)
      Row.new(
        path: path, count: list.size, errors: list.count { |entry| entry.status >= 500 },
        average: times.sum / times.size, p95: percentile(times, 95)
      )
    end
    rows.sort_by { |row| [-row.count, row.path] }
  end
end
```

- 正規表現の `\h` は、16 進数の 1 文字を表す
- `split("/", -1)` の `-1` は、末尾の空文字列を残す指定。ないと `/v2/todos/` の最後の `/` が消える
- 求めているのは path・status・ms だけなので、演習 10-4 の `AccessLog` をそのまま渡せる

### 11-4 の解答

```ruby
# ch11/memory.rb
# 使い方: ruby ch11/memory.rb all big.log   または   ruby ch11/memory.rb stream big.log
mode, path = ARGV

def memory_mb = `ps -o rss= -p #{Process.pid}`.to_i / 1024

before = memory_mb
lines = mode == "all" ? File.readlines(path) : File.foreach(path)
errors = lines.count { |line| line.include?(" 500 ") }
puts "500 は #{errors} 件。増えたメモリ: #{memory_mb - before} MB"
```

次は、100 万行のログで実行した結果の例です。

```text
$ ruby ch11/memory.rb all big.log
500 は 10114 件。増えたメモリ: 143 MB
$ ruby ch11/memory.rb stream big.log
500 は 10114 件。増えたメモリ: 1 MB
```

56 MB のファイルでも、行ごとの文字列にするとメモリは 2 倍以上使います。`foreach` は、1 行読んでは捨てるので、ファイルが 10 倍になってもほとんど増えません。

```ruby
# ch11/slowest.rb
require_relative "../ch08/log_line"

entries = File.foreach(ARGV.fetch(0)).lazy.filter_map { |line| parse_line(line) }
entries.max_by(5) { |entry| entry[:ms] }.each do |entry|
  puts format("%8.1fms  %s %s", entry[:ms], entry[:verb], entry[:path])
end
```

`max_by(5)` が覚えておくのは、いまの上位の候補だけです。`sort_by` は全件を並べるので、`lazy` を付けても全部がメモリに載ります。

### 11-5 の解答

```ruby
# ch11/webhook.rb
def route(payload)
  case payload
  in { type: "message", text: /\A!\w+/ => text, user: { id: Integer => user_id } }
    { action: :command, user_id: user_id, name: text[/\w+/] }
  in { type: "message", text: String => text, user: { id: Integer => user_id } } unless text.strip.empty?
    { action: :reply, user_id: user_id, text: text.strip }
  in { type: "join", users: [] }
    { action: :ignore }
  in { type: "join", users: [{ name: String => first }, *others] }
    { action: :welcome, first: first, others: others.size }
  in { type: "ping" | "heartbeat" }
    { action: :ignore }
  else
    { action: :unknown }
  end
end
```

- 上から順に調べるので、`!` で始まる命令を、普通の発言より先に書く
- 正規表現も、そのままパターンに使える
- `unless` や `if` を後ろに付けると、値についての条件を足せる
- `else` は、知らない種類が増えても止まらないための枝

### 11-6 の解答

```ruby
# ch11/merge_logs.rb
# 時刻順に並んだ複数の流れを、時刻順の 1 本にまとめる
def merge_logs(*sources, &key)
  Enumerator.new do |output|
    streams = sources.map(&:each_entry)           # 1 件ずつ取り出す Enumerator
    loop do
      streams.select! { |stream| peek?(stream) }  # 読み終わった流れを外す
      break if streams.empty?

      output << streams.min_by { |stream| key.call(stream.peek) }.next
    end
  end
end

def peek?(stream)
  stream.peek
  true
rescue StopIteration
  false
end
```

各ログの先頭だけを見比べて、いちばん古いものを出します。メモリに乗るのは、台数分の行だけです。それぞれの列が並べ替え済みであることを使う、マージという手法です。

```ruby
# ch11/merge_logs_test.rb
require "minitest/autorun"
require_relative "merge_logs"

class MergeLogsTest < Minitest::Test
  def test_時刻順に1本へまとめる
    merged = merge_logs(["09:00 a", "09:03 b"], ["09:01 c", "09:02 d", "09:04 e"]) { |line| line[0, 5] }
    assert_equal ["09:00 a", "09:01 c", "09:02 d", "09:03 b", "09:04 e"], merged.to_a
  end

  def test_空の流れがあってもよい
    assert_equal [1, 2], merge_logs([], [1, 2], []) { |n| n }.to_a
    assert_empty merge_logs { |n| n }.to_a
  end

  def test_同じ時刻なら先に渡したほうが先
    assert_equal [[1, :a], [1, :b]], merge_logs([[1, :a]], [[1, :b]]) { |time, _name| time }.to_a
  end

  def test_必要な分だけ読む
    read = 0
    endless = Enumerator.new { |y| loop { y << (read += 1) } }
    assert_equal [1, 2, 3], merge_logs(endless) { |n| n }.first(3)
    assert_operator read, :<=, 4  # 終わりのない流れでも止まる
  end
end
```

## 第 12 章

### 12-1 の解答

```text
A B D E :else
A C E :rescued
A E Interrupt
```

- 例外が起きなければ `else` を通る。戻り値も、本体の `:done` ではなく `else` の値になる
- `ensure` は必ず通るが、最後の値は戻り値にならない。ただし `ensure` の中で `return` と書くと、戻り値も例外も上書きしてしまう。書かないこと
- `Interrupt` は `IOError` の子孫ではないので、`rescue IOError` を素通りする。それでも `ensure` は通る

### 12-2 の解答

```text
山田太郎: 4 / 4 / 12
👩‍💻太郎: 5 / 3 / 17
ガク: 3 / 2 / 9
José: 4 / 4 / 5
```

人物とパソコンの絵文字は、2 つの絵文字を見えない文字でつないだものです。見た目は 1 文字でも、`length` は 3 になります。

アプリでは合格してサーバーで弾かれる名前は、たとえば家族の絵文字を 3 つ並べたものです。`count` は 3、`length` は 15 になります。両方の数え方をそろえるか、サーバーの制限をゆるめにします。

### 12-3 の解答

```ruby
# ch12/log_reader.rb
require_relative "../ch08/log_line"

class LogReader
  include Enumerable

  class Error < StandardError; end

  class InvalidLine < Error
    attr_reader :number

    def initialize(number, line)
      @number = number
      # 長い行は、頭だけを載せる
      super("#{number} 行目を読めません: #{line[0, 40].inspect}")
    end
  end

  attr_reader :skipped

  def initialize(source, strict: false)
    @source = source
    @strict = strict
    @skipped = 0
  end

  def each
    @skipped = 0
    @source.rewind if @source.respond_to?(:rewind)
    @source.each_line.with_index(1) do |raw, number|
      line = raw.dup.force_encoding("UTF-8").scrub  # 読めない部分を置き換える
      next if line.strip.empty?

      entry = parse_line(line)
      if entry
        yield entry
      elsif @strict
        raise InvalidLine.new(number, line.chomp)
      else
        @skipped += 1
      end
    end
    self
  end
end
```

- 例外に行番号を持たせると、使う側が `error.number` で取り出せる。文章を解析する必要がない
- 壊れた行を丸ごと例外に載せないのは、巨大な行や、混ざった秘密の値がログに残るのを抑えるため

### 12-4 の解答

```ruby
# ch12/csv_to_json.rb
require "csv"
require "json"

module CsvToJson
  class Error < StandardError; end

  HEADERS = %w[商品 単価 数量].freeze
  BOM = "\uFEFF"

  # Excel が書き出した CSV のバイト列を、商品ごとの Hash の配列にする
  def self.convert(bytes)
    table = CSV.parse(to_utf8(bytes), headers: true)
    missing = HEADERS - table.headers
    raise Error, "列がありません: #{missing.join("、")}" unless missing.empty?

    table.each.with_index(2).map do |row, number|
      { name: row["商品"], price: integer(row["単価"], number), count: integer(row["数量"], number) }
    end
  rescue CSV::MalformedCSVError => error
    raise Error, "CSV として読めません: #{error.message}"
  end

  # UTF-8 として正しければそのまま、そうでなければ CP932 とみなして変換する
  def self.to_utf8(bytes)
    text = bytes.dup.force_encoding("UTF-8")
    text = bytes.dup.force_encoding("CP932").encode("UTF-8") unless text.valid_encoding?
    text.delete_prefix(BOM)
  rescue EncodingError
    raise Error, "文字コードが分かりません"
  end

  # "1,200" のような桁区切りも読む
  def self.integer(text, number)
    Integer(text.to_s.delete(","), 10)
  rescue ArgumentError
    raise Error, "#{number} 行目の数を読めません: #{text.inspect}"
  end
end

if __FILE__ == $PROGRAM_NAME
  puts JSON.pretty_generate(CsvToJson.convert(File.binread(ARGV.fetch(0))))
end
```

CP932 の日本語が、偶然 UTF-8 としても正しい並びになることは、ほとんどありません。だから、先に UTF-8 として調べます。行番号を 2 から数えるのは、1 行目が見出しだからです。

### 12-5 の解答

```ruby
# ch12/daily.rb
require "date"
require "time"

# ISO 8601 の時刻の並びを、zone の日付ごとに数える。0 件の日も含める
def count_by_day(timestamps, zone: "+09:00")
  counts = timestamps.map { |text| parse_time(text).getlocal(zone).to_date }.tally
  return {} if counts.empty?

  first, last = counts.keys.minmax
  (first..last).to_h { |date| [date.iso8601, counts.fetch(date, 0)] }
end

def parse_time(text)
  raise ArgumentError, "時差が書かれていません: #{text}" unless text.match?(/(?:Z|[+-]\d{2}:\d{2})\z/)

  Time.iso8601(text)
end
```

`Date` の範囲は、1 日ずつ進みます。集計結果にない日を、`fetch(date, 0)` で埋めています。

`Time.iso8601` は、時差のない文字列も読めてしまいます。その場合は実行したマシンの設定で解釈するので、手元とサーバーで日付がずれます。ここでは入口で断っています。

### 12-6 の解答

```ruby
# ch12/atomic_file.rb
module AtomicFile
  # いまの中身をブロックに渡し、返ってきた文字列で置き換える
  def self.update(path)
    File.open("#{path}.lock", File::RDWR | File::CREAT, 0o600) do |lock|
      lock.flock(File::LOCK_EX)   # ほかのプロセスが終わるまで待つ
      replace(path, yield(File.exist?(path) ? File.read(path) : ""))
    end
  end

  # 別の名前で書き終えてから、名前を付け替える
  def self.replace(path, content)
    temporary = "#{path}.#{Process.pid}.tmp"
    File.open(temporary, "w", 0o600) do |file|
      file.write(content)
      file.fsync                  # ディスクに届くまで待つ
    end
    File.rename(temporary, path)  # 同じディスクの中なら、一瞬で入れ替わる
  ensure
    File.delete(temporary) if temporary && File.exist?(temporary)
  end
end
```

- 読む側からは、古い中身か新しい中身のどちらかしか見えない。書きかけは見えない
- ロックは、中身のファイルではなく別のファイルにかける。中身のファイルは、入れ替わるたびに別物になるため
- 中身を読むのは、ロックを取ったあと。先に読むと、待っている間に古くなる
- `0o600` は、自分だけが読み書きできるという権限

```ruby
# ch12/atomic_file_test.rb
require "minitest/autorun"
require "tmpdir"
require_relative "atomic_file"

class AtomicFileTest < Minitest::Test
  def setup
    @dir = Dir.mktmpdir
    @path = File.join(@dir, "count.txt")
  end

  def teardown = FileUtils.remove_entry(@dir)

  def increment = AtomicFile.update(@path) { |text| (text.to_i + 1).to_s }

  def test_なければ空の文字列から始める
    AtomicFile.update(@path) { |text| "#{text}はじめて" }
    assert_equal "はじめて", File.read(@path)
  end

  def test_途中で失敗したらもとのまま
    File.write(@path, "大切なデータ")
    assert_raises(RuntimeError) { AtomicFile.update(@path) { raise "計算に失敗" } }
    assert_equal "大切なデータ", File.read(@path)
  end

  def test_書きかけのファイルを残さない
    increment
    assert_empty Dir.glob("#{@dir}/*.tmp")
  end

  def test_4つのプロセスで足しても数え漏れない
    pids = Array.new(4) { fork { 50.times { increment }; exit!(0) } }
    pids.each { |pid| Process.wait(pid) }
    assert_equal "200", File.read(@path)
  end
end
```

## 第 13 章

### 13-1 の解答

1. `csv` と `minitest` です。`DEPENDENCIES` に並ぶのが、`Gemfile` に書かれた gem です。
2. `minitest` が必要としているからです。`minitest` の下に字下げされた 2 行が、それを表します。
3. `prism` は、C 言語で書かれた部分を含みます。1 行目は、入れるときにビルドするソースコードです。2 行目は、Apple シリコンの Mac 向けにビルド済みのものです。
4. 同じ版番号のまま、中身がすり替えられることです。ダウンロードしたファイルのハッシュが一致しなければ、インストールが止まります。
5. `drb` と `prism` です。`Gemfile` に書いた 2 つは、版が固定されています。間接に入る gem は、範囲の中で新しい版に変わることがあります。lock をコミットする理由が、ここにあります。

### 13-2 の解答

`ruby` だけで動かすと、Ruby に同梱された csv が読み込まれ、テストは通ります。`bundle exec` を付けると、警告のあとに `cannot load such file -- csv (LoadError)` で止まります。

`bundle exec` は、`Gemfile.lock` にある gem だけを使える状態にするからです。本番も同じ条件で動かすので、書き忘れに手元で気づけます。

### 13-3 の解答

```ruby
# ttl_cache/lib/ttl_cache/version.rb
class TtlCache
  VERSION = "0.1.0"
end
```

`lib/ttl_cache.rb` は、先頭に `require_relative "ttl_cache/version"` を足し、残りは演習 10-6 の解答と同じです。テストは、`require_relative "ttl_cache"` を `require "ttl_cache"` に変えます。

```ruby
# ttl_cache/Gemfile
source "https://rubygems.org", cooldown: 14

gemspec

gem "minitest", "6.1.0"
gem "rake", "13.4.2"
```

型定義は、本文に載せたものを `sig/ttl_cache.rbs` に置きます。gem の中身は、次のコマンドで確かめられます。

```text
$ tar xOf ttl_cache-0.1.0.gem data.tar.gz | tar tz
README.md
lib/ttl_cache.rb
lib/ttl_cache/version.rb
sig/ttl_cache.rbs
```

使う側の例です。

```ruby
# ch13/use_cache.rb
require "ttl_cache"

cache = TtlCache.new(max_size: 100)
2.times do
  puts cache.fetch("東京", ttl: 60) { puts "（計算中）"; "晴れ" }
end
```

```text
$ bundle exec ruby ch13/use_cache.rb
（計算中）
晴れ
晴れ
```

できた `.gem` ファイルはコミットしません。`.gitignore` に `*.gem` を足してください。

### 13-4 の解答

正解は 1 つではありません。この教材のコードで出やすい指摘と、判断の例です。

| 指摘 | 判断の例 |
| --- | --- |
| `Lint/RescueException` | `ch12/order.rb` では演習のためにわざと書いた。理由を書いて外す |
| `Lint/AmbiguousOperatorPrecedence` | `start + 24 * 60 * 60` にかっこを付ける。動きは変わらない |
| `Lint/AmbiguousBlockAssociation` | `assert_equal x, list.map { … }` にかっこを付ける。ブロックがどちらへ渡るかが、読めば分かる形になる |
| `Metrics/MethodLength` | 役割で分けられるなら分ける。数字を満たすためだけに分けると、かえって読みにくくなる |
| `Style/Semicolon` | 1 行に 2 つの処理を書いた場所。改行する |

### 13-5 の解答

```ruby
# ch13/validations.rb
module Validations
  # include された瞬間に呼ばれる。相手のクラスにも、クラスメソッドを足す
  def self.included(base)
    base.extend(ClassMethods)
  end

  module ClassMethods
    # 子クラスは、親の決まりも引き継ぐ
    def validation_rules
      inherited = superclass.respond_to?(:validation_rules) ? superclass.validation_rules : []
      inherited + (@validation_rules || [])
    end

    def validates(*attributes, **checks)
      checks.each do |name, option|
        checker = CHECKS.fetch(name) { raise ArgumentError, "知らない検査です: #{name}" }
        attributes.each { |attribute| (@validation_rules ||= []) << [attribute, checker, option] }
      end
    end
  end

  # 値とオプションを受け取り、問題があれば説明を、なければ nil を返す
  CHECKS = {
    presence: ->(value, _option) { "を入力してください" if value.nil? || value.to_s.strip.empty? },
    length: ->(value, option) { "は #{option[:maximum]} 文字までです" if value.to_s.length > option[:maximum] },
    inclusion: ->(value, option) { "は選べない値です" unless option[:in].include?(value) }
  }.freeze

  def errors
    self.class.validation_rules.filter_map do |attribute, checker, option|
      problem = checker.call(public_send(attribute), option)
      "#{attribute} #{problem}" if problem
    end
  end

  def valid? = errors.empty?
end
```

- `include` が足すのは、インスタンスのメソッドだけ。`included` の中で `extend` して、クラスのメソッドも足している。Rails の `ActiveSupport::Concern` は、この決まり文句をまとめたもの
- `@validation_rules` は、クラスが持つインスタンス変数。子クラスとは共有されないので、親の分は `superclass` から集める
- `public_send` に渡す名前は、開発者が `validates` に書いたものだけ。利用者の入力は入らない

### 13-6 の解答

```ruby
# ch13/tiny_test.rb
class TinyTest
  class Failed < StandardError; end

  @suites = []

  class << self
    attr_reader :suites

    # 継承されるたびに呼ばれる。テストのクラスを、ここで集める
    def inherited(suite)
      super
      TinyTest.suites << suite
    end

    def run_all(output: $stdout)
      problems = []
      tests = suites.flat_map { |suite| suite.test_names.map { |name| [suite, name] } }.shuffle
      tests.each do |suite, name|
        problem = suite.new.run(name)
        output.print problem ? "F" : "."
        problems << "#{suite}##{name}\n  #{problem.message}（#{problem.class}）" if problem
      end
      output.puts "\n\n#{problems.join("\n\n")}" unless problems.empty?
      output.puts "\n#{tests.size} 件中 #{problems.size} 件失敗"
      problems.empty?
    end

    def test_names = public_instance_methods.grep(/\Atest_/)
  end

  # テスト 1 件を動かし、失敗すれば例外を、成功なら nil を返す
  def run(name)
    setup
    public_send(name)
    nil
  rescue StandardError => error
    error
  ensure
    teardown
  end

  def setup; end
  def teardown; end

  private

  def assert(condition, message = "真になりませんでした")
    raise Failed, message unless condition
  end

  def assert_equal(expected, actual)
    assert(expected == actual, "期待: #{expected.inspect} / 実際: #{actual.inspect}")
  end

  def assert_raises(type)
    yield
  rescue type => error
    error
  else
    raise Failed, "#{type} が起きませんでした"
  end
end
```

`class << self` の中に書いたメソッドは、クラスのメソッドになります。`def self.` を何度も書く代わりに使います。

実物の Minitest も、考え方は同じです。`require "minitest/autorun"` は、プログラムが終わるときに全テストを動かすように、`at_exit` という仕組みで予約しています。

## 総合演習

受け入れテスト 14 件に合格する、参考実装です。全部で 240 行ほどあります。自分のコードと、分け方を比べてみてください。

### 入口と、部品のまとめ

```ruby
#!/usr/bin/env ruby
# logstat/exe/logstat
require_relative "../lib/logstat"

exit Logstat::CLI.new(ARGV).run
```

```ruby
# logstat/lib/logstat.rb
module Logstat
  class UsageError < StandardError; end              # オプションの間違い
end

require_relative "logstat/entry"
require_relative "logstat/reader"
require_relative "logstat/filter"
require_relative "logstat/stats"
require_relative "logstat/formatters"
require_relative "logstat/cli"
```

### 1 行を読み解く

```ruby
# logstat/lib/logstat/entry.rb
require "time"

module Logstat
  LINE = /\A(?<time>\S+) (?:(?<verb>[A-Z]+) (?<target>\S+)|-) (?<status>\d{3}) \d+ (?<ms>\d+(?:\.\d+)?)ms\z/
  ID = /\A(?:\d+|\h{8}-\h{4}-\h{4}-\h{4}-\h{12})\z/

  Entry = Data.define(:time, :verb, :path, :status, :ms) do
    # 1 行を読み解く。形が違えば nil
    def self.parse(line)
      match = LINE.match(line)
      return if match.nil?

      new(
        time: Time.iso8601(match[:time]), verb: match[:verb], path: match[:target]&.split("?", 2)&.first,
        status: Integer(match[:status], 10), ms: Float(match[:ms])
      )
    rescue ArgumentError                              # 時刻として読めない
      nil
    end

    def error? = status >= 500

    # "GET /todos/:id" のように、番号の違いをまとめた名前
    def route
      return "-" if path.nil?

      "#{verb} #{path.split("/", -1).map { |part| part.match?(ID) ? ":id" : part }.join("/")}"
    end
  end
end
```

### 壊れた行を数えながら読む

```ruby
# logstat/lib/logstat/reader.rb
module Logstat
  # 行を 1 つずつ受け取り、Entry にして渡す。壊れた行は、数えて飛ばす
  class Reader
    include Enumerable

    attr_reader :skipped

    def initialize(lines)
      @lines = lines
      @skipped = 0
    end

    def each
      @lines.each do |raw|
        line = raw.dup.force_encoding("UTF-8").scrub.strip
        next if line.empty?

        entry = Entry.parse(line)
        entry ? yield(entry) : @skipped += 1
      end
    end
  end
end
```

### 絞り込む

```ruby
# logstat/lib/logstat/filter.rb
module Logstat
  # 指定のない条件は nil。nil の条件は、いつも合格にする
  Filter = Data.define(:statuses, :since, :before, :prefix) do
    def self.parse_status(text)
      raise UsageError, "ステータスは 404 や 5xx の形で書いてください: #{text}" unless text.match?(/\A[1-5](?:\d\d|xx)\z/)

      # 5xx なら 500..599
      Integer(text.tr("x", "0"), 10)..Integer(text.tr("x", "9"), 10)
    end

    def match?(entry)
      (statuses.nil? || statuses.cover?(entry.status)) &&
        (since.nil? || entry.time >= since) &&
        (before.nil? || entry.time < before) &&
        (prefix.nil? || entry.path&.start_with?(prefix))
    end
  end
end
```

### 集計する

```ruby
# logstat/lib/logstat/stats.rb
module Logstat
  class Stats
    Row = Data.define(:key, :count, :errors, :average, :p95) do
      def error_rate = errors.fdiv(count)
    end

    KEYS = {
      "path" => ->(entry, _zone) { entry.route },
      "day" => ->(entry, zone) { entry.time.getlocal(zone).strftime("%Y-%m-%d") }
    }.freeze
    ORDERS = { "count" => :count, "errors" => :errors, "p95" => :p95 }.freeze

    def initialize(entries, by:, zone:)
      @by = by
      @times = Hash.new { |hash, key| hash[key] = [] }
      @errors = Hash.new(0)
      entries.each do |entry|
        key = KEYS.fetch(by).call(entry, zone)
        @times[key] << entry.ms  # 行そのものは捨て、時間だけを覚える
        @errors[key] += 1 if entry.error?
      end
    end

    # 日ごとの集計は日付順。それ以外は、指定された値の大きい順
    def rows(sort:, limit:)
      rows = @times.map { |key, times| build(key, times.sort) }
      return rows.sort_by(&:key).last(limit) if @by == "day"

      order = ORDERS.fetch(sort)
      rows.sort_by { |row| [-row.public_send(order), row.key] }.first(limit)
    end

    private

    def build(key, times)
      Row.new(
        key: key, count: times.size, errors: @errors[key],
        average: times.sum / times.size, p95: times[(times.size * 95 / 100.0).ceil - 1]
      )
    end
  end
end
```

### 出力の形を決める

```ruby
# logstat/lib/logstat/formatters.rb
require "json"

module Logstat
  module Formatters
    TEXT = lambda do |rows|
      lines = rows.map do |row|
        format("%8d %6.1f%% %9.1fms %9.1fms  %s", row.count, row.error_rate * 100, row.average, row.p95, row.key)
      end
      ["   COUNT  ERROR     AVERAGE         P95  KEY", *lines].join("\n")
    end

    JSON_LIST = lambda do |rows|
      JSON.pretty_generate(
        rows.map do |row|
          row.to_h.merge(average: row.average.round(1), error_rate: row.error_rate.round(4))
        end
      )
    end

    ALL = { "text" => TEXT, "json" => JSON_LIST }.freeze
  end
end
```

### オプションと終了コード

```ruby
# logstat/lib/logstat/cli.rb
require "optparse"

module Logstat
  class CLI
    DEFAULTS = { by: "path", sort: "count", limit: 10, format: "text", zone: "+09:00" }.freeze

    def initialize(argv, stdin: $stdin, stdout: $stdout, stderr: $stderr)
      @argv = argv.dup
      @stdin = stdin
      @stdout = stdout
      @stderr = stderr
      @options = DEFAULTS.dup
    end

    # 終了コードを返す。0 は成功、1 は入力を読めない、2 は使い方の間違い
    def run
      files = parser.parse(@argv)
      return show_help if @options[:help]

      reader = Reader.new(to_enum(:each_line, files))
      entries = reader.lazy.select { |entry| filter.match?(entry) }
      stats = Stats.new(entries, by: @options[:by], zone: @options[:zone])
      rows = stats.rows(sort: @options[:sort], limit: @options[:limit])

      @stdout.puts Formatters::ALL.fetch(@options[:format]).call(rows)
      @stderr.puts "#{reader.skipped} 行を読めませんでした" if reader.skipped.positive?
      0
    rescue UsageError, OptionParser::ParseError => error
      @stderr.puts error.message, "使い方は --help で確かめられます"
      2
    rescue SystemCallError => error
      @stderr.puts "入力を読めません: #{error.message}"
      1
    end

    private

    def each_line(files, &block)
      return @stdin.each_line(&block) if files.empty?

      files.each { |path| File.foreach(path, &block) }
    end

    def filter
      @filter ||= Filter.new(
        statuses: @options[:statuses], since: @options[:since], before: @options[:until], prefix: @options[:path]
      )
    end

    def show_help
      @stdout.puts parser.help
      0
    end

    def parser
      @parser ||= OptionParser.new("使い方: logstat [オプション] [ファイル...]") do |on|
        on.on("--by KEY", Stats::KEYS.keys, "まとめる単位（path、day）") { |v| @options[:by] = v }
        on.on("--status CODE", "ステータスで絞り込む（404、5xx）") { |v| @options[:statuses] = Filter.parse_status(v) }
        on.on("--since TIME", "この時刻から") { |v| @options[:since] = parse_time(v) }
        on.on("--until TIME", "この時刻の手前まで") { |v| @options[:until] = parse_time(v) }
        on.on("--path PREFIX", "パスの先頭で絞り込む") { |v| @options[:path] = v }
        on.on("--sort KEY", Stats::ORDERS.keys, "並べ替え（count、errors、p95）") { |v| @options[:sort] = v }
        on.on("--limit N", Integer, "表示する件数") { |v| @options[:limit] = positive(v) }
        on.on("--format NAME", Formatters::ALL.keys, "出力の形式（text、json）") { |v| @options[:format] = v }
        on.on("--zone OFFSET", /\A[+-]\d\d:\d\d\z/, "日付を求める時差（+09:00）") { |v| @options[:zone] = v }
        on.on("-h", "--help", "使い方を表示する") { @options[:help] = true }
      end
    end

    def parse_time(text)
      raise UsageError, "時刻には時差も書いてください: #{text}" unless text.match?(/(?:Z|[+-]\d\d:\d\d)\z/)

      Time.iso8601(text)
    rescue ArgumentError
      raise UsageError, "時刻として読めません: #{text}"
    end

    def positive(number)
      raise UsageError, "件数は 1 以上にしてください: #{number}" unless number.positive?

      number
    end
  end
end
```

### 設計で見てほしいところ

- **例外を捕まえるのは 1 か所だけ。** 奥の部品は投げるだけで、終了コードに変えるのは `CLI#run` の役割です。
- **選べるものは表にした。** `KEYS`、`ORDERS`、`ALL` から選ぶので、利用者の入力が `public_send` に直接届くことはありません。項目を増やすのも、1 行足すだけです。
- **入出力を外から渡せる。** `StringIO` を渡せば、別のプロセスを起動せずに `CLI` をテストできます。
- **ファイルの数を、奥に伝えない。** `to_enum(:each_line, files)` のおかげで、`Reader` からは 1 本の流れに見えます。

100 万行の `big.log` を解析したとき、メモリの使用量は最大で 33 MB でした。覚えているのは時間の数値だけですが、行数に比例して増えます。十億行を扱うなら、「10 ミリ秒以上 20 ミリ秒未満が何件」のように区間ごとに数える方法へ変えます。p95 は、その区間の精度までしか分からなくなります。

---

[前へ：第2部 総合演習](capstone.md) ｜ [目次](../README.md) ｜ [次へ：第3部 Web サーバーと Rack](../part03/README.md)
