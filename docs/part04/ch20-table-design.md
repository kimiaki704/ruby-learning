# 第 20 章　テーブル設計：間違ったデータを入れさせない

## この章のゴール

- 1 枚の表にまとめたときの困りごとを挙げ、正しく分けられる
- 主キー・外部キー・制約を使い、おかしな値をデータベースに断らせられる
- お金・時刻・文字列・ID の型を、理由を付けて選べる
- 多対多の関係を、中間の表で表せる
- 消す・変える・履歴を残すときの選択肢を比べられる

## iOS の視点

Swift では、よい型を作ると「ありえない状態」を書けなくできました。読み込み中なのにデータがある、という状態を、`enum` で防ぐ設計です。

テーブル設計は、データに対して同じことをします。しかも、効き目が長く続きます。コードは書き直せますが、データは残ります。バグのあるコードが 1 日動いただけでも、壊れた行は何年も居座ります。最後の砦は、データベースの制約です。

## 1 枚の表の困りごと

表計算ソフトで、注文を管理していたとします。

| 注文番号 | 名前 | メール | 商品 | 合計 |
| --- | --- | --- | --- | --- |
| A-1 | 山田 | yamada@example.com | りんご×2、牛乳×1 | 520 |
| A-2 | 佐藤 | sato@example.com | コーヒー×1 | 480 |
| A-4 | 山田 | YAMADA@example.com | 牛乳×2 | 440 |

- **変えると、食い違う。** 山田さんのメールが変わったら、すべての行を直す必要がある。1 行でも漏れると、どちらが正しいか分からない
- **足せない。** まだ注文していない利用者や、売れていない商品を書く場所がない
- **消すと、失われる。** 佐藤さんの注文を消すと、佐藤さんのメールも消える
- **数えられない。** 「牛乳は何本売れたか」を知るには、文字列を分解する必要がある

原因は 1 つです。別々のことがらを、1 枚に書いています。

## 分ける：3 つの問い

| 問い | いいえなら |
| --- | --- |
| 1 つのマスに、値は 1 つか | 行に分ける。「りんご×2、牛乳×1」は 2 行にする |
| ほかの列は、主キーの**全体**で決まるか | 主キーの一部だけで決まる列を、別の表に出す |
| ほかの列は、主キー**だけ**で決まるか | 主キー以外の列で決まる列を、別の表に出す。メールは注文ではなく、人で決まる |

この分け方を正規化と呼びます。結果は、次の 4 つの表になります。

![利用者は注文を持ち、注文は明細を持ち、明細は商品を指す](../images/ch20-1.png)

合言葉は「**1 つの事実は、1 か所に**」です。

### 重複に見えて、重複でないもの

明細の `unit_price` は、商品の値段と同じ数字です。それでも残します。商品の値段は「いまの値段」、明細の値段は「買ったときの値段」で、別の事実だからです。値上げしたときに、過去の売り上げが変わってはいけません。

## 設計を SQL にする

```sql
-- ch20/schema.sql
DROP TABLE IF EXISTS order_items, orders, products, customers;

CREATE TABLE customers (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name       text NOT NULL CHECK (name <> ''),
  email      text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- 大文字小文字を区別しない
CREATE UNIQUE INDEX customers_email_key ON customers (lower(email));

CREATE TABLE products (
  id    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name  text NOT NULL CHECK (name <> ''),
  price integer NOT NULL CHECK (price >= 0),                           -- 円
  stock integer NOT NULL DEFAULT 0 CHECK (stock >= 0)
);

CREATE TABLE orders (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id bigint NOT NULL REFERENCES customers (id) ON DELETE RESTRICT,
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'shipped', 'canceled')),
  ordered_at  timestamptz NOT NULL DEFAULT now()
);
-- 外部キーに、索引は自動では付かない
CREATE INDEX orders_customer_id_idx ON orders (customer_id);

CREATE TABLE order_items (
  order_id   bigint NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  product_id bigint NOT NULL REFERENCES products (id) ON DELETE RESTRICT,
  quantity   integer NOT NULL CHECK (quantity > 0),
  unit_price integer NOT NULL CHECK (unit_price >= 0),  -- 注文した時点の値段
  PRIMARY KEY (order_id, product_id)
);
CREATE INDEX order_items_product_id_idx ON order_items (product_id);
```

練習用に、別のデータベースを作って試します。

```bash
createdb orders_lab
psql orders_lab -f ch20/schema.sql
psql orders_lab -c "INSERT INTO customers (name, email) VALUES ('山田', 'yamada@example.com')"
psql orders_lab -c "INSERT INTO products (name, price) VALUES ('りんご', 140)"
```

