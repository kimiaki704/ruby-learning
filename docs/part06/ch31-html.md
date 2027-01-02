# 第 31 章　HTML：意味を書く

## この章のゴール

- 見た目ではなく、意味で要素を選べる
- 誰にでも使えるフォームを書ける
- キーボードと読み上げで、自分の画面を操作して確かめられる
- 機械で分かる問題を、テストで見つけられる
- 検索エンジンや、ほかの道具が読みやすい文書を作れる

## iOS の視点

`UIButton` を置けば、VoiceOver は何もしなくても「保存、ボタン」と読みました。`UIView` にタップの処理だけを付けると、読み上げは素通りします。

HTML も同じです。`<button>` と書けば、ブラウザが押せるものとして扱い、キーボードでも動き、読み上げも「ボタン」と言います。`<div>` に見た目だけを付けると、マウスを使える人にしか押せません。

正しい要素を選ぶことは、親切ではなく、機能です。選び方さえ覚えれば、ほとんどの仕事をブラウザが引き受けてくれます。

## 同じ見た目、違う意味

次の 3 組は、CSS を付ければ同じ見た目にできます。

```html
<div class="btn" onclick="save()">保存</div>
<button>保存</button>

<div class="title">設定</div>
<h1>設定</h1>

<input placeholder="名前">
<label>名前 <input></label>
```

ブラウザが読み上げソフトに渡す内容を取り出すと、違いが分かります。

```text
text: 保存
button "保存"

text: 設定
heading "設定" [level=1]

textbox "名前"
text: 名前
textbox "名前"
```

1 つ目は、ただの文字です。押せることが、どこにも伝わっていません。`Tab` キーでも選べません。

最後の組は、どちらも名前が付いて見えます。しかし `placeholder` は、入力を始めた瞬間に消えます。何の欄だったかを忘れても、確かめる方法がありません。ラベルの代わりにはなりません。

### よく使う要素

| 意味 | 要素 | 間違えやすい例 |
| --- | --- | --- |
| 移動する | `<a href>` | `<a href="#" onclick>` で処理を動かす |
| 何かを行う | `<button>` | `<div onclick>` |
| 見出し | `<h1>`〜`<h6>` | 大きな文字にしたいから `<h1>` |
| 並び | `<ul>`、`<ol>` | `<br>` で区切る |
| 行と列に意味がある表 | `<table>` | 位置をそろえるために使う |
| 名前と値の組 | `<dl>`、`<dt>`、`<dd>` | `<div>` の羅列 |
| 日時 | `<time datetime>` | 文字だけ |
| ページの大きな区分 | `<header>`、`<nav>`、`<main>`、`<footer>` | 全部 `<div>` |

「移動ならリンク、変更ならボタン」という区別は、第 5 章の `GET` と `POST` の区別と同じです。

見出しは、ページの目次になります。読み上げを使う人は、見出しだけを順に聞いて、目的の場所へ飛びます。`<h1>` は 1 つ。`<h2>` の次は `<h2>` か `<h3>`。段を飛ばさないでください。

## ページの骨組み

```erb
<%# app/views/layouts/application.html.erb %>
<!DOCTYPE html>
<html lang="ja">
  <head>
    <meta charset="utf-8">
    <title><%= [content_for(:title), "タスク管理"].compact_blank.join(" - ") %></title>
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="color-scheme" content="light dark">
    <%= csrf_meta_tags %>
    <%= csp_meta_tag %>
    <%= yield :head %>
    <%= stylesheet_link_tag :app %>
  </head>

  <body>
    <a class="skip-link" href="#main">本文へ移動</a>

    <header class="site-header">
      <%= link_to "タスク管理", root_path, class: "brand" %>
      <nav aria-label="メインメニュー">
        <%= nav_link_to "プロジェクト", projects_path %>
        <%= nav_link_to "メンバー", users_path %>
      </nav>
    </header>

    <main id="main" tabindex="-1">
      <% if notice %><p class="notice" role="status"><%= notice %></p><% end %>
      <%= yield %>
    </main>
  </body>
</html>
```

- **`lang="ja"`** がないと、日本語を英語の発音で読み上げることがある
- **`<title>`** は、タブの名前であり、読み上げが最初に言う言葉でもある。ページごとに変える
- **`<nav aria-label="…">`** は、同じ種類の区分がいくつかあるときに、名前を付ける
- **「本文へ移動」** のリンクは、`Tab` を 1 回押すと現れる。毎回メニューを全部通らずに済む
- **`aria-current="page"`** は、いま開いているページを知らせる。太字にするだけでは、見える人にしか伝わらない

