# 第 4 部　解答と解説

先に自分の答えを書いてから読んでください。コードの解答は一例です。動きが仕様どおりなら、書き方が違っていても正解です。

## 第 18 章

### 18-1 の解答

上から 2、0、4、4、4 件です。

- 2 つ目：`= NULL` は、いつも「分からない」になる。探すなら `IS NULL`
- 3 つ目：種類が空の卵と花束は、`NOT` を付けても「分からない」のまま。だから出てこない
- 4 つ目：「東京か、東京以外か」と聞いても、都道府県が空の田中さんは出てこない
- 5 つ目：`DISTINCT` は、`NULL` を 1 種類として数える

### 18-2 の解答

```sql
SELECT * FROM products WHERE price BETWEEN 200 AND 299 ORDER BY price, id;
SELECT name FROM products WHERE name LIKE '%ん%';
SELECT * FROM customers WHERE joined_on >= '2026-02-01' AND joined_on < '2026-03-01';
SELECT count(*) FROM customers WHERE prefecture IS NULL;
SELECT name, price FROM products ORDER BY price DESC, id LIMIT 1;
SELECT * FROM products WHERE category IN ('果物', 'パン') AND price <= 200;
```

3 つ目は「3 月 1 日より前」と書くと、月の日数を考えずに済みます。日時の列でも、同じ形で正しく動きます。

### 18-3 の解答

```sql
SELECT name || '（' || coalesce(category, 'その他') || '）' AS label
FROM products
WHERE coalesce(category, 'その他') <> '飲み物'
ORDER BY price, id
LIMIT 3 OFFSET 2;
```

```text
     label
----------------
 食パン（パン）
 卵（その他）
 花束（その他）
(3 rows)
```

アプリに全部持ってくると、100 万件が通信路を流れ、メモリーに載り、そのほとんどが捨てられます。SQL に任せれば、流れるのは 3 件です。絞り込み・並べ替え・件数の制限は、データのある場所で行います。

### 18-4 の解答

```sql
-- ch18/fix.sql
BEGIN;
SELECT id, name, category FROM products WHERE name = 'みかん';
UPDATE products SET category = '柑橘' WHERE id = 2 RETURNING id, name, category;
COMMIT;
```

`COMMIT` するまで、もう片方のターミナルには「果物」が見えます。確定していない変更は、ほかの人には見えません（第 22 章）。

直す相手は、名前ではなく `id` で指定しました。「みかん」という商品が、もう 1 つ増えているかもしれないからです。

### 18-5 の解答

1. `SELECT * FROM products ORDER BY price, id LIMIT 2 OFFSET 2;` で、牛乳と食パンが出ます。
2. 90 円の商品が 2 番目に入り、りんごが 3 番目にずれます。2 ページ目に、さっき見たりんごがもう一度出ます。
3. 1 ページ目の最後は、150 円で `id` が 1 のりんごです。

```sql
SELECT id, name, price FROM products WHERE (price, id) > (150, 1) ORDER BY price, id LIMIT 2;
```

```text
 id |  name  | price
----+--------+-------
  3 | 牛乳   |   220
  5 | 食パン |   260
(2 rows)
```

「150 円の次から」と場所を値で伝えるので、前に何が増えても影響を受けません。

### 18-6 の解答

```ruby
# ch18/mini_table.rb
class MiniTable
  OPERATORS = { "=" => :==, "<>" => :!=, "<" => :<, "<=" => :<=, ">" => :>, ">=" => :>= }.freeze
  Query = Data.define(:conditions, :order, :limit, :columns)

  def initialize(rows, query = Query.new(conditions: [], order: nil, limit: nil, columns: nil))
    @rows = rows
    @query = query
  end

  # どのメソッドも、条件を足した新しい MiniTable を返すだけ。まだ何も探さない
  def where(column, operator, value)
    method = OPERATORS.fetch(operator) { raise ArgumentError, "使えない記号です: #{operator}" }
    # nil が混ざった比較は「分からない」なので、真にしない
    add(->(row) { !row[column].nil? && !value.nil? && row[column].public_send(method, value) }, column)
  end

  def where_null(column) = add(->(row) { row[column].nil? }, column)
  def order(column, direction = :asc) = with(order: [column, direction])
  def limit(count) = with(limit: count)
  def select(*columns) = with(columns: columns)

  # ここで初めて実行する。順番は WHERE → ORDER BY → LIMIT → SELECT
  def to_a
    rows = @rows.select { |row| @query.conditions.all? { |condition| condition.call(row) } }
    rows = sort(rows) if @query.order
    rows = rows.first(@query.limit) if @query.limit
    @query.columns ? rows.map { |row| row.slice(*@query.columns) } : rows
  end

  private

  def with(**changes) = MiniTable.new(@rows, @query.with(**changes))

  def add(condition, column)
    raise ArgumentError, "ない列です: #{column}" unless @rows.empty? || @rows.first.key?(column)

    with(conditions: @query.conditions + [condition])
  end

  # nil は、昇順なら最後、降順なら最初（PostgreSQL と同じ）
  def sort(rows)
    column, direction = @query.order
    empty, filled = rows.partition { |row| row[column].nil? }
    sorted = filled.sort_by { |row| row[column] } + empty
    direction == :desc ? sorted.reverse : sorted
  end
end
```

- 条件を足すたびに、新しい `MiniTable` を返す。`to_a` を呼ぶまで何も探さないので、書いた順番に左右されない
- `limit` を先に書いても、実行は `WHERE` のあと。Rails の `where` や `limit` をつなげられるのも、同じ理由
- 条件をためて、最後にまとめて実行する。この形は、演習 23-6 と第 27 章でもう一度出てくる

## 第 19 章

### 19-1 の解答

上から 6、7、10、35、4 行です。

- 2 つ目は、注文のない高橋さんのぶん 1 行多い
- 3 つ目は、明細が 10 行。どの商品も、少なくとも 1 回は明細にある
- 4 つ目は、条件のない結合。5 人 × 7 商品の、全部の組み合わせになる
- 5 つ目は、注文したことのある 4 人

### 19-2 の解答

① `name` は、まとめた行のどれを出すかが決まらないので、エラーになります。「まとまりごとの 1 位」は、19-4 の形で書きます。

② `WHERE` は、まとめる前に働きます。まとめた結果で絞るのは `HAVING` です。

```sql
SELECT customer_id, count(*) FROM orders GROUP BY customer_id HAVING count(*) >= 2;
```

③ `LEFT JOIN` は、売れていない商品にも 1 行を残します。`count(*)` はその行を数えるので、1 になります。`count(i.product_id)` なら、`NULL` を数えません。「売れた数」が個数なら、`coalesce(sum(i.quantity), 0)` です。

