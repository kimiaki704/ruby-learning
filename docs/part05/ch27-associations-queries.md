# 第 27 章　関連とクエリ：Active Record に SQL を書かせる

## この章のゴール

- 表どうしの関係を、`belongs_to` と `has_many` で書ける
- 書いたコードから、どんな SQL が出るかを予想できる
- N+1 問題を見つけ、`includes` で直せる
- よく使う条件に `scope` で名前を付け、つなげて使える
- 1 件ずつ処理してはいけない場面を見分けられる

## iOS の視点

SwiftData では、`project.tasks` と書くと、中身が必要になったときに読み込まれました。Active Record も同じです。**違うのは、その 1 回が、通信をまたぐ問い合わせになることです。** 画面に 50 行あり、1 行ごとに担当者の名前を出すと、気づかないうちに 50 回の往復が起きます。

第 23 章で、SQL を手で書いてこの問題を直しました。この章では、同じことを Active Record の言葉で書きます。便利な道具ほど、裏で何をしているかを見る習慣が大切です。

## 表を足す

プロジェクト、コメント、ラベルを足し、タスクとつなぎます。

![プロジェクトはタスクを持ち、タスクは担当者・コメント・ラベルとつながる](../images/ch27-1.png)

```ruby
# db/migrate/20261204110000_add_project_and_assignee_to_tasks.rb
class AddProjectAndAssigneeToTasks < ActiveRecord::Migration[8.1]
  def up
    add_reference :tasks, :project, foreign_key: true
    add_reference :tasks, :assignee, foreign_key: { to_table: :users }

    # すでにあるタスクは、1 つのプロジェクトにまとめる
    execute <<~SQL
      INSERT INTO projects (name, created_at, updated_at)
      SELECT 'はじめてのプロジェクト', now(), now() WHERE EXISTS (SELECT 1 FROM tasks);
      UPDATE tasks SET project_id = (SELECT min(id) FROM projects);
    SQL
    change_column_null :tasks, :project_id, false
  end

  def down
    remove_reference :tasks, :assignee
    remove_reference :tasks, :project
  end
end
```

```ruby
# db/migrate/20261204120000_create_comments.rb
class CreateComments < ActiveRecord::Migration[8.1]
  def change
    create_table :comments do |t|
      t.references :task, null: false, foreign_key: true
      t.references :author, null: false, foreign_key: { to_table: :users }
      t.text :body, null: false

      t.timestamps
    end
    add_column :tasks, :comments_count, :integer, null: false, default: 0
  end
end
```

```ruby
# db/migrate/20261204130000_create_labels.rb
class CreateLabels < ActiveRecord::Migration[8.1]
  def change
    create_table :labels do |t|
      t.string :name, null: false, index: { unique: true }

      t.timestamps
    end

    create_table :task_labels do |t|
      t.references :task, null: false, foreign_key: true, index: false
      t.references :label, null: false, foreign_key: true
      t.index %i[task_id label_id], unique: true

      t.timestamps
    end
  end
end
```

`t.references :task` は、`task_id` という列と、その索引を作ります。`foreign_key: true` で、外部キーの制約も付きます。

タスクとラベルは多対多です。間に `task_labels` を置き、同じ組み合わせが 2 つできないように、一意インデックスを付けました（第 20 章）。

## 関係を書く

```ruby
# app/models/project.rb
class Project < ApplicationRecord
  has_many :tasks, dependent: :destroy

  normalizes :name, with: ->(name) { name.squish }
  validates :name, presence: true, length: { maximum: 50 }

  scope :active, -> { where(archived_at: nil) }

  # 1 回の問い合わせで、タスクの数と終わった数も一緒に取り出す
  scope :with_progress, -> {
    left_joins(:tasks).group(:id).select(
      "projects.*",
      "count(tasks.id) AS tasks_count",
      "count(tasks.id) FILTER (WHERE tasks.status = 'done') AS done_count"
    )
  }
end
```