```ruby
# app/helpers/application_helper.rb
module ApplicationHelper
  # いま開いているページなら、読み上げと見た目の両方に伝わる印を付ける
  def nav_link_to(name, path)
    current = request.path.start_with?(path) || (path == projects_path && request.path == root_path)
    link_to name, path, aria: { current: ("page" if current) }
  end

  # エラーの項目に対応する、入力欄の id。担当者（assignee）なら、選ぶ欄は assignee_id
  def error_field_id(record, attribute)
    association = record.class.try(:reflect_on_association, attribute)
    field_id(record.model_name.param_key, association ? association.foreign_key : attribute)
  end
end
```

## フォーム

フォームは、利用者がいちばん苦労する場所です。

| 書くこと | 効き目 |
| --- | --- |
| `<label for>` | 何の欄かが分かり、ラベルを押しても選べる |
| `type="email"`、`"date"`、`"tel"` | スマートフォンで、合ったキーボードが出る |
| `autocomplete="email"` | ブラウザが、保存した内容を入れてくれる |
| `autocomplete="one-time-code"` | iPhone が、SMS の確認番号を提案する |
| `required`、`maxlength` | 送る前に知らせる |
| `inputmode="numeric"` | 数字のキーボードにする。会員番号などに |
| `<fieldset>`、`<legend>` | ラジオボタンの集まりに、全体の名前を付ける |

数字だけの会員番号に、`type="number"` を使わないでください。先頭の 0 が消え、マウスのホイールで値が変わります。計算する数のための欄です。

### エラーを、欄につなぐ

演習 28-4 の `FieldBuilder` を、アプリの全部のフォームで使います。

```ruby
# app/form_builders/field_builder.rb
# ラベル・入力欄・説明・エラーを、ひとまとまりで出す
class FieldBuilder < ActionView::Helpers::FormBuilder
  # form.field :title             => text_field
  # form.field :due_on, as: :date => date_field
  # form.field(:status) { |options| form.select(:status, choices, {}, options) }
  def field(name, as: :text, hint: nil, **options)
    messages = messages_for(name)
    notes = { hint: hint, error: messages.join("。").presence }.compact
    ids = notes.keys.map { |kind| field_id(name, kind) }

    options[:aria] = { invalid: messages.any? || nil, describedby: ids.join(" ").presence }.compact
    input = if block_given? then yield(options)
            elsif as == :textarea then text_area(name, **options)
            else public_send(:"#{as}_field", name, **options)
            end

    @template.tag.div(class: "field") do
      @template.safe_join([label(name), input, *notes.map { |kind, text| @template.tag.p(text, id: field_id(name, kind), class: kind) }])
    end
  end

  private

  # assignee_id の欄には、assignee のエラーも出す
  def messages_for(name)
    [name, name.to_s.delete_suffix("_id").to_sym].uniq.flat_map { |key| object.errors.full_messages_for(key) }
  end
end
```

失敗したときの HTML は、次のようになります。

```html
<label for="task_title">タイトル</label>
<input id="task_title" name="task[title]" aria-invalid="true" aria-describedby="task_title_error">
<p id="task_title_error" class="error">タイトルを入力してください</p>
```

`aria-describedby` で、欄とエラーがつながりました。欄に移ると、「タイトル、入力内容が正しくありません、タイトルを入力してください」と読まれます。

画面の上には、エラーの一覧も出します。押すと、その欄へ飛べます。

```erb
<%# app/views/shared/_errors.html.erb %>
<%# locals: (record:) %>
<% if record.errors.any? %>
  <div class="error-summary" role="alert">
    <p><%= t("errors.template.body") %></p>
    <ul>
      <% record.errors.each do |error| %>
        <li><%= link_to error.full_message, "##{error_field_id(record, error.attribute)}" %></li>
      <% end %>
    </ul>
  </div>
<% end %>
```

