# 第 9 章　メソッドとブロック：処理を値として渡す

## この章のゴール

- 位置引数、キーワード引数、省略できる引数を使い分けられる
- ブロックを受け取るメソッドを、自分で書ける
- Proc と lambda の違い、`return`・`next`・`break` の違いを説明できる
- Rails の `routes.draw` や `validates` を、ふつうのメソッド呼び出しとして読める

## iOS の視点

次の 2 つのコードは、同じ考え方で書かれています。

```swift
VStack(spacing: 8) {
    Text("買い物リスト")
    Button("追加") { add() }
}
```

```ruby
Rails.application.routes.draw do
  get "/todos", to: "todos#index"
  resources :users
end
```

`VStack` は特別な構文ではありません。最後の引数にクロージャを受け取る、ふつうの型です。Ruby の `draw` も、ブロックを受け取るふつうのメソッドです。`get` と `resources` は、かっこを省いたメソッド呼び出しです。

Rails のコードが魔法に見えたら、かっこを補って読んでみてください。この章では、その読み方と、同じ仕組みの作り方を学びます。

## メソッドの定義

最後に評価した式の値が、そのまま戻り値になります。`return` は、途中で抜けるときだけ書きます。

```ruby
def full_name(user)
  "#{user.last_name} #{user.first_name}"
end

def full_name(user) = "#{user.last_name} #{user.first_name}"     # 1 行で書く形
```

名前の最後の 1 文字には、約束があります。

| 最後の文字 | 約束 | 例 |
| --- | --- | --- |
| `?` | 真偽値を返す | `empty?`、`nil?` |
| `!` | 注意が必要な版。元を書き換える、失敗すると例外になる、など | `map!`、Rails の `save!` |
| `=` | 代入の形で呼べる | `user.name = "山田"` |

## 引数の種類

| 種類 | 定義 | 呼び出し |
| --- | --- | --- |
| 位置引数 | `def add(title)` | `add("牛乳")` |
| 省略できる位置引数 | `def add(title, count = 1)` | `add("牛乳")` |
| キーワード引数 | `def add(title:)` | `add(title: "牛乳")` |
| 省略できるキーワード引数 | `def add(title:, count: 1)` | `add(title: "牛乳")` |
| 残りの位置引数 | `def add(*titles)` | `add("牛乳", "卵")` |
| 残りのキーワード引数 | `def add(**options)` | `add(color: "red")` |

引数が 2 つを超えたら、キーワード引数にしてください。`create_user("山田", true, false)` では、何が `true` なのか、呼び出す側を見ても分かりません。

### やってみよう：引数を受け取り、展開して渡す

```ruby
# ch09/arguments.rb
def notify(user, *tags, channel:, retries: 0, **options)
  puts "user=#{user} tags=#{tags} channel=#{channel} retries=#{retries} options=#{options}"
end

notify "山田", channel: :push
notify "山田", "急ぎ", "請求", channel: :mail, retries: 3, color: "red"

# 配列と Hash を、引数に展開して渡す
tags = ["急ぎ", "請求"]
settings = { channel: :mail, retries: 3 }
notify("山田", *tags, **settings)
```

```text
user=山田 tags=[] channel=push retries=0 options={}
user=山田 tags=["急ぎ", "請求"] channel=mail retries=3 options={color: "red"}
user=山田 tags=["急ぎ", "請求"] channel=mail retries=3 options={}
```

`*` と `**` は、定義では「まとめて受け取る」、呼び出しでは「展開して渡す」という意味になります。

変数名とキーワードが同じときは、値を省けます。`channel = :mail` のあとなら、`notify("山田", channel:)` は `notify("山田", channel: channel)` と同じ意味です。Hash も `{ channel: }` と書けます。

Ruby 2 の頃は、Hash を渡すと自動でキーワード引数になりました。Ruby 3 からは、`**` で展開しないとエラーになります。昔の記事やコードを読むときに思い出してください。

### 間違えると、両側を並べて教えてくれる

```ruby
# ch09/keyword_error.rb
def create(title:)
  puts title
end

create(titel: "milk")
```

```text
ch09/keyword_error.rb:2:in 'Object#create': missing keyword: :title (ArgumentError)

    caller: ch09/keyword_error.rb:6
    | create(titel: "milk")
      ^^^^^^
    callee: ch09/keyword_error.rb:2
    | def create(title:)
          ^^^^^^
	from ch09/keyword_error.rb:6:in '<main>'
```