### 19-3 の解答

```sql
-- ch19/reports.sql
-- 1. 商品ごとの、売れた個数と売り上げ
SELECT p.name, coalesce(sum(s.quantity), 0) AS quantity, coalesce(sum(s.quantity * s.unit_price), 0) AS sales
FROM products p
LEFT JOIN (
  SELECT i.* FROM order_items i JOIN orders o ON o.id = i.order_id WHERE o.status <> 'canceled'
) s ON s.product_id = p.id
GROUP BY p.id
ORDER BY sales DESC, p.id;

-- 2. 都道府県ごとの、利用者の数と売り上げ
SELECT coalesce(c.prefecture, '不明') AS prefecture,
       count(DISTINCT c.id) AS customers,
       coalesce(sum(i.quantity * i.unit_price), 0) AS sales
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id AND o.status <> 'canceled'
LEFT JOIN order_items i ON i.order_id = o.id
GROUP BY c.prefecture
ORDER BY sales DESC, prefecture;

-- 3. 一度も注文されたことのない商品（取り消しも、注文された数に入れない）
SELECT p.name
FROM products p
WHERE NOT EXISTS (
  SELECT 1 FROM order_items i JOIN orders o ON o.id = i.order_id
  WHERE i.product_id = p.id AND o.status <> 'canceled'
);

-- 4. 注文ごとの明細
SELECT o.id, string_agg(p.name || '×' || i.quantity, '、' ORDER BY p.id) AS items
FROM orders o
JOIN order_items i ON i.order_id = o.id
JOIN products p ON p.id = i.product_id
WHERE o.status <> 'canceled'
GROUP BY o.id
ORDER BY o.id;
```

1 つ目では、取り消しを除いてから結合しました。結合したあとに `WHERE o.status <> 'canceled'` と書くと、売れていない商品の行まで消えます。

2 つ目の `count(DISTINCT c.id)` は、注文や明細の数だけ行が増えるのを打ち消すためです。

### 19-4 の解答

```sql
-- ch19/top.sql
WITH ranked AS (
  SELECT coalesce(category, 'その他') AS category, name, price,
         rank() OVER (PARTITION BY coalesce(category, 'その他') ORDER BY price DESC) AS position
  FROM products
)
SELECT category, name, price FROM ranked WHERE position = 1 ORDER BY category;
```

```text
 category |   name   | price
----------+----------+-------
 その他   | 花束     |  1800
 パン     | 食パン   |   260
 果物     | りんご   |   150
 飲み物   | コーヒー |   480
(4 rows)
```

| 関数 | 同じ値段が 2 つあると | 次の番号 |
| --- | --- | --- |
| `row_number` | 1、2（どちらが先かは決まらない） | 3 |
| `rank` | 1、1 | 3 |
| `dense_rank` | 1、1 | 2 |

「1 位を両方出す」なら `rank` です。`dense_rank` でも結果は同じですが、上から 3 位までを出すときに違いが現れます。

### 19-5 の解答

```sql
-- ch19/daily.sql
WITH daily AS (
  SELECT (o.ordered_at AT TIME ZONE 'Asia/Tokyo')::date AS day, sum(i.quantity * i.unit_price) AS sales
  FROM orders o JOIN order_items i ON i.order_id = o.id
  WHERE o.status = 'paid'
  GROUP BY day
)
SELECT d::date AS day,
       coalesce(daily.sales, 0) AS sales,
       sum(coalesce(daily.sales, 0)) OVER (ORDER BY d) AS running_total
FROM generate_series('2026-04-01'::date, '2026-04-07', interval '1 day') AS d
LEFT JOIN daily ON daily.day = d::date
ORDER BY d;
```

- 日付の一覧を `generate_series` で作り、売り上げを `LEFT JOIN` する。これで、売り上げのない日も残る
- 日付は、日本時間に直してから切り出す。4 月 1 日 23 時 50 分の注文は、協定世界時でも 4 月 1 日。しかし 4 月 4 日 8 時 15 分の注文は、直さないと 4 月 3 日になる

### 19-6 の解答

```ruby
# ch19/joins.rb
module Joins
  # 左の 1 行ごとに、右を全部調べる
  def self.nested_loop(left_rows, right_rows, on:, left: false)
    combine(left_rows, right_rows, left) do |row|
      right_rows.select { |other| !row[on.first].nil? && row[on.first] == other[on.last] }
    end
  end

  # 右を先に Hash にしておき、左の 1 行ごとに引く
  def self.hash(left_rows, right_rows, on:, left: false)
    index = right_rows.reject { |row| row[on.last].nil? }.group_by { |row| row[on.last] }
    combine(left_rows, right_rows, left) { |row| index.fetch(row[on.first], []) }
  end

  def self.combine(left_rows, right_rows, keep_left)
    empty = right_rows.empty? ? {} : right_rows.first.transform_values { nil }
    left_rows.flat_map do |row|
      matches = yield(row)
      matches = [empty] if matches.empty? && keep_left
      matches.map { |other| row.merge(other) }
    end
  end
  private_class_method :combine
end

if __FILE__ == $PROGRAM_NAME
  users = Array.new(2_000) { |i| { id: i, name: "user#{i}" } }
  orders = Array.new(5_000) { |i| { order_id: i, customer_id: i % 2_000 } }
  %i[nested_loop hash].each do |method|
    started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
    Joins.public_send(method, users, orders, on: %i[id customer_id])
    puts format("%-12s %.3f 秒", method, Process.clock_gettime(Process::CLOCK_MONOTONIC) - started)
  end
end
```

```text
nested_loop  0.622 秒
hash         0.004 秒
```

利用者 2,000 人と注文 5,000 件で、入れ子ループは 1,000 万回、ハッシュ結合は 7,000 回ほどの処理です。どちらかが数件しかないときは、Hash を作る手間がない入れ子ループが勝ちます。データベースは、件数を見積もって選んでいます。

## 第 20 章

### 20-1 の解答

| 番号 | 型と制約 | 理由 |
| --- | --- | --- |
| 1 | `numeric(8, 2) CHECK (weight > 0)` | 小数を正確に持つ |
| 2 | `numeric(4, 3) CHECK (rate BETWEEN 0 AND 1)` | お金の計算に使うので、`float` は避ける |
| 3 | `date` | 時刻も時間帯も関係ない |
| 4 | `timestamptz`、`NULL` を許す | 一度もログインしていない人がいる |
| 5 | `text` | 計算しない。先頭の 0 や `+81` を残す |
| 6 | `boolean NOT NULL DEFAULT false` | `NULL` を許すと、3 つの状態になってしまう |
| 7 | `time` の列を 2 つ | 日付は関係ない。日をまたぐ店があるなら、`opens_at < closes_at` の制約は付けない |
| 8 | `jsonb` | 形が決まっていない。よく使う項目は、普通の列に取り出す |

