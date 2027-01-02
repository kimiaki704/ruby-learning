# 第 26 章　モデルとマイグレーション：データの決まりを 1 か所に

## この章のゴール

- マイグレーションで表を変え、戻せる
- 検証・整形・列挙型で、データの決まりをモデルに書ける
- 検証と、データベースの制約の役割を分けられる
- コールバックを使ってよい場面と、いけない場面を区別できる
- 動いているサービスを止めずに、表を変えられる

## iOS の視点

SwiftData の `@Model` を付けたクラスは、プロパティがそのまま保存の形になります。Active Record は逆です。**先に表があり、クラスは表を見て列を知ります。** だから、モデルのファイルを開いても、列の一覧は書いてありません。`db/schema.rb` を見ます。

形を変える手順も違います。アプリの保存形式は、更新したときに端末ごとに変わりました。サーバーのデータベースは 1 つです。しかも、変えている間も、古いコードと新しいコードが同時に動いています。この章の後半は、その話です。

## マイグレーション

表の変更は、1 つずつファイルにします。演習 23-4 で作った仕組みの、本物です。

```bash
bin/rails generate model User name:string email:string:uniq
bin/rails generate migration AddDetailsToTasks notes:text due_on:date status:string completed_at:datetime
```

ひな形ができたら、必ず手を入れます。何もしないと、`NULL` を許す列ばかりになるからです。

```ruby
# db/migrate/20261202100000_create_users.rb
class CreateUsers < ActiveRecord::Migration[8.1]
  def change
    create_table :users do |t|
      t.string :name, null: false
      t.string :email, null: false, index: { unique: true }

      t.timestamps
    end
  end
end
```

```ruby
# db/migrate/20261202110000_add_details_to_tasks.rb
class AddDetailsToTasks < ActiveRecord::Migration[8.1]
  def change
    add_column :tasks, :notes, :text, null: false, default: ""
    add_column :tasks, :due_on, :date
    add_column :tasks, :status, :string, null: false, default: "todo"
    add_column :tasks, :completed_at, :datetime
    add_check_constraint :tasks, "status IN ('todo', 'doing', 'done')", name: "tasks_status_check"
  end
end
```

| コマンド | すること |
| --- | --- |
| `bin/rails db:migrate` | まだ実行していないものを、番号の順に実行 |
| `bin/rails db:rollback` | 最後の 1 つを取り消す |
| `bin/rails db:migrate:status` | どこまで実行したかを見る |
| `bin/rails db:prepare` | なければ作り、あれば進める |

`change` に書くと、逆向きの操作を Rails が考えてくれます。考えられないときは、`up` と `down` に分けます。**書いたら、必ず一度 `db:rollback` を試してください。** 戻せないことに、本番で気づきたくはありません。

実行すると、`db/schema.rb` が書き換わります。いまの表の形をまとめたファイルです。マイグレーションと一緒に、Git に入れます。

一度みんなに配ったマイグレーションは、書き換えません。すでに実行した人の手元では、二度と実行されないからです。間違えたら、直すためのものを新しく足します。

## モデルに決まりを書く

```ruby
# app/models/task.rb
class Task < ApplicationRecord
  enum :status, { todo: "todo", doing: "doing", done: "done" }, validate: true

  normalizes :title, with: ->(title) { title.squish }

  validates :title, presence: true, length: { maximum: 100 }
  validates :notes, length: { maximum: 5_000 }

  before_save :set_completed_at, if: :status_changed?

  def overdue?
    due_on.present? && due_on < Date.current && !done?
  end

  private

  def set_completed_at
    self.completed_at = done? ? Time.current : nil
  end
end
```

これだけで、`tasks` の列が全部メソッドになります。中でしていることは、`MiniRecord` と同じです。

### 検証

```text
>> task = Task.new(title: "")
>> task.save
=> false
>> task.errors.full_messages
=> ["タイトルを入力してください"]
>> task.save!
ActiveRecord::RecordInvalid: バリデーションに失敗しました: タイトルを入力してください
```

