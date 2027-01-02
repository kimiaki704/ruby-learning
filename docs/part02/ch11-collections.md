# 第 11 章　コレクション：データの流れを書く

## この章のゴール

- 配列・Hash・Set を、用途に合わせて選べる
- Swift の `map` や `filter` にあたる処理を、Ruby で書ける
- `lazy` と Enumerator を使い、大きなデータを少しずつ処理できる
- 入れ子になった JSON から、パターンマッチで必要な値を取り出せる

## iOS の視点

`map` や `filter` は、もう手になじんでいるはずです。Ruby でも考え方は同じで、名前が少し違うだけです。

| Swift | Ruby |
| --- | --- |
| `map`、`flatMap` | `map`、`flat_map` |
| `filter` | `select`。逆に、合うものを除くのが `reject` |
| `compactMap` | `filter_map`（`nil` に加えて `false` も除く） |
| `reduce(0, +)` | `sum`。足し算以外にも使うなら `reduce` |
| `contains` | `include?` |
| `contains(where:)`、`allSatisfy` | `any?`、`all?` |
| `first(where:)` | `find` |
| `sorted(by:)` | `sort_by`、`sort` |
| `Dictionary(grouping:by:)` | `group_by` |
| `enumerated()` | `each_with_index` |

違うのは量です。アプリが一度に扱うのは、多くて数百件でしょう。サーバーは、100 万行のログや、全利用者の注文を相手にします。「全部をメモリに載せてよいか」「1 件ごとに探していないか」を考える習慣が、ここから必要になります。

## 3 つの入れ物

| 種類 | 選ぶとき |
| --- | --- |
| 配列 `[1, 2]` | 順番に意味がある。同じ値が何度出てもよい |
| Hash `{ id: 1 }` | キーから値をすぐに引きたい。Swift の `Dictionary` と違い、入れた順番を覚えている |
| Set `Set[1, 2]` | 入っているかどうかだけを、すぐに調べたい。重複は自動で 1 つになる |

### やってみよう：基本の操作

```ruby
# ch11/basics.rb
numbers = [10, 20, 30]
p numbers[-1]               # 30（後ろから数える）
p numbers[5]                # nil（範囲の外でも、例外にならない）
p numbers[0..1]             # [10, 20]
first, *rest = numbers      # 分けて受け取る
p rest

user = { name: "山田", address: { city: "東京" } }
p user.dig(:address, :city) # 途中が nil でも止まらない
p user.dig(:company, :name)
p user.merge(name: "佐藤")  # 新しい Hash を返す。user は変わらない

tags = Set["ruby", "rails"]
p tags.include?("ruby")
p tags | Set["sql"]         # 和集合。& は積、- は差
```

```text
30
nil
[10, 20]
[20, 30]
"東京"
nil
{name: "佐藤", address: {city: "東京"}}
true
Set["ruby", "rails", "sql"]
```

### 4 つの罠

| 罠 | 起きること | 安全な書き方 |
| --- | --- | --- |
| 配列の範囲の外を読む | 例外にならず、`nil` が返る | 必ずあるはずなら `fetch` |
| `Hash.new([])` | すべてのキーが、1 つの配列を共有する | `Hash.new { \|hash, key\| hash[key] = [] }` |
| `sort!`、`map!`、`<<` | もとの配列を書き換える | `sort`、`map`、`+` |
| 繰り返しながら足す・消す | 配列は要素を飛ばす。Hash は足すと例外になる | `select` や `reject` で新しく作る |

2 つ目の罠は、第 8 章の名札と同じ話です。

```ruby
# ch11/default_trap.rb
wrong = Hash.new([])
wrong["果物"] << "りんご"
wrong["野菜"] << "にんじん"
p wrong                     # 空のまま
p wrong["肉"]               # 入れていないのに、中身がある

right = Hash.new { |hash, key| hash[key] = [] }
right["果物"] << "りんご"
right["野菜"] << "にんじん"
p right
```

```text
{}
["りんご", "にんじん"]
{"果物" => ["りんご"], "野菜" => ["にんじん"]}
```

### 先に索引を作る

注文 5,000 件に、利用者の名前を付けます。利用者も 5,000 人います。

