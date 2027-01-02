# 第 2 部　総合演習

## 課題：アクセスログ解析コマンド logstat

この部で作ってきた部品を、仕事で使える 1 つのコマンドにまとめます。第 1 部で書いたサーバーのログを読み、「どのパスが遅いか」「どこで失敗しているか」に答えるコマンドです。

```text
$ ruby logstat/exe/logstat big.log --sort p95 --limit 3
   COUNT  ERROR     AVERAGE         P95  KEY
  166979    1.0%     200.4ms     816.8ms  GET /healthz
  333724    1.0%     200.4ms     816.1ms  GET /todos
  166671    1.0%     200.4ms     814.3ms  GET /login
```

`big.log` は、演習 11-4 で作った 100 万行のログです。

### オプション

| 書き方 | 意味 | 既定値 |
| --- | --- | --- |
| `--by path`、`--by day` | まとめる単位 | `path` |
| `--status 404`、`--status 5xx` | ステータスで絞り込む | なし |
| `--since TIME`、`--until TIME` | 期間で絞り込む。`since` はその時刻を含み、`until` は含まない | なし |
| `--path PREFIX` | パスの先頭で絞り込む | なし |
| `--sort count`、`errors`、`p95` | 値の大きい順に並べる。同じ値なら名前の順 | `count` |
| `--limit N` | 表示する件数 | `10` |
| `--format text`、`json` | 出力の形式 | `text` |
| `--zone +09:00` | 日付を求めるときの時差 | `+09:00` |
| `--help` | 使い方を表示する |  |

ファイル名は、いくつでも並べられます。1 つもなければ、標準入力を読みます。

### 決まり

- まとめる名前は `GET /todos/:id` の形。番号と UUID を `:id` に置き換え、クエリは除く。メソッドとパスのない行は `-` とする
- `--by day` は日付の順に並べる。件数が `--limit` を超えたら、新しい日を残す
- 読めない行は飛ばす。最後に、その件数を標準エラー出力へ書く
- 終了コードは、成功なら 0、入力を読めなければ 1、使い方の間違いなら 2
- 行をすべてメモリに溜めない。全部を読んでから数える作りにしない
- 標準ライブラリだけで書く

### フォルダの形

```text
logstat/
├── exe/logstat                  入口。CLI を呼ぶだけ
├── lib/logstat.rb               部品をまとめて読み込む
├── lib/logstat/entry.rb         1 行を読み解く
├── lib/logstat/reader.rb        壊れた行を数えながら読む
├── lib/logstat/filter.rb        絞り込む
├── lib/logstat/stats.rb         集計する
├── lib/logstat/formatters.rb    出力の形を決める
├── lib/logstat/cli.rb           オプションを読み、終了コードを返す
└── test/acceptance_test.rb
```

分け方は、このとおりでなくても構いません。

### 進め方

次の順に作ると、早い段階で動くものができます。

1. 標準入力を読み、パスごとの件数を JSON で出す（演習 8-4、11-3）
2. 壊れた行を数える（演習 12-3）
3. 文章の出力を足す（演習 10-5）
4. オプションと終了コードを足す（第 12 章）
5. 絞り込みと、日ごとの集計を足す（演習 12-5）

テストは、上から 1 つずつ通します。`-i /パスごと/` のように名前で絞り込み、1 つ通るたびにコミットしてください。

### 使い方のまとめ

- `"5xx".tr("x", "0")` → `"500"`：文字を置きかえる。`tr("x", "9")` なら `"599"`
- `(500..599).cover?(503)` → `true`：範囲に入っているか

## 受け入れテスト

コマンドを別のプロセスとして動かし、出力と終了コードだけを確かめます。中の作りを変えても、このテストはそのまま使えます。

