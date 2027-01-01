# 第 32 章　CSS：配置と、幅と、明るさ

## この章のゴール

- どの指定が勝つかを、順番に沿って説明できる
- Flexbox と Grid を使い分けて、画面を配置できる
- 幅が変わっても崩れない画面を、少ない指定で作れる
- 色と間隔に名前を付け、暗い表示にも対応できる
- 崩れたときに、開発者ツールで原因を探せる

## iOS の視点

SwiftUI では、`HStack`、`VStack`、`Grid` を入れ子にして画面を組みました。Flutter の `Row` と `Column` も、同じ考え方です。CSS にも、ほとんど同じ部品があります。

| やりたいこと | SwiftUI | Flutter | CSS |
| --- | --- | --- | --- |
| 横に並べる | `HStack` | `Row` | `display: flex` |
| 縦に並べる | `VStack` | `Column` | 何もしなくてよい |
| 間隔 | `spacing: 16` | `spacing: 16` | `gap: 1rem` |
| 端まで伸ばす | `Spacer()` | `Expanded` | `flex: 1` |
| 格子 | `LazyVGrid` | `GridView` | `display: grid` |
| 内側の余白 | `.padding()` | `Padding` | `padding` |
| 重ねる | `ZStack` | `Stack` | Grid の同じマスに置く |

いちばん違うのは、**画面の大きさを、こちらで決められない**ことです。iPhone の機種は数えられますが、ブラウザの幅は無限にあります。文字の大きさも、利用者が変えます。だから「この幅ならこう」と決めるより、「幅に合わせて自然に変わる」ように書きます。

## 当てはめる

```css
.task { padding: 0.5rem; }        /* class="task" の要素 */
.task a { color: green; }         /* その中のリンク */
.task > a { font-weight: 700; }   /* すぐ下の子だけ */
.task:hover { … }                 /* 指しているとき */
a[aria-current="page"] { … }      /* 属性で選ぶ */
```

名前は、見た目ではなく役割で付けます。`.red-text` と付けると、青に変えた日に困ります。`.error` なら、色が変わっても正しいままです。

### どの指定が勝つか

同じ要素に、いくつもの指定が当てはまったとき、次の順番で決まります。

1. **層。** `@layer` で後ろに書いた層が勝つ。層に入れない指定は、どの層より強い
2. **具体的さ。** 同じ層なら、`#id` ＞ `.class`・`[属性]`・`:hover` ＞ `要素名` の順に強い
3. **順番。** それも同じなら、あとに書いたほう

CSS が手に負えなくなる原因は、ほとんどが 2 です。勝てない指定に勝つために `#main .card p.note` と長く書き、次の人はもっと長く書く。最後は `!important` の撃ち合いになります。

そこで、最初に層を決めます。

```css
/* app/assets/stylesheets/application.css */
/* 層の順番。後ろの層ほど強い。どのファイルが先に読まれても、この順番は変わらない */
@layer base, layout, components;

/* 色と間隔は、ここで決めた名前だけを使う */
:root {
  color-scheme: light dark;

  --text: light-dark(#1f2328, #e8eaed);
  --text-quiet: light-dark(#59636e, #a8b0b9);
  --surface: light-dark(#ffffff, #16191d);
  --surface-raised: light-dark(#f6f8fa, #22262b);
  --border: light-dark(#d1d9e0, #3d444d);
  --accent: light-dark(#0b57d0, #8ab4f8);
  --on-accent: light-dark(#ffffff, #0b1a33);
  --danger: light-dark(#b3261e, #f2b8b5);

  --space-1: 0.25rem;
  --space-2: 0.5rem;
  --space-3: 1rem;
  --space-4: 1.5rem;
  --space-5: 2.5rem;
  --radius: 0.5rem;
}
```

`base` より `components` が必ず勝つので、短い書き方のままで済みます。`stylesheet_link_tag :app` は、`app/assets/stylesheets/` の CSS を全部読み込みます。ファイルの順番に左右されないのも、層を決めたおかげです。

## 箱

要素は、すべて四角い箱です。外から順に、`margin`（外の余白）、`border`（枠線）、`padding`（内の余白）、中身と並びます。

`width: 100%` に `padding` を足すと、標準では枠からはみ出します。`box-sizing: border-box` にすると、幅に余白と枠線を含めて数えます。SwiftUI の `.padding().frame(width:)` の感覚に近く、最初に全部の要素へ付けておくのが定番です。