6 は「いつ公開したか」の `published_at timestamptz` にする手もあります。`NULL` なら未公開で、あとから日時も分かります。

### 20-2 の解答

```sql
-- 1
CREATE UNIQUE INDEX ON customers (lower(email));
-- 2
ALTER TABLE order_items ADD CHECK (quantity > 0);
-- 3
ALTER TABLE orders ADD CHECK (status IN ('pending', 'paid', 'canceled'));
-- 4
ALTER TABLE orders ADD CHECK (shipped_at >= ordered_at);
-- 5
ALTER TABLE order_items ADD FOREIGN KEY (product_id) REFERENCES products (id);
-- 6
CREATE UNIQUE INDEX ON addresses (customer_id) WHERE is_default;
```

4 は、発送前で `shipped_at` が `NULL` なら「分からない」になり、通ります。`CHECK` は、偽のときだけ断るからです。

6 の条件付きの一意インデックスは、「〜の中では 1 つだけ」を表すときの決まった形です。

### 20-3 の解答

```sql
-- ch20/library.sql
DROP TABLE IF EXISTS loans, copies, book_authors, authors, books, members;

CREATE TABLE members (
  id    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name  text NOT NULL,
  phone text NOT NULL
);

CREATE TABLE books (
  id    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  isbn  text NOT NULL UNIQUE,
  title text NOT NULL
);

CREATE TABLE authors (
  id   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL
);

-- 多対多：1 冊に著者が何人いてもよく、1 人が何冊書いてもよい
CREATE TABLE book_authors (
  book_id   bigint NOT NULL REFERENCES books (id),
  author_id bigint NOT NULL REFERENCES authors (id),
  position  integer NOT NULL,                        -- 表紙に並ぶ順番
  PRIMARY KEY (book_id, author_id),
  UNIQUE (book_id, position)
);

-- 同じ本が何冊もある。貸すのは「本」ではなく、棚にある 1 冊ずつ
CREATE TABLE copies (
  id      bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  book_id bigint NOT NULL REFERENCES books (id)
);

CREATE TABLE loans (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  copy_id     bigint NOT NULL REFERENCES copies (id),
  member_id   bigint NOT NULL REFERENCES members (id),
  lent_on     date NOT NULL,
  due_on      date NOT NULL CHECK (due_on >= lent_on),
  returned_on date CHECK (returned_on >= lent_on)  -- まだ返っていなければ NULL
);
-- 返っていない貸し出しは、1 冊につき 1 件まで
CREATE UNIQUE INDEX loans_active_key ON loans (copy_id) WHERE returned_on IS NULL;
```

いちばん大事なのは、「本」と「棚にある 1 冊」を分けることです。貸し出しの相手は、棚の 1 冊です。返却予定日は、貸出日から計算できますが、延長や休館日で変わるので、列として持たせました。

### 20-4 の解答

```sql
-- ch20/rooms.sql
-- 部屋の番号と期間を、1 つの索引で扱うため
CREATE EXTENSION IF NOT EXISTS btree_gist;
DROP TABLE IF EXISTS reservations;

CREATE TABLE reservations (
  id      bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  room_id bigint NOT NULL,
  during  tstzrange NOT NULL CHECK (NOT isempty(during)),
  guest   text NOT NULL,
  -- 同じ部屋で、期間が重なる行を許さない
  UNIQUE (room_id, during WITHOUT OVERLAPS)
);
```

「調べてから入れる」方法では、2 人が同時に調べ、どちらも「空いている」と判断し、2 つとも入ります。調べることと入れることの間に、すきまがあるからです。制約は、入れる瞬間にデータベースが確かめるので、すきまがありません。

`WITHOUT OVERLAPS` は、PostgreSQL 18 で入った書き方です。それより前の版では、`EXCLUDE USING gist (room_id WITH =, during WITH &&)` と書きます。

### 20-5 の解答

```sql
-- ch20/reviews.sql
DROP TABLE IF EXISTS product_tags, tags, reviews;

CREATE TABLE reviews (
  order_id   bigint NOT NULL,
  product_id bigint NOT NULL,
  rating     integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body       text NOT NULL DEFAULT '' CHECK (length(body) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (order_id, product_id),
  -- 注文の明細にない組み合わせは、書けない
  FOREIGN KEY (order_id, product_id) REFERENCES order_items (order_id, product_id) ON DELETE CASCADE
);

CREATE TABLE tags (
  id   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name text NOT NULL CHECK (name <> '')
);
CREATE UNIQUE INDEX tags_name_key ON tags (lower(name));

CREATE TABLE product_tags (
  product_id bigint NOT NULL REFERENCES products (id) ON DELETE CASCADE,
  tag_id     bigint NOT NULL REFERENCES tags (id) ON DELETE CASCADE,
  PRIMARY KEY (product_id, tag_id)
);
CREATE INDEX product_tags_tag_id_idx ON product_tags (tag_id);
```

- `(order_id, product_id)` の組で、明細を外部キーにする。買っていない人は、書きたくても書けない
- その組が主キーなので、注文ごとに 1 件だけになる
- タグは、`lower(name)` の一意インデックスで大文字と小文字を同じとみなす。ひらがなとカタカナは、もともと別の文字

### 20-6 の解答

```sql
-- ch20/migrate.sql
BEGIN;
-- 突き合わせのために、古い番号を残す
ALTER TABLE orders ADD COLUMN legacy_number text UNIQUE;

CREATE TEMP TABLE lines ON COMMIT DROP AS
SELECT s.注文番号 AS number,
       to_date(s.注文日, 'YYYY/MM/DD') AS ordered_on,
       trim(s.名前) AS customer,
       lower(trim(s.メール)) AS email,
       split_part(item, ':', 1) AS product,
       split_part(item, ':', 2)::integer AS unit_price,
       split_part(item, ':', 3)::integer AS quantity
FROM sheet s, string_to_table(s.商品, ',') AS item;

INSERT INTO customers (name, email)
SELECT DISTINCT ON (email) customer, email FROM lines ORDER BY email, ordered_on;

-- いまの値段は、いちばん新しい注文のものにする
INSERT INTO products (name, price)
SELECT DISTINCT ON (product) product, unit_price FROM lines ORDER BY product, ordered_on DESC;

INSERT INTO orders (customer_id, status, ordered_at, legacy_number)
SELECT DISTINCT c.id, 'paid', l.ordered_on::timestamp AT TIME ZONE 'Asia/Tokyo', l.number
FROM lines l JOIN customers c ON c.email = l.email
ORDER BY l.number;

INSERT INTO order_items (order_id, product_id, quantity, unit_price)
SELECT o.id, p.id, l.quantity, l.unit_price
FROM lines l
JOIN orders o ON o.legacy_number = l.number
JOIN products p ON p.name = l.product;

-- 検算：もとの表の合計と、1 件ずつ比べる。0 行なら成功
SELECT s.注文番号, s.合計 AS before, sum(i.quantity * i.unit_price) AS after
FROM sheet s
LEFT JOIN orders o ON o.legacy_number = s.注文番号
LEFT JOIN order_items i ON i.order_id = o.id
GROUP BY s.注文番号, s.合計
HAVING s.合計::integer IS DISTINCT FROM sum(i.quantity * i.unit_price);
COMMIT;
```

