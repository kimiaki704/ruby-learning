# 第 28 章　ビューとフォーム：画面を部品で組み立てる

## この章のゴール

- レイアウト・ビュー・パーシャルの役割を分けて、HTML を組み立てられる
- `form_with` が作る HTML を説明でき、エラーを出し直せる
- ビューにロジックが増えたとき、ヘルパーに移せる
- 日本語の文言や日付の形を、1 か所で管理できる
- 画面の動きを、テストで確かめられる

## iOS の視点

SwiftUI の `body` は、小さな `View` の組み合わせでした。Rails のビューも、部品に分けて組み立てます。

| SwiftUI | Rails |
| --- | --- |
| `NavigationStack` の外側の枠 | レイアウト |
| 画面ごとの `View` | ビュー（`show.html.erb`） |
| 使い回す小さな `View` | パーシャル（`_task.html.erb`） |
| 表示用の計算プロパティ | ヘルパー |
| `ForEach` | コレクションの描画 |

違うのは、状態を持たないことです。HTML を作って送ったら、それで終わりです。押されたら、またサーバーに届き、新しい HTML を返します。

## レイアウト

```erb
<%# app/views/layouts/application.html.erb %>
<!DOCTYPE html>
<html lang="ja">
  <head>
    <title><%= [content_for(:title), "タスク管理"].compact_blank.join(" - ") %></title>
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <%= csrf_meta_tags %>
    <%= csp_meta_tag %>
    <%= yield :head %>
    <%= stylesheet_link_tag :app %>
  </head>

  <body>
    <header class="site-header">
      <%= link_to "タスク管理", root_path %>
      <nav>
        <%= link_to "プロジェクト", projects_path %>
        <%= link_to "メンバー", users_path %>
      </nav>
    </header>

    <main>
      <% if notice %><p class="notice" role="status"><%= notice %></p><% end %>
      <%= yield %>
    </main>
  </body>
</html>
```

- `<%= yield %>` の場所に、それぞれのビューが入る
- `content_for :title` で、ビューからレイアウトへ文字を渡せる。`yield :title` の場所に、いくつでも用意できる
- `csrf_meta_tags` は、JavaScript から送るときに使う合い言葉（第 17 章）

## ビューとパーシャル

```erb
<%# app/views/projects/show.html.erb %>
<% content_for :title, @project.name %>
<h1><%= @project.name %></h1>
<p>
  <%= link_to "新しいタスク", new_project_task_path(@project) %>
  <%= link_to "名前を変える", edit_project_path(@project) %>
</p>

<ul class="tasks">
  <%= render @tasks %>
</ul>
<% if @tasks.empty? %><p>タスクはありません。</p><% end %>
```

```erb
<%# app/views/tasks/_task.html.erb %>
<%# locals: (task:) %>
<li id="<%= dom_id(task) %>" class="<%= class_names("task", done: task.done?, overdue: task.overdue?) %>">
  <%= completion_button(task) %>
  <%= link_to task.title, task %>
  <%= tag.time(l(task.due_on, format: :short), datetime: task.due_on) if task.due_on %>
  <%= tag.span(task.assignee.name, class: "assignee") if task.assignee %>
  <% task.labels.each do |label| %>
    <span class="label"><%= label.name %></span>
  <% end %>
  <%= tag.span("コメント #{task.comments_count}") if task.comments_count.positive? %>
</li>
```

`<%= render @tasks %>` の 1 行で、タスクの数だけ `tasks/_task.html.erb` が描かれます。名前の決まりから、どのファイルを使うかが分かるからです。`each` で 1 件ずつ `render` を呼ぶより、速く済みます。

1 行目の `locals:` は、このパーシャルが受け取る値の宣言です。渡し忘れたり、違う名前で渡したりすると、すぐにエラーになります。Swift の関数の引数と同じ役割です。パーシャルの中で `@tasks` のような変数を使うと、どこから来た値なのかが分からなくなります。必ず引数で渡してください。

### よく使うメソッド

| 書き方 | 結果 |
| --- | --- |
| `link_to "牛乳", task` | `<a href="/tasks/1">牛乳</a>` |
| `class_names("task", done: true, overdue: false)` | `task done` |
| `tag.time("明日", datetime: date)` | `<time datetime="2026-12-27">明日</time>` |
| `l(date, format: :long)` | `2026年12月26日(土)` |
| `number_with_delimiter(1234567)` | `1,234,567` |
| `dom_id(task)` | `task_1` |