```ruby
# logstat/test/acceptance_test.rb
require "json"
require "minitest/autorun"
require "open3"
require "rbconfig"
require "tempfile"

# コマンドを別のプロセスとして動かし、外から見える振る舞いだけを確かめる
class LogstatAcceptanceTest < Minitest::Test
  COMMAND = File.expand_path("../exe/logstat", __dir__)
  LOG = <<~TEXT
    2026-12-24T23:59:59+09:00 GET /todos 200 512 10.0ms
    2026-12-25T00:00:00+09:00 GET /todos?page=2 200 512 20.0ms
    2026-12-25T09:00:00+09:00 GET /todos/12 200 128 5.0ms
    2026-12-25T09:00:01+09:00 GET /todos/98 404 20 6.0ms
    2026-12-25T09:00:02+09:00 POST /todos 201 47 31.0ms
    2026-12-25T09:00:03+09:00 GET /todos 500 21 1200.0ms
    これは壊れた行です
    2026-12-25T09:00:04+09:00 - 400 16 0.2ms
    2026-12-25T09:00:05+09:00 GET /login 200 900 210.0ms
  TEXT

  def logstat(*arguments, input: LOG)
    Open3.capture3(RbConfig.ruby, COMMAND, *arguments, stdin_data: input)
  end

  # JSON で受け取り、[まとめた単位, 件数] の並びにする
  def counts(*arguments)
    output, = logstat("--format", "json", *arguments)
    JSON.parse(output).map { |row| [row["key"], row["count"]] }
  end

  def test_パスごとに集計する
    expected = [["GET /todos", 3], ["GET /todos/:id", 2], ["-", 1], ["GET /login", 1], ["POST /todos", 1]]
    assert_equal expected, counts
  end

  def test_JSONの項目
    output, = logstat("--format", "json", "--limit", "1")
    assert_equal [{ "key" => "GET /todos", "count" => 3, "errors" => 1, "average" => 410.0, "p95" => 1200.0,
                    "error_rate" => 0.3333 }], JSON.parse(output)
  end

  def test_文章の形
    output, = logstat("--limit", "1")
    assert_equal 2, output.lines.size
    assert_match(/3 +33\.3% +410\.0ms +1200\.0ms +GET \/todos$/, output)
  end

  def test_複数のファイルをまとめて読む
    Tempfile.create("a.log") do |file|
      file.write(LOG)
      file.flush
      assert_equal ["GET /todos", 6], counts(file.path, file.path).first
    end
  end

  def test_ステータスで絞り込む
    assert_equal [["GET /todos", 1]], counts("--status", "5xx")
    assert_equal [["GET /todos/:id", 1]], counts("--status", "404")
  end

  def test_期間で絞り込む
    range = ["--since", "2026-12-25T00:00:00+09:00", "--until", "2026-12-25T09:00:03+09:00"]
    assert_equal 4, counts(*range).sum { |_key, count| count }
  end

  def test_パスの先頭で絞り込む
    assert_equal [["GET /todos", 3], ["GET /todos/:id", 2], ["POST /todos", 1]], counts("--path", "/todos")
  end

  def test_並べ替えと件数
    assert_equal ["GET /todos", "GET /login"], counts("--sort", "p95", "--limit", "2").map(&:first)
  end

  def test_日ごとに集計する
    assert_equal [["2026-12-24", 1], ["2026-12-25", 7]], counts("--by", "day")
    assert_equal [["2026-12-24", 2], ["2026-12-25", 6]], counts("--by", "day", "--zone", "+00:00")
  end

  def test_壊れた行の数は標準エラー出力へ
    output, error, status = logstat("--format", "json")
    assert_match(/1 行/, error)
    JSON.parse(output)    # 標準出力には、お知らせが混ざらない
    assert_equal 0, status.exitstatus
  end

  def test_UTF8でないバイトがあっても止まらない
    output, _error, status = logstat("--format", "json", input: "2026-12-25T09:00:00Z GET /caf\xE9 200 1 1ms\n".b)
    assert_equal 1, JSON.parse(output).size
    assert_equal 0, status.exitstatus
  end

  def test_対象がなくても落ちない
    output, _error, status = logstat("--format", "json", input: "")
    assert_equal [], JSON.parse(output)
    assert_equal 0, status.exitstatus
  end

  def test_使い方の間違いは終了コード2
    mistakes = [%w[--status abc], %w[--sort name], %w[--limit 0], %w[--since 2026-12-25], %w[--unknown]]
    mistakes.each do |arguments|
      output, error, status = logstat(*arguments)
      assert_equal 2, status.exitstatus, arguments.inspect
      assert_empty output
      refute_empty error
    end
  end

  def test_ファイルがなければ終了コード1
    output, error, status = logstat("no-such-file.log")
    assert_equal 1, status.exitstatus
    assert_empty output
    refute_match(/\.rb:\d+/, error)   # 利用者に、内部のエラー表示を見せない
  end
end
```

```bash
bundle exec ruby logstat/test/acceptance_test.rb
```

### 仕上げに試すこと

1. 第 1 部のサーバーを `ruby final/server.rb > server.log` で動かし、`curl` で何度か呼び出します。`logstat` で読んでください。先頭の起動メッセージが、読めない 1 行として数えられるはずです。
2. `big.log` を解析している間に、別のターミナルで `ps -o rss= -p <PID>` を何度か実行します。メモリが増え続けないことを確かめてください。
3. `bundle exec rubocop logstat` の指摘を読み、直すか外すかを判断します。

## 修了チェック

何も見ずに、声に出して説明できたらチェックを付けてください。詰まったら、かっこの章に戻ります。

- [ ] `b = a` のあとに `b << "!"` とすると、`a` が変わる理由（第 8 章）
- [ ] 定数に入れた Hash を書き換えると、サーバーで何が起きるか（第 8 章）
- [ ] `||` と `fetch` の違い（第 8 章）
- [ ] ブロックの中の `next`・`break`・`return` が、それぞれ何を終えるか（第 9 章）
- [ ] `routes.draw do … end` の中の `get` が、どこのメソッドか（第 9 章）
- [ ] メソッドが探される順番と、`super` の行き先（第 10 章）
- [ ] 時計を外から渡すと、何がうれしいか（第 10 章）
- [ ] 先に索引を作ると速くなる理由（第 11 章）
- [ ] `rescue` と `rescue Exception` の違い（第 12 章）
- [ ] 「今日の件数」を数える前に、決めておくこと（第 12 章）
- [ ] `force_encoding` と `encode` の違い（第 12 章）
- [ ] `Gemfile.lock` をコミットする理由と、公開されたばかりの版を避ける理由（第 13 章）

全部に答えられたら、第 2 部は修了です。次の第 3 部では、ここで学んだブロックとモジュールを使い、Rails の土台になっている Rack と、小さなフレームワークを作ります。

---

[前へ：第13章 gem と品質ツール](ch13-gems-quality.md) ｜ [目次](../README.md) ｜ [次へ：第2部 解答](answers.md)
