# 第 5 部　総合演習

## 課題：タスク管理アプリ Web 版

この部で育ててきたアプリを仕上げます。ログインはまだありません。社内の数人で使う、という想定です。見た目は、第 6 部で整えます。

## 機能

| 画面と操作 | 仕様 |
| --- | --- |
| `GET /` | 使っているプロジェクトの一覧。「3 件中 1 件」と進み具合を出す |
| `GET /projects?archived=1` | しまったプロジェクトの一覧 |
| `POST /projects` | 名前と、最初のタスク（1 行に 1 件）を受け取る。1 行でもおかしければ何も作らない |
| `GET /projects/1` | タスクの一覧。終わったものは下。`status`・`assignee_id`・`label`・`q` で絞れる |
| `GET /projects/1.csv` | 同じ絞り込みのまま、CSV で書き出す |
| `POST /projects/1/import` | CSV を取り込む。おかしな行は番号を知らせ、1 件も足さない |
| `POST`・`DELETE /projects/1/archive` | しまう、戻す |
| `POST /projects/1/tasks` | タスクを作る。ラベルは「買い物, 急ぎ」のように書く |
| `GET`・`PATCH`・`DELETE /tasks/1` | 見る、変える、消す |
| `POST`・`DELETE /tasks/1/completion` | 終わらせる、戻す |
| `POST /tasks/1/comments`、`DELETE …/comments/1` | コメントを書く、消す |
| `GET`・`POST /users` | メンバーの一覧と追加 |

### 決まり

- 検証に失敗したら、入力を残したまま 422 で同じ画面を出す
- お知らせは `role="status"`、エラーは `role="alert"` の付いた要素に入れる
- タスクの行は `<li id="task_番号">`。締め切りを過ぎたものには `overdue` クラスを付ける
- 書き出した CSV は、`=`、`+`、`-`、`@` で始まる値の前に `'` を付ける
- タスクが 30 件あっても、問い合わせは 10 回まで
- 取り込むファイルは 1 MB まで。超えたら 413

## 進め方

1. 第 24〜28 章のコードをつなげて、一通り動くようにする
2. 第 27 章の絞り込みと、第 29 章のフォームオブジェクト・取り込みを足す
3. `archive`、`import` という名詞を、コントローラにする
4. 受け入れテストを 1 件ずつ通す
5. `db/seeds.rb` に、画面を眺めるためのデータを書く。何度実行しても増えないようにする

## 使い方のまとめ

- `format.csv { send_data text, filename: "tasks.csv" }`：`/projects/1.csv` のように頼まれたとき、ファイルとして返す
- `class_methods do … end`：`extend ActiveSupport::Concern` したモジュールの中で、取り込んだクラスにクラスメソッドを足す
- `CSV.generate { |csv| csv << ["牛乳", "済"] }` → `"牛乳,済\n"`：CSV の文字列を作る
- `file.size > 1.megabyte`：送られてきたファイルの大きさを、読む前に調べる

## 受け入れテスト

`test/integration/acceptance_test.rb` に置き、`bin/rails test` で動かします。

