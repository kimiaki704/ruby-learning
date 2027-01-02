# 第 33 章　JavaScript：画面に小さな動きを足す

## この章のゴール

- Swift との違いを踏まえて、JavaScript を読み書きできる
- モジュールに分け、importmap で読み込める
- 要素を探し、イベントを受け、安全に書き換えられる
- `fetch` と `async`/`await` で、失敗も考えた通信を書ける
- 画面から切り離して、関数だけをテストできる

## iOS の視点

`UITextField` に文字を入れるたびに、`textFieldDidChange` が呼ばれ、残りの文字数のラベルを書き換えました。ブラウザでも、することは同じです。要素を探し、出来事を待ち、書き換える。

心構えだけが違います。アプリでは、Swift のコードがなければ何も映りません。Web では、JavaScript が動く前から、HTML が画面に出ています。通信が遅い、広告を止める道具が邪魔をした、途中でエラーが起きた。理由はいろいろですが、**動かないことがある**のが前提です。

だから、第 5 部のアプリは JavaScript なしで作りました。ここから足すものは、なくても困らない、あるとうれしい動きです。

## 読み込む

第 25 章でレイアウトを書き直したとき、JavaScript を読む行を外してありました。`<head>` に戻します。

```erb
<%= javascript_importmap_tags %>
```

```ruby
# config/importmap.rb
pin "application"
pin_all_from "app/javascript/lib", under: "lib"
```

`importmap.rb` は、`import "lib/counter"` という短い名前と、本当のファイルを結びつける表です。まとめて 1 つに固める道具（バンドラー）を使わず、ブラウザが 1 つずつ読みます。Node.js も `node_modules` も要りません。

```javascript
// app/javascript/application.js
import { startCounters } from "lib/counter"

startCounters()
```

```javascript
// app/javascript/lib/counter.js
// data-counter の付いた欄に入力すると、指した場所に残りの文字数を出す
export function startCounters(root = document) {
  root.addEventListener("input", (event) => {
    const field = event.target
    if (!field.matches("[data-counter]")) return

    const place = document.getElementById(field.dataset.counter)
    place.textContent = `あと ${field.maxLength - field.value.length} 文字`
  })
}
```

`_form.html.erb` のタイトルの欄に、説明と目印を足します。

```erb
<%= form.field :title, required: true, maxlength: 100, autofocus: true,
               hint: "100 文字まで", data: { counter: "task_title_hint" } %>
```

`<script type="module">` で読まれたファイルは、HTML を読み終えてから動きます。変数も、ファイルの外に漏れません。

## Swift との違い

| Swift | JavaScript | 注意 |
| --- | --- | --- |
| `let` / `var` | `const` / `let` | `const` でも、配列の中身は変えられる |
| `==` | `===` | `==` は型を変えて比べる。使わない |
| `nil` | `null` と `undefined` | 「空」が 2 種類ある |
| `a?.b`、`a ?? b` | 同じ | `??` は両方の「空」に効く。縦棒 2 本の「または」は、0 や空文字にも効く |
| `Int`、`Double` | `number` | 全部が小数。大きな整数は `BigInt` |
| `[1, 2].map { $0 * 2 }` | `[1, 2].map((n) => n * 2)` |  |
| `"\(name)さん"` | `` `${name}さん` `` |  |
| `async throws` | `async` | 例外の型は、書けない |
| 値型の `struct` | ない | オブジェクトも配列も、参照で渡る |

型の検査がないので、`user.nmae` と打ち間違えても、`undefined` になるだけで先へ進みます。気づくのは、ずっとあとの行です。大きくなったら TypeScript を使います。この教材の量なら、小さく分けてテストすれば足ります。

### this

`function` の中の `this` は、**呼ばれ方**で変わります。

```js
class Counter {
  count = 0
  add() { this.count += 1 }
}
const counter = new Counter()
button.addEventListener("click", counter.add)          // this がなくなる
button.addEventListener("click", () => counter.add())  // これでよい
```

メソッドだけを渡すと、`this` との結びつきが切れます。`() => …` で包んでください。アロー関数は、自分の `this` を持たず、外側のものを使います。

## 探す、変える

```js
const title = document.querySelector("#task_title")
const rows = document.querySelectorAll("li.task")        // なければ空
const row = event.target.closest("li")                   // 外側へ向かって探す

title.value = "牛乳"
row.classList.toggle("done", true)
row.dataset.taskId                                       // data-task-id の値
message.textContent = userInput                          // 文字として入れる
message.innerHTML = userInput                            // 使わない
```

