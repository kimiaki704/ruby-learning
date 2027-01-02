# 第 25 章　ルーティングとコントローラ：7 つの動きにそろえる

## この章のゴール

- `resources` が作る 7 つのアクションを、メソッドとパスから答えられる
- 迷ったときに、アクションを増やさずにリソースを増やせる
- 送られてきた値を `params.expect` で受け取り、余計なものを捨てられる
- 状態コードとリダイレクトを正しく返せる
- コントローラの動きを、リクエストのテストで確かめられる

## iOS の視点

iOS の画面遷移を思い出してください。一覧があり、1 件を押すと詳しい画面、右上の＋で作る画面、編集を押すと変更の画面。どのアプリでも、だいたいこの形です。

Rails は、この「よくある形」に 7 つの名前を付けました。名前がそろっていると、初めて見るコードでも、どこに何があるかが分かります。

コントローラの役目は、`UIViewController` より狭いものです。リクエストを受け、モデルに頼み、結果を返す。それだけです。画面の部品も、業務の決まりも、ここには置きません。

## 最初のモデル

動かすものがないと始まらないので、小さな `Task` を用意します。中身は、次の章で詳しく学びます。

```bash
bin/rails generate model Task title:string done:boolean
```

作られたファイルを、次のように直します。

```ruby
# db/migrate/20261201100000_create_tasks.rb
class CreateTasks < ActiveRecord::Migration[8.1]
  def change
    create_table :tasks do |t|
      t.string :title, null: false
      t.boolean :done, null: false, default: false

      t.timestamps
    end
  end
end
```

```ruby
# app/models/task.rb
class Task < ApplicationRecord
  validates :title, presence: true, length: { maximum: 100 }
end
```

```bash
bin/rails db:migrate
```

## resources：7 つのアクション

```ruby
# config/routes.rb
Rails.application.routes.draw do
  get "up" => "rails/health#show", as: :rails_health_check

  resources :tasks do
    resource :completion, only: %i[create destroy]
  end

  root "tasks#index"
end
```

`resources :tasks` の 1 行で、次の道が全部できます。

```text
$ bin/rails routes -c tasks
   Prefix Verb   URI Pattern               Controller#Action
    tasks GET    /tasks(.:format)          tasks#index
          POST   /tasks(.:format)          tasks#create
 new_task GET    /tasks/new(.:format)      tasks#new
edit_task GET    /tasks/:id/edit(.:format) tasks#edit
     task GET    /tasks/:id(.:format)      tasks#show
          PATCH  /tasks/:id(.:format)      tasks#update
          PUT    /tasks/:id(.:format)      tasks#update
          DELETE /tasks/:id(.:format)      tasks#destroy
     root GET    /                         tasks#index
```

| アクション | すること | 画面 |
| --- | --- | --- |
| `index` | 一覧 | ある |
| `show` | 1 件 | ある |
| `new` | 作るためのフォーム | ある |
| `create` | 作る | 失敗したときだけ、`new` を出し直す |
| `edit` | 変えるためのフォーム | ある |
| `update` | 変える | 失敗したときだけ、`edit` を出し直す |
| `destroy` | 消す | ない |

左端の `Prefix` に `_path` や `_url` を付けると、URL を作るメソッドになります。`task_path(task)` は `/tasks/12`、`task_url(task)` は `http://…/tasks/12` です。URL を文字列で書かないでください。変えたときに、直し忘れが出ます。

使わない道は、作らないでおきます。

```ruby
resources :tasks, only: %i[index show]
resources :tasks, except: :destroy
```

### 8 つ目が欲しくなったら

「終わったことにする」を足したくなりました。`post "/tasks/:id/finish"` のようにアクションを増やすと、すぐに `finish`、`unfinish`、`archive`、`copy` と並び、名前の付け方もばらばらになります。

代わりに、**名詞を探します。** 「完了」というものを作る、消す、と考えると、7 つの中に収まります。

```text
$ bin/rails routes -c completions
         Prefix Verb   URI Pattern                          Controller#Action
task_completion DELETE /tasks/:task_id/completion(.:format) completions#destroy
                POST   /tasks/:task_id/completion(.:format) completions#create
```

```ruby
# app/controllers/completions_controller.rb
class CompletionsController < ApplicationController
  before_action :set_task

  # POST /tasks/:task_id/completion
  def create
    @task.update!(done: true)
    redirect_back_or_to tasks_url, status: :see_other
  end

  # DELETE /tasks/:task_id/completion
  def destroy
    @task.update!(done: false)
    redirect_back_or_to tasks_url, status: :see_other
  end

  private

  def set_task
    @task = Task.find(params.expect(:task_id))
  end
end
```