```text
BEGIN
ALTER TABLE
SELECT 6
INSERT 0 3
INSERT 0 4
INSERT 0 4
INSERT 0 6
 注文番号 | before | after
----------+--------+-------
(0 rows)

COMMIT
```

- 全体を 1 つのトランザクションに入れる。PostgreSQL では、`ALTER TABLE` も取り消せる
- 先に 1 商品 1 行の `lines` を作ると、あとの文がすべて単純になる
- 最後の検算が 0 行なら、合計がすべて一致している。`IS DISTINCT FROM` は、`NULL` も比べられる `<>`

## 第 21 章

### 21-1 の解答

| 番号 | 役に立つか | 理由 |
| --- | --- | --- |
| ① | 立つ | 先頭の列が等号、次の列が範囲。理想の形 |
| ② | ふつうは立たない | 先頭の列の条件がない |
| ③ | とても立つ | `canceled` の中は、もう日時の順に並んでいる。端から 10 件読むだけ |
| ④ | 立たない | 「以外」は範囲にならない |
| ⑤ | 立たない | 列を加工している |

② には補足があります。PostgreSQL 18 には、先頭の列の種類が少ないとき、`canceled` の中、`paid` の中、`pending` の中、と飛びながら探す仕組みが入りました。このデータでも、`EXPLAIN` すると索引が使われます。それでも、よく使う検索なら `ordered_at` だけの索引を作るほうが確実です。

④ で欲しいのが `pending` と `canceled` なら、`status IN ('pending', 'canceled')` と書けば使えます。

### 21-2 の解答

1. いちばん内側にある、`customers` の `Seq Scan` です。その結果で Hash を作ってから、`orders` を読み始めます。
2. 5 万人の Hash を作る `Hash` です。外側の箱の時間には、内側の時間が含まれています。引き算して考えます。
3. 641 件の注文のために、`customers` の索引を 641 回引くより、一度に全部読むほうが速いと見積もったからです。
4. `ORDER BY o.ordered_at DESC LIMIT 5` を付けると、`Nested Loop` に変わります。注文を新しい順に 5 件だけ読み、利用者を 5 回引いて終わりです。手元では、10 ミリ秒が 0.1 ミリ秒になりました。

### 21-3 の解答

```sql
-- ch21/fast.sql
-- ①
CREATE INDEX orders_pending_idx ON orders (ordered_at) WHERE status = 'pending';
CREATE INDEX orders_ordered_at_idx ON orders (ordered_at);  -- ②
-- ③
CREATE INDEX customers_email_prefix_idx ON customers (lower(email) text_pattern_ops);
-- ④
CREATE INDEX orders_customer_id_ordered_at_idx ON orders (customer_id, ordered_at);
ANALYZE;
\timing on
-- ① そのまま
SELECT id, customer_id, ordered_at FROM orders WHERE status = 'pending' ORDER BY ordered_at LIMIT 20;

-- ② 列を加工せず、範囲で絞る
SELECT p.name, sum(i.quantity * i.unit_price) AS sales
FROM orders o JOIN order_items i ON i.order_id = o.id JOIN products p ON p.id = i.product_id
WHERE o.status = 'paid' AND o.ordered_at >= '2026-11-01+09' AND o.ordered_at < '2026-12-01+09'
GROUP BY p.id ORDER BY sales DESC LIMIT 5;

-- ③ そのまま
SELECT id, email FROM customers WHERE lower(email) LIKE 'user4999%' ORDER BY id;

-- ④ そのまま
SELECT count(*) FROM customers c
WHERE (SELECT max(o.ordered_at) FROM orders o WHERE o.customer_id = c.id) < '2025-11-26+09';
```

| 番号 | 前 | 後 | 直し方 |
| --- | --- | --- | --- |
| ① | 36.6 ミリ秒 | 0.5 ミリ秒 | `pending` だけの小さな索引 |
| ② | 451 ミリ秒 | 225 ミリ秒 | 月の範囲で絞る。索引も使う |
| ③ | 10.8 ミリ秒 | 0.6 ミリ秒 | 前方一致に使える索引 |
| ④ | 100 秒待っても終わらず | 104 ミリ秒 | `(customer_id, ordered_at)` の索引 |

② は半分にしかなりません。1 か月ぶんの注文に、200 万行の明細をつなぐ仕事が残るからです。もっと速くするには、日ごとの合計を別の表に持ちます。速さと引き換えに、二重に持つ手間が増えます。

④ は、利用者 5 万人のそれぞれについて、100 万行を最初から最後まで読んでいました。索引があれば、1 人につき 1 か所を見るだけです。

### 21-4 の解答

```sql
CREATE INDEX orders_ordered_at_id_idx ON orders (ordered_at, id);

SELECT * FROM orders
WHERE (ordered_at, id) < ('2025-12-14 10:41+09', 500000)
ORDER BY ordered_at DESC, id DESC
LIMIT 20;
```

`ordered_at` だけで区切ると、同じ時刻の 3 件のうち 2 件で前のページが終わったとき、残りの 1 件を飛ばします。`id` は重ならないので、組にすれば位置が 1 つに決まります。

### 21-5 の解答

手元では、索引が主キーだけなら 0.43 秒、3 つ足すと 0.94 秒でした。2 倍以上です。

```sql
\timing on
BEGIN;
DROP INDEX orders_customer_id_ordered_at_idx, orders_ordered_at_idx, orders_pending_idx;
INSERT INTO orders (customer_id, status, ordered_at)
SELECT 1 + (random() * 9999)::int, 'paid', now() - random() * interval '700 days'
FROM generate_series(1, 100000);
ROLLBACK;
```

