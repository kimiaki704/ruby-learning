# 第 35 章　API 設計：使う側と交わす約束

## この章のゴール

- アプリの画面から、リソースと URL を決められる
- 成功と失敗の返し方を、全部の API でそろえられる
- 一覧の続きを、抜けも重なりもなく渡せる
- 変えてよい所と、変えると古いアプリが壊れる所を見分けられる
- 版を分けずに、少しずつ変えていく手順を説明できる

## iOS の視点

アプリを作るときは、いつも API を使う側でした。次のようなことに、困った経験がありませんか。

- エラーのときだけ JSON の形が違い、デコードに失敗した
- 必ずあるはずの項目が、ときどき `null` で届いた
- 一覧の 2 ページ目に、1 ページ目と同じ行が混ざった
- サーバーが項目の名前を変え、公開済みのアプリが落ちた

この章では、それを決める側に回ります。困った経験が、そのまま設計の力になります。

Web の画面と大きく違うのは、**古い版が残り続ける**ことです。画面は、直せば全員に新しいものが届きます。アプリは、利用者が更新するまで、半年前の版が動いています。一度公開した約束は、気軽には変えられません。だから、コードより先に決めます。

## 画面を並べて、名詞を探す

テーブルの設計では、扱うものの名前から始めました（第 20 章）。API も同じです。アプリの画面を並べ、映っている**名詞**を書き出します。

![アプリの 3 つの画面と、それぞれで必要なリクエスト](../images/ch35-1.png)

名詞は、プロジェクト、タスク、コメントです。操作は、名詞に対する「見る・作る・変える・消す」に言い換えます。

| アプリですること | リクエスト | 成功したら |
| --- | --- | --- |
| プロジェクトの一覧 | `GET /api/v1/projects` | 200 |
| これからのタスクの一覧 | `GET /api/v1/projects/1/tasks?status=todo` | 200 |
| タスクを足す | `POST /api/v1/projects/1/tasks` | 201 と `Location` |
| 1 件を見る | `GET /api/v1/tasks/5` | 200 |
| 一部だけ変える | `PATCH /api/v1/tasks/5` | 200 |
| 終わりにする | `PUT /api/v1/tasks/5/completion` | 200 |
| 終わりを取り消す | `DELETE /api/v1/tasks/5/completion` | 200 |
| 消す | `DELETE /api/v1/tasks/5` | 204 |

決め方は 3 つです。

- **URL に動詞を入れない。** `/tasks/5/complete` と書きたくなったら、名詞を探します。「完了する」は、「完了を置く」。画面のルートと同じ考え方です（第 25 章）
- **入れ子は 1 段まで。** 並べるときと作るときだけ、親の下に置きます。1 件を指すなら `/tasks/5` で足ります
- **送り直されても困らないメソッドを選ぶ。** 電車の中では、返事が届く前に通信が切れます。アプリは同じリクエストをもう一度送ります。`PUT` と `DELETE` は、2 回届いても結果が同じという約束です。`POST` は 2 件できるかもしれません。その防ぎ方は、第 36 章の演習で作ります

### 画面ごとに作らない

「ホーム画面に必要なものを、1 回で全部返す API」は、便利に見えます。その代わり、画面を変えるたびに API も変わり、古い版の画面のための API が残り続けます。

まず、ものごとに作ってください。遅い画面が見つかったら、その画面のためにまとめて返す API を足します。画面の種類も開発チームも多くなったら、必要な項目を使う側が書いて頼む GraphQL も候補に入ります。サーバーどうしの通信では、型を先に決めて速くやり取りする gRPC もよく使われます。

## 返す形をそろえる

```json
{
  "id": 5,
  "title": "牛乳を買う",
  "status": "todo",
  "due_on": "2026-12-31",
  "completed_at": null,
  "assignee": { "id": 2, "name": "佐藤" },
  "labels": ["買い物"]
}
```

| 決めること | この教材の決まり | 理由 |
| --- | --- | --- |
| 名前 | `snake_case` | Ruby に合わせる。Swift は `.convertFromSnakeCase` で読める |
| 時刻 | `"2026-12-27T01:00:00Z"` | UTC で、秒まで。小数の秒は、Swift の `.iso8601` で読めないことがある |
| 日付だけ | `"2026-12-31"` | 時刻を付けると、時差で前の日になる |
| 値がないとき | `null`。項目は省かない | 「ない」のか「書き忘れ」なのかを区別できる |
| 空の並び | `[]`。`null` にしない | そのまま繰り返しに使える |
| 選択肢 | `"todo"` のような文字列 | `0` や `1` では、意味が分からない |
| 一覧 | `{ "tasks": […] }` と包む | あとから、続きの印などを足せる |

