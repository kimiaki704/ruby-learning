# 第 5 部　解答と解説

先に自分の答えを書いてから読んでください。コードの解答は一例です。動きが仕様どおりなら、書き方が違っていても正解です。

## 第 24 章

### 24-1 の解答

1. `config/routes.rb`、`app/controllers/pages_controller.rb`、`app/views/pages/about.html.erb`
2. `app/models/task.rb`
3. `app/views/layouts/application.html.erb`
4. `config/environments/production.rb`
5. `db/migrate/` に、新しいマイグレーションを足す
6. `app/jobs/` と `app/mailers/`。時刻の設定は `config/recurring.yml`（第 45 章）

### 24-2 の解答

1. タスクを作るフォームで、タイトルを空のまま送りました。
2. 保存されていません。状態コードが 422 で、SQL の回数も 0 です。検証で止まり、データベースまで届いていません。
3. 合い言葉がログに残り、ログを見た人に使われるのを防ぐためです。`config/initializers/filter_parameter_logging.rb` で決めています。
4. 開発環境では、初めて使うクラスやビューの読み込みに時間がかかります。もう一度送り、速くなるかを見ます。それでも遅ければ、`Rails.logger` で区切って測ります（第 47 章）。

### 24-3 の解答

```ruby
# app/controllers/statuses_controller.rb
class StatusesController < ApplicationController
  # GET /status
  def show
    version = ActiveRecord::Base.connection.select_value("SHOW server_version")
    render json: { ok: true, rails: Rails.version, database: version }
  rescue ActiveRecord::ActiveRecordError
    render json: { ok: false }, status: :service_unavailable
  end
end
```

`config/routes.rb` には `resource :status, only: :show` を足します。

公開したままにするのは、勧めません。使っている版が分かると、その版の弱点を狙いやすくなります。見張りの仕組みから呼ぶだけなら、最初からある `/up` で足ります。版まで見せるなら、社内からだけ見えるようにします。

### 24-4 の解答

```ruby
# lib/middleware/slow_request.rb
module Middleware
  # 決めた時間より長くかかったリクエストを、ログに残す
  class SlowRequest
    def initialize(app, limit_ms: 500, logger: Rails.logger)
      @app = app
      @limit_ms = limit_ms
      @logger = logger
    end

    def call(env)
      started = now
      @app.call(env)
    ensure
      elapsed = ((now - started) * 1000).round
      @logger.warn("遅いリクエスト #{env["REQUEST_METHOD"]} #{env["PATH_INFO"]} #{elapsed}ms") if elapsed > @limit_ms
    end

    private

    def now = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  end
end
```

`config/application.rb` には、次のように書きます。

```ruby
require_relative "../lib/middleware/slow_request"

module Taskapp
  class Application < Rails::Application
    config.autoload_lib(ignore: %w[assets tasks middleware])
    config.middleware.use Middleware::SlowRequest, limit_ms: 500
```

ミドルウェアは、起動するときに 1 回だけ組み立てられます。自動の読み直しとは相性が悪いので、`autoload_lib` から外し、自分で読み込みます。

`?token=abc` のようなクエリには、合い言葉や個人情報が入ることがあります。ログには、パスだけを残します。

### 24-5 の解答

| ファイル | 直し方 |
| --- | --- |
| `task_list.rb` | クラスを `TaskList` にする |
| `report/monthly.rb` | `class Report::Monthly` にするか、ファイルを `monthly_report.rb` に移す |
| `api/tasks_controller.rb` | `class Api::TasksController` にする |
| `html_parser.rb` | `HtmlParser` にするか、`inflect.acronym "HTML"` と書く |

`acronym` を足すと、ほかのファイルの読まれ方も変わります。足したら、`bin/rails zeitwerk:check` を実行してください。

### 24-6 の解答

```ruby
# ch24/tiny_rails.ru
# 使い方: bundle exec puma ch24/tiny_rails.ru
require "action_controller/railtie"

class TinyRails < Rails::Application
  config.load_defaults Rails::VERSION::STRING.to_f
  config.eager_load = false
  config.secret_key_base = SecureRandom.hex(64)  # 練習用。起動のたびに変わる
  config.logger = ActiveSupport::Logger.new($stdout)

  routes.append do
    get "/hello/:name", to: "hello#show"
  end
end

class HelloController < ActionController::Base
  def show
    render plain: "こんにちは、#{params[:name]}さん\n"
  end
end

TinyRails.initialize!
run TinyRails
```

`secret_key_base` がないと、起動できません。クッキーの暗号化に使う大もとの鍵だからです。本物のアプリでは、`credentials` に入っています。

## 第 25 章

### 25-1 の解答

1. `tasks#new`
2. `tasks#update`
3. 404。`completion` には `show` がない
4. `completions#create`
5. 404。一覧をまとめて消す道はない
6. `tasks#show`。呼ばれたあと、`Task.find("abc")` が見つからず 404 になる

### 25-2 の解答

```ruby
resources :articles do
  resource :publication, only: %i[create destroy]    # 1
end
resource :password, only: %i[edit update]            # 2
resource :session, only: %i[new create destroy]      # 3
resource :cart, only: %i[show destroy]               # 4
resources :users do
  resource :department, only: :update                # 5
end
resources :tasks do
  resource :position, only: :update                  # 6
end
```

3 のログインは、「セッションを作る」と考えます。4 は「カートを消す」です。中身だけを消したいなら、`resource :cart_items, only: :destroy` でも構いません。

### 25-3 の解答

```ruby
# app/controllers/copies_controller.rb
class CopiesController < ApplicationController
  # POST /tasks/:task_id/copy
  def create
    original = Task.find(params.expect(:task_id))
    copy = Task.create!(title: "#{original.title}のコピー".truncate(100))
    redirect_to edit_task_url(copy), notice: "コピーしました"
  end
end
```

「のコピー」を足すと 100 文字を超えることがあるので、`truncate` で切っています。`create!` を使ったのは、ここで検証に失敗するなら、それは自分のコードの誤りだからです。

### 25-4 の解答

```ruby
# app/controllers/tasks_controller.rb（一部）
# GET /tasks?q=牛乳&state=open
def index
  @tasks = Task.order(:done, :id)
  @tasks = @tasks.where("title LIKE ?", "%#{Task.sanitize_sql_like(keyword)}%") if keyword.present?
  @tasks = @tasks.where(done: params[:state] == "done") if %w[open done].include?(params[:state])
end

# 文字列でなければ、なかったことにする（?q[a]=1 のような形で来ることもある）
def keyword
  params[:q] if params[:q].is_a?(String)
end
```

絞り込みは、書かれていないのが普通です。`expect` は、ないと 400 にするので向きません。画面の条件は、おかしければ無視するほうが親切です。

