# 第 51 章　監視と障害対応：利用者より先に気づく

## この章のゴール

- ログ、メトリクス、トレースを、知りたいことに合わせて使い分けられる
- 「よく動いている」を、数字で決められる
- 夜中に起こす知らせと、朝でよい知らせを分けられる
- 障害のとき、決めた順番で動ける
- 人を責めずに、次を防ぐための文書を書ける

## iOS の視点

クラッシュの報告は、利用者の端末から届きます。1 人の端末で落ちても、ほかの人は使えています。

サーバーは違います。落ちれば、全員が困ります。しかも、**落ちていなくても困ることがある**のです。遅い、メールが来ない、数字が合わない。どれも、クラッシュの報告には出てきません。

## 3 つの見方

|  | 答えてくれること | 使う場面 |
| --- | --- | --- |
| メトリクス | どれくらい起きているか。数とグラフ | おかしいと**気づく** |
| トレース | 1 件の中で、どこに時間を使ったか | **場所を絞る** |
| ログ | その 1 件で、何が起きたか | **原因を知る** |

### ログ：1 回を 1 行に、番号を付けて

開発用のログは、1 回のリクエストで何行も出ます。本番では、大勢の行が混ざります。そこで、1 回を 1 行の JSON にし、**リクエストの番号**を付けます。

```text
{"time":"…","name":"action_controller.request_completed","request_id":"6f1c…","user_id":5,
 "controller":"ProjectsController","action":"show","status":200,"db_runtime":4.1,"duration_ms":21.6}
```

番号は、入口で付き、`X-Request-Id` で返ります。同じ番号を、ジョブにも、外へ送る通信にも持たせます。エラーの画面にも小さく出しておくと、問い合わせのときに、その人の 1 回をすぐ探せます。

Rails 8.1 には、出来事を知らせる窓口があります。

```ruby
Rails.event.notify("app.import_finished", rows: 1_000, failed: 3)
```

受け取る側は、`emit` を持つものを `Rails.event.subscribe` に渡します。リクエストやジョブの終わりは、Rails が自分で知らせてくれます。`filter_parameters` に当たる値は、隠されて届きます。

### メトリクス：まず 4 つ

| 見るもの | 例 |
| --- | --- |
| 来た数 | 1 分に何件。急に 0 になるのも、障害の印 |
| 失敗の割合 | 5xx ÷ 全部 |
| かかった時間 | p95（第 47 章） |
| 混み具合 | スレッド、データベースの接続、ディスクの残り |

これに、自分のアプリならではの数を足します。

- **列の待ち時間。** 件数ではなく、いちばん古い仕事が何分待っているか。`SolidQueue::ReadyExecution.minimum(:created_at)` で分かる
- **仕事の数字。** 1 時間に作られたタスクの数。ほかが全部正常でも、これが 0 なら、ボタンが壊れている

### トレース：1 件の旅

