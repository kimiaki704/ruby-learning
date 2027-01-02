# 第 18 章　リレーショナルモデルと SQL：欲しいデータを言葉で頼む

## この章のゴール

- データベースを起動し、`psql` で中身を調べられる
- 表・行・列・主キーを、自分のアプリの例で説明できる
- `SELECT` で、絞り込み・並べ替え・件数の制限ができる
- `NULL` の罠を 3 つ挙げ、避けられる
- `UPDATE` と `DELETE` を、間違えても戻せる手順で実行できる

## iOS の視点

SwiftData や Core Data の下では、SQLite というデータベースが動いています。アプリの中の 1 つのファイルを、1 人が使う形です。

サーバーのデータベースは、別のプログラムです。TCP の 5432 番ポートで待ち受け、大勢から同時に来る問い合わせに答えます。Rails から見たデータベースは、アプリから見た API サーバーと同じ立場です。第 1 部で学んだことは、ここでも全部当てはまります。

頼み方も違います。Swift では、配列を手に入れてから `filter` や `sorted` を呼びました。SQL では、欲しい結果を 1 つの文で伝えます。どう探すかは、データベースが考えます。

## なぜデータベースを使うのか

第 3 部のメモ帳は、JSON ファイルに保存しました。件数が増えると、次のことに困ります。

| 困ること | ファイル | データベース |
| --- | --- | --- |
| 1 件だけ欲しい | 全部読む | 索引を使い、その行だけ読む（第 21 章） |
| 大勢が同時に書く | 1 人ずつ | 違う行なら同時に書ける（第 22 章） |
| おかしな値が入る | 書いたコード次第 | 制約で断る（第 20 章） |
| 途中で電源が落ちる | 自分で工夫する | 途中の状態は残らない（第 22 章） |

表と表の関係で組み立てるものを、**リレーショナルデータベース**と呼びます。PostgreSQL も MySQL も、端末の中の SQLite も、この仲間です。

そうでないものは、まとめて **NoSQL** と呼ばれます。決まったキーで引くだけの、とても多い読み書きに向きます。そのかわり、あとから別の切り口で探したり、つないだりするのは苦手です。迷ったら、リレーショナルデータベースから始めてください。

## 準備

この教材では PostgreSQL 18 を使います。2026 年 11 月に 19 が出ましたが、周りの道具がそろうまで、1 つ前の版が無難です。

```bash
brew install postgresql@18
brew services start postgresql@18
echo 'export PATH="$(brew --prefix)/opt/postgresql@18/bin:$PATH"' >> "${ZDOTDIR:-$HOME}/.zshrc"
```

新しいターミナルを開き、練習用のデータベースを作ります。

```bash
createdb shop
psql shop
```

`shop=#` と表示されたら、接続できています。

### psql の使い方

| 入力 | すること |
| --- | --- |
| `SELECT … ;` | SQL を実行する。最後の `;` までが 1 つの文 |
| `\dt` | 表の一覧 |
| `\d products` | 表の列と索引 |
| `\x` | 横に長い行を、縦に並べる（もう一度で戻る） |
| `\timing` | かかった時間を表示する |
| `\i ch18/shop.sql` | ファイルの SQL を実行する |
| `\q` | 終わる |

`;` を忘れると、`shop-#` に変わって続きを待ちます。慌てずに `;` を打ってください。

### 練習用のデータ

小さな通販のデータを用意しました。何度実行しても、最初の状態に戻ります。

```sql
-- ch18/shop.sql
-- 小さな通販のデータ。実行するたびに、最初の状態に戻る
DROP TABLE IF EXISTS order_items, orders, products, customers;

CREATE TABLE customers (
  id         bigint PRIMARY KEY,
  name       text NOT NULL,
  prefecture text,
  joined_on  date NOT NULL
);

CREATE TABLE products (
  id       bigint PRIMARY KEY,
  name     text NOT NULL,
  category text,
  price    integer NOT NULL
);

CREATE TABLE orders (
  id          bigint PRIMARY KEY,
  customer_id bigint NOT NULL REFERENCES customers (id),
  status      text NOT NULL,
  ordered_at  timestamptz NOT NULL
);

CREATE TABLE order_items (
  order_id   bigint NOT NULL REFERENCES orders (id),
  product_id bigint NOT NULL REFERENCES products (id),
  quantity   integer NOT NULL,
  unit_price integer NOT NULL,
  PRIMARY KEY (order_id, product_id)
);

INSERT INTO customers VALUES
  (1, '山田', '東京', '2026-01-10'),
  (2, '佐藤', '大阪', '2026-02-03'),
  (3, '鈴木', '東京', '2026-02-20'),
  (4, '田中', NULL,   '2026-03-01'),
  (5, '高橋', '北海道', '2026-03-15');

INSERT INTO products VALUES
  (1, 'りんご', '果物', 150),
  (2, 'みかん', '果物', 80),
  (3, '牛乳', '飲み物', 220),
  (4, 'コーヒー', '飲み物', 480),
  (5, '食パン', 'パン', 260),
  (6, '卵', NULL, 260),
  (7, '花束', NULL, 1800);

INSERT INTO orders VALUES
  (1, 1, 'paid',     '2026-04-01 09:30+09'),
  (2, 2, 'paid',     '2026-04-01 23:50+09'),
  (3, 1, 'canceled', '2026-04-03 12:00+09'),
  (4, 3, 'paid',     '2026-04-04 08:15+09'),
  (5, 1, 'paid',     '2026-04-06 19:00+09'),
  (6, 4, 'pending',  '2026-04-06 20:30+09');

INSERT INTO order_items VALUES
  (1, 1, 2, 150), (1, 3, 1, 220),
  (2, 4, 1, 480),
  (3, 7, 1, 1800),
  (4, 1, 1, 140), (4, 5, 2, 260), (4, 6, 1, 260),
  (5, 3, 2, 220), (5, 5, 1, 260),
  (6, 2, 10, 80);
```