```erb
<%# app/views/tasks/_form.html.erb %>
<%# locals: (task:, url:) %>
<%= form_with model: task, url: url, builder: FieldBuilder, class: "form" do |form| %>
  <%= render "shared/errors", record: task %>
  <%= form.field :title, required: true, maxlength: 100, autofocus: true %>
  <%= form.field :notes, as: :textarea, rows: 5 %>
  <div class="field-row">
    <%= form.field :due_on, as: :date %>
    <%= form.field(:status) { |options| form.select(:status, status_options, {}, options) } %>
    <%= form.field(:assignee_id) { |options| form.collection_select(:assignee_id, User.order(:name), :id, :name, { include_blank: "なし" }, options) } %>
  </div>
  <%= form.field :label_names, list: "labels", hint: "「買い物, 急ぎ」のように、カンマで区切ります。" %>
  <datalist id="labels"><%= options_for_select Label.order(:name).pluck(:name) %></datalist>
  <%= form.submit class: "button primary" %>
<% end %>
```

## 名前のないボタンを作らない

アイコンだけのボタンには、読み上げる言葉がありません。

```html
<button aria-label="閉じる"><svg aria-hidden="true">…</svg></button>
```

一覧の「終わった」ボタンにも、別の問題がありました。10 件並ぶと、「終わった、ボタン」が 10 回続き、どのタスクのものかが分かりません。

```ruby
# app/helpers/tasks_helper.rb（一部）
# 終わったかどうかで、押したときの動きが変わるボタン。どのタスクのボタンかを、読み上げでも分かるようにする
def completion_button(task)
  text = task.done? ? "戻す" : "終わった"
  button_to text, task_completion_path(task),
            method: (task.done? ? :delete : :post),
            class: "button small", aria: { label: "#{text}：#{task.title}" }
end
```

「終わった：牛乳を買う」のように、**見えている言葉で始めて**、足りない情報を後ろに足しました。声で操作する人は、見えている言葉を言います。画面に「終わった」と書いてあるのに、名前が「完了にする」だと、呼んでも動きません。

### aria は、最後の手段

`aria-…` は、読み上げの言葉を変えるだけです。動きは付きません。`<div role="button">` と書いても、`Enter` キーでは押せません。まず正しい要素を選び、足りないところだけを `aria` で補います。

## 確かめる

### 自分で操作する

1. **マウスから手を離す。** `Tab`、`Enter`、`Space`、矢印だけで、タスクを 1 件作れるか。いまどこにいるかが見えるか
2. **読み上げる。** Mac なら `Command + F5` で VoiceOver を始める。見出しだけを順に聞いて、画面の作りが分かるか
3. **拡大する。** `Command + +` を 4 回押す。文字が切れたり、重なったりしないか
4. **色を消す。** 白黒にしても、期限切れが分かるか

5 分で終わります。画面を作ったら、毎回やってください。

### 機械に任せる

ラベルの抜けや、見出しの飛びは、機械で見つかります。演習 31-6 で作る `AccessibilityCheck` を、全部のページにかけます。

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

ただし、機械で分かるのは問題の一部です。`alt="画像"` と書けば検査は通りますが、何の役にも立ちません。人の目と耳での確認は、なくせません。

## 検索と共有のために

```html
<meta name="description" content="チームのタスクを、1 か所で管理します。">
<link rel="canonical" href="https://example.com/projects">
<meta property="og:title" content="タスク管理">
<meta property="og:image" content="https://example.com/og.png">
```

`description` は、検索結果に出る説明。`og:` で始まるものは、SNS に貼ったときのカードです。社内だけのアプリには要りませんが、公開するページには書いておきます。

意味の通った HTML は、検索エンジンにも、翻訳にも、「あとで読む」アプリにも読みやすくなります。人に優しい書き方は、機械にも優しいのです。

## まとめ

- 見た目ではなく、意味で選ぶ。移動はリンク、変更はボタン
- 入力欄にはラベル。エラーは `aria-describedby` でつなぐ
- 名前は、見えている言葉で始める
- `aria` より先に、正しい要素
- キーボードと読み上げで、自分で操作して確かめる

## 演習課題

### 31-1 ★ 要素を選ぶ

次のものに、どの要素を使いますか。

1. 「もっと見る」を押すと、同じページに続きが出る
2. 「もっと見る」を押すと、一覧のページへ移る
3. 商品の比較表（行が商品、列が値段・重さ・色）
4. 手順の説明（1. 混ぜる、2. 焼く）
5. 配送方法を 3 つから 1 つ選ぶ
6. 注文番号、注文日、合計を並べる
7. 会社のロゴ。押すとトップへ戻る

### 31-2 ★ 問題を見つける