`caller` が呼び出した側、`callee` が定義の側です。2 つを見比べると、つづりの違いに気づけます。

## ブロック

ブロックは、メソッド呼び出しに付ける処理のかたまりです。Swift の末尾クロージャにあたります。受け取ったメソッドは、`yield` でブロックを動かします。

![ブロックと yield · 下の blocks.rb の動き](../images/ch09-1.png)

**動かせる図**：[yield の行き来](https://kimiaki704.github.io/ruby-learning/part02/ch09-methods-blocks.html#ch09-yield)

### やってみよう：yield で行き来する

```ruby
# ch09/blocks.rb
def twice
  puts "始まり"
  first = yield(1)
  second = yield(2)
  puts "ブロックの答えは #{first} と #{second}"
end

twice do |number|
  puts "  #{number} 回目"
  number * 10
end
```

```text
始まり
  1 回目
  2 回目
ブロックの答えは 10 と 20
```

`yield(1)` の `1` が、ブロックの引数 `number` に入ります。ブロックの最後の値が、`yield` の戻り値になります。

### `{ }` と `do … end`

1 行なら `{ }`、複数行なら `do … end` を使うのが習慣です。どちらも同じブロックですが、かっこを省いたときに、どのメソッドへ渡るかが違います。

```ruby
puts [1, 2, 3].map { |n| n * 2 }          # 2、4、6
puts [1, 2, 3].map do |n| n * 2 end       # #<Enumerator:0x00007f3bdde671c8>
```

下の行では、ブロックが `map` ではなく `puts` に渡っています。`puts` はブロックを無視し、`map` はブロックなしで呼ばれました。

### 短い書き方

次の 4 行は、同じ意味です。

```ruby
names.map { |name| name.upcase }
names.map { it.upcase }                   # it は 1 つ目の引数
names.map { _1.upcase }                   # 引数を番号で指す
names.map(&:upcase)                       # メソッドを 1 つ呼ぶだけのとき
```

### 途中で抜ける：next・break・return

| 書き方 | 終わるもの |
| --- | --- |
| `next` | ブロックの、今の 1 回だけ |
| `break` | ブロックを渡した呼び出し（`each` など）全体 |
| `return` | ブロックを書いたメソッド全体 |

```ruby
# ch09/jumps.rb
def first_even(numbers)
  numbers.each { |n| return n if n.even? }     # メソッド first_even から戻る
  nil
end

puts first_even([3, 4, 5, 6])

doubled = [1, 2, 3].map { |n| next 0 if n == 2; n * 2 }   # この 1 回だけ終える
p doubled

found = [1, 2, 3].each { |n| break n * 100 if n == 2 }    # each ごと終える
p found
```

```text
4
[2, 0, 6]
200
```

Swift のクロージャに書いた `return` は、クロージャだけを終えます。Ruby のブロックに書いた `return` は、外側のメソッドまで終えます。Swift の `return` と同じ役目をするのは `next` です。

## ブロックを受け取るメソッドを書く

自分で書く場面は、主に 3 つです。

| 型 | 例 |
| --- | --- |
| 前後に処理を挟む | 時間を計る、ファイルを開いて必ず閉じる、データベースのトランザクション |
| やり直す | 通信に失敗したら、間を置いてもう一度（演習 9-3） |
| 必要なときだけ計算する | 覚えていなければ計算する（演習 9-4） |

### やってみよう：前後に処理を挟む

```ruby
# ch09/measure.rb
def measure(label)
  started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  yield
ensure
  elapsed = Process.clock_gettime(Process::CLOCK_MONOTONIC) - started
  puts format("%s: %.1f ミリ秒", label, elapsed * 1000)
end

total = measure("合計の計算") { (1..1_000_000).sum { |n| n * 2 } }
puts total
```

```text
合計の計算: 42.2 ミリ秒
1000001000000
```

ミリ秒の値は、実行のたびに変わります。

`ensure` の部分は、例外が起きても必ず通ります（第 12 章）。`measure` の戻り値は、`yield` の値、つまりブロックの値です。だから、時間を計る処理を足しても、外側のコードはそのまま動きます。

標準ライブラリにも、同じ型のメソッドがあります。`File.open` にブロックを渡すと、抜けるときに必ずファイルを閉じます。

```ruby
File.open("memo.txt", "w") { |file| file.puts "牛乳" }
```

### ブロックがないとき

ブロックなしで呼ばれたのに `yield` すると、`no block given (yield)` というエラーになります。ブロックがあるかどうかは、`block_given?` で調べられます。

## Proc と lambda：ブロックを値として持つ

ブロックは、そのままでは変数に入れられません。値として持ち運ぶときは、`Proc` というオブジェクトにします。`->(引数) { … }` で作る lambda も、`Proc` の一種です。

```ruby
# ch09/lambdas.rb
tax = ->(price) { price * 110 / 100 }
puts tax.call(1000)             # 1100
puts tax.(1000)                 # 同じ意味の短い書き方

p [100, 200].map(&tax)          # & を付けると、ブロックとして渡せる
p ["a", "b"].map(&:upcase)      # { |s| s.upcase } の短い書き方

def keep(&block) = block        # 受け取ったブロックを、値として返す
greet = keep { |name| "こんにちは、#{name}さん" }
puts greet.call("山田")
puts greet.lambda?              # false（ブロックから作ったものは proc）
```

```text
1100
1100
[110, 220]
["A", "B"]
こんにちは、山田さん
false
```

`&` は、ブロックと値を行き来させる記号です。定義の `&block` はブロックを値にし、呼び出しの `&tax` は値をブロックにします。

|  | lambda | proc |
| --- | --- | --- |
| 作り方 | `->(x) { … }` | `&block` で受け取る、`proc { … }` |
| 引数の数が違うとき | エラーになる | 足りない分は `nil`、余った分は捨てる |
| 中の `return` | 自分だけを終える | 書かれたメソッドごと終える |

自分で作るときは lambda を選びます。引数の数も `return` も、ふつうのメソッドと同じ動きになるからです。

Rails の `scope :done, -> { where(done: true) }` も、lambda を渡しています。その場では実行せず、`done` が呼ばれるたびに動かすためです。

## クロージャ：まわりの変数を捕まえる

```ruby
# ch09/closure.rb
count = 0
increment = -> { count += 1 }

increment.call
increment.call
puts count                      # 2

def show_count
  puts count                    # def の中からは、外のローカル変数が見えない
end

begin
  show_count
rescue NameError => error
  puts error.message
end
```

```text
2
undefined local variable or method 'count' for main
```

ブロックと lambda は、書かれた場所のローカル変数を捕まえます。値の写しではなく、変数そのものを捕まえるので、外の `count` が増えます。`def` で作るメソッドは、外のローカル変数を捕まえません。

### `[weak self]` は要らない

Swift は、参照の数を数えてメモリを片づけます。だから、お互いを参照し合うと残ってしまいます。Ruby は、どこからもたどり着けなくなったオブジェクトをまとめて片づけます。この仕組みをガベージコレクションと呼びます。お互いを参照し合っていても片づくので、`[weak self]` にあたる書き方は要りません。

ただし、メモリが漏れないわけではありません。定数に入れた配列や Hash は、プロセスが終わるまで残ります。そこへ足し続けるだけで消さないコードは、サーバーのメモリを少しずつ使い切ります。

## Rails の書き方の正体

「iOS の視点」に出てきた `routes.draw` を、小さく作ってみます。

```ruby
# ch09/router.rb
class Router
  def self.draw(&block)
    router = new
    router.instance_exec(&block)  # ブロックの中の self を router にして動かす
    router
  end

  def initialize
    @routes = {}
  end

  def get(path, to:)
    @routes[["GET", path]] = to
  end

  def post(path, to:)
    @routes[["POST", path]] = to
  end

  def resolve(verb, path)
    @routes.fetch([verb, path], "errors#not_found")
  end
end

routes = Router.draw do
  get "/todos", to: "todos#index"
  post "/todos", to: "todos#create"
end

puts routes.resolve("GET", "/todos")
puts routes.resolve("GET", "/nothing")
```

```text
todos#index
errors#not_found
```

鍵は `instance_exec` です。渡されたブロックを、`self` を差し替えて動かします。相手を書かずに `get` と書くと `self` のメソッドを呼ぶので、`router.get` と同じ意味になります。

このように、ある目的に特化した書き方を、もとの言語の中に作ったものを DSL と呼びます。

`validates :title, presence: true` は、もっと単純です。クラスの本体では、`self` がそのクラス自身です。だから、クラスが持っている `validates` メソッドを呼んでいるだけです。第 13 章の演習で、自分でも作ります。

### 自分で作るときは、まず引数で渡す

`instance_exec` で `self` を差し替えると、ブロックを書いた側の `@name` やメソッドが見えなくなります。使う人を驚かせやすいので、自分で作るときは、引数で渡す形から始めてください。

```ruby
Router.build do |router|
  router.get "/todos", to: "todos#index"      # 誰のメソッドかが、読めば分かる
end
```

## まとめ

- 引数が 2 つを超えたら、キーワード引数にする
- `yield` はブロックへ行って戻る。ブロックの最後の値が、`yield` の値になる
- `next` は今の 1 回、`break` は呼び出し全体、`return` は外側のメソッドを終える
- 値として持つなら lambda を使う。クロージャは変数そのものを捕まえる
- Rails の DSL は、かっこを省いたメソッド呼び出しと、ブロックでできている

## 演習課題

### 9-1 ★ Rails のコードを、かっこ付きで読む

```ruby
class Todo < ApplicationRecord
  belongs_to :user
  validates :title, presence: true, length: { maximum: 100 }
  scope :recent, -> { order(created_at: :desc) }
  before_save :strip_title, if: :title_changed?
end
```

1. 省かれているかっこを、すべて補って書き直してください。
2. `belongs_to`、`validates`、`scope`、`before_save` に渡している、位置引数とキーワード引数を書き出してください。
3. `scope` に lambda を渡さず、`order(created_at: :desc)` をそのまま渡すと、いつ実行されますか。

### 9-2 ★ どこへ戻るか

5 つのメソッドが何を返すか、予想してから実行してください。

```ruby
# ch09/where.rb
def a
  [1, 2, 3].each { |n| return n if n == 2 }
  :end
end

def b
  [1, 2, 3].each { |n| next if n == 2 }
  :end
end

def c
  result = [1, 2, 3].each { |n| break n * 100 if n == 2 }
  [result, :end]
end

def d
  check = ->(n) { return n * 10 }
  check.call(2)
  :end
end

def e
  check = proc { |n| return n * 10 }
  check.call(2)
  :end
end

p a, b, c, d, e
```

### 9-3 ★★ やり直すメソッド

ブロックが失敗したら、間を置いてやり直す `with_retry` を書いてください。第 7 章の再試行を、どこからでも使える形にします。

| 引数 | 意味 | 既定値 |
| --- | --- | --- |
| `attempts:` | 最大で何回試すか | `3` |
| `on:` | やり直す例外の種類 | `[IOError, SystemCallError]` |
| `base:` | 1 回目の待ち時間の上限（秒）。以後、2 倍ずつ増やす | `0.5` |
| `sleeper:` | 待つ処理。秒数を受け取る lambda | `sleep` を呼ぶもの |

待ち時間は、0 から上限までの乱数にします。ブロックには、何回目かを渡します。例外の捕まえ方は `rescue *on` と書けます。`begin` からやり直すには `retry` を使います。

```ruby
# ch09/with_retry_test.rb
require "minitest/autorun"
require_relative "with_retry"

class WithRetryTest < Minitest::Test
  def setup
    @waits = []
    @sleeper = ->(seconds) { @waits << seconds }  # 眠る代わりに秒数を記録する
  end

  def test_成功したらブロックの値を返す
    assert_equal "ok", with_retry(sleeper: @sleeper) { "ok" }
    assert_empty @waits
  end

  def test_失敗したらやり直す
    result = with_retry(sleeper: @sleeper) do |attempt|
      raise IOError, "切れた" if attempt < 3

      "#{attempt} 回目で成功"
    end
    assert_equal "3 回目で成功", result
    assert_equal 2, @waits.size
  end

  def test_上限に達したら最後の例外を投げる
    calls = 0
    assert_raises(Errno::ECONNREFUSED) do
      with_retry(attempts: 4, sleeper: @sleeper) { calls += 1; raise Errno::ECONNREFUSED }
    end
    assert_equal 4, calls
  end

  def test_対象でない例外はやり直さない
    calls = 0
    assert_raises(ArgumentError) do
      with_retry(sleeper: @sleeper) { calls += 1; raise ArgumentError }
    end
    assert_equal 1, calls
  end

  def test_待ち時間の上限が倍々に広がる
    assert_raises(IOError) { with_retry(attempts: 5, base: 1, sleeper: @sleeper) { raise IOError } }
    @waits.zip([1, 2, 4, 8]) { |wait, limit| assert_includes 0..limit, wait }
  end
end
```

待つ処理を外から渡しているので、テストは一瞬で終わります。

### 9-4 ★★ 期限つきのキャッシュ

計算した値を、決めた秒数だけ覚えておく `TtlCache` を書いてください。覚えていれば、その値を返します。なければブロックで計算して、覚えます。

```ruby
# ch09/ttl_cache_test.rb
require "minitest/autorun"
require_relative "ttl_cache"

class TtlCacheTest < Minitest::Test
  def setup
    @now = 0
    @cache = TtlCache.new(clock: -> { @now })  # 時計を外から渡し、待たずに試す
    @calls = 0
  end

  # 呼ばれた回数を数えながら、値を計算する
  def fetch(key = "tokyo", ttl: 60)
    @cache.fetch(key, ttl: ttl) { @calls += 1; "#{key} の天気 #{@calls}" }
  end

  def test_2回目は計算しない
    assert_equal "tokyo の天気 1", fetch
    assert_equal "tokyo の天気 1", fetch
    assert_equal 1, @calls
  end

  def test_期限が来たら計算し直す
    fetch
    @now = 59
    assert_equal "tokyo の天気 1", fetch
    @now = 60
    assert_equal "tokyo の天気 2", fetch
  end

  def test_キーごとに別々に覚える
    fetch("tokyo")
    fetch("osaka")
    assert_equal 2, @calls
  end

  def test_nilも覚える
    2.times { @cache.fetch("none", ttl: 60) { @calls += 1; nil } }
    assert_equal 1, @calls
  end

  def test_例外は覚えない
    assert_raises(IOError) { @cache.fetch("tokyo", ttl: 60) { raise IOError } }
    assert_equal "tokyo の天気 1", fetch
  end

  def test_消したら計算し直す
    fetch
    @cache.delete("tokyo")
    assert_equal "tokyo の天気 2", fetch
  end
end
```

`nil` も覚えるテストがあるのは、なぜでしょうか。値が見つからなかったことを覚えないと、何が起きるか考えてください。このキャッシュは、第 10 章で上限を付け、第 13 章で gem にします。

### 9-5 ★★ map と reduce を自分で書く

`my_map`、`my_select`、`my_reduce`、`my_group_by` を、`each` と `yield` だけで書いてください。

```ruby
# ch09/my_enum_test.rb
require "minitest/autorun"
require_relative "my_enum"

class MyEnumTest < Minitest::Test
  NUMBERS = [1, 2, 3, 4].freeze

  def test_map
    assert_equal [2, 4, 6, 8], my_map(NUMBERS) { |n| n * 2 }
  end

  def test_select
    assert_equal [2, 4], my_select(NUMBERS, &:even?)
  end

  def test_reduce
    assert_equal 10, my_reduce(NUMBERS, 0) { |sum, n| sum + n }
    assert_equal "1234", my_reduce(NUMBERS, "") { |text, n| text + n.to_s }
  end

  def test_group_by
    assert_equal({ "奇数" => [1, 3], "偶数" => [2, 4] }, my_group_by(NUMBERS) { |n| n.odd? ? "奇数" : "偶数" })
  end
end
```

### 9-6 ★★★ HTML を組み立てる DSL

次のように書くと HTML の文字列を返す `Html` を作ってください。

```ruby
Html.build do
  div(class: "card") do
    h1 "買い物"
    ul { ["牛乳", "卵"].each { |name| li name } }
  end
end
# => <div class="card"><h1>買い物</h1><ul><li>牛乳</li><li>卵</li></ul></div>
```

- 使えるタグは `div`、`h1`、`p`、`ul`、`li`、`a` の 6 つ。ほかの名前は `NoMethodError` にする
- 中身と属性の値に含まれる `<`、`>`、`&`、`"` は、`CGI.escapeHTML` で置き換える。`require "cgi/escape"` で使える

タグごとに同じ形のメソッドを 6 回書く代わりに、`define_method` を調べて使ってみてください。

---

[前へ：第8章 値と変数](ch08-values.md) ｜ [目次](../README.md) ｜ [次へ：第10章 クラスとモジュール](ch10-classes-modules.md)
