# 第 30 章　デバッグ：原因にたどり着く手順

## この章のゴール

- エラーの表示から、最初に見る 1 行を選べる
- 直す前に、失敗するテストで再現できる
- `bin/rails console` と `debug` で、動いている中身を調べられる
- ログから、遅い場所と余計な SQL を見つけられる
- よくあるエラーの名前から、原因の見当を付けられる

## iOS の視点

Xcode では、ブレークポイントで止め、`po` で変数を見て、コールスタックをたどりました。Rails にも、同じ道具がそろっています。

違うのは、**本番では止められない**ことです。大勢が使っている最中に、1 人のために処理を止めるわけにはいきません。だから、サーバーではログが何より大切になります。手元ではデバッガー、本番ではログ。両方を使えるようになってください。

## 手順

困ったときほど、思いつきでコードを変えたくなります。急がば回れで、いつもこの順番に進めます。

1. **読む。** エラーの文を、最後まで読む。答えが書いてあることが、いちばん多い
2. **再現する。** 失敗するテストを書く。書けないうちは、まだ分かっていない
3. **狭める。** どこまでは正しく、どこからおかしいかを、半分ずつ絞る
4. **見当を付けて、確かめる。** 「担当者が `nil` のはず」と予想し、値を見る
5. **直す。** テストが通ることを確かめる。同じ間違いが、ほかにないかも探す

## エラーを読む

次のコードは、ときどき 500 になります。

```ruby
# app/models/weekly_report.rb
class WeeklyReport
  def initialize(project)
    @project = project
  end

  def to_s
    @project.tasks.done.map { |task| line(task) }.join("\n")
  end

  private

  def line(task)
    "#{task.title}（#{task.assignee.name}）"
  end
end
```

報告を受けたら、まずテストで再現します。「ときどき」の条件が、ここではっきりします。

```ruby
# test/integration/report_test.rb
require "test_helper"

class ReportTest < ActionDispatch::IntegrationTest
  test "担当のいないタスクがあっても動く" do
    projects(:work).tasks.create!(title: "机を片づける", status: :done)
    get "/projects/#{projects(:work).id}/report"
    assert_equal "週報を書く（佐藤）\n机を片づける（担当なし）", response.body
  end
end
```

```text
Error:
ReportTest#test_担当のいないタスクがあっても動く:
NoMethodError: undefined method 'name' for nil
    app/models/weekly_report.rb:13:in 'WeeklyReport#line'
    app/models/weekly_report.rb:7:in 'block in WeeklyReport#to_s'
    app/models/weekly_report.rb:7:in 'Array#map'
    app/models/weekly_report.rb:7:in 'WeeklyReport#to_s'
    app/controllers/reports_controller.rb:4:in 'ReportsController#show'
    test/integration/report_test.rb:6:in 'block in <class:ReportTest>'
```

読む順番は、次のとおりです。

1. **例外の名前と文。** `nil` に対して `name` を呼んだ
2. **いちばん上の行。** `weekly_report.rb` の 13 行目で起きた
3. **下へたどる。** どこから呼ばれたか

13 行目には `task.assignee.name` があります。担当者のいないタスクで `nil` になった、と見当が付きます。

バックトレースには、Rails の中のファイルも何十行と並びます。先に、`app/` で始まる行を探してください。ほとんどの場合、原因は自分のコードにあります。`Caused by:` があれば、そちらがもともとの原因です。

### よくあるエラー

| エラー | まず疑うこと |
| --- | --- |
| `NoMethodError … for nil` | 見つからなかった、関連が空、変数名の間違い |
| `NameError: uninitialized constant` | ファイルの名前とクラスの名前がずれている |
| `ActiveRecord::RecordNotFound` | その番号がない。ほかの人のデータを見ようとしていないか |
| `ActiveRecord::RecordInvalid` | 検証に失敗。文に理由が書いてある |
| `ActiveRecord::NotNullViolation` など | 検証をすり抜けて、制約が断った |
| `ActiveRecord::PendingMigrationError` | `bin/rails db:migrate` を実行していない |
| `ActionController::ParameterMissing` | 送られてきた形が違う |
| `ActionController::InvalidAuthenticityToken` | CSRF の合い言葉がない、古い |
| `ActionView::MissingTemplate` | ビューの場所か名前が違う |
| `ArgumentError: wrong number of arguments` | 呼び出しと定義の引数がずれている |

