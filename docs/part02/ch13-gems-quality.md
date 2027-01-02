# 第 13 章　gem と品質ツール：長く使えるコードにする

## この章のゴール

- `Gemfile` と `Gemfile.lock` の役割を説明し、版を固定して gem を追加できる
- 公開されたばかりの版を避ける設定を入れ、その理由を説明できる
- 失敗したときに原因が分かるテストを書ける
- RuboCop の指摘を読み、直すか外すかを判断できる
- RBS の型定義を読める
- `define_method` などの仕組みを知り、Rails のコードを読み解ける

## iOS の視点

CocoaPods の `Podfile` や fastlane の `Fastfile` は、どちらも中身が Ruby のコードです。`pod 'Alamofire'` は、かっこを省いたメソッド呼び出しです。iOS の開発で、すでに Ruby の DSL を使っていたことになります。

| iOS | Ruby |
| --- | --- |
| Swift パッケージ、Pod | gem |
| `Package.swift`、`Podfile` | `Gemfile` |
| `Package.resolved`、`Podfile.lock` | `Gemfile.lock` |
| XCTest | Minitest、RSpec |
| SwiftLint | RuboCop |
| 言語に組み込まれた型 | RBS（必要なら、あとから足す） |

## Bundler：使う gem を固定する

gem は、Ruby のライブラリを配るときの単位です。Bundler は、プロジェクトで使う gem と版を決め、どの環境でも同じ組み合わせを用意します。

### やってみよう：Gemfile を作る

ruby-learning の直下に `Gemfile` を作ります。

```ruby
# Gemfile
source "https://rubygems.org", cooldown: 14

ruby "4.0.10"

gem "csv", "3.3.7"

group :development do
  gem "minitest", "6.1.0"
  gem "rubocop", "1.93.0", require: false
end
```

```bash
bundle install
bundle exec ruby ch12/csv_to_json_test.rb
```

`bundle install` が `Gemfile.lock` を作ります。2 つともコミットしてください。

| ファイル | 中身 | 書く人 |
| --- | --- | --- |
| `Gemfile` | 直接使う gem と、その版 | 自分 |
| `Gemfile.lock` | gem が必要とする gem まで含めた、すべての版とチェックサム | Bundler |

`bundle exec` を付けて実行すると、`Gemfile.lock` にある版だけが使われます。この先は、必ず付けてください。

### 版は 1 つに決めて書く

記事やほかのプロジェクトでは、`gem "csv", "~> 3.3"` という書き方をよく見ます。「3.3 以上、4 より前」という意味で、更新すると範囲内の新しい版に変わります。

この教材では範囲を使わず、版を 1 つに決めます。いつ、どの版へ変えたのかが、`Gemfile` の差分に必ず残るからです。

### 公開されたばかりの版を避ける

gem の作者のアカウントが乗っ取られ、悪意のある版が公開されることがあります。公開から日がたった版だけを使えば、誰かが気づいて取り下げるまでの時間を稼げます。

`source` に付けた `cooldown: 14` が、その設定です。公開から 14 日たっていない版を、候補から外します。次は 2026 年 12 月 25 日に、版を書かず `gem "csv"` としたときの表示です。前日に出た 3.4.0 を避けています。

```text
The following gem versions were skipped by the cooldown setting:
  * csv 3.4.0 (available in 13 days), resolved 3.3.7 instead
```

版を `"3.4.0"` と書いた場合は、エラーで止まります。

```text
1 version excluded by the cooldown setting; pass `--cooldown 0` to bypass.
```

脆弱性の修正など、待てない更新もあります。そのときは変更内容を読んだうえで、`Gemfile` のその gem だけを書き換え、`bundle install --cooldown 0` を実行します。設定は消さず、その 1 回だけ外します。会社のプロジェクトでは、先にチームのルールを確かめてください。

### 名前を確かめてから入れる