```css
/* app/assets/stylesheets/base.css */
@layer base {
  *, *::before, *::after { box-sizing: border-box; }

  body {
    margin: 0;
    background: var(--surface);
    color: var(--text);
    font-family: system-ui, sans-serif;
    line-height: 1.6;
  }

  h1 { font-size: 1.5rem; line-height: 1.3; margin-block: var(--space-3); }
  h2 { font-size: 1.125rem; line-height: 1.4; }
  a { color: var(--accent); }

  /* 入力欄は、親の文字の大きさを受け継がない。iPhone で拡大されないように 16px 以上にする */
  input, select, textarea, button { font: inherit; color: inherit; }

  input:not([type="checkbox"], [type="submit"]), select, textarea {
    inline-size: 100%;
    padding: var(--space-2);
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }

  :focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
  main:focus { outline: none; }

  table { border-collapse: collapse; inline-size: 100%; }
  th, td { padding: var(--space-2); border-block-end: 1px solid var(--border); text-align: start; }
}
```

### 単位

| 単位 | 意味 | 使いどころ |
| --- | --- | --- |
| `rem` | 利用者が決めた文字の大きさ。ふつうは 16px | 文字、余白 |
| `px` | 画面の点 | 枠線 |
| `%`、`fr` | 入れ物に対する割合、余りの分け前 | 列の幅 |
| `dvh` | 画面の高さ。iPhone のアドレスバーの伸び縮みも考える | 全画面の配置 |

文字の大きさを `px` で書くと、ブラウザの設定で大きくしても変わりません。`rem` は、Dynamic Type に対応するのと同じことです。

`margin-left` の代わりに `margin-inline-start` と書いているのは、文字の進む向きで考えるためです。右から左へ書く言葉でも、そのまま正しく並びます。

## 並べる

![Flexbox は横か縦の 1 方向に並べ、Grid は行と列の 2 方向にそろえる](../images/ch32-1.png)

- **Flexbox は、中身に合わせて並べる。** ボタンの列、見出しと操作、タグの並び
- **Grid は、先に枠を決めて置く。** カードの一覧、入力欄、名前と値の組

```css
/* app/assets/stylesheets/layout.css */
@layer layout {
  .site-header, main { max-inline-size: 60rem; margin-inline: auto; padding: var(--space-3); }

  .site-header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2) var(--space-4);
    border-block-end: 1px solid var(--border);

    & nav { display: flex; gap: var(--space-3); }
    & a[aria-current="page"] { color: var(--text); font-weight: 600; text-decoration: none; }
  }

  .brand { font-weight: 700; color: var(--text); text-decoration: none; }

  /* 見出しと、その画面でいちばん大事なボタン */
  .page-header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }

  .page-footer, .actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-3); margin-block: var(--space-4); }

  /* 幅に合わせて、列の数が 1 から 3 まで変わる */
  .projects {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(16rem, 100%), 1fr));
    gap: var(--space-3);
    padding: 0;
    list-style: none;
  }

  /* キーボードで移ってきたときだけ見える */
  .skip-link {
    position: absolute;
    inset-block-start: -10rem;
    padding: var(--space-2) var(--space-3);
    background: var(--surface);

    &:focus { inset-block-start: 0; z-index: 1; }
  }
}
```

`.page-header` は、見出しを左、ボタンを右に置きます。幅が足りなくなると、`flex-wrap: wrap` で自然に 2 段になります。

`.projects` の 1 行に、たくさんのことが詰まっています。

```css
grid-template-columns: repeat(auto-fit, minmax(min(16rem, 100%), 1fr));
```

「1 列は 16rem 以上。入るだけ並べ、余りは等しく分ける。入れ物が 16rem より狭ければ、その幅にする」という意味です。スマートフォンなら 1 列、パソコンなら 3 列。画面の幅を、どこにも書いていません。