```ruby
# test/integration/acceptance_test.rb
require "test_helper"

class AcceptanceTest < ActionDispatch::IntegrationTest
  setup do
    Project.destroy_all
    Label.destroy_all
    @yamada = users(:yamada)
    @trip = create_project("旅行", "宿を探す\n切符を買う")
    @hotel, @ticket = @trip.tasks.order(:id).to_a
  end

  test "最初のタスクもまとめて作り、進み具合が一覧に出る" do
    post task_completion_url(@hotel)
    get root_url
    assert_dom "li", /旅行\s+2 件中 1 件/
  end

  test "1 行でもおかしければ、プロジェクトも作らない" do
    assert_no_difference(["Project.count", "Task.count"]) do
      post projects_url, params: { project_draft: { name: "引っ越し", task_titles: "見積もり\n#{"あ" * 101}" } }
    end
    assert_response 422
    assert_dom "[role=alert]", /2 行目/
    assert_dom "textarea", /見積もり/
  end

  test "タスクを変え、終わったものは下に回る" do
    patch task_url(@hotel), params: { task: { due_on: Date.current.yesterday, assignee_id: @yamada.id, label_names: "急ぎ、予約" } }
    assert_redirected_to task_url(@hotel)
    get project_url(@trip)
    assert_dom "#task_#{@hotel.id}.overdue", /山田.*予約.*急ぎ|山田.*急ぎ.*予約/m

    post task_completion_url(@hotel)
    get project_url(@trip)
    assert_equal ["task_#{@ticket.id}", "task_#{@hotel.id}"], css_select("li[id^=task_]").map { |node| node["id"] }
    assert_dom ".overdue", 0
  end

  test "絞り込みは URL に残り、おかしな値では落ちない" do
    @hotel.update!(assignee: @yamada, label_names: "予約")
    @ticket.done!
    assert_equal [@hotel.id], filter(status: "todo", assignee_id: @yamada.id, label: "予約", q: "宿")
    assert_equal [@ticket.id], filter(status: "done")
    assert_equal [], filter(q: "%")
    assert_equal 2, filter(status: "deleted", q: { a: 1 }).size
  end

  test "しまうと一覧から外れ、中は見られ、戻せる" do
    post project_archive_url(@trip)
    get projects_url
    assert_dom "a", text: "旅行", count: 0
    get projects_url(archived: 1)
    assert_dom "a", "旅行"
    delete project_archive_url(@trip)
    get projects_url
    assert_dom "a", "旅行"
  end

  test "書き出して、別のプロジェクトに取り込める" do
    @hotel.update!(title: "=1+1", due_on: "2027-01-10", assignee: @yamada)
    get project_url(@trip, format: :csv)
    assert_equal "text/csv", response.media_type
    csv = response.body.dup.force_encoding(Encoding::UTF_8)
    assert_equal ["\uFEFFタイトル,締め切り,担当,状態,ラベル", "'=1+1,2027-01-10,山田,これから,", "切符を買う,,,これから,"], csv.lines(chomp: true)

    other = create_project("控え", "")
    import(other, csv)
    assert_redirected_to project_url(other)
    assert_equal [[Date.new(2027, 1, 10), @yamada], [nil, nil]], other.tasks.order(:id).map { |task| [task.due_on, task.assignee] }
  end

  test "おかしな CSV は、行の番号を知らせて、何も足さない" do
    assert_no_difference("Task.count") do
      import(@trip, "タイトル,締め切り\n掃除,2027-01-10\n洗濯,来週\n")
      assert_response 422
      assert_dom "[role=alert] li", /3 行目/
      import(@trip, "\xFF\xFE".b)
      assert_response 422
      post project_import_url(@trip), params: { file: "文字" }
      assert_response 400
    end
  end

  test "コメントの数が一覧に出る。書いた HTML は文字のまま" do
    post task_comments_url(@hotel), params: { comment: { author_id: @yamada.id, body: "<img src=x onerror=alert(1)>" } }
    get project_url(@trip)
    assert_dom "#task_#{@hotel.id}", /コメント 1/
    get task_url(@hotel)
    assert_dom "main img", 0
    assert_dom "main", /<img src=x/
  end

  test "ないものは 404、足りないものは 400" do
    [project_url(0), task_url(0), project_url("abc")].each do |url|
      get url
      assert_response 404, url
    end
    post projects_url
    assert_response 400
    delete task_comment_url(@ticket, comment_of(@hotel))
    assert_response 404
  end

  test "タスクが 30 件に増えても、問い合わせは 10 回まで" do
    30.times { |i| @trip.tasks.create!(title: "タスク#{i}", assignee: @yamada, label_names: "予約, 荷物#{i}") }
    get project_url(@trip)
    count = 0
    counter = ->(*, payload) { count += 1 unless payload[:name] == "SCHEMA" }
    ActiveSupport::Notifications.subscribed(counter, "sql.active_record") { get project_url(@trip) }
    assert_operator count, :<=, 10
  end

  private

  def create_project(name, titles)
    post projects_url, params: { project_draft: { name: name, task_titles: titles } }
    Project.find_by!(name: name)
  end

  def filter(params)
    get project_url(@trip), params: params
    assert_response :success
    css_select("li[id^=task_]").map { |node| node["id"].delete_prefix("task_").to_i }
  end

  def import(project, text)
    file = Rack::Test::UploadedFile.new(StringIO.new(text), "text/csv", original_filename: "tasks.csv")
    post project_import_url(project), params: { file: file }
  end

  def comment_of(task) = task.comments.create!(author: @yamada, body: "確認しました")
end
```

## 仕上げに試すこと

1. ログを見ながら画面を一周し、同じ `SELECT` が並んでいる場所を探してください
2. `bin/ci` を実行し、RuboCop と Brakeman の指摘を読んでください。直さない指摘には、理由を書いてください
3. 1 万件のタスクを入れ、一覧がどうなるかを確かめてください。直すとしたら、何から手を付けますか
4. 誰かに 5 分だけ触ってもらい、迷った場所を書き留めてください。第 6 部で直します

## 修了チェック

- [ ] `config/routes.rb` から画面が出るまでに通る場所（第 24 章）
- [ ] アクションを増やしたくなったときの考え方（第 25 章）
- [ ] `params.expect` が防いでいる 2 つのこと（第 25 章）
- [ ] 検証と制約の、両方が必要な理由（第 26 章）
- [ ] コールバックに書いてよいことの条件（第 26 章）
- [ ] 動いているサービスで、列の名前を変える手順（第 26 章）
- [ ] N+1 の見つけ方と、`includes` がすること（第 27 章）
- [ ] 失敗したフォームを 422 で出し直す流れ（第 28 章）
- [ ] フォームオブジェクトを使う場面（第 29 章）
- [ ] 500 の報告を受けてから直すまでの手順（第 30 章）

全部に答えられたら、第 5 部は修了です。「なんとなく動いている Rails」とは、見え方が変わっているはずです。次の第 6 部では、このアプリの画面を作り直します。

---

[前へ：第30章 デバッグ](ch30-debugging.md) ｜ [目次](../README.md) ｜ [次へ：第5部 解答](answers.md)