### エスケープ

`<%= %>` に入れた文字は、自動でエスケープされます。第 16 章で `raw` を使ったときの注意は、`raw` と `html_safe` にそのまま当てはまります。利用者の文字には、絶対に使いません。

`simple_format` は、改行を `<br>` に変えて、HTML のまま返すメソッドです。渡す前に `h()` で包み、利用者の書いたタグを文字に直しています。

## link\_to と button\_to

`link_to` が作るのは `<a>` です。押すと `GET` が飛びます。消す、終わらせる、といった変更には使えません。検索エンジンやブラウザの先読みが、リンクを勝手にたどることもあるからです（第 5 章）。

`button_to` は、ボタンが 1 つだけのフォームを作ります。

```html
<form class="button_to" method="post" action="/tasks/1">
  <input type="hidden" name="_method" value="delete">
  <button type="submit">消す</button>
</form>
```

HTML のフォームは、`GET` と `POST` しか送れません。そこで `_method` という隠した値に本当のメソッドを書き、`Rack::MethodOverride` というミドルウェアが読み替えます。

## フォーム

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
    <%= form.select :status, Task.statuses.keys.map { |status| [Task.human_attribute_name("status.#{status}"), status] } %>
  </p>
  <p>
    <%= form.label :assignee_id %>
    <%= form.collection_select :assignee_id, User.order(:name), :id, :name, include_blank: "なし" %>
  </p>
  <fieldset>
    <legend><%= Task.human_attribute_name(:labels) %></legend>
    <%= form.collection_check_boxes :label_ids, Label.order(:name), :id, :name do |box| %>
      <%= box.label { safe_join([box.check_box, box.text], " ") } %>
    <% end %>
  </fieldset>
  <%= form.submit %>
<% end %>
```

`form_with` に新しいモデルを渡すと、作るためのフォーム。保存済みのモデルなら、変えるためのフォームになります。タイトルの部分は、次の HTML になります。

```html
<form action="/tasks/1" accept-charset="UTF-8" method="post">
  <input type="hidden" name="_method" value="patch">
  <label for="task_title">タイトル</label>
  <input type="text" value="牛乳を買う" name="task[title]" id="task_title">
  <input type="submit" name="commit" value="更新する">
</form>
```

- `name="task[title]"` なので、`params[:task][:title]` で受け取れる
- `label` の `for` と、入力欄の `id` がそろう。ラベルを押すと、入力欄が選ばれる
- `value` には、いまの値が入る。検証に失敗したあとも、入力した文字が残る

本番の HTML には、`authenticity_token` という隠した値も入ります。よそのサイトから勝手に送られた `POST` を断るためのものです（第 17 章）。

### エラーの出し直し

```erb
<%# app/views/shared/_errors.html.erb %>
<%# locals: (record:) %>
<% if record.errors.any? %>
  <div class="errors" role="alert">
    <p><%= t("errors.template.body") %></p>
    <ul>
      <% record.errors.full_messages.each do |message| %>
        <li><%= message %></li>
      <% end %>
    </ul>
  </div>
<% end %>
```

コントローラの `create` は、失敗すると `render :new` で同じ画面を出します。`@task` は、入力された値と `errors` を持ったままなので、フォームにそのまま表示できます。

HTML の `required` や `maxlength` は、すぐに知らせるための親切です。`curl` なら簡単に飛ばせるので、モデルの検証は必ず残します。

### チェックボックスの罠

チェックを全部外して送ると、ブラウザは何も送りません。すると、「全部外した」のか「欄がなかった」のかが区別できません。Rails は、空の値を隠して一緒に送ります。`label_ids: ["", "3"]` のように空の文字が混ざるのは、そのためです。

## ビューにロジックが増えたら

ビューの中に `if` や計算が増えてきたら、名前を付けて移します。

```ruby
# app/helpers/tasks_helper.rb
module TasksHelper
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

| 移す先 | 向いているもの |
| --- | --- |
| ヘルパー | 見た目の都合。言葉、色、タグ |
| モデル | データの意味。`overdue?` は画面がなくても成り立つ |
| コントローラ | どのデータを使うか |

ビューから `Task.where(…)` を呼ばないでください。画面を直した人が、知らないうちに N+1 を作ります。例外は、`User.order(:name)` のような、フォームの選択肢だけにしています。