| メソッド | 検証に失敗すると | 使いどころ |
| --- | --- | --- |
| `save`、`update` | `false` を返す | 利用者の入力。画面を出し直す |
| `save!`、`create!`、`update!` | 例外を投げる | 失敗するはずのない処理 |
| `update_columns`、`update_all`、`insert_all` | **検証しない** | 大量の処理。コールバックも動かない |

`save` の戻り値を見ずに使うのが、よくある間違いです。失敗しても、誰も気づきません。`if` で受けないなら、`!` の付いたほうを使ってください。

よく使う検証は、次のとおりです。

```ruby
validates :title, presence: true, length: { maximum: 100 }
validates :email, uniqueness: true, format: { with: URI::MailTo::EMAIL_REGEXP }
validates :price, numericality: { only_integer: true, greater_than_or_equal_to: 0 }
validates :ends_on, comparison: { greater_than: :starts_on }
validates :reason, presence: true, if: :rejected?
validate :own_rule                              # 自分で書いたメソッドを呼ぶ
```

エラー文の「タイトル」という名前は、`config/locales/ja.yml` に書きます。

```yaml
# config/locales/ja.yml
ja:
  activerecord:
    models:
      task: タスク
      user: 利用者
    attributes:
      task:
        title: タイトル
        notes: メモ
        due_on: 締め切り
        status: 状態
      user:
        name: 名前
        email: メールアドレス
```

### 整形

`normalizes` は、値を入れたときに形をそろえます。前後の空白を取る、小文字にする、といった処理を、使う側が忘れても必ず通ります。`User.find_by(email: "Yamada@example.com")` のように、探すときにも効きます。

```ruby
# app/models/user.rb
class User < ApplicationRecord
  normalizes :name, with: ->(name) { name.squish }
  normalizes :email, with: ->(email) { email.strip.downcase }

  validates :name, presence: true, length: { maximum: 50 }
  validates :email, presence: true, uniqueness: true, format: { with: URI::MailTo::EMAIL_REGEXP, allow_blank: true }
end
```

### 列挙型

`enum` は、決まった値しか取らない列に使います。

```text
>> task.todo?       => true
>> task.done!       # 変えて保存する
>> Task.done        # 終わったものだけを探す
>> Task.not_done
```

値は、数字ではなく文字列で保存しました。`enum :status, [:todo, :doing]` のように配列で書くと、0、1 という数字で入ります。データベースを直接見たときに意味が分からず、途中に値を差し込むと全部がずれます。

`validate: true` を付けないと、知らない値を入れた瞬間に `ArgumentError` になります。画面から来る値を入れるなら、付けておきます。

### 検証と制約

第 20 章で、データベースの制約を「最後の砦」と呼びました。モデルの検証と、役割が違います。

|  | モデルの検証 | データベースの制約 |
| --- | --- | --- |
| 目的 | 利用者に、直し方を伝える | おかしなデータを、絶対に入れない |
| 通らない道 | `update_all`、手作業の SQL、ほかのアプリ | ない |
| 同時に来たとき | すり抜けることがある | 必ず断る |

`uniqueness: true` は、先に `SELECT` で調べてから `INSERT` します。同時に 2 つ来ると、どちらも「まだない」と判断します（第 22 章）。だから、一意インデックスも必ず付けます。

```ruby
# test/models/user_test.rb
require "test_helper"

class UserTest < ActiveSupport::TestCase
  test "メールは小文字にそろえ、大文字で書いても同じ人とみなす" do
    user = User.new(name: "山田", email: " YAMADA@Example.com ")
    assert_equal "yamada@example.com", user.email
    assert_not user.valid?
    assert user.errors.added?(:email, :taken, value: "yamada@example.com")
  end

  test "検証をすり抜けても、データベースが最後に断る" do
    user = User.new(name: "山田", email: "yamada@example.com")
    assert_raises(ActiveRecord::RecordNotUnique) { user.save(validate: false) }
  end

  test "探すときも、同じ形にそろえる" do
    assert_equal users(:yamada), User.find_by(email: "Yamada@example.com")
  end
end
```

すり抜けた側には `ActiveRecord::RecordNotUnique` が投げられます。めったに起きないので、多くの場合は 500 のままで構いません。起きやすい場所では、受け止めて「すでに登録されています」と返します。

## 保存の前後：コールバック