`innerHTML` は、文字を HTML として読みます。利用者の書いた `<img onerror=…>` が、その場で動きます。ERB で `raw` を使うのと同じ危なさです。文字を入れるなら、必ず `textContent` です。

要素を作るときは、`<template>` に HTML を書いておき、写して使います。

```js
const copy = document.querySelector("#row-template").content.cloneNode(true)
copy.querySelector(".name").textContent = user.name
list.append(copy)
```

### サーバーから値を渡す

`<script>` の中に、ERB で値を埋め込まないでください。利用者の文字に `</script>` が入っていると、そこから先を好きに書かれてしまいます（第 16 章）。`data-` 属性に入れ、JavaScript から読みます。

```erb
<div id="chart" data-points="<%= @points.to_json %>"></div>
```

```js
const points = JSON.parse(document.querySelector("#chart").dataset.points)
```

ERB が属性として正しくエスケープし、`dataset` が元の文字に戻します。

## 出来事を受ける

ボタンを押すと、`click` というイベントが起きます。イベントは、押した要素から外側へ、1 つずつ昇っていきます。

![ボタンで起きたクリックは、行、一覧へと昇っていく。一覧の 1 か所で受けられる](../images/ch33-1.png)

**動かせる図**：[イベントの伝わり方](https://kimiaki704.github.io/ruby-learning/part06/ch33-javascript.html#ch33-bubble)

一覧の 100 行に、1 つずつ聞き手を付ける必要はありません。外側に 1 つ置き、どこで起きたかを調べます。

```js
list.addEventListener("click", (event) => {
  const button = event.target.closest("button.remove")
  if (!button) return

  event.preventDefault()                      // 本来の動き（送信など）を止める
  button.closest("li").remove()
})
```

先ほどの `startCounters` も、`document` に 1 つ置いただけです。あとから足された入力欄にも効きます。

## 通信する

```js
export async function complete(taskId) {
  const token = document.querySelector('meta[name="csrf-token"]').content
  const response = await fetch(`/tasks/${taskId}/completion`, {
    method: "POST",
    headers: { "X-CSRF-Token": token, Accept: "application/json" },
    signal: AbortSignal.timeout(5000)
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
}
```

- **`fetch` は、404 でも 500 でも例外にならない。** 例外になるのは、通信そのものが失敗したときだけ。`response.ok` を必ず見る
- **制限時間は、自分で付ける。** `URLSession` には 60 秒の既定値がある。`fetch` にはない
- **CSRF の合い言葉を付ける。** `csrf_meta_tags` が `<head>` に入れてくれている

### 順番が入れ替わる

検索欄に「牛」「牛乳」と打つと、2 回の通信が飛びます。「牛」の返事が遅れて届くと、「牛乳」と打ったのに「牛」の結果が出ます。iOS で `Task` を `cancel()` したのと、同じ手当てが要ります。演習 33-5 で書きます。

### ほかのサイトの API を呼ぶ：CORS

iOS アプリは、どのサーバーの API でも呼べます。ブラウザの JavaScript は違います。**開いているページと違う相手の返事は、相手が許したときだけ読めます。** 相手は、`http` か `https` か、ホスト名、ポート番号の 3 つで見分けます。この組を**オリジン**と呼びます。`localhost:3000` と `localhost:9393` も、別の相手です。

許すかどうかは、API の側が、返事のヘッダーに書きます。この決まりが **CORS** です。

```ruby
# ch33/cors.ru　ほかのサイトの画面から呼ばれる API
require "json"

PAGE = "http://localhost:3000".freeze  # 読ませてよいと認める相手
PERMIT = {
  "access-control-allow-origin" => PAGE,
  "access-control-allow-headers" => "authorization"
}.freeze

run(lambda do |env|
  allowed = env["PATH_INFO"] == "/open" && env["HTTP_ORIGIN"] == PAGE
  headers = allowed ? PERMIT.dup : {}
  next [204, headers, []] if env["REQUEST_METHOD"] == "OPTIONS"

  body = JSON.generate(message: "こんにちは")
  [200, { "content-type" => "application/json", **headers }, [body]]
end)
```

`bundle exec rackup -p 9393 ch33/cors.ru` で動かします。アプリのページ（`localhost:3000`）を開き、開発者ツールのコンソールから呼んでみます。

```text
> await (await fetch("http://localhost:9393/open")).json()
{message: 'こんにちは'}

> await fetch("http://localhost:9393/closed")
Access to fetch at 'http://localhost:9393/closed' from origin
'http://localhost:3000' has been blocked by CORS policy: No
'Access-Control-Allow-Origin' header is present on the requested resource.
TypeError: Failed to fetch
```

`rackup` の画面も見てください。断られた `/closed` にも、`GET` は届いています。

- **止めているのは、届くことではなく、読むこと。** だから、よそのサイトのフォームが送る `POST` は、これでは防げない。防ぐのは CSRF の合い言葉
- **ふつうでないリクエストは、先に聞く。** `PUT` や `DELETE`、`Authorization` ヘッダー、JSON の本文を使うと、ブラウザは先に `OPTIONS` を送る。許しがなければ、本番は送らない。この確認を**プリフライト**と呼ぶ
- **直すのは、API の側。** JavaScript をどう書いても、許しは増えない。`curl` やアプリでは動くのに、ブラウザだけで失敗するなら、これを疑う
- **許すのは、自分の画面だけ。** 届いた `Origin` をそのまま返すと、全部のサイトに許したことになる

**動かせる図**：[CORS](https://kimiaki704.github.io/ruby-learning/part06/ch33-javascript.html#ch33-cors)

この教材のアプリは、画面も API も同じオリジンにあるので、何も要りません。画面を別のドメインに分けるときは、Rails に `gem "rack-cors", "3.0.0"` を足し、許す相手を並べます。

## 1 本の線の上で動く

JavaScript は、画面の描画と同じ、1 本のスレッドで動きます。`async` と書いても、別のスレッドには移りません。`await` のところで、いったん手を離すだけです。

```javascript
// ch33/order.mjs
console.log("1")
setTimeout(() => console.log("2"), 0)
Promise.resolve().then(() => console.log("3"))
queueMicrotask(() => console.log("4"))

async function run() {
  console.log("5")
  await null
  console.log("6")
}
run()
console.log("7")
```

```text
$ node ch33/order.mjs
1  5  7  3  4  6  2
```

1. まず、いま実行中のコードを最後まで進める（1、5、7）
2. 次に、`Promise` の続き（3、4、6）
3. 最後に、時間を待っていたもの（2）

重い計算を始めると、その間はボタンも押せず、スクロールも止まります。Swift でメインスレッドを塞ぐのと同じです。計算はサーバーに任せるか、`Web Worker` に移します。

## ブラウザに残す

```js
try {
  localStorage.setItem("draft", text)
} catch {
  // 設定によっては使えない。なくても動くように作る
}
```

`UserDefaults` のような、小さな保存場所です。文字列しか入りません。JavaScript から誰でも読めるので、ログインの合い言葉を置いてはいけません（第 37 章）。

## 関数だけをテストする

画面に触る部分と、計算する部分を分けておくと、計算だけを Node.js で試せます。ブラウザは要りません。

```bash
mise use node@24.24.0
node --test ch33/timing.test.mjs
```

```javascript
// ch33/timing.test.mjs
// 使い方: node --test ch33/timing.test.mjs
import { test, mock } from "node:test"
import assert from "node:assert/strict"
import { debounce, throttle } from "./timing.mjs"

test("debounce は、止まってから 1 回だけ、最後の値で呼ぶ", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] })
  const fn = mock.fn()
  const search = debounce(fn, 300)

  search("牛"); t.mock.timers.tick(200)
  search("牛乳"); t.mock.timers.tick(299)
  assert.equal(fn.mock.callCount(), 0)
  t.mock.timers.tick(1)
  assert.deepEqual(fn.mock.calls.map((call) => call.arguments), [["牛乳"]])
})

test("debounce は、取り消せる", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] })
  const fn = mock.fn()
  const search = debounce(fn, 300)
  search("牛")
  search.cancel()
  t.mock.timers.tick(1000)
  assert.equal(fn.mock.callCount(), 0)
})

test("throttle は、すぐに 1 回、あとは間隔を空けて最後の値で呼ぶ", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] })
  const fn = mock.fn()
  const save = throttle(fn, 100)

  save(1); save(2); save(3)
  assert.deepEqual(fn.mock.calls.map((call) => call.arguments[0]), [1])
  t.mock.timers.tick(100)
  assert.deepEqual(fn.mock.calls.map((call) => call.arguments[0]), [1, 3])
  t.mock.timers.tick(1000)
  save(4)
  assert.deepEqual(fn.mock.calls.map((call) => call.arguments[0]), [1, 3, 4])
})
```

時計を偽物に替えているので、300 ミリ秒を本当に待たずに済みます。テストの道具は Node.js に最初から入っており、足すパッケージはありません。

ライブラリを足すときは、`bin/importmap pin 名前@版` を使います。版を固定した状態でファイルが `vendor/javascript/` に入り、Git で管理できます。Node.js のプロジェクトとして管理するなら、`pnpm add` を使い、`pnpm-lock.yaml` も Git に入れてください。

## まとめ

- なくても使える画面の上に、動きを足す
- 比べるのは `===`、文字を入れるのは `textContent`
- イベントは外側の 1 か所で受け、`closest` で探す
- `fetch` は `response.ok` を見る。制限時間と、順番の入れ替わりを考える
- 計算は関数に分け、`node --test` で確かめる
- ほかのオリジンの返事は、API の側が許したときだけ読める（CORS）

## 演習課題

### 33-1 ★ 結果を予想する

次の行は、それぞれ何を出しますか。予想してから `node` で確かめてください。

```javascript
// ch33/quiz.mjs
console.log(1 == "1", 1 === "1")
console.log(null == undefined, null === undefined)
console.log([10, 9, 1].sort())
console.log(["1", "2", "3"].map(parseInt))
console.log(0 || 20, 0 ?? 20)
console.log([] == false, Boolean([]))
console.log(0.1 + 0.2 === 0.3)
console.log("👨‍👩‍👧".length, [..."👨‍👩‍👧"].length)
console.log(typeof null, typeof [])
const copy = { ...{ tags: ["a"] } }
console.log(copy.tags === { tags: ["a"] }.tags)
```

`"👨‍👩‍👧".count` は、Swift では 1 です。HTML の `maxlength`、JavaScript の `length`、Ruby の `size` では、それぞれいくつになりますか。

### 33-2 ★ 誤りを直す

次のコードには、4 つの誤りがあります。

```js
document.querySelectorAll("button.like").addEventListener("click", async (event) => {
  const response = await fetch("/likes", { method: "POST", body: { id: event.target.dataset.id } })
  const result = await response.json()
  document.querySelector("#count").innerHTML = result.message
})
```

### 33-3 ★★ 呼びすぎを防ぐ

`debounce`（止まってから 1 回）と、`throttle`（間隔を空けて）を書き、本文のテストに合格させてください。検索欄、スクロールの位置、書きかけの自動保存には、どちらが向いていますか。

### 33-4 ★★ 失敗に強い通信

`ch33/api.mjs` に `fetchJSON` を書いてください。

```javascript
// ch33/api.test.mjs
import { test } from "node:test"
import assert from "node:assert/strict"
import { ApiError, fetchJSON, latestOnly } from "./api.mjs"

// 決めた順番で返す、偽物の fetch
function stubFetch(t, ...replies) {
  return t.mock.method(globalThis, "fetch", async () => {
    const reply = replies.shift()
    if (reply instanceof Error) throw reply
    return reply
  })
}

const json = (body, status = 200) => new Response(JSON.stringify(body), { status })

test("JSON を返す", async (t) => {
  stubFetch(t, json({ id: 1 }))
  assert.deepEqual(await fetchJSON("/tasks/1"), { id: 1 })
})

test("404 は例外になり、やり直さない", async (t) => {
  const stub = stubFetch(t, json({ error: "not_found" }, 404))
  await assert.rejects(fetchJSON("/tasks/0"), (error) => {
    assert.ok(error instanceof ApiError)
    assert.deepEqual([error.status, error.body.error], [404, "not_found"])
    return true
  })
  assert.equal(stub.mock.callCount(), 1)
})

test("通信の失敗と 503 は、2 回までやり直す", async (t) => {
  const stub = stubFetch(t, new TypeError("network"), new Response("混み合っています", { status: 503 }), json([]))
  assert.deepEqual(await fetchJSON("/tasks", { delay: 1 }), [])
  assert.equal(stub.mock.callCount(), 3)
})

test("書き込みは、やり直さない", async (t) => {
  const stub = stubFetch(t, new TypeError("network"), json({}))
  await assert.rejects(fetchJSON("/tasks", { method: "POST", delay: 1 }), TypeError)
  assert.equal(stub.mock.callCount(), 1)
})

test("latestOnly は、前の結果を捨てる", async () => {
  const replies = { 牛: 30, 牛乳: 5 }
  const search = latestOnly((word) => new Promise((resolve) => setTimeout(() => resolve(word), replies[word])))
  const [first, second] = await Promise.allSettled([search("牛"), search("牛乳")])
  assert.equal(first.reason.name, "AbortError")
  assert.equal(second.value, "牛乳")
})
```

書き込みをやり直してはいけないのは、なぜですか。どうすれば、やり直せるようになりますか（第 22 章）。

**使い方のまとめ**

```javascript
const controller = new AbortController()

// 中止の合図を、受け取れるようにしておく
const running = fetch(url, { signal: controller.signal })

// 合図を出す。running は、失敗で終わる
controller.abort()

// 合図が出ていれば、例外を投げる
controller.signal.throwIfAborted()
```

- `class ApiError extends Error`：例外の種類を作る。`constructor` の中で、はじめに `super(説明)` を呼ぶ
- `await new Promise((resolve) => setTimeout(resolve, 200))`：200 ミリ秒待つ
- `{ a: 1, b: 2, ...others }`：`others` の中身を、ここに広げる。引数の側に書くと、残りを全部まとめて受け取る

### 33-5 ★★ 最後の 1 回だけ

33-4 のテストの最後にある `latestOnly` を書いてください。前の処理には、`AbortSignal` で中止を知らせます。`fetch` に `signal` を渡すと、通信そのものも止まります。

### 33-6 ★★★ 小さな Stimulus

次の章で使う Stimulus を、自分で作ります。HTML に `data-controller="counter"` と書くだけで、JavaScript のクラスが結びつく仕組みです。

```html
<!DOCTYPE html>
<html lang="ja">
<meta charset="utf-8">
<title>MiniStimulus のテスト</title>
<h1>MiniStimulus のテスト</h1>
<div id="area"></div>
<ol id="results"></ol>
<script type="module">
  import { Application, Controller } from "./mini_stimulus.js"

  const area = document.getElementById("area")
  const log = []

  class CounterController extends Controller {
    connect() { log.push("connect"); this.count = 0 }
    disconnect() { log.push("disconnect") }
    add(event) { this.target("output").textContent = `${++this.count}` ; event.preventDefault() }
  }

  const HTML = `<div data-controller="counter">
    <button data-action="click->counter#add"><b>足す</b></button> <span data-counter-target="output">0</span>
  </div>`
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

  const tests = {
    "最初からある要素につなぐ": async () => log.join() === "connect",
    "ボタンの中の文字を押しても動く": async () => {
      area.querySelector("b").click(); area.querySelector("b").click()
      return area.querySelector("span").textContent === "2"
    },
    "あとから足した要素は、別々に数える": async () => {
      area.insertAdjacentHTML("beforeend", HTML)
      await settle()
      area.querySelectorAll("button")[1].click()
      return [...area.querySelectorAll("span")].map((node) => node.textContent).join() === "2,1"
    },
    "消した要素は切り離す": async () => {
      area.firstElementChild.remove()
      await settle()
      return log.join() === "connect,connect,disconnect"
    },
    "data-controller を外しても切り離す": async () => {
      area.firstElementChild.removeAttribute("data-controller")
      await settle()
      return log.filter((name) => name === "disconnect").length === 2
    },
    "知らない名前は無視する": async () => {
      area.innerHTML = `<div data-controller="nothing"><button data-action="click->nothing#run">x</button></div>`
      await settle()
      area.querySelector("button").click()
      return true
    }
  }

  area.innerHTML = HTML
  Application.start().register("counter", CounterController)
  for (const [name, run] of Object.entries(tests)) {
    const ok = await run()
    document.getElementById("results").insertAdjacentHTML("beforeend", `<li>${ok ? "合格" : "失敗"}：${name}</li>`)
  }
  document.title = "完了"
</script>
</html>
```

`ruby final/server.rb --root ch33` で、第 1 部の総合演習のサーバーを動かします。`http://127.0.0.1:8080/mini_stimulus_test.html` を開き、「合格」が 6 つ並べば完成です。要素が増えたり減ったりしたことは、`MutationObserver` で知れます。

**使い方のまとめ**

```javascript
const observer = new MutationObserver(() => console.log("変わった"))
observer.observe(document.documentElement, {
  childList: true, subtree: true, attributes: true
})
```

- `childList` は子の増減、`attributes` は属性の変化、`subtree` は「中にあるものも全部」。`document.documentElement` は `<html>`
- `"click->counter#add".match(/^(\w+)->([\w-]+)#(\w+)$/)`：正規表現で分ける。`[1]` から順に、`( )` に入った文字が取れる。合わなければ `null`
- `element.dataset.controller`：`data-controller` の値
- `element.parentElement?.closest("[data-action]")`：外側へ向かって探した、いちばん近いもの。`?.` は、`null` ならそこで止まる
- `new (classes.get(name))(element)`：変数や `Map` に入れたクラスから作る

---

[前へ：第32章 CSS](ch32-css.md) ｜ [目次](../README.md) ｜ [次へ：第34章 Hotwire](ch34-hotwire.md)