## 値を見る

### コンソール

```text
$ bin/rails console
>> project = Project.find(1)
>> puts WeeklyReport.new(project)          # 疑わしい部分だけを動かす
>> project.tasks.done.where(assignee: nil).count
=> 1
>> reload!                                 # コードを直したら読み直す
>> project.method(:progress).source_location
=> ["…/app/models/project.rb", 21]
>> helper.dom_id(project)                  # ヘルパーを試す
>> app.get "/projects/1"                   # リクエストを送る
```

`source_location` は、そのメソッドがどこで定義されたかを教えてくれます。gem の中でも調べられます。読めばたいてい分かるので、怖がらずに開いてください。

### 止める

コードに `debugger` と書くと、そこで止まります。`bin/dev` のターミナルが、デバッガーの入力待ちになります。

```ruby
def line(task)
  debugger
  "#{task.title}（#{task.assignee.name}）"
end
```

```text
[8, 16] in app/models/weekly_report.rb
    12|   def line(task)
=>  13|     debugger
    14|     "#{task.title}（#{task.assignee.name}）"
(rdbg) info
%self = #<WeeklyReport @project=#<Project id: 1, ...>
task = #<Task id: 7, title: "机を片づける", ...>
@project = #<Project id: 1, name: "仕事", ...>
(rdbg) p task.assignee
=> nil
(rdbg) up
=>#1  block in WeeklyReport#to_s at app/models/weekly_report.rb:7
(rdbg) p @project.tasks.done.where(assignee: nil).count
=> 1
(rdbg) continue
```

| コマンド | すること |
| --- | --- |
| `info` | いまの変数を全部見る |
| `p 式` | 式を計算して見る |
| `next`、`step`、`finish` | 次の行へ、メソッドの中へ、戻るまで |
| `bt`、`up`、`down` | 呼び出しの列を見る、移動する |
| `break ファイル:行` | 別の場所にも止める印を付ける |
| `catch 例外の名前` | その例外が起きた瞬間に止まる |
| `continue` | 続ける |

`debugger` を消し忘れると、テストも本番も、そこで止まります。コミットの前に `git diff` を読む習慣を付けてください。

## ログを読む

開発用のログには、1 リクエストの全部が残っています。

```text
Started GET "/projects/1/report" for 127.0.0.1 at 2026-12-26 11:56:32 +0900
Processing by ReportsController#show as HTML
  Parameters: {"project_id" => "1"}
  Project Load (0.5ms)  SELECT "projects".* FROM "projects" WHERE "projects"."id" = 1 LIMIT 1
  ↳ app/controllers/reports_controller.rb:3:in 'ReportsController#show'
  Task Load (0.4ms)  SELECT "tasks".* FROM "tasks" WHERE "tasks"."project_id" = 1 AND …
  ↳ app/models/weekly_report.rb:7:in 'Array#map'
Completed 500 Internal Server Error in 43ms (ActiveRecord: 16.2ms (2 queries, 0 cached) | GC: 0.0ms)
```

- `↳` の行は、その SQL を出したコードの場所。余計な問い合わせを消すときの手がかりになる
- `2 queries` の数が、表示する件数と一緒に増えるなら、N+1 を疑う
- `Parameters` で、本当に届いた値を確かめる。思い込みの多くは、ここで崩れる

自分で書き足すこともできます。

```ruby
Rails.logger.info("report.created project=#{project.id} tasks=#{count}")
# ブロックで渡すと、出さない設定のときは計算もしない
Rails.logger.debug { "重い計算: #{heavy_inspect}" }
```

個人情報や合い言葉は書きません。`config/initializers/filter_parameter_logging.rb` は、`Parameters` の中だけを隠します。自分で書いた文までは守ってくれません。

## 隠さない

エラーが出ると、つい次のように書きたくなります。

```ruby
def line(task)
  "#{task.title}（#{task.assignee.name}）"
rescue
  ""                          # やってはいけない
end
```

500 は消えます。しかし、タスクが 1 件、理由も告げずに報告書から消えます。気づくのは、数か月後です。

- `rescue` には、予想している例外の名前を必ず書く
- 続けてよいなら、`Rails.error.handle` で記録してから続ける
- 続けてはいけないなら、そのまま失敗させる。早く大きな音で壊れるほうが、直しやすい