気をつけたいのは、`PATCH` での `null` です。`{"due_on": null}` は「締め切りを消す」、`{}` は「触らない」という意味になります。ところが Swift の `JSONEncoder` は、`nil` の項目を省いて送ります。消したつもりが、触らないことになります。消すときは `encodeNil(forKey:)` を使うと、説明書に書いておきましょう。

## 失敗の形をそろえる

失敗したときの JSON には、RFC 9457 という標準があります。`Content-Type` は `application/problem+json` です。

```json
{
  "type": "/problems/invalid",
  "title": "入力を確認してください",
  "status": 422,
  "errors": [
    { "field": "title", "code": "blank", "message": "タイトルを入力してください" }
  ]
}
```

- `type` は、**プログラムが見る**名前。URL の形で書きます。文を直しても、アプリの分岐は壊れません
- `title` は、**人が見る**短い説明
- `errors` は、この教材で足した項目です。標準の項目のほかに、自由に足せます

アプリが知りたいのは、「で、どうすればよいのか」です。状態コードごとに決めておきます。

| 状態コード | 意味 | アプリがすること |
| --- | --- | --- |
| 400 | 読み取れない | アプリの不具合。記録して直す |
| 401 | 誰か分からない | ログインの画面を出す |
| 403 | してはいけない | 「権限がありません」と伝える |
| 404 | ない | 一覧へ戻り、読み直す |
| 409、412 | 食い違った | 最新を取り直し、もう一度選んでもらう |
| 422 | 入力がだめ | 欄の下に `message` を出す |
| 429 | 送りすぎ | `Retry-After` の秒数だけ待つ |
| 500 番台 | サーバーの不具合 | 間を空けて、読み取りだけやり直す |

成功の 200 で `{"error": "…"}` を返す API を、見たことがあるかもしれません。避けてください。監視の仕組みも、途中のキャッシュも、状態コードを見て動いているからです。

## 一覧の続き

「21 件目から 20 件」という頼み方には、2 つの弱点があります。1 つは、後ろほど遅いこと（第 21 章）。もう 1 つは、途中で増えるとずれることです。

```ruby
# ch35/drift.rb　「何件目から」で読むと、途中で増えたときにずれる
posts = (1..6).to_a.reverse        # 新しい順。6 がいちばん新しい
page1 = posts.drop(0).take(3)
posts.unshift(7)                   # 読んでいるあいだに、新しい投稿が入った
page2 = posts.drop(3).take(3)
p page1, page2

after = page1.last                 # 「4 より前のもの」と頼む
p posts.select { |id| id < after }.take(3)
```

```text
[6, 5, 4]
[4, 3, 2]
[3, 2, 1]
```

2 ページ目に、また 4 が出てきました。無限スクロールで同じ行が 2 つ並ぶのは、これが原因です。3 行目のように「4 の続き」と頼めば、ずれません。