`sanitize_sql_like` は、`%` と `_` の前に `\` を付けます（第 23 章）。

### 25-5 の解答

```ruby
# app/controllers/application_controller.rb
class ApplicationController < ActionController::Base
  allow_browser versions: :modern

  rescue_from ActiveRecord::RecordNotFound, with: :not_found

  private

  def not_found
    respond_to do |format|
      format.html { render "errors/not_found", status: :not_found }
      format.json { render json: { error: { code: "not_found" } }, status: :not_found }
      format.any { head :not_found }
    end
  end
end
```

```erb
<%# app/views/errors/not_found.html.erb %>
<h1>見つかりません</h1>
<p>消されたか、アドレスが違うようです。</p>
<p><%= link_to "一覧へ戻る", tasks_path %></p>
```

`StandardError` を受け止めると、自分のコードの間違いまで「見つかりません」になります。500 も記録されず、壊れていることに誰も気づけません。受け止めるのは、意味の分かっている例外だけです。

### 25-6 の解答

「まとめて終わらせること」を 1 つのリソースとみなし、`resource :bulk_completion, only: :create` とします。

```ruby
# app/controllers/bulk_completions_controller.rb
class BulkCompletionsController < ApplicationController
  MAX = 100

  # POST /bulk_completion  task_ids[]=1&task_ids[]=2
  def create
    # 画面のチェックボックスは、空の文字列も一緒に送ってくる
    ids = params.expect(task_ids: []).compact_blank.uniq
    return head :bad_request if ids.empty?
    return head :content_too_large if ids.size > MAX

    # find に配列を渡すと、1 つでも見つからなければ RecordNotFound になる
    tasks = Task.find(ids)
    Task.transaction { tasks.each { |task| task.update!(done: true) } }
    redirect_to tasks_url, notice: "#{tasks.size} 件を終わらせました"
  end
end
```

- 上限を決める。数万件の番号を送られても、データベースを止めない
- `Task.find(ids)` は、1 つでもなければ例外。`where` だと、足りないことに気づかない
- 途中で失敗しても一部だけ終わることのないように、トランザクションで囲む

## 第 26 章

### 26-1 の解答

| 番号 | 置き場所 | 理由 |
| --- | --- | --- |
| 1 | 検証。必要なら両方 | 画面の都合で変わりやすい |
| 2 | 両方 | 同時に来ると、検証はすり抜ける |
| 3 | 両方 | `update_all` で減らすこともある。最後は制約が守る |
| 4 | 両方 | 2 つの列の関係も `CHECK` で書ける |
| 5 | 検証だけ | データの形ではなく、手続きの決まり |
| 6 | 検証と、ロック | 数えないと分からない。同時に作られると超える（第 22 章） |

### 26-2 の解答

1. 向いている。同じ行の中で完結する。`before_validation` で行う
2. 向かない。登録の処理の中で、保存できたあとに送る
3. 向かない。注文を作る処理の中で、トランザクションに入れる
4. 向いている。いまなら `normalizes` が最適
5. `after_commit` なら許せる。ただし、直接呼ばずにジョブに任せる（第 45 章）
6. 向かない。退会という作業を、1 つのクラスにする（第 29 章）

### 26-3 の解答

```ruby
validates :due_on, comparison: { greater_than_or_equal_to: -> { Date.current } },
                   allow_nil: true, if: :due_on_changed?
```

`if: :due_on_changed?` がないと、締め切りを過ぎたタスクは、名前も直せなくなります。検証は「保存するたびに、全部」動くことを忘れないでください。

`-> { }` で包まないと、サーバーを起動した日の日付で固定されます。

### 26-4 の解答

| 書き方 | 検証 | `updated_at` |
| --- | --- | --- |
| `update` | 動く | 保存できれば変わる |
| `update_attribute` | 動かない | 変わる |
| `update_columns` | 動かない | 変わらない |
| `update_all` | 動かない | 変わらない |
| `insert_all` | 動かない | 入る |
| `save(validate: false)` | 動かない | 変わる |

`update_attribute` は、名前から想像しにくいので注意してください。タイトルが空の行を防ぐ制約は、データベースにはありません。だから、どれも成功してしまいます。

### 26-5 の解答

```ruby
# db/migrate/20261203110000_add_position_to_tasks.rb
class AddPositionToTasks < ActiveRecord::Migration[8.1]
  # 1. 空を許して足す。表の書き直しは起きない
  def change
    add_column :tasks, :position, :integer
  end
end
```

```ruby
# db/migrate/20261203120000_backfill_position_of_tasks.rb
class BackfillPositionOfTasks < ActiveRecord::Migration[8.1]
  disable_ddl_transaction!

  # 2. 少しずつ埋める。途中で止まっても、もう一度実行すれば続きから進む
  def up
    loop do
      count = exec_update(<<~SQL)
        UPDATE tasks SET position = id
        WHERE id IN (SELECT id FROM tasks WHERE position IS NULL ORDER BY id LIMIT 1000)
      SQL
      break if count.zero?
    end
  end

  def down
  end
end
```

```ruby
# db/migrate/20261203130000_require_position_of_tasks.rb
class RequirePositionOfTasks < ActiveRecord::Migration[8.1]
  disable_ddl_transaction!

  # 3. いきなり NOT NULL にすると、確かめ終わるまで表が止まる。
  #    検査しない制約を足し、止めずに確かめてから、NOT NULL に替える
  def up
    add_check_constraint :tasks, "position IS NOT NULL", name: "tasks_position_null", validate: false
    validate_check_constraint :tasks, name: "tasks_position_null"
    change_column_null :tasks, :position, false
    remove_check_constraint :tasks, name: "tasks_position_null"
  end

  def down
    change_column_null :tasks, :position, true
  end
end
```

| 版 | すること |
| --- | --- |
| 1 | 列を足す。`NULL` を許す |
| 2 | 新しいタスクに `position` を入れるコードを配る |
| 3 | 古い行を埋める |
| 4 | `NOT NULL` にする |

2 が抜けると、3 と 4 の間に作られた行が空のまま残り、4 が失敗します。いきなり `NOT NULL` にすると、まだ動いている古いコードが、`position` を入れずに `INSERT` して失敗します。

```ruby
before_create { self.position ||= Task.maximum(:position).to_i + 1 }
```

### 26-6 の解答

```ruby
# app/models/task.rb（一部）
# 状態を変え、いつ変わったかを残す。2 人が同時に押しても、記録は実際の移り変わりと一致する
def transition_to!(status)
  status = status.to_s
  with_lock do
    raise InvalidTransition, "#{self.status} から #{status} へは変えられません" unless TRANSITIONS.fetch(self.status).include?(status)

    events.create!(from_status: self.status, to_status: status)
    update!(status: status)
  end
end
```

```ruby
# app/models/task_event.rb
class TaskEvent < ApplicationRecord
  belongs_to :task
