# 第 46 章　キャッシュ：一度した仕事を、使い回す

## この章のゴール

- キャッシュを入れる前に、仕事そのものを減らせないかを考えられる
- ブラウザ、途中の CDN、アプリの 3 か所を使い分けられる
- `Cache-Control` と `ETag` を、相手に合わせて選べる
- キーに「答えを変えるもの」を、もれなく入れられる
- 古いもの、ほかの人のものを見せる事故を防げる

## iOS の視点

`URLCache` や、画像のキャッシュのライブラリを使ったことがあるはずです。「アイコンを変えたのに、古い絵が出続ける」という相談を受け、URL の末尾を変えて直したことはありませんか。

それが、この章の中心にある考えです。**キャッシュを消すのは難しい。名前を変えるのは簡単。**

サーバーで違うのは、**1 つのキャッシュを、大勢で使う**ことです。間違えると、ほかの人の画面が見えます。

## まず、仕事を減らす

1,000 件のタスクがあるプロジェクトの画面を、本番の設定で測りました。

| したこと | 1 回の時間（真ん中の値） |
| --- | --- |
| そのまま | 330 ミリ秒 |
| タスクの行を 1 つずつ、キャッシュに置く | 220 ミリ秒 |
| 一覧を丸ごと、キャッシュに置く | 17 ミリ秒 |
| **50 件ずつ見せる。キャッシュはなし** | **35 ミリ秒** |

行ごとのキャッシュは、思ったほど効きません。1,000 件をデータベースから読む仕事は、そのまま残るからです。

50 件ずつにすれば、キャッシュなしで足ります。画面も使いやすくなり、古いものを見せる心配もありません。**足りないインデックス、N+1、読みすぎ。** 先にこの 3 つを直してから、それでも遅いものにだけキャッシュを使います。

## 3 つの置き場所

![近いほど速く、消しにくい。ブラウザはその人だけ、CDN は全員で使う](../images/ch46-1.png)

### ブラウザと CDN：`Cache-Control`

応答のヘッダーで、「誰が、何秒、置いておいてよいか」を伝えます。

| 書き方 | 意味 | 使う所 |
| --- | --- | --- |
| `public, max-age=31556952` | 誰でも、1 年間 | 名前にハッシュが入ったファイル |
| `public, max-age=0, s-maxage=60` | CDN だけ、60 秒 | 全員に同じ、読まれる回数の多いページ |
| `private, max-age=0, must-revalidate` | その人のブラウザだけ。使う前に、必ず確かめる | ふつうの画面と API（Rails の初期値） |
| `no-store` | どこにも残さない | 再設定の画面、個人の大切な情報 |

