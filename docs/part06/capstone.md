# 第 6 部　総合演習

## 課題：画面を作り直す

第 5 部のタスク管理アプリを、毎日使いたくなる画面にします。機能は増やしません。使いやすさと、リアルタイムの更新が課題です。

![仕上がりの例。広い画面](../images/ch32-2.png)

![仕上がりの例。狭い画面と、暗い表示](../images/ch32-3.png)

## 仕様

| 項目 | 決まり |
| --- | --- |
| 構造 | どのページにも、`<h1>` が 1 つ、`<main>`、本文へ飛ぶリンクがある |
| 入力 | すべての欄にラベル。エラーは欄のそばと、画面の上の一覧の両方に出す |
| 幅 | 320 ピクセルでも、横にスクロールしない |
| 明るさ | 端末の設定に合わせて、暗い表示になる |
| 完了の操作 | 押しても、見ていた場所が動かない |
| 絞り込み | 打つと自動で絞られ、アドレスにも残る |
| リアルタイム | 2 つのブラウザで開き、片方の変更が 2 秒以内にもう片方へ映る |
| 書きかけ | コメントを書いている途中に更新が届いても、文字が消えない |
| JavaScript なし | 読み込めなくても、すべての機能が使える |

第 5 部の受け入れテストは、そのまま通らなければなりません。

## 進め方

1. HTML を直す（第 31 章）。`AccessibilityCheck` を全部のページにかける
2. CSS を書く（第 32 章）。狭い画面から始め、広げながら足す
3. Turbo を入れ、壊れた場所がないかを一周して確かめる
4. モーフィング、絞り込みの枠、リアルタイムの順に足す
5. 実際のスマートフォンで開く。`bin/rails server -b 0.0.0.0` で起動し、同じ Wi-Fi から `http://パソコンのIPアドレス:3000` を開く

5 では、IP アドレスで開いてください。`http://パソコンの名前.local:3000` のような名前だと、Rails が「Blocked hosts」と表示して断ります。知らない名前で呼ばれることを利用した攻撃を防ぐためです。

## 受け入れテスト

第 5 部の `acceptance_test.rb` に加えて、次の 2 つを通します。

```ruby
# test/integration/accessibility_test.rb
require "test_helper"

class AccessibilityTest < ActionDispatch::IntegrationTest
  test "どのページにも、機械で分かる問題がない" do
    project, task = projects(:home), tasks(:bill)
    paths = [root_path, projects_path(archived: 1), project_path(project), new_project_path, edit_project_path(project),
             new_project_import_path(project), new_project_task_path(project), task_path(task), edit_task_path(task),
             users_path, new_user_path]
    paths.each do |path|
      get path
      assert_empty AccessibilityCheck.new(response.body).call, path
    end
  end

  test "エラーのある画面でも、欄とエラーがつながる" do
    post project_tasks_url(projects(:home)), params: { task: { title: "" } }
    assert_empty AccessibilityCheck.new(response.body).call
    assert_dom ".error-summary a[href='#task_title']", "タイトルを入力してください"
    assert_dom "#task_title[aria-invalid=true][aria-describedby~=task_title_error]"
    assert_dom "#task_title_error", "タイトルを入力してください"
  end
end
```

```ruby
# test/integration/hotwire_test.rb
require "test_helper"

class HotwireTest < ActionDispatch::IntegrationTest
  include ActiveJob::TestHelper

  test "コメントは、足すところと空のフォームだけを返す" do
    post task_comments_url(tasks(:milk)), params: { comment: { author_id: users(:sato).id, body: "低脂肪で" } }, as: :turbo_stream
    assert_turbo_stream action: :append, target: "comments"
    assert_turbo_stream action: :replace, target: "comment_form"
    assert_turbo_stream action: :update, target: "flash"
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

### 手で確かめる

- [ ] マウスを使わずに、プロジェクトを作り、タスクを終わらせ、コメントを書けた
- [ ] VoiceOver で、見出しだけをたどって目的の場所へ行けた
- [ ] ブラウザの文字を 200% にしても、使えた
- [ ] ブラウザを 2 つ並べ、変更が映った
- [ ] 開発者ツールで JavaScript を止めても、最後まで使えた
- [ ] 開発者ツールで通信を「低速 4G」にしても、いらいらしなかった
- [ ] 5 分だけ人に触ってもらい、第 5 部で迷った場所を、迷わずに通れた

## 仕上げに試すこと

1. Chrome の開発者ツールの Lighthouse で、4 つの点数を出してください。いちばん低い項目の説明を読み、直します
2. 見出しを消した状態、色を消した状態で画面を見て、何の画面かが伝わるかを確かめてください
3. リアルタイムの合図で、ブラウザが何を取りに来ているかを、開発者ツールの「ネットワーク」で見てください。10 人が見ているとき、サーバーには何回リクエストが来ますか

## 修了チェック

- [ ] `<div onclick>` ではなく `<button>` を使う理由を 3 つ（第 31 章）
- [ ] `placeholder` がラベルの代わりにならない理由（第 31 章）
- [ ] CSS の指定が勝つ順番（第 32 章）
- [ ] 画面の幅を書かずに、列の数を変える方法（第 32 章）
- [ ] `textContent` と `innerHTML` の違い（第 33 章）
- [ ] `fetch` が 500 でも例外にならないこと（第 33 章）
- [ ] 失敗したフォームを 422 で返す理由（第 34 章）
- [ ] Frame、Stream、モーフィングの使い分け（第 34 章）
- [ ] SPA を選ぶべき場面（第 34 章）

全部に答えられたら、第 6 部は修了です。次の第 7 部では、このアプリに API を付け、iOS と Flutter から使えるようにします。いよいよ、本業とつながります。

---

[前へ：第34章 Hotwire](ch34-hotwire.md) ｜ [目次](../README.md) ｜ [次へ：第6部 解答](answers.md)
