# 第 21 章　インデックスと実行計画：遅い理由を見る

## この章のゴール

- 索引があると速い理由を、B-tree の図で説明できる
- `EXPLAIN ANALYZE` を読み、時間のかかっている場所を指させる
- 複合インデックスの列の順番を決められる
- 索引が使われない書き方を見つけ、直せる
- 索引を増やすことの代償を説明できる

## iOS の視点

一覧画面のスクロールがカクつくとき、勘で直すのではなく、まず Instruments を開くはずです。どのメソッドに時間がかかっているかを見てから、手を入れます。

データベースの Instruments が `EXPLAIN ANALYZE` です。SQL は「何が欲しいか」しか書かないので、どう探したかは、聞かないと分かりません。

## 準備：100 万件のデータ

数件のデータでは、何をしても速く終わります。遅さを体験できる量を作ります。1 分ほどかかり、ディスクを 300 MB ほど使います。

```sql
-- ch21/seed.sql
-- 利用者 5 万人、商品 1,000 種類、注文 100 万件、明細 約 200 万件を作る
\i ch20/schema.sql
SELECT setseed(0.42);                                -- 毎回同じ乱数にする

INSERT INTO customers (name, email, created_at)
SELECT 'user' || n, 'user' || n || '@example.com', '2025-01-01+09'::timestamptz + n * interval '15 minutes'
FROM generate_series(1, 50000) AS n;

INSERT INTO products (name, price, stock)
SELECT 'product' || n, 100 + (random() * 9900)::integer, 1000
FROM generate_series(1, 1000) AS n;

INSERT INTO orders (customer_id, status, ordered_at)
SELECT 1 + floor(random() * 50000)::bigint,
       CASE WHEN n % 100 = 0 THEN 'pending' WHEN n % 25 = 0 THEN 'canceled' ELSE 'paid' END,
       '2025-01-01+09'::timestamptz + n * interval '1 minute'
FROM generate_series(1, 1000000) AS n;

INSERT INTO order_items (order_id, product_id, quantity, unit_price)
SELECT o.id, p.id, 1 + (o.id + k) % 3, p.price
FROM orders o
CROSS JOIN generate_series(0, 1) AS k
JOIN products p ON p.id = 1 + (o.id * 7 + k * 499) % 1000;

DROP INDEX orders_customer_id_idx;  -- 練習のために、いったん外す
VACUUM ANALYZE;                                      -- 統計を取り直す
```

```bash
createdb shop_big
psql shop_big -f ch21/seed.sql
```

計画を読みやすくするため、並列実行と JIT を止めておきます。

```sql
ALTER DATABASE shop_big SET max_parallel_workers_per_gather = 0;
ALTER DATABASE shop_big SET jit = off;
```

## 索引がないとき

利用者 123 さんの注文を探します。`EXPLAIN ANALYZE` を付けると、実際に実行し、かかった時間と方法を表示します。

```sql
EXPLAIN ANALYZE SELECT * FROM orders WHERE customer_id = 123;
```

```text
Seq Scan on orders  (cost=0.00..19908.00 rows=21 width=29) (actual time=6.792..33.689 rows=17.00 loops=1)
  Filter: (customer_id = 123)
  Rows Removed by Filter: 999983
  Buffers: shared hit=6666 read=742
Planning:
  Buffers: shared hit=71
Planning Time: 0.265 ms
Execution Time: 33.726 ms
```

| 読むところ | 意味 |
| --- | --- |
| `Seq Scan on orders` | 表を先頭から最後まで読んだ |
| `rows=21` と `rows=17.00` | 予想は 21 行、実際は 17 行 |
| `Rows Removed by Filter: 999983` | 読んだのに捨てた行。これが多いほど、無駄が多い |
| `Buffers` | 読んだ量。1 つが 8 KB |
| `Execution Time` | かかった時間 |

17 行のために、100 万行を読みました。

## 索引を作る

```sql
CREATE INDEX orders_customer_id_idx ON orders (customer_id);
```

```sql
EXPLAIN ANALYZE SELECT * FROM orders WHERE customer_id = 123;
```

