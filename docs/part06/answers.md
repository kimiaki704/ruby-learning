# 第 6 部　解答と解説

先に自分の答えを書いてから読んでください。コードの解答は一例です。動きが仕様どおりなら、書き方が違っていても正解です。

## 第 31 章

### 31-1 の解答

1. `<button>`。同じページで何かが起きる
2. `<a href>`。別のページへ移る
3. `<table>`。行の見出しと、列の見出しの両方に `<th>` を付ける
4. `<ol>`。順番に意味がある
5. `<fieldset>` の中に、`type="radio"` を 3 つ。それぞれに `<label>`
6. `<dl>`。名前と値の組
7. `<a href="/">` の中に `<img alt="会社名 トップへ">`。`alt` は、絵の説明ではなく、押すとどうなるかを書く

### 31-2 の解答

- `<!DOCTYPE html>` がない。古い表示の方法に切り替わることがある
- `lang` がない
- `<title>` がない
- `<meta name="viewport">` がなく、スマートフォンで小さく表示される
- 画像に `alt` がない
- `<h1>` がなく、`<h3>` から始まっている
- 入力欄にラベルがない。`placeholder` は代わりにならない
- メールの欄が `type="text"`。キーボードが切り替わらない
- `<form>` がない。`Enter` で送れず、`name` もない
- 必須かどうかを、赤い印だけで示している。どの欄のことかも分からない
- 送信が `<div>`。キーボードで押せない
- 「こちら」というリンク。リンクだけを順に聞く人には、行き先が分からない

### 31-3 の解答

```html
<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>お問い合わせ - サンプル株式会社</title>
</head>
<body>
  <header>
    <a href="/"><img src="logo.png" alt="サンプル株式会社 トップへ"></a>
  </header>
  <main>
    <h1>お問い合わせ</h1>
    <p>すべての欄が必須です。</p>
    <form action="/inquiries" method="post">
      <p>
        <label for="email">メールアドレス</label>
        <input id="email" name="email" type="email" autocomplete="email" required>
      </p>
      <p>
        <label for="body">内容</label>
        <textarea id="body" name="body" rows="6" required></textarea>
      </p>
      <p>送信の前に、<a href="/terms">利用規約</a>をお読みください。</p>
      <button>送信</button>
    </form>
  </main>
</body>
</html>
```

### 31-4 の解答

```erb
<%# app/views/users/index.html.erb %>
<% content_for :title, "メンバー" %>
<div class="page-header">
  <h1>メンバー</h1>
  <%= link_to "メンバーを足す", new_user_path, class: "button primary" %>
</div>
<table>
  <thead>
    <tr><th scope="col">名前</th><th scope="col">メールアドレス</th></tr>
  </thead>
  <tbody>
    <% @users.each do |user| %>
      <tr><th scope="row"><%= user.name %></th><td><%= user.email %></td></tr>
    <% end %>
  </tbody>
</table>
```

`佐藤さんの行のメールアドレスの欄` に移ると、「メールアドレス、sato@example.com」のように、列の見出しも一緒に読まれます。`scope="col"` と `scope="row"` が、どちらの方向の見出しかを伝えています。

### 31-5 の解答

正解は 1 つではありません。よく見つかるのは、次のようなものです。

- 押せる場所が `<div>` で、`Tab` で選べない
- いまどこにいるかを示す枠線を、`outline: none` で消している
- 開いた小さな窓の中へ移れない。閉じても、元の場所へ戻らない

### 31-6 の解答

```ruby
# ch31/accessibility_check.rb
require "nokogiri"

# HTML の文字列を調べ、機械で分かる問題を文の配列で返す
class AccessibilityCheck
  FIELDS = "input:not([type=hidden]):not([type=submit]):not([type=button]), select, textarea"

  def initialize(html)
    @doc = Nokogiri::HTML5(html)
  end

  def call
    [language, title, headings, images, fields, names, duplicate_ids].flatten.compact
  end

  private

  def language = ("html に lang がない" if @doc.root["lang"].to_s.empty?)
  def title = ("title が空" if @doc.at("title")&.text.to_s.strip.empty?)

  def headings
    levels = @doc.css("h1, h2, h3, h4, h5, h6").map { |node| node.name[1].to_i }
    problems = []
    problems << "h1 が #{levels.count(1)} 個ある" unless levels.count(1) == 1
    levels.each_cons(2) { |from, to| problems << "h#{from} の次が h#{to}" if to > from + 1 }
    problems
  end

  # alt="" は「飾りなので読まなくてよい」という意味。ないこととは違う
  def images = @doc.css("img:not([alt])").map { |node| "alt のない画像: #{node["src"]}" }

  def fields
    @doc.css(FIELDS).reject { |node| labeled?(node) }.map { |node| "ラベルのない入力欄: #{node["name"] || node["id"]}" }
  end

  def labeled?(node)
    label = node["id"] && @doc.css("label[for]").find { |candidate| candidate["for"] == node["id"] }
    [label&.text, node.ancestors("label").first&.text, aria_name(node)].any? { |text| !text.to_s.strip.empty? }
  end

  # 読み上げたときに、何のボタンか分からないもの
  def names
    @doc.css("button, a[href], input[type=submit], input[type=button]").select { |node| accessible_name(node).empty? }
        .map { |node| "名前のない#{node.name == "a" ? "リンク" : "ボタン"}: #{node.to_html[0, 60]}" }
  end

  def accessible_name(node)
    images = node.css("img[alt]").map { |image| image["alt"] }
    [aria_name(node), node["value"], node.text, *images].join.strip
  end

  def aria_name(node)
    ids = node["aria-labelledby"].to_s.split
    [node["aria-label"], *ids.map { |id| @doc.at_css("[id='#{id}']")&.text }].join.strip
  end

  def duplicate_ids
    @doc.css("[id]").map { |node| node["id"] }.tally.select { |_, count| count > 1 }.keys.map { |id| "同じ id が 2 つある: #{id}" }
  end
end
```