順番に見ていきます。

## 主キー

| 種類 | 向いている場面 | 注意 |
| --- | --- | --- |
| 連番（`bigint GENERATED ALWAYS AS IDENTITY`） | ふつうの表 | 番号から件数や順番を推測される |
| UUID（`uuid DEFAULT uuidv7()`） | 端末やほかのサービスでも ID を作るとき。外に見せる ID | 16 バイトで、連番の 2 倍の大きさ |

`uuidv7()` は、時刻を先頭に持つので、作った順に並びます。PostgreSQL 18 から標準で使えます。すべてが乱数の UUID は、索引のあちこちに書き込むことになり、件数が増えると遅くなります。

メールアドレスや電話番号のように、意味のある値を主キーにするのは避けます。変わることがあるからです。変わる値は `UNIQUE` で守り、主キーは別に作ります。

## 外部キー

`REFERENCES` は、「相手が必ずいる」ことを約束させます。

```sql
INSERT INTO orders (customer_id) VALUES (999);
```

```text
ERROR:  insert or update on table "orders" violates foreign key constraint "orders_customer_id_fkey"
DETAIL:  Key (customer_id)=(999) is not present in table "customers".
```

いない利用者の注文は、作れません。相手を消そうとしたときの動きも選べます。

| 書き方 | 動き | 使う場面 |
| --- | --- | --- |
| `ON DELETE RESTRICT` | 断る | 注文のある利用者。勝手に消えると困るもの |
| `ON DELETE CASCADE` | 一緒に消す | 注文と明細。親がなければ意味のないもの |
| `ON DELETE SET NULL` | 空にする | 記事と担当者。担当が辞めても、記事は残るもの |

外部キーの列に、索引は自動で付きません。利用者から注文を探すときも、利用者を消すときも使うので、自分で作ります。

## 制約：最後の砦

| 制約 | 防ぐもの |
| --- | --- |
| `NOT NULL` | 書き忘れ。まず全部に付け、空があり得る列だけ外す |
| `UNIQUE` | 二重登録 |
| `CHECK` | マイナスの在庫、知らない状態 |
| 外部キー | 迷子の行 |

```sql
INSERT INTO customers (name, email) VALUES ('山田', 'Yamada@Example.com');
```

```text
ERROR:  duplicate key value violates unique constraint "customers_email_key"
DETAIL:  Key (lower(email))=(yamada@example.com) already exists.
```

```sql
UPDATE products SET stock = -1 WHERE id = 1;
```

```text
ERROR:  new row for relation "products" violates check constraint "products_stock_check"
DETAIL:  Failing row contains (1, りんご, 140, -1).
```

アプリの検査と、データベースの制約は、役割が違います。アプリの検査は、利用者に親切なメッセージを返すためにあります。制約は、検査をすり抜けたものを止めるためにあります。2 人が同時に登録したとき、アプリの「まだ登録されていないか」の確認は両方を通します。止められるのは `UNIQUE` だけです（第 22 章）。

## 型を選ぶ

| 入れるもの | 型 | 避けるもの |
| --- | --- | --- |
| 円 | `integer`、大きな合計は `bigint` | `float`、`money` |
| 小数のある金額や税率 | `numeric(12, 2)` | `float` |
| 文字列 | `text`。長さの上限は `CHECK` で | 理由のない `varchar(255)` |
| 起きた瞬間 | `timestamptz` | `timestamp`（時差がない） |
| 誕生日、締め切りの日 | `date` | 文字列 |
| 予約の時間帯 | `tstzrange` | 始まりと終わりの 2 列だけ |
| 決まった選択肢 | `text` と `CHECK` | 意味の分からない番号 |
| 形が決まっていない付属情報 | `jsonb` | 何でも `jsonb` に入れること |

### やってみよう：小数の誤差

```sql
SELECT 0.1::float8 + 0.2::float8 AS float, 0.1::numeric + 0.2::numeric AS numeric;
```

```text
        float        | numeric
---------------------+---------
 0.30000000000000004 |     0.3
(1 row)
```

`float` は、二進数で近い値を覚える型です。お金に使うと、足すたびに少しずつずれます。Swift で金額に `Double` ではなく `Decimal` を使うのと、同じ理由です。

### やってみよう：時差のある時刻

```sql
SET TIME ZONE 'Asia/Tokyo';
SELECT '2026-12-26 09:00+09'::timestamptz AS tokyo;
SET TIME ZONE 'America/New_York';
SELECT '2026-12-26 09:00+09'::timestamptz AS new_york;
```