end
```

`TRANSITIONS` は、`{ "todo" => %w[doing done], "doing" => %w[todo done], "done" => %w[todo] }` です。

`with_lock` は、トランザクションを始め、行を押さえ、**読み直して**から、ブロックを実行します。読み直すので、先の人が変えたあとの状態で判断できます。

`use_transactional_tests` を止めないと、テストのデータはまだ確定していません。ほかの接続からは見えず、`RecordNotFound` になります。止めた場合は、作ったデータを自分で片づけます。

## 第 27 章

### 27-1 の解答

① 1 回　② 11 回　③ 2 回　④ 12 回　⑤ 12 回

- ③ と ④ の違いは、`size` と `count` だけ。`count` は、読み込み済みでも必ず数えに行く
- ⑤ は、`not_done` で新しい条件が付いたので、読み込み済みのデータを使えない。`project.tasks.reject(&:done?)` と Ruby で絞れば、2 回で済む

### 27-2 の解答

1. 間に `authorships`（`book_id`、`author_id`）を置き、両側に `has_many … through:` を書く
2. `settings` に `user_id` を持たせ、一意インデックスを付ける。`User` に `has_one :setting`
3. `follows`（`follower_id`、`followed_id`）を作り、どちらも `class_name: "User"` の `belongs_to` にする
4. `employees` に `manager_id` を足し、`belongs_to :manager, class_name: "Employee", optional: true` と書く
5. `comments` に `commentable_type` と `commentable_id` を持たせ、`belongs_to :commentable, polymorphic: true` とする。ただし、外部キーの制約は付けられない。種類が少なければ、`photo_id` と `article_id` を両方持ち、`CHECK` でどちらか一方だけと決める手もある

### 27-3 の解答

```ruby
# app/models/task/filterable.rb（一部）
# scope は、中で nil を返すと「絞り込まない」という意味になる
scope :with_status, ->(status) { where(status: status) if statuses.key?(status) }

scope :assigned_to, ->(id) { where(assignee_id: id) if id.present? }

scope :labeled, ->(name) { where(id: TaskLabel.joins(:label).where(label: { name: name }).select(:task_id)) if name.present? }

scope :matching, ->(word) { titled(word) if word.present? }

def filter_by(status: nil, assignee_id: nil, label: nil, q: nil)
  with_status(status).assigned_to(assignee_id).labeled(label).matching(q)
end
```

ラベルは、`joins` ではなく `id IN (…)` で絞りました。`joins` だと、ラベルが 2 つ付いたタスクが 2 行になることがあるからです。

### 27-4 の解答

```ruby
# app/models/task/filterable.rb（一部）
# 渡した名前のラベルを、全部持っているもの
scope :labeled_all, ->(*names) {
  ids = TaskLabel.joins(:label).where(label: { name: names })
                 .group(:task_id).having("count(DISTINCT label_id) = ?", names.uniq.size).select(:task_id)
  where(id: ids)
}

scope :unlabeled, -> { where.missing(:task_labels) }
```

`IN` は「どれか 1 つを持っていれば」の意味です。両方を持つかは、数えないと分かりません。

### 27-5 の解答

```ruby
# app/models/user.rb（一部）
# 終わっていないタスクの数と、そのうち締め切りを過ぎた数。担当のない人は 0
scope :with_workload, -> {
  joins("LEFT JOIN tasks ON tasks.assignee_id = users.id AND tasks.status <> 'done'").group(:id).select(
    "users.*",
    "count(tasks.id) AS open_count",
    sanitize_sql(["count(tasks.id) FILTER (WHERE tasks.due_on < ?) AS overdue_count", Date.current])
  )
}
```

`status <> 'done'` を `WHERE` に書くと、タスクのない人が消えます。`LEFT JOIN` の `ON` に書いてください（第 19 章）。

### 27-6 の解答

```ruby
# db/migrate/20261205100000_add_parent_to_tasks.rb
class AddParentToTasks < ActiveRecord::Migration[8.1]
  def change
    add_reference :tasks, :parent, foreign_key: { to_table: :tasks }
    add_check_constraint :tasks, "parent_id <> id", name: "tasks_parent_check"
  end
end
```

```ruby
# app/models/task/tree.rb
module Task::Tree
  extend ActiveSupport::Concern

  included do
    belongs_to :parent, class_name: "Task", optional: true
    has_many :children, class_name: "Task", foreign_key: :parent_id, inverse_of: :parent, dependent: :destroy

    validate :parent_is_not_below_me, if: -> { parent_id_changed? && persisted? }
  end

  # 自分の下にぶら下がるタスクを、何段でも 1 回の問い合わせで取り出す
  def descendants
    Task.with_recursive(tree: [
      Task.where(parent_id: id),
      Task.joins("JOIN tree ON tasks.parent_id = tree.id")
    ]).where("tasks.id IN (SELECT id FROM tree)")
  end

  private

  def parent_is_not_below_me
    errors.add(:parent, :invalid) if parent_id == id || descendants.exists?(parent_id)
  end
end
```

輪ができると、`WITH RECURSIVE` は終わらなくなります。検証で防ぎ、万が一のときは `statement_timeout` が止めます（第 23 章）。

## 第 28 章

### 28-1 の解答

危ないのは ②、③、⑤ です。

- ② は `raw` をやめる
- ③ は `tag.h1 task.title` にする
- ⑤ は、`javascript:` で始まる URL を入れられると、押した人のブラウザでコードが動く。`http` か `https` で始まるかを、保存するときに検証する（第 40 章）
- ⑥ は安全。属性の中も、引用符まで正しくエスケープされる。引用符を付け忘れると危ない

### 28-2 の解答

1. モデル
2. ヘルパー
3. モデルの `scope` にし、コントローラから呼ぶ
4. ビューかヘルパー（`overdue?` はモデル）
5. `ja.yml`

### 28-3 の解答

```ruby
# app/helpers/tasks_helper.rb（一部）
# 締め切りを、いまの日付から見た言葉にする
def due_on_text(date, today: Date.current)
  days = (date - today).to_i
  text = case days
         when ..-1 then "#{-days} 日前に過ぎました"
         when 0 then "今日"
         when 1 then "明日"
         when 2..6 then "あと #{days} 日（#{l(date, format: "%a")}）"
         else date.year == today.year ? l(date, format: "%-m 月 %-d 日") : l(date, format: "%Y 年 %-m 月 %-d 日")
         end
  tag.time(text, datetime: date.iso8601, class: { overdue: days.negative? })
end
```

「今日」を引数で渡せると、時計を止めなくてもテストできます。関数の結果が、渡した値だけで決まるからです。

### 28-4 の解答

```ruby
# app/form_builders/field_builder.rb
# ラベル・入力欄・エラーを、ひとまとまりで出す
class FieldBuilder < ActionView::Helpers::FormBuilder
  # form.field :title             => text_field
  # form.field :due_on, as: :date => date_field
  def field(name, as: :text, hint: nil, **options)
    messages = object.errors.full_messages_for(name)
    notes = { hint: hint, error: messages.join("。").presence }.compact
    ids = notes.keys.map { |kind| field_id(name, kind) }

    options[:aria] = { invalid: messages.any? || nil, describedby: ids.join(" ").presence }.compact
    input = public_send(as == :textarea ? :text_area : :"#{as}_field", name, **options)

    @template.tag.div(class: "field") do
      @template.safe_join([label(name), input, *notes.map { |kind, text| @template.tag.p(text, id: field_id(name, kind), class: kind) }])
    end
  end