この検査が何も言わなくても、使いやすいとは限りません。何か言われたら、必ず直すべき問題がある。その意味での、最低限の網です。

## 第 32 章

### 32-1 の解答

| 番号 | 色 | 理由 |
| --- | --- | --- |
| ① | 緑 | `components` の層が、`base` より後ろ。`#save` のほうが具体的でも、層が先に決まる |
| ② | 青 | `.note` は `p` より具体的 |
| ③ | 紫 | `.card .note`（クラス 2 つ）が、`.card p`（クラス 1 つと要素 1 つ）に勝つ。順番は関係ない |
| ④ | 橙 | `.card p` が `p` に勝つ |
| ⑤ | ブラウザの標準の青 | 色は親から受け継ぐが、`<a>` にはブラウザが色を付けている。直接の指定が、受け継ぎに勝つ |

### 32-2 の解答

1. Flexbox。個数も幅もばらばらで、折り返せばよい
2. Grid。列をそろえたい
3. Grid。すべての行で、ラベルの幅をそろえたい
4. Flexbox。横 1 列に並べ、間を空ける
5. Grid。行と列の両方に意味がある。`<table>` でもよい

### 32-3 の解答

```html
<!DOCTYPE html>
<html lang="ja">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>プロフィール</title>
<style>
  body { margin: 0; font-family: system-ui, sans-serif; line-height: 1.5; }

  .profile {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 1rem;
    border-block-end: 1px solid #d1d9e0;
  }

  .avatar { inline-size: 3rem; block-size: 3rem; border-radius: 50%; background: #0b57d0; }

  /* min-inline-size: 0 がないと、長い文字のせいで縮まない */
  .name { flex: 1; min-inline-size: 0; }
  .name p { margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .name p + p { color: #59636e; font-size: 0.875rem; }

  .follow { padding: 0.375rem 1rem; border: 0; border-radius: 1rem; background: #1f2328; color: #fff; font: inherit; }
</style>
<article class="profile">
  <div class="avatar"></div>
  <div class="name">
    <p>山田 太郎</p>
    <p>とても長い自己紹介が入っても、ボタンを押し出さずに途中で省略されます</p>
  </div>
  <button class="follow">フォロー</button>
</article>
```

つまずきやすいのは、`min-inline-size: 0` です。Flexbox の子は、標準では中身より小さくなりません。長い文字は縮まずに、ボタンを画面の外へ押し出します。

### 32-4 の解答

```html
<!DOCTYPE html>
<html lang="ja">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>商品</title>
<style>
  body { margin: 0; padding: 1rem; font-family: system-ui, sans-serif; line-height: 1.5; }

  .products {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(11rem, 100%), 1fr));
    gap: 1rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  /* 中身の長さが違っても、値段の位置がそろう */
  .product { display: flex; flex-direction: column; border: 1px solid #d1d9e0; border-radius: 0.5rem; overflow: hidden; }
  .product .photo { aspect-ratio: 4 / 3; background: #cfe2ff; }
  .product .body { display: flex; flex-direction: column; flex: 1; gap: 0.5rem; padding: 0.75rem; }
  .product h2 { margin: 0; font-size: 1rem; }

  .description {
    margin: 0;
    color: #59636e;
    font-size: 0.875rem;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    overflow: hidden;
  }

  .price { margin: auto 0 0; font-weight: 700; }
</style>
<ul class="products">
  <li class="product"><div class="photo"></div><div class="body"><h2>りんご</h2><p class="description">青森のりんご。</p><p class="price">150 円</p></div></li>
  <li class="product"><div class="photo"></div><div class="body"><h2>とても長い名前の牛乳</h2><p class="description">北海道の牧場から届きます。毎朝しぼったものを、その日のうちに送ります。</p><p class="price">220 円</p></div></li>
  <li class="product"><div class="photo"></div><div class="body"><h2>卵</h2><p class="description">10 個入り。</p><p class="price">260 円</p></div></li>
  <li class="product"><div class="photo"></div><div class="body"><h2>食パン</h2><p class="price">180 円</p></div></li>
</ul>
```

