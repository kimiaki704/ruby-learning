# 第 12 章　例外・入出力・標準ライブラリ：外の世界とやり取りする

## この章のゴール

- どの例外をどこで捕まえるかを決め、原因を失わずに投げ直せる
- ファイルと標準入力を読み、終了コードで結果を伝えるコマンドを書ける
- JSON・YAML・CSV を、壊れた入力も考えて読み書きできる
- 時刻を UTC で持ち、日付の境目を正しく扱える
- 文字化けの原因を、バイトと文字コードから説明できる

## iOS の視点

Swift では、失敗しうる関数に `throws` と書きます。呼ぶ側も `try` を付けるので、どこで失敗しうるかが、見れば分かります。

Ruby の例外は、どこにも書かれません。あるメソッドが例外を投げるかどうかは、名前の約束とドキュメントから知るしかありません。

その代わり、Web アプリケーションには安全網があります。誰も捕まえなかった例外は、いちばん外側のフレームワークが捕まえてログに残し、`500` を返してくれます。だから、何でも自分で捕まえる必要はありません。**対処できるものだけを、対処できる場所で捕まえる**のが基本です。

## 例外

例外はクラスで、親子関係があります。親を指定して `rescue` すると、子もまとめて捕まえられます。

![例外の木 · よく会うものだけ](../images/ch12-1.png)

`rescue Exception` と書くと、Ctrl+C や `exit` まで捕まえてしまい、プログラムを止められなくなります。使わないでください。

### やってみよう：通る道を追う

```ruby
# ch12/flow.rb
def fetch(value)
  puts "1 始める"
  number = Integer(value)
rescue ArgumentError => error
  puts "2 失敗: #{error.message}"
  0
else
  puts "3 成功"
  number
ensure
  puts "4 後始末"
end

p fetch("42")
p fetch("abc")
```

```text
1 始める
3 成功
4 後始末
42
1 始める
2 失敗: invalid value for Integer(): "abc"
4 後始末
0
```

| 節 | 動くとき |
| --- | --- |
| `rescue` | 指定した種類の例外が起きた |
| `else` | 例外が起きなかった |
| `ensure` | どちらでも必ず。ファイルを閉じる、などの後始末に使う |

メソッド全体を囲むときは、`begin` を省けます。一部だけを囲むなら、`begin` から `end` までを書きます。

### ライブラリごとに、親の例外を 1 つ作る

```ruby
# ch12/config_loader.rb
require "json"

module ConfigLoader
  class Error < StandardError; end  # このライブラリの失敗は、すべてこの子孫
  class NotFound < Error; end
  class Invalid < Error; end

  def self.load(path)
    JSON.parse(File.read(path), symbolize_names: true)
  rescue Errno::ENOENT
    raise NotFound, "設定ファイルがありません: #{path}"
  rescue JSON::ParserError
    raise Invalid, "設定ファイルを読めません: #{path}"
  end
end

if __FILE__ == $PROGRAM_NAME
  begin
    ConfigLoader.load(ARGV.fetch(0, "no-such-file.json"))
  rescue ConfigLoader::Error => error
    warn error.message              # 標準エラー出力へ
    warn "（もとの原因: #{error.cause.class}）"
    exit 1
  end
end
```

```text
設定ファイルがありません: no-such-file.json
（もとの原因: Errno::ENOENT）
```

- 使う側は `ConfigLoader::Error` を捕まえるだけで、すべての失敗を受け止められる
- `rescue` の中で別の例外を投げると、もとの例外が `cause` に残る。原因をたどれる
- `__FILE__ == $PROGRAM_NAME` は、「このファイルが直接実行されたときだけ」という意味。`require_relative` で読み込んだときは動かない

### 握りつぶさない

次のコードは、よくある失敗例です。

```ruby
def total(order)
  order.items.sum(&:price)
rescue
  0                       # 注文が空なのか、バグなのか、区別できなくなる
end
```

`items` の打ち間違いも `NoMethodError` として捕まり、金額 0 円で先へ進んでしまいます。捕まえるときは、次の 3 つを守ってください。

1. 種類を書く。`rescue` だけで済ませない
2. やり直す、別の値を使う、利用者に伝える。どれかができる場所で捕まえる
3. どれもできないなら捕まえない。記録したいだけなら、ログに書いて `raise` で投げ直す

### 例外にするか、nil にするか

見つからないことが普通に起きるなら `nil` を返します。起きてはいけないなら例外にします。Rails のモデルには、両方が用意されています。