```ruby
# ch11/lookup_speed.rb
def measure(label)
  started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  yield
  puts format("%-12s %8.1f ミリ秒", label, (Process.clock_gettime(Process::CLOCK_MONOTONIC) - started) * 1000)
end

users = Array.new(5_000) { |i| { id: i, name: "user#{i}" } }
orders = Array.new(5_000) { |i| { id: i, user_id: i } }

measure("毎回探す") do
  orders.map { |order| users.find { |user| user[:id] == order[:user_id] }[:name] }
end

measure("先に索引") do
  by_id = users.to_h { |user| [user[:id], user] }
  orders.map { |order| by_id[order[:user_id]][:name] }
end
```

```text
毎回探す            448.2 ミリ秒
先に索引              1.0 ミリ秒
```

毎回先頭から探すと、比較は平均 2,500 回 × 5,000 件になります。先に `id` をキーにした Hash を作れば、1 件につき 1 回引くだけです。

「1 件ごとに探す」形は、データベースでも同じ問題を起こします。第 27 章に出てくる N+1 問題が、それです。

## 目的から選ぶ Enumerable

`each` を持つものなら、配列でも Hash でもファイルの行でも、同じメソッドが使えます。

| したいこと | メソッド |
| --- | --- |
| 変換する | `map`、`filter_map`、`flat_map` |
| 選ぶ | `select`、`reject`、`partition`（合う組と合わない組の 2 つに分ける） |
| 探す | `find`、`include?`、`any?`、`all?` |
| まとめる | `group_by`、`tally`（同じ値を数える）、`sum`、`minmax` |
| 並べる | `sort_by`、`max_by`、`min_by` |
| 区切る | `each_slice(100)`（100 件ずつ）、`each_cons(2)`（隣どうし） |
| Hash にする | `to_h` |

### やってみよう：1 段ずつ読む

```ruby
# ch11/pipeline.rb
entries = [
  { path: "/todos", ms: 12.0 }, { path: "/healthz", ms: 0.4 }, { path: "/login", ms: 210.0 },
  { path: "/todos", ms: 31.0 }, { path: "/login", ms: 190.0 }, { path: "/todos", ms: 8.0 }
]

slowest = entries
  .reject { |entry| entry[:path] == "/healthz" }  # 監視のアクセスを除く
  .group_by { |entry| entry[:path] }              # { "/todos" => [...], ... }
  .transform_values { |list| list.sum { |entry| entry[:ms] } / list.size }
  .sort_by { |_path, average| -average }          # [["/login", 200.0], ...]
  .first(2)

slowest.each { |path, average| puts format("%-8s %.1fms", path, average) }
```

```text
/login   200.0ms
/todos   17.0ms
```

長いつながりは、段ごとに「今どんな形か」を言えれば読めます。分からなくなったら、途中に `.tap { |value| p value }` を挟んでください。`tap` は、受け取ったものをそのまま次へ渡します。

`_path` の先頭の `_` は、使わない引数だという印です。

複数の条件で並べるときは、`sort_by` のブロックで配列を返します。`sort_by { |row| [-row.count, row.path] }` なら、件数の多い順、同じ件数ならパスの順です。

## 必要な分だけ処理する：lazy と Enumerator

`map` や `select` をつなぐと、段ごとに全件を処理し、途中の配列も毎回できます。`lazy` を挟むと、1 件ずつ最後まで流します。

![計算する順番 · 下の lazy_order.rb の例](../images/ch11-1.png)