- 同じ行のカードは、Grid が高さをそろえる。値段は `margin: auto 0 0` で、余った空きを上に集めて下に寄せる
- `auto-fill` は空いた列を残し、`auto-fit` は広げて埋める。商品が 1 つだけのとき、横いっぱいに伸びないほうがよいので `auto-fill` にした

### 32-5 の解答

1. `body` に `overflow-wrap: anywhere` を付けます。中の要素が、すべて受け継ぎます。見出し、一覧、パンくずと、1 つずつ直すと、どこかを忘れます。Grid の列も、`5rem minmax(0, 1fr)` に変えておくと、中身に押し広げられません。
2. `flex-wrap: wrap` があれば崩れません。多すぎて見づらいなら、5 個までにして「ほか 15 個」と出します。
3. 空の `<p class="task-meta">` が、余白だけを作ります。中身があるときだけ出します。
4. `px` で書いた高さや幅が、文字を切っています。`rem` か、`min-block-size` に変えます。

### 32-6 の解答

```html
<!DOCTYPE html>
<html lang="ja">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>カレンダー</title>
<style>
  body { margin: 0; padding: 1rem; font-family: system-ui, sans-serif; line-height: 1.5; }
  .calendar { container-type: inline-size; }
  .days, .days ul { margin: 0; padding: 0; list-style: none; }

  /* 狭いとき：予定のある日だけを、縦に並べる */
  .days > li { display: grid; grid-template-columns: 5rem 1fr; padding-block: 0.5rem; border-block-end: 1px solid #d1d9e0; }
  .days > .empty { display: none; }
  .today time { font-weight: 700; color: #0b57d0; }

  /* 入れ物が広いとき：7 列の格子にする */
  @container (width >= 40rem) {
    .days { display: grid; grid-template-columns: repeat(7, 1fr); border: 1px solid #d1d9e0; }
    .days > li, .days > .empty { display: block; min-block-size: 5rem; padding: 0.25rem; border-inline-end: 1px solid #d1d9e0; font-size: 0.875rem; }
    .outside { color: #8b949e; background: #f6f8fa; }
    .weekday { display: none; }
  }
</style>
<h1>2026 年 12 月</h1>
<div class="calendar">
<ol class="days">
  <li class="outside empty"><time datetime="2026-11-29">29<span class="weekday">（日）</span></time></li>
  <li class="outside empty"><time datetime="2026-11-30">30<span class="weekday">（月）</span></time></li>
  <li class="empty"><time datetime="2026-12-01">1<span class="weekday">（火）</span></time></li>
  <li class="empty"><time datetime="2026-12-02">2<span class="weekday">（水）</span></time></li>
  <li class="empty"><time datetime="2026-12-03">3<span class="weekday">（木）</span></time></li>
  <li class="empty"><time datetime="2026-12-04">4<span class="weekday">（金）</span></time></li>
  <li class="empty"><time datetime="2026-12-05">5<span class="weekday">（土）</span></time></li>
  <li class="empty"><time datetime="2026-12-06">6<span class="weekday">（日）</span></time></li>
  <li class="empty"><time datetime="2026-12-07">7<span class="weekday">（月）</span></time></li>
  <li class="empty"><time datetime="2026-12-08">8<span class="weekday">（火）</span></time></li>
  <li class="empty"><time datetime="2026-12-09">9<span class="weekday">（水）</span></time></li>
  <li class="empty"><time datetime="2026-12-10">10<span class="weekday">（木）</span></time></li>
  <li class="empty"><time datetime="2026-12-11">11<span class="weekday">（金）</span></time></li>
  <li class="empty"><time datetime="2026-12-12">12<span class="weekday">（土）</span></time></li>
  <li class="empty"><time datetime="2026-12-13">13<span class="weekday">（日）</span></time></li>
  <li class="empty"><time datetime="2026-12-14">14<span class="weekday">（月）</span></time></li>
  <li class="empty"><time datetime="2026-12-15">15<span class="weekday">（火）</span></time></li>
  <li class="empty"><time datetime="2026-12-16">16<span class="weekday">（水）</span></time></li>
  <li class="empty"><time datetime="2026-12-17">17<span class="weekday">（木）</span></time></li>
  <li class="empty"><time datetime="2026-12-18">18<span class="weekday">（金）</span></time></li>
  <li class="empty"><time datetime="2026-12-19">19<span class="weekday">（土）</span></time></li>
  <li class="empty"><time datetime="2026-12-20">20<span class="weekday">（日）</span></time></li>
  <li class="empty"><time datetime="2026-12-21">21<span class="weekday">（月）</span></time></li>
  <li class="empty"><time datetime="2026-12-22">22<span class="weekday">（火）</span></time></li>
  <li class="empty"><time datetime="2026-12-23">23<span class="weekday">（水）</span></time></li>
  <li class=""><time datetime="2026-12-24">24<span class="weekday">（木）</span></time><ul><li>牛乳を買う</li></ul></li>
  <li class="empty"><time datetime="2026-12-25">25<span class="weekday">（金）</span></time></li>
  <li class="today"><time datetime="2026-12-26">26<span class="weekday">（土）</span></time><ul><li>電気代を払う</li><li>本を返す</li></ul></li>
  <li class="empty"><time datetime="2026-12-27">27<span class="weekday">（日）</span></time></li>
  <li class="empty"><time datetime="2026-12-28">28<span class="weekday">（月）</span></time></li>
  <li class="empty"><time datetime="2026-12-29">29<span class="weekday">（火）</span></time></li>
  <li class="empty"><time datetime="2026-12-30">30<span class="weekday">（水）</span></time></li>
  <li class=""><time datetime="2026-12-31">31<span class="weekday">（木）</span></time><ul><li>大掃除</li></ul></li>
  <li class="outside empty"><time datetime="2027-01-01">1<span class="weekday">（金）</span></time></li>
  <li class="outside empty"><time datetime="2027-01-02">2<span class="weekday">（土）</span></time></li>
</ol>
</div>
```