**動かせる図**：[Grid と Flexbox](https://kimiaki704.github.io/ruby-learning/part06/ch32-css.html#ch32-layout)

## 幅で切り替える

自然に変わるだけでは足りないとき、条件を書きます。

```css
@media (width >= 48rem) { … }                  /* 画面の幅 */
.sidebar { container-type: inline-size; }
@container (width >= 30rem) { … }              /* 入れ物の幅 */
```

`@container` は、部品が置かれた場所の幅を見ます。同じカードを、広い本文にも狭い横の列にも置けるようになります。

書くときは、**狭い画面を先に**作ります。狭い画面は、ほとんどの要素が縦に並ぶだけです。CSS がなくても、そうなっています。広い画面のときだけ、並べ方を足します。

## 部品

```css
/* app/assets/stylesheets/components.css */
@layer components {
  .button {
    display: inline-block;
    padding: var(--space-2) var(--space-3);
    background: var(--surface-raised);
    color: var(--text);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    text-decoration: none;
    cursor: pointer;

    &:hover { border-color: var(--text-quiet); }
    &.primary { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
    &.danger { color: var(--danger); }
    &.small { padding: var(--space-1) var(--space-2); font-size: 0.875rem; }
  }

  .card { padding: var(--space-3); border: 1px solid var(--border); border-radius: var(--radius); }
  .card h2 { margin-block: 0 var(--space-2); }
  .card p { margin-block-end: 0; }

  progress { inline-size: 100%; accent-color: var(--accent); }
  .progress { display: flex; align-items: center; gap: var(--space-3); white-space: nowrap; }

  .tasks { padding: 0; list-style: none; }

  .task {
    display: grid;
    grid-template-columns: 5rem 1fr;
    align-items: center;
    gap: var(--space-3);
    padding-block: var(--space-2);
    border-block-end: 1px solid var(--border);

    & .button { inline-size: 100%; white-space: nowrap; }
    &.done .task-title { color: var(--text-quiet); text-decoration: line-through; }
  }

  .task-meta {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1) var(--space-3);
    margin: 0;
    color: var(--text-quiet);
    font-size: 0.875rem;
  }

  .badge {
    padding-inline: var(--space-2);
    border: 1px solid currentcolor;
    border-radius: 1rem;
    font-size: 0.75rem;

    &.danger { color: var(--danger); }
  }

  .form { display: grid; gap: var(--space-3); max-inline-size: 40rem; }
  .form > [type="submit"] { justify-self: start; }

  .field {
    display: grid;
    gap: var(--space-1);

    & label { font-weight: 600; }
    & p { margin: 0; font-size: 0.875rem; }
    & .hint { color: var(--text-quiet); }
    & .error { color: var(--danger); }
    & [aria-invalid="true"] { border-color: var(--danger); }
  }

  .field-row, .filter {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(8.5rem, 100%), 1fr));
    gap: var(--space-3);
    align-items: end;
  }

  .filter { margin-block: var(--space-4); padding: var(--space-3); background: var(--surface-raised); border-radius: var(--radius); }

  .notice, .error-summary { padding: var(--space-2) var(--space-3); border-radius: var(--radius); background: var(--surface-raised); }
  .notice { border-inline-start: 4px solid var(--accent); }
  .error-summary { border-inline-start: 4px solid var(--danger); }

  .properties { display: grid; grid-template-columns: max-content 1fr; gap: var(--space-1) var(--space-3); }
  .properties dt { color: var(--text-quiet); }
  .properties dd { margin: 0; }

  .comment { padding-block: var(--space-2); border-block-end: 1px solid var(--border); }
  .comment header { display: flex; align-items: center; gap: var(--space-3); }
  .comment form { margin-inline-start: auto; }

  .empty { color: var(--text-quiet); }
}
```

`&` は、外側のセレクタを指します。`.button { &:hover { … } }` は `.button:hover` と同じです。2 段より深く入れ子にすると、また具体的さの戦いが始まります。

### 色だけで伝えない

期限切れのタスクには、色のほかに「期限切れ」という文字を付けました。赤と灰色の区別が付かない人がいるからです。終わったタスクも、色を薄くするだけでなく、取り消し線を引いています。

文字と背景の明るさの差は、ふつうの大きさの文字で 4.5 対 1 以上が目安です。Chrome の開発者ツールで色を選ぶと、比が表示されます。

## 暗い表示

`light-dark(明るいときの色, 暗いときの色)` は、`color-scheme` の設定に合わせて、どちらかを選びます。色に名前を付けておいたので、部品の側は 1 行も変えずに済みました。

![広い画面では、絞り込みの欄が横に 4 つ並ぶ](../images/ch32-2.png)

![狭い画面では 2 列になる。右は、端末を暗い表示にしたとき](../images/ch32-3.png)

## Rails で配る

Propshaft は、`app/assets/` のファイルに、中身から計算した印を付けて配ります。

```html
<link rel="stylesheet" href="/assets/components-4f8a7ba6.css">
```

中身が変われば名前も変わるので、ブラウザには「1 年間、取り直さなくてよい」と伝えられます（第 5 章）。手元では何もしなくて構いません。本番では、`bin/rails assets:precompile` で前もって作ります。

Tailwind CSS のように、小さなクラスを HTML に並べていく方法もあります。どちらを選んでも、Flexbox と Grid、層と具体的さの知識は同じように要ります。先に素の CSS を書けるようになっておけば、道具はすぐに覚えられます。

## 崩れたとき

1. 開発者ツールで、おかしな要素を選ぶ。箱の大きさと余白が、色で見える
2. `flex` か `grid` の印を押し、並びの線を出す
3. 打ち消し線の付いた指定を見る。別の指定に負けている
4. 指定を 1 つずつ外し、どれが原因かを突き止める

| 症状 | よくある原因 |
| --- | --- |
| 横にスクロールできてしまう | 長い URL や画像が、入れ物より広い。`overflow-wrap: anywhere`、`max-inline-size: 100%` |
| Flexbox の中で、長い文字が縮まない | 子に `min-inline-size: 0` を付ける |
| `margin-block` が効かない | 上下の余白は、隣どうしで重なって 1 つになる。`gap` を使う |
| `height: 100%` が効かない | 親の高さが決まっていない |
| 重なりの順番が変わらない | `z-index` は、同じ組の中でしか比べられない |

## まとめ

- 勝ち負けは、層、具体的さ、順番。層を先に決め、短く書く
- 1 方向なら Flexbox、2 方向なら Grid。間は `gap`
- 狭い画面を先に作り、幅は中身に決めさせる
- 色と間隔は、名前で使う。色だけで意味を伝えない
- 困ったら、開発者ツールで箱を見る

## 演習課題

### 32-1 ★ どの色になるか

①〜⑤ は、それぞれ何色ですか。理由も答えてください。

```html
<!DOCTYPE html>
<html lang="ja">
<title>どの色になるか</title>
<style>
  @layer base, components;

  @layer components { .button { color: green; } }
  @layer base { #save { color: red; } }

  .note { color: blue; }
  p { color: gray; }
  .card .note { color: purple; }
  .card p { color: orange; }
</style>
<button id="save" class="button">① 保存</button>
<p class="note">② お知らせ</p>
<div class="card">
  <p class="note">③ お知らせ</p>
  <p>④ 本文 <a href="/">⑤ リンク</a></p>
</div>
```

### 32-2 ★ Flexbox か Grid か

どちらを使いますか。理由を一言で。

1. 記事の下に並ぶ、個数の決まっていないタグ
2. 写真の一覧
3. 入力欄のラベルを左、欄を右にそろえた、設定の画面
4. 画面の上の、左にロゴ、右にメニュー
5. 時間割

### 32-3 ★★ SwiftUI を CSS に

次の画面を、HTML と CSS で書いてください。自己紹介が長くても、ボタンを押し出してはいけません。

```swift
HStack(spacing: 12) {
    Circle().frame(width: 48, height: 48)
    VStack(alignment: .leading) {
        Text(user.name).lineLimit(1)
        Text(user.bio).lineLimit(1).font(.caption)
    }
    Spacer()
    Button("フォロー") { follow() }
}
.padding()
```

![左に丸い画像、中央に名前と省略された自己紹介、右にフォローのボタン](../images/ch32-4.png)

### 32-4 ★★ 商品の一覧

幅に合わせて列の数が変わり、説明の長さが違っても、値段の位置がそろう一覧を作ってください。画像は 4 対 3、説明は 2 行までです。`@media` は使いません。

![幅 260・420・800 ピクセルで、1 列・2 列・4 列に変わる](../images/ch32-5.png)

### 32-5 ★★ 壊してみる

自分のアプリに、次のデータを入れてください。崩れた場所を直します。

1. 空白のない、100 文字のタイトル（`aaaa…` や、長い URL）
2. 20 個のラベルが付いたタスク
3. 担当も締め切りもないタスク
4. ブラウザの文字を 200% に拡大した画面

### 32-6 ★★★ カレンダーを作り直す

演習 28-6 のカレンダーを、広いところでは 7 列の格子、狭いところでは予定のある日だけの一覧にしてください。HTML は 1 つだけです。

![広いときは月の格子、狭いときは予定のある日だけが縦に並ぶ](../images/ch32-6.png)

`@container` を使います。`<table>` と `<ol>` の、どちらで書くのがよいと思いますか。

---

[前へ：第31章 HTML](ch31-html.md) ｜ [目次](../README.md) ｜ [次へ：第33章 JavaScript](ch33-javascript.md)