`resource` と単数で書いたのは、1 つのタスクに完了は 1 つだからです。番号が要らないので、パスに `:id` が付きません。

この考え方は、API を設計するときにも、そのまま使えます（第 35 章）。

## コントローラ

```ruby
# app/controllers/tasks_controller.rb
class TasksController < ApplicationController
  before_action :set_task, only: %i[show edit update destroy]

  def index
    @tasks = Task.order(:done, :id)
  end

  def show
  end

  def new
    @task = Task.new
  end

  def create
    @task = Task.new(task_params)
    if @task.save
      redirect_to @task, notice: "タスクを作りました"
    else
      render :new, status: :unprocessable_content
    end
  end

  def edit
  end

  def update
    if @task.update(task_params)
      redirect_to @task, notice: "タスクを変更しました", status: :see_other
    else
      render :edit, status: :unprocessable_content
    end
  end

  def destroy
    @task.destroy!
    redirect_to tasks_url, notice: "タスクを消しました", status: :see_other
  end

  private

  def set_task
    @task = Task.find(params.expect(:id))
  end

  def task_params
    params.expect(task: [:title])
  end
end
```

上から順に見ていきます。

### フィルタ

`before_action :set_task` は、アクションの前に呼ばれます。第 17 章で作ったものと同じです。フィルタの中で `redirect_to` や `head` を呼ぶと、アクションは実行されません。

フィルタを増やしすぎると、何が起きるのかを追えなくなります。「同じ 1 件を取り出す」「ログインを確かめる」くらいに留めてください。

### 見つからないとき

`Task.find` は、見つからないと `ActiveRecord::RecordNotFound` を投げます。Rails は、これを 404 に変えます。`if` で調べる必要はありません。`find_by(id: …)` は、見つからないと `nil` を返します。ないことが普通にありえるときは、こちらを使います。

### 描くか、移るか

- **保存できた：** `redirect_to`。再読み込みしても、もう一度送られない（第 16 章）
- **保存できなかった：** `render :new`。入力した値とエラーを持ったまま、同じ画面を出す

`render` は、ビューを選ぶだけです。`new` アクションは実行されません。

| 場面 | 状態コード | 書き方 |
| --- | --- | --- |
| 作って移る | 302 | `redirect_to @task` |
| 変えて・消して移る | 303 | `status: :see_other` |
| 検証に失敗 | 422 | `status: :unprocessable_content` |
| 本文のない返事 | 204 など | `head :no_content` |

`PATCH` や `DELETE` のあとは、303 にします。302 だと、ブラウザが同じメソッドで移動先を呼ぶことがあるからです。

`notice:` は、次のページで 1 回だけ使えるお知らせです。フラッシュと呼びます。レイアウトの `<%= notice %>` で表示します。

## 値を受け取る

`params` には、パス、クエリ、本文の値が全部入っています。どれも利用者が自由に決められる値です。

```ruby
Task.new(params[:task])   # ActiveModel::ForbiddenAttributesError になる
```

もしこれが通ると、フォームにない項目まで書き換えられます。利用者の表に `admin` という列があれば、`user[admin]=1` と足して送るだけで、管理者になれてしまいます。そこで、**受け取るものを、名前で許します。**

```ruby
params.expect(task: [:title])
params.expect(task: [:title, :due_on, { label_ids: [] }])  # 配列も許す
params.expect(:id)
```

`expect` は、許していない項目を捨てます。形が違えば、400 を返します。`?task=こんにちは` のように、Hash のはずのところに文字列が来ても、アプリの奥まで届きません。

Rails 7 までは `params.require(:task).permit(:title)` と書きました。いまも使えますが、形が違うと 500 になる場面があります。新しく書くなら `expect` を選んでください。

受け取った値の中身が正しいかは、モデルが調べます。コントローラが見るのは、形だけです。

## クッキーとセッション

```ruby
session[:last_project_id] = project.id
cookies.permanent[:theme] = "dark"
```

セッションの中身は、暗号化されてクッキーに入ります。第 17 章で見たとおり、小さな値だけを入れます。モデルを丸ごと入れてはいけません。

## 返す形を分ける

同じ URL で、HTML と JSON を返し分けられます。

```ruby
respond_to do |format|
  format.html
  format.json { render json: @tasks.as_json(only: %i[id title done]) }
end
```

`/tasks.json` か、`Accept: application/json` で JSON になります。この教材では、アプリ向けの API は別のコントローラに分けます（第 36 章）。画面と API では、変わる理由も速さも違うからです。

## テストで確かめる

ブラウザの代わりに、テストからリクエストを送ります。

```yaml
# test/fixtures/tasks.yml
milk:
  title: 牛乳を買う
  done: false

report:
  title: 週報を書く
  done: true
```