`<ol>` で書きました。狭いときに、予定のある日だけを並べる形へ変えるには、「日付の並び」と考えるほうが自然だからです。

曜日の列に強い意味があり、いつも 7 列で見せるなら、`<table>` が合います。`<table>` に `display: grid` を付けると、読み上げの道具に表だと伝わらなくなるブラウザがあるので、注意してください。

## 第 33 章

### 33-1 の解答

```text
true false
true false
[ 1, 10, 9 ]
[ 1, NaN, NaN ]
20 0
true true
false
8 5
object object
false
```

- `sort()` は、文字として並べる。数なら `sort((a, b) => a - b)`
- `map` は、値と番号の 2 つを渡す。`parseInt("2", 1)` は「1 進数」と読んで失敗する。`map(Number)` と書く
- `0 || 20` は 20。0 を「ない」とみなすため。`??` なら 0 のまま
- `[] == false` は `true` なのに、`if ([])` は通る。`==` を使わない理由
- 配列も `null` も、`typeof` は `object`。配列かどうかは `Array.isArray` で調べる
- `copy.tags` は、別のところで作った配列とは等しくない。オブジェクトは、中身ではなく「同じものか」で比べる

`"👨‍👩‍👧"` は、`maxlength` と JavaScript の `length` では 8、Ruby の `size` では 5 と数えます。Swift と同じ数え方をしたければ、JavaScript では `Intl.Segmenter`、Ruby では `grapheme_clusters` を使います。文字数の上限を、アプリとサーバーで別々に決めると、ここでずれます。

### 33-2 の解答

1. `querySelectorAll` が返すのは一覧。`addEventListener` は付けられない。外側の 1 か所で受けるか、`forEach` で付ける
2. `body` にオブジェクトを渡している。`JSON.stringify` で文字にし、`Content-Type` も付ける。CSRF の合い言葉も必要
3. `response.ok` を見ていない。500 の HTML を `json()` で読もうとして、分かりにくいエラーになる
4. `innerHTML` に、受け取った文字を入れている。`textContent` にする

### 33-3 の解答

```javascript
// ch33/timing.mjs
// 続けて呼ばれている間は待ち、止まってから wait ミリ秒後に 1 回だけ実行する
export function debounce(fn, wait) {
  let timer = null

  const run = (...args) => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      timer = null
      fn(...args)
    }, wait)
  }
  run.cancel = () => clearTimeout(timer)
  return run
}

// すぐに 1 回実行し、そのあと wait ミリ秒の間に来たものは、最後の 1 回だけをまとめて実行する
export function throttle(fn, wait) {
  let timer = null
  let waiting = null

  const tick = () => {
    if (waiting === null) {
      timer = null
      return
    }
    const args = waiting
    waiting = null
    timer = setTimeout(tick, wait)
    fn(...args)
  }

  return (...args) => {
    if (timer === null) {
      timer = setTimeout(tick, wait)
      fn(...args)
    } else {
      waiting = args
    }
  }
}
```

検索欄は `debounce`。打ち終わってから 1 回でよい。スクロールの位置は `throttle`。動いている間も、ときどき知りたい。自動保存は、`throttle` が安全です。`debounce` だと、休まずに打ち続けている間、一度も保存されません。

### 33-4、33-5 の解答

