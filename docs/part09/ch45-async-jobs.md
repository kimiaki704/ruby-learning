# 第 45 章　非同期処理：あとでする仕事

## この章のゴール

- その場でする仕事と、あとに回す仕事を、分けて言える
- 仕事の列（キュー）が、データベースの表で作れることを説明できる
- 失敗したときの、やり直し方とあきらめ方を決められる
- 2 回動いても困らない仕事を書ける
- 決まった時刻にメールを送れる

## iOS の視点

`DispatchQueue.global().async` や `Task { }` で、重い仕事を画面の外へ逃がしてきました。考え方は同じです。ただし、サーバーの「あとで」には、違いが 2 つあります。

- **アプリが落ちても、仕事は残らなければいけない。** メモリーの中の列は、再起動で消える。だから、データベースに書く
- **動くのは、別のプロセスかもしれない。** 別の機械のこともある。渡せるのは、JSON にできるものだけ

iOS なら、`BGTaskScheduler` や、バックグラウンドの `URLSession` に近いものです。

## どんな仕事を、あとに回すか

1,000 行の CSV を取り込むと、手元では 1.4 秒かかりました。受け取って控えるだけなら、0.01 秒です。

| その場でする | あとに回す |
| --- | --- |
| すぐ答えがほしい | 答えを待たなくてよい |
| 一瞬で終わる | 時間がかかる。何秒かかるか、読めない |
| 自分のデータベースだけ | 外のサービスに頼る。相手が止まることもある |
| ログイン、保存、検索 | メール、プッシュ通知、取り込み、集計、画像の縮小 |

第 39 章のプッシュ通知と、第 40 章のページの題名は、もうジョブに任せてあります。この章で、その中身を見ます。

## 列は、1 枚の表で作れる

![頼む側は 1 行足すだけ。働く側は、空いている行を 1 つずつ取り出す](../images/ch45-1.png)

いちばん小さい形を、Ruby と PostgreSQL だけで作ってみます。

```ruby
# ch45/tiny_queue.rb　PostgreSQL の表を、仕事の列にする
require "json"
require "pg"

class TinyQueue
  TABLE = <<~SQL
    CREATE TABLE jobs (
      id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      name     text NOT NULL,
      args     jsonb NOT NULL,
      run_at   timestamptz NOT NULL DEFAULT now(),
      attempts integer NOT NULL DEFAULT 0,
      error    text
    )
  SQL

  NEXT_JOB = <<~SQL
    SELECT * FROM jobs WHERE run_at <= now() AND error IS NULL
    ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED
  SQL

  def initialize(db, handlers, next_job: NEXT_JOB)
    @db = db
    @handlers = handlers
    @next_job = next_job
  end

  # 頼む側。1 行足すだけなので、すぐ終わる
  def push(name, *args)
    @db.exec_params("INSERT INTO jobs (name, args) VALUES ($1, $2)", [name, JSON.generate(args)])
  end

  # 働く側。1 件取り出し、終わったら消す。なければ nil
  def work_one
    @db.transaction do
      job = @db.exec(@next_job).first or return
      @handlers.fetch(job["name"]).call(*JSON.parse(job["args"]))
      @db.exec_params("DELETE FROM jobs WHERE id = $1", [job["id"]])
      job["id"]
    end
  end
end
```

大切なのは、最後の `FOR UPDATE SKIP LOCKED` です。1 件 0.05 秒の仕事を 40 件入れ、書き方を変えて測りました。

| 働く人 | SQL | 時間 | 動いた回数 |
| --- | --- | --- | --- |
| 1 人 | `FOR UPDATE SKIP LOCKED` | 2.06 秒 | 40 回 |
| 4 人 | `FOR UPDATE SKIP LOCKED` | **0.52 秒** | 40 回 |
| 4 人 | `FOR UPDATE` だけ | 2.06 秒 | 40 回 |
| 4 人 | ロックなし | 2.07 秒 | **160 回** |

- ロックがないと、4 人が同じ仕事をします。メールなら、4 通届きます
- `FOR UPDATE` だけだと、4 人が同じ 1 行の前に並びます。1 人のときと変わりません
- `SKIP LOCKED` は、**ほかの人が持っている行を飛ばして、次を取ります**