ヘルパーで HTML を作るときは、`tag` や `button_to` を使います。`"<b>#{task.title}</b>".html_safe` と書くと、`title` のエスケープが抜けます。

## 言葉を 1 か所に集める

```yaml
# config/locales/ja.yml
ja:
  notices:
    created: "%{name}を作りました"
    updated: "%{name}を変更しました"
    destroyed: "%{name}を消しました"
    commented: コメントしました
  activerecord:
    models:
      project: プロジェクト
      task: タスク
      user: メンバー
      comment: コメント
      label: ラベル
    attributes:
      project:
        name: プロジェクト名
      task:
        project: プロジェクト
        title: タイトル
        notes: メモ
        due_on: 締め切り
        status: 状態
        assignee: 担当
        labels: ラベル
        assignee_id: 担当
      task/status:
        todo: これから
        doing: 作業中
        done: 終わり
      user:
        name: 名前
        email: メールアドレス
      comment:
        author: 書いた人
        author_id: 書いた人
        body: コメント
      label:
        name: ラベル名
```

コードには `t("notices.created", name: …)` と書き、文は `ja.yml` に置きます。`human_attribute_name` は、列の名前を日本語に直します。英語版が必要になっても、ファイルを 1 つ足すだけです。

日付と時刻は、`l` で決まった形にします。`strftime` をあちこちに書くと、画面ごとに形が変わってしまいます。

## テスト

画面のテストは、見た目ではなく、**役に立つ情報があるか**を確かめます。

```ruby
# test/integration/tasks_test.rb（一部）
test "作ると、プロジェクトのページへ移り、一覧に出る" do
  get new_project_task_url(projects(:home))
  assert_dom "form[action=?][method=post]", project_tasks_path(projects(:home))

  post project_tasks_url(projects(:home)), params: {
    task: { title: "本を返す", due_on: "2027-01-10", assignee_id: users(:sato).id, label_ids: ["", labels(:urgent).id] }
  }
  assert_redirected_to projects(:home)
  follow_redirect!
  assert_dom "[role=status]", "本を返すを作りました"
  assert_dom "##{dom_id(Task.last)}" do
    assert_dom "a", "本を返す"
    assert_dom "time[datetime='2027-01-10']", "01/10"
    assert_dom ".assignee", "佐藤"
    assert_dom ".label", "急ぎ"
  end
end

test "タイトルが空なら、入力を残したまま 422 で出し直す" do
  assert_no_difference("Task.count") do
    post project_tasks_url(projects(:home)), params: { task: { title: "", notes: "図書館は 5 時まで" } }
  end
  assert_response 422
  assert_dom "[role=alert] li", "タイトルを入力してください"
  assert_dom "textarea", /図書館は 5 時まで/
end

test "利用者が書いた HTML は、文字として出す" do
  tasks(:milk).update!(title: "<b>牛乳</b>", notes: "1 行目\n<script>alert(1)</script>")
  get task_url(tasks(:milk))
  assert_dom "h1", text: "<b>牛乳</b>"
  assert_dom "main script", count: 0
  assert_dom "main p br"
end
```

`assert_dom` は、CSS のセレクタで HTML の中を探します。細かい構造まで書くと、デザインを直すたびに壊れます。「状態を知らせる場所に、この文がある」くらいに留めます。

残りのビューとコントローラも、同じ形です。自分で書いてから、解答のページと比べてください。

## まとめ

- レイアウト、ビュー、パーシャルに分ける。パーシャルには引数で渡し、`locals:` で宣言する
- 変更するものは `button_to`。`link_to` は読むだけ
- 失敗したら 422 で同じフォーム。入力とエラーを残す
- 見た目の計算はヘルパー、意味の計算はモデル
- 文と日付の形は `ja.yml` に集める

## 演習課題

### 28-1 ★ 安全な行を選ぶ

`task.title` は、利用者が書いた文字です。危ないものはどれですか。直し方も書いてください。

```erb
① <h1><%= task.title %></h1>
② <h1><%= raw task.title %></h1>
③ <%= "<h1>#{task.title}</h1>".html_safe %>
④ <%= tag.h1 task.title %>
⑤ <%= link_to "参考", task.url %>
⑥ <div data-title="<%= task.title %>"></div>
```

### 28-2 ★ どこに置くか

次のコードは、モデル・ヘルパー・コントローラ・`ja.yml` のどこに置きますか。