```ruby
# app/models/task.rb
class Task < ApplicationRecord
  belongs_to :project
  belongs_to :assignee, class_name: "User", optional: true
  has_many :comments, dependent: :destroy
  has_many :task_labels, dependent: :destroy
  has_many :labels, through: :task_labels

  enum :status, { todo: "todo", doing: "doing", done: "done" }, validate: true

  normalizes :title, with: ->(title) { title.squish }

  validates :title, presence: true, length: { maximum: 100 }
  validates :notes, length: { maximum: 5_000 }

  before_save :set_completed_at, if: :status_changed?

  scope :overdue, -> { not_done.where(due_on: ...Date.current) }
  scope :due_soon, ->(days = 3) { not_done.where(due_on: Date.current..days.days.from_now.to_date) }
  scope :by_due, -> { order(:due_on, :id) }
  # 終わっていないものを先に、締め切りの近い順。終わったものは、新しい順
  scope :for_list, -> { order(completed_at: :desc).by_due }
  scope :titled, ->(word) { where("tasks.title LIKE ?", "%#{sanitize_sql_like(word)}%") }

  def overdue?
    due_on.present? && due_on < Date.current && !done?
  end

  private

  def set_completed_at
    self.completed_at = done? ? Time.current : nil
  end
end
```

```ruby
# app/models/comment.rb
class Comment < ApplicationRecord
  belongs_to :task, counter_cache: true
  belongs_to :author, class_name: "User"

  validates :body, presence: true, length: { maximum: 2_000 }
end
```

```ruby
# app/models/user.rb
class User < ApplicationRecord
  has_many :assigned_tasks, class_name: "Task", foreign_key: :assignee_id, inverse_of: :assignee, dependent: :nullify
  has_many :comments, foreign_key: :author_id, inverse_of: :author, dependent: :restrict_with_error

  normalizes :name, with: ->(name) { name.squish }
  normalizes :email, with: ->(email) { email.strip.downcase }

  validates :name, presence: true, length: { maximum: 50 }
  validates :email, presence: true, uniqueness: true, format: { with: URI::MailTo::EMAIL_REGEXP, allow_blank: true }
end
```

| 書き方 | 意味 | 外部キーのある表 |
| --- | --- | --- |
| `belongs_to :project` | 1 つの相手を指す | 自分 |
| `has_many :tasks` | たくさんの相手から指される | 相手 |
| `has_one :profile` | 1 つの相手から指される | 相手 |
| `has_many :labels, through: :task_labels` | 間の表を通してつながる | 間の表 |

迷ったら、「`xxx_id` という列を持っているほうに `belongs_to`」と考えます。

- **`belongs_to` は、相手がいないと保存できない。** 担当者のように空でもよいものには、`optional: true` を付ける
- **`dependent:` で、親を消したときの動きを決める。** `:destroy` は子も 1 件ずつ消す。`:nullify` は外部キーを空にする。`:restrict_with_error` は、子がいるなら消させない
- **名前が規約どおりでないとき**は、`class_name` や `foreign_key` で教える。担当者は `User` だが、`assignee` と呼びたい

関係を書くと、メソッドが増えます。

```ruby
project.tasks                        # このプロジェクトのタスク
project.tasks.create!(title: "掃除")  # project_id が入った状態で作る
task.labels << label                 # 間の表に 1 行足す
task.assignee&.name                  # いなければ nil
```

`counter_cache: true` は、コメントの数を `tasks.comments_count` に持っておく仕組みです。一覧に件数を出すたびに数えなくて済みます。

## 問い合わせは、ぎりぎりまで待つ

`where` や `order` を書いても、SQL はまだ出ません。`each` や `to_a` で中身が必要になったときに、1 回だけ出ます。演習 23-6 の `Relation` と同じです。だから、条件をあとから足せます。

```ruby
tasks = project.tasks.not_done
tasks = tasks.titled(params[:q]) if params[:q].present?
tasks = tasks.order(:due_on).limit(20)
```

どんな SQL になるかは、`to_sql` か、`bin/rails console` に出るログで見られます。

| 書き方 | SQL |
| --- | --- |
| `where(status: "todo", assignee_id: nil)` | `status = 'todo' AND assignee_id IS NULL` |
| `where(id: [1, 2])` | `id IN (1, 2)` |
| `where(due_on: ...Date.current)` | `due_on < '2026-12-26'` |
| `where.not(status: "done")` | `status != 'done'` |
| `a.or(b)` | `a の条件 OR b の条件` |
| `where("price > ?", params[:min])` | 値は、分けて安全に渡される |
| `joins(:labels)` | `INNER JOIN` |
| `left_joins(:tasks)` | `LEFT OUTER JOIN` |
| `where.missing(:tasks)` | 相手が 1 件もないもの |
| `group(:status).count` | `GROUP BY`。結果は Hash |