end
```

使うときは、`form_with model: @task, builder: FieldBuilder do |form|` とし、`form.field :title` と書きます。

画面を読み上げる道具を使う人は、離れた場所のエラーに気づけません。`aria-describedby` でつなぐと、入力欄に移ったときに、説明とエラーも読み上げられます。

### 28-5 の解答

```ruby
# config/routes.rb
Rails.application.routes.draw do
  get "up" => "rails/health#show", as: :rails_health_check

  resources :projects do
    resources :tasks, only: %i[new create]
  end

  resources :tasks, only: %i[show edit update destroy] do
    resource :completion, only: %i[create destroy]
    resources :comments, only: %i[create destroy]
  end

  resources :users, only: %i[index new create]

  root "projects#index"
end
```

```ruby
# app/controllers/projects_controller.rb
class ProjectsController < ApplicationController
  before_action :set_project, only: %i[show edit update destroy]

  def index
    @projects = Project.active.with_progress.order(:id)
  end

  def show
    @tasks = @project.tasks.includes(:assignee, :labels).for_list
  end

  def new
    @project = Project.new
  end

  def create
    @project = Project.new(project_params)
    if @project.save
      redirect_to @project, notice: t("notices.created", name: @project.name)
    else
      render :new, status: :unprocessable_content
    end
  end

  def edit
  end

  def update
    if @project.update(project_params)
      redirect_to @project, notice: t("notices.updated", name: @project.name), status: :see_other
    else
      render :edit, status: :unprocessable_content
    end
  end

  def destroy
    @project.destroy!
    redirect_to projects_url, notice: t("notices.destroyed", name: @project.name), status: :see_other
  end

  private

  def set_project
    @project = Project.find(params.expect(:id))
  end

  def project_params
    params.expect(project: [:name])
  end
end
```

```ruby
# app/controllers/tasks_controller.rb
class TasksController < ApplicationController
  before_action :set_task, only: %i[show edit update destroy]

  def show
    @comments = @task.comments.includes(:author).order(:id)
    @comment = Comment.new
  end

  # GET /projects/:project_id/tasks/new
  def new
    @task = Project.find(params.expect(:project_id)).tasks.new
  end

  # POST /projects/:project_id/tasks
  def create
    @task = Project.find(params.expect(:project_id)).tasks.new(task_params)
    if @task.save
      redirect_to @task.project, notice: t("notices.created", name: @task.title)
    else
      render :new, status: :unprocessable_content
    end
  end

  def edit
  end

  def update
    if @task.update(task_params)
      redirect_to @task, notice: t("notices.updated", name: @task.title), status: :see_other
    else
      render :edit, status: :unprocessable_content
    end
  end

  def destroy
    @task.destroy!
    redirect_to @task.project, notice: t("notices.destroyed", name: @task.title), status: :see_other
  end

  private

  def set_task
    @task = Task.find(params.expect(:id))
  end

  def task_params
    params.expect(task: [:title, :notes, :due_on, :status, :assignee_id, { label_ids: [] }])
  end
end
```

```ruby
# app/controllers/comments_controller.rb
class CommentsController < ApplicationController
  before_action :set_task

  def create
    @comment = @task.comments.new(comment_params)
    if @comment.save
      redirect_to @task, notice: t("notices.commented")
    else
      @comments = @task.comments.includes(:author).where.not(id: nil).order(:id)
      render "tasks/show", status: :unprocessable_content
    end
  end

  def destroy
    @task.comments.find(params.expect(:id)).destroy!
    redirect_to @task, status: :see_other
  end

  private

  def set_task
    @task = Task.find(params.expect(:task_id))
  end

  # ログインができるまでは、書いた人を選んでもらう（第 37 章で直す）
  def comment_params
    params.expect(comment: [:author_id, :body])
  end
end
```

```erb
<%# app/views/projects/index.html.erb %>
<% content_for :title, "プロジェクト" %>
<h1>プロジェクト</h1>
<p><%= link_to "新しいプロジェクト", new_project_path %></p>

<% if @projects.empty? %>
  <p>まだプロジェクトがありません。</p>
<% else %>
  <ul class="projects">
    <%= render partial: "project", collection: @projects %>
  </ul>
<% end %>
```

```erb
<%# app/views/projects/_project.html.erb %>
<%# locals: (project:) %>
<li>
  <%= link_to project.name, project %>
  <progress value="<%= project.done_count %>" max="<%= [project.tasks_count, 1].max %>"></progress>
  <span><%= project.tasks_count %> 件中 <%= project.done_count %> 件</span>
</li>
```

```erb
<%# app/views/tasks/show.html.erb %>
<% content_for :title, @task.title %>
<p><%= link_to @task.project.name, @task.project %></p>
<h1><%= @task.title %></h1>

<dl>
  <dt><%= Task.human_attribute_name(:status) %></dt>
  <dd><%= Task.human_attribute_name("status.#{@task.status}") %></dd>
  <dt><%= Task.human_attribute_name(:due_on) %></dt>
  <dd><%= @task.due_on ? l(@task.due_on, format: :long) : "なし" %></dd>
  <dt><%= Task.human_attribute_name(:assignee) %></dt>
  <dd><%= @task.assignee&.name || "なし" %></dd>
</dl>
<%= simple_format h(@task.notes) %>

<p><%= link_to "変更する", edit_task_path(@task) %></p>
<%= completion_button(@task) %>
<%= button_to "消す", @task, method: :delete %>

<h2>コメント</h2>
<%= render @comments %>
<%= render "comments/form", task: @task, comment: @comment %>
```

```erb
<%# app/views/comments/_comment.html.erb %>
<%# locals: (comment:) %>
<article id="<%= dom_id(comment) %>" class="comment">
  <p><strong><%= comment.author.name %></strong> <%= l comment.created_at, format: :short %></p>
  <%= simple_format h(comment.body) %>
  <%= button_to "消す", task_comment_path(comment.task_id, comment), method: :delete %>
</article>
```

```erb
<%# app/views/comments/_form.html.erb %>
<%# locals: (task:, comment:) %>
<%= form_with model: comment, url: task_comments_path(task) do |form| %>
  <%= render "shared/errors", record: comment %>
  <p>
    <%= form.label :author_id %>
    <%= form.collection_select :author_id, User.order(:name), :id, :name, prompt: "選んでください" %>
  </p>
  <p>
    <%= form.label :body %>
    <%= form.text_area :body, rows: 3 %>
  </p>
  <%= form.submit %>
