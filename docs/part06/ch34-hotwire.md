# 第 34 章　Hotwire：HTML を送って、なめらかに動かす

## この章のゴール

- ページを丸ごと読み直さずに、画面を切り替えられる
- ほかの人の変更を、開いている画面にすぐ映せる
- 画面の一部だけを読み込み、差し替えられる
- 小さな動きを、Stimulus で HTML に結びつけられる
- SPA を選ぶべき場面を見分けられる

## iOS の視点

`UITableViewDiffableDataSource` は、新しいデータを渡すと、前との違いを調べて、変わった行だけを動かしました。Hotwire のモーフィングも、同じ発想です。ただし渡すのは、データではなく HTML です。

Web のアプリには、2 つの作り方があります。

|  | サーバーが HTML を作る | ブラウザが画面を作る（SPA） |
| --- | --- | --- |
| サーバーが返すもの | HTML | JSON |
| 画面の決まりを書く場所 | Rails | React などと、Rails の両方 |
| 書く言語 | ほとんど Ruby | Ruby と TypeScript |
| 得意なこと | 一覧、フォーム、管理画面 | 地図、図の編集、通信なしで動くもの |
| iOS アプリとの共用 | API は別に作る | 同じ API を使える |

Hotwire は、左の作り方のまま、右のようななめらかさを手に入れる道具です。1 人や小さなチームで作るなら、書く量の少ない左から始めるのを勧めます。

## 読み込む

`turbo-rails` と `stimulus-rails` は、`rails new` のときから `Gemfile` に入っています。

```ruby
# config/importmap.rb
pin "application"
pin "@hotwired/turbo-rails", to: "turbo.min.js"
pin "@hotwired/stimulus", to: "stimulus.min.js"
pin "@hotwired/stimulus-loading", to: "stimulus-loading.js"
pin_all_from "app/javascript/controllers", under: "controllers"
pin_all_from "app/javascript/lib", under: "lib"
```

```javascript
// app/javascript/application.js
import "@hotwired/turbo-rails"
import "controllers"
import { startCounters } from "lib/counter"

startCounters()
```

![Turbo Drive、モーフィング、Turbo Frame、Turbo Stream の違い。サーバーが返すのは、どれも HTML](../images/ch34-1.png)

