# 第 29 章　設計：太ったクラスを分ける

## この章のゴール

- コードを、コントローラ・モデル・それ以外のどこに置くかを、理由を付けて選べる
- 共通の性質を concern に、値の意味を小さなクラスに分けられる
- 複数のモデルにまたがる画面を、フォームオブジェクトで作れる
- 1 つの作業を、サービスとして独立させ、データベースなしでも考えられる
- 分けないほうがよい場面を見分けられる

## iOS の視点

`UIViewController` に何でも書くと、2,000 行の「太ったコントローラ」になりました。そこで、表示の計算を ViewModel へ、業務の手順を UseCase へ移しました。

Rails でも、同じ道をたどります。最初にコントローラが太り、モデルへ移すと、今度はモデルが太ります。そこから先は、Rails は置き場所を決めてくれません。設計するのは、自分です。

## まず、モデルへ

次のコードは、コントローラに業務の決まりが漏れています。

```ruby
def create
  @task.status = "done"
  @task.completed_at = Time.current
  @task.save
  redirect_to @task.project
end
```

「終わったら時刻を入れる」という決まりは、画面がなくても成り立ちます。API から終わらせても、まとめて終わらせても、同じはずです。だから `Task` に置き、コントローラは `@task.done!` と頼むだけにしました（第 26 章）。

見分ける質問は 1 つです。**「この決まりは、画面がなくても要るか」。** 要るなら、モデルに移します。

## 置き場所の選び方

`Task` や `Project` に、関係の薄いコードが増えてきたら、次の表で考えます。

| 中身 | 形 | 例 |
| --- | --- | --- |
| いくつかのモデルに共通の性質 | concern | しまう、並べる、検索できる |
| 意味を持つ値 | 小さな値のクラス | 金額、進み具合、くり返しの決まり |
| 画面 1 つで、複数のモデルを作る | フォームオブジェクト | 会員登録、最初のタスクもまとめて作る |
| 複数のモデルや外部にまたがる、1 つの作業 | サービス | CSV の取り込み、支払い |
| 込み入った絞り込み | scope、または問い合わせのクラス | 検索画面 |

どれも、`app/models` に置いて構いません。モデルとは「業務を表すもの」であり、表と 1 対 1 とは限らないからです。

## concern：共通の性質

プロジェクトを、消さずにしまっておけるようにします。同じことを、あとでほかのモデルにも使いたくなりそうです。

```ruby
# app/models/concerns/archivable.rb
# archived_at を持つモデルを、消さずにしまっておけるようにする
module Archivable
  extend ActiveSupport::Concern

  included do
    scope :active, -> { where(archived_at: nil) }
    scope :archived, -> { where.not(archived_at: nil) }
  end

  def archived? = archived_at.present?
  def archive! = update!(archived_at: archived_at || Time.current)
  def unarchive! = update!(archived_at: nil)
end
```

`Archivable`（しまえる）のように、**性質を表す名前**にします。`included do` の中は、読み込んだ側のクラスで実行されます。`scope` や `validates` は、ここに書きます。第 10 章の `Module#included` を、使いやすくしたものです。

concern は、長いファイルを短く見せるための道具ではありません。`Task` の後ろ半分を `TaskMethods` という concern に移しても、読む人は 2 つのファイルを行き来するだけです。

## 値に名前を付ける

「12 件中 5 件」という表示を、あちこちで計算していました。0 件のときに 0 で割る失敗も起きがちです。

```ruby
# app/models/progress.rb
# 進み具合を表す値。0 件のときの割り算を、ここだけで考える
Progress = Data.define(:done, :total) do
  def percent = total.zero? ? 0 : done * 100 / total
  def complete? = total.positive? && done == total
  def to_s = "#{total} 件中 #{done} 件"
end
```