1 件のリクエストが、アプリ、SQL、外の API、ジョブを通る様子を、区間の重なりで見せます。`traceparent` というヘッダーで、番号を次へ渡します。共通の決まりが [OpenTelemetry](https://opentelemetry.io/ja/docs/) です。サーバーが 1 つなら、ログの内訳で足ります。サービスが 3 つに分かれたら、欲しくなります。

### エラー

処理されなかった例外は、`Rails.error` に届きます（第 30 章）。受け取って、同じものをまとめ、知らせてくれるサービス（Sentry、Honeybadger など）につなぐのがふつうです。中で何をしているかは、演習 51-4 で作ると分かります。

## どこまでを「よし」とするか

100 % は目指しません。お金と時間が、限りなくかかるからです。利用者が困らない線を、先に決めます。

> 一覧の画面が、0.3 秒以内に、正しく返る割合。28 日間で 99.5 % 以上

これを **SLO** といいます。裏返すと、**失敗してよい量**になります。1 日に 10,000 件なら、28 日で 280,000 件。その 0.5 % で、1,400 件です。

| 30 日間の目標 | 止まってよい時間 |
| --- | --- |
| 99 % | 7 時間 12 分 |
| 99.9 % | 43 分 |
| 99.99 % | 4 分 |

99.99 % を約束すると、夜中に起きて直す暇もありません。人の手ではなく、自動の仕組みが要ります。

失敗してよい量が残っているうちは、新しいものをどんどん出します。使い切ったら、直すほうを先にします。「速さ」と「安定」のどちらを取るかを、けんかではなく、数字で決められます。

## 知らせ方

起こしてよいのは、**利用者がいま困っていて、人が動けば良くなる**ときだけです。

|  | 例 | 知らせ方 |
| --- | --- | --- |
| いま | 5 分間、20 件に 1 件が失敗している | 電話が鳴る |
| 朝でよい | ディスクの残りが、あと 1 週間分。証明書があと 14 日で切れる | チャットに出す |
| 知らせない | CPU が 90 %。1 件だけの 500 | グラフで見られればよい |

- **原因ではなく、困りごとで知らせる。** CPU が 90 % でも、速く返せているなら、機械をよく使えているだけ
- **鳴りすぎる知らせは、ないより悪い。** みんなが慣れて、本物も見逃す。鳴って何もしなかったら、条件を直す
- **知らせには、最初にすることを書いておく。** 夜中の 3 時の頭は、思い出せない

中の見張りだけでは、足りない場面が 2 つあります。

- **サーバーごと落ちた。** 見張りも一緒に落ちる。外のサービスから、1 分ごとに `/up` を見てもらう
- **来るはずのものが、来ない。** 毎晩のバックアップが動かなくても、エラーは出ない。終わったら合図を送らせ、**合図がなかったら知らせる**

## 障害が起きたら

![起きてから直るまでを短くする。気づくのを早く、止めるのを先に、調べるのはあと](../images/ch51-1.png)

1. **声に出す。** 「おかしいかもしれません。見ます」。間違いでもよい。1 人で黙って直そうとしない
2. **困りごとを、言葉にする。** 誰が、何を、いつから、できないのか
3. **血を止める。** 戻す、機能フラグを切る、台数を増やす。**原因は、まだ分からなくてよい**
4. **知らせる。** 分かっていること、分かっていないこと、次にいつ知らせるか
5. **直ったことを、数字で確かめる。** 「直したつもり」で終わらない
6. **落ち着いてから、原因を調べる**

2 人以上いるなら、手を動かす人と、まとめる人を分けます。まとめる人は、キーボードに触らず、時刻と出来事を書き、次に何をするかを決めます。

### 症状から、最初の手を選ぶ

| 症状 | まず疑うこと | 最初の手 |
| --- | --- | --- |
| 出した直後から、おかしい | 新しい版 | 戻す |
| 関係のない画面まで、全部遅い | スレッドが、遅い相手を待っている | その相手を呼ぶ機能を切る |
| 500 と、`connection` の文字が増えた | データベースの接続を使い切った | ワーカーを減らす |
| 書き込みだけ失敗する | ディスクがいっぱい | 古いログを消し、広げる |
| 終了コード 137 が続く | メモリー不足 | 直前の変更を戻す |
| 朝のメールが、誰にも来ない | ワーカーが止まっている | 列の待ち時間と、ワーカーを見る |

いちばん多いのは、1 行目です。Google は、[障害のおよそ 7 割が、動いているものを変えたことから起きた](https://sre.google/sre-book/introduction/)と書いています。だから、「いつから」と「何を変えたか」を、最初に並べます。

### 1 つの遅い相手が、全部を止める

2 行目は、知らないと驚きます。スレッドが 3 本の Puma で、外の API を待つ人が 3 人いると、4 人目からは、ただのトップページも開けません。待つ時間に上限を付けるだけで、防げます。

```ruby
Net::HTTP.start(host, 443, use_ssl: true, open_timeout: 2, read_timeout: 2)
```

書かなければ、`Net::HTTP` はそれぞれ 60 秒待ちます。検証のアプリで、ログインの中から呼ぶ API をわざと遅くすると、**12 秒後には、全部の画面が止まりました。** その記録を、演習 51-6 で読みます。

## 振り返る

落ち着いたら、2 日以内に書きます。**人を責めないこと**が、いちばん大切な決まりです。責められる場所では、次から誰も本当のことを言いません。「なぜ間違えたのか」ではなく、「なぜ、その間違いが、利用者に届いたのか」を書きます。

```markdown
# 振り返り：（何が起きたか、1 行で）

- 日時：
- 影響：（誰が、何を、どれくらいのあいだ、できなかったか）
- 気づいたきっかけ：

## 時刻と出来事

## なぜ起きたか

（「なぜ」を何度か重ねる。人の名前は書かない）

## うまくいったこと・運がよかったこと

## これからすること

| すること | 種類（防ぐ・早く気づく・早く直す） | 担当 | 期限 |
| --- | --- | --- | --- |
```

**「気をつける」は、対策ではありません。** 次に別の人がしても、同じ間違いが届かない仕組みにします。

### 練習しておく

本番ではじめて経験しないように、試す場所で、わざと壊してみます。データベースを止める。ディスクをいっぱいにする。前の版に戻す。10 分で戻せなかったものが、次に直す所です。

## まとめ

- メトリクスで気づき、トレースで絞り、ログで知る。番号でつなぐ
- よしとする線を、数字で決める。失敗してよい量で、次の仕事を選ぶ
- 起こすのは、いま困っていて、人が動けば良くなるときだけ
- 先に止める。原因は、そのあと
- 人ではなく、仕組みを直す

## 演習課題

### 51-1 ★ 起こすか、朝か、知らせないか

1. ログインの 3 割が、10 分前から失敗している
2. 1 人の画面で、500 が 1 回出た
3. 夜中のバックアップの合図が、来なかった
4. CPU が 95 %。p95 は、いつもと同じ
5. 列のいちばん古い仕事が、40 分待っている。中身は、パスワードの再設定のメール
6. データベースのディスクの残りが、15 %。1 日に 1 % ずつ減っている
7. ログインの失敗が、1 時間に 5,000 回。いつもは 100 回

### 51-2 ★ 失敗してよい量

1 か月（30 日）に 600 万件来る API で、99.9 % を目標にしています。

1. 1 か月に、何件まで失敗してよいですか
2. 先週の障害で、4,500 件失敗しました。残りは何割ですか
3. いま、100 件に 1 件が失敗しています。このまま続くと、残りは何時間で使い切りますか（来る数は、いつも同じとします）
4. 残りが 1 割になりました。来週出す予定の、大きな新機能を、どうしますか

### 51-3 ★★ 1 回を、1 行の JSON に

```ruby
# test/integration/json_events_test.rb
require "test_helper"

class JsonEventsTest < ActionDispatch::IntegrationTest
  include ActiveJob::TestHelper

  class NoticeJob < ApplicationJob
    def perform(word) = Rails.event.notify("app.notice", word: word)
  end

  setup do
    @output = StringIO.new
    @events = JsonEvents.new(@output)
    Rails.event.subscribe(@events)
  end

  teardown { Rails.event.unsubscribe(@events) }

  test "1 回のリクエストが、1 行の JSON になる" do
    sign_in_as users(:yamada)
    @output.reopen(+"")
    get project_url(projects(:home))

    line = completed.sole
    assert_equal ["ProjectsController", "show", 200], line.values_at("controller", "action", "status")
    assert_kind_of Numeric, line["duration_ms"]
    assert_equal response.headers["X-Request-Id"], line["request_id"]
    assert_equal users(:yamada).id, line["user_id"]
    assert_in_delta Time.current, Time.iso8601(line["time"]), 5
  end

  test "ログインしていない人のときは、user_id がない" do
    get new_session_url
    assert_not completed.sole.key?("user_id")
  end

  test "見つからないページも、API も残る" do
    sign_in_as users(:yamada)
    @output.reopen(+"")
    get project_url(id: 0)
    get api_v1_projects_url
    assert_equal [404, 401], completed.pluck("status")
  end

  test "改行があっても 1 行。秘密の値は隠れる" do
    Rails.event.notify("app.imported", memo: "1 行目\n2 行目", token: "himitsu")
    assert_equal 1, @output.string.lines.size
    assert_equal "1 行目\n2 行目", lines.sole["memo"]
    assert_not_includes @output.string, "himitsu"
  end

  test "ジョブの出来事にも、頼んだリクエストの番号が付く" do
    Rails.event.set_context(request_id: "abc-123")
    NoticeJob.perform_later("おはよう")
    Rails.event.clear_context
    perform_enqueued_jobs
    assert_equal "abc-123", lines.find { |line| line["name"] == "app.notice" }["request_id"]
  end

  private

  def lines = @output.string.lines.map { |line| JSON.parse(line) }
  def completed = lines.select { |line| line["name"] == "action_controller.request_completed" }
end
```

最後のテストには、`ActiveJob::Base` の `serialize` と `deserialize` を使います。

**使い方のまとめ**

- `Rails.event.subscribe(object)`：出来事があるたびに、`object.emit(event)` が呼ばれる。`event` は、`:name`、`:payload`、`:context`、`:timestamp`（ナノ秒）などを持つ Hash
- `Rails.event.set_context(request_id: "…")`：ここから先の出来事の `:context` に、全部入る。いまの中身は `Rails.event.context`
- `config.after_initialize { … }`：起動が終わったあとに動かす
- `def serialize = super.merge("request_id" => …)` と `def deserialize(data)`：列に入れる Hash に、項目を足す、取り出す。`deserialize` の中でも `super` を呼ぶ
- `around_perform { |job, block| …; block.call }`：仕事の前後に、処理をはさむ

### 51-4 ★★ エラーの受け箱

```ruby
# test/integration/error_inbox_test.rb
require "test_helper"

class ErrorInboxTest < ActionDispatch::IntegrationTest
  include ActionMailer::TestHelper

  class BrokenController < ApplicationController
    allow_unauthenticated_access
    def show = raise(KeyError, "だめ")
  end

  test "はじめてのエラーは、すぐ知らせる" do
    mails = capture_emails { report("在庫がない") }
    group = ErrorGroup.sole
    assert_equal ["KeyError", "在庫がない", 1], [group.error_class, group.message, group.occurrences]
    assert_match %r{\Atest/integration/error_inbox_test\.rb:\d+}, group.place
    assert_includes mails.sole.subject, "KeyError"
  end

  test "同じ所の同じエラーは、1 つにまとめる。知らせるのは、1 回目と 10 回目" do
    mails = capture_emails { 12.times { |number| report("番号 #{number}") } }
    assert_equal 12, ErrorGroup.sole.occurrences
    assert_equal 2, mails.size
  end

  test "種類か場所が違えば、別のもの" do
    report("だめ")
    report("だめ", ArgumentError)
    Rails.error.handle(KeyError) { raise KeyError, "だめ" }
    assert_equal 3, ErrorGroup.count
  end

  test "直した印のあとに、また起きたら知らせる" do
    3.times { report("だめ") }
    ErrorGroup.sole.update!(resolved_at: Time.current)
    assert_emails(1) { report("だめ") }
    assert_nil ErrorGroup.sole.resolved_at
  end

  test "画面で起きたエラーが、リクエストの番号と一緒に届く" do
    with_routing do |routes|
      routes.draw { get "broken", to: "error_inbox_test/broken#show" }
      assert_raises(KeyError) { get "/broken" }
    end
    assert_match(/\A\h{8}-/, ErrorGroup.sole.context["request_id"])
    assert_equal false, ErrorGroup.sole.context["handled"]
  end

  test "秘密の値は、残さない" do
    report("だめ", token: "himitsu", project_id: 5)
    assert_equal ["[FILTERED]", 5], ErrorGroup.sole.context.values_at("token", "project_id")
  end

  test "見張り番が転んでも、元の仕事は止めない" do
    broken = Object.new
    ErrorInbox.new(groups: broken).report(KeyError.new("だめ"), handled: false, severity: :error, context: {})
    assert_equal 0, ErrorGroup.count
  end

  private

  def report(message, type = KeyError, **context)
    raise type, message
  rescue StandardError => error
    Rails.error.report(error, handled: true, severity: :error, context: context)
  end
end
```

**使い方のまとめ**

- `Rails.error.subscribe(object)`：エラーが届くたびに、`object.report(error, handled:, severity:, context:, source:)` が呼ばれる。`config.after_initialize` の中に書く
- `error.backtrace`：起きた場所から、呼んだ側へ向かって並んだ文字列の配列
- `Rails.backtrace_cleaner.clean(error.backtrace)`：gem の中の行を除き、自分のコードだけを残す
- `ActiveSupport::ParameterFilter.new([:token]).filter({ "token" => "abc", "id" => 5 })` → `{"token" => "[FILTERED]", "id" => 5}`：秘密の値を隠す。アプリの決まりは `Rails.application.config.filter_parameters`
- `Digest::SHA256.hexdigest("KeyError|app/a.rb")`：まとめるための目印を作る

### 51-5 ★★ メトリクスの窓口

```ruby
# test/integration/metrics_test.rb
require "test_helper"

class MetricsTest < ActionDispatch::IntegrationTest
  setup { @metrics = Metrics.new }

  test "来た数と、かかった時間を数える" do
    [[200, 0.04], [201, 0.2], [404, 0.25], [500, 7]].each { |status, seconds| @metrics.observe(status:, seconds:) }
    @metrics.gauge("jobs_oldest_seconds") { 12.34 }
    assert_equal <<~TEXT, @metrics.to_s
      # TYPE http_requests_total counter
      http_requests_total{status="2xx"} 2
      http_requests_total{status="4xx"} 1
      http_requests_total{status="5xx"} 1
      # TYPE http_request_duration_seconds histogram
      http_request_duration_seconds_bucket{le="0.05"} 1
      http_request_duration_seconds_bucket{le="0.1"} 1
      http_request_duration_seconds_bucket{le="0.2"} 2
      http_request_duration_seconds_bucket{le="0.3"} 3
      http_request_duration_seconds_bucket{le="0.5"} 3
      http_request_duration_seconds_bucket{le="1"} 3
      http_request_duration_seconds_bucket{le="2.5"} 3
      http_request_duration_seconds_bucket{le="5"} 3
      http_request_duration_seconds_bucket{le="+Inf"} 4
      http_request_duration_seconds_sum 7.49
      http_request_duration_seconds_count 4
      # TYPE jobs_oldest_seconds gauge
      jobs_oldest_seconds 12.3
    TEXT
  end

  test "入れ物の数から、p95 がどこに入るかを答える" do
    95.times { @metrics.observe(status: 200, seconds: 0.12) }
    5.times { @metrics.observe(status: 200, seconds: 3) }
    found = [50, 95, 99].map { |percent| @metrics.percentile(percent) }
    assert_equal [0.2, 0.2, 5], found
    5.times { @metrics.observe(status: 200, seconds: 60) }
    assert_equal Float::INFINITY, @metrics.percentile(99)
  end

  test "大勢が同時に数えても、漏らさない" do
    threads = Array.new(8) { Thread.new { 1_000.times { @metrics.observe(status: 200, seconds: 0.1) } } }
    threads.each(&:join)
    assert_equal 8_000, @metrics.count
  end

  test "調べるのに失敗した数は、飛ばす。ほかは見せる" do
    @metrics.gauge("broken") { raise "だめ" }
    @metrics.gauge("fine") { 1 }
    assert_not_includes @metrics.to_s, "broken"
    assert_includes @metrics.to_s, "fine 1.0"
  end

  test "合言葉を知っている見張りだけが、読める" do
    with_token("aikotoba") do
      before = Metrics.app.count
      get new_session_url
      get metrics_url, headers: { "Authorization" => "Bearer aikotoba" }
      assert_response :success
      assert_equal before + 1, response.body[/_count (\d+)/, 1].to_i

      get metrics_url
      assert_response :not_found
      get metrics_url, headers: { "Authorization" => "Bearer chigau" }
      assert_response :not_found
    end
    with_token(nil) { get metrics_url, headers: { "Authorization" => "Bearer " } }
    assert_response :not_found
  end

  private

  def with_token(value)
    before = ENV.fetch("METRICS_TOKEN", nil)
    ENV["METRICS_TOKEN"] = value
    yield
  ensure
    ENV["METRICS_TOKEN"] = before
  end
end
```

合格したら、アプリの全部のテストを流してください。別の所で、1 つ落ちるはずです。なぜでしょうか。

### 51-6 ★★★ 障害の訓練

検証用のアプリで、本当に起こした障害の記録です。Puma は 1 プロセス、スレッドは 3 本です。

```text
13:35:08　新しい版を出した。「ログインのとき、漏れたパスワードでないかを、外の API で確かめる」
```

入口の記録です。30 秒で答えがなければ、入口が 504 を返します。

```text
終わった時刻  番号      リクエスト        結果  入口で測った時間
13:36:03      2fb6a4be  POST /session     302             109 ms
13:36:06      340f0ad6  GET /projects/1   200              49 ms
13:36:11      f4dd3a11  GET /up           200               5 ms
13:36:21      4f5a4d2f  GET /projects/1   200              39 ms
13:36:39      e7d900dd  POST /session     504          30,028 ms
13:36:45      7e0a19b5  POST /session     504          30,008 ms
13:36:51      96f4945b  POST /session     504          30,026 ms
13:36:54      d30b3936  GET /projects/1   200          27,093 ms
13:36:54      e95665ca  GET /up           200          23,141 ms
13:36:54      db3cc834  GET /projects/1   200          18,217 ms
13:36:54      2a422b11  GET /projects/1   200           6,372 ms
```

同じ番号の、アプリの記録です。

```text
番号      処理                        結果  アプリの中の時間　うち SQL
2fb6a4be  SessionsController#create   302             104 ms    8.8 ms
340f0ad6  ProjectsController#show     200              44 ms    9.4 ms
4f5a4d2f  ProjectsController#show     200              35 ms    3.5 ms
e7d900dd  SessionsController#create   302          45,031 ms    4.4 ms
7e0a19b5  SessionsController#create   302          45,051 ms    4.3 ms
96f4945b  SessionsController#create   302          45,017 ms   10.9 ms
d30b3936  ProjectsController#show     200              35 ms    3.7 ms
db3cc834  ProjectsController#show     200              28 ms    3.5 ms
2a422b11  ProjectsController#show     200              31 ms    3.4 ms
```

1. 利用者は、いつから、何に困っていますか
2. `d30b3936` は、アプリの中では 35 ミリ秒です。残りの 27 秒は、どこにいたのでしょう
3. ログインと関係のない `/projects/1` や `/up` まで、なぜ遅くなったのですか
4. 新しい版を出してから 1 分間は、何ともありませんでした。それでも、最初にすることは何ですか
5. 504 を見せられた 3 人のログインは、失敗したのでしょうか
6. 本文の型で、振り返りを書いてください。「これからすること」は、防ぐ、早く気づく、早く直すの 3 種類を、1 つずつ以上入れます

読めたら、自分のアプリで起こしてみます。外の API の代わりに、`sleep 45` で答えるサーバーを立てるだけです。

---

[前へ：第50章 CI/CD とデプロイ](ch50-cicd-deploy.md) ｜ [目次](../README.md) ｜ [次へ：補講 写真を預かる](extra-photos.md)
