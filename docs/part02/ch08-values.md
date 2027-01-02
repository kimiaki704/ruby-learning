# 第 8 章　値・変数・制御構造：変数はオブジェクトの名札

## この章のゴール

- 代入や引数渡しでは中身がコピーされないことを、図に描いて説明できる
- `nil` をどこで受け止めるかを決め、奥まで持ち込まずに書ける
- 文字列・シンボル・数値の落とし穴を避けられる
- エラーメッセージから、間違えた行までたどれる

## iOS の視点

次の Swift のコードでは、`a` は `"hello"` のままです。

```swift
var a = "hello"
var b = a
b.append("!")      // a は "hello"、b は "hello!"
```

Swift の `String` は値型なので、代入すると別の値になります。Ruby で同じことをすると、`a` まで変わります。

アプリなら、影響はその人の画面だけで済みます。サーバーでは、1 つのプロセスが大勢のリクエストを処理し続けます。ある人のために書き換えた値が、次の人の画面に出てしまうこともあります。この章では、そうならない書き方を身につけます。

## 変数はオブジェクトの名札

Ruby の変数は、値を入れる箱ではありません。オブジェクトに付ける名札です。

![変数とオブジェクト · Swift の値型との違い](../images/ch08-1.png)

**動かせる図**：[変数とオブジェクト](https://kimiaki704.github.io/ruby-learning/part02/ch08-values.html#ch08-tags)

どんな値を代入しても同じです。Swift のクラスのインスタンスを代入したときの動きが、すべての値に当てはまると考えてください。

### やってみよう：名札を増やして、付け替える

```ruby
# ch08/names.rb
a = "hello".dup      # dup は複製。ここでは、書き換えてよい文字列を用意している
b = a                # 名札が 2 枚になる。文字列は 1 つのまま

b << "!"             # b の先にある文字列を書き換える
puts a               # hello!

b = "bye"            # 名札 b を、別の文字列に付け替える
puts a               # hello!
puts a.equal?(b)     # false（同じオブジェクトかどうか）
```

`<<` は、名札の先にある文字列そのものを書き換えます。`=` は、名札を付け替えるだけです。この 2 つの区別が、この章でいちばん大事な点です。

`b += "!"` は `b = b + "!"` の省略形です。新しい文字列を作って名札を付け替えるので、`a` は変わりません。

メソッドの引数も名札です。渡した先で中身を書き換えると、呼び出した側の変数からも変わって見えます。数、シンボル、`true`、`false`、`nil` には中身を書き換える方法がないので、この心配はいりません。

### サーバーで起きる事故

検索の件数を決めるメソッドです。どこが危ないか、実行する前に考えてみてください。

```ruby
# ch08/shared_default.rb
DEFAULTS = { limit: 20 }

def search_options(limit)
  options = DEFAULTS                  # コピーのつもりが、名札が増えただけ
  options[:limit] = limit if limit
  options
end

p search_options(500)    # A さんのリクエスト
p search_options(nil)    # B さんのリクエスト
```

```text
{limit: 500}
{limit: 500}
```

B さんは何も指定していないのに、500 件になりました。`options` は `DEFAULTS` に付けた 2 枚目の名札です。A さんのために書き換えた値は、プロセスが終わるまで残ります。1 回ずつ動かすテストでは、見つかりにくい種類のバグです。

### 防ぐ道具は 3 つ

| 道具 | すること | 注意 |
| --- | --- | --- |
| `merge`、`map`、`+` など | 元を変えずに、新しいものを返す | `merge!` や `map!` のように `!` が付くと、元を書き換える |
| `freeze` | 書き換えようとしたら例外にする | 効くのは外側の 1 段だけ。中の配列や Hash は書き換えられる |
| `dup` | 複製を作る | こちらも外側の 1 段だけ。中の配列や Hash は共有したまま |

基本は「新しいものを返す」です。先ほどのメソッドは、こう直します。

```ruby
DEFAULTS = { limit: 20 }.freeze

def search_options(limit)
  limit ? DEFAULTS.merge(limit: limit) : DEFAULTS
end
```

`freeze` を付けておくと、うっかり書き換えたときに `FrozenError: can't modify frozen Hash: {limit: 20}` で止まります。定数に配列や Hash を入れるときは、`freeze` を付ける習慣にしてください。

### 変数が見える範囲

名前の 1 文字目で、種類と見える範囲が決まります。

| 書き方 | 種類 | 見える範囲 |
| --- | --- | --- |
| `name` | ローカル変数 | そのメソッドの中だけ。`def` の外にある変数は見えない |
| `@name` | インスタンス変数 | そのオブジェクトの中 |
| `Name`、`NAME` | 定数（クラス名も定数） | 定義したクラスやモジュールの中。外からは `クラス名::NAME` |
| `$name` | グローバル変数 | 全体。自分では使わない |

間違いに気づきにくい点が 2 つあります。

- 代入していない `@name` を読んでも、エラーにならず `nil` が返る。打ち間違えても、その場では分からない
- 定数に代入し直しても、警告が出るだけで止まらない

## nil とのつきあい方

`nil` は「値がない」ことを表すオブジェクトです。Swift の Optional と違い、どの変数にも入ります。確かめ忘れても、実行するまで誰も教えてくれません。

| Swift | Ruby |
| --- | --- |
| `user?.name` | `user&.name` |
| `name ?? "ゲスト"` | `name \|\| "ゲスト"` |
| `guard let user else { return }` | `return if user.nil?` |
| `if let user { … }` | `if user … end` |
| `user!`（なければ落ちる） | `users.fetch(:owner)`（なければ例外） |

条件で偽になるのは `nil` と `false` だけです。`0`、空の文字列、空の配列は、どれも真になります。

`count ||= 0` という書き方もよく見ます。`count` が `nil` か `false` のときだけ `0` を代入する、という意味です。

### `||` は false も置き換える

`??` は `nil` だけを置き換えます。`||` は `false` も「ない」とみなします。

```ruby
options = { enabled: false }

options[:enabled] || true         # true（false を指定したのに、true になる）
options.fetch(:enabled, true)     # false
```

真偽値の既定値には `fetch` を使ってください。2 つ目の引数は、キーがないときだけ使われます。

### 入口で止め、奥へ持ち込まない

`&.` を重ねると、エラーは出なくなります。その代わり、どこで値がなくなったのかが分からなくなります。

```ruby
city = user&.address&.city&.upcase     # nil になっても、原因が 3 通りある
```

入口で確かめておけば、その先のコードは `nil` を考えずに書けます。

```ruby
def greeting(user)
  return "ようこそ" if user.nil?       # Swift の guard と同じ役目

  "#{user.name} さん、こんにちは"
end
```

必ずあるはずの値は、`[]` ではなく `fetch` で取り出します。

```ruby
config = { host: "localhost" }

config[:port]                # nil（ここでは何も起きず、離れた場所で失敗する）
config.fetch(:port)          # KeyError: key not found: :port
config.fetch(:port, 3000)    # 3000
```

失敗は、原因の近くで早く起きるほど直しやすくなります。

## 文字列

| 書き方 | 使いどころ |
| --- | --- |
| `"こんにちは、#{name}"` | 値を埋め込む。Swift の `\(name)` にあたる。`\n` は改行になる |
| `'\d+\n'` | 書いたとおりの文字にする。`\n` は 2 文字のまま |
| `<<~TEXT` から `TEXT` まで | 複数行の文字列。行頭の字下げは取り除かれる |
| `%w[todo doing done]` | 文字列の配列。`["todo", "doing", "done"]` と同じ |

### 入力の検査には `\A` と `\z` を使う

正規表現の `^` と `$` は、文字列ではなく「行」の先頭と末尾です。入力の検査に使うと、改行でかわされます。

```ruby
input = "123\n<script>"

input.match?(/^\d+$/)       # true（1 行目だけで合格してしまう）
input.match?(/\A\d+\z/)     # false（全体が数字でなければ不合格）
```

### 先頭にある `frozen_string_literal` の行

既存のコードでは、ファイルの 1 行目に `# frozen_string_literal: true` とよく書かれています。そのファイルに直接書いた文字列を、書き換えられないようにする指定です。

指定がなければ、Ruby 4.0 では書き換えられます。ただし `ruby -W:deprecated` で動かすと、将来は書き換えられなくなるという警告が出ます。書き換えるつもりの文字列を `"".dup` のように作っておけば、どちらでも動きます。

## シンボル

`:limit` のように、コロンで始まる値がシンボルです。決まった名前を表し、Hash のキーや選択肢に使います。見た目は似ていても、文字列とは別物です。

```ruby
:limit == "limit"                          # false
{ limit: 20 } == { :limit => 20 }          # true（左は右の省略形）
```

落とし穴は Hash のキーです。JSON を読むと、キーは文字列になります。

```ruby
require "json"

data = JSON.parse('{"limit": 20}')
data["limit"]                              # 20
data[:limit]                               # nil

data = JSON.parse('{"limit": 20}', symbolize_names: true)
data[:limit]                               # 20
```

外から来たデータを受け取った場所でキーの種類をそろえ、自分のコードの中ではシンボルに統一すると、混乱しません。

## 数値

| 式 | 結果 | 注意 |
| --- | --- | --- |
| `7 / 2` | `3` | 整数どうしの割り算は、整数になる |
| `-7 / 2` | `-4` | 小さいほうへ丸める。Swift では `-3` |
| `7.fdiv(2)` | `3.5` | 小数がほしいときに使う |
| `0.1 + 0.2` | `0.30000000000000004` | 小数には誤差がある |
| `2**64` | `18446744073709551616` | 整数はあふれない |
| `"5" + 5` | `TypeError` | 文字列と数は、自動では変換されない |
| `"abc".to_i` | `0` | 間違いが隠れる |
| `Integer("abc", 10)` | `ArgumentError` | 数でなければ例外になる。外から来た値にはこちらを使う |

`Integer` の 2 つ目の引数は「10 進数として読む」という指定です。省略すると、`"010"` を 8 進数とみなして 8 を返します。

### お金は整数で持つ

```ruby
(4.35 * 100).floor      # 434（4.35 ドルは 435 セントのはず）
(100 * 1.1).ceil        # 111（100 円に 10% を足すと 110 円のはず）

100 * 110 / 100         # 110
```

小数の誤差は、切り捨てや切り上げをした瞬間に 1 円の差になります。金額は、円やセントのようにいちばん小さい単位の整数で持ち、割り算は最後に 1 回だけ行います。

## 条件分岐

`if` は値を返します。最後に評価した式が、全体の値になります。

```ruby
label =
  if total.zero?
    "なし"
  else
    "#{total} 件"
  end
```

1 行で済む条件は、`return if user.nil?` のように後ろへ置けます。`unless` は `if` の否定です。`else` と組み合わせると読みにくいので、その場合は `if` に直してください。

### case は、Swift の switch にあたる

```ruby
# ch08/status.rb
def describe(status)
  case status
  when 200..299 then "成功"
  when 404      then "見つからない"
  when 400..499 then "送った側の誤り"
  when 500..    then "サーバー側の失敗"
  else "そのほか"
  end
end

[200, 404, 422, 503].each do |status|
  puts "#{status}: #{describe(status)}"
end
```

```text
200: 成功
404: 見つからない
422: 送った側の誤り
503: サーバー側の失敗
```

上から順に調べて、最初に当てはまった枝だけを使います。`404` を `400..499` より先に書いているのは、そのためです。

Swift と違い、すべての場合を書いたかどうかは検査されません。`else` を省いて、どれにも当てはまらなければ `nil` が返ります。

## 繰り返し

`for` 文もありますが、ほとんど使いません。値の集まりが持つ `each` を呼びます。

| したいこと | 書き方 |
| --- | --- |
| 順に処理する | `list.each { \|item\| … }` |
| 番号も使う | `list.each_with_index { \|item, index\| … }` |
| 回数を決めて繰り返す | `3.times { \|index\| … }` |
| 条件が続く間 | `while (line = socket.gets) … end` |
| ずっと | `loop { … }` |

次の回へ進むのは `next`、繰り返しを抜けるのは `break` です。`next` が Swift の `continue` にあたります。

`{ |item| … }` の部分はブロックと呼ばれます。仕組みは第 9 章で、変換や絞り込みは第 11 章で学びます。

## 等しさの比べ方

| 比べ方 | 調べること | 例 |
| --- | --- | --- |
| `==` | 値が等しいか | `1 == 1.0` は `true` |
| `eql?` | 種類も値も等しいか。Hash がキーを探すときに使う | `1.eql?(1.0)` は `false` |
| `equal?` | 同じオブジェクトか | `"a".equal?("a")` は `false` |
| `===` | 右の値が、左の条件に当てはまるか | `(1..5) === 3` は `true` |

ふだん使うのは `==` です。

`===` には注意してください。Swift の `===` は「同じインスタンスか」を調べますが、Ruby でそれにあたるのは `equal?` です。Ruby の `===` は `case` が内部で使うもので、左側の値が当てはめ方を決めます。

- 範囲なら、その中に入るか：`(200..299) === 200`
- クラスなら、その種類か：`Integer === 5`
- 正規表現なら、形が合うか：`/\A\d+\z/ === "5"`

このおかげで、`when` に範囲もクラスも正規表現も並べられます。

## エラーメッセージの読み方

わざと壊したプログラムを動かして、メッセージを読みます。

```ruby
# ch08/broken.rb
def load_config
  { host: "localhost", prot: 3000 }
end

def next_port(config)
  config[:port] + 1
end

def start
  config = load_config
  puts "次のポート: #{next_port(config)}"
end

start
```

```text
ch08/broken.rb:7:in 'Object#next_port': undefined method '+' for nil (NoMethodError)

  config[:port] + 1
                ^
	from ch08/broken.rb:12:in 'Object#start'
	from ch08/broken.rb:15:in '<main>'
```

次の順に読みます。

1. **何が起きたか。** `undefined method '+' for nil`。`nil` に対して `+` を呼びました。
2. **どこで起きたか。** 7 行目の `^` の位置です。その左にある `config[:port]` が `nil` でした。
3. **どこから来たか。** `from` の行は、呼び出し元を近い順に並べたものです。12 行目から呼ばれ、その前は 15 行目です。

落ちたのは 7 行目ですが、間違えたのは別の行です。`nil` のエラーを見たら、「この `nil` は、どこで生まれたのか」を 1 つずつさかのぼってください。答え合わせは演習 8-3 で行います。

### よく見るエラー

| メッセージ | まず疑うこと |
| --- | --- |
| `undefined method '…' for nil` | キーの打ち間違い、見つからなかった検索結果 |
| `undefined local variable or method '…'` | 名前の打ち間違い、`def` の外にある変数を使った |
| `wrong number of arguments (given 1, expected 2)` | 渡した数と、定義の数の食い違い |
| `no implicit conversion of Integer into String` | 文字列と数を、変換せずにつないだ |
| `key not found: :port` | キーの名前。文字列とシンボルの取り違え |
| `cannot load such file -- …` | `require` の名前。gem の入れ忘れ |

### 途中の値を見る

`p` は値を表示し、同じ値をそのまま返します。式の途中を `p(…)` で囲むだけで、動きを変えずに中身を確かめられます。

止めて調べたいときは、`binding.irb` と書いた行を入れます。Xcode のブレークポイントのように、その行で止まります。変数を見たり、式を試したりできます。`exit` で続きに戻ります。調べ終えたら、行ごと消してください。

## まとめ

- 代入や引数渡しで増えるのは名札だけ。`<<` や `[]=` での書き換えは、同じ中身を指す全員に見える
- 共有する定数は `freeze` し、変えたいときは `merge` などで新しいものを作る
- `nil` は入口で止める。必ずある値は `fetch` で取り出す
- お金は整数で持つ。入力の検査には `\A` と `\z` を使う
- エラーは「何が、どこで、どこから」の順に読む

## 演習課題

### 8-1 ★ 結果を予想する

①から⑧で何が表示されるか、紙に書いてから実行してください。外れたものは、理由を 1 文で書きます。

```ruby
# ch08/predict.rb
a = [1, 2]
b = a
b << 3
p a                                          # ①

c = [1, 2]
d = c
d += [3]
p c                                          # ②

original = { tags: ["ios"] }
copy = original.dup
copy[:tags] << "ruby"
copy[:name] = "山田"
p original                                   # ③

p(0 ? "真" : "偽")                            # ④
p({ enabled: false }[:enabled] || true)      # ⑤
p({ "limit" => 20 }[:limit])                 # ⑥
p "123\n<script>".match?(/^\d+$/)            # ⑦
p Integer === 5, 5 === Integer               # ⑧
```

### 8-2 ★ 混ざるデータを直す

人ごとの予定表を作るコードです。実行すると、期待とは違う結果になります。原因は 2 つあります。両方を説明してから直してください。

```ruby
# ch08/week.rb
SETTINGS = { days: 5, start: "月" }

def new_schedule(days)
  settings = SETTINGS
  settings[:days] = days if days
  Array.new(settings[:days], [])
end

alice = new_schedule(3)
alice[0] << "会議"
p alice                 # 期待: [["会議"], [], []]
p new_schedule(nil)     # 期待: [[], [], [], [], []]
```

**使い方のまとめ**

- `{ limit: 20, days: nil }.compact` → `{limit: 20}`：値が `nil` の項目を除いた、新しい Hash

### 8-3 ★ エラーから原因をたどる

本文の `broken.rb` について答えてください。

1. 間違えたのは何行目ですか。エラーの出た行から、どうたどりましたか。
2. その行は直さずに、`next_port` を 1 か所だけ変えてください。エラーメッセージを読むだけで、本当の原因が分かるようにします。

### 8-4 ★★ ログの 1 行を読み解く

第 1 部の総合演習で作ったサーバーは、次の形のログを出します。

```text
2026-12-25T09:00:00+09:00 GET /todos?page=2 200 512 12.3ms
```

左から、時刻、メソッド、パス、ステータス、本文のバイト数、かかった時間です。リクエストを読めなかったときは、メソッドとパスの代わりに `-` が 1 つ入ります。

1 行を Hash にする `parse_line(line)` を `ch08/log_line.rb` に書いてください。キーは `:time`、`:verb`、`:path`、`:query`、`:status`、`:bytes`、`:ms` の 7 つです。形の違う行には `nil` を返します。名前付きの正規表現 `(?<name>…)` を使うと、読みやすく書けます。

```ruby
# ch08/log_line_test.rb
require "minitest/autorun"
require_relative "log_line"

class LogLineTest < Minitest::Test
  LINE = "2026-12-25T09:00:00+09:00 GET /todos?page=2 200 512 12.3ms"

  def test_項目ごとに取り出す
    entry = parse_line(LINE)
    assert_equal "2026-12-25T09:00:00+09:00", entry[:time]
    assert_equal ["GET", "/todos"], [entry[:verb], entry[:path]]
    assert_equal [200, 512], [entry[:status], entry[:bytes]]
    assert_in_delta 12.3, entry[:ms]
  end

  def test_クエリを分けて持つ
    assert_equal "page=2", parse_line(LINE)[:query]
    assert_nil parse_line(LINE.sub("?page=2", ""))[:query]
  end

  def test_リクエストを読めなかった記録
    entry = parse_line("2026-12-25T09:00:01+09:00 - 400 16 0.2ms")
    assert_nil entry[:verb]
    assert_nil entry[:path]
    assert_equal 400, entry[:status]
  end

  def test_末尾の改行は無視する
    assert_equal parse_line(LINE), parse_line("#{LINE}\n")
  end

  def test_形が違う行はnilになる
    ["", "hello", LINE.sub("200", "abc"), "#{LINE} extra", "x\n#{LINE}"].each do |line|
      assert_nil parse_line(line), line.inspect
    end
  end
end
```

最後のテストにある `"x\n#{LINE}"` は、何を確かめているのでしょうか。この関数は、この部の総合演習まで使い続けます。

**使い方のまとめ**

- `Float("12.3")` → `12.3`：小数として読む。数でなければ `ArgumentError` になる

### 8-5 ★★ 時間の表記を読み書きする

`"1h30m"` のような表記と秒数を、相互に変換してください。単位は `d`（日）、`h`（時間）、`m`（分）、`s`（秒）の 4 つです。

```ruby
# ch08/duration_test.rb
require "minitest/autorun"
require_relative "duration"

class DurationTest < Minitest::Test
  def test_表記を秒にする
    assert_equal 45, parse_duration("45s")
    assert_equal 5_400, parse_duration("1h30m")
    assert_equal 86_400, parse_duration("1d")
  end

  def test_秒を表記にする
    assert_equal "1h30m", format_duration(5_400)
    assert_equal "1d1s", format_duration(86_401)
    assert_equal "0s", format_duration(0)
  end

  def test_往復しても変わらない
    [1, 59, 60, 3_599, 3_600, 90_061].each do |seconds|
      assert_equal seconds, parse_duration(format_duration(seconds))
    end
  end

  def test_読めない表記は例外にする
    ["", "10", "h", "1h 30m", "-5m", "1.5h", "5m\n"].each do |text|
      assert_raises(ArgumentError, text.inspect) { parse_duration(text) }
    end
  end
end
```

数の途中にある `_` は、桁を読みやすくする区切りで、値には影響しません。

**使い方のまとめ**

- `5400.divmod(3600)` → `[1, 1800]`：割り算の商と余りを、一度に求める

### 8-6 ★★★ 電卓を作る

文字列の式を計算する `Calculator.new(text).run` を書いてください。`eval` は使いません。文字列を Ruby のコードとして実行するので、利用者の入力を渡すと何でもできてしまうからです。

| 式 | 結果 |
| --- | --- |
| `1 + 2 * 3` | `7` |
| `(1 + 2) * 3` | `9` |
| `10 - 5 - 3` | `2` |
| `-3 + 2` | `-1` |
| `0.1 + 0.2` | `0.3` |
| `1 / 2` | `0.5` |
| `1 / 0` | `ZeroDivisionError` |
| `(1 + 2` や `1 2` | `ArgumentError` |

ヒント：「足し算と引き算」「掛け算と割り算」「数とかっこ」をそれぞれメソッドにして、上から順に呼び出します。`0.1 + 0.2` の誤差は、分数を扱う `Rational` で防げます。

**使い方のまとめ**

- `Rational("0.1") + Rational("0.2")` → `(3/10)`：分数のまま計算する
- `Rational(4, 2).denominator` → `1`：分母。1 なら、ちょうど整数になる
- `Rational(3, 10).to_f` → `0.3`：小数に直す

---

[前へ：第2部 Ruby](README.md) ｜ [目次](../README.md) ｜ [次へ：第9章 メソッドとブロック](ch09-methods-blocks.md)