`save` の途中には、処理を差し込める場所があります。

| 順番 | 名前 | 向いていること |
| --- | --- | --- |
| 1 | `before_validation` | 検証の前に、足りない値を補う |
| 2 | `before_save` | 同じ行の、ほかの列を決める |
| 3 | `after_save` | あまり使わない |
| 4 | `after_commit` | 確定したあとに、外へ知らせる |

`Task` では、`status` が変わったら `completed_at` を決めています。**同じ行の中で完結する**ので、よい使い方です。どこから保存しても、2 つの列がずれません。

一方、次のような使い方は避けてください。

- **メールを送る。** テストデータを作るたびに、データを直すたびに、メールが飛ぶ
- **ほかの表を書き換える。** `task.save` の 1 行で何が起きるのか、読んでも分からなくなる
- **`after_save` で外部に知らせる。** まだ確定していない。このあと `ROLLBACK` されるかもしれない

こういう処理は、呼ぶ側にはっきり書きます。置き場所は、第 29 章で学びます。

## 動いているサービスの表を変える

本番の表には、何百万もの行があります。新しい版を配る間は、古いコードと新しいコードが同時に動きます。手元では一瞬で終わる変更が、本番では次のような事故になります。

| 変更 | 何が起きるか | 安全なやり方 |
| --- | --- | --- |
| ふつうの索引を足す | 作り終わるまで、書き込みが止まる | `algorithm: :concurrently` |
| 列を消す | 古いコードが、消えた列に書こうとして失敗 | 先にコードから消し、次の版で列を消す |
| 列の名前を変える | 古いコードも新しいコードも、片方が必ず失敗 | 新しい列を足し、写し、切り替え、古い列を消す |
| 列の型を変える | 表を全部書き直す。その間、読み書きが止まる | 同上 |
| あとから `NOT NULL` にする | 全部の行を調べ終わるまで、表が止まる | 演習 26-5 |
| 列を足す（既定値あり） | PostgreSQL 11 からは、一瞬で終わる | そのままでよい |

### 広げてから、縮める

`done`（真偽値）を `status`（3 つの状態）に変えたい。1 回で入れ替えると、どこかで必ず失敗します。そこで、何回かに分けます。

![新しい列を足し、両方に書き、読む側を切り替え、使われなくなった古い列を消す](../images/ch26-1.png)