1. 締め切りまでの日数を計算する
2. 「あと 3 日」という文を作る
3. 締め切りの近い順に 10 件を取り出す
4. 遅れているタスクの行に、赤い印のクラスを付ける
5. 「保存しました」という文

### 28-3 ★★ 日付を言葉にする

締め切りを、「今日」「明日」「3 日前に過ぎました」のように出すヘルパーを書いてください。

```ruby
# test/helpers/tasks_helper_test.rb
require "test_helper"

class TasksHelperTest < ActionView::TestCase
  test "近い日は言葉で、遠い日は日付で" do
    today = Date.new(2026, 12, 26)
    texts = { -3 => "3 日前に過ぎました", 0 => "今日", 1 => "明日", 3 => "あと 3 日（火）", 5 => "あと 5 日（木）", 20 => "2027 年 1 月 15 日" }
    texts.each do |days, text|
      assert_equal text, due_text(today + days, today)
    end
    assert_equal "12 月 24 日", due_text(Date.new(2026, 12, 24), Date.new(2026, 12, 1))
  end

  test "機械が読める日付と、過ぎた印が付く" do
    time = Nokogiri::HTML5.fragment(due_on_text(Date.new(2026, 12, 25), today: Date.new(2026, 12, 26))).at("time")
    assert_equal ["2026-12-25", "overdue"], [time["datetime"], time["class"]]
  end

  private

  def due_text(date, today) = Nokogiri::HTML5.fragment(due_on_text(date, today: today)).text
end
```

引数に `today:` があるのは、なぜでしょうか。

### 28-4 ★★ 入力欄をひとまとめに

ラベル、入力欄、説明、エラーを、いつも同じ形で出す `FormBuilder` を作ります。エラーを画面の上にまとめて出すより、欄のすぐそばに出すほうが親切です。

```ruby
# test/helpers/field_builder_test.rb
require "test_helper"

class FieldBuilderTest < ActionView::TestCase
  test "ラベルと入力欄をつなぐ" do
    html = field(Task.new(title: "本を返す"), :title, hint: "100 文字まで")
    assert_equal "task_title", html.at("label")["for"]
    assert_equal ["task_title", "本を返す", "task_title_hint"], attributes(html.at("input"), "id", "value", "aria-describedby")
    assert_equal "100 文字まで", html.at("#task_title_hint").text
    assert_nil html.at("input")["aria-invalid"]
  end

  test "エラーがあれば、その欄に付ける" do
    task = Task.new(title: "", project: projects(:home)).tap(&:validate)
    html = field(task, :title, hint: "100 文字まで")
    assert_equal ["true", "task_title_hint task_title_error"], attributes(html.at("input"), "aria-invalid", "aria-describedby")
    assert_equal "タイトルを入力してください", html.at("#task_title_error").text
  end

  test "種類を選べて、利用者の文字はエスケープされる" do
    html = field(Task.new(notes: "<script>"), :notes, as: :textarea, rows: 5)
    assert_equal "<script>", html.at("textarea").text.strip
    assert_equal "date", field(Task.new, :due_on, as: :date).at("input")["type"]
  end

  private

  def attributes(node, *names) = names.map { |name| node[name] }

  def field(record, ...)
    html = nil
    form_with(model: record, url: "/", builder: FieldBuilder) { |form| html = form.field(...) }
    Nokogiri::HTML5.fragment(html)
  end
end
```

`aria-describedby` と `aria-invalid` が、どんな人の役に立つのかも調べてください（第 31 章）。

**使い方のまとめ**

- `object.errors.full_messages_for(:title)`：その項目のエラーだけを、文の配列で返す
- `field_id(:title, :error)`：`task_title_error` のような、重ならない id を作る
- `@template.tag.div(class: "field") { … }`、`@template.safe_join([…])`：`FormBuilder` の中でも、ビューと同じヘルパーを使える

### 28-5 ★★ 残りの画面を作る

次の画面を作り、テストに合格させてください。