```javascript
// ch33/api.mjs
export class ApiError extends Error {
  constructor(status, body) {
    super(`HTTP ${status}`)
    this.name = "ApiError"
    this.status = status
    this.body = body
  }
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// JSON を取りに行く。通信の失敗と 5xx は、読むだけ（GET）のときに限ってやり直す
export async function fetchJSON(url, { timeout = 5000, retries = 2, delay = 200, ...options } = {}) {
  const canRetry = (options.method ?? "GET") === "GET"

  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, { ...options, signal: AbortSignal.timeout(timeout) })
      const body = await parse(response)
      if (response.ok) return body

      throw new ApiError(response.status, body)
    } catch (error) {
      const temporary = !(error instanceof ApiError) || error.status >= 500
      if (!canRetry || !temporary || attempt >= retries) throw error

      await wait(delay * 2 ** attempt)
    }
  }
}

// 本文が空でも、JSON でなくても、例外にしない
async function parse(response) {
  const text = await response.text()
  try {
    return text === "" ? null : JSON.parse(text)
  } catch {
    return text
  }
}

// 続けて呼ばれたら、前の結果を捨てる。いつも最後に頼んだものだけが返る
export function latestOnly(task) {
  let controller = null

  return async (...args) => {
    controller?.abort()
    const current = (controller = new AbortController())
    const result = await task(...args, current.signal)
    current.signal.throwIfAborted()
    return result
  }
}
```

`POST` をやり直すと、返事だけが届かなかった場合に、2 回実行されます。1 回目が成功していたかを、ブラウザは知れません。サーバーが `Idempotency-Key` を受け付けていれば、同じ合い言葉を付けてやり直せます（第 22 章）。

`latestOnly` は、前の `AbortController` に中止を伝えてから、次を始めます。`throwIfAborted` があるので、中止を無視する処理でも、古い結果は返りません。

### 33-6 の解答

```javascript
// ch33/mini_stimulus.js
export class Controller {
  constructor(element, name) {
    this.element = element
    this.name = name
  }

  connect() {}
  disconnect() {}

  target(name) { return this.targets(name)[0] }
  targets(name) { return [...this.element.querySelectorAll(`[data-${this.name}-target~="${name}"]`)] }
}

export class Application {
  static start(root = document.documentElement) {
    const application = new Application(root)
    application.observe()
    return application
  }

  constructor(root) {
    this.root = root
    this.classes = new Map()       // 名前 => クラス
    this.connected = new Map()     // 要素 => { 名前: コントローラ }
  }

  register(name, controllerClass) {
    this.classes.set(name, controllerClass)
    this.refresh()
  }

  // HTML があとから変わっても、つなぎ直す
  observe() {
    new MutationObserver(() => this.refresh())
      .observe(this.root, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-controller"] })
    // どのイベントも、いちばん外側の 1 か所で受ける
    for (const type of ["click", "input", "change", "submit"]) {
      this.root.addEventListener(type, (event) => this.dispatch(type, event))
    }
  }

  refresh() {
    for (const [element, controllers] of this.connected) {
      for (const name of Object.keys(controllers)) {
        if (this.root.contains(element) && this.names(element).includes(name)) continue

        controllers[name].disconnect()
        delete controllers[name]
      }
      if (Object.keys(controllers).length === 0) this.connected.delete(element)
    }

    for (const element of this.root.querySelectorAll("[data-controller]")) {
      const controllers = this.connected.get(element) ?? {}
      this.connected.set(element, controllers)
      for (const name of this.names(element)) {
        if (controllers[name] || !this.classes.has(name)) continue

        controllers[name] = new (this.classes.get(name))(element, name)
        controllers[name].connect()
      }
    }
  }

  names(element) {
    return (element.dataset.controller ?? "").split(/\s+/).filter(Boolean)
  }

  // data-action="click->hello#greet" を読み、担当のコントローラを外側へ向かって探す
  dispatch(type, event) {
    for (let node = event.target.closest?.("[data-action]"); node; node = node.parentElement?.closest("[data-action]")) {
      for (const action of node.dataset.action.split(/\s+/)) {
        const found = action.match(/^(\w+)->([\w-]+)#(\w+)$/)
        if (!found || found[1] !== type) continue

        const [, , name, method] = found
        const owner = node.closest(`[data-controller~="${name}"]`)
        this.connected.get(owner)?.[name]?.[method](event)
      }
    }
  }
}
```

- 要素とコントローラの組を `Map` で覚えておき、HTML が変わるたびに、増えたものをつなぎ、消えたものを切り離す
- クリックは外側の 1 か所で受け、`data-action` の付いた要素を探しながら昇る
- 本物の Stimulus には、値の変化を知らせる仕組みや、`Enter` キーだけに反応する書き方もある

## 第 34 章

### 34-1 の解答

1. 何もしなくてよい。Turbo Drive が効く
2. Turbo Frame。`src` と `loading="lazy"` を付けると、見えたときに読み込む
3. Stimulus。サーバーに聞く必要がない
4. Turbo Stream の `append` を、WebSocket で配る
5. SPA に近い作りか、専用のライブラリ。サーバーと往復していては間に合わない
6. モーフィングで足りる。一覧に大量にあるなら、Turbo Frame で 1 件ずつ囲む

