# 第 19 章　結合と集計：表をつなぎ、数える

## この章のゴール

- `JOIN` と `LEFT JOIN` を使い分け、行が増える・減る理由を説明できる
- `GROUP BY` で集計し、`WHERE` と `HAVING` を区別できる
- 「一度も買っていない人」を、正しい方法で探せる
- ウィンドウ関数で、順位と累計を出せる
- 日本の日付で、売り上げを日ごとに集計できる

## iOS の視点

注文の一覧画面を作るとき、API を 3 回呼んだことはありませんか。注文の一覧を取り、利用者の名前を取り、商品の名前を取って、アプリの中で `Dictionary(grouping:by:)` で組み合わせる。

SQL なら、1 回の問い合わせで組み合わせた結果が返ります。データのある場所で組み合わせるほうが、運ぶ量も往復の回数も減ります。

## 表をつなぐ：JOIN

注文には `customer_id` しかありません。名前を並べて表示するには、`customers` とつなぎます。

```sql
SELECT orders.id, customers.name, orders.status
FROM orders
JOIN customers ON customers.id = orders.customer_id
ORDER BY orders.id;
```

```text
 id | name |  status
----+------+----------
  1 | 山田 | paid
  2 | 佐藤 | paid
  3 | 山田 | canceled
  4 | 鈴木 | paid
  5 | 山田 | paid
  6 | 田中 | pending
(6 rows)
```

`ON` には、つなぐ条件を書きます。表の名前が長いときは、別名を付けられます。

```sql
SELECT o.id, c.name, p.name AS product, i.quantity * i.unit_price AS amount
FROM orders o
JOIN customers c ON c.id = o.customer_id
JOIN order_items i ON i.order_id = o.id
JOIN products p ON p.id = i.product_id
WHERE o.id = 4;
```

```text
 id | name | product | amount
----+------+---------+--------
  4 | 鈴木 | りんご  |    140
  4 | 鈴木 | 食パン  |    520
  4 | 鈴木 | 卵      |    260
(3 rows)
```

`JOIN` は、条件に合う組み合わせを**すべて**並べます。注文 4 には明細が 3 行あるので、結果も 3 行になりました。行の数は、つなぐ相手の数で決まります。

### LEFT JOIN：相手がいなくても残す

![JOIN は相手のいる行だけを残し、LEFT JOIN は相手がいない左の行も NULL で埋めて残す](../images/ch19-1.png)