```ruby
# app/models/project.rb
class Project < ApplicationRecord
  include Archivable

  has_many :tasks, dependent: :destroy

  normalizes :name, with: ->(name) { name.squish }
  validates :name, presence: true, length: { maximum: 50 }

  # 1 回の問い合わせで、タスクの数と終わった数も一緒に取り出す
  scope :with_progress, -> {
    left_joins(:tasks).group(:id).select(
      "projects.*",
      "count(tasks.id) AS tasks_count",
      "count(tasks.id) FILTER (WHERE tasks.status = 'done') AS done_count"
    )
  }

  # with_progress で取り出していれば、それを使う。なければ数える
  def progress
    return Progress.new(done: done_count, total: tasks_count) if has_attribute?(:tasks_count)

    counts = tasks.group(:status).count
    Progress.new(done: counts.fetch("done", 0), total: counts.values.sum)
  end
end
```

`Data` で作った値は、中身が同じなら等しく、あとから変わりません（第 10 章）。割り算の注意も、文の形も、1 か所にまとまりました。テストに、データベースは要りません。

## フォームオブジェクト：画面に合わせた入れ物

新しいプロジェクトの画面で、最初のタスクも 1 行に 1 件ずつ書けるようにします。画面は 1 つ、保存するモデルは 2 種類です。

`Project` に `task_titles` という列はありません。かといって、コントローラに書くと太ります。そこで、画面の形に合わせたクラスを作ります。

```ruby
# app/models/project_draft.rb
# プロジェクトと、最初のタスクを、1 つの画面でまとめて作る
class ProjectDraft
  include ActiveModel::Model
  include ActiveModel::Attributes

  MAX_TASKS = 50

  attribute :name, :string
  attribute :task_titles, :string, default: ""  # 1 行に 1 件

  attr_reader :project

  validate :project_is_valid
  validate :tasks_are_valid

  def save
    build
    return false if invalid?

    project.save!  # 中のタスクも、一緒に保存される
    true
  end

  private

  def titles = task_titles.lines.map(&:squish).compact_blank

  def build
    @project = Project.new(name: name)
    titles.each { |title| @project.tasks.new(title: title) }
  end

  def project_is_valid
    project.validate
    project.errors.where(:name).each { |error| errors.add(:name, error.message) }
  end

  def tasks_are_valid
    errors.add(:task_titles, :too_many, count: MAX_TASKS) if project.tasks.size > MAX_TASKS
    project.tasks.each.with_index(1) do |task, number|
      task.errors.where(:title).each { |error| errors.add(:task_titles, "の #{number} 行目#{error.message}") }
    end
  end
end
```

- `ActiveModel::Model` を入れると、`form_with`、検証、エラー文が、ふつうのモデルと同じように使える
- `ActiveModel::Attributes` の `attribute` は、型を持った項目を作る
- 中の `Project` や `Task` の検証を、そのまま使う。「100 文字まで」という決まりを、2 か所に書かない

コントローラは、いつもの形のままです。

```ruby
# app/controllers/projects_controller.rb（一部）
def new
  @draft = ProjectDraft.new
end

def create
  @draft = ProjectDraft.new(params.expect(project_draft: [:name, :task_titles]))
  if @draft.save
    redirect_to @draft.project, notice: t("notices.created", name: @draft.project.name)
  else
    render :new, status: :unprocessable_content
  end
end
```

```erb
<%# app/views/projects/new.html.erb %>
<% content_for :title, "新しいプロジェクト" %>
<h1>新しいプロジェクト</h1>
<%= form_with model: @draft, url: projects_path do |form| %>
  <%= render "shared/errors", record: @draft %>
  <p>
    <%= form.label :name %>
    <%= form.text_field :name, required: true, maxlength: 50 %>
  </p>
  <p>
    <%= form.label :task_titles %>
    <%= form.text_area :task_titles, rows: 6, placeholder: "1 行に 1 件ずつ" %>
  </p>
  <%= form.submit "作る" %>
<% end %>
```