```ruby
Rails.error.handle(Net::OpenTimeout, fallback: -> { [] }) { Weather.fetch }
```

`Rails.error` に渡ったエラーは、第 51 章でつなぐ見張りの仕組みに届きます。

## 分からないとき

- **半分ずつ戻す。** 前は動いていたなら、`git bisect` が、壊したコミットを自動で探す
- **小さくする。** 関係のないものを取り除き、10 行で再現できる形にする。その途中で、たいてい気づく
- **説明する。** 誰かに、あるいは机の上の人形に、順を追って話す。「ここで当然こうなる」と言った場所が怪しい
- **休む。** 30 分進まなければ、席を立つ

人に聞くときは、したこと、期待したこと、実際に起きたこと、試したことを並べます。エラーの文は、要約せずに全部を貼ります。

## まとめ

- 文を読む、テストで再現する、狭める、確かめる、直す
- バックトレースは、上から。`app/` で始まる行を探す
- 手元では `debugger` とコンソール、本番ではログ
- `rescue` で隠さない。記録するか、失敗させる
- 直したあとのテストは、同じ不具合を二度と通さないために残す

## 演習課題

### 30-1 ★ 見当を付ける

次の報告を受けました。最初に見る場所と、疑う原因を答えてください。

1. `ActionView::Template::Error: undefined method 'strftime' for nil` が、一部のページだけで起きる
2. 保存ボタンを押しても、何も変わらない。エラーも出ない
3. 手元では動くのに、本番では `uninitialized constant PDFExporter`
4. テストが 10 回に 1 回だけ失敗する
5. 一覧の表示に 4 秒かかる。ログには `Views: 3900ms | ActiveRecord: 210.0ms (302 queries, …)`

### 30-2 ★ 直す

本文の `WeeklyReport` を直し、テストに合格させてください。N+1 も、一緒に直します。

### 30-3 ★★ デバッガーで追う

`TasksController#update` に `debugger` を置き、画面からタイトルを空にして保存してください。次の値を調べます。

1. `params[:task]` のクラス。Hash と、どう違いますか
2. `@task.update(task_params)` の前と後の、`@task.title` と `@task.title_was`
3. `bt` に出る列で、`app/` より下に、第 15 章のミドルウェアの仲間がいくつ見つかりますか

### 30-4 ★★ 5 つの不具合

次のコードには、どのメソッドにも 1 つ以上の誤りがあります。テストを動かし、1 つずつ直してください。直す前に、予想を書いておくと力が付きます。

```ruby
# app/models/bug_hunt.rb
# 直すためのコード。どのメソッドにも、1 つ以上の誤りがある
module BugHunt
  # ① 次に取りかかるタスク（終わっていないもののうち、締め切りがいちばん近い）
  def self.next_task(project)
    project.tasks.not_done.order(:due_on).last
  end

  # ② 担当者ごとの件数。{"山田" => 2, "担当なし" => 1}
  def self.count_by_assignee(tasks)
    tasks.group_by(&:assignee).to_h { |user, list| [user.name, list.size] }
  end

  # ③ 終わっていないタスクの締め切りを、まとめて延ばす。延ばした件数を返す
  def self.postpone(project, days)
    project.tasks.each { |task| task.due_on += days; task.save }.size
  end

  # ④ 名前の一部で探す
  def self.search(project, word)
    project.tasks.where("title LIKE '%#{word}%' OR notes LIKE '%#{word}%'")
  end

  # ⑤ 完了率。小数第 1 位まで
  def self.done_rate(project)
    (project.tasks.done.count / project.tasks.count * 100).round(1)
  end
end
```