**動かせる図**：[JOIN](https://kimiaki704.github.io/ruby-learning/part04/ch19-joins-aggregation.html#ch19-join)

`JOIN` では、注文のない高橋さんは出てきません。`LEFT JOIN` なら、右側を `NULL` で埋めて残します。

```sql
SELECT c.name, o.id AS order_id, o.status
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id
WHERE c.id IN (4, 5);
```

```text
 name | order_id | status
------+----------+---------
 田中 |        6 | pending
 高橋 |          |
(2 rows)
```

### ON と WHERE の違い

「全員の名前と、支払い済みの注文」が欲しいとします。

```sql
SELECT c.name, o.id AS order_id
FROM customers c LEFT JOIN orders o ON o.customer_id = c.id
WHERE o.status = 'paid'
ORDER BY c.id;
```

```text
 name | order_id
------+----------
 山田 |        5
 山田 |        1
 佐藤 |        2
 鈴木 |        4
(4 rows)
```

田中さんと高橋さんが消えました。`WHERE` は、つないだ後に働きます。`status` が `NULL` の行は真にならないので、落ちてしまいます。条件は `ON` に書きます。

```sql
SELECT c.name, o.id AS order_id
FROM customers c LEFT JOIN orders o ON o.customer_id = c.id AND o.status = 'paid'
ORDER BY c.id;
```

```text
 name | order_id
------+----------
 山田 |        1
 山田 |        5
 佐藤 |        2
 鈴木 |        4
 田中 |
 高橋 |
(6 rows)
```

## まとめて数える：GROUP BY

```sql
SELECT c.name, count(*) AS orders, min(o.ordered_at)::date AS first_order
FROM orders o
JOIN customers c ON c.id = o.customer_id
GROUP BY c.id
ORDER BY orders DESC, c.id;
```

```text
 name | orders | first_order
------+--------+-------------
 山田 |      3 | 2026-04-01
 佐藤 |      1 | 2026-04-01
 鈴木 |      1 | 2026-04-04
 田中 |      1 | 2026-04-06
(4 rows)
```

`GROUP BY` は、同じ値の行を 1 行にまとめます。まとめたあとに書けるのは、まとめる基準の列と、集計関数だけです。`o.status` をそのまま書くと、「どの行の値か決められない」というエラーになります。

| 関数 | 意味 |
| --- | --- |
| `count(*)` | 行の数 |
| `sum(x)`、`avg(x)` | 合計、平均。`NULL` は飛ばす |
| `min(x)`、`max(x)` | 最小、最大 |
| `string_agg(x, '、')` | 文字列をつなぐ |

### WHERE と HAVING

`WHERE` はまとめる前の行を、`HAVING` はまとめた後のグループを絞ります。

```sql
SELECT p.category, sum(i.quantity * i.unit_price) AS sales
FROM order_items i
JOIN products p ON p.id = i.product_id
JOIN orders o ON o.id = i.order_id
WHERE o.status = 'paid'
GROUP BY p.category
HAVING sum(i.quantity * i.unit_price) >= 300
ORDER BY sales DESC;
```

```text
 category | sales
----------+-------
 飲み物   |  1140
 パン     |   780
 果物     |   440
(3 rows)
```

### 条件ごとに分けて数える

```sql
SELECT count(*) AS total,
       count(*) FILTER (WHERE status = 'paid') AS paid,
       count(*) FILTER (WHERE status = 'canceled') AS canceled
FROM orders;
```

```text
 total | paid | canceled
-------+------+----------
     6 |    4 |        1
(1 row)
```

### 罠：つなぐと、合計が増える

「注文の数と、売り上げの合計」を、いっぺんに出そうとします。

```sql
SELECT count(*) AS wrong_orders, count(DISTINCT o.id) AS orders, sum(i.quantity * i.unit_price) AS sales
FROM orders o JOIN order_items i ON i.order_id = o.id
WHERE o.status = 'paid';
```

```text
 wrong_orders | orders | sales
--------------+--------+-------
            8 |      4 |  2620
(1 row)
```

支払い済みの注文は 4 件なのに、`count(*)` は明細の行数を数えています。注文の側にある金額（送料など）を `sum` すると、明細の数だけ重複します。合計がおかしいときは、集計を外して行を眺め、同じ注文が何度も出ていないかを見てください。

## 問い合わせの中の問い合わせ

### あるか、ないか：EXISTS

「一度も注文していない人」を探します。

```sql
SELECT c.name
FROM customers c
WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.id);
```

```text
 name
------
 高橋
(1 row)
```

`EXISTS` は、中の問い合わせが 1 行でも見つければ真です。`NOT IN` と違い、`NULL` の罠がありません。

### 名前を付けて段階に分ける：WITH

長い SQL は、`WITH` で部品に分けると読みやすくなります。Swift で途中の結果を定数に入れるのと同じです。

```sql
WITH order_totals AS (
  SELECT order_id, sum(quantity * unit_price) AS total
  FROM order_items
  GROUP BY order_id
)
SELECT o.id, c.name, t.total
FROM order_totals t
JOIN orders o ON o.id = t.order_id
JOIN customers c ON c.id = o.customer_id
WHERE t.total > (SELECT avg(total) FROM order_totals)
ORDER BY t.total DESC;
```

```text
 id | name | total
----+------+-------
  3 | 山田 |  1800
  4 | 鈴木 |   920
(2 rows)
```

先に注文ごとに 1 行へまとめてからつないでいるので、重複の罠も起きません。

## 行を残したまま集計する：ウィンドウ関数

`GROUP BY` は行をまとめてしまいます。「各注文と、その人の何回目の注文か」のように、行を残したまま計算したいときは、ウィンドウ関数を使います。

![GROUP BY は同じ人の行を 1 行にまとめ、ウィンドウ関数は行を残したまま番号や累計を付ける](../images/ch19-2.png)

```sql
WITH totals AS (
  SELECT o.id, o.customer_id, o.ordered_at, sum(i.quantity * i.unit_price) AS total
  FROM orders o JOIN order_items i ON i.order_id = o.id
  WHERE o.status = 'paid'
  GROUP BY o.id
)
SELECT customer_id, id AS order_id, total,
       row_number() OVER (PARTITION BY customer_id ORDER BY ordered_at) AS nth,
       sum(total) OVER (ORDER BY ordered_at) AS running_total,
       total - lag(total) OVER (PARTITION BY customer_id ORDER BY ordered_at) AS diff
FROM totals
ORDER BY ordered_at;
```

```text
 customer_id | order_id | total | nth | running_total | diff
-------------+----------+-------+-----+---------------+------
           1 |        1 |   520 |   1 |           520 |
           2 |        2 |   480 |   1 |          1000 |
           3 |        4 |   920 |   1 |          1920 |
           1 |        5 |   700 |   2 |          2620 |  180
(4 rows)
```

- `PARTITION BY` は、計算の範囲を分ける。`GROUP BY` に似ているが、行は減らない
- `ORDER BY` は、範囲の中での順番
- `row_number()` は番号、`sum() OVER` は累計、`lag()` は 1 つ前の行の値

## 日ごとに集計する

「4 月 1 日の売り上げ」は、どの国の 4 月 1 日でしょうか（第 12 章）。`ordered_at` は瞬間を表す型なので、集計の前に地域を決めます。

```sql
SELECT (ordered_at AT TIME ZONE 'Asia/Tokyo')::date AS day, count(*)
FROM orders
WHERE ordered_at >= '2026-04-01 00:00+09' AND ordered_at < '2026-04-08 00:00+09'
GROUP BY day
ORDER BY day;
```

```text
    day     | count
------------+-------
 2026-04-01 |     2
 2026-04-03 |     1
 2026-04-04 |     1
 2026-04-06 |     2
(4 rows)
```

注文のない日が抜けています。グラフにするなら、日付の一覧を先に作り、`LEFT JOIN` します。

```sql
SELECT d::date AS day, count(o.id) AS orders
FROM generate_series('2026-04-01'::date, '2026-04-07', interval '1 day') AS d
LEFT JOIN orders o ON (o.ordered_at AT TIME ZONE 'Asia/Tokyo')::date = d::date
GROUP BY d
ORDER BY d;
```

```text
    day     | orders
------------+--------
 2026-04-01 |      2
 2026-04-02 |      0
 2026-04-03 |      1
 2026-04-04 |      1
 2026-04-05 |      0
 2026-04-06 |      2
 2026-04-07 |      0
(7 rows)
```

期間は「始まりを含み、終わりを含まない」形で書くと、つなぎ目で重なりも抜けも起きません。

## まとめ

- `JOIN` は、条件に合う組み合わせをすべて並べる。行の数は変わる
- 相手がいなくても残すなら `LEFT JOIN`。相手への条件は `ON` に書く
- `WHERE` はまとめる前、`HAVING` はまとめた後
- 「ない」を探すなら `NOT EXISTS`
- 行を残したまま順位や累計を付けるなら、ウィンドウ関数
- 日ごとの集計は、地域を決めてから日付にする

## 演習課題

### 19-1 ★ 行の数を予想する

`shop` のデータで、それぞれ何行返りますか。

```sql
SELECT * FROM customers c JOIN orders o ON o.customer_id = c.id;
SELECT * FROM customers c LEFT JOIN orders o ON o.customer_id = c.id;
SELECT * FROM products p LEFT JOIN order_items i ON i.product_id = p.id;
SELECT * FROM customers, products;
SELECT customer_id FROM orders GROUP BY customer_id;
```

### 19-2 ★ エラーを直す

次の SQL は、どれも失敗するか、期待と違う結果になります。理由を説明し、直してください。

```sql
-- ① 種類ごとの、いちばん高い値段と、その商品の名前
SELECT category, max(price), name FROM products GROUP BY category;

-- ② 2 回以上注文した人
SELECT customer_id, count(*) FROM orders WHERE count(*) >= 2 GROUP BY customer_id;

-- ③ 商品ごとの売れた数。売れていない商品は 0 にしたい
SELECT p.name, count(*) FROM products p LEFT JOIN order_items i ON i.product_id = p.id GROUP BY p.id;
```

### 19-3 ★★ 報告書を作る

取り消した注文を除いて、次を 1 つずつの SQL で出してください。答えの表も載せます。

1. 商品ごとの、売れた個数と売り上げ。売れていない商品も 0 で出す
2. 都道府県ごとの、利用者の数と売り上げ。分からない人は「不明」にまとめる
3. 一度も注文されたことのない商品
4. 注文ごとの明細を「りんご×2、牛乳×1」のような文字列にしたもの

```text
   name   | quantity | sales
----------+----------+-------
 みかん   |       10 |   800
 食パン   |        3 |   780
 牛乳     |        3 |   660
 コーヒー |        1 |   480
 りんご   |        3 |   440
 卵       |        1 |   260
 花束     |        0 |     0
(7 rows)

 prefecture | customers | sales
------------+-----------+-------
 東京       |         2 |  2140
 不明       |         1 |   800
 大阪       |         1 |   480
 北海道     |         1 |     0
(4 rows)

 name
------
 花束
(1 row)

 id |          items
----+--------------------------
  1 | りんご×2、牛乳×1
  2 | コーヒー×1
  4 | りんご×1、食パン×2、卵×1
  5 | 牛乳×2、食パン×1
  6 | みかん×10
(5 rows)
```

### 19-4 ★★ 種類ごとの上位

種類ごとに、値段の高い順で 1 位の商品だけを出してください。種類が空のものは「その他」とします。同じ値段が並んだときは、両方を出します。

`row_number`、`rank`、`dense_rank` の違いを調べ、どれを使うべきかも書いてください。

### 19-5 ★★ 日ごとの売り上げと累計

4 月 1 日から 7 日まで、日本時間の日ごとに、支払い済みの売り上げと、その日までの累計を出してください。売り上げのない日は 0 です。

```text
    day     | sales | running_total
------------+-------+---------------
 2026-04-01 |  1000 |          1000
 2026-04-02 |     0 |          1000
 2026-04-03 |     0 |          1000
 2026-04-04 |   920 |          1920
 2026-04-05 |     0 |          1920
 2026-04-06 |   700 |          2620
 2026-04-07 |     0 |          2620
(7 rows)
```

### 19-6 ★★★ 結合を自作する

データベースが `JOIN` を実行する方法は、1 つではありません。Ruby で 2 通りを書き、速さを比べてください。

- **入れ子ループ**：左の 1 行ごとに、右を全部調べる
- **ハッシュ結合**：右を先に Hash にし、左の 1 行ごとに引く

```ruby
# ch19/joins_test.rb
require "minitest/autorun"
require_relative "joins"

class JoinsTest < Minitest::Test
  CUSTOMERS = [{ id: 1, name: "山田" }, { id: 2, name: "佐藤" }, { id: 3, name: "高橋" }].freeze
  ORDERS = [{ order_id: 10, customer_id: 1 }, { order_id: 11, customer_id: 1 },
            { order_id: 12, customer_id: 2 }, { order_id: 13, customer_id: nil }].freeze

  %i[nested_loop hash].each do |method|
    define_method("test_#{method}_合う組み合わせをすべて返す") do
      rows = Joins.public_send(method, CUSTOMERS, ORDERS, on: %i[id customer_id])
      assert_equal [["山田", 10], ["山田", 11], ["佐藤", 12]], rows.map { |row| row.values_at(:name, :order_id) }
    end

    define_method("test_#{method}_左を残す") do
      rows = Joins.public_send(method, CUSTOMERS, ORDERS, on: %i[id customer_id], left: true)
      assert_equal({ id: 3, name: "高橋", order_id: nil, customer_id: nil }, rows.last)
      assert_equal 4, rows.size
    end
  end

  def test_nilどうしはつながらない
    rows = Joins.hash([{ id: nil, name: "?" }], ORDERS, on: %i[id customer_id])
    assert_empty rows
  end
end
```

第 21 章で、データベースがどちらを選んだかを見ます。

---

[前へ：第18章 リレーショナルモデルと SQL](ch18-relational-sql.md) ｜ [目次](../README.md) ｜ [次へ：第20章 テーブル設計](ch20-table-design.md)