```text
SET
         tokyo
------------------------
 2026-12-26 09:00:00+09
(1 row)

SET
        new_york
------------------------
 2026-12-25 19:00:00-05
(1 row)
```

`timestamptz` は、名前に反して時差を覚えていません。瞬間を UTC で保存し、見る人の地域に直して表示します。

## 関係の形

| 関係 | 例 | 表し方 |
| --- | --- | --- |
| 1 対多 | 利用者と注文 | 多いほうに、外部キーを置く |
| 多対多 | 商品とタグ | 間に表を作り、外部キーを 2 つ置く |
| 1 対 1 | 利用者とプロフィール | 同じ表にするか、外部キーに `UNIQUE` を付ける |

多対多の中間の表には、名前を付けられないか考えてください。注文と商品の間は「明細」でした。生徒と授業の間なら「履修」です。よい名前が見つかると、数量や日付のように、その関係だけが持つ列の置き場所になります。

## 変わるもの、消えるもの

**消すか、印を付けるか。** `deleted_at` に時刻を入れて、消えたことにする方法を論理削除と呼びます。元に戻せる代わりに、すべての問い合わせに `WHERE deleted_at IS NULL` が必要になり、1 か所の書き忘れで消したはずのものが表示されます。まず本当に消せないかを考えます。利用者が退会したときは、個人情報を消す義務があることも忘れないでください。

**状態の移り変わり。** `status` を書き換えると、いつ変わったかは残りません。必要なら、変化を 1 行ずつ足す表を作ります。

```sql
CREATE TABLE order_events (
  order_id   bigint NOT NULL REFERENCES orders (id),
  status     text NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);
```

## 名前の決まり

Rails の習慣にそろえておくと、第 5 部でそのまま使えます。

- 表は複数形の小文字：`orders`、`order_items`
- 外部キーは、相手の単数形に `_id`：`customer_id`
- 瞬間は `_at`、日付は `_on`：`ordered_at`、`due_on`
- 真偽は、肯定の形で：`published`。`not_published` にすると、二重否定に悩まされる

## まとめ

- 1 つの事実は、1 か所に。別々のことがらは、別の表に分ける
- 主キーには意味のない値を使う。変わる値は `UNIQUE` で守る
- `NOT NULL` を基本にし、`CHECK` と外部キーで、ありえない状態を断る
- お金は整数か `numeric`、瞬間は `timestamptz`
- 多対多には中間の表を作り、名前を付ける

## 演習課題

### 20-1 ★ 型を選ぶ

列の型と制約を決め、理由を一言で書いてください。

1. 商品の重さ（グラム、小数あり）
2. 消費税率
3. 利用者の誕生日
4. 最後にログインした時刻
5. 電話番号
6. 公開中かどうか
7. 店の営業時間（9 時から 18 時）
8. 配送業者から届く、形の決まっていない追跡情報

### 20-2 ★ 制約で防ぐ

次の事故は、どの制約があれば防げましたか。SQL も書いてください。

1. 同じメールアドレスの利用者が 2 人できた
2. 個数が 0 の明細があった
3. `payed` という、つづりの違う状態が保存された
4. 発送日が、注文日より前だった
5. 消した商品を指す明細が残った
6. 1 人の利用者に、「既定」の配送先が 2 つできた

### 20-3 ★★ 図書館の貸し出し

次の 1 枚の表を分け、`ch20/library.sql` に `CREATE TABLE` を書いてください。

| 貸出日 | 返却予定 | 返却日 | 会員 | 電話 | 本 | 著者 | ISBN |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 12/1 | 12/15 | 12/10 | 山田 | 090-… | 入門 Ruby | 佐藤、鈴木 | 978-… |
| 12/3 | 12/17 |  | 田中 | 080-… | 入門 Ruby | 佐藤、鈴木 | 978-… |

同じ本が何冊もあること、返っていない本は貸せないことを、制約で表してください。

### 20-4 ★★ 会議室の予約

同じ部屋の、時間が重なる予約を、データベースに断らせてください。次の確認用の SQL が、下の結果になれば成功です。