gem の名前は早い者勝ちです。有名な gem と 1 文字違いの名前で、悪意のあるものが置かれることもあります。記事や AI が勧めた名前が、実在しないこともあります。`Gemfile` に書く前に、[rubygems.org](https://rubygems.org/) のページで次の点を確かめます。

- つづりが、公式のドキュメントと同じか
- ソースコードへのリンクがあり、最近も更新されているか
- ダウンロード数が、評判と釣り合っているか

`gem install` で全体に入れるのは避けます。どの版を使ったのかが、プロジェクトに残らないからです。RuboCop のようなコマンドも、`Gemfile` に書いて `bundle exec` で動かします。

### CI では、lock を変えさせない

`BUNDLE_FROZEN=true bundle install` とすると、`Gemfile` と `Gemfile.lock` が食い違っていたときに、勝手に直さず失敗します。CI や本番では、必ずこの形にします。手元で試したものと違う版が入るのを防ぐためです。

### 同梱の gem も、使うなら書く

`csv`、`irb`、`logger` などは、Ruby に付いてくる gem です。`bundle exec` を付けると、`Gemfile` に書いたものしか使えません。書き忘れると、次のように教えてくれます。

```text
warning: csv used to be loaded from the standard library, but is not part of the default gems since Ruby 3.4.0.
You can add csv to your Gemfile or gemspec to fix this error.
```

第 8 章の `binding.irb` を `bundle exec` で使うときは、`irb` も足してください。

## Minitest：テストを書く

ここまでの演習のテストは、すべて Minitest で書かれていました。ここからは、自分で書く側に回ります。

### やってみよう：失敗の表示を読む

```ruby
# ch13/shipping.rb
# 5,000 円以上なら送料無料、それ以外は 500 円
def shipping_fee(total) = total > 5_000 ? 0 : 500
```

```ruby
# ch13/shipping_test.rb
require "minitest/autorun"
require_relative "shipping"

class ShippingTest < Minitest::Test
  def test_5000円未満は500円
    assert_equal 500, shipping_fee(4_999)
  end

  def test_5000円ちょうどなら無料
    assert_equal 0, shipping_fee(5_000)
  end
end
```

```text
  1) Failure:
ShippingTest#test_5000円ちょうどなら無料 [ch13/shipping_test.rb:11]:
Expected: 0
  Actual: 500
```

名前を読むだけで、ちょうどの値で間違えていると分かります。`>` を `>=` に直せば合格します。間違いは境目に集まるので、境目の手前と、ちょうどの値を試します。

`assert_equal` には、期待する値を先に書きます。逆にすると、Expected と Actual の表示も逆になります。

| 確かめること | 書き方 |
| --- | --- |
| 等しい | `assert_equal 3, sum` |
| `nil` である | `assert_nil user` |
| 小数がほぼ等しい | `assert_in_delta 0.3, value` |
| 例外が起きる | `assert_raises(ArgumentError) { … }` |
| 空である | `assert_empty list` |
| そうではない | `assert` を `refute` に変える |

### よいテストの条件

1. 名前を読めば、何が壊れたか分かる。
2. 何度動かしても同じ結果になる。時刻や通信は外から渡す（第 10 章）。
3. ほかのテストに頼らない。

Minitest は、毎回順番を変えて動かします。ときどきだけ失敗するなら、3 つ目を疑ってください。出力の先頭に出る `--seed` の数字を付けると、同じ順番でもう一度動かせます。

```bash
bundle exec ruby ch13/shipping_test.rb --seed 62204
bundle exec ruby ch13/shipping_test.rb -i /ちょうど/     # 名前で絞り込む
```

### RSpec を読む

Rails の現場では、RSpec もよく使われます。対応が分かれば読めます。

| Minitest | RSpec |
| --- | --- |
| `class CartTest < Minitest::Test` | `RSpec.describe Cart do` |
| `def setup` | `before do`、`let(:cart) { Cart.new }` |
| `def test_合計` | `it "合計を返す" do` |
| `assert_equal 300, cart.total` | `expect(cart.total).to eq(300)` |
| `assert_raises(Error) { … }` | `expect { … }.to raise_error(Error)` |

## RuboCop：書き方をそろえる

RuboCop は、コードの書き方を調べて、気になる点を指摘します。設定は `.rubocop.yml` に書きます。この教材のコードに合う設定は次のとおりです。

```yaml
AllCops:
  NewCops: enable
  SuggestExtensions: false

# 文字列は二重引用符にそろえる
Style/StringLiterals:
  EnforcedStyle: double_quotes
Style/StringLiteralsInInterpolation:
  EnforcedStyle: double_quotes

# テストの名前に日本語を使う
Naming/AsciiIdentifiers:
  Enabled: false
Naming/MethodName:
  AllowedPatterns: ['\Atest_']

# 例外を受け取る変数は error にそろえる
Naming/RescuedExceptionsVariableName:
  PreferredName: error

# 行末のコメントをそろえるための空白を許す
Layout/ExtraSpacing:
  AllowBeforeTrailingComments: true

# 学習用の短いコードなので、次の 2 つは求めない
Style/Documentation:
  Enabled: false
Style/FrozenStringLiteralComment:
  Enabled: false
```

### やってみよう：散らかったコードを直す

```ruby
# ch13/messy.rb
def label(todo)
  if !todo[:done]
    return 'まだ: ' + todo[:title]
  else
    return '完了: ' + todo[:title]
  end
end
puts label({title: "牛乳を買う", done: false})
```

```bash
bundle exec rubocop ch13/messy.rb     # 調べるだけ
bundle exec rubocop -a ch13/messy.rb  # 意味が変わらないと分かるものだけ直す
bundle exec rubocop -A ch13/messy.rb  # 意味が変わるかもしれないものも直す
```

| 指摘の名前 | 意味 |
| --- | --- |
| `Style/NegatedIfElseCondition` | `if !` と `else` の組は、順番を入れ替えると読みやすい |
| `Style/RedundantReturn` | 最後の値がそのまま返るので、`return` はいらない |
| `Style/StringConcatenation` | `+` でつなぐ代わりに `#{}` を使う |
| `Layout/SpaceInsideHashLiteralBraces` | `{` の内側に空白を入れる |

`-A` まで使うと、次の形になります。`-A` のあとは、必ずテストを動かしてください。

```ruby
def label(todo)
  return "まだ: #{todo[:title]}" unless todo[:done]

  "完了: #{todo[:title]}"
end
```

### 直すか、外すか

名前の前半は、指摘の種類です。`Lint` は間違いの疑い、`Metrics` は長さや複雑さ、`Style` と `Layout` は見た目を扱います。まず `Lint` から見てください。

すべてに従う必要はありません。その場だけ外すなら、行の後ろに理由と一緒に書きます。

```ruby
rescue Exception => error # rubocop:disable Lint/RescueException -- 演習のため
```

何度も外すことになる指摘は、設定ファイルで外します。人の好みで議論が続く点を、機械に任せるのが RuboCop の役割です。

## RBS：型定義を読む

Ruby の型は、コードの中ではなく、`sig/` に置く別のファイルに書けます。この形式を RBS と呼びます。次は、第 10 章で作ったキャッシュの型定義です。

```text
class TtlCache
  VERSION: String

  def initialize: (?max_size: Integer, ?clock: ^() -> Numeric) -> void
  def fetch: [T] (untyped key, ttl: Numeric) { () -> T } -> T
  def delete: (untyped key) -> nil
  def size: () -> Integer
end
```

| 書き方 | 意味 |
| --- | --- |
| `?max_size: Integer` | 省略できるキーワード引数 |
| `^() -> Numeric` | 引数なしで数を返す lambda |
| `[T] … { () -> T } -> T` | ブロックが返すものと、同じ型を返す。Swift のジェネリクスと同じ |
| `String?` | `String` か `nil` |
| `untyped` | 型を調べない |
| `void` | 戻り値を使わない |

`rbs -I sig validate` は、型定義そのものの間違いを調べます。存在しないクラス名を書くと、エラーになります。`rbs` は Ruby に同梱されています。

実装と合っているかまでは調べません。それを調べるのは、Steep という別のツールです。導入するかどうかはチームによって分かれます。この教材では、型定義を読んで使い方を理解できれば十分です。

## メタプログラミング：コードを書くコード

Rails では、自分で定義していないメソッドが当たり前のように使えます。実行中にメソッドを作る、Ruby の機能が使われているからです。

### define\_method：名前を値で渡して作る

`attr_reader` に似たものを自分で作ってみます。

```ruby
# ch13/reader.rb
module Fields
  # fields :title, :done と書くと、読み出し用のメソッドを作る
  def fields(*names)
    names.each do |name|
      define_method(name) { @attributes.fetch(name) }
    end
  end
end

class Todo
  extend Fields  # クラス自身のメソッドとして足す

  fields :title, :done

  def initialize(**attributes)
    @attributes = attributes
  end
end

todo = Todo.new(title: "牛乳を買う", done: false)
puts todo.title
p Todo.public_instance_methods(false)
```

```text
牛乳を買う
[:title, :done]
```

`fields` は、クラスの本体から呼ばれる、ふつうのメソッドです。`has_many` や `validates` も同じ形をしています。

### method\_missing：見つからないときに呼ばれる

```ruby
# ch13/settings.rb
class Settings
  def initialize(values)
    @values = values
  end

  # どこを探してもメソッドが見つからないとき、最後に呼ばれる
  def method_missing(name, *arguments)
    return super unless @values.key?(name) && arguments.empty?

    @values[name]
  end

  def respond_to_missing?(name, include_private = false) = @values.key?(name) || super
end

settings = Settings.new({ host: "localhost", port: 3000 })
puts settings.host
p settings.respond_to?(:port)

begin
  settings.prot
rescue NoMethodError => error
  puts error.message
end
```

```text
localhost
true
undefined method 'prot' for an instance of Settings
```

- 扱えない名前は、必ず `super` に渡す。忘れると、打ち間違いがエラーにならない
- `respond_to_missing?` も一緒に書く。ないと、`respond_to?` の答えが実際の動きと食い違う
- コードを検索しても定義が見つからない。名前が先に分かっているなら、`define_method` を使う

### 利用者の入力を、名前として使わない

`public_send(name)` は、値で渡した名前のメソッドを呼びます。利用者の入力をそのまま渡すと、呼ばれては困るメソッドまで呼べてしまいます。使ってよいものを表にして、そこから選びます。

```ruby
# ch13/sort_param.rb
Todo = Struct.new(:title, :minutes) do
  def delete_all = "全部消えました"
end

todos = [Todo.new("掃除", 30), Todo.new("買い物", 20)]

# 利用者の入力を、そのままメソッド名にしない
SORT_KEYS = { "title" => :title, "minutes" => :minutes }.freeze

def sort_todos(todos, key)
  method_name = SORT_KEYS.fetch(key) { raise ArgumentError, "並べ替えに使えない項目です: #{key}" }
  todos.sort_by(&method_name)
end

p sort_todos(todos, "minutes").map(&:title)

begin
  sort_todos(todos, "delete_all")
rescue ArgumentError => error
  puts error.message
end
```

```text
["買い物", "掃除"]
並べ替えに使えない項目です: delete_all
```

`send`、`const_get`、`eval` も同じです。

### Rails で起きていること

| 見かける書き方 | 裏側の仕組み |
| --- | --- |
| `validates`、`has_many` | クラスのメソッド呼び出し。中でメソッドを作るものもある |
| `todo.title`、`todo.title = …` | テーブルの列を調べて、メソッドを作る |
| `include` しただけで、クラスのメソッドも増える | `included` という、読み込まれたときに呼ばれるメソッド |

自分で書く必要がある場面は、多くありません。ふつうのメソッドや Hash で書けないか、先に考えてください。読むときは、第 10 章の `method(:title).source_location` が役に立ちます。

## まとめ

- 版は 1 つに決め、`Gemfile` と `Gemfile.lock` の両方をコミットする。実行には `bundle exec` を付ける
- 名前を確かめてから入れる。公開されたばかりの版は `cooldown` で避ける
- テストは境目を試す。毎回同じ結果になるように、時刻や通信は外から渡す
- RuboCop は `Lint` から見る。`-A` のあとはテストを動かす
- 利用者の入力を、メソッド名やクラス名として使わない

## 演習課題

### 13-1 ★ Gemfile.lock を読む

次の `Gemfile.lock` について答えてください。

```text
GEM
  remote: https://rubygems.org/
  specs:
    csv (3.3.7)
    drb (2.2.3)
    minitest (6.1.0)
      drb (~> 2.0)
      prism (>= 1.5, < 3)
    prism (2.1.0)
    prism (2.1.0-arm64-darwin)

PLATFORMS
  arm64-darwin
  ruby

DEPENDENCIES
  csv (= 3.3.7)
  minitest (= 6.1.0)

CHECKSUMS
  csv (3.3.7) sha256=15a3f16f6628da8664d455eb634e7f22031bcf53044923caf56975109e71b9f8
  drb (2.2.3) sha256=0b00d6fdb50995fe4a45dea13663493c841112e4068656854646f418fda13373
  minitest (6.1.0) sha256=ff373595aa8888631e8a5463986a76b3845346ae6d7fa46e139c1633d418076e
  prism (2.1.0) sha256=1c0a7c6dea0e93183390fb123f007564dbe663198e2f86ad87204151147601f3
  prism (2.1.0-arm64-darwin) sha256=2d0c2e3e011cfd89c041940907d3ff3def379d7b0f2ba158d1d42238e8ad8afc

RUBY VERSION
  ruby 4.0.10

BUNDLED WITH
  4.0.20
```

1. `Gemfile` に直接書かれている gem はどれですか。
2. `drb` は、なぜ入っていますか。
3. `prism` が 2 行あるのは、なぜですか。
4. `CHECKSUMS` は、何を防ぎますか。
5. このファイルを消して `bundle install` をやり直すと、変わるかもしれないのはどの gem ですか。

### 13-2 ★ bundle exec の有無を比べる

始める前に、いまの状態をコミットしてください。

1. `Gemfile` から `csv` の行を消し、`bundle install` を実行します。
2. `ruby ch12/csv_to_json_test.rb` と `bundle exec ruby ch12/csv_to_json_test.rb` の結果を比べます。違いの理由を説明してください。
3. `git restore Gemfile Gemfile.lock` で元に戻します。

### 13-3 ★★ キャッシュを gem にする

演習 10-6 の `TtlCache` を、`ttl_cache/` というフォルダの gem にしてください。10-6 を飛ばした人は、解答のコードを使って構いません。

```text
ttl_cache/
├── Gemfile
├── README.md
├── Rakefile
├── lib/
│   ├── ttl_cache.rb
│   └── ttl_cache/version.rb
├── sig/ttl_cache.rbs
├── test/ttl_cache_test.rb
└── ttl_cache.gemspec
```

gemspec は、gem の名前や版、中に入れるファイルを書くファイルです。次の形から始めてください。

```ruby
# ttl_cache/ttl_cache.gemspec
require_relative "lib/ttl_cache/version"

Gem::Specification.new do |spec|
  spec.name = "ttl_cache"
  spec.version = TtlCache::VERSION
  spec.authors = ["ruby-learning"]
  spec.summary = "期限と上限のある、スレッドから安全に使えるキャッシュ"
  spec.required_ruby_version = ">= 4.0"
  spec.files = Dir.glob(%w[lib/**/*.rb sig/**/*.rbs README.md], base: __dir__)
  # うっかり rubygems.org へ公開しない
  spec.metadata["allowed_push_host"] = "https://gems.example.com"
  # 公開には 2 要素認証を求める
  spec.metadata["rubygems_mfa_required"] = "true"
end
```

`Rakefile` は、決まった作業に名前を付けて動かす Rake の設定です。次の内容で、`rake` と打つだけで全テストが動きます。

```ruby
# ttl_cache/Rakefile
require "minitest/test_task"

Minitest::TestTask.create

task default: :test
```

`ttl_cache/Gemfile` には、`source` の行と `gemspec` の 1 行、`minitest` と `rake`（13.4.2）を書きます。`gemspec` は、同じフォルダの gemspec を読む指定です。

次の 4 つができたら完成です。

1. `ttl_cache/` で `bundle exec rake` を実行すると、すべてのテストが通る。
2. `gem build ttl_cache.gemspec` で `ttl_cache-0.1.0.gem` ができる。中にテストが入っていない。
3. `rbs -I sig validate` がエラーにならない。
4. ruby-learning の `Gemfile` に `gem "ttl_cache", path: "ttl_cache"` を足すと、`require "ttl_cache"` で使える。

### 13-4 ★★ RuboCop を通す

第 12 章と第 13 章で自分が書いたコードに、`bundle exec rubocop ch12 ch13` を実行してください。

1. 指摘を種類ごとに数えます。`--format offenses` が役に立ちます。
2. `Lint` の指摘をすべて読み、本当に間違いかどうかを判断します。
3. `-a` で直し、差分を読んでからテストを動かします。
4. 残ったものは、直すか、理由を書いて外します。最後に指摘が 0 件になれば完成です。

### 13-5 ★★ validates を自作する

`include Validations` すると `validates` が使えるようになるモジュールを書いてください。検査は `presence`、`length`、`inclusion` の 3 つです。

```ruby
# ch13/validations_test.rb
require "minitest/autorun"
require_relative "validations"

class ValidationsTest < Minitest::Test
  class Todo
    include Validations

    attr_accessor :title, :state

    validates :title, presence: true, length: { maximum: 10 }
    validates :state, inclusion: { in: %w[todo done] }

    def initialize(title:, state: "todo")
      @title = title
      @state = state
    end
  end

  class UrgentTodo < Todo
    attr_accessor :deadline

    validates :deadline, presence: true
  end

  def test_正しい値なら合格
    todo = Todo.new(title: "牛乳を買う")
    assert_predicate todo, :valid?
    assert_empty todo.errors
  end

  def test_問題をすべて集める
    todo = Todo.new(title: "", state: "???")
    assert_equal ["title を入力してください", "state は選べない値です"], todo.errors
  end

  def test_長さの上限
    assert_equal ["title は 10 文字までです"], Todo.new(title: "あ" * 11).errors
  end

  def test_値を直せば合格になる
    todo = Todo.new(title: "")
    refute_predicate todo, :valid?
    todo.title = "牛乳を買う"
    assert_predicate todo, :valid?
  end

  def test_子クラスは親の決まりを引き継ぎ_親には影響しない
    assert_equal ["deadline を入力してください"], UrgentTodo.new(title: "請求書").errors
    assert_empty Todo.new(title: "請求書").errors
  end

  def test_知らない検査は定義した時点で例外になる
    assert_raises(ArgumentError) { Class.new(Todo) { validates :title, presense: true } }
  end
end
```

最後のテストの `presense` は、わざと打ち間違えています。実行中ではなく、クラスを読み込んだ時点で気づけるようにしてください。

### 13-6 ★★★ テストの枠組みを自作する

Minitest に頼らず、次のコードが動く `TinyTest` を書いてください。

```ruby
# ch13/tiny_example.rb
require_relative "tiny_test"

class ExampleTest < TinyTest
  def setup = @numbers = [1, 2]

  def test_合計 = assert_equal(3, @numbers.sum)
  def test_わざと失敗 = assert_equal(4, @numbers.sum)
  def test_例外 = assert_raises(ZeroDivisionError) { 1 / 0 }
end

exit TinyTest.run_all
```

```text
..F

ExampleTest#test_わざと失敗
  期待: 4 / 実際: 3（TinyTest::Failed）

3 件中 1 件失敗
```

- 継承された瞬間に呼ばれる `inherited` で、テストのクラスを集める
- `public_instance_methods` から、`test_` で始まる名前を選ぶ
- 1 件ごとに新しいインスタンスを作る。失敗しても残りを続ける
- 順番は毎回変える。1 件でも失敗したら、終了コードを 1 にする

**使い方のまとめ**

- `[1, 2, 3].shuffle`：順番を、でたらめに入れかえた配列

---

[前へ：第12章 例外と入出力](ch12-exceptions-io.md) ｜ [目次](../README.md) ｜ [次へ：第2部 総合演習](capstone.md)