### 34-2 の解答

1. 失敗を 200 で返している。422 にする
2. リンク先のページに、同じ名前の枠がない。枠を足すか、リンクに `data-turbo-frame="_top"` を付ける
3. `DOMContentLoaded` で動かしている。Stimulus の `connect` に移す
4. モーフィングが、開いた状態を元の HTML に戻している。要素に `id` と `data-turbo-permanent` を付ける
5. サーバーが何台もあるのに、合図が同じ台の中にしか届いていない。本番の `config/cable.yml` が `solid_cable` になっているかを見る

### 34-3 の解答

`resource :title, only: %i[edit update]` とし、題名を 1 つのリソースとみなします。

```ruby
# app/controllers/titles_controller.rb
class TitlesController < ApplicationController
  before_action { @task = Task.find(params.expect(:task_id)) }

  def edit
  end

  def update
    if @task.update(params.expect(task: [:title]))
      redirect_to @task, status: :see_other
    else
      render :edit, status: :unprocessable_content
    end
  end
end
```

```erb
<%# app/views/titles/edit.html.erb %>
<%= turbo_frame_tag @task, :title do %>
  <%= form_with model: @task, url: task_title_path(@task), builder: FieldBuilder, class: "form" do |form| %>
    <%= form.field :title, required: true, maxlength: 100, autofocus: true %>
    <div class="actions">
      <%= form.submit "変える", class: "button primary small" %>
      <%= link_to "やめる", @task %>
    </div>
  <% end %>
<% end %>
```

`tasks/show.html.erb` では、見出しを同じ名前の枠で囲みます。

```erb
<%= turbo_frame_tag @task, :title do %>
  <h1><%= @task.title %></h1>
  <%= link_to "題名を変える", edit_task_title_path(@task) %>
<% end %>
```

保存できると、タスクのページへ移動します。Turbo は、その中から同じ名前の枠だけを取り出すので、見出しが元の形に戻ります。JavaScript が動かなくても、題名を変えるページが別に開くだけで、使えます。

### 34-4 の解答

```javascript
// app/javascript/controllers/draft_controller.js
import { Controller } from "@hotwired/stimulus"

// 書きかけの文章を、そのブラウザに残しておく
export default class extends Controller {
  static targets = ["field"]
  static values = { key: String }

  connect() {
    const saved = this.read()
    if (saved && this.fieldTarget.value === "") this.fieldTarget.value = saved
  }

  save() {
    this.write(this.fieldTarget.value)
  }

  // 送れたら（turbo:submit-end で呼ばれる）、欄も、残しておいたものも空にする
  clear(event) {
    if (!event.detail.success) return

    this.fieldTarget.value = ""
    this.write("")
  }

  read() {
    try { return localStorage.getItem(this.storageKey) } catch { return null }
  }

  write(text) {
    try {
      if (text) localStorage.setItem(this.storageKey, text)
      else localStorage.removeItem(this.storageKey)
    } catch {
      // 保存できない設定のブラウザでは、何もしない
    }
  }

  get storageKey() {
    return `draft:${this.keyValue}`
  }
}
```

### 34-5 の解答

レイアウトのお知らせを、いつもある入れ物に変えます。

```erb
<div id="flash" role="status"><%= render "shared/flash", message: notice %></div>
```

```erb
<%# app/views/shared/_flash.html.erb %>
<%# locals: (message:) %>
<% if message %><p class="notice"><%= message %></p><% end %>
```

```erb
<%# app/views/comments/create.turbo_stream.erb %>
<%= turbo_stream.append "comments", @comment %>
<%= turbo_stream.replace "comment_form", partial: "comments/form",
                         locals: { task: @task, comment: Comment.new(author: @comment.author) } %>
<%= turbo_stream.update "flash", partial: "shared/flash", locals: { message: t("notices.commented") } %>
```

読み上げの道具は、もともとある `role="status"` の要素の、**中身が変わったとき**に読みます。要素ごと足しても、読まれないことがあります。

### 34-6 の解答

```ruby
# db/migrate/20261207100000_add_position_to_tasks.rb
class AddPositionToTasks < ActiveRecord::Migration[8.1]
  def up
    add_column :tasks, :position, :integer
    execute <<~SQL
      UPDATE tasks SET position = numbered.position
      FROM (SELECT id, row_number() OVER (PARTITION BY project_id ORDER BY id) AS position FROM tasks) AS numbered
      WHERE tasks.id = numbered.id
    SQL
  end

  def down
    remove_column :tasks, :position
  end
end
```