```bash
psql shop -f ch18/shop.sql
```

## 表・行・列・主キー

```sql
SELECT * FROM products;
```

```text
 id |   name   | category | price
----+----------+----------+-------
  1 | りんご   | 果物     |   150
  2 | みかん   | 果物     |    80
  3 | 牛乳     | 飲み物   |   220
  4 | コーヒー | 飲み物   |   480
  5 | 食パン   | パン     |   260
  6 | 卵       |          |   260
  7 | 花束     |          |  1800
(7 rows)
```

- **表（テーブル）** は、同じ種類のものの集まり。Swift の `[Product]` にあたる
- **行** は 1 件。`Product` のインスタンス 1 つ
- **列** は項目。どの行も同じ列を持ち、型が決まっている
- **主キー** は、行を 1 つに決める列。重複も空も許されない

表と表は、主キーの値でつながります。注文の `customer_id` が 1 なら、`id` が 1 の利用者の注文です。Swift のようにオブジェクトへの参照を持つのではなく、値だけを持ちます。

行には順番がありません。上の結果が `id` の順に見えるのは、たまたまです。順番が必要なら、必ず `ORDER BY` を書きます。

## SELECT の基本

```sql
SELECT name, price
FROM products
WHERE price >= 200
ORDER BY price DESC, name
LIMIT 3;
```

```text
   name   | price
----------+-------
 花束     |  1800
 コーヒー |   480
 卵       |   260
(3 rows)
```

| 書き方 | 意味 | Swift なら |
| --- | --- | --- |
| `SELECT name, price` | 欲しい列 | `map { ($0.name, $0.price) }` |
| `WHERE price >= 200` | 行を絞る | `filter { $0.price >= 200 }` |
| `ORDER BY price DESC, name` | 高い順。同じ値段なら名前の順 | `sorted(by:)` |
| `LIMIT 3` | 先頭の 3 件 | `prefix(3)` |

`*` は全部の列という意味です。調べるときは便利ですが、アプリのコードでは欲しい列を書きます。列が増えたときに、使わないデータまで運ばないためです。

### 条件の書き方

| 条件 | 例 |
| --- | --- |
| 等しい・等しくない | `category = '果物'`、`category <> '果物'` |
| 範囲 | `price BETWEEN 100 AND 300`（両端を含む） |
| どれか | `id IN (1, 3, 5)` |
| 文字の一部 | `name LIKE '%コー%'`（`%` は何文字でも） |
| 組み合わせ | `price < 300 AND (category = 'パン' OR category = '果物')` |

文字列は**一重引用符**で囲みます。二重引用符は、列や表の名前を囲む記号です。`WHERE name = "卵"` と書くと、「卵という列がない」というエラーになります。

### 実行される順番

SQL は、書いた順番には実行されません。

![SQL は FROM、WHERE、GROUP BY、HAVING、SELECT、ORDER BY、LIMIT の順に処理される](../images/ch18-1.png)