**動かせる図**：[Turbo が書き換える所](https://kimiaki704.github.io/ruby-learning/part06/ch34-hotwire.html#ch34-turbo)

## Turbo Drive：何もしなくても速くなる

`import "@hotwired/turbo-rails"` と書いただけで、リンクとフォームの動きが変わります。Turbo が横取りして `fetch` で送り、返ってきた HTML の `<body>` だけを入れ替えます。CSS や JavaScript を読み直さないので、アプリのように切り替わります。

コードを変えずに済んだのは、第 25 章で状態コードの決まりを守っていたからです。

- 成功したら 303 で移動する
- 失敗したら 422 で同じフォームを返す

失敗を 200 で返すと、Turbo は「どうすればよいか分からない」と判断し、画面が変わりません。古い Rails のコードを新しくするときに、最初につまずく場所です。

`DOMContentLoaded` は、最初の 1 回しか起きません。ページが切り替わるたびに何かをしたいなら、`turbo:load` を使います。第 33 章のように `document` で受けておけば、どちらも気にせずに済みます。

消す前の確認も、属性だけで付けられます。

```erb
<%= button_to "消す", @task, method: :delete,
              data: { turbo_confirm: "「#{@task.title}」を消しますか？" } %>
```

## モーフィング：変わった所だけ直す

「終わった」を押すと、同じページへ戻ります。いまのままだと、一覧がいちばん上まで巻き戻ってしまいます。`show.html.erb` の上に、2 行足します。

```erb
<%# app/views/projects/show.html.erb %>
<% content_for :title, @project.name %>
<% turbo_refreshes_with method: :morph, scroll: :preserve %>
<%= turbo_stream_from @project %>

<div class="page-header">
  <h1><%= @project.name %></h1>
  <%= link_to "新しいタスク", new_project_task_path(@project), class: "button primary" %>
</div>
<%= render "progress", project: @project %>
<%= render "filter", project: @project, filter: @filter %>

<%= turbo_frame_tag "tasks", target: "_top" do %>
  <% if @tasks.empty? %>
    <p class="empty">タスクはありません。</p>
  <% else %>
    <ul class="tasks" role="list">
      <%= render @tasks %>
    </ul>
  <% end %>
<% end %>

<footer class="page-footer">
  <%= link_to "名前を変える", edit_project_path(@project) %>
  <%= link_to "取り込む", new_project_import_path(@project) %>
  <%= link_to "書き出す", project_path(@project, format: :csv, **@filter) %>
  <% if @project.archived? %>
    <%= button_to "使うものに戻す", project_archive_path(@project), method: :delete, class: "button small" %>
  <% else %>
    <%= button_to "しまう", project_archive_path(@project), class: "button small" %>
  <% end %>
</footer>
```

`turbo_refreshes_with method: :morph` は、同じページへ戻ってきたとき、新旧の HTML を見比べて、違うところだけを書き換えます。`scroll: :preserve` で、見ていた場所も保ちます。コントローラは、1 文字も変えていません。

## リアルタイム：ほかの人の変更を映す

同じプロジェクトを、2 人が開いているとします。1 人がタスクを終わらせたら、もう 1 人の画面にも映したい。足すのは 2 か所だけです。

モデルに書きます。

```ruby
class Task < ApplicationRecord
  broadcasts_refreshes_to :project
```

ビューに書きます（上の `show.html.erb` に入っています）。

```erb
<%= turbo_stream_from @project %>
```

タスクが変わって `COMMIT` されると、「読み直して」という短い合図が、そのプロジェクトを開いている全員に届きます。受け取ったブラウザは、自分のページをもう一度取りに行き、モーフィングで差分だけを直します。

HTML そのものを送らないのが、この方法のよいところです。絞り込みをしている人は、絞り込んだままの画面が新しくなります。見てよいものが人によって違っても、それぞれが自分の権限で取り直します。

合図は、Action Cable（WebSocket）で届きます。演習 7-6 で作った WebSocket を、Rails が引き受けてくれるものです。

- `turbo_stream_from` が HTML に出す名前には、署名が付いている。名前を推測して、ほかのプロジェクトを盗み聞きすることはできない
- ただし、**ページを見せてよい人にだけ、この行を出す**のは自分の責任
- 自分が起こした変更の合図は、自分のブラウザでは無視される。二重に読み直さない
- 本番では、Solid Cable がデータベースを通して、何台ものサーバーに合図を配る

1 人が 1 本の接続を持ち続けます。1 万人が開いているなら、1 万本です。変更のたびに全員が取りに来るので、大勢が同じ画面を見るサービスでは、合図を間引く、差分だけを送る、といった工夫が要ります。

## Turbo Frame：一部だけを入れ替える

絞り込みの結果だけを入れ替えます。`show.html.erb` では、一覧を `turbo_frame_tag "tasks"` で囲みました。フォームには、行き先の枠の名前を書きます。

```erb
<%# app/views/projects/_filter.html.erb %>
<%# locals: (project:, filter:) %>
<%= form_with url: project_path(project), method: :get, class: "filter", role: "search",
              data: { controller: "autosubmit", action: "input->autosubmit#later change->autosubmit#now", turbo_frame: "tasks", turbo_action: "replace" } do |form| %>
  <div class="field">
    <%= form.label :q, "ことば" %>
    <%= form.search_field :q, value: filter[:q] %>
  </div>
  <div class="field">
    <%= form.label :status, Task.human_attribute_name(:status) %>
    <%= form.select :status, options_for_select(status_options, filter[:status]), include_blank: "すべて" %>
  </div>
  <div class="field">
    <%= form.label :assignee_id, Task.human_attribute_name(:assignee) %>
    <%= form.select :assignee_id, options_from_collection_for_select(User.order(:name), :id, :name, filter[:assignee_id].to_i), include_blank: "すべて" %>
  </div>
  <div class="field">
    <%= form.label :label, Task.human_attribute_name(:labels) %>
    <%= form.select :label, options_for_select(Label.order(:name).pluck(:name), filter[:label]), include_blank: "すべて" %>
  </div>
  <%= form.submit "絞り込む", name: nil, class: "button" %>
<% end %>
```

- `turbo_frame: "tasks"` … 返ってきたページの中から、`tasks` という枠だけを取り出して入れ替える
- `turbo_action: "replace"` … アドレスも変える。再読み込みしても、人に送っても、同じ絞り込みになる
- 枠の側の `target: "_top"` … 枠の中のリンクは、枠ではなくページ全体で開く

コントローラは、いつもどおりページ全体を返すだけです。JavaScript が動かなければ、ふつうの `GET` のフォームとして働きます。

返ってきたページに同じ名前の枠がないと、画面に `Content missing` と出ます。いちばん多い失敗なので、覚えておいてください。

## Stimulus：HTML に結びつける

文字を打つたびに、自動で絞り込みたい。ここで初めて、JavaScript を書きます。

```javascript
// app/javascript/controllers/autosubmit_controller.js
import { Controller } from "@hotwired/stimulus"
import { debounce } from "lib/timing"

// 絞り込みの条件が変わったら、フォームを送る
export default class extends Controller {
  initialize() {
    this.later = debounce(() => this.now(), 300)
  }

  connect() {
    this.sent = this.query
  }

  disconnect() {
    this.later.cancel()
  }

  now() {
    this.later.cancel()
    // 入力欄から離れたときにも change が起きる。中身が同じなら送らない
    if (this.query === this.sent) return

    this.sent = this.query
    this.element.requestSubmit()
  }

  get query() {
    return new URLSearchParams(new FormData(this.element)).toString()
  }
}
```

`_filter.html.erb` の次の 2 つが、このクラスとつながっています。

```html
data-controller="autosubmit"
data-action="input->autosubmit#later change->autosubmit#now"
```

演習 33-6 で作ったものと、まったく同じ仕組みです。`debounce` は、演習 33-3 の関数を `app/javascript/lib/timing.js` に置いて使いました。

HTML を見れば、何が付いているかが分かります。あとから差し替えられた HTML にも、自動で結びつきます。値は HTML が持ち、JavaScript は動きだけを受け持つ。React とは、逆の考え方です。

`sent` と比べている行は、最初はありませんでした。言葉を打ってすぐ一覧のリンクを押すと、入力欄から離れたことで `change` が起き、もう一度送られ、リンクの移動が取り消されることがあったのです。画面の動きは、思わぬところでぶつかります。必ず、自分の手で乱暴に触ってみてください。

## Turbo Stream：何か所かを、まとめて変える

コメントを書いたら、一覧の最後に足し、フォームを空にする。2 か所を同時に変えます。

```ruby
# app/controllers/comments_controller.rb（一部）
def create
  @comment = @task.comments.new(comment_params)
  if @comment.save
    respond_to do |format|
      format.turbo_stream  # create.turbo_stream.erb
      format.html { redirect_to @task, notice: t("notices.commented") }
    end
  else
    @comments = @task.comments.includes(:author).where.not(id: nil).order(:id)
    render "tasks/show", formats: :html, status: :unprocessable_content
  end
end
```

```erb
<%# app/views/comments/create.turbo_stream.erb %>
<%= turbo_stream.append "comments", @comment %>
<%= turbo_stream.replace "comment_form", partial: "comments/form",
                         locals: { task: @task, comment: Comment.new(author: @comment.author) } %>
```

返るのは、次のような HTML です。

```html
<turbo-stream action="append" target="comments">
  <template><article id="comment_9">…</article></template>
</turbo-stream>
<turbo-stream action="replace" target="comment_form">…</turbo-stream>
```

`append`（後ろに足す）、`prepend`、`replace`（要素ごと替える）、`update`（中身だけ替える）、`remove`、`before`、`after` があります。

`format.html` も残しておきます。Turbo がなければ、第 28 章のとおりに動きます。

便利ですが、画面の部品の名前と、サーバーの処理が強く結びつきます。画面が変わるたびに、両方を直すことになります。**まずモーフィングで足りないかを考え、足りないときだけ使ってください。**

### 書きかけを守る

コメントを書いている途中に、ほかの人のコメントが届くと、モーフィングで入力欄が空に戻ってしまいます。`data-turbo-permanent` を付けた要素は、差し替えの対象から外れます。

```erb
<%# app/views/comments/_form.html.erb %>
<%# locals: (task:, comment:) %>
<%= form_with model: comment, url: task_comments_path(task), id: "comment_form", builder: FieldBuilder, class: "form",
              data: { controller: "draft", draft_key_value: "comment-#{task.id}", action: "turbo:submit-end->draft#clear" } do |form| %>
  <%= render "shared/errors", record: comment %>
  <%= form.field(:author_id) { |options| form.collection_select(:author_id, User.order(:name), :id, :name, { prompt: "選んでください" }, options) } %>
  <%= form.field :body, as: :textarea, rows: 3, data: { draft_target: "field", action: "input->draft#save", turbo_permanent: true } %>
  <%= form.submit "コメントする", class: "button primary" %>
<% end %>
```

`draft` は、書きかけをブラウザに残す Stimulus のコントローラです。演習 34-4 で作ります。

## テスト

返ってくる HTML と、合図が出ることを確かめます。

```ruby
# test/integration/hotwire_test.rb
require "test_helper"

class HotwireTest < ActionDispatch::IntegrationTest
  include ActiveJob::TestHelper

  test "コメントは、足すところと空のフォームだけを返す" do
    post task_comments_url(tasks(:milk)), params: { comment: { author_id: users(:sato).id, body: "低脂肪で" } }, as: :turbo_stream
    assert_turbo_stream action: :append, target: "comments"
    assert_turbo_stream action: :replace, target: "comment_form"
    assert_match "低脂肪で", response.body
  end

  test "Turbo のない環境では、同じ URL がページを返す" do
    post task_comments_url(tasks(:milk)), params: { comment: { author_id: users(:sato).id, body: "低脂肪で" } }
    assert_redirected_to task_url(tasks(:milk))
  end

  test "タスクが変わると、そのプロジェクトを見ている人に伝わる" do
    assert_turbo_stream_broadcasts(projects(:home), count: 1) do
      perform_enqueued_jobs { post task_completion_url(tasks(:milk)) }
    end
  end

  test "絞り込みの結果は、tasks という枠に入っている" do
    get project_url(projects(:home)), params: { q: "牛乳" }, headers: { "Turbo-Frame" => "tasks" }
    assert_dom "turbo-frame#tasks li", 1
  end
end
```

合図はジョブで送られるので、`perform_enqueued_jobs` で、その場で実行させています。

実際にブラウザを動かすテストは、第 44 章で学びます。ここでは、ブラウザを 2 つ並べ、片方で操作して、もう片方に映ることを目で確かめてください。

## アプリの中で使う

Hotwire Native を使うと、iOS や Android のアプリの中で、この画面をそのまま使えます。`WKWebView` の外側に、本物のナビゲーションバーとタブを付ける道具です。画面の移動は iOS の動きになり、中身は Rails が作ります。

全部をネイティブで書く必要のない画面、たとえば設定、ヘルプ、管理用の一覧に向いています。申請を待たずに直せるのも、利点です。通信のない場所で使うもの、細かな指の動きが大切なものは、Swift で書いてください。

## まとめ

- 状態コードを守っていれば、Turbo は入れるだけで効く
- 同じページに戻るなら、モーフィング。リアルタイムも、読み直しの合図で足りる
- 一部だけなら Frame、何か所かなら Stream
- JavaScript は Stimulus で、小さく結びつける
- 迷ったら、書く量の少ないほうから試す

## 演習課題

### 34-1 ★ 道具を選ぶ

次の動きに、何を使いますか。「何もしなくてよい」も答えの 1 つです。

1. タスクを消したあと、一覧へ戻る
2. 長いヘルプの文を、開いたときに初めて読み込む
3. パスワードの欄で、文字を見せる・隠すを切り替える
4. チャットの新しい発言を、全員の画面に足す
5. 地図の上でピンを動かし、距離を計算する
6. 「いいね」を押すと、数とボタンの色が変わる

### 34-2 ★ 原因を当てる

1. フォームでエラーになっても、画面が何も変わらない
2. リンクを押すと、一覧のあった場所に `Content missing` と出る
3. グラフを描く処理が、最初のページでしか動かない
4. ほかの人の変更が届くと、開いていたメニューが閉じる
5. 手元では映るのに、本番ではときどきしか映らない

### 34-3 ★★ その場で変える

タスクのページで、題名だけをその場で変えられるようにしてください。「題名を変える」を押すと、見出しがフォームに変わります。

```ruby
# test/integration/title_test.rb
require "test_helper"

class TitleTest < ActionDispatch::IntegrationTest
  test "題名だけを、枠の中で変える" do
    task = tasks(:milk)
    frame = "turbo-frame#title_task_#{task.id}"
    get task_url(task)
    assert_dom "#{frame} h1", "牛乳を買う"
    assert_dom "#{frame} a[href=?]", edit_task_title_path(task)

    get edit_task_title_url(task)
    assert_dom "#{frame} form"

    patch task_title_url(task), params: { task: { title: "豆乳を買う" } }
    assert_redirected_to task_url(task)
    patch task_title_url(task), params: { task: { title: "" } }
    assert_response 422
    assert_dom "#{frame} .error", "タイトルを入力してください"
  end
end
```

`TasksController` にアクションを足さずに、どんなリソースにしますか。JavaScript は 1 行も書きません。

### 34-4 ★★ 書きかけを残す

コメントの書きかけを `localStorage` に残す `draft` コントローラを書いてください。

- 文字を打つたびに残す。ページを開き直したら、戻っている
- 送れたら消す。検証に失敗したら、消さない
- `localStorage` が使えない設定でも、エラーにならない

`turbo:submit-end` というイベントの `event.detail.success` が役に立ちます。

**使い方のまとめ**

本文の `_form.html.erb` に付けた印は、JavaScript の側では次のように受け取ります。

```javascript
export default class extends Controller {
  // data-draft-target="field" の要素を、this.fieldTarget で使う
  static targets = ["field"]

  // data-draft-key-value の値を、this.keyValue で使う
  static values = { key: String }
}
```

- `localStorage.setItem("名前", "文字")`、`getItem("名前")`、`removeItem("名前")`：残す、読む、消す。なければ、`getItem` は `null` を返す
- `try { … } catch { … }`：使えない設定では、`localStorage` に触れただけで例外になる。だから、読むときも書くときも囲む

### 34-5 ★★ その場でお知らせを出す

コメントを送ると、ページを移らないので「コメントしました」が出ません。Turbo Stream で、お知らせの場所を書き換えてください。

お知らせの場所（`role="status"` の要素）は、中身が空でも、最初から置いておく必要があります。なぜでしょうか。

### 34-6 ★★★ 並べ替え

タスクを、つかんで動かせるようにします。サーバー側は、次のテストに合格させてください。

```ruby
# test/integration/position_test.rb
require "test_helper"

class PositionTest < ActionDispatch::IntegrationTest
  setup do
    @project = Project.create!(name: "引っ越し")
    @a, @b, @c = %w[見積もり 荷造り 掃除].map { |title| @project.tasks.create!(title: title) }
  end

  test "動かすと、間の番号も詰まる" do
    move(@c, 1)
    assert_equal [@c, @a, @b], order
    move(@c, 2)
    assert_equal [@a, @c, @b], order
    assert_equal [1, 2, 3], @project.tasks.by_position.pluck(:position)
  end

  test "はみ出す番号は端に、おかしな番号は 400" do
    move(@a, 99)
    assert_equal [@b, @c, @a], order
    patch task_position_url(@a), params: { position: "上" }
    assert_response :bad_request
  end

  test "ほかのプロジェクトの順番は変わらない" do
    other = tasks(:milk)
    assert_no_changes(-> { other.reload.position }) { move(@a, 3) }
  end

  private

  def move(task, position) = patch(task_position_url(task), params: { position: position })
  def order = @project.tasks.by_position.to_a
end
```

画面の側では、次のことも考えます。

1. キーボードでも並べ替えられるようにする
2. 保存に失敗したら、元の並びに戻す
3. 2 人が同時に動かしても、番号が重ならない

**使い方のまとめ**

サーバーの側で使う道具です。

- `12.clamp(0, 5)` → `5`：範囲からはみ出した数を、端の数にする
- `["a", "b"].insert(1, "c")` → `["a", "c", "b"]`：決めた位置に入れる
- `project.with_lock { … }`：その行をロックして、ほかの人を待たせる
- `broadcast_refresh_to project`：画面を見ている人に、読み直す合図を送る。`update_all` で変えたときは、自動では送られない

画面の側で使う道具です。

- `draggable="true"`：つかめるようにする HTML の属性。`dragstart`、`dragover`、`drop`、`dragend` のイベントが起きる
- `event.dataTransfer.effectAllowed = "move"`：「写す」ではなく「動かす」という印
- `event.preventDefault()`：`dragover` で呼んだ場所にだけ、落とせるようになる
- `element.getBoundingClientRect()`：画面の中での位置と大きさ。`top` と `height` などがある。`event.clientY` は、マウスの縦の位置
- `other.before(moving)`、`other.after(moving)`：`moving` を、`other` の前や後ろへ移す
- `static targets = ["item"]` と書くと、`this.itemTargets`：印の付いた要素が、並んだ順に全部入っている

---

[前へ：第33章 JavaScript](ch33-javascript.md) ｜ [目次](../README.md) ｜ [次へ：第6部 総合演習](capstone.md)