<% end %>
```

コメントの保存に失敗したときは、`tasks/show` を描き直します。そのときに `@comments` を用意し忘れると、`nil` でエラーになります。`where.not(id: nil)` は、保存できなかった 1 件を一覧から除くためです。

### 28-6 の解答

```ruby
# app/models/month_calendar.rb
# 1 か月ぶんのカレンダー。日曜始まりで、前後の月の日も含む
class MonthCalendar
  attr_reader :first_day

  def initialize(first_day, tasks)
    @first_day = first_day.beginning_of_month
    @tasks = tasks.where(due_on: days).order(:id).group_by(&:due_on)
  end

  def days = first_day.beginning_of_week(:sunday)..first_day.end_of_month.end_of_week(:sunday)
  def weeks = days.each_slice(7)
  def tasks_on(date) = @tasks.fetch(date, [])
  def outside?(date) = date.month != first_day.month
  def previous = first_day.prev_month
  def next = first_day.next_month
end
```

```ruby
# app/controllers/calendars_controller.rb
class CalendarsController < ApplicationController
  # GET /calendar?month=2026-12
  def show
    @calendar = MonthCalendar.new(month, Task.all)
  end

  private

  # 読めない値なら、今月にする
  def month
    Date.strptime(params[:month].to_s, "%Y-%m")
  rescue Date::Error
    Date.current
  end
end
```

```erb
<%# app/views/calendars/show.html.erb %>
<% content_for :title, "カレンダー" %>
<h1><%= l @calendar.first_day, format: "%Y 年 %-m 月" %></h1>
<nav>
  <%= link_to "前の月", calendar_path(month: @calendar.previous.strftime("%Y-%m")) %>
  <%= link_to "次の月", calendar_path(month: @calendar.next.strftime("%Y-%m")) %>
</nav>
<table class="calendar">
  <thead>
    <tr><% I18n.t("date.abbr_day_names").each do |name| %><th scope="col"><%= name %></th><% end %></tr>
  </thead>
  <tbody>
    <% @calendar.weeks.each do |week| %>
      <tr>
        <% week.each do |date| %>
          <%= tag.td class: { outside: @calendar.outside?(date), today: date.today? }, data: { date: date.iso8601 } do %>
            <%= date.day %>
            <% @calendar.tasks_on(date).each do |task| %>
              <%= link_to task.title, task %>
            <% end %>
          <% end %>
        <% end %>
      </tr>
    <% end %>
  </tbody>
</table>
```

`MonthCalendar` は表を持ちませんが、業務を表すクラスなので `app/models` に置きました。期間のタスクを 1 回で読み、日付ごとの Hash にしておくのは、第 11 章からくり返している形です。

## 第 29 章

### 29-1 の解答

1. フォームオブジェクト。画面が 1 つで、モデルが 2 つ
2. `Likeable` という concern。共通の性質
3. `Address` という値のクラス。どの画面でも同じ形になる
4. サービス。外部と複数のモデルにまたがり、順番が大切
5. 期間を表す値のクラス。`Range#overlap?` で足りるなら、それを使う
6. 何も作らない。`@project.update(…)` で十分

### 29-2 の解答

- `params[:items]` の形を確かめていない。文字列が来ると 500 になる
- `quantity` に負の数を入れると、合計が減り、在庫が増える
- 商品を 1 件ずつ、2 回も探している（N+1）
- `0.9` をかけて `to_i` で切っている。小数の誤差で 1 円ずれる
- 値段を明細に残していない。あとで商品の値段が変わると、注文の内容が分からなくなる
- 全体がトランザクションに入っていない。途中で失敗すると、在庫だけが減る
- 在庫が足りるかを見ていない。0 より小さくなる
- `create` の戻り値を見ていない。注文が作れなくても先へ進む
- `deliver_now` で、メールを送り終わるまで利用者を待たせる。メールの失敗が、注文の失敗に見える
- ボタンを 2 回押すと、2 回注文される
- 割引の決まりと、3 桁区切りの正規表現が、コントローラにある

分け方の例です。

| クラス | 役割 |
| --- | --- |
| `Cart` | 商品と個数を受け取り、形と数を検証する。まとめて商品を引く |
| `Discount` | 割引の決まり。合計を受け取り、割り引いた額を返す |
| `Checkout` | トランザクションの中で、注文と明細を作り、在庫を減らす。結果を返す |
| `OrdersController` | `Checkout` を呼び、結果を見て画面を返す |
| ビューのヘルパー | `number_with_delimiter` で 3 桁に区切る |

### 29-3 の解答

```ruby
# app/models/task_csv_import.rb
require "csv"

# CSV を読んで、プロジェクトにタスクを足す。1 行でもおかしければ、1 件も足さない
class TaskCsvImport
  Result = Data.define(:tasks, :errors) do
    def success? = errors.empty?
  end

  MAX_ROWS = 1_000

  def initialize(project, text)
    @project = project
    @text = text
  end

  def call
    rows = parse
    return failure("#{MAX_ROWS} 行までです") if rows.size > MAX_ROWS
    return failure("「タイトル」の列がありません") unless rows.headers.include?("タイトル")

    members = User.where(name: rows["担当"].compact).index_by(&:name)
    tasks = rows.map { |row| build(row, members) }
    # 見出しが 1 行目なので、データは 2 行目から
    errors = tasks.flat_map.with_index(2) { |task, line| messages(task).map { |message| "#{line} 行目: #{message}" } }
    return Result.new(tasks: [], errors: errors) if errors.any?

    Task.transaction { tasks.each(&:save!) }
    Result.new(tasks: tasks, errors: [])
  rescue CSV::MalformedCSVError, EncodingError => error
    failure("CSV として読めません（#{error.class.name.demodulize}）")
  end

  private

  def failure(message) = Result.new(tasks: [], errors: [message])

  # 表計算ソフトが先頭に付ける印（BOM）を外してから読む
  def parse
    text = @text.dup.force_encoding(Encoding::UTF_8).delete_prefix("\uFEFF")
    raise EncodingError, "UTF-8 ではありません" unless text.valid_encoding?

    CSV.parse(text, headers: true, skip_blanks: true)
  end

  def build(row, members)
    Task.new(project: @project, title: row["タイトル"], due_on: row["締め切り"], assignee: members[row["担当"]]).tap do |task|
      task.validate
      # 読めない日付や、いない人は、黙って空にせずに知らせる
      task.errors.add(:due_on, :invalid) if row["締め切り"].present? && task.due_on.nil?
      task.errors.add(:assignee, "「#{row["担当"]}」はメンバーにいません") if row["担当"].present? && task.assignee.nil?
    end
  end

  def messages(task) = task.errors.full_messages
end
```