`where("title = '#{params[:q]}'")` のように、文字列に値を埋め込んではいけません。Active Record を使っていても、これだけは第 23 章と同じ穴が開きます。

`where.not(status: "done")` は、`status` が `NULL` の行を落とします。第 18 章の罠は、ここにも残っています。

### 似ているメソッド

| 知りたいこと | 使うもの | すること |
| --- | --- | --- |
| 1 件でもあるか | `exists?` | 1 行だけ調べる |
| 件数 | `count` | いつも `COUNT` を実行 |
| 件数（一覧も使う） | `size` | 読み込み済みなら数えるだけ。まだなら `COUNT` |
| 値だけ欲しい | `pluck(:title)` | モデルを作らず、配列で返す |
| 全部を少しずつ | `find_each` | 1,000 件ずつ読む |

`Task.all.map(&:title)` は、10 万件のオブジェクトを作ってから、ほとんどを捨てます。`Task.pluck(:title)` なら、必要な列だけです。`Task.all.each` も、全部をメモリーに載せます。大量の行には `find_each` を使ってください。

## 名前の付いた条件：scope

`Task` に書いた `scope` は、よく使う条件に名前を付けたものです。

```ruby
project.tasks.overdue.by_due
```

`where(due_on: ...Date.current)` を 5 か所に書くと、「終わったものは除く」という条件が、どこかで抜けます。名前を付けておけば、決まりは 1 か所です。

`-> { }` で包むのは、呼ばれるたびに計算するためです。包まないと、サーバーが起動した日の日付のまま、何日も動き続けます。

## N+1 問題

一覧に、担当者の名前を出します。

```ruby
project.tasks.each { |task| puts task.assignee&.name }
```

```text
Task Load  SELECT "tasks".* FROM "tasks" WHERE "tasks"."project_id" = 2 ORDER BY "tasks"."id" ASC
User Load  SELECT "users".* FROM "users" WHERE "users"."id" = 2 LIMIT 1
User Load  SELECT "users".* FROM "users" WHERE "users"."id" = 3 LIMIT 1
CACHE User Load  SELECT "users".* FROM "users" WHERE "users"."id" = 2 LIMIT 1
```

タスクの数だけ、`users` を引きに行っています。使う相手を、先に伝えます。

```ruby
project.tasks.includes(:assignee).each { |task| puts task.assignee&.name }
```

```text
Task Load  SELECT "tasks".* FROM "tasks" WHERE "tasks"."project_id" = 2 ORDER BY "tasks"."id" ASC
User Load  SELECT "users".* FROM "users" WHERE "users"."id" IN (2, 3)
```

第 23 章で、`ANY` を使って手で書いたものと同じ形です。