```ruby
# test/models/bug_hunt_test.rb
require "test_helper"

class BugHuntTest < ActiveSupport::TestCase
  setup do
    @project = projects(:home)
    @later = @project.tasks.create!(title: "掃除", notes: "50% オフの洗剤")
  end

  test "① 締め切りがいちばん近いもの" do
    assert_equal tasks(:bill), BugHunt.next_task(@project)
  end

  test "② 担当のいないものも数え、問い合わせは 2 回まで" do
    tasks(:bill).update!(assignee: users(:sato))
    assert_queries_count(2) do
      assert_equal({ "山田" => 1, "佐藤" => 1, "担当なし" => 1 }, BugHunt.count_by_assignee(@project.tasks))
    end
  end

  test "③ 締め切りのないもの、終わったものは変えない" do
    tasks(:bill).done!
    assert_equal 1, BugHunt.postpone(@project, 7)
    assert_equal Date.current + 8, tasks(:milk).reload.due_on
    assert_equal [Date.current - 1, nil], [tasks(:bill).reload.due_on, @later.reload.due_on]
  end

  test "④ 記号も文字として探し、ほかのプロジェクトは出さない" do
    assert_equal [@later], BugHunt.search(@project, "50%")
    assert_empty BugHunt.search(@project, "5%オフ")
    assert_empty BugHunt.search(@project, "' OR 1=1 --")
    assert_empty BugHunt.search(@project, "週報")
  end

  test "⑤ 割り切れなくても、0 件でも" do
    tasks(:milk).done!
    assert_equal 33.3, BugHunt.done_rate(@project)
    assert_equal 0.0, BugHunt.done_rate(Project.create!(name: "空"))
  end
end
```

### 30-5 ★★ ログをまとめる

開発用のログから、アクションごとの回数・平均時間・SQL の最大数・エラーの数をまとめる道具を書いてください。第 2 部の総合演習と、同じ種類の仕事です。

```ruby
# test/lib/log_report_test.rb
require "test_helper"

class LogReportTest < ActiveSupport::TestCase
  LOG = <<~TEXT
    Started GET "/" for 127.0.0.1 at 2026-12-26 09:00:00 +0900
    Processing by ProjectsController#index as HTML
      Project Load (0.5ms)  SELECT "projects".* FROM "projects"
    Completed 200 OK in 20ms (Views: 9.1ms | ActiveRecord: 0.5ms (1 query, 0 cached) | GC: 0.0ms)

    Started GET "/projects/1" for 127.0.0.1 at 2026-12-26 09:00:05 +0900
    Processing by ProjectsController#show as HTML
    Completed 200 OK in 90ms (Views: 60.0ms | ActiveRecord: 12.0ms (52 queries, 3 cached) | GC: 0.2ms)
    Started GET "/projects/2" for 127.0.0.1 at 2026-12-26 09:00:09 +0900
    Processing by ProjectsController#show as HTML
    Completed 500 Internal Server Error in 30ms (ActiveRecord: 1.0ms (3 queries, 0 cached) | GC: 0.0ms)
    Started POST "/tasks" for 127.0.0.1 at 2026-12-26 09:01:00 +0900
    Processing by TasksController#create as HTML
    Completed 400 Bad Request in 4ms (GC: 0.0ms)
  TEXT

  test "アクションごとに、遅い順にまとめる" do
    rows = LogReport.new(LOG.lines).rows
    assert_equal ["ProjectsController#show", "ProjectsController#index", "TasksController#create"], rows.map(&:action)
    assert_equal [2, 60, 52, 1], rows.first.to_h.values_at(:count, :average_ms, :max_queries, :errors)
    assert_equal [1, 4, 0, 0], rows.last.to_h.values_at(:count, :average_ms, :max_queries, :errors)
  end
end
```

**使い方のまとめ**

- `"200 OK in 90ms".match(/(\d+) OK in (\d+)ms/).captures` → `["200", "90"]`：`( )` に入った文字の配列
- `[[200, 20], [500, 30]].transpose` → `[[200, 500], [20, 30]]`：行と列を入れかえる

### 30-6 ★★★ 朝だけ合わない

次の画面について、「朝に見ると 0 件なのに、昼に見ると直っている」という報告が来ました。手元では、何度試しても再現しません。

```ruby
# app/models/today_summary.rb
class TodaySummary
  def message = "今日は #{created_count} 件のタスクが増えました"

  def created_count
    Task.where("created_at::date = ?", Date.current).count
  end
end
```

1. 再現するテストを書いてください。答えのテストは、解答のページにあります
2. 原因を、第 20 章で学んだことを使って説明してください
3. 直してください。索引が使える形にすること

**使い方のまとめ**

- `Time.zone.local(2026, 12, 26, 8, 0).all_day`：その日の 0 時から、終わりまでの範囲。`Time.zone` の時刻で考える

---

[前へ：第29章 設計](ch29-design.md) ｜ [目次](../README.md) ｜ [次へ：第5部 総合演習](capstone.md)