- 先に全部の行を調べ、1 つでもおかしければ何も入れない。エラーは、まとめて全部知らせる。1 つずつ直させない
- 担当者は、先に名前の一覧で引いて Hash にする。行が増えても、問い合わせは 1 回
- 「来週」のような読めない日付を、Rails は黙って `nil` にする。そのままだと、締め切りのないタスクができてしまう

### 29-4 の解答

```ruby
# app/models/concerns/labelable.rb
# ラベルを「買い物, 急ぎ」のような 1 つの文字列で読み書きできるようにする
module Labelable
  extend ActiveSupport::Concern

  included do
    before_save :apply_label_names
    validate :label_names_are_valid
  end

  def label_names = @label_names&.join(", ") || labels.map(&:name).sort.join(", ")

  # 入れただけでは、まだ何も作らない。検証に通ってから、保存のときに作る
  def label_names=(text)
    @label_names = text.to_s.split(/[,、]/).map(&:squish).compact_blank.uniq
  end

  private

  def label_names_are_valid
    errors.add(:label_names, :too_long, count: 20) if @label_names&.any? { |name| name.size > 20 }
  end

  def apply_label_names
    return if @label_names.nil?

    self.labels = @label_names.map { |name| Label.find_or_create_by!(name: name) }
    @label_names = nil
  end
end
```

`label_names=` の中で作ると、タイトルが空で保存に失敗したときにも、ラベルだけが残ります。代入は「覚えるだけ」にして、`before_save` で作ります。

### 29-5 の解答

```ruby
# app/models/repeat_rule.rb
# くり返しの決まり。"daily"、"weekly"、"monthly:31" の形で保存する
RepeatRule = Data.define(:unit, :day) do
  def self.parse(text)
    unit, day = text.split(":")
    raise ArgumentError, "知らない決まりです: #{text}" unless %w[daily weekly monthly].include?(unit)

    new(unit: unit, day: day&.to_i)
  end

  def next_after(date)
    case unit
    when "daily" then date + 1
    when "weekly" then date + 7
    when "monthly"
      month = date.next_month.beginning_of_month
      # 31 日がない月は、その月の最後の日にする。31 という希望は忘れない
      month + [day, month.end_of_month.day].min - 1
    end
  end
end
```

利用者が望んだのは「月末」なので、31 日に戻すのが自然です。前回の日付だけから次を計算すると、一度 28 日になったあと、ずっと 28 日になります。だから、希望の日を決まりの中に覚えておきます。

### 29-6 の解答

```ruby
# app/models/task_completion.rb
# タスクを終わらせる。くり返すタスクなら、次の 1 件を作る
class TaskCompletion
  def initialize(task)
    @task = task
  end

  # 次のタスクを返す。くり返さないとき、もう終わっているときは nil
  def call
    @task.with_lock do
      next if @task.done?

      @task.done!
      create_next if @task.repeat_rule.present?
    end
  end

  private

  def create_next
    due_on = RepeatRule.parse(@task.repeat_rule).next_after(@task.due_on || Date.current)
    copied = @task.slice(:project, :title, :notes, :assignee, :repeat_rule, :labels)
    Task.create!(**copied.symbolize_keys, due_on: due_on)
  end
end
```

`with_lock` で押さえてから、もう終わっていないかを確かめます。二度押しても、次は 1 件しかできません。

コールバックに書くと、データの修正で `status` を直しただけでも、次のタスクが生まれます。「終わらせる」という作業と、「状態の列を変える」ことは、別のことです。

## 第 30 章

### 30-1 の解答

1. 日付が空のデータがあるページです。`l(task.due_on)` のように、`nil` を考えずに使っている場所を探します。
2. `save` の戻り値を見ていないことを疑います。ログの `Parameters` と、`INSERT` や `UPDATE` が出ているか、`ROLLBACK` になっていないかを見ます。
3. ファイルの名前と大文字・小文字の違いです。macOS は区別しないことが多く、Linux は区別します。`bin/rails zeitwerk:check` で分かります。
4. 順番か時刻に頼っているテストです。失敗したときの `--seed` を付けて再現します。並び順を決めていない `first` や、日付の境目を疑います。
5. SQL は 302 回ですが、合わせて 0.2 秒です。残りは、ビューの中で大量のオブジェクトや HTML を作る時間です。まず N+1 を直し、件数を区切ります。

### 30-2 の解答

```ruby
# app/models/weekly_report.rb
class WeeklyReport
  def initialize(project)
    @project = project
  end

  def to_s
    @project.tasks.done.includes(:assignee).order(:completed_at, :id).map { |task| line(task) }.join("\n")
  end

  private

  def line(task)
    "#{task.title}（#{task.assignee&.name || "担当なし"}）"
  end
end
```

### 30-3 の解答

1. `ActionController::Parameters` です。Hash に似ていますが、許していないと、モデルに渡せません。
2. 前は、どちらも元のタイトルです。後は、`title` が空、`title_was` は元のままです。保存に失敗しても、入力した値はモデルに残っています。だから、フォームに出し直せます。
3. 数は版や設定で変わりますが、`Rack::ETag`、`Rack::Head`、`ActionDispatch::Cookies`、`ActionDispatch::Session` など、20 個ほどが見つかります。

### 30-4 の解答

```ruby
# app/models/bug_hunt.rb
module BugHunt
  # ① order の逆の端を取っていた。first なら、締め切りのないものは最後に回る
  def self.next_task(project)
    project.tasks.not_done.order(:due_on, :id).first
  end

  # ② 担当者がいないと nil.name になる。担当者も、先にまとめて読む
  def self.count_by_assignee(tasks)
    tasks.includes(:assignee).group_by(&:assignee).to_h { |user, list| [user&.name || "担当なし", list.size] }
  end

  # ③ 全部のタスクが対象になり、失敗しても気づかなかった。SQL 1 回で済ませ、件数をそのまま返す
  def self.postpone(project, days)
    project.tasks.not_done.where.not(due_on: nil).update_all(["due_on = due_on + ?", days])
  end

  # ④ 文字列への埋め込みをやめ、値は分けて渡す。% や _ も、ただの文字として探す
  def self.search(project, word)
    pattern = "%#{Task.sanitize_sql_like(word)}%"
    project.tasks.where("title LIKE :word OR notes LIKE :word", word: pattern)
  end

  # ⑤ 整数どうしの割り算は、小数を捨てる。0 件のときは割らない
  def self.done_rate(project)
    total = project.tasks.count
    total.zero? ? 0.0 : (project.tasks.done.count * 100.0 / total).round(1)
  end
end
```

④ は、動いてしまう誤りの怖い例です。ふつうに使っている間は正しい結果が出ますが、値を文字列に埋め込んでいるので、第 23 章の穴が開いています。テストで変な入力を試して、初めて分かりました。

### 30-5 の解答