**動かせる図**：[仕事の列](https://kimiaki704.github.io/ruby-learning/part09/ch45-async-jobs.html#ch45-queue)

Rails 8 の **Solid Queue** も、この仕組みで動いています。Redis のような、別の道具は要りません。

## Rails で使う

Active Job が「頼み方」を、Solid Queue が「列」を受け持ちます。列のほうは、Redis を使う Sidekiq などに替えられます。頼み方は変わりません。

新しい Rails アプリは、本番では Solid Queue を使います。開発では、メモリーの中の列（`:async`）です。サーバーを止めると消えるので、この章では、開発でも Solid Queue を使います。

```yaml
# config/database.yml
development:
  primary:
    <<: *default
    database: taskapp_development
  queue:
    <<: *default
    database: taskapp_development_queue
    migrations_paths: db/queue_migrate
```

```ruby
# config/environments/development.rb に足す
config.active_job.queue_adapter = :solid_queue
config.solid_queue.connects_to = { database: { writing: :queue } }
```

```bash
bin/rails db:prepare
bin/jobs               # 別のターミナルで動かし続ける
```

### 毎朝のメール

「今日が締め切りのタスク」を、毎朝 9 時に知らせます。

```ruby
# app/jobs/daily_mails_job.rb
# 毎朝 9 時に動く。人を集めて、1 人 1 つの仕事に分ける
class DailyMailsJob < ApplicationJob
  def perform(date = Date.current)
    User.with_tasks_due_on(date).find_each { |user| DailyMailJob.perform_later(user, date) }
  end
end
```

```ruby
# app/jobs/daily_mail_job.rb
require "net/smtp"

class DailyMailJob < ApplicationJob
  # 相手の調子が悪いだけなら、間をあけてやり直す
  retry_on Net::OpenTimeout, Net::ReadTimeout, Net::SMTPServerBusy, Errno::ECONNREFUSED,
    wait: :polynomially_longer, attempts: 5

  def perform(user, date)
    tasks = user.assigned_tasks.not_done.where(due_on: date).order(:id).to_a
    return if tasks.empty?  # 待っているあいだに、終わらせたのかもしれない

    DailyMail.once(user, date) { TasksMailer.due_today(user, tasks).deliver_now }
  end
end
```

**集める仕事**と、**1 人に送る仕事**を分けました。100 人のうち 50 人目で失敗しても、やり直すのはその人の分だけです。

渡した `user` は、番号だけが列に入り、動くときに読み直されます。だから、いつも新しい中身です。待っているあいだに行が消えていたら、`DeserializationError` になります。もう、することはないので、捨てます。

```ruby
# app/jobs/application_job.rb
class ApplicationJob < ActiveJob::Base
  # データベースの変更が決まってから、列に入れる
  self.enqueue_after_transaction_commit = true

  # 待っているあいだに、相手の行が消えた。することは、もうない
  discard_on ActiveJob::DeserializationError
end
```

`enqueue_after_transaction_commit` も、ここで入れておきます。トランザクションの途中で列に入れると、**まだ保存されていないデータを、ワーカーが読みに行く**ことがあるからです。あとで取り消された変更の、メールだけが届くこともあります。初期値は、入っていません。

## 失敗したら

外のサービスは、いつか必ず失敗します。失敗を、2 つに分けます。

|  | 例 | すること |
| --- | --- | --- |
| 待てば直る | つながらない、混んでいる（429、503） | 間をあけてやり直す（`retry_on`） |
| 待っても直らない | 宛先がない、データがおかしい、コードの間違い | やり直さない。人が見る |

- **間は、だんだん長くする。** `:polynomially_longer` は、およそ 3 秒、18 秒、83 秒、4 分とあけていく。すぐに繰り返すと、弱っている相手に追い打ちをかける
- **回数に上限を付ける。** 使い切ったら、失敗の一覧に残る
- **時間に上限を付ける。** 返事のない相手を待ち続けると、ワーカーが全員ふさがる

`retry_on` を書いていない例外は、1 回で失敗になり、そのまま残ります。**自動では消えないし、知らせてもくれません。** 見る決まりを作ってください。

```ruby
SolidQueue::FailedExecution.count
failed = SolidQueue::FailedExecution.last
failed.error     # 例外の名前と場所
failed.retry     # 直したあとで、もう一度
failed.discard   # 要らないなら、捨てる
```

## 2 回動いても、困らないように

列の仕事は、<strong>「少なくとも 1 回」</strong>動きます。メールを送った直後、「済んだ」と書く前に電源が落ちたら、やり直すしかありません。

ちょうど 1 回を、列は約束できません。だから、仕事のほうを、2 回動いても結果が同じになるように書きます（冪等）。

1. **もともと 2 回しても同じ形にする。** 「1 足す」ではなく「数え直して入れる」
2. **済んだ印を付ける。** 一意の制約で、2 つ目を止める
3. **外のサービスには、決まったキーを渡す。** 支払いの API は、たいてい冪等キー（第 36 章）を受け取る。`job_id` なら、やり直しても同じ値になる

メールには、2 番を使いました。

```ruby
# app/models/daily_mail.rb
# 「この人に、この日の分を送った」という印。2 通送らないためにある
class DailyMail < ApplicationRecord
  belongs_to :user

  # 印を付けられたときだけ、ブロックを動かす。ブロックが失敗したら、印も取り消す
  def self.once(user, date)
    transaction do
      yield if insert({ user_id: user.id, sent_for: date }, unique_by: %i[user_id sent_for]).any?
    end
  end
end
```

同じ人の、同じ日の行は、1 つしか作れません。送るのに失敗したら、トランザクションが取り消され、印も消えます。だから、やり直せます。

それでも、「送ったあと、印が決まる前」に落ちたら、2 通届きます。どちらに倒すかを、前もって決めます。

- **先に印を決めてから、送る。** 2 通は届かない。落ちたら、1 通も届かないことがある
- **送ってから、印を決める。** 必ず届く。まれに 2 通届く

朝のメールは、2 通届いても困りません。だから、後ろを選びました。お金なら、相手の冪等キーに頼ります。

```ruby
# test/jobs/daily_mails_job_test.rb
require "test_helper"

class DailyMailsJobTest < ActiveJob::TestCase
  include ActionMailer::TestHelper
  include Rails.application.routes.url_helpers

  # はじめの 2 回だけ忙しい、メールサーバーの代役
  class BusyTwice
    cattr_accessor :left

    def initialize(settings) = @settings = settings

    def deliver!(mail)
      raise Net::SMTPServerBusy, "450 busy" if (self.left -= 1) >= 0

      Mail::TestMailer.new(@settings).deliver!(mail)
    end
  end
  ActionMailer::Base.add_delivery_method :busy_twice, BusyTwice

  setup do
    travel_to Time.zone.local(2026, 12, 29, 9)
    [tasks(:milk), tasks(:bill)].each { |task| task.update!(due_on: "2026-12-29", assignee: users(:yamada)) }
    # こちらは、もう終わっている
    tasks(:report).update!(due_on: "2026-12-29", assignee: users(:sato))
  end

  teardown { TasksMailer.delivery_method = :test }

  test "今日が締め切りの、終わっていないタスクだけを知らせる" do
    mail = capture_emails { run_all }.sole
    assert_equal [["yamada@example.com"], "今日が締め切りのタスクが 2 件あります"], [mail.to, mail.subject]
    assert_match "・電気代を払う", mail.text_part.decoded
    assert_match %(<a href="#{task_url(tasks(:milk))}">牛乳を買う</a>), mail.html_part.decoded
  end

  test "同じ日に 2 回動いても、1 通だけ" do
    assert_emails(1) { 2.times { run_all } }
    travel 1.day
    tasks(:milk).update!(due_on: Date.current)
    assert_emails(1) { run_all }
  end

  test "列で待っているあいだに終わらせたら、送らない" do
    DailyMailsJob.perform_now
    Task.not_done.each { |task| task.update!(status: :done) }
    assert_no_emails { perform_enqueued_jobs }
  end

  test "送れなかったら、印を残さず、やり直す" do
    TasksMailer.delivery_method = :busy_twice
    BusyTwice.left = 2
    assert_emails(1) { run_all }
    assert_equal 1, DailyMail.count
  end

  private

  def default_url_options = ActionMailer::Base.default_url_options
  def run_all = perform_enqueued_jobs { DailyMailsJob.perform_later }
end
```

`perform_enqueued_jobs` は、囲んだ中で列に入った仕事を、その場で動かします。やり直しも、待たずに動きます。

## 決まった時刻に動かす

`config/recurring.yml` に書きます。`bin/jobs` が動いているあいだ、時刻が来ると列に入ります。

```yaml
# config/recurring.yml
production:
  daily_mails:
    class: DailyMailsJob
    schedule: every day at 9am Asia/Tokyo
  clear_solid_queue_finished_jobs:
    command: "SolidQueue::Job.clear_finished_in_batches(sleep_between_batches: 0.3)"
    schedule: every hour at minute 12
```

- **時差を書く。** 書かなければ `config.time_zone` に従う。書いておくと、読む人が迷わない
- **ワーカーが何台あっても、1 回だけ入る。** Solid Queue が、時刻ごとに 1 件だけ入れる
- **その時刻に止まっていたら、動かない。** 「9 時に動くはず」に頼りきらない作りにする

`production:` の下に書いたものは、本番だけで動きます。手元で試すときは、コンソールで `DailyMailsJob.perform_now` と打ちます。

## メールを届ける

```ruby
# app/mailers/tasks_mailer.rb
class TasksMailer < ApplicationMailer
  def due_today(user, tasks)
    @user = user
    @tasks = tasks
    mail to: user.email, subject: "今日が締め切りのタスクが #{tasks.size} 件あります"
  end
end
```

```erb
<%# app/views/tasks_mailer/due_today.text.erb %>
<%= @user.name %>さん、おはようございます。

<% @tasks.each do |task| %>
・<%= task.title %>
  <%= task_url(task) %>
<% end %>
```

同じ名前で `.html.erb` も置くと、1 通に両方が入り、受け取った側が選びます。リンクは `task_path` ではなく **`task_url`** です。メールの中では、`/tasks/5` だけでは行き先が分かりません。

画面から送るときは、`PasswordsMailer.reset(user).deliver_later` のように、**`deliver_later`** を使います（第 37 章）。朝のメールが `deliver_now` なのは、もうジョブの中にいるからです。

見た目は、送らずに確かめられます。

```ruby
# test/mailers/previews/tasks_mailer_preview.rb
# http://localhost:3000/rails/mailers/tasks_mailer/due_today
class TasksMailerPreview < ActionMailer::Preview
  def due_today
    TasksMailer.due_today(User.first, Task.limit(2).to_a)
  end
end
```

自分のサーバーから直接送ると、多くは迷惑メールになります。本番では、送るためのサービス（Amazon SES、SendGrid など）に任せ、自分のドメインに 3 つの印を付けます。

| 印 | 確かめること |
| --- | --- |
| SPF | このドメインのメールを、送ってよいサーバーか |
| DKIM | 途中で書き換えられていないか（署名） |
| DMARC | 上の 2 つに合わないメールを、どう扱ってほしいか |

どれも DNS の `TXT` に書きます（第 4 章）。Gmail は、すべての送り主に SPF か DKIM を、1 日 5,000 通以上なら 3 つ全部を求めています（[送信者のガイドライン](https://support.google.com/a/answer/81126?hl=ja)）。

## 本番で動かす

```text
Web サーバー（Puma）　　リクエストに答える
ワーカー（bin/jobs）　　列の仕事をする
```

別のプロセスにするのが基本です。始めたばかりで機械が 1 台なら、`SOLID_QUEUE_IN_PUMA=1` で、Puma と一緒に動かせます。

- **止めるときは、待つ。** `TERM` を受けると、いまの仕事が終わるのを少し待ってから止まる。長い仕事は、細かく分ける
- **強制的に止められた仕事は、失敗として残る。** 自動ではやり直されない
- **列の待ち時間を見張る。** 件数より、「いちばん古い仕事が、何分待っているか」を見る（第 51 章）
- **コードを替えるときは、前の版の仕事が残っている。** `perform` の引数を変えるなら、古い形も受け取れるようにする。API の互換性（第 35 章）と同じ

Rails 8.1 には、途中まで済んだ長い仕事を、続きから始める仕組み（`ActiveJob::Continuable`）もあります。何十分もかかる仕事が出てきたら、調べてください。

## まとめ

- 待たなくてよいこと、時間の読めないことは、列に入れる
- 列は、データベースの表。`SKIP LOCKED` で、大勢が別々の仕事を取る
- 待てば直る失敗だけ、間をあけてやり直す。残りは人が見る
- 「少なくとも 1 回」に備え、2 回動いても困らない形にする
- 動くときに、もう一度確かめる。待っているあいだに、世界は変わっている

## 演習課題

### 45-1 ★ その場か、あとか

それぞれ、どちらにしますか。理由も書いてください。

1. パスワードの再設定のメールを送る
2. タスクを保存する
3. 1 年分の記録を CSV にして渡す
4. クレジットカードで支払う
5. 一覧の画面で、件数を数える
6. アップロードされた写真を、3 つの大きさに縮める

### 45-2 ★ 失敗を仕分ける

`DailyMailJob` で、次の例外が起きました。「やり直す」「捨てる」「残して人が見る」のどれにしますか。

1. `Net::OpenTimeout`
2. `Net::SMTPFatalError`（550 そのような利用者はいません）
3. `NoMethodError: undefined method 'title' for nil`
4. `ActiveJob::DeserializationError`
5. `ActiveRecord::Deadlocked`
6. `Net::SMTPAuthenticationError`（送るためのパスワードが違う）

### 45-3 ★★ メールを止める

朝のメールに「このメールを止める」リンクを付けてください。ログインしていなくても使え、開いただけでは止まりません。

```ruby
# test/integration/daily_mail_test.rb
require "test_helper"

class DailyMailTest < ActionDispatch::IntegrationTest
  setup { tasks(:milk).update!(due_on: Date.current, assignee: users(:yamada)) }

  test "メールのリンクから、ログインしなくても止められる" do
    mail = capture_emails { perform_enqueued_jobs { DailyMailsJob.perform_later } }.sole
    url = mail.text_part.decoded[%r{http://\S+/daily_mail\S+}]

    get url
    assert_response :success
    assert users(:yamada).reload.wants_daily_mail?, "開いただけでは止まらない"

    delete url
    follow_redirect!
    assert_dom "p", "止めてあります。"
    assert_no_emails { perform_enqueued_jobs { DailyMailsJob.perform_later(Date.current) } }
  end

  test "列で待っているあいだに止めた人にも、送らない" do
    DailyMailsJob.perform_now
    users(:yamada).update!(wants_daily_mail: false)
    assert_no_emails { perform_enqueued_jobs }
  end

  test "でたらめな印や、パスワードの再設定の印では、使えない" do
    ["detarame", users(:yamada).password_reset_token].each do |token|
      delete daily_mail_url(token: token)
      assert_response :not_found
    end
    assert users(:yamada).reload.wants_daily_mail?
  end
end
```

`generates_token_for` を使うと、用途を決めた署名付きの印が作れます。

**使い方のまとめ**

- `generates_token_for :daily_mail`：モデルに書くと、次の 2 つが使えるようになる
- `user.generate_token_for(:daily_mail)`：その用途だけに使える、署名付きの印を作る
- `User.find_by_token_for(:daily_mail, token)`：印から人を探す。書きかえられていたり、用途が違ったりすれば `nil`

### 45-4 ★★ 取り込みを、あとに回す

第 5 部で作った CSV の取り込みを、ジョブに任せてください。受け取ったらすぐに画面を返し、終わったら、その画面が変わります。

```ruby
# test/integration/imports_test.rb
require "test_helper"

class ImportsTest < ActionDispatch::IntegrationTest
  setup { sign_in_as users(:yamada) }

  test "受け取ったら、すぐに返す。取り込むのは、あと" do
    assert_no_difference("Task.count") { upload "タイトル\n卵\n牛乳\n" }
    assert_response :see_other
    follow_redirect!
    assert_dom "[role=status]", /順番を待っています/

    assert_difference("Task.count", 2) { perform_enqueued_jobs }
    get import_url(Import.last)
    assert_dom "[role=status]", "2 件を取り込みました。"
  end

  test "おかしな行があれば、1 件も作らず、行の番号を見せる" do
    assert_no_difference "Task.count" do
      perform_enqueued_jobs { upload "タイトル,締め切り\n卵,2027-01-10\n牛乳,来週\n" }
    end
    follow_redirect!
    assert_dom "[role=alert] li", /3 行目/
  end

  test "同じ仕事が 2 回動いても、増えない" do
    perform_enqueued_jobs { upload "タイトル\n卵\n" }
    assert_no_difference("Task.count") { ImportJob.perform_now(Import.last) }
  end

  test "途中で倒れたら、作りかけは残らない。もう一度動かせば、最初からやり直せる" do
    upload "タイトル\n卵\n牛乳\n"
    import = Import.last
    import.define_singleton_method(:update!) { |**| raise "電源が落ちた" }
    assert_no_difference("Task.count") { assert_raises(RuntimeError) { import.run } }
    assert_difference("Task.count", 2) { ImportJob.perform_now(Import.find(import.id)) }
  end

  test "ほかの人の取り込みは、見えない" do
    upload "タイトル\n卵\n"
    sign_in_as users(:sato)
    get import_url(Import.last)
    assert_response :not_found
  end

  private

  def upload(text)
    file = Rack::Test::UploadedFile.new(StringIO.new(text), "text/csv", original_filename: "tasks.csv")
    post project_import_url(projects(:home)), params: { file: file }
  end
end
```

**使い方のまとめ**

- `t.binary :csv`：バイトの並びを、そのまま入れる列
- `file.size`、`file.read`：送られてきたファイルの大きさと中身。大きさは、中身を読む前に調べられる
- `1.megabyte`：1,048,576

### 45-5 ★★ 片付ける

使い終わった行は、たまり続けます。毎日 4 時に片付ける `CleanUpJob` を書いてください。

```ruby
# test/jobs/clean_up_job_test.rb
require "test_helper"

class CleanUpJobTest < ActiveJob::TestCase
  setup { @yamada = users(:yamada) }

  test "役目の終わったものだけを消す" do
    old = [
      @yamada.sessions.create!(last_used_at: 91.days.ago),
      projects(:home).invitations.create!(role: :viewer, token_digest: "a", expires_at: 1.minute.ago),
      @yamada.idempotency_keys.create!(key: "a", fingerprint: "a", created_at: 25.hours.ago),
      DailyMail.create!(user: @yamada, sent_for: 31.days.ago),
      import(status: :done, created_at: 8.days.ago),
      AuditEvent.create!(action: "session.created", created_at: 366.days.ago)
    ]
    kept = [
      @yamada.sessions.create!(last_used_at: 89.days.ago),
      projects(:home).invitations.create!(role: :viewer, token_digest: "b", expires_at: 1.minute.from_now),
      @yamada.idempotency_keys.create!(key: "b", fingerprint: "b", created_at: 23.hours.ago),
      DailyMail.create!(user: @yamada, sent_for: 29.days.ago),
      import(status: :waiting, created_at: 8.days.ago),
      AuditEvent.create!(action: "session.created", created_at: 364.days.ago)
    ]
    CleanUpJob.perform_now
    assert_equal [], old.select { |row| row.class.exists?(row.id) }
    assert_equal kept, kept.select { |row| row.class.exists?(row.id) }
  end

  test "たくさんあっても、1,000 件ずつ消す" do
    rows = Array.new(2_500) { |number| { user_id: @yamada.id, key: "k#{number}", fingerprint: "a", created_at: 2.days.ago } }
    IdempotencyKey.insert_all!(rows)
    assert_queries_match(/DELETE FROM "idempotency_keys"/, count: 3) { CleanUpJob.perform_now }
    assert_empty IdempotencyKey.all
  end

  private

  def import(**) = projects(:home).imports.create!(user: @yamada, csv: "タイトル\n", **)
end
```

一度に消さず、1,000 件ずつにするのは、なぜでしょうか。

### 45-6 ★★★ 自分の列を、Active Job につなぐ

本文の小さな列を、本物の Rails アプリで使えるようにしてください。`TableQueueAdapter` と、列の 1 行である `QueuedJob` を書きます。

```ruby
# test/models/queued_job_test.rb
require "test_helper"

class QueuedJobTest < ActiveSupport::TestCase
  # ほかの接続からも見えるように、取り消しをやめる
  self.use_transactional_tests = false

  class RenameJob < ApplicationJob
    self.enqueue_after_transaction_commit = false
    retry_on Timeout::Error, wait: 10.seconds, attempts: 2

    def perform(task, title, error: nil)
      task.update!(title: title)
      raise error.constantize, "だめでした" if error
    end
  end

  setup do
    @before = RenameJob.queue_adapter
    RenameJob.queue_adapter = TableQueueAdapter.new
    @task = tasks(:milk)
  end

  teardown do
    RenameJob.queue_adapter = @before
    QueuedJob.delete_all
    @task.update!(title: "牛乳を買う")
  end

  test "列に入れると 1 行できる。動かすと消える" do
    RenameJob.perform_later(@task, "豆乳を買う")
    assert_equal 1, QueuedJob.count
    assert QueuedJob.work_one
    assert_equal ["豆乳を買う", 0], [@task.reload.title, QueuedJob.count]
    assert_nil QueuedJob.work_one
  end

  test "時刻が来るまで、動かない" do
    RenameJob.set(wait: 5.minutes).perform_later(@task, "豆乳を買う")
    assert_nil QueuedJob.work_one
    travel 6.minutes
    assert QueuedJob.work_one
  end

  test "失敗したら、途中の変更を取り消し、理由を残す" do
    RenameJob.perform_later(@task, "豆乳を買う", error: "ArgumentError")
    QueuedJob.work_one
    assert_equal "牛乳を買う", @task.reload.title
    assert_equal "ArgumentError: だめでした", QueuedJob.sole.error
    assert_nil QueuedJob.work_one, "失敗したものを、勝手に繰り返さない"
  end

  test "retry_on があれば、時間をあけてやり直す。回数を使い切ったら、残す" do
    RenameJob.perform_later(@task, "豆乳を買う", error: "Timeout::Error")
    QueuedJob.work_one
    assert_equal [1, nil], [QueuedJob.count, QueuedJob.sole.error]
    assert_nil QueuedJob.work_one
    travel 1.minute
    QueuedJob.work_one
    assert_equal "Timeout::Error: だめでした", QueuedJob.sole.error
  end

  test "4 人が同時に働いても、1 件は 1 回だけ" do
    20.times { |number| RenameJob.perform_later(@task, "#{number} 回目") }
    done = Array.new(4) do
      Thread.new { ActiveRecord::Base.connection_pool.with_connection { Array.new(20) { QueuedJob.work_one&.id }.compact } }
    end.flat_map(&:value)
    assert_equal [20, 20, 0], [done.size, done.uniq.size, QueuedJob.count]
  end
end
```

合格したら、列を見張り続ける `bin/worker` を書き、`kill` で止めてみてください。いまの仕事を終えてから、止まるでしょうか。

**使い方のまとめ**

- `class TableQueueAdapter < ActiveJob::QueueAdapters::AbstractAdapter`：`enqueue(job)` と `enqueue_at(job, timestamp)` の 2 つを書けば、列として使える。`timestamp` は、1970 年からの秒数
- `job.serialize`：頼みの中身を、JSON にできる Hash にする
- `ActiveJob::Base.execute(payload)`：その Hash から仕事を作り直して、動かす
- `Time.zone.at(0)`：1970 年からの秒数を、時刻にする
- `transaction(requires_new: true) { … }`：外のトランザクションの中で、ここだけを取り消せるようにする
- `where(run_at: ..Time.current)`：「いままで」。始まりを書かない範囲

---

[前へ：第44章 Rails のテスト](ch44-rails-testing.md) ｜ [目次](../README.md) ｜ [次へ：第46章 キャッシュ](ch46-caching.md)