```ruby
# test/models/project_draft_test.rb
require "test_helper"

class ProjectDraftTest < ActiveSupport::TestCase
  test "プロジェクトとタスクを、まとめて作る" do
    draft = ProjectDraft.new(name: "旅行", task_titles: "宿を探す\r\n\r\n  切符を買う  ")
    assert_difference({ "Project.count" => 1, "Task.count" => 2 }) { assert draft.save }
    assert_equal %w[宿を探す 切符を買う], draft.project.tasks.map(&:title)
  end

  test "1 つでもおかしければ、何も作らず、行の番号で知らせる" do
    draft = ProjectDraft.new(name: "", task_titles: "宿を探す\n#{"あ" * 101}")
    assert_no_difference(["Project.count", "Task.count"]) { assert_not draft.save }
    assert_equal ["プロジェクト名を入力してください", "最初のタスクの 2 行目は100文字以内で入力してください"], draft.errors.full_messages
  end

  test "多すぎるときは断る" do
    draft = ProjectDraft.new(name: "旅行", task_titles: "準備\n" * 51)
    assert_not draft.save
    assert_includes draft.errors.full_messages, "最初のタスクは 50 件までです"
  end
end
```

テストの `\r\n` は、書き間違いではありません。ブラウザの `<textarea>` は、改行を `\r\n` で送ってきます。`lines` と `squish` で、どちらの改行でも同じ結果になるようにしました。

## サービス：1 つの作業に、1 つのクラス

CSV の取り込みのように、1 つのモデルに収まらない作業は、独立したクラスにします。形は、次のようにそろえておくと読みやすくなります。

```ruby
result = TaskCsvImport.new(project, text).call
if result.success?
  redirect_to project, notice: "#{result.tasks.size} 件を取り込みました"
else
  @errors = result.errors
  render :new, status: :unprocessable_content
end
```

- **名前は作業を表す名詞。** `TaskCsvImport`、`Checkout`。`TaskManager` や `TaskHelper` は、何でも入る箱になる
- **材料は `initialize` で、実行は `call` で。** 途中の状態を、外から変えさせない
- **結果を返す。** 失敗しうる作業は、成功したか・何が悪かったかを、まとめて返す
- **画面を知らない。** `params`、`session`、`redirect_to` を中で使わない。だから、コマンドからもジョブからも呼べる

中身は、演習 29-3 で書きます。

### コールバックの代わりに

第 26 章で、メールの送信をコールバックに書かないように言いました。サービスなら、起きることが上から順に読めます。

```ruby
def call
  Task.transaction do
    @task.done!
    create_next if @task.repeat_rule.present?
  end
  TaskMailer.with(task: @task).completed.deliver_later
end
```

`transaction` の外に送信を置いたのは、確定する前に送らないためです。取り消されたのに「終わりました」と届くのを防ぎます。

## 分けすぎない

設計の話を読むと、何でも分けたくなります。しかし、分けることにも代償があります。ファイルが増え、行き来が増え、「どこにあるのか」を覚えることが増えます。

- 3 行で済む処理に、サービスは要らない。`@task.done!` を呼べばよい
- 同じ形が 2 回出てきても、まだ待つ。3 回目に、本当に同じ理由で変わるものかを見てからまとめる
- すべてのアクションにサービスを 1 つずつ、という決まりは作らない。`Task` がただの入れ物になり、決まりが散らばる

先に正しく動くコードを書き、テストで守り、苦しくなった場所だけを分ける。リファクタリングは、テストがあるからできます。

アプリそのものを、小さなサービスに分けて別々に動かす形もあります。**マイクロサービス**と呼びます。分けた所では、メソッドの呼び出しが、遅れたり失敗したりする通信に変わります。人が増え、別々に出したくなるまでは、1 つのまま（**モノリス**）で十分です。

## まとめ

- 画面がなくても要る決まりは、モデルへ
- 共通の性質は concern、意味のある値は小さなクラス
- 画面とモデルの形が違うときは、フォームオブジェクト
- いくつものモデルにまたがる作業は、結果を返すサービス
- 苦しくなってから分ける。形をそろえるために分けない

## 演習課題

### 29-1 ★ 置き場所を選ぶ

