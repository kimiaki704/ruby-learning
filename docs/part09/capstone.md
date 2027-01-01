# 第 9 部　総合演習

## 課題：10 万件でも、速くて壊れない

タスク管理アプリに、10 万件のタスクが入ったプロジェクトを作ります。いまのままだと、画面は開きません。測り、直し、**数字で示して**ください。最後に、月曜の朝に届く「1 週間の報告」を足します。

## 仕様

| 項目 | 決まり |
| --- | --- |
| 一覧の画面 | 1 ページに 50 件。「前」「次」で移り、絞り込みと並び順は残る。おかしなページ番号でも落ちない |
| 一覧の速さ | 10 万件のプロジェクトで、画面も API も、同時に 10 人が使って p95 が 200 ミリ秒以下 |
| 1 週間の報告 | `/projects/1/report`。演習 47-4 の `WeeklyReport` を使い、変わるまで数え直さない |
| 報告のメール | 毎週月曜の朝 8 時に、先週の分を、プロジェクトを管理している人へ。同じ週に 2 通は送らない |
| テスト | 全部通る。ブラウザのテストが 3 本以上ある |
| 報告書 | `docs/performance-report.md` に、直す前と後の数字 |

速さの目標は、手元の機械での目安です。届かないときは、自分の機械で「直す前の 10 分の 1」を目標にしてください。

## 準備

```ruby
# script/big_data.rb
# script/big_data.rb　測るためのデータを作る。例: TASKS=1000 bin/rails runner script/big_data.rb
count = Integer(ENV.fetch("TASKS", "1000"))
password = BCrypt::Password.create("hakaru-tame-no-aikotoba", cost: 4)
names = %w[山田 佐藤 鈴木 田中 高橋]
now = Time.current
users = names.each_with_index.map do |name, index|
  User.find_or_create_by!(email: "big#{index}@example.com") { |user| user.assign_attributes(name: name, password_digest: password) }
end
project = Project.create!(name: "#{count} 件の仕事")
Membership.insert_all!(users.each_with_index.map { |user, index| { project_id: project.id, user_id: user.id, role: index.zero? ? "owner" : "member" } })
random = Random.new(1)
labels = %w[買い物 急ぎ 相談 資料].map { |name| Label.find_or_create_by!(name: name) }
(1..count).each_slice(5_000) do |numbers|
  ids = Task.insert_all!(numbers.map do |number|
    done = random.rand < 0.6
    updated = now - random.rand(180.days.to_i)
    { project_id: project.id, title: "仕事 #{number}", status: done ? "done" : "todo", notes: "メモ" * random.rand(20),
      due_on: Date.current + random.rand(-60..60), assignee_id: users.sample(random: random).id,
      completed_at: done ? updated : nil, created_at: updated - 3.days, updated_at: updated }
  end, returning: :id).rows.flatten
  TaskLabel.insert_all!(ids.flat_map { |id| labels.sample(random.rand(3), random: random).map { |label| { task_id: id, label_id: label.id } } })
end
puts "project #{project.id}: #{project.tasks.count} 件"
```

```bash
TASKS=100000 bin/rails runner script/big_data.rb
```

パスワードは、全員同じ、測るためだけのものです。手元の開発用のデータベースにだけ入れてください。

## 進め方

1. 受け入れテストを写し、落ちることを確かめる
2. **直す前の数字を、先に測って書き留める。** 直してからでは、もう測れない
3. いちばん遅いものを 1 つ選び、絞り込んで、直し、測り直す。1 回に 1 つだけ
4. 目標に届いたら、やめる。残りは「これからすること」に書く
5. 報告のメールを作る
6. `script/mutate.rb` を、新しく書いたファイルに向ける。気づかれない変え方が残っていたら、テストを足すか、理由を考える

## 受け入れテスト

