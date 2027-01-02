# 第 22 章　トランザクション：途中の状態を見せない

## この章のゴール

- ACID の 4 つを、起きる困りごとと結びつけて説明できる
- 同時に書くと壊れる例を再現し、3 つの直し方から選べる
- 分離レベルの違いを、2 つのターミナルで確かめられる
- 二重の登録や請求を、制約で防げる
- デッドロックが起きる理由を説明し、避けられる

## iOS の視点

SwiftData の `save()` を呼ぶ前にアプリが落ちると、変更は残りません。逆に、`save()` が終われば全部残ります。「全部か、なしか」という考え方は、同じです。

違うのは、相手の数です。アプリの中では、変更するのは自分だけでした。サーバーでは、同じ行を、同じ瞬間に、別の人が書き換えています。「読んでから書く」までの間に何が起きるかを、いつも考える必要があります。

## 全部か、なしか

送金は、2 つの書き込みでできています。A さんから引き、B さんに足す。間でサーバーが落ちたら、お金が消えます。

`BEGIN` と `COMMIT` で囲むと、間の書き込みは 1 つのまとまりになります。これがトランザクションです。

```sql
BEGIN;
UPDATE accounts SET balance = balance - 1000 WHERE id = 1;
UPDATE accounts SET balance = balance + 1000 WHERE id = 2;
COMMIT;
```

途中でエラーになったり、接続が切れたりすると、全部がなかったことになります。`BEGIN` を書かない SQL は、1 文ずつが小さなトランザクションです。

| ACID | 約束 | 困りごと |
| --- | --- | --- |
| Atomicity（原子性） | 全部か、なしか | 引いただけで、足されない |
| Consistency（一貫性） | 制約を破ったまま終わらない | 残高がマイナスになる |
| Isolation（分離性） | 途中の状態を、ほかの人に見せない | 引いた直後の合計を読まれる |
| Durability（永続性） | `COMMIT` が返ったら、電源が落ちても残る | 完了と表示したのに、消えている |

永続性のために、データベースは `COMMIT` を返す前に、変更の記録をディスクに書き終えます。この記録を WAL と呼びます。

## 同時に買うと、売りすぎる

第 14 章の「在庫 1 つに 10 人」を、データベースで再現します。

```sql
-- ch22/tickets.sql
DROP TABLE IF EXISTS sales, tickets;
CREATE TABLE tickets (
  id    bigint PRIMARY KEY,
  name  text NOT NULL,
  stock integer NOT NULL
);
CREATE TABLE sales (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ticket_id bigint NOT NULL REFERENCES tickets (id)
);
INSERT INTO tickets VALUES (1, 'ライブ', 20);
```

```bash
createdb tx_lab
psql tx_lab -f ch22/tickets.sql
```

PostgreSQL に付いてくる `pgbench` は、同じ SQL を大勢から同時に送る道具です。アプリがしがちな「読んで、確かめて、書く」を、そのまま書きます。

```sql
BEGIN;
SELECT stock FROM tickets WHERE id = 1 \gset
\if :stock > 0
  \sleep 5 ms
  UPDATE tickets SET stock = :stock - 1 WHERE id = 1;
  INSERT INTO sales (ticket_id) VALUES (1);
\endif
COMMIT;
```

`\gset` は、結果の列を変数に入れる命令です。`:stock` で使えます。10 人が 5 回ずつ、合わせて 50 回買います。

```bash
pgbench -n -c 10 -t 5 -f ch22/buy_unsafe.sql tx_lab
psql tx_lab -c "SELECT stock, (SELECT count(*) FROM sales) AS sold FROM tickets"
```

```text
 stock | sold
-------+------
    15 |   50
(1 row)
```

20 枚しかないチケットが 50 枚売れ、在庫はまだ残っています。`BEGIN` と `COMMIT` で囲んだだけでは、防げません。