**動かせる図**：[一覧の続き](https://kimiaki704.github.io/ruby-learning/part07/ch35-api-design.html#ch35-paging)

そこで、続きの印を渡します。**カーソル**と呼びます。

```text
GET /api/v1/projects/1/tasks?limit=20
{ "tasks": [ … ], "next_cursor": "MjAyNi0xMi0zMS81" }

GET /api/v1/projects/1/tasks?limit=20&cursor=MjAyNi0xMi0zMS81
{ "tasks": [ … ], "next_cursor": null }
```

サーバーの中では、次の SQL になります。

```sql
SELECT * FROM tasks
WHERE project_id = 1 AND (due_on, id) > ('2026-12-31', 5)
ORDER BY due_on, id
LIMIT 21;
```

- **順番が必ず 1 通りに決まる組を使う。** 同じ締め切りのタスクは何件もあります。`due_on` だけだと、同じ日の残りを飛ばしてしまいます。最後に `id` を足してください
- **1 件多く読む。** 21 件目があれば、続きがあると分かります
- **中身を見せない約束にする。** 印は `2026-12-31/5` を Base64 で包んだものです。アプリには「そのまま送り返す」とだけ伝えます。中の形を変えても、アプリは壊れません
- **総件数は返さない。** 数えるだけで遅くなります。どうしても要るなら、「99 件以上」のように上限を決めます

弱点は、「7 ページ目」へ飛べないことです。番号で飛びたい管理画面では、件数が少ないうちは `OFFSET` でもかまいません。

## 変えてよい所、壊れる所

公開したあとの変更は、古いアプリが動き続けるかどうかで分けます。

| 変更 | 古いアプリ |
| --- | --- |
| 応答に項目を足す | 動く。知らない項目は読み飛ばす |
| 省略できる入力を足す | 動く |
| 応答の項目を消す。名前や型を変える | 壊れる |
| 応答で、`null` になることがなかった項目を `null` にする | 壊れる |
| 入力を必須にする。検証を厳しくする | 壊れる |
| 選択肢に値を足す | アプリの書き方しだい |

応答と入力で、向きが逆なことに気づいたでしょうか。**返すものは減らさない、受け取るものは厳しくしない**、と覚えてください。

最後の行は、意見が分かれます。GitHub は「壊さない変更」に数えています。けれども Swift の `enum` は、知らない値が届くとデコードに失敗します。説明書に「値は増えることがある」と書き、アプリでは「そのほか」の行き先を用意します。

### 版は、最後の手段

URL の `/v1` は、どうしても壊すときのための余地です。`/v2` を作ると、しばらく 2 つを面倒見ることになります。その前に、足すだけで済ませられないかを考えます。

たとえば `due_on` を、時刻も持てる `due_at` に変えたいときは、次のように進めます。第 26 章の、カラムの名前を変える手順と同じです。

1. `due_at` を足し、両方を返す
2. アプリを `due_at` に切り替えて公開する
3. 古い版の利用者がほとんどいなくなるのを待つ
4. `due_on` をやめる

やめる予定は、ヘッダーでも伝えられます。

```http
Deprecation: @1798729200
Sunset: Wed, 30 Jun 2027 15:00:00 GMT
```

`Deprecation` は「2027 年 1 月 1 日から、使うのは勧めない」、`Sunset` は「7 月 1 日に止める」という意味です（日本時間）。アプリの開発中だけ、このヘッダーを見つけたら警告を出すようにしておくと、見落としません。

## まとめ

- 画面から名詞を探し、操作はメソッドに任せる
- 成功も失敗も、形をそろえる。`type` はプログラム、`title` は人のため
- 続きは、`id` まで含めたカーソルで渡す
- 返すものは減らさない。受け取るものは厳しくしない
- 版を増やす前に、足して、移して、やめる

## 演習課題

### 35-1 ★ URL を決める

メソッドと URL、成功したときの状態コードを答えてください。

1. ラベルの一覧を見る
2. プロジェクトの名前を変える
3. コメントを 1 件消す
4. プロジェクトをしまう（アーカイブする）
5. 選んだ 30 件のタスクを、まとめて完了にする
6. 自分の設定を見る、変える

### 35-2 ★ 壊すのはどれか

公開済みのアプリが困るものを選び、代わりの進め方も書いてください。

1. 応答に `priority` を足す
2. `labels` を、文字列の並びから `{"id", "name"}` の並びに変える
3. タイトルの上限を、100 文字から 50 文字にする
4. `GET /tasks` の並び順を、締め切り順から新しい順に変える
5. 404 で返していたものを、403 で返す
6. 担当者のいないタスクを許し、`assignee` に `null` を返す

### 35-3 ★★ 本物を読む

[GitHub の REST API の説明書](https://docs.github.com/ja/rest)を読み、次の答えを探してください。`curl -i https://api.github.com/repos/rails/rails/issues?per_page=2` のように、実際に呼んでもかまいません。

1. 一覧の続きは、どこに書かれて届きますか
2. 版は、どうやって選びますか。古い版は、いつまで使えますか
3. 回数の制限は、どのヘッダーで分かりますか
4. この章の決まりと違う所を 2 つ見つけ、どちらが好みかを書いてください

### 35-4 ★★ 続きの印

新しい順に投稿を返す `Feed` を書いてください。データベースは使わず、配列で考えます。

```ruby
# ch35/feed_test.rb
require "minitest/autorun"
require_relative "feed"

class FeedTest < Minitest::Test
  def setup
    # 3 と 4 は、同じ時刻に投稿された
    hours = { 1 => 10, 2 => 11, 3 => 12, 4 => 12, 5 => 13 }
    @posts = hours.map { |id, hour| Post.new(id:, posted_at: Time.utc(2026, 12, 1, hour)) }
    @feed = Feed.new(@posts)
  end

  def test_新しい順に_全部を_1_回ずつ受け取れる
    assert_equal [[5, 4], [3, 2], [1]], read_all(limit: 2)
  end

  def test_同じ時刻の投稿のあいだで切れても_抜けも重なりもない
    assert_equal [[5], [4], [3], [2], [1]], read_all(limit: 1)
  end

  def test_途中で増えても_ずれない
    first = @feed.page(limit: 2)
    @posts << Post.new(id: 6, posted_at: Time.utc(2026, 12, 1, 14))
    assert_equal [3, 2], @feed.page(limit: 2, cursor: first.next_cursor).posts.map(&:id)
  end

  def test_続きの起点が消されても_動く
    first = @feed.page(limit: 2)
    @posts.delete_if { |post| post.id == 4 }
    assert_equal [3, 2], @feed.page(limit: 2, cursor: first.next_cursor).posts.map(&:id)
  end

  def test_ちょうど読み切ったら_続きはない
    assert_nil @feed.page(limit: 5).next_cursor
  end

  def test_おかしなカーソルは断る
    ["", "abc", "!!!", ["いつ,1"].pack("m0")].each do |cursor|
      assert_raises(Feed::InvalidCursor, cursor.inspect) { @feed.page(limit: 2, cursor:) }
    end
  end

  private

  def read_all(limit:)
    pages = []
    cursor = nil
    loop do
      page = @feed.page(limit:, cursor:)
      pages << page.posts.map(&:id)
      break pages unless (cursor = page.next_cursor)
    end
  end
end
```

### 35-5 ★★ 壊す変更を見つける道具

2 つの版を比べ、古いアプリを壊す変更を言葉で返してください。次の章で、本物の説明書に使います。

```ruby
# ch35/compat_test.rb　形は { "項目" => "型" } で書く。最後の ? は、応答では「null がありうる」、入力では「省略できる」
require "minitest/autorun"
require_relative "compat"

class CompatTest < Minitest::Test
  TASK = { "id" => "integer", "title" => "string", "due_on" => "string?" }.freeze

  def test_応答に項目を足しても_壊れない
    assert_empty Compat.response(TASK, TASK.merge("notes" => "string"))
  end

  def test_応答の項目が消えると_壊れる
    assert_equal ["due_on: なくなった"], Compat.response(TASK, TASK.except("due_on"))
  end

  def test_応答の型が変わると_壊れる
    assert_equal ["id: integer から string に変わった"], Compat.response(TASK, TASK.merge("id" => "string"))
  end

  def test_応答で_null_がありうるようになると_壊れる
    assert_equal ["title: null がありうるようになった"], Compat.response(TASK, TASK.merge("title" => "string?"))
  end

  def test_応答から_null_がなくなるのは_壊れない
    assert_empty Compat.response(TASK, TASK.merge("due_on" => "string"))
  end

  def test_入力では_省略できる項目を足すのは_壊れない
    assert_empty Compat.request({ "title" => "string" }, { "title" => "string", "notes" => "string?" })
  end

  def test_入力で_必須の項目が増えると_壊れる
    new = { "title" => "string", "notes" => "string" }
    assert_equal ["notes: 必須の項目が増えた"], Compat.request({ "title" => "string" }, new)
  end

  def test_入力で_省略できたものが必須になると_壊れる
    assert_equal ["notes: 省略できなくなった"], Compat.request({ "notes" => "string?" }, { "notes" => "string" })
  end

  def test_入力の項目を受け取らなくなると_壊れる
    assert_equal ["notes: なくなった"], Compat.request({ "notes" => "string?" }, {})
  end

  def test_入力で_必須だったものを省略できるようにするのは_壊れない
    assert_empty Compat.request({ "title" => "string" }, { "title" => "string?" })
  end
end
```

**使い方のまとめ**

- `"string?".end_with?("?")` → `true`：その文字で終わるか
- `[:id, :title].intersection([:title, :notes])` → `[:title]`：両方に入っているもの

### 35-6 ★★★ 会議室の予約

次のアプリの API を設計し、1 枚の説明書にまとめてください。

- 日付を選ぶと、部屋ごとに空いている時間が見える
- 時間を選んで予約する。同じ部屋の時間は重なってはいけない
- 予約の時間を変える、取り消す
- 自分の予約が、近い順に並ぶ。過去の分も、さかのぼって見られる

書くものは、リクエストの一覧、応答の例、失敗の種類（`type`）、そしてアプリがその失敗をどう見せるかです。「空いている時間」は、名詞にできるでしょうか。

---

[前へ：第7部 API と認証・認可](README.md) ｜ [目次](../README.md) ｜ [次へ：第36章 API の実装とスキーマ](ch36-api-implementation.md)