```ruby
# test/integration/projects_test.rb
require "test_helper"

class ProjectsTest < ActionDispatch::IntegrationTest
  test "一覧に、進み具合が出る" do
    get root_url
    assert_dom ".projects li", 2
    assert_dom ".projects li", /家のこと\s+2 件中 0 件/
    assert_dom "title", "プロジェクト - タスク管理"
  end

  test "作る、変える、消す" do
    post projects_url, params: { project: { name: "旅行" } }
    project = Project.last
    assert_redirected_to project_url(project)

    patch project_url(project), params: { project: { name: "" } }
    assert_response 422
    patch project_url(project), params: { project: { name: "夏の旅行" } }
    assert_equal "夏の旅行", project.reload.name

    delete project_url(project)
    assert_redirected_to projects_url
    assert_not Project.exists?(project.id)
  end

  test "タスクが増えても、問い合わせの数は変わらない" do
    get project_url(projects(:home))  # 1 回目は、準備が混ざるので数えない
    count = count_queries { get project_url(projects(:home)) }
    5.times { |i| projects(:home).tasks.create!(title: "タスク#{i}", assignee: users(:sato), labels: [labels(:urgent)]) }
    assert_equal count, count_queries { get project_url(projects(:home)) }
  end

  private

  def count_queries(&)
    count = 0
    counter = ->(*, payload) { count += 1 unless payload[:name] == "SCHEMA" }
    ActiveSupport::Notifications.subscribed(counter, "sql.active_record", &)
    count
  end
end
```

```ruby
# test/integration/comments_test.rb
require "test_helper"

class CommentsTest < ActionDispatch::IntegrationTest
  test "コメントを書いて、消せる" do
    post task_comments_url(tasks(:milk)), params: { comment: { author_id: users(:sato).id, body: "低脂肪で" } }
    assert_redirected_to task_url(tasks(:milk))
    follow_redirect!
    assert_dom ".comment", /佐藤.*低脂肪で/m

    delete task_comment_url(tasks(:milk), Comment.last)
    assert_equal 0, tasks(:milk).reload.comments_count
  end

  test "空なら、タスクの画面のまま知らせる" do
    post task_comments_url(tasks(:bill)), params: { comment: { author_id: "", body: "" } }
    assert_response 422
    assert_dom "h1", "電気代を払う"
    assert_dom ".comment", 1
    assert_dom "[role=alert] li", 2
  end

  test "ほかのタスクのコメントは消せない" do
    delete task_comment_url(tasks(:milk), comments(:reminder))
    assert_response :not_found
  end
end
```

### 28-6 ★★★ カレンダー

締め切りを、1 か月のカレンダーに並べてください。日曜始まりで、前後の月の日も埋めます。

```ruby
# test/integration/calendar_test.rb
require "test_helper"

class CalendarTest < ActionDispatch::IntegrationTest
  test "日曜始まりで、前後の月の日も並ぶ" do
    get calendar_url(month: "2026-12")
    assert_dom "h1", "2026 年 12 月"
    assert_dom "tbody tr", 5
    assert_dom "td:first-of-type[data-date='2026-11-29'].outside"
    assert_dom "td[data-date='2027-01-02'].outside"
  end

  test "締め切りの日に、タスクが出る" do
    tasks(:milk).update!(due_on: "2026-12-24")
    get calendar_url(month: "2026-12")
    assert_dom "td[data-date='2026-12-24'] a", "牛乳を買う"
  end

  test "おかしな月なら、今月にする" do
    travel_to Time.zone.local(2026, 12, 26, 12, 0) do
      ["2026-99", "abc", nil, { a: 1 }].each do |month|
        get calendar_url, params: { month: month }
        assert_response :success
        assert_dom "td.today[data-date='2026-12-26']"
      end
    end
  end
end
```

日付の計算は、ビューに書かずに、`MonthCalendar` というクラスに分けてください。問い合わせは 1 回で済ませます。

**使い方のまとめ**

- `Date.new(2026, 12, 26).beginning_of_month` → `Tue, 01 Dec 2026`：月のはじめの日。終わりは `end_of_month`、前後の月は `prev_month` と `next_month`
- `Date.new(2026, 12, 1).beginning_of_week(:sunday)` → `Sun, 29 Nov 2026`：日曜から始まる週の、はじめの日。終わりは `end_of_week(:sunday)`
- `Date.strptime("2026-12", "%Y-%m")` → `Tue, 01 Dec 2026`：決まった形の文字を、日付にする。読めなければ `Date::Error` になる
- `(1..6).each_slice(3).to_a` → `[[1, 2, 3], [4, 5, 6]]`：決まった数ずつに分ける。日付の範囲でも使える

---

[前へ：第27章 関連とクエリ](ch27-associations-queries.md) ｜ [目次](../README.md) ｜ [次へ：第29章 設計](ch29-design.md)