```ruby
# test/integration/tasks_test.rb
require "test_helper"

class TasksTest < ActionDispatch::IntegrationTest
  test "一覧から詳しいページへ進める" do
    get tasks_url
    assert_response :success
    assert_dom "li a", "牛乳を買う"

    get task_url(tasks(:milk))
    assert_dom "h1", "牛乳を買う"
  end

  test "作ると、そのタスクのページへ移る" do
    assert_difference("Task.count", 1) do
      post tasks_url, params: { task: { title: "本を返す" } }
    end
    assert_redirected_to task_url(Task.last)
    follow_redirect!
    assert_dom "[role=status]", "タスクを作りました"
  end

  test "タイトルが空なら、422 で同じ画面を出す" do
    assert_no_difference("Task.count") do
      post tasks_url, params: { task: { title: "" } }
    end
    assert_response 422
    assert_dom "[role=alert]", /入力してください/
  end

  test "形の違う入力は 400" do
    post tasks_url, params: { task: "こんにちは" }
    assert_response :bad_request
  end

  test "許していない項目は無視する" do
    patch task_url(tasks(:milk)), params: { task: { title: "豆乳を買う", done: true } }
    assert_equal ["豆乳を買う", false], tasks(:milk).reload.values_at(:title, :done)
  end

  test "終わったことにして、戻せる" do
    post task_completion_url(tasks(:milk))
    assert_predicate tasks(:milk).reload, :done?
    delete task_completion_url(tasks(:milk))
    assert_not_predicate tasks(:milk).reload, :done?
  end

  test "ないタスクは 404" do
    get task_url(0)
    assert_response :not_found
  end
end
```

`fixtures` は、テストの前に入れておくデータです。`tasks(:milk)` で呼び出せます。1 件ごとにトランザクションで包まれ、終わると元に戻ります。第 23 章で作った仕組みと同じです。

ビューのコードは、次のとおりです。詳しくは第 28 章で学びます。

```erb
<%# app/views/layouts/application.html.erb %>
<!DOCTYPE html>
<html lang="ja">
  <head>
    <title><%= content_for(:title) || "タスク管理" %></title>
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <%= csrf_meta_tags %>
    <%= csp_meta_tag %>
    <%= yield :head %>
    <%= stylesheet_link_tag :app %>
  </head>

  <body>
    <header><%= link_to "タスク管理", root_path %></header>
    <% if notice %><p role="status"><%= notice %></p><% end %>
    <main><%= yield %></main>
  </body>
</html>
```

```erb
<%# app/views/tasks/index.html.erb %>
<h1>タスク</h1>
<p><%= link_to "新しいタスク", new_task_path %></p>
<ul>
  <% @tasks.each do |task| %>
    <li>
      <%= link_to task.title, task %>
      <% if task.done? %>
        <%= button_to "戻す", task_completion_path(task), method: :delete %>
      <% else %>
        <%= button_to "終わった", task_completion_path(task) %>
      <% end %>
    </li>
  <% end %>
</ul>
```

```erb
<%# app/views/tasks/_form.html.erb %>
<%= form_with model: task do |form| %>
  <% task.errors.full_messages.each do |message| %>
    <p role="alert"><%= message %></p>
  <% end %>

  <%= form.label :title, "タイトル" %>
  <%= form.text_field :title %>
  <%= form.submit "保存する" %>
<% end %>
```

`new.html.erb` と `edit.html.erb` は、見出しと `<%= render "form", task: @task %>` だけです。

## まとめ

- `resources` の 7 つに収める。収まらなければ、名詞を探して新しいリソースにする
- コントローラは、受けて、頼んで、返すだけ
- 受け取る値は `params.expect` で名前を挙げる。余計なものは捨て、形が違えば 400
- 成功したら移る。失敗したら 422 で同じ画面を出す
- 動きは、リクエストのテストで確かめる

## 演習課題

### 25-1 ★ 道順を読む

`config/routes.rb` が本文のとおりのとき、どのアクションが呼ばれますか。なければ「404」と答えてください。

1. `GET /tasks/new`
2. `PATCH /tasks/5`
3. `GET /tasks/5/completion`
4. `POST /tasks/5/completion`
5. `DELETE /tasks`
6. `GET /tasks/abc`

### 25-2 ★ 名詞を探す

次の操作を、7 つのアクションだけで表してください。`config/routes.rb` の書き方と、コントローラの名前を答えます。

1. 記事を公開する、非公開に戻す
2. パスワードを変える
3. ログインする、ログアウトする
4. カートの中身を全部消す
5. 利用者を、別の部署に移す
6. タスクの並び順を変える

### 25-3 ★★ コピーを作る