次の処理は、どの形にしますか。理由も書いてください。

1. 会員登録の画面で、`User` と `Company` を同時に作る
2. 記事・写真・コメントの、どれにも「いいね」を付けられる
3. 住所を「〒123-4567 東京都…」の形にする
4. 外部の決済サービスを呼び、成功したら注文を確定し、領収書を送る
5. 期間が重なっているかを調べる
6. プロジェクトの名前を変える

### 29-2 ★★ 太ったコントローラ

次のコードの問題を、8 つ以上見つけてください。動きの誤り、安全、置き場所のどれでも構いません。そのうえで、どう分けるかを、クラスの名前と役割で答えてください。

```ruby
# fat_controller.rb
class OrdersController < ApplicationController
  def create
    if params[:items].blank?
      flash[:alert] = "商品を選んでください"
      return redirect_to(cart_path)
    end
    total = 0
    params[:items].each do |id, quantity|
      total += Product.find(id).price * quantity.to_i
    end
    total = (total * 0.9).to_i if current_user.orders.count >= 10
    order = Order.create(user: current_user, total: total, status: "pending")
    params[:items].each do |id, quantity|
      Product.find(id).decrement!(:stock, quantity.to_i)
      OrderItem.create(order: order, product_id: id, quantity: quantity)
    end
    OrderMailer.confirmed(order).deliver_now
    redirect_to order, notice: "#{total.to_s.gsub(/(\d)(?=(\d{3})+$)/, '\1,')} 円の注文を受け付けました"
  end
end
```

### 29-3 ★★ CSV の取り込み

`Gemfile` に `gem "csv", "3.3.7"` を足して、サービスを書いてください。

```ruby
# test/models/task_csv_import_test.rb
require "test_helper"

class TaskCsvImportTest < ActiveSupport::TestCase
  test "タスクを足す。先頭の印や空行は気にしない" do
    result = import("\uFEFFタイトル,締め切り,担当\n掃除,2027-01-10,山田\n\n\"洗濯, 物干し\",,\n")
    assert_predicate result, :success?
    assert_equal [["掃除", Date.new(2027, 1, 10), "山田"], ["洗濯, 物干し", nil, nil]],
                 result.tasks.map { |task| [task.title, task.due_on, task.assignee&.name] }
  end

  test "おかしな行が 1 つでもあれば、行の番号を知らせ、何も足さない" do
    assert_no_difference("Task.count") do
      result = import("タイトル,締め切り,担当\n掃除,2027-01-10,山田\n,来週,田中\n")
      assert_not result.success?
      assert_equal ["3 行目: タイトルを入力してください", "3 行目: 締め切りは不正な値です", "3 行目: 担当「田中」はメンバーにいません"], result.errors
    end
  end

  test "読めないファイルでも、例外にしない" do
    ["名前\n掃除\n", "タイトル\n\"掃除\n", "タイトル\n掃除".encode("Shift_JIS")].each do |text|
      assert_equal 1, import(text).errors.size, text.inspect
    end
  end

  test "人を探す問い合わせは、行が増えても 1 回" do
    text = "タイトル,担当\n" + "掃除,山田\n洗濯,佐藤\n" * 10
    assert_queries_match(/SELECT "users"/, count: 1) { import(text) }
  end

  private

  def import(text) = TaskCsvImport.new(projects(:home), text).call
end
```

**使い方のまとめ**

- `CSV.parse(text, headers: true, skip_blanks: true)`：1 行目を列の名前として読み、空の行を飛ばす
- `User.where(name: names).index_by(&:name)`：`{ "山田" => user, … }` の形にする。1 回の問い合わせで、あとから名前で引ける
- `"CSV::MalformedCSVError".demodulize` → `"MalformedCSVError"`：`::` で区切った、最後の名前

### 29-4 ★★ ラベルを文字列で

`task.label_names = "買い物, 急ぎ"` と書くと、ラベルが付くようにします。なければ作ります。ほかのモデルでも使えるように、concern にしてください。