```ruby
# lib/log_report.rb
# 開発用のログから、アクションごとの回数・時間・SQL の数をまとめる
# 使い方: bin/rails runner 'puts LogReport.new(File.foreach("log/development.log"))'
class LogReport
  PROCESSING = /Processing by (\S+#\w+)/
  COMPLETED = /Completed (\d{3}) .*? in (\d+)ms(?:.*?\((\d+) quer(?:y|ies))?/

  Row = Data.define(:action, :count, :average_ms, :max_queries, :errors)

  def initialize(lines)
    @requests = Hash.new { |hash, action| hash[action] = [] }
    action = nil
    lines.each do |line|
      if (found = line.match(PROCESSING))
        action = found[1]
      elsif action && (found = line.match(COMPLETED))
        @requests[action] << found.captures.map(&:to_i)
        action = nil
      end
    end
  end

  # 平均が遅い順
  def rows
    @requests.map { |action, list|
      statuses, times, queries = list.transpose
      Row.new(action: action, count: list.size, average_ms: times.sum / times.size,
              max_queries: queries.max, errors: statuses.count { |status| status >= 500 })
    }.sort_by { |row| -row.average_ms }
  end

  def to_s
    rows.map { |row| format("%-28s %4d 回 %6d ms %4d SQL %3d エラー", *row.to_h.values) }.join("\n")
  end
end
```

開発用のログは、1 つずつ順番に処理されるので、前から読むだけで組になります。本番では何件も同時に進むため、行の頭に付くリクエストの番号で組にします（第 51 章）。

### 30-6 の解答

```ruby
# test/models/today_summary_test.rb
require "test_helper"

class TodaySummaryTest < ActiveSupport::TestCase
  setup do
    Project.destroy_all  # フィクスチャのタスクを数えないように
    @project = Project.create!(name: "家のこと")
  end

  test "朝 8 時でも、日付の変わり目でも、日本の今日を数える" do
    travel_to(Time.zone.local(2026, 12, 25, 23, 59)) { @project.tasks.create!(title: "きのう") }
    travel_to(Time.zone.local(2026, 12, 26, 8, 0)) do
      @project.tasks.create!(title: "けさ")
      assert_equal 1, TodaySummary.new.created_count
    end
    travel_to(Time.zone.local(2026, 12, 26, 23, 59)) { assert_equal 1, TodaySummary.new.created_count }
  end
end
```

```ruby
# app/models/today_summary.rb
class TodaySummary
  def message = "今日は #{created_count} 件のタスクが増えました"

  # データベースの中の時刻は、協定世界時。日本の「今日」の始まりと終わりを、Rails に計算させて渡す
  def created_count
    Task.where(created_at: Time.current.all_day).count
  end
end
```

`created_at` は、協定世界時で保存されています。`created_at::date` も、協定世界時の日付です。日本の朝 8 時は、協定世界時では前の日の 23 時なので、「今日」に入りません。9 時を過ぎると、日付がそろって直ります。

手元で再現しなかったのは、試したのが昼だったからです。`travel_to` で朝に行けば、すぐに再現します。

`where(created_at: Time.current.all_day)` は、日本の 0 時から翌 0 時の直前までを、協定世界時に直して渡します。列を加工しないので、索引も使えます（第 21 章）。

## 総合演習

### 参考実装

第 24〜29 章で作ったものに、次を足します。

```ruby
# config/routes.rb
Rails.application.routes.draw do
  get "up" => "rails/health#show", as: :rails_health_check

  resources :projects do
    resources :tasks, only: %i[new create]
    resource :archive, only: %i[create destroy]
    resource :import, only: %i[new create]
  end

  resources :tasks, only: %i[show edit update destroy] do
    resource :completion, only: %i[create destroy]
    resources :comments, only: %i[create destroy]
  end

  resources :users, only: %i[index new create]

  root "projects#index"
end
```

```ruby
# app/controllers/projects_controller.rb
class ProjectsController < ApplicationController
  before_action :set_project, only: %i[show edit update destroy]

  # GET /projects?archived=1
  def index
    @archived = params[:archived] == "1"
    @projects = (@archived ? Project.archived : Project.active).with_progress.order(:id)
  end

  # GET /projects/1?status=todo&q=牛乳　　GET /projects/1.csv
  def show
    @filter = filter_params
    @tasks = @project.tasks.filter_by(**@filter).includes(:assignee, :labels).for_list
    respond_to do |format|
      format.html
      format.csv { send_data TaskCsvExport.new(@tasks).to_s, filename: "tasks-#{@project.id}.csv" }
    end
  end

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

  def edit
  end

  def update
    if @project.update(params.expect(project: [:name]))
      redirect_to @project, notice: t("notices.updated", name: @project.name), status: :see_other
    else
      render :edit, status: :unprocessable_content
    end
  end

  def destroy
    @project.destroy!
    redirect_to projects_url, notice: t("notices.destroyed", name: @project.name), status: :see_other
  end

  private

  # 文字列だけを受け取る。形の違うものは、なかったことにする
  def filter_params
    params.permit(:status, :assignee_id, :label, :q).to_h.symbolize_keys
  end

  def set_project
    @project = Project.find(params.expect(:id))
  end
end
```

```ruby
# app/controllers/archives_controller.rb
class ArchivesController < ApplicationController
  before_action :set_project

  def create
    @project.archive!
    redirect_to projects_url, notice: t("notices.archived", name: @project.name), status: :see_other
  end

  def destroy
    @project.unarchive!
    redirect_to @project, notice: t("notices.unarchived", name: @project.name), status: :see_other
  end

  private

  def set_project
    @project = Project.find(params.expect(:project_id))
  end
end
```

```ruby
# app/controllers/imports_controller.rb
class ImportsController < ApplicationController
  MAX_BYTES = 1.megabyte

  before_action :set_project

  def new
    @errors = []
  end

  # multipart/form-data で、CSV のファイルを受け取る
  def create
    file = params.expect(:file)
    return head :bad_request unless file.respond_to?(:read)
    return head :content_too_large if file.size > MAX_BYTES

    result = TaskCsvImport.new(@project, file.read).call
    if result.success?
      redirect_to @project, notice: t("notices.imported", count: result.tasks.size)
    else
      @errors = result.errors
      render :new, status: :unprocessable_content
    end
  end

  private

  def set_project
    @project = Project.find(params.expect(:project_id))
  end
end
```

```ruby
# app/models/task.rb
class Task < ApplicationRecord
  include Filterable
  include Labelable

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
# app/models/task/filterable.rb
module Task::Filterable
  extend ActiveSupport::Concern

  included do
    # scope は、中で nil を返すと「絞り込まない」という意味になる
    scope :with_status, ->(status) { where(status: status) if statuses.key?(status) }
    scope :assigned_to, ->(id) { where(assignee_id: id) if id.present? }
    scope :labeled, ->(name) { where(id: TaskLabel.joins(:label).where(label: { name: name }).select(:task_id)) if name.present? }
    scope :titled, ->(word) { where("tasks.title LIKE ?", "%#{sanitize_sql_like(word)}%") if word.present? }
  end

  class_methods do
    def filter_by(status: nil, assignee_id: nil, label: nil, q: nil)
      with_status(status).assigned_to(assignee_id).labeled(label).titled(q)
    end
  end
end
```