| 失敗を値で返す | 例外を投げる |
| --- | --- |
| `find_by(…)` は `nil` | `find_by!(…)`、`find(id)` |
| `save` は `false` | `save!` |

`save` の戻り値を確かめ忘れると、保存に失敗しても気づけません。確かめないなら `save!` を選びます。

## ファイル

| したいこと | 書き方 |
| --- | --- |
| 全部を読む | `File.read(path)` |
| 1 行ずつ読む | `File.foreach(path) { \|line\| … }` |
| 上書きする | `File.write(path, text)` |
| 末尾に足す | `File.open(path, "a") { \|file\| file.puts text }` |
| この Ruby ファイルの隣を指す | `File.join(__dir__, "data.json")` |

相対パスは、ファイルの場所ではなく、コマンドを実行した場所から数えます。同じプログラムが別の場所で動かないときは、`__dir__` を使ってください。

利用者の入力を、そのままパスにつなげてはいけません。`../` を含む名前を送られると、公開するつもりのないファイルまで読まれます。ファイル名はサーバー側で決め、利用者には ID を渡します（第 40 章）。

## コマンドを作る

```ruby
# ch12/pick.rb
require "optparse"

status = nil
parser = OptionParser.new do |options|
  options.banner = "使い方: ruby ch12/pick.rb --status 500 [ファイル...]"
  options.on("--status CODE", Integer, "取り出すステータス") { |code| status = code }
end

begin
  parser.parse!                         # 読んだ分は ARGV から取り除かれる
  raise OptionParser::MissingArgument, "--status" if status.nil?
rescue OptionParser::ParseError => error
  abort "#{error.message}\n#{parser}"   # 標準エラー出力に書いて、終了コード 1
end

found = 0
ARGF.each_line do |line|                # ファイルがなければ標準入力を読む
  next unless line.include?(" #{status} ")

  puts line
  found += 1
end
warn "#{found} 件見つかりました"
```

第 0 章で作った `ch00/access.log` で試します。

```text
$ ruby ch12/pick.rb --status 500 ch00/access.log
09:00:12 GET /todos 500 1203
1 件見つかりました
$ cat ch00/access.log | ruby ch12/pick.rb --status 404
09:00:09 GET /todos/99 404 5
1 件見つかりました
```

- `OptionParser` は、使い方を表示する `--help` も自動で作る
- `ARGF` は、引数にファイル名があればその中身を、なければ標準入力を読む。だから、ほかのコマンドと `|` でつなげる
- 結果は `puts` で標準出力へ、お知らせは `warn` で標準エラー出力へ出す。`> result.txt` で保存しても、お知らせは混ざらない
- 終了コードは、成功なら 0、失敗なら 0 以外。直前の終了コードは `echo $?` で見られる。CI はこの数字で成否を判断する

## JSON・YAML・CSV

| 形式 | 使う場面 | 読む | 書く |
| --- | --- | --- | --- |
| JSON | API、ログ | `JSON.parse(text)` | `JSON.generate(value)` |
| YAML | 人が書く設定ファイル | `YAML.safe_load(text)` | `YAML.dump(value)` |
| CSV | 表計算ソフトとのやり取り | `CSV.parse(text, headers: true)` | `CSV.generate { … }` |

それぞれに、気づきにくい罠があります。

### JSON：時刻は自分で文字列にする

`JSON.generate` に `Time` を渡すと、`"1970-01-01 00:00:00 UTC"` のような Ruby 独自の形になります。Swift の `JSONDecoder` が読めるように、`iso8601` で文字列にしてから渡してください。

### YAML：書いた値が、別の種類になる

```yaml
country: NO
version: 1.10
at: 12:30
```

これを読むと `{"country" => false, "version" => 1.1, "at" => 45000}` になります。`NO` は偽、`1.10` は小数、`12:30` は 60 進数として読まれました。文字列のつもりなら `"NO"` のように引用符で囲みます。

### 外から来たデータに使ってはいけないもの

`Marshal.load` と `YAML.unsafe_load` は、Ruby のオブジェクトをそのまま復元します。細工されたデータを読むと、攻撃者の選んだ処理が動く危険があります。外から来たデータには、JSON か `YAML.safe_load` を使ってください。

### CSV：gem として扱う

`csv` は、Ruby 3.4 から標準ライブラリを離れ、Ruby に同梱される gem になりました。そのまま `require "csv"` で使えますが、Bundler を使うプロジェクトでは、Gemfile に書く必要があります（第 13 章）。

`line.split(",")` で済ませてはいけません。`"なし, 大",1200` のように、値の中にカンマや改行が入ることがあるからです。

## 時刻とタイムゾーン