`DROP INDEX` も取り消せるので、`ROLLBACK` すれば索引は元に戻ります。ただし、実行している間は表がロックされます。本番で試してはいけません。

### 21-6 の解答

```ruby
# ch21/sorted_index.rb
# (1 列目, 2 列目) の順に並べた索引。二分探索で、必要な範囲だけを読む
class SortedIndex
  attr_reader :comparisons

  def initialize(rows, first, second)
    @columns = [first, second]
    @entries = rows.map { |row| [row.values_at(*@columns), row] }.sort_by(&:first)
    @comparisons = 0
  end

  def find(first, range = nil)
    @comparisons = 0
    from = lower_bound([first, range&.begin])
    @entries.drop(from).lazy
            .take_while { |(value, second), _| value == first && within?(range, second) }
            .map(&:last).to_a
  end

  # 正しい場所を探して差し込む。後ろの要素は、すべて 1 つずつずれる
  def insert(row)
    key = row.values_at(*@columns)
    @entries.insert(lower_bound(key), [key, row])
  end

  private

  # target 以上になる、最初の位置
  def lower_bound(target)
    @entries.bsearch_index do |key, _|
      @comparisons += 1
      (key.first <=> target.first).nonzero? ? key.first > target.first : target.last.nil? || key.last >= target.last
    end || @entries.size
  end

  def within?(range, value) = range.nil? || range.end.nil? || value <= range.end
end
```

配列は、途中に差し込むと、後ろの要素を全部ずらします。B-tree は、数百件ずつの箱に分けて持ちます。差し込んでも、ずれるのは箱の中だけです。箱がいっぱいになったら 2 つに分け、親に目次を 1 つ足します。

箱に少し空きを残しておく理由も、箱の大きさがディスクを読む単位にそろえてある理由も、ここから分かります。

## 第 22 章

### 22-1 の解答

| 番号 | `READ COMMITTED` | `REPEATABLE READ` |
| --- | --- | --- |
| 3 | 20 | 20 |
| 5 | 15 | 20 |
| 7 | 15 | 15 |

3 では、B がまだ確定していないので、どちらも 20 です。5 で差が出ます。7 は、新しいトランザクションなので、どちらも最新の値です。

### 22-2 の解答

1. `UPDATE … SET likes = likes + 1`。読んでから書かず、1 つの文で行う
2. `(user_id, article_id)` の一意制約と、`ON CONFLICT DO NOTHING`
3. 楽観的ロック。編集に何分もかかるので、行を押さえ続けてはいけない
4. 複数の行を見て判断するので、`SERIALIZABLE` にして失敗したらやり直すか、利用者の行を `FOR UPDATE` で押さえて 1 列に並ばせる
5. `REPEATABLE READ READ ONLY`。10 本の `SELECT` が、同じ瞬間のデータを見る

### 22-3 の解答

```sql
\set member random(1, 5)
\set seat random(1, 100)
BEGIN;
-- 同じ人の予約を、1 列に並ばせる
SELECT id FROM members WHERE id = :member FOR UPDATE;
UPDATE seats SET member_id = :member
WHERE id = :seat AND member_id IS NULL
  AND (SELECT count(*) FROM seats WHERE member_id = :member) < 4;
COMMIT;
```

「1 人 4 席まで」は、複数の行を数えないと分かりません。同じ人の予約が 2 つ同時に来ると、どちらも「まだ 3 席」と数え、5 席になります。そこで、先に `members` の 1 行を押さえます。同じ人の処理だけが 1 列に並び、ほかの人は待ちません。

### 22-4 の解答

```sql
-- ch22/pay_setup.sql
DROP TABLE IF EXISTS payments;
CREATE TABLE payments (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  idempotency_key text NOT NULL UNIQUE,
  amount          integer NOT NULL CHECK (amount > 0)
);
```

```sql
\set request random(1, 20)
WITH created AS (
  INSERT INTO payments (idempotency_key, amount) VALUES ('request-' || :request, 500)
  ON CONFLICT (idempotency_key) DO NOTHING
  RETURNING id
)
SELECT id, true AS created FROM created
UNION ALL
SELECT id, false FROM payments WHERE idempotency_key = 'request-' || :request
LIMIT 1;
```

`ON CONFLICT DO NOTHING` は、もう行があれば何も返しません。そこで 2 つ目の `SELECT` で、すでにある行を返します。

まれに 0 行になることがあります。まったく同じ瞬間に、ほかの人が入れた直後だと、2 つ目の `SELECT` からはまだ見えないためです。0 行なら、もう一度 `SELECT` すれば見つかります。

### 22-5 の解答

手元では、500 件のうち 138 件がデッドロックで失敗しました。順番をそろえると、0 件になりました。

```sql
\set a random(1, 5)
\set b random(1, 5)
BEGIN;
-- 使う行を、いつも同じ順番で先に押さえる
SELECT product_id FROM stocks WHERE product_id IN (:a, :b) ORDER BY product_id FOR UPDATE;
UPDATE stocks SET quantity = quantity - 1 WHERE product_id = :a;
\sleep 2 ms
UPDATE stocks SET quantity = quantity - 1 WHERE product_id = :b;
COMMIT;
```

1 人が 1 → 2 の順、もう 1 人が 2 → 1 の順に押さえると、互いに相手を待ちます。全員が小さい番号から押さえれば、輪になりません。第 14 章の `Mutex` と同じ直し方です。

### 22-6 の解答

```sql
-- ch22/jobs_setup.sql
DROP TABLE IF EXISTS job_logs, jobs;
CREATE TABLE jobs (
  id     bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  run_at timestamptz NOT NULL DEFAULT now(),
  done_at timestamptz
);
CREATE INDEX jobs_waiting_idx ON jobs (run_at, id) WHERE done_at IS NULL;
CREATE TABLE job_logs (job_id bigint NOT NULL);  -- 何回実行されたかを数える
INSERT INTO jobs SELECT FROM generate_series(1, 100);
```

```sql
BEGIN;
WITH job AS (
  SELECT id FROM jobs
  WHERE done_at IS NULL AND run_at <= now()
  ORDER BY run_at, id
  LIMIT 1
  FOR UPDATE SKIP LOCKED            -- ほかの人が取り組み中の仕事は、飛ばす
), log AS (
  INSERT INTO job_logs SELECT id FROM job
)
UPDATE jobs SET done_at = clock_timestamp() FROM job WHERE jobs.id = job.id;
\sleep 5 ms
COMMIT;
```