```ruby
# test/integration/performance_test.rb
require "test_helper"

class PerformanceTest < ActionDispatch::IntegrationTest
  include ActionMailer::TestHelper

  setup do
    @cache_before = Rails.cache
    Rails.cache = ActiveSupport::Cache::MemoryStore.new
    @home = projects(:home)
    sign_in_as users(:yamada)
  end

  teardown { Rails.cache = @cache_before }

  test "一覧は 50 件ずつ。行き来でき、絞り込みも残る" do
    @home.tasks.destroy_all
    add_tasks 101

    assert_equal [50, 50, 1], [1, 2, 3].map { |page| titles(page: page).size }
    assert_equal 101, [1, 2, 3].flat_map { |page| titles(page: page) }.uniq.size
    get project_url(@home, page: 3)
    assert_dom "a[rel=next]", 0
    assert_dom "a[rel=prev]", 1

    get project_url(@home, q: "仕事", status: "todo")
    get css_select("a[rel=next]").first["href"]
    assert_equal 50, css_select("li[id^=task_]").size
    assert_dom "input[name=q][value=仕事]"

    [0, -1, "abc", 10**20].each do |page|
      get project_url(@home, page: page)
      assert_response :success, page.to_s
    end
  end

  test "50 件から 500 件に増えても、問い合わせの回数も、読み込む数も変わらない" do
    add_tasks 60
    small = measure { get project_url(@home) }
    travel 1.minute
    add_tasks 440
    large = measure { get project_url(@home) }
    assert_equal small, large
    assert_operator large.last, :<=, 51
  end

  test "1 週間の報告は、変わるまで数え直さない" do
    tasks(:milk).update!(due_on: Date.current.yesterday)
    get project_report_url(@home)
    assert_dom "td", "牛乳を買う"
    assert_no_queries_match(/count.*GROUP BY/i) { get project_report_url(@home) }

    travel 1.minute
    tasks(:milk).update!(status: :done)
    get project_report_url(@home)
    assert_dom "td", text: "牛乳を買う", count: 0
  end

  test "月曜の朝、管理している人にだけ、先週の報告が 1 通届く" do
    travel_to Time.zone.local(2026, 12, 28, 8)  # 月曜日
    done "先週の月曜", Time.zone.local(2026, 12, 21, 0, 0)
    done "先週の日曜", Time.zone.local(2026, 12, 27, 23, 59)
    done "その前の週", Time.zone.local(2026, 12, 20, 23, 59)
    done "今朝", Time.zone.local(2026, 12, 28, 7, 0)
    projects(:work).archive!

    mail = capture_emails { 2.times { perform_enqueued_jobs { WeeklyReportsJob.perform_later } } }.sole
    assert_equal [["yamada@example.com"], "「家のこと」の 1 週間"], [mail.to, mail.subject]
    assert_match "・佐藤：終わった 2 件", mail.body.decoded
  end

  private

  def titles(**params)
    get project_url(@home, **params)
    css_select("li[id^=task_] .task-title").map(&:text)
  end

  def add_tasks(count)
    now = Time.current
    Task.insert_all!(Array.new(count) { |number| { project_id: @home.id, title: "仕事 #{number}", created_at: now, updated_at: now } })
    @home.touch  # insert_all は、親の更新時刻を変えない
  end

  def done(title, time)
    @home.tasks.create!(title: title, assignee: users(:sato), status: :done).update_columns(completed_at: time)
  end

  # ブロックのあいだに、流れた SQL の数と、読み込んだタスクの数
  def measure(&)
    queries = tasks = 0
    sql = ->(*, payload) { queries += 1 unless payload[:name].in?(%w[SCHEMA TRANSACTION]) }
    load = ->(*, payload) { tasks += payload[:record_count] if payload[:class_name] == "Task" }
    ActiveSupport::Notifications.subscribed(sql, "sql.active_record") do
      ActiveSupport::Notifications.subscribed(load, "instantiation.active_record", &)
    end
    [queries, tasks]
  end
end
```

### 手で確かめる

- [ ] 10 万件のプロジェクトを開いても、待たされる感じがしない
- [ ] 「次の 50 件」を押すと、絞り込みの欄がそのまま残っている
- [ ] `bin/jobs` を止めたまま CSV を取り込むと、「順番を待っています」のまま。動かすと、画面が変わる
- [ ] `bin/rails dev:cache` でキャッシュを入れても、変えたものがすぐ画面に出る
- [ ] `/rails/mailers` で、報告のメールの見た目を確かめられる
- [ ] テストを 3 回続けて流しても、1 本も落ちない

## 報告書の型

```markdown
# 性能の報告：アプリの名前

## 結論

（どこが、どれだけ速くなったか。3 行まで）

## 測り方

- 機械：
- データ：
- 設定：（本番の設定、プロセスとスレッドの数）
- 道具：

## 結果

| 画面 | 直す前（p50 / p95） | 直した後（p50 / p95） | したこと |
| --- | --- | --- | --- |

## 効かなかったこと

（試したが、数字が動かなかったもの）

## これからすること
```

「効かなかったこと」を書くのは、次の人が同じことを試さないためです。

## 仕上げに試すこと

1. 10 万件の CSV の書き出しを、ジョブに任せる。できたら、画面で受け取れるようにする
2. 一覧の検索を速くする。`LIKE '%牛乳%'` には、ふつうのインデックスが効かない。PostgreSQL の `pg_trgm` を調べ、日本語の 2 文字のことばではどうなるかまで試す
3. `pg_stat_statements` を入れ、1 日使ってから、合計の時間が長い SQL を 5 つ見つける

## 修了チェック

- [ ] よいテストの条件を、1 文で言える（第 43 章）
- [ ] 境目の両側と、組み合わせの表で、確かめる値を選べる（第 43 章）
- [ ] 代役を使う所と、使わない所を分けられる（第 43 章）
- [ ] 落ちた表示を見て、次にどこを見るかを言える（第 44 章）
- [ ] RSpec の `let` と `context` を読める（第 44 章）
- [ ] 2 回動いても困らない仕事を書ける（第 45 章）
- [ ] 失敗を、「やり直す」と「人が見る」に分けられる（第 45 章）
- [ ] キャッシュのキーに入れるものを、もれなく挙げられる（第 46 章）
- [ ] 平均ではなく、p95 を見る理由を言える（第 47 章）
- [ ] 遅い所を、外から内へ順に絞り込める（第 47 章）

これで、手元では、速くて壊れにくいアプリになりました。次の第 10 部では、いよいよ、ほかの人が使える場所へ出します。

---

[前へ：第47章 性能計測](ch47-performance.md) ｜ [目次](../README.md) ｜ [次へ：第9部 解答](answers.md)