```ruby
# ch12/times.rb
require "date"
require "time"                      # iso8601 などを使えるようにする

moment = Time.iso8601("2026-12-25T23:30:00Z")
tokyo = moment.getlocal("+09:00")

puts moment.iso8601
puts tokyo.iso8601
p moment == tokyo                   # 同じ瞬間
p moment.to_date == tokyo.to_date   # 日付は違う
puts moment.to_i                    # 1970 年からの秒数
```

```text
2026-12-25T23:30:00Z
2026-12-26T08:30:00+09:00
true
false
1798241400
```

末尾の `Z` は UTC、`+09:00` は日本の時差を表します。2 つは同じ瞬間ですが、日付は 1 日ずれています。つまり、「今日の売り上げ」は、どの地域の今日かを決めないと計算できません。

守ることは 4 つです。

1. 保存と計算は UTC で行い、表示するときに利用者の地域へ直す。
2. 文字列にするときは `iso8601` を使い、時差まで書く。時差のない `2026-12-25T09:00:00` は、読むマシンの設定で意味が変わる。
3. かかった時間を測るときは、時刻ではなく `CLOCK_MONOTONIC` を使う（第 9 章）。時計合わせで値が戻らない。
4. 「1 日後」を 24 時間で計算しない。

4 つ目は、夏時間のある地域で問題になります。

```ruby
# ch12/dst.rb
ENV["TZ"] = "America/New_York"

start = Time.new(2026, 10, 31, 12, 0)              # 翌日に夏時間が終わる
puts start + 24 * 60 * 60                          # 24 時間後
puts Time.new(2026, 11, 1, 12, 0)                  # 翌日の同じ時刻
```

```text
2026-11-01 11:00:00 -0500
2026-11-01 12:00:00 -0500
```

24 時間足すと、翌日の 11 時になりました。この日は 25 時間あるからです。

`Asia/Tokyo` のような地域名を直接扱う機能は、標準ライブラリにはありません。Rails では `Time.zone` に地域を設定し、`Time.now` の代わりに `Time.current` を使います。

## 文字コード

コンピューターが保存や通信で扱うのはバイトの列です。どのバイトをどの文字とみなすかの決まりが、文字コードです。いまは UTF-8 がほぼ標準です。

### 「文字数」は 3 通りある

```ruby
# ch12/chars.rb
["abc", "山田", "が", "が".unicode_normalize(:nfd), "👨‍👩‍👧"].each do |text|
  puts "#{text}: 文字 #{text.length} / 見た目 #{text.each_grapheme_cluster.count} / バイト #{text.bytesize}"
end

p "が" == "が".unicode_normalize(:nfd)    # 見た目は同じでも、違う文字列
p "が" == "が".unicode_normalize(:nfd).unicode_normalize(:nfc)
```

```text
abc: 文字 3 / 見た目 3 / バイト 3
山田: 文字 2 / 見た目 2 / バイト 6
が: 文字 1 / 見た目 1 / バイト 3
が: 文字 2 / 見た目 1 / バイト 6
👨‍👩‍👧: 文字 5 / 見た目 1 / バイト 18
false
true
```

| 数え方 | 使う場面 |
| --- | --- |
| `length` | 文字列を切り出すときの単位 |
| `grapheme_clusters.length` | 見た目の文字数。Swift の `count` と同じ考え方 |
| `bytesize` | `Content-Length` のように、送る量を数えるとき |

アプリは `count`、サーバーは `length` で文字数を制限すると、絵文字を含む入力で判定が食い違います。

4 つ目の「が」は、「か」と濁点の 2 文字でできています。macOS から来たファイル名に、この形が混ざることがあります。検索に使う値は、受け取ったときに `unicode_normalize(:nfc)` で 1 文字の形にそろえてください。

### 文字化けを直す

```ruby
# ch12/encodings.rb
sjis = "売上".encode("CP932")                       # Windows の日本語で多い形
p sjis.bytes
p sjis.encoding

p sjis.dup.force_encoding("UTF-8").valid_encoding?  # 名札だけ変える → 壊れる
p sjis.encode("UTF-8")                              # 中身ごと変換する → 読める

broken = "OK\xFF続き"
p broken.valid_encoding?
p broken.scrub("?")                                 # 読めないバイトを置き換える
```

```text
[148, 132, 143, 227]
#<Encoding:Windows-31J>
false
"売上"
false
"OK?続き"
```

Ruby の文字列は、バイトの列と「どの文字コードか」という名札の組です。文字化けは、名札と中身が食い違うと起きます。