- `FOR UPDATE SKIP LOCKED` は、押さえられている行を、待たずに飛ばす
- 仕事が終わるまでトランザクションを開いたままにする。作業員が落ちれば接続が切れ、ロックが外れ、ほかの人が拾える
- 仕事の途中で落ちると、もう一度最初から実行される。だから仕事のほうも、2 回実行されても困らないように作る（第 45 章）

## 第 23 章

### 23-1 の解答

| 番号 | 安全か | 説明 |
| --- | --- | --- |
| ① | 安全 | 基本の形 |
| ② | 安全。ただし勧めない | `to_i` で必ず数になる。しかし、`to_i` を忘れた瞬間に穴が開く |
| ③ | 危ない | 列の名前は `$1` にできない。使ってよい並び順の表から選ぶ |
| ④ | 命令は変わらない | ただし `%` や `_` が記号として働く。探したい文字そのものにするなら、`\` を付ける |
| ⑤ | 安全。ただし並ばない | `$1` はただの値。全部の行で同じ値なので、並び順に影響しない |

③ は `SORTS.fetch(params["sort"])` のように直します。表にない値は、例外になります。

### 23-2 の解答

1. サーバーが 3 × 4 × 5 ＝ 60 本、ジョブが 2 × 10 ＝ 20 本で、合わせて 80 本です。
2. 120 ＋ 20 ＝ 140 本になり、上限の 100 を超えます。超えたぶんは `sorry, too many clients already` という例外になります。台数を増やしたのに、エラーが増えます。
3. 例：スレッドの数を見直す。間に PgBouncer を置く。`max_connections` を増やす（1 本ごとにメモリーを使うので、限度がある）。

### 23-3 の解答

```ruby
# ch23/product_search.rb
class ProductSearch
  SORTS = { "new" => "id DESC", "price" => "price, id" }.freeze

  def initialize(connection)
    @db = connection
  end

  def call(keyword: nil, price: nil, in_stock: false, sort: "new", limit: 20)
    order = SORTS.fetch(sort) { raise ArgumentError, "使えない並び順です: #{sort}" }
    @values = []
    conditions = []
    conditions << "name LIKE #{bind("%#{escape(keyword)}%")}" if keyword
    conditions << "price >= #{bind(price.begin)}" if price&.begin
    conditions << "price <= #{bind(price.end)}" if price&.end
    conditions << "stock > 0" if in_stock
    where = conditions.empty? ? "" : "WHERE #{conditions.join(" AND ")}"

    # 文字列に埋め込むのは、このクラスが作った部品だけ。値は、すべて $1、$2 … で渡す
    @db.exec_params("SELECT id, name, price FROM products #{where} ORDER BY #{order} LIMIT #{bind(limit)}", @values).to_a
  end

  private

  # 値を覚えておき、SQL には番号だけを書く
  def bind(value)
    @values << value
    "$#{@values.size}"
  end

  def escape(text) = text.gsub(/[\\%_]/) { |char| "\\#{char}" }
end
```

SQL の文字列に埋め込んでいるのは、自分のコードに書いた部品だけです。利用者から来た値は、すべて `bind` を通ります。

### 23-4 の解答

```ruby
# ch23/migrator.rb
require_relative "database"

# db/migrate/001_….sql を、番号の順に 1 回だけ実行する
class Migrator
  class Error < StandardError; end

  LOCK_ID = 20_261_226                       # ほかの処理と重ならない、好きな数

  def initialize(connection, dir)
    @db = connection
    @dir = dir
  end

  # 実行したものの名前を返す
  def run
    # 2 台のサーバーが同時に始めても、1 台ずつにする
    @db.exec("SELECT pg_advisory_lock(#{LOCK_ID})")
    @db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY)")
    pending.each { |path| apply(path) }.map { |path| version(path) }
  ensure
    @db.exec("SELECT pg_advisory_unlock(#{LOCK_ID})")
  end

  private

  def version(path) = File.basename(path, ".sql")

  def pending
    done = @db.exec("SELECT version FROM schema_migrations").map { |row| row["version"] }
    Dir.glob("#{@dir}/*.sql").sort.reject { |path| done.include?(version(path)) }
  end

  # 変更と「実行した」という記録を、同じトランザクションに入れる
  def apply(path)
    Database.transaction(@db) do
      @db.exec(File.read(path))
      @db.exec_params("INSERT INTO schema_migrations (version) VALUES ($1)", [version(path)])
    end
  rescue PG::Error => error
    raise Error, "#{version(path)} が失敗しました: #{error.message.lines.first}"
  end
end

if __FILE__ == $PROGRAM_NAME
  names = Migrator.new(Database.connect, ARGV.fetch(0, "db/migrate")).run
  puts names.empty? ? "新しい変更はありません" : names.map { |name| "実行: #{name}" }
end
```

- 変更と記録を、同じトランザクションに入れる。途中で失敗すれば、両方とも残らない
- `pg_advisory_lock` は、表や行ではなく「数」に対するロック。2 台が同時に始めても、1 台ずつになる
- `CREATE INDEX CONCURRENTLY` のように、トランザクションの中で実行できない文もある。その扱いは、第 26 章で学ぶ

### 23-5 の解答

```ruby
# ch23/bulk_insert.rb
require_relative "database"

ROWS = Array.new(20_000) { |i| ["商品#{i}", 100 + (i % 900), 10] }
db = Database.connect

def measure(db, label)
  Database.transaction(db) do
    started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
    yield
    puts format("%-20s %5.2f 秒", label, Process.clock_gettime(Process::CLOCK_MONOTONIC) - started)
    raise PG::Error, "元に戻す"
  end
rescue PG::Error => error
  raise unless error.message == "元に戻す"
end

measure(db, "1 行ずつ") do
  ROWS.each { |row| db.exec_params("INSERT INTO products (name, price, stock) VALUES ($1, $2, $3)", row) }
end

measure(db, "1,000 行ずつ") do
  ROWS.each_slice(1_000) do |rows|
    marks = rows.each_index.map { |i| "($#{(i * 3) + 1}, $#{(i * 3) + 2}, $#{(i * 3) + 3})" }.join(", ")
    db.exec_params("INSERT INTO products (name, price, stock) VALUES #{marks}", rows.flatten)
  end
end

measure(db, "COPY") do
  db.copy_data("COPY products (name, price, stock) FROM STDIN", PG::TextEncoder::CopyRow.new) do
    ROWS.each { |row| db.put_copy_data(row.map(&:to_s)) }
  end
