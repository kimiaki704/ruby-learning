# 第 47 章　性能計測：推測せず、測る

## この章のゴール

- 「遅い」を、平均ではなく p95 で言える
- 自分のアプリに負荷をかけ、どこで頭打ちになるかを見つけられる
- 遅い所を、外から内へ順に絞り込める
- プロファイラの結果を読み、直す場所を 1 つに決められる
- 必要なプロセス、スレッド、接続の数を見積もれる

## iOS の視点

Instruments の Time Profiler を開き、いちばん重い関数から順に見ていったことがあると思います。サーバーでも、することは同じです。

違うのは、**同時に大勢が使う**ことです。1 人で開いて 0.1 秒でも、10 人が同時に開くと 1 秒になることがあります。そして、遅い 1 件が、ほかの人を待たせます。

## 平均は、うそをつく

100 件のうち、95 件が 0.05 秒、5 件が 3 秒かかったとします。平均は 0.2 秒です。よさそうに見えます。でも、**20 回に 1 回、3 秒待たされています。** 1 つの画面で API を 10 回呼ぶアプリなら、4 割の人が、どこかで 3 秒に当たります。

そこで、小さい順に並べて、割合の位置で見ます。

| 数字 | 意味 |
| --- | --- |
| p50（中央値） | 半分の人は、これより速い。ふだんの速さ |
| p95 | 20 回のうち 19 回は、これより速い。目標に使う |
| p99 | 100 回に 1 回の、ひどいとき。よく使う人ほど当たる |