**動かせる図**：[キャッシュの置き場所](https://kimiaki704.github.io/ruby-learning/part09/ch46-caching.html#ch46-cache)

CSS や JavaScript の名前には、`app-1c2f3a.css` のように、中身のハッシュが入っています（第 32 章）。中身が変われば名前も変わるので、1 年置いても困りません。

`public` と書いてよいのは、**誰が見ても同じもの**だけです。「山田さん」と書かれた画面を CDN に置かせると、次の人がそれを見ます。2017 年のメルカリの事故は、CDN を入れ替えたら、止めていたつもりの画面が置かれてしまったものでした（[公表された原因の説明](https://engineering.mercari.com/blog/entry/2017-06-22-204500/)）。置かせたくないものには、`private` か `no-store` と**はっきり書く**。これが教訓です。

### 確かめるだけにする：`ETag`

「前と同じなら、送らなくてよい」と伝えるのが `ETag` です（第 5 章）。Rails は、応答の中身からハッシュを作って、自動で付けています。

ただし、減るのは**送る量だけ**です。中身を作ってからでないと、比べられません。作る前に分かるよう、**変わったかどうかだけを、先に調べます。**

```ruby
# app/controllers/api/v1/tasks_controller.rb の index の先頭
return unless stale?(etag: ["tasks/v1", @project, @project.members, request.query_parameters], template: false)
```

`stale?` は、相手の持つものと同じなら 304 を返し、`false` になります。続きは動きません。タスクが 100 件の API で測りました。

|  | 時間 | 送る量 |
| --- | --- | --- |
| 200 | 17.4 ミリ秒 | 27.5 KB |
| 304（中身を作ってから比べる） | 18.2 ミリ秒 | 0 |
| 304（`stale?` で先に調べる） | **3.7 ミリ秒** | 0 |

iOS の `URLSession` は、`ETag` を自動で送り返します。サーバー側を直すだけで、アプリも速くなります。

### アプリの中：`Rails.cache`

```ruby
Rails.cache.fetch("名前", expires_in: 1.hour) { 時間のかかる計算 }
```

あれば返し、なければ計算して、しまってから返します。画面の一部なら、ERB で囲みます。

```erb
<% cache [@tasks, allowed_to?(:edit_tasks, @project), Date.current] do %>
  <ul class="tasks" role="list"><%= render @tasks %></ul>
<% end %>
```

`@tasks` を渡すと、Rails は「件数と、いちばん新しい更新時刻」だけを調べて、キーに入れます。変わっていなければ、1,000 件を読まずに済みます。上の表の 17 ミリ秒が、これです。

## キーに、何を入れるか

キャッシュの間違いのほとんどは、**キーの入れ忘れ**です。答えを変えるものを、全部入れます。私たちのアプリで、本当に起きることを並べました。

| 忘れたもの | 起きること | 直し方 |
| --- | --- | --- |
| 見る人の権限 | 見るだけの人にも「終わった」のボタンが出る | `allowed_to?` をキーに入れる |
| 今日の日付 | 「あと 3 日」が、明日も「あと 3 日」 | `Date.current` をキーに入れる |
| 関連の変化 | ラベルやコメントを足しても、古いまま | `belongs_to :task, touch: true` |
| 関連の人の名前 | 担当の名前を変えても、古いまま | メンバーの更新時刻もキーに入れる |
| 言葉 | 英語の人に、日本語が出る | `I18n.locale` をキーに入れる |
| コードの形 | 新しいコードが、古い形を読んで落ちる | `"stats/v2"` のように、版を入れる |

`touch: true` は、子が変わると、親の `updated_at` も変えます。タスクのラベルを変えると、タスクが、続いてプロジェクトが「変わった」ことになります。

```ruby
class Task < ApplicationRecord
  belongs_to :project, touch: true
end

class TaskLabel < ApplicationRecord
  belongs_to :task, touch: true
end
```

気をつける所が 2 つあります。

- **`update_all`、`insert_all`、`delete_all`、`update_columns` は、`updated_at` を変えません。** 速さのために使った所から、古い答えが漏れます。第 40 章の題名を取るジョブが、まさにこれでした
- **同じ親に書き込みが集まると、順番待ちになります。** 1 つのプロジェクトを大勢が同時に変えるなら、`touch` を使わず、短い期限で済ませる手もあります

### 消さずに、名前を変える

「変わったら、このキャッシュを消す」と書き始めると、消し忘れが必ず出ます。変える場所が増えるたびに、消す場所も増えるからです。

キーの中に版が入っていれば、**消す必要がありません。** 変わればキーが変わり、古いものは二度と読まれず、やがて押し出されます。

## 事故を防ぐ

### 一斉に切れる

人気のあるキャッシュの期限が切れた瞬間に、20 人が来たとします。

```ruby
# ch46/stampede.rb　期限が切れた瞬間に、20 人が同時に来たら
require "active_support"
require "active_support/cache"
require "active_support/core_ext/integer/time"

def measure(label, **options)
  cache = ActiveSupport::Cache::MemoryStore.new
  cache.write("stats", "古い答え", expires_in: 1, **options)
  sleep 1.1
  counted = Queue.new
  threads = Array.new(20) do
    Thread.new do
      cache.fetch("stats", expires_in: 60, **options) do
        counted << 1
        sleep 0.3  # 重い計算のつもり
        "新しい答え"
      end
    end
  end
  answers = threads.map(&:value).tally
  puts "#{label}: 計算 #{counted.size} 回　#{answers}"
end

measure("そのまま")
measure("race_condition_ttl", race_condition_ttl: 5)
```

```text
そのまま: 計算 20 回　{"新しい答え"=>20}
race_condition_ttl: 計算 1 回　{"新しい答え"=>1, "古い答え"=>19}
```

1 人だけが計算し、残りには少し古い答えを返します。重い計算を守るために、付けておいてください。期限に少しばらつきを付け、たくさんのキーが同時に切れないようにするのも効きます。

### 空のまま始まる

キャッシュの機械を入れ替えると、空から始まります。**そのとき、データベースだけで耐えられますか。** 耐えられないなら、それはもうキャッシュではなく、なくてはならない部品です。止まったときのことまで、考えておく必要があります。

### 見えにくいバグ

「たまに古い」「自分のところでは起きない」。キャッシュのバグは、再現しにくいものです。開発では切ってあることが多いので、`bin/rails dev:cache` で入れて試してください。テストでは `:null_store` なので、確かめたいテストだけ `MemoryStore` に差し替えます。

## 道具の選び方

|  | 置き場所 | 向いている場面 |
| --- | --- | --- |
| Solid Cache | データベース（ディスク） | Rails 8 の本番の初期値。大きく、長く置ける。別の機械が要らない |
| Redis、Memcached | 別の機械のメモリー | 1 回の読み書きが速い。大量の小さな読み出し |
| `MemoryStore` | プロセスの中 | 開発とテスト。プロセスごとに別なので、本番の共有には向かない（第 41 章） |

## まとめ

- 先に、仕事を減らす。読みすぎ、N+1、インデックス
- 名前にハッシュの入ったファイルは、長く置く。人によって違うものは `private`
- `ETag` は、作る前に比べると、時間も減る
- 答えを変えるものを、全部キーに入れる。消さずに、名前を変える
- 期限が切れた瞬間と、空のときに耐えられるかを考える

## 演習課題

### 46-1 ★ どう置くか

それぞれの応答に、どの `Cache-Control` を付けますか。

1. `/assets/app-1c2f3a.css`
2. `/logo.png`（名前にハッシュがない。ときどき差し替える）
3. ログインした人の、タスクの一覧
4. 誰でも見られるブログの記事。1 分くらい古くてもよい
5. パスワードを再設定するページ
6. `/up`（動いているかを確かめる入口）

### 46-2 ★ キーの間違い探し

何を忘れていますか。

```ruby
# 1 プロジェクトの一覧。ログインした人ごとに違う
Rails.cache.fetch("projects") { Project.where(id: Current.user.projects).to_a }
# 2 タスクの行
cache(task) { render(task) }                       # 「期限切れ」の印が出る
# 3 1 ページ目も、2 ページ目も、このキー
Rails.cache.fetch(["tasks", project]) { project.tasks.page(params[:page]).to_json }
# 4 きのう、返す形を配列からハッシュに変えた
Rails.cache.fetch("ranking", expires_in: 1.week) { { items: ranking } }
```

### 46-3 ★★ 一覧に ETag を付ける

API のタスクの一覧に、本文の `stale?` を入れてください。テストが、`touch: true` を忘れている所を教えてくれます。

```ruby
# test/integration/api/v1/etag_test.rb
require "test_helper"

class Api::V1::EtagTest < ApiTestCase
  setup do
    @url = api_v1_project_tasks_url(projects(:home))
    tasks(:milk).update!(reference_url: "https://example.com/")
  end

  test "変わっていなければ 304。タスクは 1 件も読まない" do
    etag = fetch_etag
    assert_no_queries_match(/FROM "tasks"/) { get @url, headers: { "If-None-Match" => etag } }
    assert_response :not_modified
    assert_empty response.body
  end

  test "一覧に出るものが変われば、新しい中身が届く" do
    {
      "題名" => -> { tasks(:milk).update!(title: "豆乳を買う") },
      "ラベルだけ" => -> { tasks(:milk).update!(label_names: "急ぎ") },
      "コメントの数" => -> { tasks(:milk).comments.create!(author: users(:sato), body: "はい") },
      "担当の人の名前" => -> { users(:yamada).update!(name: "山田 花子") },
      "参考のページの題名" => -> { tasks(:milk).reference_fetched("https://example.com/", "牛乳の選び方") },
      "1 件減る" => -> { tasks(:milk).destroy! }
    }.each do |name, change|
      etag = fetch_etag
      travel 1.minute
      change.call
      get @url, headers: { "If-None-Match" => etag }
      assert_response :success, name
    end
  end

  test "絞り込みが違えば、別のものとみなす" do
    etag = fetch_etag
    get @url, params: { status: "done" }, headers: { "If-None-Match" => etag }
    assert_response :success
  end

  test "途中の誰にも、置いておかせない" do
    fetch_etag
    assert_match(/private/, response.headers["Cache-Control"])
  end

  private

  def fetch_etag
    get @url
    assert_response :success
    response.headers["ETag"]
  end
end
```

### 46-4 ★★ 統計を置いておく

`/projects/1/stats` に、週ごとに終わった数と、担当ごとに残っている数を出してください。全部のタスクを数えるので、答えをキャッシュに置きます。

```ruby
# test/integration/stats_test.rb
require "test_helper"

class StatsTest < ActionDispatch::IntegrationTest
  COUNTING = /count.*GROUP BY/i

  setup do
    @cache_before = Rails.cache
    Rails.cache = ActiveSupport::Cache::MemoryStore.new
    @home = projects(:home)
    { "日曜の夜" => [27, 23, 59, 59], "月曜の朝" => [28, 0, 0, 0] }.each do |title, time|
      travel_to(Time.zone.local(2026, 12, *time)) { @home.tasks.create!(title: title, status: :done) }
    end
    travel_to Time.zone.local(2026, 12, 30, 12)  # 水曜日
    sign_in_as users(:suzuki)
  end

  teardown { Rails.cache = @cache_before }

  test "週ごとに終わった数と、担当ごとに残っている数が出る" do
    assert_equal [["12/14", "0"], ["12/21", "1"], ["12/28", "1"]], rows("weekly").last(3)
    assert_equal 8, rows("weekly").size
    assert_equal [["山田", "1"], ["なし", "1"]].sort, rows("open").sort
  end

  test "2 回目は、数え直さない" do
    rows("weekly")
    assert_no_queries_match(COUNTING) { rows("weekly") }
  end

  test "足す、終わらせる、消す、日付が変わる。どれでも数え直す" do
    changes = {
      "足す" => -> { @home.tasks.create!(title: "卵を買う") },
      "終わらせる" => -> { tasks(:milk).update!(status: :done) },
      "消す" => -> { tasks(:bill).destroy! },
      "日付が変わる" => -> { travel 1.day }
    }
    changes.each do |name, change|
      before = [rows("weekly"), rows("open")]
      travel 1.minute
      change.call
      assert_queries_match(COUNTING, count: 2) { rows("weekly") }
      assert_not_equal before, [rows("weekly"), rows("open")], name unless name == "日付が変わる"
    end
  end

  test "名前を変えたら、すぐに変わる" do
    rows("open")
    users(:yamada).update!(name: "山田 花子")
    assert_includes rows("open"), ["山田 花子", "1"]
  end

  test "よその人には見えない" do
    sign_in_as users(:tanaka)
    get project_stats_url(@home)
    assert_response :not_found
  end

  private

  def rows(id)
    get project_stats_url(@home)
    assert_response :success
    css_select("table[aria-labelledby=#{id}] tbody tr").map { |row| row.css("td").map(&:text) }
  end
end
```

週の区切りは、日本の時刻の月曜日です。データベースの時刻は UTC なので、直してから区切ります。

**使い方のまとめ**

- `Date.new(2026, 12, 31).beginning_of_week` → `Mon, 28 Dec 2026`：その週の月曜日
- `Date.new(2026, 12, 31).beginning_of_day`：その日の 0 時。アプリの時間帯で考える
- `Date.new(2026, 12, 31) - 2.weeks` → `Thu, 17 Dec 2026`：2 週間前
- `tasks.group(Arel.sql("date_trunc('week', …)::date")).count`：SQL の式でまとめて数える。`Arel.sql` は「自分で書いた安全な SQL」という印なので、届いた値を混ぜない
- `completed_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Tokyo'`：UTC で入っている時刻を、日本の時刻に直す

### 46-5 ★★ 1 人だけが計算する

`race_condition_ttl` は、古い答えがあるときにしか効きません。はじめの 1 回でも計算が重ならないよう、`SingleFlight` を書いてください。

```ruby
# ch46/single_flight_test.rb
require "minitest/autorun"
require "timeout"
require_relative "single_flight"

class SingleFlightTest < Minitest::Test
  def setup
    @flight = SingleFlight.new
    @count = Queue.new  # スレッドが同時に足しても、数え落とさない
  end

  def test_同時に_50_人が来ても_計算は_1_回
    answers = at_once(50) { @flight.fetch("stats") { compute("答え") } }
    assert_equal ["答え"] * 50, answers
    assert_equal 1, @count.size
  end

  def test_終わったあとに来たら_また計算する
    2.times { @flight.fetch("stats") { compute("答え") } }
    assert_equal 2, @count.size
  end

  def test_違うものは_待たせない
    started = now
    at_once(4) { |number| @flight.fetch("key-#{number}") { compute(number) } }
    assert_equal 4, @count.size
    assert_operator now - started, :<, 0.15
  end

  def test_失敗は_全員に伝わり_次の人はやり直せる
    errors = at_once(5) do
      @flight.fetch("stats") { compute and raise "計算できない" }
    rescue RuntimeError => error
      error.message
    end
    assert_equal ["計算できない"] * 5, errors
    assert_equal "答え", @flight.fetch("stats") { "答え" }
  end

  private

  def compute(value = nil)
    @count << 1
    sleep 0.05
    value || true
  end

  # 全員がそろってから、いっせいに始める
  def at_once(size)
    gate = Queue.new
    threads = Array.new(size) { |number| Thread.new { gate.pop and yield number } }
    sleep 0.01 until gate.num_waiting == size
    size.times { gate << true }
    Timeout.timeout(5) { threads.map(&:value) }
  end

  def now = Process.clock_gettime(Process::CLOCK_MONOTONIC)
end
```

**使い方のまとめ**

```ruby
lock = Mutex.new
ready = ConditionVariable.new
finished = false

waiter = Thread.new do
  lock.synchronize do
    # 鍵を放して眠る。起こされたら、鍵を取り直す
    ready.wait(lock) until finished
    puts "終わったと分かった"
  end
end

lock.synchronize do
  finished = true
  ready.broadcast   # 眠っている全員を起こす
end
waiter.join
```

`until` で囲むのは、起こされても、まだ条件がそろっていないことがあるからです。

### 46-6 ★★★ 小さな CDN

「みんなで使うキャッシュ」を、Rack のミドルウェアで作ってください。期限、`ETag` での確かめ直し、`Vary` を扱います。

```ruby
# ch46/http_cache_test.rb
require "minitest/autorun"
require "rack/mock_request"
require_relative "http_cache"

class HttpCacheTest < Minitest::Test
  def setup
    @now = 0
    @calls = 0
    @headers = { "cache-control" => "public, max-age=60", "content-type" => "text/plain" }
    app = lambda do |env|
      @calls += 1
      next [304, @headers, []] if env["HTTP_IF_NONE_MATCH"] && env["HTTP_IF_NONE_MATCH"] == @headers["etag"]

      [200, @headers.dup, ["#{@calls} 回目 #{env["HTTP_ACCEPT_LANGUAGE"]}".strip]]
    end
    @client = Rack::MockRequest.new(HttpCache.new(app, clock: -> { @now }))
  end

  def test_60_秒のあいだは_アプリを呼ばない
    first = get
    @now = 59
    second = get
    assert_equal ["1 回目", "1 回目", 1], [first.body, second.body, @calls]
    assert_equal %w[MISS HIT 59], [first["x-cache"], second["x-cache"], second["age"]]
    @now = 60
    assert_equal "2 回目", get.body
  end

  def test_s_maxage_があれば_そちらに従う
    @headers["cache-control"] = "public, max-age=0, s-maxage=60"
    2.times { get }
    assert_equal 1, @calls
  end

  def test_みんなに見せてよいと書いていないものは_置かない
    [nil, "max-age=60", "private, max-age=60", "public, no-store, max-age=60", "public", "public, max-age=0"].each do |control|
      @calls = 0
      @headers = { "cache-control" => control }.compact
      2.times { get("/#{control.hash}") }
      assert_equal 2, @calls, control.inspect
    end
  end

  def test_ログインした人の応答は_置かない
    2.times { get("/a", "HTTP_COOKIE" => "session_id=1") }
    2.times { get("/b", "HTTP_AUTHORIZATION" => "Bearer x") }
    @headers["set-cookie"] = "session_id=2"
    2.times { get("/c") }
    assert_equal 6, @calls
  end

  def test_期限が切れたら_変わっていないかだけを聞く
    @headers["etag"] = '"v1"'
    get
    @now = 61
    again = get
    assert_equal ["1 回目", "REVALIDATED", 200, 2], [again.body, again["x-cache"], again.status, @calls]
    @now = 100
    assert_equal "HIT", get["x-cache"]
  end

  def test_Vary_に書いたヘッダーが違えば_別のもの
    @headers["vary"] = "Accept-Language"
    ja, en = %w[ja en].map { |language| get("/", "HTTP_ACCEPT_LANGUAGE" => language).body }
    assert_equal ["1 回目 ja", "2 回目 en"], [ja, en]
    assert_equal [ja, en], %w[ja en].map { |language| get("/", "HTTP_ACCEPT_LANGUAGE" => language).body }
  end

  def test_GET_でないもの_URL_が違うものは_混ざらない
    @client.post("/")
    get("/?page=1")
    get("/?page=2")
    assert_equal 3, @calls
  end

  private

  def get(path = "/", env = {}) = @client.get(path, env)
end
```

合格したら、テストの中で「置かない」と決めた条件を 1 つずつ外し、何が漏れるかを想像してください。

**使い方のまとめ**

- `Rack::Headers["Cache-Control" => "public"]["cache-control"]`：大文字と小文字の違いを気にせずに引ける Hash。ここでは `"public"`
- `env["HTTP_IF_NONE_MATCH"]`：届いたヘッダーは、`HTTP_` を付けた大文字の名前で入っている

---

[前へ：第45章 非同期処理](ch45-async-jobs.md) ｜ [目次](../README.md) ｜ [次へ：第47章 性能計測](ch47-performance.md)