end
```

```text
1 行ずつ                 1.32 秒
1,000 行ずつ             0.08 秒
COPY                  0.03 秒
```

1 行ずつだと、2 万回の往復が必要です。同じマシンでもこの差なので、離れたサーバーではもっと開きます。値の数には上限（65,535 個）があるので、まとめるときは 1,000 行くらいに区切ります。

### 23-6 の解答

```ruby
# ch23/mini_record.rb
class MiniRecord
  class RecordNotFound < StandardError; end

  # 条件をためておき、中身が必要になったときに 1 回だけ問い合わせる
  class Relation
    include Enumerable

    def initialize(model, conditions: [], order: nil, limit: nil)
      @model = model
      @conditions = conditions
      @order = order
      @limit = limit
    end

    def where(**pairs) = with(conditions: @conditions + pairs.to_a)
    def order(column) = with(order: @model.check_column(column))
    def limit(count) = with(limit: Integer(count))

    def each(&)
      @records ||= load
      @records.each(&)
    end

    private

    def with(**changes)
      Relation.new(@model, **{ conditions: @conditions, order: @order, limit: @limit }.merge(changes))
    end

    def load
      values = []
      bind = ->(value) { "$#{values.push(value).size}" }
      sql = "SELECT * FROM #{@model.table_name}"
      sql += " WHERE #{@conditions.map { |pair| condition(*pair, bind) }.join(" AND ")}" if @conditions.any?
      sql += " ORDER BY #{@order}" if @order
      sql += " LIMIT #{@limit}" if @limit
      @model.query(sql, values).map { |row| @model.new(row) }
    end

    def condition(column, value, bind)
      column = @model.check_column(column)
      case value
      when nil then "#{column} IS NULL"
      when Array then "#{column} IN (#{value.map(&bind).join(", ")})"
      when Range
        parts = []
        parts << "#{column} >= #{bind.call(value.begin)}" if value.begin
        parts << "#{column} #{value.exclude_end? ? "<" : "<="} #{bind.call(value.end)}" if value.end
        parts.join(" AND ")
      else "#{column} = #{bind.call(value)}"
      end
    end
  end

  class << self
    attr_accessor :connection, :logger

    def table_name = "#{name.split("::").last.downcase}s"

    # 表の列を、データベースに聞く。1 回聞いたら覚えておく
    def columns
      @columns ||= query("SELECT column_name FROM information_schema.columns WHERE table_name = $1", [table_name])
                   .map { |row| row["column_name"] }.each { |column| define_accessors(column) }
    end

    def check_column(column)
      columns.include?(column.to_s) ? column.to_s : raise(ArgumentError, "#{table_name} にない列です: #{column}")
    end

    def where(**pairs) = Relation.new(self).where(**pairs)
    def find(id) = where(id: id).first || raise(RecordNotFound, "#{name} が見つかりません: #{id}")

    def create(**attributes)
      names = attributes.keys.map { |name| check_column(name) }
      marks = names.each_index.map { |i| "$#{i + 1}" }
      sql = "INSERT INTO #{table_name} (#{names.join(", ")}) VALUES (#{marks.join(", ")}) RETURNING *"
      new(query(sql, attributes.values).first)
    end

    def query(sql, values)
      MiniRecord.logger&.call(sql)
      MiniRecord.connection.exec_params(sql, values).to_a
    end

    private

    def define_accessors(column)
      define_method(column) { @attributes[column] }
      define_method("#{column}=") { |value| @attributes[column] = value }
    end
  end

  def initialize(attributes)
    self.class.columns  # 初めて使うときに、メソッドを用意する
    @attributes = attributes
  end

  def save
    names = @attributes.keys - ["id"]
    pairs = names.each_with_index.map { |name, i| "#{name} = $#{i + 1}" }.join(", ")
    sql = "UPDATE #{self.class.table_name} SET #{pairs} WHERE id = $#{names.size + 1}"
    self.class.query(sql, [*@attributes.values_at(*names), id])
    self
  end
end
```

- 列の名前をデータベースに聞き、`define_method` で読み書きのメソッドを作る。だから、クラスの中身は空でよい
- `where` は `Relation` を返すだけ。`each` が呼ばれて、初めて問い合わせる。結果は覚えておき、2 回目は問い合わせない
- 列の名前は、必ず `check_column` を通す。表にある列の名前だけが、SQL に入る

ActiveRecord も、この 3 つを同じ考え方で行っています。

## 総合演習

### 参考実装

```sql
CREATE TABLE customers (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name       text NOT NULL CHECK (name <> ''),
  email      text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX customers_email_key ON customers (lower(email));

CREATE TABLE products (
  id    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name  text NOT NULL CHECK (name <> ''),
  price integer NOT NULL CHECK (price >= 0),
  stock integer NOT NULL DEFAULT 0 CHECK (stock >= 0)
);

CREATE TABLE orders (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id bigint NOT NULL REFERENCES customers (id),
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'canceled')),
  ordered_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE order_items (
  order_id   bigint NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  product_id bigint NOT NULL REFERENCES products (id),
  quantity   integer NOT NULL CHECK (quantity > 0),
  unit_price integer NOT NULL CHECK (unit_price >= 0),
  PRIMARY KEY (order_id, product_id)
);
CREATE INDEX order_items_product_id_idx ON order_items (product_id);
```

```sql
CREATE TABLE payments (
  id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- 1 つの注文に、支払いは 1 回
  order_id        bigint NOT NULL UNIQUE REFERENCES orders (id),
  idempotency_key text NOT NULL UNIQUE,
  amount          integer NOT NULL CHECK (amount >= 0),
  paid_at         timestamptz NOT NULL DEFAULT now()
);
```

```sql
-- マイページの履歴。等号の列を先に、並べ替えの列を後に
CREATE INDEX orders_customer_id_ordered_at_id_idx ON orders (customer_id, ordered_at DESC, id DESC);
-- 期間で絞る集計
CREATE INDEX orders_ordered_at_idx ON orders (ordered_at);
```

```ruby
# shopdb/lib/shop.rb
require "date"
require_relative "../../ch23/database"