タスクのコピーを作り、変更の画面へ移ってください。

```ruby
# test/integration/copies_test.rb
require "test_helper"

class CopiesTest < ActionDispatch::IntegrationTest
  test "コピーを作り、変更の画面へ移る" do
    assert_difference("Task.count", 1) { post task_copy_url(tasks(:report)) }
    copy = Task.order(:id).last
    assert_equal ["週報を書くのコピー", false], copy.values_at(:title, :done)
    assert_redirected_to edit_task_url(copy)
  end

  test "もとのタスクが長くても、100 文字に収まる" do
    long = Task.create!(title: "あ" * 100)
    post task_copy_url(long)
    assert_response :redirect
    assert_operator Task.order(:id).last.title.size, :<=, 100
  end
end
```

**使い方のまとめ**

- `"とても長い題名です".truncate(6)` → `"とても..."`：決まった長さに収める。入りきらないときは、終わりが `...` になる

### 25-4 ★★ 探す

一覧に、`?q=牛乳&state=open` のような絞り込みを足してください。

```ruby
# test/integration/search_test.rb
require "test_helper"

class SearchTest < ActionDispatch::IntegrationTest
  test "言葉と状態で絞れる" do
    assert_equal %w[牛乳を買う], titles(q: "牛乳")
    assert_equal %w[週報を書く], titles(state: "done")
    assert_equal [], titles(q: "牛乳", state: "done")
  end

  test "おかしな値は無視する" do
    assert_equal 2, titles(state: "'; --").size
    assert_equal 2, titles(q: { a: 1 }).size
  end

  test "% は、ただの文字として探す" do
    assert_equal [], titles(q: "%")
  end

  private

  def titles(params)
    get tasks_url, params: params
    assert_response :success
    css_select("main li a").map(&:text)
  end
end
```

`params.expect` は使えますか。使わないほうがよいとしたら、なぜですか。

**使い方のまとめ**

- `"  ".present?` → `false`：中身があるか。`nil`、空、空白だけなら偽
- `Task.sanitize_sql_like("100%")` → `"100\\%"`：`LIKE` で特別な意味を持つ `%` と `_` を、ただの文字にする

### 25-5 ★★ 見つからないときの画面

どのコントローラでも、見つからないときに同じ画面を返します。JSON で頼まれたら、JSON で返します。

```ruby
# test/integration/not_found_test.rb
require "test_helper"

class NotFoundTest < ActionDispatch::IntegrationTest
  test "HTML には HTML で、JSON には JSON で返す" do
    get task_url(0)
    assert_response :not_found
    assert_dom "h1", "見つかりません"

    get task_url(0), as: :json
    assert_response :not_found
    assert_equal({ "error" => { "code" => "not_found" } }, response.parsed_body)
  end
end
```

`rescue_from` を使います。演習 17-4 で自作したものと同じ考え方です。`StandardError` を受け止めてはいけないのは、なぜでしょうか。

**使い方のまとめ**

- `rescue_from ActiveRecord::RecordNotFound, with: :not_found`：その例外が起きたら、`not_found` メソッドに任せる
- `respond_to` の中の `format.any { … }`：ほかに書いていない、どの形で頼まれたときも

### 25-6 ★★★ まとめて終わらせる

チェックを付けたタスクを、1 回の操作で終わらせます。

```ruby
# test/integration/bulk_completions_test.rb
require "test_helper"

class BulkCompletionsTest < ActionDispatch::IntegrationTest
  setup { @other = Task.create!(title: "本を返す") }

  test "まとめて終わらせる" do
    post bulk_completion_url, params: { task_ids: [tasks(:milk).id, @other.id] }
    assert_redirected_to tasks_url
    assert_equal 0, Task.where(done: false).count
  end

  test "1 つでもなければ、何も変えない" do
    post bulk_completion_url, params: { task_ids: [@other.id, 0] }
    assert_response :not_found
    assert_not @other.reload.done?
  end

  test "空や、多すぎるときは断る" do
    post bulk_completion_url, params: { task_ids: [] }
    assert_response :bad_request
    post bulk_completion_url, params: { task_ids: (1..101).to_a }
    assert_response 413
  end
end
```

`/tasks/complete_all` のようなアクションを足さずに、どんなリソースにしますか。

**使い方のまとめ**

- `params.expect(task_ids: [])`：`task_ids` を、値の配列として受け取る。届かないときや、形が違うときは 400 になる
- `["", "1", nil].compact_blank` → `["1"]`：`nil`、空、空白だけのものを除く

---

[前へ：第24章 Rails の全体像](ch24-rails-overview.md) ｜ [目次](../README.md) ｜ [次へ：第26章 モデルとマイグレーション](ch26-models-migrations.md)