次の HTML の問題を、6 つ以上挙げてください。

```html
<html>
<body>
  <div class="header"><img src="logo.png"></div>
  <h3>お問い合わせ</h3>
  <input type="text" placeholder="メールアドレス">
  <input type="text" placeholder="内容">
  <span style="color: red">*</span>は必須です
  <div class="button" onclick="send()">送信</div>
  <a href="/terms">こちら</a>をお読みください
</body>
</html>
```

### 31-3 ★★ 書き直す

31-2 の HTML を、問題のない形に書き直してください。31-6 の検査に通し、キーボードだけで送信まで進めることを確かめます。

### 31-4 ★★ 表を読ませる

メンバーの一覧を、`<table>` で書き直してください。列の見出しと、行の見出しの両方を付けます。`scope` を調べ、VoiceOver で 1 つずつ移動したときに何と読まれるかを書き留めてください。

### 31-5 ★★ 使ってみる

自分がよく使う Web サイトを 1 つ選び、マウスを使わずに、目的の操作を最後までやってみてください。

1. 進めなくなった場所と、その理由
2. 開発者ツールで HTML を見て、原因になった要素
3. 自分なら、どう直すか

### 31-6 ★★★ 検査する道具

HTML を調べ、機械で分かる問題を見つけるクラスを作ります。`nokogiri` は、Rails に最初から入っています。

```ruby
# ch31/accessibility_check_test.rb
require "minitest/autorun"
require_relative "accessibility_check"

class AccessibilityCheckTest < Minitest::Test
  def page(body, lang: "ja", title: "設定")
    %(<!DOCTYPE html><html lang="#{lang}"><title>#{title}</title><body><h1>設定</h1>#{body}</body></html>)
  end

  def check(html) = AccessibilityCheck.new(html).call

  def test_よい例では何も言わない
    assert_empty check(page(<<~HTML))
      <h2>会員</h2>
      <label for="name">名前</label> <input id="name" name="name">
      <label>メール <input type="email" name="mail"></label>
      <input type="search" aria-label="ことば"> <input type="hidden" name="token">
      <button aria-label="閉じる"><svg></svg></button> <a href="/"><img src="logo.png" alt="ホーム"></a>
      <img src="line.png" alt="">
    HTML
  end

  def test_言語と題名
    assert_equal ["html に lang がない", "title が空"], check(page("", lang: "", title: " "))
  end

  def test_見出しの順番
    assert_equal ["h1 の次が h3"], check(page("<h3>会員</h3>"))
    assert_equal ["h1 が 2 個ある"], check(page("<h1>会員</h1>"))
  end

  def test_ラベルのない入力欄
    assert_equal ["ラベルのない入力欄: q"], check(page(%(<input name="q" placeholder="ことば">)))
    assert_equal ["ラベルのない入力欄: size"], check(page(%(<label for="other">大きさ</label><select id="size"></select>)))
  end

  def test_名前のないボタンとリンク
    problems = check(page(%(<button><i class="icon-trash"></i></button><a href="/x"><img src="x.png" alt=""></a>)))
    assert_equal 2, problems.size
    assert_match(/名前のないボタン/, problems.first)
    assert_match(/名前のないリンク/, problems.last)
  end

  def test_画像と重なった_id
    assert_equal ["alt のない画像: cat.jpg", "同じ id が 2 つある: a"], check(page(%(<img src="cat.jpg"><p id="a"></p><p id="a"></p>)))
  end
end
```

できたら `test/support/` に置き、`test_helper.rb` で読み込んで、アプリの全部のページにかけてください。

**使い方のまとめ**

```ruby
require "nokogiri"

doc = Nokogiri::HTML5('<label id="a">顔 <img src="cat.jpg"></label>')
p doc.css("img").size      # CSS の書き方で、全部を探す
p doc.at_css("#a").text    # はじめの 1 つ。なければ nil

image = doc.at_css("img")
p image["src"]             # 属性の値。なければ nil
p image.name               # タグの名前
p image.to_html            # その部分の HTML
p image.ancestors("label").size   # 外側にあるもの
```

```text
1
"顔 "
"cat.jpg"
"img"
"<img src=\"cat.jpg\">"
1
```

- `doc.root`：いちばん外側の `html`

---

[前へ：第6部 フロントエンド](README.md) ｜ [目次](../README.md) ｜ [次へ：第32章 CSS](ch32-css.md)