**動かせる図**：[lazy の計算の順番](https://kimiaki704.github.io/ruby-learning/part02/ch11-collections.html#ch11-lazy)

```ruby
# ch11/lazy_order.rb
def double(n)
  print "2倍#{n} "
  n * 2
end

def big?(n)
  print "判定#{n} "
  n > 2
end

puts "そのまま"
p([1, 2, 3, 4].map { |n| double(n) }.select { |n| big?(n) }.first(1))

puts "lazy"
p([1, 2, 3, 4].lazy.map { |n| double(n) }.select { |n| big?(n) }.first(1))
```

```text
そのまま
2倍1 2倍2 2倍3 2倍4 判定2 判定4 判定6 判定8 [4]
lazy
2倍1 判定2 2倍2 判定4 [4]
```

件数が少ないときは、`lazy` のないほうが速くて読みやすくなります。使うのは、全部をメモリに載せたくないときや、途中で止めたいときです。

### やってみよう：ページで区切られた API を、1 本の流れにする

多くの API は、結果をページに分けて返します。使う側がページを意識しなくて済む形にまとめます。

```ruby
# ch11/pages.rb
# ページごとに返す API のまね。4 件ずつ、10 件で終わる
def fetch_page(page)
  puts "  （#{page} ページ目を取得）"
  (1..10).each_slice(4).to_a.fetch(page - 1, [])
end

def each_todo
  # ブロックがなければ Enumerator を返す
  return to_enum(:each_todo) unless block_given?

  (1..).each do |page|
    items = fetch_page(page)
    break if items.empty?

    items.each { |item| yield item }
  end
end

p each_todo.first(5)    # 5 件そろった時点で止まる
p each_todo.lazy.select(&:even?).first(2)
```

```text
  （1 ページ目を取得）
  （2 ページ目を取得）
[1, 2, 3, 4, 5]
  （1 ページ目を取得）
[2, 4]
```

`(1..)` は、終わりのない範囲です。`to_enum` は、`each_todo` の結果を 1 件ずつ取り出せる Enumerator を作ります。`first(5)` が 5 件を受け取った時点で止まるので、3 ページ目は取得しません。

ファイルも同じように扱えます。`File.foreach(path)` は、行を 1 つずつ取り出す Enumerator を返します。

## パターンマッチ

決済サービスなどは、出来事が起きるとこちらのサーバーへ JSON を送ってきます。Webhook と呼ばれる仕組みです。`case … in` を使うと、形の確認と値の取り出しを同時に書けます。

```ruby
# ch11/matching.rb
require "json"

def handle(event)
  case event
  in { type: "order.paid", data: { id: Integer => id, amount: Integer => amount } }
    "注文 #{id} の入金 #{amount} 円"
  in { type: "order.canceled", data: { id: Integer => id, reason: String | nil => reason } }
    "注文 #{id} の取り消し（#{reason || "理由なし"}）"
  in { type: String => type }
    "未対応の種類 #{type}"
  end
end

body = '{"type":"order.paid","data":{"id":7,"amount":1200,"note":"急ぎ"}}'
puts handle(JSON.parse(body, symbolize_names: true))
puts handle({ type: "order.canceled", data: { id: 8, reason: nil } })
puts handle({ type: "user.created" })

begin
  handle({ kind: "?" })
rescue NoMatchingPatternError => error
  puts "#{error.class}: #{error.message}"
end
```

```text
注文 7 の入金 1200 円
注文 8 の取り消し（理由なし）
未対応の種類 user.created
NoMatchingPatternError: {kind: "?"}
```

| 書き方 | 意味 |
| --- | --- |
| `type: "order.paid"` | 値が等しい |
| `id: Integer => id` | 整数なら、変数 `id` に入れる |
| `String \| nil` | どちらかに当てはまる |
| `[first, *rest]` | 配列の先頭と残りに分ける |
| `id: ^expected` | 変数 `expected` の中身と等しい |

Hash のパターンは、書いたキーだけを調べます。上の例の `note` のように、相手が項目を増やしても壊れません。

Swift の enum と `switch` の組み合わせと違い、書き漏れは検査されません。どれにも当てはまらないと、実行中に `NoMatchingPatternError` になります。知らない種類が来たときの枝を、必ず用意してください。相手のサービスは、予告なく種類を増やすことがあります。

### 1 行で使う

```ruby
config = { database: { host: "localhost", port: 5432 } }
# host に "localhost" が入る。合わなければ例外
config => { database: { host: } }

response = { status: 204 }
# in は、合うかどうかを true か false で返す
puts "成功" if response in { status: 200..299 }
```

## まとめ

- 順番なら配列、キーで引くなら Hash、有無を調べるなら Set
- `Hash.new([])` は、全員が 1 つの配列を共有する。ブロックで毎回作る
- 1 件ごとに探さず、先に索引を作る
- 全部を載せたくないとき、途中で止めたいときは `lazy` と Enumerator
- `case … in` は形の確認と取り出しを同時に行う。知らない形の枝を必ず書く

## 演習課題

### 11-1 ★ Swift から書き換える

次の Swift の 6 行を、それぞれ Ruby の 1 行にしてください。

```swift
todos.filter { !$0.done }.map(\.title)                                  // ①
todos.map(\.minutes).reduce(0, +)                                       // ②
Set(todos.flatMap(\.tags)).sorted()                                     // ③
Dictionary(uniqueKeysWithValues: todos.map { ($0.id, $0.title) })       // ④
Dictionary(grouping: todos) { $0.tags[0] }.mapValues { $0.count }       // ⑤
todos.filter { !$0.done }.max { $0.minutes < $1.minutes }?.title        // ⑥
```

データには次のものを使います。

```ruby
Todo = Data.define(:id, :title, :tags, :minutes, :done)

TODOS = [
  Todo.new(id: 1, title: "牛乳を買う", tags: ["買い物"], minutes: 20, done: false),
  Todo.new(id: 2, title: "請求書を送る", tags: ["仕事", "急ぎ"], minutes: 15, done: false),
  Todo.new(id: 3, title: "本を返す", tags: ["買い物"], minutes: 30, done: true),
  Todo.new(id: 4, title: "議事録を書く", tags: ["仕事"], minutes: 45, done: false)
].freeze
```

**使い方のまとめ**

- `[3, 1, 3].uniq` → `[3, 1]`：重なりを除く

### 11-2 ★ 罠を見つける

4 つの処理は、どれも期待どおりに動きません。実行する前に理由を考え、直してください。

```ruby
# ch11/traps.rb
# ① タグごとに、記事の番号を集める
index = Hash.new([])
{ 1 => ["ruby", "rails"], 2 => ["ruby"] }.each do |id, tags|
  tags.each { |tag| index[tag] << id }
end
p index                             # 期待: {"ruby" => [1, 2], "rails" => [1]}

# ② 偶数を取り除く
numbers = [2, 4, 5, 6, 8]
numbers.each { |n| numbers.delete(n) if n.even? }
p numbers                           # 期待: [5]

# ③ 点数の高い順に並べる。もとの順番は残しておく
scores = [70, 95, 80]
ranking = scores.sort!.reverse!
p ranking                           # 期待: [95, 80, 70]
p scores                            # 期待: [70, 95, 80]

# ④ いちばん新しい注文の金額を表示する
orders = []
puts "最新: #{orders.last[:amount]} 円"      # 期待: 注文はありません
```

**使い方のまとめ**

- `[70, 80, 95].reverse` → `[95, 80, 70]`：逆の順に並べた、新しい配列

### 11-3 ★★ パスごとに集計する

アクセスログをパスごとにまとめる `PathStats` を書いてください。求めるのは、件数、5xx の件数と割合、平均時間、p95 です。p95 は 95 パーセンタイルのことで、速い順に並べて 95% 目にある値です。平均では隠れてしまう、遅いリクエストの実態が表れます。

`/todos/12` と `/todos/98` は、どちらも `/todos/:id` として数えます。数字だけの部分と、UUID の形の部分を `:id` に置き換えてください。

```ruby
# ch11/path_stats_test.rb
require "minitest/autorun"
require_relative "path_stats"

class PathStatsTest < Minitest::Test
  Entry = Data.define(:path, :status, :ms)

  def entry(path, status: 200, ms: 10.0) = Entry.new(path: path, status: status, ms: ms)

  def test_パスごとに数える
    rows = PathStats.build([entry("/login"), entry("/todos"), entry("/todos")])
    assert_equal [["/todos", 2], ["/login", 1]], rows.map { |row| [row.path, row.count] }
  end

  def test_番号の違うパスをまとめる
    uuid = "0b6c1f0e-1c1b-4a53-9f0e-2f6f0c8f7a11"
    assert_equal "/todos/:id", PathStats.normalize("/todos/12")
    assert_equal "/todos/:id/comments/:id", PathStats.normalize("/todos/12/comments/#{uuid}")
    assert_equal "/v2/todos/", PathStats.normalize("/v2/todos/")
  end

  def test_失敗の割合
    row = PathStats.build([entry("/a", status: 500), entry("/a", status: 404), entry("/a"), entry("/a")]).first
    assert_equal 1, row.errors    # 404 は、サーバーの失敗に数えない
    assert_in_delta 0.25, row.error_rate
  end

  def test_平均と95パーセンタイル
    row = PathStats.build((1..100).map { |n| entry("/a", ms: n.to_f) }).first
    assert_in_delta 50.5, row.average
    assert_equal 95.0, row.p95
  end

  def test_1件だけでも計算できる
    assert_equal 7.0, PathStats.build([entry("/a", ms: 7.0)]).first.p95
  end

  def test_空なら空の配列
    assert_empty PathStats.build([])
  end
end
```

並び順は、件数の多い順です。同じ件数なら、パスの順にします。

### 11-4 ★★ 100 万行を少ないメモリで読む

まず、次のプログラムで大きなログを作ります。

```ruby
# ch11/make_log.rb
# 使い方: ruby ch11/make_log.rb 1000000 > big.log
require "time"

count = Integer(ARGV.fetch(0), 10)
random = Random.new(1)                    # 種を固定し、毎回同じ内容にする
paths = ["/todos", "/todos", "/todos/%d", "/todos/%d/comments", "/login", "/healthz"]
time = Time.new(2026, 12, 25, 0, 0, 0, "+09:00")

count.times do |i|
  path = format(paths.sample(random: random), random.rand(1..500))
  status = random.rand < 0.01 ? 500 : 200
  ms = (random.rand**4 * 1000).round(1)   # ほとんどは速く、ときどき遅い
  puts "#{(time + i * 0.05).iso8601} GET #{path} #{status} #{random.rand(20..5000)} #{ms}ms"
end
```

`big.log` は約 56 MB になります。コミットしないように、`.gitignore` に足してください。

1. `File.readlines` と `File.foreach` のそれぞれで、ステータスが 500 の行を数える `ch11/memory.rb` を書きます。
2. 数える前と後のメモリ使用量を比べます。`ps -o rss= -p <PID>` が、使用量を KB で返します。自分の PID は `Process.pid` です。
3. いちばん遅い 5 件を表示する `ch11/slowest.rb` を書きます。全部の行をメモリに載せてはいけません。`max_by` には、件数を渡せます。

### 11-5 ★★ Webhook を振り分ける

チャットサービスから届く JSON を読み、何をすべきかを返す `route(payload)` を、`case … in` で書いてください。

```ruby
# ch11/webhook_test.rb
require "minitest/autorun"
require_relative "webhook"

class WebhookTest < Minitest::Test
  USER = { id: 7, name: "山田" }.freeze

  def test_普通の発言
    assert_equal({ action: :reply, user_id: 7, text: "こんにちは" },
                 route({ type: "message", text: " こんにちは ", user: USER }))
  end

  def test_ビックリマークで始まれば命令
    assert_equal({ action: :command, user_id: 7, name: "help" },
                 route({ type: "message", text: "!help me", user: USER }))
  end

  def test_参加した人数
    users = [{ name: "山田" }, { name: "佐藤" }, { name: "鈴木" }]
    assert_equal({ action: :welcome, first: "山田", others: 2 }, route({ type: "join", users: users }))
    assert_equal({ action: :ignore }, route({ type: "join", users: [] }))
  end

  def test_生存確認は無視する
    assert_equal({ action: :ignore }, route({ type: "ping" }))
    assert_equal({ action: :ignore }, route({ type: "heartbeat", at: 123 }))
  end

  def test_形が違うものは不明にする
    [{}, { type: "message" }, { type: "message", text: "  ", user: USER },
     { type: "message", text: "a", user: { id: "7" } }].each do |payload|
      assert_equal({ action: :unknown }, route(payload), payload.inspect)
    end
  end
end
```

### 11-6 ★★★ 複数のサーバーのログを 1 本にする

サーバーが 3 台あると、ログも 3 つに分かれます。それぞれは時刻順に並んでいます。全体を時刻順の 1 本にまとめる `merge_logs` を書いてください。

```ruby
merge_logs(["09:00 a", "09:03 b"], ["09:01 c", "09:02 d"]) { |line| line[0, 5] }.to_a
# => ["09:00 a", "09:01 c", "09:02 d", "09:03 b"]
```

- Enumerator を返し、必要な分だけ読む。全部を読んでから並べ替えるのは禁止
- 空のログが混ざっても動く
- 同じ時刻なら、先に渡したログを先に出す

Enumerator の `next` は 1 件取り出して進み、`peek` は進まずに次の 1 件を見ます。終わりに来ると、どちらも `StopIteration` を投げます。

**使い方のまとめ**

- `["a", "b"].each_entry`：1 件ずつ取り出せる Enumerator を返す。ファイルでも、行ごとに取り出せる
- `[3, 5, 4].select! { |n| n > 3 }` → `[5, 4]`：合うものだけを残す。新しく作らず、元の配列を書きかえる

---

[前へ：第10章 クラスとモジュール](ch10-classes-modules.md) ｜ [目次](../README.md) ｜ [次へ：第12章 例外と入出力](ch12-exceptions-io.md)