| メソッド | すること |
| --- | --- |
| `force_encoding` | 名札だけを付け替える。中身はそのまま |
| `encode` | 中身のバイトを、別の文字コードに変換する |
| `scrub` | 読めないバイトを、別の文字に置き換える |

Excel で保存した CSV には、いまも CP932 のものがあります。UTF-8 の CSV の先頭には、BOM と呼ばれる見えない印（`\uFEFF`）が付くこともあります。残したまま読むと、最初の列名が一致しません。演習 12-4 で、両方に対応します。

## まとめ

- 対処できる例外だけを、種類を書いて捕まえる。`rescue Exception` は使わない
- ライブラリごとに親の例外を作る。投げ直せば、原因は `cause` に残る
- 結果は標準出力、お知らせは標準エラー出力、成否は終了コードで伝える
- 時刻は UTC で持つ。日付は、地域を決めてから求める
- 文字列はバイトと文字コードの組。付け替えるなら `force_encoding`、変換するなら `encode`

## 演習課題

### 12-1 ★ 通る道を予想する

実行する前に、表示される文字と戻り値を書いてください。`ensure` の最後にある `:ensure` は、戻り値になるでしょうか。

```ruby
# ch12/order.rb
def run(value)
  print "A "
  raise IOError, "切れた" if value == :io
  raise Interrupt if value == :stop

  print "B "
  :done
rescue IOError
  print "C "
  :rescued
else
  print "D "
  :else
ensure
  print "E "
  :ensure
end

p run(:ok)
p run(:io)
begin
  run(:stop)
rescue Exception => error
  p error.class
end
```

### 12-2 ★ 文字数を数える

1. 次の 4 つの名前について、3 つの数を予想してから実行してください。
2. アプリが Swift の `count`、サーバーが `length` で「10 文字まで」を調べています。アプリでは合格するのに、サーバーで弾かれる名前を 1 つ作ってください。

```ruby
# ch12/count_chars.rb
names = ["山田太郎", "👩‍💻太郎", "ガク".unicode_normalize(:nfd), "José"]

names.each do |name|
  puts "#{name}: #{name.length} / #{name.grapheme_clusters.length} / #{name.bytesize}"
end
```

### 12-3 ★★ 壊れたログに強い読み手

演習 10-4 の `AccessLog` は、壊れた行を黙って飛ばします。何件飛ばしたかが分かる `LogReader` を書いてください。`strict: true` なら、飛ばさずに例外を投げます。

```ruby
# ch12/log_reader_test.rb
require "minitest/autorun"
require "stringio"
require_relative "log_reader"

class LogReaderTest < Minitest::Test
  GOOD = "2026-12-25T09:00:00+09:00 GET /todos 200 512 12.3ms\n"

  def read(text, **options) = LogReader.new(StringIO.new(text), **options)

  def test_壊れた行を数えて先へ進む
    log = read("#{GOOD}壊れた行\n#{GOOD}")
    assert_equal 2, log.count
    assert_equal 1, log.skipped
  end

  def test_空の行は数えない
    log = read("#{GOOD}\n   \n")
    assert_equal 1, log.count
    assert_equal 0, log.skipped
  end

  def test_厳しく読むときは行番号つきの例外にする
    error = assert_raises(LogReader::InvalidLine) { read("#{GOOD}#{GOOD}壊れた行\n", strict: true).count }
    assert_equal 3, error.number
    assert_match(/3 行目/, error.message)
    assert_kind_of LogReader::Error, error
  end

  def test_UTF8でないバイトがあっても止まらない
    log = read("2026-12-25T09:00:00+09:00 GET /caf\xE9 200 1 1ms\n".b)
    assert_equal ["/caf\uFFFD"], log.map { |entry| entry[:path] }
  end

  def test_2回読んでも数は変わらない
    log = read("#{GOOD}壊れた行\n")
    2.times { assert_equal 1, log.count }
    assert_equal 1, log.skipped
  end
end
```

`\uFFFD` は、読めなかった場所を示す文字です。`scrub` は、何も指定しなければこの文字に置き換えます。

**使い方のまとめ**

- `["a", "b"].each.with_index(1).to_a` → `[["a", 1], ["b", 2]]`：1 から始まる番号を付けて回す

### 12-4 ★★ Excel の CSV を JSON にする

取引先から届く CSV を読む `CsvToJson.convert(bytes)` を書いてください。CP932、UTF-8、BOM 付きの UTF-8 のどれが届いても読めるようにします。