```sql
-- ch20/rooms_check.sql
\i ch20/rooms.sql
INSERT INTO reservations (room_id, during, guest) VALUES
  (1, '[2026-12-26 10:00+09, 2026-12-26 11:00+09)', '山田');
-- 続きの時間と、別の部屋は入る
INSERT INTO reservations (room_id, during, guest) VALUES
  (1, '[2026-12-26 11:00+09, 2026-12-26 12:00+09)', '佐藤'),
  (2, '[2026-12-26 10:30+09, 2026-12-26 11:30+09)', '鈴木');
-- 30 分だけ重なる予約は、断られるはず
INSERT INTO reservations (room_id, during, guest) VALUES
  (1, '[2026-12-26 10:30+09, 2026-12-26 11:30+09)', '田中');
-- 終わりが始まりより前なら、断られるはず
INSERT INTO reservations (room_id, during, guest) VALUES
  (1, '[2026-12-26 15:00+09, 2026-12-26 14:00+09)', '高橋');
SELECT room_id, guest FROM reservations ORDER BY id;
```

```text
ERROR:  conflicting key value violates exclusion constraint "reservations_room_id_during_key"
DETAIL:  Key (room_id, during)=(1, ["2026-12-26 10:30:00+09","2026-12-26 11:30:00+09")) conflicts with existing key (room_id, during)=(1, ["2026-12-26 10:00:00+09","2026-12-26 11:00:00+09")).
ERROR:  range lower bound must be less than or equal to range upper bound
LINE 2:   (1, '[2026-12-26 15:00+09, 2026-12-26 14:00+09)', '高橋');
              ^
 room_id | guest
---------+-------
       1 | 山田
       1 | 佐藤
       2 | 鈴木
(3 rows)
```

アプリで「重なる予約がないか」を先に調べる方法では、なぜ防げないのでしょうか。

**使い方のまとめ**

- `tstzrange`：始まりと終わりを、1 つの値で持つ型。`'[10:00, 11:00)'` の `[` は「その時刻を含む」、`)` は「含まない」
- `UNIQUE (列, 期間 WITHOUT OVERLAPS)`：列が同じで、期間が重なる行を断る制約
- `CREATE EXTENSION IF NOT EXISTS btree_gist;`：ふつうの列と期間を、1 つの制約に並べるときに要る
- `isempty(期間)`：長さのない期間なら真

### 20-5 ★★ レビューとタグを足す

`ch20/schema.sql` の表に、次の機能を足す `ch20/reviews.sql` を書いてください。

- 買った人だけが、その商品に、注文ごとに 1 件だけレビューを書ける。評価は 1〜5
- 商品に、いくつでもタグを付けられる。「セール」と「せーる」は別、「SALE」と「sale」は同じとみなす

### 20-6 ★★★ データを引っ越す

表計算ソフトから取り込んだ `sheet` の中身を、`ch20/schema.sql` の表へ移す SQL を書いてください。

```sql
-- ch20/sheet.sql
-- 表計算ソフトで管理していた、注文の一覧
DROP TABLE IF EXISTS sheet;
CREATE TABLE sheet (注文番号 text, 注文日 text, 名前 text, メール text, 商品 text, 合計 text);
INSERT INTO sheet VALUES
  ('A-1', '2026/4/1', '山田', 'yamada@example.com', 'りんご:150:2,牛乳:220:1', '520'),
  ('A-2', '2026/4/1', '佐藤', 'sato@example.com',   'コーヒー:480:1',          '480'),
  ('A-3', '2026/4/4', '鈴木', 'suzuki@example.com', 'りんご:140:1,食パン:260:2', '660'),
  ('A-4', '2026/4/6', '山田 ', 'YAMADA@example.com', '牛乳:220:2',             '440');
```

- 途中で失敗したら、1 行も残らないようにする
- 山田さんは 1 人にまとめる
- 最後に、もとの合計と、移したあとの合計を比べる

`string_to_table` と `split_part` が役に立ちます。

**使い方のまとめ**

- `string_to_table('a,b', ',')`：区切りで分けて、1 つずつ別の行にする
- `split_part('りんご:150:2', ':', 1)`：区切りで分けた 1 番目。ここでは `りんご`
- `to_date('2026/4/1', 'YYYY/MM/DD')`：文字を日付にする
- `trim(名前)`：前後の空白を除く
- `CREATE TEMP TABLE lines ON COMMIT DROP AS SELECT …`：結果を、仮の表に置く。トランザクションが終わると消える
- `SELECT DISTINCT ON (email) … ORDER BY email, ordered_on`：`email` ごとに、並べた先頭の 1 行だけを残す

---

[前へ：第19章 結合と集計](ch19-joins-aggregation.md) ｜ [目次](../README.md) ｜ [次へ：第21章 インデックスと実行計画](ch21-indexes.md)