```ruby
# app/models/task_csv_export.rb
require "csv"

# タスクの一覧を、表計算ソフトで開ける CSV にする
class TaskCsvExport
  HEADERS = %w[タイトル 締め切り 担当 状態 ラベル].freeze

  def initialize(tasks)
    @tasks = tasks
  end

  # 先頭の印（BOM）がないと、表計算ソフトで文字化けすることがある
  def to_s
    "\uFEFF" + CSV.generate { |csv| [HEADERS, *rows].each { |row| csv << row.map { |cell| plain(cell) } } }
  end

  private

  def rows
    @tasks.map do |task|
      [task.title, task.due_on&.iso8601, task.assignee&.name, Task.human_attribute_name("status.#{task.status}"), task.label_names.presence]
    end
  end

  # = などで始まる文字は、開いたときに式として実行される。頭に ' を付けて、ただの文字にする
  def plain(cell) = cell.to_s.match?(/\A[=+\-@\t\r]/) ? "'#{cell}" : cell
end
```

```erb
<%# app/views/projects/show.html.erb %>
<% content_for :title, @project.name %>
<h1><%= @project.name %></h1>
<p>
  <%= link_to "新しいタスク", new_project_task_path(@project) %>
  <%= link_to "名前を変える", edit_project_path(@project) %>
  <%= link_to "取り込む", new_project_import_path(@project) %>
  <%= link_to "書き出す", project_path(@project, format: :csv, **@filter) %>
</p>
<%= render "filter", project: @project, filter: @filter %>

<ul class="tasks">
  <%= render @tasks %>
</ul>
<% if @tasks.empty? %><p>タスクはありません。</p><% end %>

<% if @project.archived? %>
  <%= button_to "使うものに戻す", project_archive_path(@project), method: :delete %>
<% else %>
  <%= button_to "しまう", project_archive_path(@project) %>
<% end %>
```

```erb
<%# app/views/projects/_filter.html.erb %>
<%# locals: (project:, filter:) %>
<%= form_with url: project_path(project), method: :get, class: "filter" do |form| %>
  <%= form.label :q, "ことば" %>
  <%= form.search_field :q, value: filter[:q] %>
  <%= form.label :status, Task.human_attribute_name(:status) %>
  <%= form.select :status, options_for_select(status_options, filter[:status]), include_blank: "すべて" %>
  <%= form.label :assignee_id, Task.human_attribute_name(:assignee) %>
  <%= form.select :assignee_id, options_from_collection_for_select(User.order(:name), :id, :name, filter[:assignee_id].to_i), include_blank: "すべて" %>
  <%= form.label :label, Task.human_attribute_name(:labels) %>
  <%= form.select :label, options_for_select(Label.order(:name).pluck(:name), filter[:label]), include_blank: "すべて" %>
  <%= form.submit "絞り込む", name: nil %>
<% end %>
```

```erb
<%# app/views/imports/new.html.erb %>
<% content_for :title, "CSV の取り込み" %>
<h1>CSV の取り込み</h1>
<p>1 行目に「タイトル」「締め切り」「担当」の見出しを書いてください。</p>
<% if @errors.any? %>
  <ul class="errors" role="alert">
    <% @errors.each do |message| %><li><%= message %></li><% end %>
  </ul>
<% end %>
<%= form_with url: project_import_path(@project), multipart: true do |form| %>
  <p>
    <%= form.label :file, "ファイル" %>
    <%= form.file_field :file, accept: ".csv,text/csv", required: true %>
  </p>
  <%= form.submit "取り込む" %>
<% end %>
```

```erb
<%# app/views/tasks/_form.html.erb %>
<%# locals: (task:, url:) %>
<%= form_with model: task, url: url do |form| %>
  <%= render "shared/errors", record: task %>
  <p>
    <%= form.label :title %>
    <%= form.text_field :title, required: true, maxlength: 100 %>
  </p>
  <p>
    <%= form.label :notes %>
    <%= form.text_area :notes, rows: 5 %>
  </p>
  <p>
    <%= form.label :due_on %>
    <%= form.date_field :due_on %>
  </p>
  <p>
    <%= form.label :status %>
    <%= form.select :status, status_options %>
  </p>
  <p>
    <%= form.label :assignee_id %>
    <%= form.collection_select :assignee_id, User.order(:name), :id, :name, include_blank: "なし" %>
  </p>
  <p>
    <%= form.label :label_names %>
    <%= form.text_field :label_names, list: "labels", placeholder: "買い物, 急ぎ" %>
    <datalist id="labels"><%= options_for_select Label.order(:name).pluck(:name) %></datalist>
  </p>
  <%= form.submit %>
<% end %>
```

```ruby
# app/helpers/tasks_helper.rb
module TasksHelper
  # [["これから", "todo"], …]
  def status_options = Task.statuses.keys.map { |status| [Task.human_attribute_name("status.#{status}"), status] }

  # 終わったかどうかで、押したときの動きが変わるボタン
  def completion_button(task)
    if task.done?
      button_to "戻す", task_completion_path(task), method: :delete, aria: { label: "#{task.title}を、終わっていない状態に戻す" }
    else
      button_to "終わった", task_completion_path(task), aria: { label: "#{task.title}を終わらせる" }
    end
  end
end
```

```ruby
# db/seeds.rb
# 何度実行しても同じ結果になるように、探してから作る
yamada = User.find_or_create_by!(email: "yamada@example.com") { |user| user.name = "山田" }
sato = User.find_or_create_by!(email: "sato@example.com") { |user| user.name = "佐藤" }
shopping, urgent = %w[買い物 急ぎ].map { |name| Label.find_or_create_by!(name: name) }

home = Project.find_or_create_by!(name: "家のこと")
if home.tasks.none?
  home.tasks.create!(title: "牛乳を買う", due_on: Date.current, assignee: yamada, labels: [shopping])
  home.tasks.create!(title: "電気代を払う", due_on: Date.current.yesterday, assignee: sato, labels: [urgent])
  home.tasks.create!(title: "本を返す", status: :done)
end

work = Project.find_or_create_by!(name: "仕事")
work.tasks.create!(title: "週報を書く", assignee: yamada, status: :doing) if work.tasks.none?
```

- `ActiveSupport::Concern` に絞り込みを分けたので、`Task` は 1 画面に収まる
- 取り込みと書き出しは、画面を知らないクラス。テストも、コマンドからの実行も簡単
- 書き出しで `=` の前に `'` を付けるのは、CSV を開いた表計算ソフトが、利用者の書いた文字を式として実行するのを防ぐため

---

[前へ：第5部 総合演習](capstone.md) ｜ [目次](../README.md) ｜ [次へ：第6部 フロントエンド](../part06/README.md)