**動かせる図**：[平均と p95](https://kimiaki704.github.io/ruby-learning/part09/ch47-performance.html#ch47-pct)

目標は、先に決めます。「一覧の画面は、p95 で 300 ミリ秒以下」のように、**画面・割合・数字**の 3 つをそろえます。決めておかないと、いつまでも直し続けてしまいます。

ブラウザの側には、Google が決めた目安もあります。いちばん大きな部分が出るまで（LCP）が 2.5 秒、押してから反応するまで（INP）が 0.2 秒以内。どちらも、4 人のうち 3 人がこの中に入ることが「良好」の条件です。

## 負荷をかける

**約束：負荷をかけてよいのは、自分が動かしているものだけです。** よそのサイトにすれば、攻撃と同じです。

### 本番に近づける

開発用の設定で測っても、意味がありません。ファイルを読み直したり、くわしいログを書いたりしているからです。

- 本番の設定で動かす（`RAILS_ENV=production`）
- 本番くらいの量のデータを入れる。10 件では、何でも速い
- 温めてから測る。はじめの数回は、読み込みの時間が混ざる
- できれば、別の機械から送る。同じ機械だと、送る側と取り合いになる

道具は、よく使われている k6 にします。`mise use k6@2.4.0` で、このプロジェクトだけに入ります。

```javascript
// ch47/tasks.js　タスクの一覧の API に、負荷をかける
import http from "k6/http";
import { check } from "k6";

export const options = {
  vus: Number(__ENV.USERS || 10),
  duration: "20s",
  thresholds: {
    http_req_duration: ["p(95)<100"], // ミリ秒。満たさなければ、失敗で終わる
    http_req_failed: ["rate<0.01"],
  },
  summaryTrendStats: ["med", "p(95)", "p(99)", "max"],
};

export default function () {
  const response = http.get(__ENV.URL, {
    // 2 つ目は、手前の nginx が付けるヘッダーの代わり。ないと HTTPS へ移される
    headers: { Authorization: `Bearer ${__ENV.TOKEN}`, "X-Forwarded-Proto": "https" },
  });
  check(response, { "200 が返る": (r) => r.status === 200 });
}
```

```text
$ k6 run -e URL=http://localhost:3000/api/v1/projects/2/tasks -e TOKEN=… ch47/tasks.js
  http_req_duration..: med=272.84ms p(95)=335.84ms p(99)=379.79ms max=440.93ms
  http_reqs..........: 728    35.904196/s
```

10 万件のプロジェクトで、10 人が同時に、返事が来るたびに次を送りました。1 秒に 36 件しか返せていません。

## 絞り込む

![どの画面か、何に時間を使っているか、どの SQL・どの行か。1 つ直したら測り直す](../images/ch47-1.png)

### 1 つ目：何に時間を使っているか

Rails のログは、終わりの 1 行に内訳を書いています。

```text
Completed 200 OK in 33ms (Views: 1.0ms | ActiveRecord: 22.9ms (8 queries, 0 cached) | GC: 0.7ms)
```

33 ミリ秒のうち、23 ミリ秒が SQL です。8 回の中のどれでしょう。`EXPLAIN ANALYZE` で見ると、最初の 20 件を出すために、10 万件を全部並べ替えていました（第 21 章）。並び順と同じインデックスを足します。

```ruby
add_index :tasks, "project_id, coalesce(due_on, 'infinity'::date), id",
  name: "index_tasks_for_api", algorithm: :concurrently
```

SQL の合計は、23 ミリ秒から 4 ミリ秒になりました。

### 2 つ目：次に遅い所

測り直します。ここからが大切です。

|  | 1 人 | 10 人 |
| --- | --- | --- |
| 直す前 | p50 33 ミリ秒 | p95 336 ミリ秒、1 秒に 36 件 |
| インデックスのあと | p50 13 ミリ秒 | p95 196 ミリ秒、1 秒に 64 件 |

SQL は 5 分の 1 になったのに、全体は 2 倍くらいです。残りは、Ruby が使っているからです。あとで紹介する `stackprof` で見ると、時間は何百ものメソッドに薄く散らばっていました。**目立つ山がなくなったら、直す段階は終わりです。** ここから先は、台数で増やします。

### メモリーも見る

10 万件の CSV の書き出しは、もっとひどい状態でした。

```text
Completed 200 OK in 13159ms (Views: 0.2ms | ActiveRecord: 748.5ms (7 queries, 0 cached) | GC: 3424.2ms)
```

SQL は 0.7 秒です。残りの 12 秒は、Ruby が使っています。しかも `GC`、つまりごみ集めに 3.4 秒。物を作りすぎている印です。測ると、メモリーが 113 MB から 886 MB に増えていました。できるファイルは、5 MB です。

`stackprof` で、中をのぞきます。

```ruby
# Gemfile の development に gem "stackprof", "0.2.28" を足す
profile = StackProf.run(mode: :wall, interval: 1000) { TaskCsvExport.new(tasks).to_s }
StackProf::Report.new(profile).print_text
```

```text
     TOTAL    (pct)     SAMPLES    (pct)     FRAME
      2789  (19.9%)        2789  (19.9%)     (marking)
       661   (4.7%)         661   (4.7%)     (sweeping)
       780   (5.6%)         389   (2.8%)     ActiveModel::LazyAttributeSet#fetch_value
      1645  (11.8%)         267   (1.9%)     ActiveModel::Translation#human_attribute_name
```

`SAMPLES` は、その場所そのものにいた時間。`TOTAL` は、そこから呼んだ先も合わせた時間です。上の 2 つは、ごみ集めです。4 つ目は「終わった」という言葉を調べる処理で、**同じ 3 つの言葉を、10 万回調べていました。**

| したこと | 時間 | いちばん多く使ったメモリー |
| --- | --- | --- |
| 直す前 | 13.5 秒 | 886 MB |
| 状態の名前を、はじめに 1 回だけ調べる | 10.3 秒 | 843 MB |
| モデルを作らず、要る列だけを SQL で受け取る | **2.1 秒** | **200 MB** |

```ruby
# app/models/task_csv_export.rb（一部）
# モデルを作らず、要る列だけを受け取る。状態の名前は、はじめに 1 回だけ調べる
def rows
  names = Task.statuses.keys.to_h { |status| [status, Task.human_attribute_name("status.#{status}")] }
  @tasks.unscope(:includes).left_joins(:assignee, :labels).group("tasks.id", "users.name").pluck(COLUMNS)
    .map { |title, due_on, assignee, status, labels| [title, due_on&.iso8601, assignee, names[status], labels] }
end
```

できたファイルは、1 バイトも変わっていません。**速くしたあとは、答えが同じことを必ず確かめます。**

2 秒かかる仕事を、画面で待たせてよいかは別の話です。もっと大きくなるなら、第 45 章のジョブに任せます。

## どこで頭打ちになるか

インデックスを足したあとの API に、同時に使う人を増やしながら測りました。プロセスは 1 つ、スレッドは 3 本です。

| 同時に使う人 | 1 秒の件数 | p50 | p95 |
| --- | --- | --- | --- |
| 1 | 75 | 13 ミリ秒 | 15 ミリ秒 |
| 2 | 69 | 29 ミリ秒 | 33 ミリ秒 |
| 4 | 71 | 55 ミリ秒 | 74 ミリ秒 |
| 8 | 66 | 120 ミリ秒 | 142 ミリ秒 |
| 32 | 67 | 474 ミリ秒 | 533 ミリ秒 |

1 人のときに、もう上限に届いていました。人を増やしても、件数は増えず、**待つ時間だけが、人数に比例して延びます。** 行列ができているのです。

スレッドを 3 本にしても増えないのは、Ruby のコードは、1 つのプロセスの中で同時に 1 本しか動かないからです（第 14 章の GVL）。スレッドが役に立つのは、データベースや外の返事を待っているあいだだけです。

プロセスを 2 つにすると、10 人で 1 秒に 172 件、p95 は 79 ミリ秒になりました。

### 数を見積もる

> 同時に処理している数 ＝ 1 秒に来る件数 × 1 件にかかる秒数

1 秒に 50 件来て、1 件に 0.12 秒かかるなら、いつも 6 件が動いています。スレッドは、合わせて 6 本より多く要ります。

- **プロセスの数**：CPU のコアの数まで。Ruby の計算が多いほど、ここが効く
- **スレッドの数**：待ち時間が多いほど増やせる。Rails の初期値は 3
- **データベースの接続**：プロセス × スレッド。ワーカーの分も足す。PostgreSQL の上限（ふつう 100）を超えないようにする

それでも、いつも上限の近くで動かしてはいけません。混み具合が 8 割を超えると、待ち時間は急に延びます。**ふだんは半分くらい**に抑えておくと、急に人が来ても耐えられます。

Ruby には、動かしながら速い形に作り替える YJIT という仕組みもあります。Rails は、本番で自動で使います。

### データベースが先に苦しくなったら

アプリのサーバーは、台数を増やせば楽になります。データベースは、ふつう 1 つなので、先に限界が来ます。次の順に試します。

1. **遅い SQL を直す**（第 21 章）。たいていは、これで足りる
2. **同じ答えを、置いておく**（第 46 章）
3. **機械を大きくする。** お金で済むなら、いちばん安全
4. **読むだけの写し（レプリカ）を足す。** 写しには少し遅れて届くので、書いた直後に読むと、古い答えが返ることがある
5. **表を、いくつものデータベースに分ける（シャーディング）。** 表をつなぐことも、まとめて取り消すことも難しくなる。最後の手段

## 測るときの落とし穴

- **1 回だけ測る。** ばらつきが分からない。何度か測って、真ん中を取る
- **一度に 2 つ直す。** どちらが効いたか、分からなくなる
- **効かなかったものを残す。** 複雑になっただけ。元に戻す
- **キャッシュに当たった数字だけを見る。** 当たらなかったときの p99 が、利用者の記憶に残る
- **速くする必要のないものを速くする。** 1 日に 1 回の仕事が 5 秒でも、誰も困らない

## まとめ

- 平均ではなく、p95 で話す。画面・割合・数字で目標を決める
- 本番の設定と、本番くらいのデータで測る
- ログの内訳、`EXPLAIN`、プロファイラの順に、外から絞り込む
- 1 つ直して、測り直す。答えが同じことも確かめる
- 人を増やして件数が増えなくなった所が、いまの限界

## 演習課題

### 47-1 ★ 数字を読む

20 回測った時間（ミリ秒）です。平均、p50、p95 を出してください。

```text
42 38 45 41 39 40 44 43 2100 41 40 39 46 42 38 41 1900 40 43 41
```

1. どの数字を、チームに伝えますか
2. 1 つの画面で、この API を 5 回呼びます。遅い返事に 1 回も当たらない人は、何割ですか

### 47-2 ★ 見積もる

1. いちばん混む時間に、1 秒に 40 件来ます。1 件は 0.15 秒で、そのうち 0.1 秒は返事を待っています。スレッドは、全部で何本以上要りますか。CPU は、何コア分動きますか
2. Web のサーバーが 4 台、それぞれ 2 プロセス × 5 スレッドです。ワーカーは 2 台で、それぞれ 10 本の接続を使います。PostgreSQL の上限が 100 のとき、Web を何台まで増やせますか
3. p95 が 80 ミリ秒の API を、10 人が休みなく使います。1 秒に、およそ何件返せますか

### 47-3 ★★ 負荷をかける道具

k6 の中身を、小さく作ってください。

```ruby
# ch47/load_tester_test.rb
require "minitest/autorun"
require "puma"
require "puma/server"
require_relative "load_tester"

class LoadTesterTest < Minitest::Test
  def setup
    @busy = 0
    @most = 0
    @lock = Mutex.new
    @status = 200
    @server = Puma::Server.new(method(:app), nil, min_threads: 4, max_threads: 4)
    @server.add_tcp_listener("127.0.0.1", 0)
    @server.run
    @tester = LoadTester.new("http://127.0.0.1:#{@server.connected_ports.first}/?a=1", headers: { "X-From" => "test" })
  end

  def teardown = @server.stop(true)

  def test_割合の数字
    result = LoadTester::Result.new(times: (1..100).to_a.shuffle, errors: 0, seconds: 10)
    assert_equal [50, 95, 99, 100], [50, 95, 99, 100].map { |percent| result.percentile(percent) }
    assert_in_delta 10, result.rate
    assert_equal 7, LoadTester::Result.new(times: [7], errors: 0, seconds: 1).percentile(95)
    assert_nil LoadTester::Result.new(times: [], errors: 3, seconds: 1).percentile(95)
  end

  def test_人数分が_同時に来る
    result = @tester.run(users: 4, seconds: 0.5)
    assert_equal 4, @most
    assert_equal 0, result.errors
    # 1 回 0.02 秒なので、4 人で 1 秒に 200 回が上限
    assert_includes 120..200, result.rate
    assert_includes 0.02..0.04, result.percentile(50)
  end

  def test_失敗は_時間に混ぜず_別に数える
    @status = 503
    result = @tester.run(users: 1, seconds: 0.1)
    assert_empty result.times
    assert_operator result.errors, :>, 2
  end

  def test_つながらない相手でも_落ちない
    @server.stop(true)
    result = @tester.run(users: 2, seconds: 0.1)
    assert_equal [[], 2], [result.times, result.errors]
  end

  private

  def app(env)
    return [400, {}, []] unless env["HTTP_X_FROM"] == "test" && env["QUERY_STRING"] == "a=1"

    @lock.synchronize { @most = [@most, @busy += 1].max }
    sleep 0.02
    [@status, { "content-type" => "text/plain" }, ["ok"]]
  ensure
    @lock.synchronize { @busy -= 1 }
  end
end
```

合格したら、自分のアプリに 1、2、4、8、16、32 人で負荷をかけ、頭打ちになる所を見つけます。

**使い方のまとめ**

- `EOFError`：返事の途中で、接続が切れたときの例外

### 47-4 ★★ 遅い報告を直す

動きは正しいのに、遅い `WeeklyReport` です。1,000 件のタスクで、SQL を 1,003 回流します。

```ruby
# app/models/weekly_report.rb
# 1 週間の報告。人ごとに、終わらせた数、残っている数、いちばん長く過ぎているタスクを出す
class WeeklyReport
  Row = Data.define(:name, :done, :remaining, :oldest_overdue)

  def initialize(project, today: Date.current)
    @project = project
    @today = today
  end

  def rows
    @project.members.sort_by(&:name).map do |member|
      mine = @project.tasks.to_a.select { |task| task.assignee == member }
      overdue = mine.select { |task| !task.done? && task.due_on && task.due_on < @today }
      Row.new(
        name: member.name,
        done: mine.count { |task| task.done? && this_week.cover?(task.completed_at) },
        remaining: mine.count { |task| !task.done? },
        oldest_overdue: overdue.min_by { |task| [task.due_on, task.id] }&.title
      )
    end
  end

  private

  # 月曜の始まりから、today が終わるまで
  def this_week = @today.beginning_of_week.beginning_of_day...@today.next_day.beginning_of_day
end
```

次のテストに通るよう、直してください。1 本目は、はじめから通ります。

```ruby
# test/models/weekly_report_test.rb
require "test_helper"

class WeeklyReportTest < ActiveSupport::TestCase
  setup do
    travel_to Time.zone.local(2026, 12, 30, 12)  # 水曜日
    @trip = Project.create!(name: "旅行")
    %i[yamada sato suzuki].each { |person| @trip.memberships.create!(user: users(person), role: :member) }
    add "先週の終わりに済んだ", :yamada, done_at: Time.zone.local(2026, 12, 27, 23, 59)
    add "今週の始まりに済んだ", :yamada, done_at: Time.zone.local(2026, 12, 28, 0, 0)
    add "きのうまで", :yamada, due_on: "2026-12-29"
    add "もっと前まで", :yamada, due_on: "2026-12-01"
    add "同じ日。あとに作った", :yamada, due_on: "2026-12-01"
    add "今日まで", :sato, due_on: "2026-12-30"
    add "担当なし", nil, due_on: "2026-12-01"
    projects(:work).tasks.create!(title: "よそのプロジェクト", assignee: users(:sato), due_on: "2026-12-01")
  end

  test "人ごとの数と、いちばん長く過ぎているタスク" do
    assert_equal [["佐藤", 0, 1, nil], ["山田", 1, 3, "もっと前まで"], ["鈴木", 0, 0, nil]], report.rows.map(&:deconstruct)
  end

  test "タスクが増えても、問い合わせは 3 回まで。1 件もメモリーに読み込まない" do
    20.times { |number| add "増えた #{number}", :sato }
    weekly = report
    queries, tasks = measure { weekly.rows }
    assert_operator queries, :<=, 3
    assert_equal 0, tasks
  end

  private

  def report = WeeklyReport.new(Project.find(@trip.id))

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

  def add(title, person, due_on: nil, done_at: nil)
    task = @trip.tasks.create!(title: title, assignee: person && users(person), due_on: due_on)
    task.update_columns(status: "done", completed_at: done_at) if done_at
  end
end
```

### 47-5 ★★ 遅いリクエストを書き残す

本番では、遅くなった瞬間に見ていることはできません。0.5 秒を超えたリクエストだけ、内訳を 1 行で残してください。

```ruby
# test/integration/slow_request_test.rb
require "test_helper"

class SlowRequestTest < ActionDispatch::IntegrationTest
  setup do
    @output = StringIO.new
    @logger = Logger.new(@output)
    Rails.logger.broadcast_to(@logger)
    sign_in_as users(:yamada)
  end

  teardown { Rails.logger.stop_broadcasting_to(@logger) }

  test "遅いリクエストだけ、内訳を 1 行で残す" do
    get project_url(projects(:home), q: "himitsu")
    assert_empty slow_lines

    slowly { get project_url(projects(:home), q: "himitsu") }
    line = slow_lines.sole
    assert_match %r{SLOW \d+ms GET /projects/\d+ ProjectsController#show 200 db=\d+ms\(\d+\) view=\d+ms gc=\d+ms objects=\d+$}, line
    assert_not_includes line, "himitsu"
    assert_operator line[/db=\d+ms\((\d+)\)/, 1].to_i, :>, 3
  end

  test "途中で落ちたリクエストも、1 行にできる" do
    payload = { method: "GET", path: "/a?token=himitsu", controller: "AController", action: "show", exception: ["RuntimeError", "だめ"] }
    event = ActiveSupport::Notifications::Event.new("process_action.action_controller", 0, 0.8, "id", payload)
    assert_equal "SLOW 800ms GET /a AController#show error db=0ms(0) view=0ms gc=0ms objects=0", SlowRequest.new(event).to_s
  end

  private

  def slow_lines = @output.string.lines(chomp: true).grep(/SLOW/)

  # 0.6 秒かかる部品をはさむ
  def slowly
    waiting = -> { sleep 0.6 }
    ApplicationController.before_action(waiting)
    yield
  ensure
    ApplicationController.skip_before_action(waiting)
  end
end
```

Rails は、コントローラが終わるたびに `process_action.action_controller` という知らせを出しています。

**使い方のまとめ**

```ruby
name = "process_action.action_controller"
ActiveSupport::Notifications.subscribe(name) do |event|
  event.duration                  # かかった時間（ミリ秒）
  event.payload[:path]            # :method や :status などもある
  event.payload[:db_runtime]      # SQL にかかった時間
  event.payload[:view_runtime]    # 画面の組み立てにかかった時間
  event.payload[:queries_count]   # SQL の数
  event.gc_time                   # メモリーの掃除にかかった時間
  event.allocations               # 作ったオブジェクトの数
end
```

### 47-6 ★★★ 小さなプロファイラ

1 ミリ秒ごとに「いま、どこを動かしているか」を書き留めるだけで、プロファイラは作れます。

```ruby
# ch47/tiny_profiler_test.rb
require "minitest/autorun"
require_relative "tiny_profiler"

class TinyProfilerTest < Minitest::Test
  def test_長くいた所ほど_割合が大きい
    report = TinyProfiler.run { work }
    assert_operator report.samples.size, :>, 100
    assert_in_delta 0.75, total(report, "heavy"), 0.15
    assert_in_delta 0.25, total(report, "light"), 0.15
    assert_operator total(report, "work"), :>, 0.95
  end

  def test_自分の時間と_呼んだ先の時間を分ける
    report = TinyProfiler.run { work }
    own = report.self_share.find { |name, _| name.end_with?("work") }&.last.to_f
    assert_operator own, :<, 0.05
    assert_in_delta 1.0, report.self_share.values.sum, 0.001
  end

  def test_仕事の答えは_そのまま返る
    assert_equal 42, TinyProfiler.run { 42 }.value
  end

  def test_途中で例外が出ても_あとに何も残さない
    before = trap("PROF", "IGNORE")
    trap("PROF", before)
    assert_raises(RuntimeError) { TinyProfiler.run { raise "失敗" } }
    assert_equal before, trap("PROF", before || "DEFAULT")
    assert_raises(Errno::ECHILD) { Process.waitpid }
  end

  private

  def work
    heavy
    light
  end

  def heavy = burn(0.3)
  def light = burn(0.1)

  # 眠るのではなく、計算し続ける
  def burn(seconds)
    finish = Process.clock_gettime(Process::CLOCK_MONOTONIC) + seconds
    count = 0
    count += Math.sqrt(count).to_i & 1 while Process.clock_gettime(Process::CLOCK_MONOTONIC) < finish
    count
  end

  def total(report, name) = report.total_share.find { |label, _| label.end_with?(name) }&.last.to_f
end
```

`trap` と、別のプロセスから送るシグナルを使います。中のスレッドで測ると、なぜうまくいかないのでしょうか。

**使い方のまとめ**

- `caller_locations(0)`：いまいる場所から、呼んだ側へ向かって並んだ配列。それぞれの `label` がメソッドの名前
- `old = trap("PROF") { … }`：合図が来たときにすることを決める。前の決まりが返るので、終わったら `trap("PROF", old || "DEFAULT")` で戻せる
- `fork { … }`：同じ中身の、別のプロセスを作る。`Process.kill("PROF", pid)` で合図を送れる

---

[前へ：第46章 キャッシュ](ch46-caching.md) ｜ [目次](../README.md) ｜ [次へ：第9部 総合演習](capstone.md)