class Shop
  class Error < StandardError; end
  class Invalid < Error; end
  class OutOfStock < Error; end
  class AlreadyPaid < Error; end

  def initialize(connection)
    @db = connection
  end

  # items は { 商品の id => 個数 }
  def place_order(customer_id:, items:)
    raise Invalid, "商品を選んでください" if items.empty? || items.values.any? { |quantity| quantity < 1 }

    Database.transaction(@db) do
      order_id = value("INSERT INTO orders (customer_id) VALUES ($1) RETURNING id", customer_id)
      items.sort.each { |product_id, quantity| take(order_id, product_id, quantity) }
      order_id
    end
  end

  # 同じ key なら、何度呼ばれても 1 回だけ支払い、同じ結果を返す
  def pay(order_id:, key:)
    Database.transaction(@db) do
      status = lock_order(order_id)
      paid = row("SELECT id, order_id, amount FROM payments WHERE idempotency_key = $1", key)
      next paid if paid
      raise AlreadyPaid, "支払い済みです: 注文 #{order_id}" if status == "paid"
      raise Invalid, "支払えない注文です: #{order_id}" if status != "pending"

      exec("UPDATE orders SET status = 'paid' WHERE id = $1", order_id)
      row(<<~SQL, order_id, key)
        INSERT INTO payments (order_id, idempotency_key, amount)
        SELECT $1, $2, sum(quantity * unit_price) FROM order_items WHERE order_id = $1
        RETURNING id, order_id, amount
      SQL
    end
  end

  # 取り消したら true。すでに取り消されていれば false
  def cancel(order_id:)
    Database.transaction(@db) do
      next false if lock_order(order_id) == "canceled"

      exec("UPDATE orders SET status = 'canceled' WHERE id = $1", order_id)
      # 注文するときと同じ、商品の id の順に押さえてから戻す
      exec(<<~SQL, order_id)
        WITH locked AS (
          SELECT p.id, i.quantity FROM products p JOIN order_items i ON i.product_id = p.id
          WHERE i.order_id = $1 ORDER BY p.id FOR UPDATE OF p
        )
        UPDATE products SET stock = stock + locked.quantity FROM locked WHERE products.id = locked.id
      SQL
      true
    end
  end

  # after には、前のページの最後の行を渡す
  def history(customer_id:, limit: 20, after: nil)
    exec(<<~SQL, customer_id, limit, after&.fetch("ordered_at"), after&.fetch("id")).to_a
      SELECT o.id, o.status, o.ordered_at, sum(i.quantity * i.unit_price) AS total
      FROM (
        SELECT * FROM orders
        WHERE customer_id = $1 AND ($3::timestamptz IS NULL OR (ordered_at, id) < ($3::timestamptz, $4::bigint))
        ORDER BY ordered_at DESC, id DESC LIMIT $2
      ) o
      JOIN order_items i ON i.order_id = o.id
      GROUP BY o.id, o.status, o.ordered_at
      ORDER BY o.ordered_at DESC, o.id DESC
    SQL
  end

  def daily_sales(from:, to:)
    exec(<<~SQL, from, to).to_a
      WITH daily AS (
        SELECT (o.ordered_at AT TIME ZONE 'Asia/Tokyo')::date AS day, sum(i.quantity * i.unit_price) AS sales
        FROM orders o JOIN order_items i ON i.order_id = o.id
        WHERE o.status = 'paid' AND #{within("o.ordered_at")}
        GROUP BY day
      )
      SELECT d::date AS day, coalesce(sales, 0)::bigint AS sales,
             sum(coalesce(sales, 0)) OVER (ORDER BY d)::bigint AS running_total
      FROM generate_series($1::date, $2::date, interval '1 day') AS d
      LEFT JOIN daily ON daily.day = d::date
      ORDER BY d
    SQL
  end

  def top_products(from:, to:, limit: 10)
    exec(<<~SQL, from, to, limit).to_a
      SELECT * FROM (
        SELECT p.id, p.name, sum(i.quantity)::bigint AS quantity, rank() OVER (ORDER BY sum(i.quantity) DESC) AS position
        FROM orders o JOIN order_items i ON i.order_id = o.id JOIN products p ON p.id = i.product_id
        WHERE o.status = 'paid' AND #{within("o.ordered_at")}
        GROUP BY p.id
      ) ranked
      WHERE position <= $3
      ORDER BY position, id
    SQL
  end

  # since 以降に、一度も注文していない人
  def inactive_customers(since:)
    exec(<<~SQL, since).to_a
      SELECT c.id, c.name FROM customers c
      WHERE NOT EXISTS (
        SELECT 1 FROM orders o
        WHERE o.customer_id = c.id AND o.ordered_at >= ($1::date)::timestamp AT TIME ZONE 'Asia/Tokyo'
      )
      ORDER BY c.id
    SQL
  end

  private

  def exec(sql, *values) = @db.exec_params(sql, values)
  def row(sql, *) = exec(sql, *).first
  def value(sql, *) = row(sql, *)&.values&.first

  # $1 の日の始まりから、$2 の日の終わりまで。列を加工しないので、索引が使える
  def within(column)
    "#{column} >= ($1::date)::timestamp AT TIME ZONE 'Asia/Tokyo' " \
      "AND #{column} < ($2::date + 1)::timestamp AT TIME ZONE 'Asia/Tokyo'"
  end

  # 同じ注文への操作を、1 列に並ばせる
  def lock_order(id)
    value("SELECT status FROM orders WHERE id = $1 FOR UPDATE", id) || raise(Invalid, "注文がありません: #{id}")
  end

  def take(order_id, product_id, quantity)
    price = value("UPDATE products SET stock = stock - $2 WHERE id = $1 AND stock >= $2 RETURNING price", product_id, quantity)
    raise OutOfStock, "在庫が足りません: 商品 #{product_id}" if price.nil?

    exec("INSERT INTO order_items VALUES ($1, $2, $3, $4)", order_id, product_id, quantity, price)
  end
end
```

手元では、4 つの報告書がそれぞれ 0.3、37、22、4 ミリ秒でした。

- `place_order` は、商品を `id` の順に処理する。`{ 1 => 1, 2 => 1 }` と `{ 2 => 1, 1 => 1 }` が同時に来ても、デッドロックにならない
- `cancel` も、同じ順番で商品を押さえる。別の機能どうしでも、順番をそろえる
- `pay` は、注文の行を押さえてから支払いを調べる。同じ注文への操作は 1 列に並ぶので、「調べてから入れる」でも、すきまがない

### 仕上げの 2 の答え

`FOR UPDATE` を外して何度か実行すると、2 つのテストが失敗します。同時に動くタイミング次第なので、通ってしまう回もあります。

- **同じキーで送り直す：** お金は 1 回しか動きません。`payments` の一意制約が守っています。ただし、遅れた側は `PG::UniqueViolation` という例外になり、「同じ結果を返す」という約束は守れません
- **取り消すと在庫が 1 回だけ戻る：** こちらには、守ってくれる制約がありません。5 人とも「まだ取り消されていない」と読み、在庫が何回も戻ります

制約は、壊れたデータを防ぐ最後の守りです。ロックは、正しい順番と、気持ちのよい動きを作ります。両方を使ってください。

---

[前へ：第4部 総合演習](capstone.md) ｜ [目次](../README.md) ｜ [次へ：第5部 Rails](../part05/README.md)