```text
Bitmap Heap Scan on orders  (cost=4.59..85.50 rows=21 width=29) (actual time=0.235..0.319 rows=17.00 loops=1)
  Recheck Cond: (customer_id = 123)
  Heap Blocks: exact=17
  Buffers: shared hit=20 read=3
  ->  Bitmap Index Scan on orders_customer_id_idx  (cost=0.00..4.58 rows=21 width=0) (actual time=0.215..0.216 rows=17.00 loops=1)
        Index Cond: (customer_id = 123)
        Index Searches: 1
        Buffers: shared hit=3 read=3
Planning:
  Buffers: shared hit=85 read=1
Planning Time: 0.374 ms
Execution Time: 0.357 ms
```

100 倍ほど、速くなりました。読んだ量も、7,000 ブロック以上から 20 あまりに減っています。

索引は、本の巻末の索引と同じです。値の順に並んだ一覧が別に作られ、どのページにあるかが書いてあります。並んでいるので、全部を見なくても見つかります。

![根から枝、葉へと 3 段たどるだけで、100 万件の中から目的の値の場所が分かる](../images/ch21-1.png)

**動かせる図**：[索引のたどり方](https://kimiaki704.github.io/ruby-learning/part04/ch21-indexes.html#ch21-btree)

PostgreSQL の索引は、B-tree という木の形をしています。1 つの箱に数百の値が入るので、100 万件でも 3 段、1 億件でも 4 段ほどで目的の場所に着きます。

### 計画の読み方

計画は、**内側（字下げの深いほう）から**実行されます。上の例では、まず `Bitmap Index Scan` が索引から場所を集め、次に `Bitmap Heap Scan` が表の行を読みました。

| 名前 | していること |
| --- | --- |
| `Seq Scan` | 全部読む。小さな表や、大半の行が必要なときは、これが最速 |
| `Index Scan` | 索引をたどり、1 行ずつ表を読む。順番も保たれる |
| `Bitmap … Scan` | 場所を先に集め、表をまとめて読む。中くらいの件数に向く |
| `Index Only Scan` | 索引だけで答えが出た。表を読まない |
| `Nested Loop`、`Hash Join`、`Merge Join` | 結合の方法（演習 19-6） |
| `Sort` | 並べ替えた。索引の順番を使えれば、消える |

時間のかかっている場所は、`actual time` の 2 つ目の数字で探します。これはその箱が終わった時刻で、内側の時間も含みます。外と内の差が、その箱だけの時間です。

## 複合インデックス：列の順番

マイページで、最近の注文を 5 件表示します。

```sql
EXPLAIN (ANALYZE, COSTS OFF, BUFFERS OFF)
SELECT * FROM orders WHERE customer_id = 123 ORDER BY ordered_at DESC LIMIT 5;
```

```text
Limit (actual time=0.117..0.118 rows=5.00 loops=1)
  ->  Sort (actual time=0.116..0.116 rows=5.00 loops=1)
        Sort Key: ordered_at DESC
        Sort Method: top-N heapsort  Memory: 25kB
        ->  Bitmap Heap Scan on orders (actual time=0.022..0.092 rows=17.00 loops=1)
              Recheck Cond: (customer_id = 123)
              Heap Blocks: exact=17
              ->  Bitmap Index Scan on orders_customer_id_idx (actual time=0.013..0.013 rows=17.00 loops=1)
                    Index Cond: (customer_id = 123)
                    Index Searches: 1
Planning Time: 0.331 ms
Execution Time: 0.141 ms
```

17 件を集めてから、並べ替えています。1 人で 10 万件も注文する相手だと、この並べ替えが重くなります。2 つの列を並べた索引を作ります。

```sql
CREATE INDEX orders_customer_id_ordered_at_idx ON orders (customer_id, ordered_at);
```

```sql
EXPLAIN (ANALYZE, COSTS OFF, BUFFERS OFF)
SELECT * FROM orders WHERE customer_id = 123 ORDER BY ordered_at DESC LIMIT 5;
```

```text
Limit (actual time=0.041..0.059 rows=5.00 loops=1)
  ->  Index Scan Backward using orders_customer_id_ordered_at_idx on orders (actual time=0.040..0.057 rows=5.00 loops=1)
        Index Cond: (customer_id = 123)
        Index Searches: 1
Planning Time: 0.470 ms
Execution Time: 0.078 ms
```

`Sort` が消えました。索引の中では、123 さんの注文が時刻の順に並んでいます。後ろから 5 件読めば、それが答えです。

電話帳を思い浮かべてください。「姓、名」の順に並んでいるので、姓だけでも、姓と名でも探せます。名だけでは探せません。

| 条件 | `(customer_id, ordered_at)` の索引 |
| --- | --- |
| `customer_id = 123` | 使える |
| `customer_id = 123 AND ordered_at >= …` | 使える。最も得意 |
| `customer_id = 123 ORDER BY ordered_at` | 使える。並べ替えも要らない |
| `ordered_at >= …` だけ | ほとんど役に立たない |

列の順番は、**等号で絞る列を先に、範囲や並べ替えに使う列を後に**します。この索引があれば、`customer_id` だけの索引は要りません。

```sql
DROP INDEX orders_customer_id_idx;
```

PostgreSQL 18 からは、先頭の列の条件がなくても、値の種類が少なければ飛ばしながら探す「スキップスキャン」が使われます。便利ですが、当てにせず、順番を正しく決めるのが基本です。

## 索引が使われないとき

### 列を加工している

```sql
CREATE INDEX orders_ordered_at_idx ON orders (ordered_at);
```

```sql
EXPLAIN SELECT * FROM orders WHERE (ordered_at AT TIME ZONE 'Asia/Tokyo')::date = '2026-11-25';
```

```text
Seq Scan on orders  (cost=0.00..24908.00 rows=5000 width=29)
  Filter: (((ordered_at AT TIME ZONE 'Asia/Tokyo'::text))::date = '2026-11-25'::date)
```

`ordered_at` の順に並んだ索引はあっても、「日本の日付」の順に並んだ索引はありません。加工するのは、列ではなく、比べる値のほうです。

```sql
EXPLAIN SELECT * FROM orders WHERE ordered_at >= '2026-11-25+09' AND ordered_at < '2026-11-26+09';
```

```text
Index Scan using orders_ordered_at_idx on orders  (cost=0.42..58.69 rows=1413 width=29)
  Index Cond: ((ordered_at >= '2026-11-25 00:00:00+09'::timestamp with time zone) AND (ordered_at < '2026-11-26 00:00:00+09'::timestamp with time zone))
```

どうしても加工した値で探すなら、加工した結果に索引を作ります。第 20 章の `lower(email)` がその例です。探すときも、同じ式を書きます。

### 当てはまる行が多すぎる

```sql
EXPLAIN SELECT * FROM orders WHERE status = 'paid';
```

```text
Seq Scan on orders  (cost=0.00..19908.00 rows=958600 width=29)
  Filter: (status = 'paid'::text)
```

96% の行が当てはまるので、全部読むほうが速いとデータベースが判断しました。正しい判断です。

逆に、まれな値だけを探すなら、その行だけの索引を作れます。部分インデックスと呼びます。

```sql
CREATE INDEX orders_pending_idx ON orders (ordered_at) WHERE status = 'pending';
```

```sql
EXPLAIN (ANALYZE, COSTS OFF, BUFFERS OFF)
SELECT * FROM orders WHERE status = 'pending' ORDER BY ordered_at LIMIT 10;
```

```text
Limit (actual time=0.024..0.078 rows=10.00 loops=1)
  ->  Index Scan using orders_pending_idx on orders (actual time=0.023..0.076 rows=10.00 loops=1)
        Index Searches: 1
Planning Time: 0.434 ms
Execution Time: 0.094 ms
```

### そのほか

| 書き方 | 理由と直し方 |
| --- | --- |
| `name LIKE '%コー%'` | 途中の文字は、並びから探せない。全文検索や `pg_trgm` を使う |
| `customer_id::text = '123'` | 列の型を変えている。値のほうを数値にする |
| 統計が古い | 大量に入れた直後は、予想の行数がずれる。`ANALYZE orders;` で取り直す |

予想の行数と実際の行数が 10 倍以上違うときは、統計か条件の書き方を疑います。

## ページ送りの罠

```sql
EXPLAIN (ANALYZE, COSTS OFF, BUFFERS OFF)
SELECT * FROM orders ORDER BY ordered_at DESC LIMIT 20 OFFSET 500000;
```

```text
Limit (actual time=63.655..63.659 rows=20.00 loops=1)
  ->  Index Scan Backward using orders_ordered_at_idx on orders (actual time=0.014..50.157 rows=500020.00 loops=1)
        Index Searches: 1
Planning Time: 0.311 ms
Execution Time: 63.675 ms
```

索引を使っていても、50 万行を読んで捨てています。`OFFSET` は、後ろのページほど遅くなります。前のページの最後の値から続きを読むと、いつも同じ速さです。

```sql
EXPLAIN (ANALYZE, COSTS OFF, BUFFERS OFF)
SELECT * FROM orders WHERE ordered_at < '2025-12-14 10:41+09' ORDER BY ordered_at DESC LIMIT 20;
```

```text
Limit (actual time=0.045..0.051 rows=20.00 loops=1)
  ->  Index Scan Backward using orders_ordered_at_idx on orders (actual time=0.045..0.049 rows=20.00 loops=1)
        Index Cond: (ordered_at < '2025-12-14 10:41:00+09'::timestamp with time zone)
        Index Searches: 1
Planning Time: 0.563 ms
Execution Time: 0.067 ms
```

アプリの無限スクロールには、この方法が向いています（第 35 章）。

## 索引の代償

```sql
SELECT indexrelname AS name, pg_size_pretty(pg_relation_size(indexrelid)) AS size
FROM pg_stat_user_indexes WHERE relname = 'orders' ORDER BY pg_relation_size(indexrelid) DESC;
```

```text
               name                |  size
-----------------------------------+--------
 orders_customer_id_ordered_at_idx | 30 MB
 orders_pkey                       | 21 MB
 orders_ordered_at_idx             | 21 MB
 orders_pending_idx                | 240 kB
(4 rows)
```

- 場所を取る。表の本体は 57 MB で、索引を全部合わせるとそれを超える
- 書くたびに、すべての索引も直す。索引が多いほど、`INSERT` は遅くなる

だから「念のため」の索引は作りません。使われていない索引は、`pg_stat_user_indexes` の `idx_scan` が 0 のものを探せば分かります。

動いているサービスで索引を作るときは、`CREATE INDEX CONCURRENTLY` を使います。ふつうの `CREATE INDEX` は、作り終わるまで書き込みを止めてしまいます。

## 遅い SQL を探す手順

1. 遅い SQL を見つける。設定の `log_min_duration_statement` で、決めた時間を超えた SQL をログに残せる
2. `EXPLAIN ANALYZE` を取り、いちばん時間のかかっている箱を見つける
3. 理由を言葉にする。「17 行のために 100 万行を読んでいる」
4. 1 つだけ手を入れる
5. もう一度測る。変わらなければ、戻す

`EXPLAIN ANALYZE` は、実際に実行します。`UPDATE` や `DELETE` に付けるときは、`BEGIN` と `ROLLBACK` で挟んでください。

## まとめ

- 索引は、値の順に並んだ別の一覧。3〜4 段で目的の行に着く
- `EXPLAIN ANALYZE` は内側から読む。捨てた行と、予想とのずれに注目する
- 複合インデックスは、等号の列を先に、範囲と並べ替えの列を後に
- 列を加工すると、索引は使えない
- 索引は、場所と書き込みの時間を払って買うもの

## 演習課題

### 21-1 ★ どの索引が役に立つか

`orders (status, ordered_at)` という索引があります。役に立つものはどれですか。理由も書いてください。

```sql
① WHERE status = 'pending' AND ordered_at < '2026-01-01+09'
② WHERE ordered_at < '2025-02-01+09'
③ WHERE status = 'canceled' ORDER BY ordered_at DESC LIMIT 10
④ WHERE status <> 'paid'
⑤ WHERE upper(status) = 'PENDING'
```

### 21-2 ★ 計画を読む

次の計画について答えてください。

```text
Hash Join (actual time=9.748..9.997 rows=641.00 loops=1)
  Hash Cond: (o.customer_id = c.id)
  ->  Index Scan using orders_ordered_at_idx on orders o (actual time=0.015..0.081 rows=641.00 loops=1)
        Index Cond: (ordered_at >= '2026-11-26 00:00:00+09'::timestamp with time zone)
        Index Searches: 1
  ->  Hash (actual time=9.587..9.588 rows=50000.00 loops=1)
        Buckets: 65536  Batches: 1  Memory Usage: 3239kB
        ->  Seq Scan on customers c (actual time=0.009..3.410 rows=50000.00 loops=1)
Planning Time: 0.694 ms
Execution Time: 10.091 ms
```

1. 最初に実行されるのは、どの箱ですか
2. いちばん時間がかかっているのは、どの箱ですか
3. なぜ `Nested Loop` ではなく `Hash Join` を選んだのでしょうか
4. 欲しいのが直近の 5 件だけなら、どう変わると思いますか。`LIMIT` を付けて確かめてください

### 21-3 ★★ 4 つの遅い SQL

次の 4 つを速くしてください。索引を足しても、SQL を書き換えても構いません。前と後の時間を、表にまとめます。

```sql
-- ch21/slow.sql
\timing on
-- ① 支払い待ちの注文を、古い順に 20 件
SELECT id, customer_id, ordered_at FROM orders WHERE status = 'pending' ORDER BY ordered_at LIMIT 20;

-- ② 11 月の、商品ごとの売り上げ上位 5 件（日本時間）
SELECT p.name, sum(i.quantity * i.unit_price) AS sales
FROM orders o JOIN order_items i ON i.order_id = o.id JOIN products p ON p.id = i.product_id
WHERE o.status = 'paid' AND to_char(o.ordered_at AT TIME ZONE 'Asia/Tokyo', 'YYYY-MM') = '2026-11'
GROUP BY p.id ORDER BY sales DESC LIMIT 5;

-- ③ メールアドレスの先頭で利用者を探す
SELECT id, email FROM customers WHERE lower(email) LIKE 'user4999%' ORDER BY id;

-- ④ 最後の注文から 1 年以上たった利用者の数
SELECT count(*) FROM customers c
WHERE (SELECT max(o.ordered_at) FROM orders o WHERE o.customer_id = c.id) < '2025-11-26+09';
```

④ は、何分待っても終わりません。`Ctrl+C` で止めて、`EXPLAIN`（`ANALYZE` なし）で理由を調べてください。

### 21-4 ★★ 同じ時刻の行

本文の続きを読む SQL は、同じ時刻の注文がちょうどページの境目にあると、取りこぼします。`id` も使って直し、必要な索引を作ってください。

### 21-5 ★★ 代償を測る

`orders` に 10 万件を足す時間を、索引が主キーだけのときと、この章で作った 3 つがあるときで比べてください。`\timing` を使い、`BEGIN` と `ROLLBACK` で挟みます。

### 21-6 ★★★ 並んだ索引を自作する

2 つの列の順に並べた索引を、Ruby で作ります。

```ruby
# ch21/sorted_index_test.rb
require "minitest/autorun"
require_relative "sorted_index"

class SortedIndexTest < Minitest::Test
  ROWS = [{ id: 1, city: "東京", age: 30 }, { id: 2, city: "大阪", age: 25 },
          { id: 3, city: "東京", age: 25 }, { id: 4, city: "東京", age: 41 }].freeze

  def setup
    @index = SortedIndex.new(ROWS, :city, :age)
  end

  def ids(rows) = rows.map { |row| row[:id] }

  def test_左の列だけでも探せる
    assert_equal [3, 1, 4], ids(@index.find("東京"))
    assert_empty @index.find("京都")
  end

  def test_左の列が同じなら次の列で範囲を絞れる
    assert_equal [1, 4], ids(@index.find("東京", 30..))
    assert_equal [3, 1], ids(@index.find("東京", 20..30))
  end

  def test_追加しても並びが保たれる
    @index.insert({ id: 5, city: "東京", age: 28 })
    assert_equal [3, 5, 1, 4], ids(@index.find("東京"))
  end

  def test_比べる回数は件数の対数で済む
    rows = Array.new(10_000) { |i| { id: i, city: "町#{i}", age: i % 80 } }
    index = SortedIndex.new(rows, :city, :age)
    index.find("町7777")
    assert_operator index.comparisons, :<=, 30
  end
end
```

配列の途中に差し込むと、後ろが全部ずれます。B-tree は、これをどう避けているのでしょうか。

**使い方のまとめ**

- `[10, 20, 30].bsearch_index { |n| n >= 15 }` → `1`：並んだ配列から、条件に合うはじめの番号を、二分探索で見つける。なければ `nil`
- `[1, 2, 5, 2].take_while { |n| n < 3 }` → `[1, 2]`：条件に合っているあいだだけ取り出す
- `(1 <=> 2).nonzero?` → `-1`：0 なら `nil`、ほかの数ならその数を返す

---

[前へ：第20章 テーブル設計](ch20-table-design.md) ｜ [目次](../README.md) ｜ [次へ：第22章 トランザクション](ch22-transactions.md)