```ruby
# ch12/csv_to_json_test.rb
require "minitest/autorun"
require_relative "csv_to_json"

class CsvToJsonTest < Minitest::Test
  TEXT = "商品,単価,数量\r\nりんご,120,3\r\n\"なし, 大\",\"1,200\",1\r\n"
  ROWS = [{ name: "りんご", price: 120, count: 3 }, { name: "なし, 大", price: 1200, count: 1 }].freeze

  def test_CP932のファイルを読む
    assert_equal ROWS, CsvToJson.convert(TEXT.encode("CP932").b)
  end

  def test_UTF8とBOMつきも読む
    assert_equal ROWS, CsvToJson.convert(TEXT.b)
    assert_equal ROWS, CsvToJson.convert("\uFEFF#{TEXT}".b)
  end

  def test_列が足りない
    error = assert_raises(CsvToJson::Error) { CsvToJson.convert("商品,単価\nりんご,120\n") }
    assert_match(/数量/, error.message)
  end

  def test_数でない値は行番号つきで知らせる
    error = assert_raises(CsvToJson::Error) { CsvToJson.convert("商品,単価,数量\nりんご,120,3\nなし,高い,1\n") }
    assert_match(/3 行目/, error.message)
  end

  def test_引用符が閉じていない
    assert_raises(CsvToJson::Error) { CsvToJson.convert("商品,単価,数量\n\"りんご,120,3\n") }
  end
end
```

`.b` は、ネットワークやファイルから届いた直後のように、文字コードの名札がない状態にした複製を返します。

**使い方のまとめ**

- `File.binread("sales.csv")`：文字コードを決めずに、バイトの並びのまま読む
- `CSV::MalformedCSVError`：CSV として読めないときの例外
- `EncodingError`：文字コードを変えられないときの例外の、いちばん大きなまとまり

### 12-5 ★★ 日ごとに数える

ISO 8601 の時刻の並びを、日付ごとに数える `count_by_day` を書いてください。0 件の日も結果に含めます。グラフにしたとき、抜けた日に気づけるようにするためです。

```ruby
# ch12/daily_test.rb
require "minitest/autorun"
require_relative "daily"

class DailyTest < Minitest::Test
  TIMES = %w[2026-12-24T14:59:59Z 2026-12-24T15:00:00Z 2026-12-25T09:00:00+09:00 2026-12-26T23:00:00Z].freeze

  def test_日本の日付で数える
    assert_equal({ "2026-12-24" => 1, "2026-12-25" => 2, "2026-12-26" => 0, "2026-12-27" => 1 }, count_by_day(TIMES))
  end

  def test_UTCの日付で数える
    assert_equal({ "2026-12-24" => 2, "2026-12-25" => 1, "2026-12-26" => 1 }, count_by_day(TIMES, zone: "+00:00"))
  end

  def test_実行するマシンの設定に左右されない
    original = ENV["TZ"]
    ENV["TZ"] = "America/New_York"
    test_日本の日付で数える
  ensure
    ENV["TZ"] = original
  end

  def test_空なら空
    assert_empty count_by_day([])
  end

  def test_時差のない書き方は受け付けない
    assert_raises(ArgumentError) { count_by_day(["2026-12-25T09:00:00"]) }
  end
end
```

### 12-6 ★★★ 途中で落ちても壊れない保存

`File.write` の途中でプロセスが落ちると、書きかけのファイルが残ります。2 つのプロセスが同時に書くと、片方の変更が消えます。

この 2 つを防ぐ `AtomicFile.update(path) { |text| … }` を書いてください。いまの中身をブロックに渡し、返ってきた文字列で置き換えます。

- ブロックが例外を投げたら、ファイルはもとのまま
- 4 つのプロセスが 50 回ずつ 1 を足したら、必ず 200 になる
- 書きかけのファイルを残さない

`File#flock` でほかのプロセスを待たせ、別の名前で書き終えてから `File.rename` で入れ替えます。同じ考え方が、第 22 章のトランザクションに出てきます。

**使い方のまとめ**

- `File.open("count.lock", File::RDWR | File::CREAT, 0o600)`：読み書きのために開く。なければ作り、あっても中身は消さない
- `file.flock(File::LOCK_EX)`：ほかのプロセスが鍵を放すまで待ってから、鍵をかける。ファイルを閉じると外れる
- `file.fsync`：書いたものが、ディスクに届くまで待つ
- `File.rename("new.tmp", "data.txt")`：名前を付けかえる。同じ名前があれば、置きかわる

---

[前へ：第11章 コレクション](ch11-collections.md) ｜ [目次](../README.md) ｜ [次へ：第13章 gem と品質ツール](ch13-gems-quality.md)