**動かせる図**：[列の安全な変え方](https://kimiaki704.github.io/ruby-learning/part05/ch26-models-migrations.html#ch26-expand)

1. **足す。** `status` を足す。古いコードは、知らないまま動き続ける
2. **両方に書く。** 新しいコードは、`done` と `status` の両方に書く
3. **写す。** 古い行の `status` を埋める
4. **切り替える。** 読むのを `status` だけにし、`done` に書くのをやめる
5. **消す。** 次の版で、`done` を消す

まだ誰も使っていないアプリなら、一度に行って構いません。ここでは練習として、分けて書きます。

```ruby
# db/migrate/20261202120000_backfill_status_of_tasks.rb
class BackfillStatusOfTasks < ActiveRecord::Migration[8.1]
  # アプリの Task があとで変わっても動くように、この場で定義する
  class Task < ActiveRecord::Base
  end

  disable_ddl_transaction!

  def up
    Task.where(done: true).in_batches(of: 1_000) do |tasks|
      tasks.update_all("status = 'done', completed_at = updated_at")
    end
  end

  def down
    # done の列は変えていないので、戻すものはない
  end
end
```

- `in_batches` で 1,000 件ずつ進める。1 回で全部を変えると、長い間、大量の行を押さえ続ける
- `Task` を、マイグレーションの中で定義し直す。半年後に `Task` クラスがなくなっても、このファイルは動く
- `disable_ddl_transaction!` で、全体を 1 つのトランザクションにするのをやめる

消すときは、その前の版でモデルに次の 1 行を足し、Rails に列を忘れさせます。

```ruby
self.ignored_columns += ["done"]
```

Rails は、起動したときに列の一覧を覚えます。列を先に消すと、覚えている古い一覧のまま書き込もうとして失敗します。

```ruby
# db/migrate/20261202130000_remove_done_from_tasks.rb
class RemoveDoneFromTasks < ActiveRecord::Migration[8.1]
  def change
    remove_column :tasks, :done, :boolean, null: false, default: false
  end
end
```

`remove_column` に型まで書いてあるのは、`rollback` で元の列を作り直せるようにするためです。

索引も、止めずに足します。

```ruby
# db/migrate/20261202140000_add_index_to_tasks_due_on.rb
class AddIndexToTasksDueOn < ActiveRecord::Migration[8.1]
  disable_ddl_transaction!

  def change
    add_index :tasks, :due_on, where: "status <> 'done'", algorithm: :concurrently
  end
end
```

危ない変更を見つけて止めてくれる `strong_migrations` という gem もあります。チームで開発するなら、入れておくと安心です。

## テスト

```ruby
# test/models/task_test.rb
require "test_helper"

class TaskTest < ActiveSupport::TestCase
  test "タイトルは必要で、余計な空白は取り除く" do
    task = Task.new(title: "　")
    assert_not task.valid?
    assert_includes task.errors.full_messages, "タイトルを入力してください"
    assert_equal "牛乳を 買う", Task.new(title: "  牛乳を　　買う\n").title
  end

  test "知らない状態は、検証で断る" do
    task = tasks(:milk)
    assert_not task.update(status: "deleted")
    assert_includes task.errors.full_messages, "状態は一覧にありません"
  end

  test "終わると時刻が入り、戻すと消える" do
    task = tasks(:milk)
    freeze_time do
      task.done!
      assert_equal Time.current, task.completed_at
    end
    task.todo!
    assert_nil task.completed_at
  end

  test "締め切りを過ぎたかどうか" do
    task = Task.new(title: "本を返す", due_on: Date.new(2026, 12, 25))
    travel_to(Time.zone.local(2026, 12, 25, 23, 59)) { assert_not task.overdue? }
    travel_to(Time.zone.local(2026, 12, 26, 0, 0)) { assert_predicate task, :overdue? }
    task.status = :done
    travel_to(Time.zone.local(2026, 12, 26, 0, 0)) { assert_not task.overdue? }
  end
end
```

`freeze_time` は時計を止め、`travel_to` は時刻を動かします。日付が変わる瞬間のように、待っていられない場面も確かめられます。

## まとめ

- 表が先、クラスはあと。`db/schema.rb` が、いまの形
- 検証は利用者のため、制約はデータのため。両方を書く
- `save` は戻り値を見る。見ないなら `save!`
- コールバックは、同じ行の中で完結することだけに使う
- 大きな変更は、足す・写す・切り替える・消す、に分ける

## 演習課題

### 26-1 ★ どこに書くか

次の決まりを、モデルの検証、データベースの制約、その両方、のどれに書きますか。

1. 名前は 50 文字まで
2. 同じメールアドレスは 1 人だけ
3. 在庫は 0 以上
4. 開始日は、終了日より前
5. 作るときだけ、利用規約への同意が必要
6. 無料の会員は、プロジェクトを 3 つまで

### 26-2 ★ コールバックにするか

次の処理は、コールバックに向いていますか。向いていなければ、どうしますか。

1. タイトルから、URL 用の文字列を作って `slug` に入れる
2. 会員登録のあとに、歓迎のメールを送る
3. 注文が入ったら、在庫を減らす
4. 電話番号から、ハイフンを取り除く
5. 記事が更新されたら、検索サービスに知らせる
6. 利用者を消したら、その人の投稿を「退会した利用者」に付け替える

### 26-3 ★★ 締め切りの検証

過ぎた日を締め切りにできないようにしてください。ただし、すでに過ぎてしまったタスクの名前は、直せなければなりません。

```ruby
# test/models/due_on_test.rb
require "test_helper"

class DueOnTest < ActiveSupport::TestCase
  test "過ぎた日は、締め切りにできない" do
    task = Task.new(title: "本を返す", due_on: Date.current.yesterday)
    assert_not task.valid?
    assert task.errors.include?(:due_on)
    task.due_on = Date.current
    assert_predicate task, :valid?
  end

  test "締め切りを過ぎたタスクも、名前は直せる" do
    task = Task.create!(title: "本を返す", due_on: Date.current)
    travel 3.days do
      assert task.reload.update(title: "図書館に本を返す")
    end
  end
end
```

**使い方のまとめ**

- `validates :due_on, comparison: { greater_than_or_equal_to: -> { … } }`：ほかの値と比べる検証。`{ }` は、検証のたびに計算し直される
- `allow_nil: true`：値がなければ、検証しない
- `if: :due_on_changed?`：その項目を変えたときだけ、検証する

### 26-4 ★★ 検証をすり抜ける

次のうち、`Task` の検証が動くものはどれですか。コンソールで確かめてください。

```ruby
task.update(title: "")
task.update_attribute(:title, "")
task.update_columns(title: "")
Task.where(id: task.id).update_all(title: "")
Task.insert_all([{ title: "" }])
task.title = ""; task.save(validate: false)
```

`updated_at` が変わるものは、どれですか。

### 26-5 ★★ 止めずに NOT NULL

`tasks` に、並び順の `position` を足します。いまの行は `id` の順に埋め、最後は `NULL` を許さない列にします。1,000 万行あっても、書き込みを止めない手順を考え、マイグレーションを 3 つに分けて書いてください。

どの版で、どのコードを配るかも書いてください。いきなり `NOT NULL` にすると、何が失敗しますか。

**使い方のまとめ**

- `exec_update("UPDATE …")`：マイグレーションの中で SQL を実行し、変わった行の数を返す
- `add_check_constraint :tasks, "position IS NOT NULL", name: "…", validate: false`：いまある行を調べずに、制約だけを足す。一瞬で終わる
- `validate_check_constraint :tasks, name: "…"`：書き込みを止めずに、いまある行を調べる
- `change_column_null :tasks, :position, false`：`NOT NULL` にする。調べ終わった制約があれば、表を読み直さない
- `before_create { … }`：新しい行を保存する直前に動かす

### 26-6 ★★★ 状態の移り変わり

状態を自由に変えられると、「終わったタスクが、急に作業中になる」といったことが起きます。変えてよい順番を決め、いつ変わったかを `task_events` に残してください。

```ruby
# test/models/transition_test.rb
require "test_helper"

class TransitionTest < ActiveSupport::TestCase
  test "決めた順番でだけ変わり、記録が残る" do
    task = Task.create!(title: "本を返す")
    task.transition_to!(:doing)
    task.transition_to!(:done)
    assert_raises(Task::InvalidTransition) { task.transition_to!(:doing) }
    assert_equal [%w[todo doing], %w[doing done]], task.events.order(:id).pluck(:from_status, :to_status)
  end

  test "途中で失敗したら、記録も残らない" do
    task = Task.create!(title: "本を返す")
    task.title = ""
    assert_raises(ActiveRecord::RecordInvalid, RuntimeError) { task.transition_to!(:done) }
    assert_equal ["todo", 0], [task.reload.status, task.events.count]
  end
end

# 2 人が同時に押す場面は、本当に別の接続で試す
class TransitionRaceTest < ActiveSupport::TestCase
  self.use_transactional_tests = false

  setup { @task = Task.create!(title: "本を返す") }
  teardown { @task.destroy! }

  test "同時に終わらせても、記録は 1 件だけ" do
    results = Array.new(5) do
      Thread.new do
        ActiveRecord::Base.connection_pool.with_connection { Task.find(@task.id).transition_to!(:done) && :ok }
      rescue Task::InvalidTransition
        :refused
      end
    end.map(&:value)
    assert_equal({ ok: 1, refused: 4 }, results.tally)
    assert_equal 1, @task.events.count
  end
end
```

最後のテストは、`self.use_transactional_tests = false` で、本当に別々の接続から同時に動かします。これを付けないと、何が起きますか。

**使い方のまとめ**

- `task.with_lock { … }`：その行を読み直してロックし、トランザクションの中で動かす。ほかの人は、終わるまで待つ

---

[前へ：第25章 ルーティングとコントローラ](ch25-routing-controllers.md) ｜ [目次](../README.md) ｜ [次へ：第27章 関連とクエリ](ch27-associations-queries.md)