```ruby
# app/models/task/orderable.rb
module Task::Orderable
  extend ActiveSupport::Concern

  included do
    before_create { self.position ||= (project.tasks.maximum(:position) || 0) + 1 }
    scope :by_position, -> { order(:position, :id) }
  end

  # プロジェクトの中で、to 番目（1 から数える）に動かす
  def move_to(to)
    # 2 人が同時に動かしても番号が重ならないように、プロジェクトの行で 1 列に並ばせる
    project.with_lock do
      ids = project.tasks.by_position.ids - [id]
      ids.insert((to - 1).clamp(0, ids.size), id)
      # 1 回の SQL で、全部の番号を付け直す
      Task.where(id: ids).update_all(["position = array_position(ARRAY[?]::bigint[], id)", ids])
    end
    broadcast_refresh_to project
  end
end
```

```ruby
# app/controllers/positions_controller.rb
class PositionsController < ApplicationController
  # PATCH /tasks/:task_id/position  position=2
  def update
    task = Task.find(params.expect(:task_id))
    to = Integer(params.expect(:position).to_s, 10, exception: false)
    return head :bad_request if to.nil?

    task.move_to(to)
    respond_to do |format|
      format.html { redirect_back_or_to task.project, status: :see_other }
      format.any { head :no_content }
    end
  end
end
```

```erb
<%# app/views/orders/show.html.erb %>
<% content_for :title, "並べ替え" %>
<% turbo_refreshes_with method: :morph, scroll: :preserve %>
<%= turbo_stream_from @project %>
<nav aria-label="パンくず" class="breadcrumb"><%= link_to @project.name, @project %></nav>
<h1>並べ替え</h1>
<ol class="tasks" data-controller="sortable" data-action="dragstart->sortable#start dragover->sortable#over drop->sortable#drop dragend->sortable#end">
  <% @tasks.each do |task| %>
    <li id="<%= dom_id(task, :order) %>" draggable="true" data-sortable-target="item" data-url="<%= task_position_path(task) %>" data-position="<%= task.position %>">
      <%= task.title %>
      <%= button_to "上へ", task_position_path(task), method: :patch, params: { position: task.position - 1 }, class: "button small", aria: { label: "上へ：#{task.title}" } %>
      <%= button_to "下へ", task_position_path(task), method: :patch, params: { position: task.position + 1 }, class: "button small", aria: { label: "下へ：#{task.title}" } %>
    </li>
  <% end %>
</ol>
```

```javascript
// app/javascript/controllers/sortable_controller.js
import { Controller } from "@hotwired/stimulus"

// つかんで動かす。同じことは「上へ」「下へ」のボタンでもできる
export default class extends Controller {
  static targets = ["item"]

  start(event) {
    this.moving = event.target.closest("[data-sortable-target=item]")
    this.before = this.itemTargets
    event.dataTransfer.effectAllowed = "move"
  }

  // 重なった相手の上半分なら前、下半分なら後ろへ移す
  over(event) {
    const other = event.target.closest("[data-sortable-target=item]")
    if (!this.moving || !other) return

    event.preventDefault()
    if (other === this.moving) return

    const box = other.getBoundingClientRect()
    const after = event.clientY > box.top + box.height / 2
    other[after ? "after" : "before"](this.moving)
  }

  async drop(event) {
    event.preventDefault()
    const item = this.moving
    const index = this.itemTargets.indexOf(item)
    if (index === this.before.indexOf(item)) return

    try {
      // いまその場所にいた行の番号を使う
      await this.save(item.dataset.url, this.before[index].dataset.position)
    } catch {
      // 失敗したら、元の並びに戻す
      this.before.forEach((node) => this.element.append(node))
      alert("並べ替えを保存できませんでした。")
    }
  }

  end() {
    this.moving = null
  }

  async save(url, position) {
    const response = await fetch(url, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": document.querySelector("meta[name=csrf-token]")?.content ?? "" },
      body: JSON.stringify({ position: String(position) })
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
  }
}
```

- 「上へ」「下へ」のボタンを、先に作る。これだけでも並べ替えられる。つかんで動かすのは、その上に足す便利な動き
- 番号は、プロジェクトの行を押さえてから、1 回の SQL で付け直す。`array_position` は、配列の何番目にあるかを返す
- 失敗したら、覚えておいた並びに戻して知らせる。画面だけが変わったままだと、保存されたと思い込む

## 総合演習

第 31〜34 章のコードをつなげると完成します。まとめて載せていないビューは、次のとおりです。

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
    <%= stylesheet_link_tag :app, "data-turbo-track": "reload" %>
    <%= javascript_importmap_tags %>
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
      <div id="flash" role="status"><%= render "shared/flash", message: notice %></div>
      <%= yield %>
    </main>
  </body>
</html>
```

```erb
<%# app/views/projects/index.html.erb %>
<% content_for :title, "プロジェクト" %>
<div class="page-header">
  <h1><%= @archived ? "しまったプロジェクト" : "プロジェクト" %></h1>
  <%= link_to "新しいプロジェクト", new_project_path, class: "button primary" %>
</div>

<% if @projects.empty? %>
  <p class="empty">プロジェクトはありません。</p>
<% else %>
  <ul class="projects" role="list">
    <%= render partial: "project", collection: @projects %>
  </ul>
<% end %>