![2 人が同じ在庫 20 を読み、それぞれ 19 と書くので、2 枚売れたのに 1 枚しか減らない](../images/ch22-1.png)

**動かせる図**：[同時の更新](https://kimiaki704.github.io/ruby-learning/part04/ch22-transactions.html#ch22-lost)

2 人とも 20 を読み、2 人とも 19 と書いた。1 人分の書き込みが、消えたことになります。

## 3 つの直し方

### 1. 1 つの SQL で、確かめて減らす

```sql
BEGIN;
WITH bought AS (
  UPDATE tickets SET stock = stock - 1 WHERE id = 1 AND stock > 0 RETURNING id
)
INSERT INTO sales (ticket_id) SELECT id FROM bought;
\sleep 5 ms
COMMIT;
```

`stock = stock - 1` は、読んだ値ではなく、**その瞬間の値**から引きます。同じ行を 2 人が更新しようとすると、後の人は前の人の `COMMIT` を待ち、最新の値で条件を確かめ直します。

```text
 stock | sold
-------+------
     0 |   20
(1 row)
```

迷ったら、まずこの形にできないかを考えます。

### 2. 先に行を押さえる

判断にアプリの計算が必要なら、読むときにロックします。

```sql
BEGIN;
SELECT stock FROM tickets WHERE id = 1 FOR UPDATE \gset
\if :stock > 0
  \sleep 5 ms
  UPDATE tickets SET stock = :stock - 1 WHERE id = 1;
  INSERT INTO sales (ticket_id) VALUES (1);
\endif
COMMIT;
```

`FOR UPDATE` を付けると、`COMMIT` か `ROLLBACK` まで、ほかの人はその行を書き換えられません。`FOR UPDATE` で読むこともできず、列に並びます。第 14 章の `Mutex` が、行ごとに付いていると考えてください。ただし、付けずに読むだけの人は待たされません。

### 3. 変わっていたら、やり直す

行に `version` という番号を持たせ、読んだときの番号のままなら書きます。

```sql
UPDATE articles SET title = '新しい題', version = version + 1
WHERE id = 1 AND version = 7;
```

`UPDATE 0` なら、誰かが先に書き換えています。もう一度読んで、利用者に知らせます。楽観的ロックと呼ばれ、画面を開いてから保存するまでに何分もかかる編集画面に向いています。

| 方法 | 向いている場面 |
| --- | --- |
| 条件付きの `UPDATE` | 在庫、残高、回数。計算が SQL で書ける |
| `FOR UPDATE` | 読んだ値で、アプリが複雑な判断をする |
| 楽観的ロック | 人が編集する。ぶつかることは、めったにない |

## 分離レベル

ほかの人の変更が、いつ見えるかの決まりです。

### やってみよう：2 つのターミナル

ターミナルを 2 つ開き、どちらも `psql tx_lab` でつなぎます。上から順に実行してください。

| 順番 | A | B | 結果 |
| --- | --- | --- | --- |
| 1 | `BEGIN;` |  |  |
| 2 | `SELECT stock FROM tickets;` |  | 20 |
| 3 |  | `UPDATE tickets SET stock = 19;` |  |
| 4 | `SELECT stock FROM tickets;` |  | **19**。同じトランザクションの中で、値が変わった |
| 5 | `COMMIT;` |  |  |

今度は、1 行目を `BEGIN ISOLATION LEVEL REPEATABLE READ;` に変えて、もう一度実行します。4 で見えるのは、2 と同じ値です。始めたときの写真を、最後まで見続けるからです。

PostgreSQL は、行を書き換えるとき、古い行を消さずに新しい行を足します。だから、人によって違う時点の写真を見せられます。この仕組みを MVCC と呼びます。読む人は書く人を待たず、書く人も読む人を待ちません。要らなくなった古い行は、`VACUUM` があとで片づけます。

| 分離レベル | 見えるもの | 起きること |
| --- | --- | --- |
| `READ COMMITTED`（既定） | 1 文ごとに、最新の写真 | 読み直すと、値が変わる |
| `REPEATABLE READ` | 最初の文の写真を、最後まで | 誰かが先に書き換えた行を更新すると、エラーになる |
| `SERIALIZABLE` | 1 人ずつ順番に実行したのと同じ結果 | 矛盾しそうなら、どちらかがエラーになる |

まとまった集計や、書き出しの処理には `REPEATABLE READ` が向いています。途中で数字がずれないからです。

### 行のロックでは防げない例

「管理者は、必ず 1 人以上残す」という決まりがあり、いま 2 人います。2 人が同時に、自分を管理者から外そうとしました。

1. A も B も、管理者の数を数える。2 人いるので、外してよいと判断する
2. A は自分の行を、B は自分の行を書き換える。**違う行**なので、ぶつからない
3. 2 人とも `COMMIT` でき、管理者がいなくなる

`REPEATABLE READ` でも防げません。`SERIALIZABLE` にすると、後から `COMMIT` したほうが断られます。

```text
ERROR:  could not serialize access due to read/write dependencies among transactions
```

エラーになったら、**最初からやり直す**のが決まりです。やり直す仕組みとセットで使います。もう 1 つの方法は、管理者が属する組織の行を `FOR UPDATE` で押さえ、全員を同じ列に並ばせることです。

## 二重の登録を防ぐ

「登録」ボタンを 2 回押された。通信が切れて、アプリがもう一度送ってきた（第 7 章）。どちらも、同じリクエストが 2 回届きます。

アプリで「もう登録されているか」を調べても、同時に来れば両方が通ります。止めるのは `UNIQUE` 制約です。

```sql
INSERT INTO payments (idempotency_key, amount) VALUES ('a81f…', 500)
ON CONFLICT (idempotency_key) DO NOTHING;
```

`idempotency_key` は、アプリが 1 回の操作ごとに作る値です。送り直すときは、同じ値を付けます。`ON CONFLICT` は、ぶつかったときの動きを決めます。`DO UPDATE SET …` と書けば、上書きにもなります。

## デッドロック

A が 1 番の行を、B が 2 番の行を押さえました。次に A が 2 番を、B が 1 番を求めると、永遠に待ち合います。PostgreSQL は 1 秒ほどで気づき、片方を止めます。

```text
ERROR:  deadlock detected
```

防ぎ方は、第 14 章と同じです。**いつも同じ順番で押さえます。** 複数の行を更新するときは、先に `ORDER BY id FOR UPDATE` で全部を押さえるのが確実です。

## トランザクションは短く

`COMMIT` するまで、押さえた行は離しません。長いトランザクションは、大勢を待たせます。

- **中で外部の API を呼ばない。** 相手が 30 秒黙ると、行も 30 秒押さえたままになる。しかも、API の呼び出しは `ROLLBACK` で取り消せない
- **人の操作を待たない。** 画面を開いている間、`BEGIN` のままにしない
- **時間切れを決めておく。** `lock_timeout`、`statement_timeout`、`idle_in_transaction_session_timeout` を設定する

## まとめ

- トランザクションは「全部か、なしか」。ただし、囲むだけでは売りすぎは防げない
- まず条件付きの `UPDATE`。だめなら `FOR UPDATE`、人の編集なら楽観的ロック
- 分離レベルは、見える写真の違い。上のレベルでは、エラーとやり直しがセット
- 二重の登録は、`UNIQUE` と `ON CONFLICT` で防ぐ
- 押さえる順番をそろえ、短く終わらせる

## 演習課題

### 22-1 ★ 見える値を予想する

`tickets` の在庫は 20 です。A の 3 回の `SELECT` で見える値を、`READ COMMITTED` と `REPEATABLE READ` のそれぞれで答えてください。

1. A：`BEGIN …;`
2. B：`BEGIN; UPDATE tickets SET stock = 15;`
3. A：`SELECT stock FROM tickets;`
4. B：`COMMIT;`
5. A：`SELECT stock FROM tickets;`
6. A：`COMMIT;`
7. A：`SELECT stock FROM tickets;`

### 22-2 ★ 方法を選ぶ

次の場面で、どの方法を使いますか。

1. 記事の「いいね」の数を 1 増やす
2. 1 人が 1 つの記事に、2 回「いいね」できないようにする
3. 社内の規程を、複数の人が編集する
4. クーポンの残り枚数と、利用者の会員ランクと、購入履歴を見て、使えるかを判断する
5. 月末の売り上げ表を、10 本の `SELECT` で作る

### 22-3 ★★ 座席の予約

`ch22/seats_setup.sql` で 5 人と 100 席を用意します。「同じ席は 1 人だけ」「1 人 4 席まで」を守る `ch22/reserve.sql` を、`pgbench` 用に書いてください。

```sql
-- ch22/seats_setup.sql
DROP TABLE IF EXISTS seats, members;
CREATE TABLE members (id bigint PRIMARY KEY);
CREATE TABLE seats (
  id        bigint PRIMARY KEY,
  member_id bigint REFERENCES members (id)      -- 空席なら NULL
);
INSERT INTO members SELECT generate_series(1, 5);
INSERT INTO seats (id) SELECT generate_series(1, 100);
```

```bash
pgbench -n -c 10 -t 30 -f ch22/reserve.sql tx_lab
psql tx_lab -c "SELECT member_id, count(*) FROM seats WHERE member_id IS NOT NULL GROUP BY member_id"
```

全員が、ちょうど 4 席になるはずです。先頭に次の 2 行を書くと、人と席を乱数で選べます。

```sql
\set member random(1, 5)
\set seat random(1, 100)
```

### 22-4 ★★ 二重に請求しない

`payments` という表を作り、同じ `idempotency_key` で何度送られても、1 件だけ作り、いつも同じ `id` を返す SQL を書いてください。初めて作ったかどうかも返します。

`pgbench` で 20 種類のキーを 200 回送り、行がちょうど 20 になることを確かめます。

**使い方のまとめ**

- `UNION ALL`：2 つの `SELECT` の結果を、縦につなげる

### 22-5 ★★ デッドロックを起こして、直す

次の SQL は、2 つの商品の在庫を減らします。10 人で同時に実行すると、何割が失敗しますか。失敗が 0 になるように直してください。

```sql
\set a random(1, 5)
\set b random(1, 5)
BEGIN;
UPDATE stocks SET quantity = quantity - 1 WHERE product_id = :a;
\sleep 2 ms
UPDATE stocks SET quantity = quantity - 1 WHERE product_id = :b;
COMMIT;
```

```bash
psql tx_lab -c "CREATE TABLE stocks (product_id bigint PRIMARY KEY, quantity integer NOT NULL)"
psql tx_lab -c "INSERT INTO stocks SELECT n, 10000 FROM generate_series(1, 5) AS n"
pgbench -n -c 10 -t 50 -f ch22/stock_deadlock.sql tx_lab
```

### 22-6 ★★★ 仕事の順番待ち

メールの送信のような仕事を `jobs` という表に入れ、10 人の作業員が 1 つずつ取り出して片づけます。

- 同じ仕事を、2 人が取らない
- 前の人が取り組んでいる仕事は、待たずに飛ばす
- 作業員が途中で落ちたら、その仕事はほかの人が拾える

`FOR UPDATE SKIP LOCKED` を調べてください。Rails 標準の Solid Queue も、同じ仕組みで動いています（第 45 章）。

**使い方のまとめ**

- `clock_timestamp()`：いまの時刻。`now()` は、トランザクションを始めた時刻のまま変わらない

---

[前へ：第21章 インデックスと実行計画](ch21-indexes.md) ｜ [目次](../README.md) ｜ [次へ：第23章 Ruby から使う](ch23-from-ruby.md)