**動かせる図**：[SQL の処理の順番](https://kimiaki704.github.io/ruby-learning/part04/ch18-relational-sql.html#ch18-order)

`SELECT` で付けた別名を `WHERE` で使えないのは、この順番のためです。`ORDER BY` は `SELECT` より後なので、別名を使えます。

```sql
SELECT name, price * 110 / 100 AS with_tax FROM products WHERE with_tax > 500;
```

```text
ERROR:  column "with_tax" does not exist
LINE 1: ...price * 110 / 100 AS with_tax FROM products WHERE with_tax >...
                                                             ^
```

```sql
SELECT name, price * 110 / 100 AS with_tax FROM products ORDER BY with_tax DESC LIMIT 2;
```

```text
   name   | with_tax
----------+----------
 花束     |     1980
 コーヒー |      528
(2 rows)
```

## NULL：値が分からない

卵と花束の `category` は空でした。空文字列ではなく、`NULL` です。Swift の `nil` に似ていますが、比べたときの動きが違います。

`NULL` は「分からない」という意味です。分からないものと比べた結果も、分かりません。

```sql
SELECT NULL = NULL AS a, NULL <> 1 AS b, 1 + NULL AS c, NULL IS NULL AS d;
```

```text
 a | b | c | d
---+---+---+---
   |   |   | t
(1 row)
```

`a`・`b`・`c` は、どれも `NULL` です。`t` は真を表します。そして `WHERE` は、**真になった行だけ**を残します。分からない行は落ちます。

### 3 つの罠

**1. 「果物ではない」で、空の行が消える**

```sql
SELECT name, category FROM products WHERE category <> '果物';
```

```text
   name   | category
----------+----------
 牛乳     | 飲み物
 コーヒー | 飲み物
 食パン   | パン
(3 rows)
```

卵と花束がありません。空も含めたいときは、`IS DISTINCT FROM` を使います。

```sql
SELECT name, category FROM products WHERE category IS DISTINCT FROM '果物';
```

```text
   name   | category
----------+----------
 牛乳     | 飲み物
 コーヒー | 飲み物
 食パン   | パン
 卵       |
 花束     |
(5 rows)
```

**2. `NOT IN` の一覧に `NULL` があると、1 件も返らない**

```sql
SELECT name FROM customers WHERE prefecture NOT IN ('東京', NULL);
```

```text
 name
------
(0 rows)
```

「NULL と違うか」が分からないので、どの行も真になりません。一覧を別の表から作るときに、よく起きます。第 19 章の `NOT EXISTS` を使えば避けられます。

**3. `count(列)` は、空の行を数えない**

```sql
SELECT count(*) AS all_rows, count(category) AS has_category, count(DISTINCT category) AS kinds
FROM products;
```

```text
 all_rows | has_category | kinds
----------+--------------+-------
        7 |            5 |     3
(1 row)
```

### 表示するときに置き換える

```sql
SELECT name, coalesce(prefecture, '不明') AS prefecture FROM customers WHERE prefecture IS NULL;
```

```text
 name | prefecture
------+------------
 田中 | 不明
(1 row)
```

`coalesce` は、左から見て最初の `NULL` でない値を返します。Swift の `??` です。

## データを変える

```sql
INSERT INTO products (id, name, category, price) VALUES (8, 'バター', '乳製品', 420);
UPDATE products SET price = 270 WHERE id = 6;
DELETE FROM products WHERE id = 8;
```

```text
INSERT 0 1
UPDATE 1
DELETE 1
```

`UPDATE 1` の数字は、変わった行の数です。`WHERE` を忘れると、**全部の行**が変わります。確認の画面は出ません。

### 事故を防ぐ手順

本番のデータを手で直すときは、必ず次の順番で行います。

1. `BEGIN;` で始める。`COMMIT;` するまで、ほかの人には見えず、取り消せる
2. 同じ `WHERE` で `SELECT count(*)` を実行し、件数が思ったとおりかを見る
3. `UPDATE` を実行し、`UPDATE 1` の数字が 2 と同じかを見る
4. 合っていれば `COMMIT;`、違っていれば `ROLLBACK;`

```sql
SELECT count(*) FROM products WHERE category = 'パン';
UPDATE products SET price = price + 10 WHERE category = 'パン'
RETURNING name, old.price AS before, new.price AS after;
```

```text
 count
-------
     1
(1 row)

  name  | before | after
--------+--------+-------
 食パン |    260 |   270
(1 row)

UPDATE 1
```

`RETURNING` を付けると、変わった行をその場で返してくれます。`old` と `new` で前後を並べられるのは、PostgreSQL 18 からです。

そもそも、本番のデータを手で直すこと自体を減らすべきです。手順をコードにし、テストし、誰かに見てもらってから実行します。

## まとめ

- データベースは、ポートで待つ別のプログラム。SQL で欲しい結果を頼む
- 行に順番はない。必要なら `ORDER BY` を書く
- 実行は `FROM`、`WHERE`、`SELECT`、`ORDER BY`、`LIMIT` の順
- `NULL` は「分からない」。`=` では見つからず、`WHERE` で落ちる
- 書き換えは `BEGIN` で始め、件数を確かめてから `COMMIT` する

## 演習課題

### 18-1 ★ 結果を予想する

`shop` のデータで、それぞれ何件返りますか。予想してから実行してください。

```sql
SELECT * FROM products WHERE price > 260;
SELECT * FROM products WHERE category = NULL;
SELECT * FROM products WHERE NOT (category = 'パン');
SELECT * FROM customers WHERE prefecture = '東京' OR prefecture <> '東京';
SELECT DISTINCT prefecture FROM customers;
```

### 18-2 ★ 日本語から SQL へ

1. 200 円台の商品を、安い順に
2. 名前に「ん」を含む商品の名前
3. 2026 年 2 月に登録した利用者
4. 都道府県が分からない利用者の数
5. いちばん高い商品の名前と値段
6. 種類が果物かパンで、200 円以下の商品

### 18-3 ★★ Swift から SQL へ

次の処理を、1 つの SQL にしてください。`products` と同じ列を持つとします。

```swift
let result = products
    .filter { ($0.category ?? "その他") != "飲み物" }
    .sorted { ($0.price, $0.id) < ($1.price, $1.id) }
    .dropFirst(2)
    .prefix(3)
    .map { "\($0.name)（\($0.category ?? "その他")）" }
```

100 万件の商品があるとき、アプリに全部持ってくる場合と、SQL に任せる場合の違いも書いてください。

### 18-4 ★★ 安全に直す

「みかんの種類が『果物』ではなく『柑橘』だった。直してほしい」と頼まれました。

1. 本文の手順どおりに直し、実行した SQL をすべて `ch18/fix.sql` に残してください
2. 手順の途中で `ROLLBACK` し、元に戻ることを確かめてください
3. ターミナルを 2 つ開き、片方で `COMMIT` する前に、もう片方で `SELECT` してください。何が見えますか

### 18-5 ★★ 続きを読み込む

1 ページに 2 件ずつ、値段の安い順に商品を並べます。

1. `LIMIT` と `OFFSET` で、2 ページ目を取り出してください
2. 1 ページ目を見ている間に、90 円の商品が追加されました。2 ページ目はどうなりますか
3. 「前のページの最後の値段と `id`」を使って、続きを取り出す SQL を書いてください。2 の問題は起きますか

ヒント：`(price, id) > (150, 1)` のように、組で比べられます。

### 18-6 ★★★ 小さな問い合わせ係を作る

データベースが中でしていることを、Ruby の配列でまねします。`NULL` にあたるのは `nil` です。

```ruby
# ch18/mini_table_test.rb
require "minitest/autorun"
require_relative "mini_table"

class MiniTableTest < Minitest::Test
  ROWS = [
    { id: 1, name: "りんご", category: "果物", price: 150 },
    { id: 2, name: "みかん", category: "果物", price: 80 },
    { id: 3, name: "牛乳", category: "飲み物", price: 220 },
    { id: 4, name: "卵", category: nil, price: 260 }
  ].freeze

  def setup
    @products = MiniTable.new(ROWS)
  end

  def names(query) = query.to_a.map { |row| row[:name] }

  def test_条件を重ねる
    assert_equal %w[りんご], names(@products.where(:category, "=", "果物").where(:price, ">", 100))
  end

  def test_nilとの比較は真にならない
    assert_equal %w[牛乳], names(@products.where(:category, "<>", "果物"))
    assert_empty names(@products.where(:category, "=", nil))
    assert_equal %w[卵], names(@products.where_null(:category))
  end

  def test_書いた順番によらずSQLの順で処理する
    query = @products.limit(1).select(:name).order(:price, :desc).where(:price, "<", 250)
    assert_equal [{ name: "牛乳" }], query.to_a
  end

  def test_nilは昇順の最後に並ぶ
    assert_equal ["果物", "果物", "飲み物", nil], @products.order(:category).to_a.map { |row| row[:category] }
  end

  def test_もとの問い合わせは変わらない
    fruits = @products.where(:category, "=", "果物")
    fruits.where(:price, ">", 100)
    assert_equal 2, fruits.to_a.size
  end

  def test_知らない列や記号は例外にする
    assert_raises(ArgumentError) { @products.where(:color, "=", "赤").to_a }
    assert_raises(ArgumentError) { @products.where(:price, "=>", 1) }
  end
end
```

`where` を 2 回つなげる、`where` の前に `limit` を書く、といった使い方でも、SQL と同じ順番で処理してください。

**使い方のまとめ**

- `{ id: 1, name: "山田", age: 30 }.slice(:id, :name)` → `{id: 1, name: "山田"}`：選んだ項目だけの、新しい Hash

---

[前へ：第4部 データベース](README.md) ｜ [目次](../README.md) ｜ [次へ：第19章 結合と集計](ch19-joins-aggregation.md)