<p><%= @archived ? link_to("使っているものを見る", projects_path) : link_to("しまったものを見る", projects_path(archived: 1)) %></p>
```

```erb
<%# app/views/projects/_project.html.erb %>
<%# locals: (project:) %>
<li class="card">
  <h2><%= link_to project.name, project %></h2>
  <progress value="<%= project.progress.percent %>" max="100" aria-label="<%= project.name %>の進み具合"></progress>
  <p><%= project.progress %></p>
</li>
```

```erb
<%# app/views/projects/_progress.html.erb %>
<%# locals: (project:) %>
<div id="progress" class="progress">
  <progress value="<%= project.progress.percent %>" max="100" aria-label="進み具合"></progress>
  <span><%= project.progress %></span>
</div>
```

```erb
<%# app/views/tasks/_task.html.erb %>
<%# locals: (task:) %>
<li id="<%= dom_id(task) %>" class="<%= class_names("task", done: task.done?, overdue: task.overdue?) %>">
  <%= completion_button(task) %>
  <div class="task-body">
    <%= link_to task.title, task, class: "task-title" %>
    <p class="task-meta">
      <% if task.due_on %>
        <span><%= tag.span("期限切れ", class: "badge danger") if task.overdue? %> <%= task.done? ? l(task.due_on, format: :short) : due_on_text(task.due_on) %></span>
      <% end %>
      <%= tag.span(task.assignee.name, class: "assignee") if task.assignee %>
      <% task.labels.each do |label| %>
        <span class="badge label"><%= label.name %></span>
      <% end %>
      <%= tag.span("コメント #{task.comments_count}") if task.comments_count.positive? %>
    </p>
  </div>
</li>
```

```erb
<%# app/views/tasks/show.html.erb %>
<% content_for :title, @task.title %>
<% turbo_refreshes_with method: :morph, scroll: :preserve %>
<%= turbo_stream_from @task %>
<nav aria-label="パンくず" class="breadcrumb"><%= link_to @task.project.name, @task.project %></nav>
<h1><%= @task.title %></h1>

<dl class="properties">
  <dt><%= Task.human_attribute_name(:status) %></dt>
  <dd><%= Task.human_attribute_name("status.#{@task.status}") %></dd>
  <dt><%= Task.human_attribute_name(:due_on) %></dt>
  <dd><%= @task.due_on ? l(@task.due_on, format: :long) : "なし" %></dd>
  <dt><%= Task.human_attribute_name(:assignee) %></dt>
  <dd><%= @task.assignee&.name || "なし" %></dd>
</dl>
<% if @task.notes.present? %><div class="notes"><%= simple_format h(@task.notes) %></div><% end %>

<div class="actions">
  <%= completion_button(@task) %>
  <%= link_to "変更する", edit_task_path(@task), class: "button small" %>
  <%= button_to "消す", @task, method: :delete, class: "button small danger", data: { turbo_confirm: "「#{@task.title}」を消しますか？" } %>
</div>

<section aria-labelledby="comments-title">
  <h2 id="comments-title">コメント</h2>
  <div id="comments"><%= render @comments %></div>
  <%= render "comments/form", task: @task, comment: @comment %>
</section>
```

```erb
<%# app/views/comments/_comment.html.erb %>
<%# locals: (comment:) %>
<article id="<%= dom_id(comment) %>" class="comment">
  <header>
    <strong><%= comment.author.name %></strong>
    <%= tag.time(l(comment.created_at, format: :short), datetime: comment.created_at.iso8601) %>
    <%= button_to "消す", task_comment_path(comment.task_id, comment), method: :delete, class: "button small", aria: { label: "消す：#{comment.author.name}のコメント" } %>
  </header>
  <%= simple_format h(comment.body) %>
</article>
```

```ruby
# app/helpers/tasks_helper.rb
module TasksHelper
  # [["これから", "todo"], …]
  def status_options = Task.statuses.keys.map { |status| [Task.human_attribute_name("status.#{status}"), status] }

  # 終わったかどうかで、押したときの動きが変わるボタン。どのタスクのボタンかを、読み上げでも分かるようにする
  def completion_button(task)
    text = task.done? ? "戻す" : "終わった"
    button_to text, task_completion_path(task),
              method: (task.done? ? :delete : :post),
              class: "button small", aria: { label: "#{text}：#{task.title}" }
  end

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
    tag.time(text, datetime: date.iso8601)
  end
end
```

### 仕上げの 3 の答え

1 件の変更で、見ている 10 人のブラウザが、それぞれ 1 回ずつページを取りに来ます。10 件続けて変われば 100 回です。Turbo は、短い間に続いた合図をまとめてくれますが、大勢が見る画面では負担になります。第 46 章のキャッシュと、第 47 章の計測が、ここで役に立ちます。

---

[前へ：第6部 総合演習](capstone.md) ｜ [目次](../README.md) ｜ [次へ：第7部 API と認証・認可](../part07/README.md)
