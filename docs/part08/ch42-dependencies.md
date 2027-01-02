# 第 42 章　依存パッケージと診断：書いていないコードも、自分の責任

## この章のゴール

- `Gemfile.lock` と「14 日待つ」決まりが、何を防ぐかを説明できる
- 脆弱性の勧告を読み、自分に関係があるかを判断できる
- `bundler-audit` と Brakeman を走らせ、結果を仕分けられる
- 更新を、小さく続ける仕組みを作れる
- 道具では見つからない弱点を、表に沿って探せる

## iOS の視点

`Package.resolved` や `Podfile.lock` を、Git に入れていたはずです。SDK が勝手に新しくなって、急にビルドが通らなくなる。それを防ぐためでした。

サーバーでは、もう 1 つ理由が加わります。あなたのサーバーで動くコードのうち、自分で書いたのは、ほんの一部です。

```text
$ grep -cE '^    [a-z]' Gemfile.lock
90
```

手元のアプリでは、直接書いた 20 個ほどの gem から、90 個近くが入っていました。その 1 つに穴があれば、あなたのアプリの穴になります。

## 入れるときの守り

悪い gem が入ってくる道は、だいたい 3 つです。

| 道 | 守り |
| --- | --- |
| よく似た名前の偽物を、打ち間違いで入れる | 名前を [RubyGems.org](https://rubygems.org/) で確かめてから入れる。持ち主、利用数、ソースの場所を見る |
| 本物の持ち主のアカウントが乗っ取られ、悪い版が出る | 公開から 14 日待つ（第 24 章の `cooldown`）。多くは、数日のうちに見つかって消される |
| 配る途中で、中身がすり替わる | `Gemfile.lock` の `CHECKSUMS`。入れるたびに、中身のハッシュを確かめる |

`CHECKSUMS` は、新しく作ったロックファイルには、はじめから入ります。古いものには、`bundle lock --add-checksums` で足せます。

`Gemfile` では、版を 1 つに決めて書いてきました。ロックファイルがあれば同じ版が入るので、範囲で書く流儀もあります。どちらにしても、**`Gemfile.lock` は必ず Git に入れる**。そして、CI と本番では、ロックファイルと違うものが入りそうになったら止めます。

```bash
bundle config set --local frozen true
```

## 勧告を読む

穴が見つかると、直した版と一緒に、**勧告**（アドバイザリ）が公開されます。`CVE-2026-…` や `GHSA-…` という番号が付きます。

この教材を書いている 2026 年 12 月 23 日にも、Puma の勧告が 2 つ出ました。私たちが使っている 8.2.0 が対象です。直した版は 8.2.1。どちらも深刻度は「高」です。慌てる前に、読みます。

|  | GHSA-9qvr-mjr2-xx79 | GHSA-g9rf-rjhq-wqqj |
| --- | --- | --- |
| 起きること | 1 つのリクエストで、長いあいだ計算させられる | 細切れの本文を送り続けると、ほかの人が待たされる |
| 条件 | JRuby、Ruby 3.0、3.1 のとき | 利用者が Puma に直接つなげるとき |
| 情報は漏れるか | 漏れない | 漏れない |
| 直すまでの手当て | Ruby 3.2 以上で動かす | 本文をためてから渡す nginx などを、手前に置く |
| 私たちは | **関係ない。** Ruby 4.0 を使っている | **公開していれば、関係する** |

見る順番は、いつも同じです。

1. 自分の版は、対象か
2. **条件が当てはまるか。** 使っていない機能なら、急がなくてよい
3. 何が起きるか。情報が漏れるのか、止まるだけか
4. すぐ上げられないとき、手当てはあるか

2 つ目は、困った問題を生みます。直した 8.2.1 は、公開から 14 日たっていません。待つのは、悪い版を避けるためでした。待っているあいだは、**知られている穴**が開いたままです。

ここでは、危険を比べます。手元だけで動かしているなら、待ちます。公開していて、手前で防げないなら、待たずに上げます。

```bash
bundle update puma --cooldown 0 --conservative
```

`--conservative` は、ほかの gem を巻き込まないための印です。会社に決まりがあるなら、例外の手続きに従ってください。

## 道具に見張らせる

勧告を、毎日読んで回るわけにはいきません。Rails 8.1 の新しいアプリには、見張りの道具が 3 つ入っています。

| 道具 | 見るもの |
| --- | --- |
| `bin/bundler-audit` | `Gemfile.lock` の版が、勧告の対象になっていないか |
| `bin/importmap audit` | `config/importmap.rb` の JavaScript の版 |
| `bin/brakeman` | 自分が書いた Rails のコード。第 40 章のような形を探す |

`bin/ci` を実行すると、テストと一緒に全部走ります（第 50 章）。

`bin/brakeman` には、1 つだけ直す所があります。雛形には `--ensure-latest` と書いてあり、新しい版が出ると、その日から失敗します。14 日待つ決まりとぶつかるので、日数を付けます。

```ruby
# bin/brakeman
ARGV.unshift("--ensure-latest", "14")
```

### 結果を仕分ける

道具は、コードの形だけを見ています。**動きは分かりません。** だから、間違いも混ざります。

たとえば Brakeman は、`link_to` に利用者の URL を渡すと警告します。私たちの `reference_url` は、保存するときに `http` と `https` だけに絞ったので、問題ありません。道具には、そこまでは見えません。

1 件ずつ、3 つに分けます。

- **本物。** 直す
- **間違い。** なぜ大丈夫かを書いて、除く
- **いまは受け入れる。** 理由と、見直す日を書いて、除く

除く設定は、`bin/brakeman -I` で作ると、`config/brakeman.ignore` に残ります。`bundler-audit` は `config/bundler-audit.yml` です。どちらも、**理由を必ず書いてください。** 理由のない除外は、半年後の自分には、見落としと区別がつきません。

警告が 100 件たまっていると、101 件目の本物に、誰も気づきません。いつも 0 件にしておくのが、いちばんの使い方です。

## 更新を続ける

更新を半年ためると、一度に 40 個の版が変わり、壊れたときに犯人が分かりません。毎週、少しずつ上げます。GitHub なら、Dependabot が更新のプルリクエストを作ってくれます。

```yaml
# .github/dependabot.yml
version: 2
updates:
  - package-ecosystem: bundler
    directory: "/"
    schedule: { interval: weekly }
    cooldown: { default-days: 14 }
    open-pull-requests-limit: 5
  - package-ecosystem: github-actions
    directory: "/"
    schedule: { interval: weekly }
    cooldown: { default-days: 14 }
```

`cooldown` は、ふつうの更新にだけ働きます。勧告に対する更新は、待たずに届きます。上で考えた使い分けが、そのまま仕組みになっています。

届いたら、変更の説明（CHANGELOG）を読み、テストを通してから取り込みます。**安心して上げられるのは、テストがあるから**です。第 5 部から書いてきたテストは、ここでも働きます。

## 道具では見つからないもの

道具が 0 件でも、安全とは言えません。次の 2 つは、道具には見つけられないからです。

- **権限の間違い。** `Current.user.projects` ではなく `Project` から探していても、文法としては正しい
- **設計の穴。** 招待の URL が、いつまでも使える。退会した人の端末に、通知が届き続ける

こちらは、人が表に沿って見ます。世界でいちばん使われている表が、OWASP Top 10 です。2025 年版に、この教材の章を並べました。

|  | 弱点 | 章 | 自分のアプリへの問い |
| --- | --- | --- | --- |
| 1 | アクセス制御の不備 | 39、40 | 番号を変えると、よそのものが見えないか |
| 2 | 設定の不備 | 41、50 | 本番で、詳しいエラーを見せていないか |
| 3 | ソフトウェアサプライチェーンの不備 | 42 | 知られている穴が、残っていないか |
| 4 | 暗号化の不備 | 6、37 | 秘密を、平文で置いていないか |
| 5 | インジェクション | 20、40 | 文字が、命令になる所はないか |
| 6 | 安全性を欠いた設計 | 39、42 | 仕組みそのものに、抜け道はないか |
| 7 | 認証の不備 | 37、38、41 | 何回でも、パスワードを試せないか |
| 8 | ソフトウェアまたはデータの完全性の不備 | 38、42 | 届いたものを、確かめずに信じていないか |
| 9 | ログとアラートの不備 | 41、51 | 攻撃されたとき、気づけるか |
| 10 | 例外的な状況への不適切な対応 | 36、41 | 失敗したとき、開いたままにならないか |

使い方は、上から順に、自分のアプリへ問いを投げるだけです。答えが「大丈夫」なら、**どうやって確かめたか**を書きます。書けなければ、まだ確かめていません。この部の総合演習で、最後までやってみます。

## まとめ

- 名前を確かめ、14 日待ち、中身のハッシュを照らし合わせる
- 勧告は、版、条件、起きること、手当ての順に読む
- 知られている穴を直す版は、待つ危険と比べて決める
- 道具の結果は 3 つに分け、理由を残し、いつも 0 件にしておく
- 権限と設計は、人が表に沿って確かめる

## 演習課題

### 42-1 ★ 版の書き方

次の書き方で、どの版まで入りますか。候補は 8.0.6、8.1.4、8.1.9、8.2.0、9.0.0 です。

1. `"8.1.4"`
2. `"~> 8.1.4"`
3. `"~> 8.1"`
4. `">= 8.1.4"`
5. 何も書かない

### 42-2 ★ 勧告を読む

[GitHub Advisory Database](https://github.com/advisories?query=ecosystem%3Arubygems) で、自分の `Gemfile.lock` にある gem の勧告を 2 つ選び、本文の表と同じ 5 つの項目でまとめてください。最後の行に、「すぐ上げる」「14 日待つ」「関係ない」のどれかと、その理由を書きます。

### 42-3 ★★ 小さな bundler-audit

`Gemfile.lock` の版と、勧告の一覧を照らし合わせる `Audit` を書いてください。

```ruby
# ch42/audit_test.rb
require "minitest/autorun"
require_relative "audit"

class AuditTest < Minitest::Test
  ADVISORIES = [
    { gem: "puma", id: "GHSA-g9rf-rjhq-wqqj", patched: ["~> 7.2.5", "~> 8.0.6", "~> 8.1.5", ">= 8.2.1"] },
    { gem: "nokogiri", id: "TEST-0001", patched: [">= 1.18.9"] }
  ].freeze

  LOCK = <<~LOCK
    GEM
      remote: https://rubygems.org/
      specs:
        nokogiri (1.18.8-arm64-darwin)
          racc (~> 1.4)
        puma (8.2.0)
          nio4r (~> 2.0)
        racc (1.8.1)
        some-plugin (1.0.0)
          puma (>= 5)

    DEPENDENCIES
      puma (= 8.2.0)
  LOCK

  def test_直っていない版を見つける
    assert_equal %w[TEST-0001 GHSA-g9rf-rjhq-wqqj], Audit.new(LOCK, ADVISORIES).problems.map(&:id)
    puma = Audit.new(LOCK, ADVISORIES).problems.last
    assert_equal ["puma", "8.2.0", "8.2.1"], [puma.gem, puma.version, puma.fix]
  end

  def test_直った版なら_何も出ない
    { "8.2.0" => 1, "8.2.1" => 0, "8.3.0" => 0, "8.1.4" => 1, "8.1.5" => 0, "7.2.5" => 0, "6.6.1" => 1 }.each do |version, count|
      lock = "    puma (#{version})\n"
      assert_equal count, Audit.new(lock, ADVISORIES).problems.size, version
    end
  end

  def test_確かめて除いたものは_数えない
    ignore = { "GHSA-g9rf-rjhq-wqqj" => "手前の nginx が、本文をためてから渡す" }
    assert_equal ["TEST-0001"], Audit.new(LOCK, ADVISORIES, ignore:).problems.map(&:id)
  end

  def test_理由のない除外は_認めない
    assert_raises(ArgumentError) { Audit.new(LOCK, ADVISORIES, ignore: { "TEST-0001" => " " }) }
  end
end
```

版の比べ方は、自分で書かなくてよいです。`Gem::Requirement.new("~> 8.1.5").satisfied_by?(Gem::Version.new("8.2.0"))` が使えます。

### 42-4 ★★ いつ上げるか

この章の判断を、コードにしてください。

```ruby
# ch42/upgrade_test.rb　いつ、どの版に上げるか
require "minitest/autorun"
require_relative "upgrade"

class UpgradeTest < Minitest::Test
  RELEASES = {
    "8.1.3" => "2026-10-01", "8.1.4" => "2026-11-10", "8.2.0" => "2026-12-09", "8.3.0.rc1" => "2026-12-10",
    "8.1.5" => "2026-12-23", "8.2.1" => "2026-12-23"
  }.transform_values { |date| Date.iso8601(date) }.freeze
  FIXED = ["~> 8.1.5", ">= 8.2.1"].freeze

  def test_公開から_14_日たった_いちばん新しい版へ上げる
    assert_equal [:upgrade, "8.1.4"], decide("8.1.3", on: "2026-12-22")
    assert_equal [:upgrade, "8.2.0"], decide("8.1.3", on: "2026-12-23")
  end

  def test_もう新しければ_何もしない
    assert_equal [:stay, "8.2.0"], decide("8.2.0", on: "2026-12-29")
  end

  def test_影響のある勧告があれば_待たずに_いちばん近い直った版へ
    assert_equal [:urgent, "8.1.5"], decide("8.1.4", on: "2026-12-24", patched: FIXED)
    assert_equal [:urgent, "8.2.1"], decide("8.2.0", on: "2026-12-24", patched: FIXED)
  end

  def test_もう直った版を使っていれば_ふだんどおり
    assert_equal [:upgrade, "8.2.1"], decide("8.1.5", on: "2027-01-06", patched: FIXED)
  end

  def test_直した版がまだなければ_そう伝える
    assert_equal [:no_fix, "8.2.0"], decide("8.2.0", on: "2026-12-29", patched: [">= 9.0.0"])
  end

  private

  def decide(current, on:, patched: nil)
    Upgrade.new(RELEASES).decide(current, today: Date.iso8601(on), patched:)
  end
end
```

**使い方のまとめ**

- `Gem::Version.new("1.0.0.rc1").prerelease?` → `true`：まだ試験中の版か
- `Gem::Requirement.new("~> 1.2.0").satisfied_by?(Gem::Version.new("1.2.5"))` → `true`：版が、その範囲に入っているか
- `(Date.new(2027, 1, 15) - Date.new(2027, 1, 1)).to_i` → `14`：日付どうしの引き算は、日数になる。`require "date"` が要る

### 42-5 ★★ 走らせて、仕分ける

自分のアプリで、`bin/bundler-audit`、`bin/importmap audit`、`bin/brakeman` を走らせ、出たものを「本物」「間違い」「いまは受け入れる」に分けてください。1 件も出なかったら、わざと `Project.order(params[:sort])` と書き、見つけてくれるかを確かめてから、元に戻します。

### 42-6 ★★★ 小さな静的解析

道具の中身を知るには、作ってみるのがいちばんです。Ruby に付いてくる Prism でコードを読み、第 40 章の危ない形を探してください。

```ruby
# ch42/scan_test.rb
require "minitest/autorun"
require_relative "scan"

class ScanTest < Minitest::Test
  def test_SQL_に文字を埋め込んだ所を見つける
    assert_equal [[1, :sql]], scan('Task.where("title = \'#{params[:q]}\'")')
    assert_equal [[2, :sql]], scan("tasks = project.tasks\ntasks.order(\"\#{column} DESC\")")
    assert_equal [[1, :sql]], scan('Arel.sql("coalesce(#{name}, 0)")')
  end

  def test_安全な書き方は_見逃す
    assert_empty scan('Task.where("title LIKE ?", "%#{word}%")')
    assert_empty scan('Task.where(title: "#{first} #{last}")')
    assert_empty scan('puts "#{name} さん"')
    # 定数は、自分で書いたもの
    assert_empty scan('Task.order(Arel.sql("#{DUE} ASC"))')
  end

  def test_変換を止めている所を見つける
    assert_equal [[1, :html]], scan("raw(task.notes)")
    assert_equal [[1, :html]], scan('"<b>#{name}</b>".html_safe')
    assert_empty scan("request.raw_post")
  end

  def test_コマンドに文字を埋め込んだ所を見つける
    assert_equal [[1, :command]], scan('system("convert #{path}")')
    assert_equal [[1, :command]], scan("`ls \#{dir}`")
    assert_empty scan('system("convert", path)')
  end

  def test_自分のものから探していない所を見つける
    assert_equal [[1, :scope]], scan("Project.find(params[:id])")
    assert_equal [[1, :scope]], scan("Project.find(params.expect(:id))")
    assert_empty scan("Current.user.projects.find(params[:id])")
    assert_empty scan("Project.find(1)")
  end

  def test_理由を書いた行は_除く
    assert_empty scan("raw(html)  # 確認済み: 自分で組み立てた HTML だけが来る")
    assert_equal [[1, :html]], scan("raw(html)  # 確認済み:")
  end

  def test_読めないコードは_黙って飛ばさない
    assert_raises(Scan::Unreadable) { scan("def (") }
  end

  private

  def scan(code) = Scan.new(code).findings.map { |finding| [finding.line, finding.kind] }
end
```

`Prism::Visitor` を継ぎ、`visit_call_node` を書くと、メソッドの呼び出しに出会うたびに呼ばれます。合格したら、自分のアプリの `app` を全部調べてください。

**使い方のまとめ**

```ruby
require "prism"

class CallLister < Prism::Visitor
  def visit_call_node(node)
    first = node.arguments&.arguments&.first
    puts "#{node.location.start_line} 行目 #{node.name} #{first.class}"
    super   # 引数の中や、つながった前の呼び出しも見る
  end
end

result = Prism.parse('Task.where("id = #{id}")')
result.failure?   # 読めないコードなら true。理由は result.errors
result.value.accept(CallLister.new)
```

```text
1 行目 where Prism::InterpolatedStringNode
1 行目 id NilClass
```

- `node.receiver`：`.` の前にあるもの。なければ `nil`。`Task` のような定数なら `Prism::ConstantReadNode`
- `node.slice`：その部分の、元のコード
- `first.parts`：`"…#{…}…"` の中身を分けたもの。`#{ }` の部分は `Prism::EmbeddedStatementsNode` で、`part.statements.body` に中の式が並ぶ
- `visit_interpolated_x_string_node`：`` `ls #{dir}` `` のような書き方に出会うと呼ばれる
- `result.comments`：コメントの一覧。`comment.slice` は文、`comment.location.start_line` は行の番号

---

[前へ：第41章 守りの仕組み](ch41-defenses.md) ｜ [目次](../README.md) ｜ [次へ：第8部 総合演習](capstone.md)