**動かせる図**：[N+1](https://kimiaki704.github.io/ruby-learning/part05/ch27-associations-queries.html#ch27-nplus)

| メソッド | 方法 | 使いどころ |
| --- | --- | --- |
| `preload` | 表ごとに 1 回ずつ問い合わせる | 表示に使うだけのとき |
| `eager_load` | `LEFT JOIN` で 1 回にする | 相手の列で絞り込むとき |
| `includes` | どちらかを Rails が選ぶ | 迷ったら、まずこれ |

いくつもつなげられます。`includes(:assignee, :labels, comments: :author)` は、コメントと、その書いた人まで読みます。

### 見逃さない仕組み

N+1 は、手元の 3 件のデータでは遅くなりません。仕組みで見つけます。

**ログを見る。** 似た `SELECT` が並んでいたら、N+1 です。

**テストで数える。** 問い合わせの回数を確かめるテストを書けます。

```ruby
# test/models/task_query_test.rb（一部）
test "一覧は、件数が増えても問い合わせの数が変わらない" do
  3.times { |i| projects(:home).tasks.create!(title: "タスク#{i}", assignee: users(:sato), labels: [labels(:urgent)]) }
  assert_queries_count(4) do
    projects(:home).tasks.includes(:assignee, :labels).each do |task|
      [task.title, task.assignee&.name, task.labels.map(&:name)]
    end
  end
end
```

4 回の内訳は、タスク、担当者、間の表、ラベルです。タスクを何件に増やしても、4 のままです。

**止める。** `strict_loading` を付けると、先に読んでいない相手に触れた瞬間に例外になります。

```text
>> Task.strict_loading.first.assignee
ActiveRecord::StrictLoadingViolationError: `Task` is marked for strict_loading.
The User association named `:assignee` cannot be lazily loaded.
```

## 数えるのは、データベースの仕事

プロジェクトの一覧に「12 件中 5 件」と出したい。`project.tasks.count` と `project.tasks.done.count` を呼ぶと、1 行に 2 回ずつ問い合わせます。

`Project.with_progress` は、第 19 章の `LEFT JOIN` と `FILTER` で、1 回にまとめます。`AS tasks_count` と名前を付けた列は、`project.tasks_count` で読めます。

```ruby
# test/models/task_query_test.rb（一部）
test "プロジェクトの進み具合を、1 回で取り出す" do
  tasks(:milk).done!
  assert_queries_count(1) do
    rows = Project.with_progress.order(:id).to_h { |project| [project.name, [project.done_count, project.tasks_count]] }
    assert_equal({ "家のこと" => [1, 2], "仕事" => [1, 1] }, rows)
  end
end
```

Active Record で書きにくいときは、無理をせず SQL を書いてください。`select` や `from` の一部だけを SQL にすることも、`Task.find_by_sql` で全部を書くこともできます。

## まとめて書く

1 万件のタスクを終わらせるのに、`each { |task| task.done! }` と書くと、1 件ごとに `BEGIN`・`UPDATE`・`COMMIT` で、3 万回ほどの往復になります。

```ruby
project.tasks.not_done.update_all(status: "done", completed_at: Time.current)
Task.insert_all(rows)                               # rows は Hash の配列
Label.upsert_all(rows, unique_by: :name)            # あれば更新、なければ追加
```

どれも 1 回の SQL です。ただし、検証もコールバックも動きません。`completed_at` を自分で入れているのは、そのためです。

## トランザクションとロック

第 22 章で学んだことは、次のように書きます。

```ruby
Task.transaction do                                 # BEGIN 〜 COMMIT
  task.done!
  project.update!(archived_at: Time.current)
end

task.with_lock { task.update!(status: "doing") }    # FOR UPDATE で押さえる
```

ブロックの中で例外が起きると、`ROLLBACK` されて、例外はそのまま外へ出ます。`save` は失敗しても例外を投げないので、中では `save!` を使います。

表に `lock_version` という整数の列を作ると、楽観的ロックも自動で効きます。古い画面から上書きしようとすると、`ActiveRecord::StaleObjectError` になります。

## まとめ

- `xxx_id` を持つほうが `belongs_to`。消えるときの動きを `dependent:` で決める
- 問い合わせは、中身が必要になるまで出ない。`to_sql` とログで確かめる
- 一覧で相手に触れるなら `includes`。回数をテストで固定する
- よく使う条件は `scope` にする。日付は `-> { }` で包む
- 数える、まとめて書くのは、SQL 1 回に任せる

## 演習課題

### 27-1 ★ 何回問い合わせるか

プロジェクトが 10 件、タスクがそれぞれ 20 件あります。問い合わせは何回ですか。

```ruby
① Project.all.each { |project| puts project.name }
② Project.all.each { |project| puts project.tasks.count }
③ Project.includes(:tasks).each { |project| puts project.tasks.size }
④ Project.includes(:tasks).each { |project| puts project.tasks.count }
⑤ Project.includes(:tasks).each { |project| puts project.tasks.not_done.to_a.size }
```

### 27-2 ★ 関係を書く

次の関係を、モデルと外部キーで表してください。

1. 本と著者。1 冊に何人もの著者がいる
2. 利用者と、その人の設定。設定は 1 人に 1 つ
3. 利用者どうしのフォロー
4. 社員と上司。上司も社員
5. 写真とコメント、記事とコメント。コメントの表は 1 つにしたい

### 27-3 ★★ 絞り込み

`Task.filter_by(status:, assignee_id:, label:, q:)` を書いてください。渡されなかった条件、空の条件、知らない値は、無視します。

```ruby
# test/models/filter_test.rb
require "test_helper"

class FilterTest < ActiveSupport::TestCase
  test "渡された条件だけで絞る" do
    assert_equal 3, Task.filter_by.count
    assert_equal [tasks(:report)], Task.filter_by(status: "done")
    assert_equal [tasks(:milk)], Task.filter_by(label: "買い物", assignee_id: users(:yamada).id, q: "牛乳")
    assert_empty Task.filter_by(status: "done", label: "買い物")
  end

  test "空や、知らない値は無視する" do
    assert_equal 3, Task.filter_by(status: "deleted", label: "", q: "").count
  end

  test "1 回の問い合わせで済み、行も増えない" do
    tasks(:milk).labels << labels(:urgent)
    assert_queries_count(1) { assert_equal 1, Task.filter_by(label: "買い物").to_a.size }
  end
end
```

ヒント：`scope` の中で `nil` を返すと、「絞り込まない」という意味になります。

### 27-4 ★★ 全部のラベルを持つ

「買い物」と「急ぎ」の、両方が付いたタスクを探してください。

```ruby
# test/models/label_query_test.rb
require "test_helper"

class LabelQueryTest < ActiveSupport::TestCase
  test "全部のラベルを持つタスク" do
    tasks(:bill).labels = [labels(:shopping), labels(:urgent)]
    assert_equal [tasks(:bill)], Task.labeled_all("買い物", "急ぎ")
    assert_equal 2, Task.labeled_all("買い物").count
  end

  test "ラベルのないタスク" do
    assert_equal [tasks(:bill), tasks(:report)].sort_by(&:id), Task.unlabeled.sort_by(&:id)
  end
end
```

`joins(:labels).where(labels: { name: ["買い物", "急ぎ"] })` では、なぜだめなのでしょうか。

**使い方のまとめ**

- `.group(:task_id).having("count(*) = ?", 2)`：まとめたあとの数で絞り込む。SQL の `HAVING` にあたる

### 27-5 ★★ 忙しさを調べる

メンバーごとに、終わっていないタスクの数と、締め切りを過ぎた数を、1 回の問い合わせで出してください。

```ruby
# test/models/workload_test.rb
require "test_helper"

class WorkloadTest < ActiveSupport::TestCase
  test "人ごとの残りと、遅れている数を 1 回で取り出す" do
    tasks(:bill).update!(assignee: users(:yamada))
    assert_queries_count(1) do
      rows = User.with_workload.to_h { |user| [user.name, [user.open_count, user.overdue_count]] }
      assert_equal({ "山田" => [2, 1], "佐藤" => [0, 0] }, rows)
    end
  end
end
```

**使い方のまとめ**

- `sanitize_sql(["due_on < ?", Date.current])`：`?` に値を安全に入れた、SQL の文字列を作る。`select` のように、値を別に渡せない所で使う

### 27-6 ★★★ 親子のタスク

タスクの下に、タスクをぶら下げられるようにします。何段あっても、1 回の問い合わせで全部を取り出します。

```ruby
# test/models/tree_test.rb
require "test_helper"

class TreeTest < ActiveSupport::TestCase
  setup do
    @trip = projects(:home).tasks.create!(title: "旅行の準備")
    @pack = projects(:home).tasks.create!(title: "荷造り", parent: @trip)
    @shoes = projects(:home).tasks.create!(title: "靴を洗う", parent: @pack)
  end

  test "何段でも、1 回で取り出す" do
    assert_queries_count(1) { assert_equal [@pack, @shoes], @trip.descendants.order(:id).to_a }
    assert_empty @shoes.descendants
  end

  test "輪にはできない" do
    assert_not @trip.update(parent: @shoes)
    assert_not @trip.update(parent: @trip)
    assert @shoes.update(parent: @trip)
  end

  test "親を消すと、下も消える" do
    assert_difference("Task.count", -3) { @trip.destroy! }
  end
end
```

SQL の `WITH RECURSIVE` を調べてください。Active Record では `with_recursive` と書きます。輪ができてしまうと、何が起きますか。

**使い方のまとめ**

`WITH RECURSIVE` は、前の段の結果から、次の段を作ります。

```sql
WITH RECURSIVE numbers AS (
  SELECT 1 AS n                            -- はじめの段
  UNION ALL
  SELECT n + 1 FROM numbers WHERE n < 5    -- 前の段から、次の段を作る
)
SELECT n FROM numbers;                     -- 1、2、3、4、5
```

- `Task.with_recursive(tree: [はじめの段, 前の段から作る段])`：同じことを、`Task.where(…)` のような問い合わせを 2 つ並べて書く。結果は、`tree` という名前の表として使える
- `parent_id_changed?`：その項目を変えたか
- `persisted?`：もう保存してある行か

---

[前へ：第26章 モデルとマイグレーション](ch26-models-migrations.md) ｜ [目次](../README.md) ｜ [次へ：第28章 ビューとフォーム](ch28-views-forms.md)