```ruby
# test/models/labelable_test.rb
require "test_helper"

class LabelableTest < ActiveSupport::TestCase
  test "文字列で読み書きし、なければ作る" do
    task = tasks(:milk)
    assert_equal "買い物", task.label_names
    assert_difference("Label.count", 1) { task.update!(label_names: " 買い物、 牛乳 ,,買い物") }
    assert_equal "牛乳, 買い物", task.reload.label_names
  end

  test "ほかの検証に失敗したら、ラベルも作らない" do
    assert_no_difference("Label.count") { assert_not tasks(:milk).update(title: "", label_names: "新しい") }
    assert_equal "新しい", tasks(:milk).label_names
  end

  test "触らなければ、そのまま" do
    tasks(:milk).update!(title: "豆乳を買う")
    assert_equal [labels(:shopping)], tasks(:milk).reload.labels.to_a
  end
end
```

2 つ目のテストが、つまずきやすいところです。`label_names=` の中ですぐに `Label` を作ると、何が困りますか。

**使い方のまとめ**

- `Label.find_or_create_by!(name: "急ぎ")`：あれば見つけ、なければ作る

### 29-5 ★★ くり返しの決まり

毎日・毎週・毎月の、次の日を求める値のクラスを作ります。

```ruby
# test/models/task_completion_test.rb（一部）
class RepeatRuleTest < ActiveSupport::TestCase
  test "次の日を求める" do
    assert_equal Date.new(2027, 1, 1), RepeatRule.parse("daily").next_after(Date.new(2026, 12, 31))
    assert_equal Date.new(2027, 1, 2), RepeatRule.parse("weekly").next_after(Date.new(2026, 12, 26))
  end

  test "月末は、短い月では最後の日になり、長い月で元に戻る" do
    rule = RepeatRule.parse("monthly:31")
    days = [Date.new(2027, 1, 31)]
    3.times { days << rule.next_after(days.last) }
    assert_equal %w[2027-01-31 2027-02-28 2027-03-31 2027-04-30], days.map(&:iso8601)
  end
end
```

1 月 31 日の次が 2 月 28 日なら、その次は 3 月 28 日でしょうか、31 日でしょうか。

### 29-6 ★★★ 終わったら、次を作る

くり返すタスクを終わらせると、次のタスクができるようにします。`tasks` に `repeat_rule` という文字列の列を足し、`"weekly"` や `"monthly:31"` を入れます。

```ruby
# test/models/task_completion_test.rb（一部）
class TaskCompletionTest < ActiveSupport::TestCase
  test "くり返すタスクは、次の 1 件を作る" do
    tasks(:milk).update!(repeat_rule: "weekly", due_on: "2026-12-26")
    following = TaskCompletion.new(tasks(:milk)).call
    assert_predicate tasks(:milk).reload, :done?
    assert_equal ["牛乳を買う", Date.new(2027, 1, 2), "todo"], following.values_at(:title, :due_on, :status)
    assert_equal ["買い物"], following.labels.map(&:name)
  end

  test "2 回押しても、次は 1 件だけ" do
    tasks(:milk).update!(repeat_rule: "daily")
    assert_difference("Task.count", 1) { 2.times { TaskCompletion.new(tasks(:milk)).call } }
  end

  test "くり返さないタスクは、終わるだけ" do
    assert_no_difference("Task.count") { assert_nil TaskCompletion.new(tasks(:milk)).call }
  end
end
```

コールバックで書いた場合と比べて、どちらが読みやすいかも考えてください。

**使い方のまとめ**

- `task.slice(:title, :notes)`：選んだ項目だけを Hash で取り出す。キーは文字列
- `{ "title" => "掃除" }.symbolize_keys` → `{title: "掃除"}`：キーをシンボルにする。`**` でキーワード引数として渡せるようになる

---

[前へ：第28章 ビューとフォーム](ch28-views-forms.md) ｜ [目次](../README.md) ｜ [次へ：第30章 デバッグ](ch30-debugging.md)
