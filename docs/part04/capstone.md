# 第 4 部　総合演習

## 課題：注文管理のデータ層

通販の注文・支払い・取り消し・報告書を受け持つ `Shop` クラスを作ります。画面はありません。大勢が同時に使っても数字が合い、20 万件の注文があっても 0.1 秒以内に答えることが目標です。

## 機能

| メソッド | すること |
| --- | --- |
| `place_order(customer_id:, items:)` | 在庫を減らして注文を作り、`id` を返す。1 つでも足りなければ、何も残さない |
| `pay(order_id:, key:)` | 支払いを記録する。同じ `key` で何度呼ばれても、1 回だけ支払い、同じ結果を返す |
| `cancel(order_id:)` | 取り消して、在庫を戻す。同時に何度呼ばれても、戻すのは 1 回だけ |
| `history(customer_id:, limit:, after:)` | 新しい順の注文と合計金額。`after` に前のページの最後の行を渡すと、続きを返す |
| `daily_sales(from:, to:)` | 日本時間の日ごとの売り上げと累計。売り上げのない日は 0 |
| `top_products(from:, to:, limit:)` | 売れた個数の順位。同じ個数なら同じ順位 |
| `inactive_customers(since:)` | その日から一度も注文していない利用者 |

### 決まり

- 表は、マイグレーションのファイルで作る（演習 23-4 の `Migrator` を使う）
- おかしな値は、データベースの制約でも断る
- 売り上げに入れるのは、支払い済みの注文だけ
- 失敗は `Shop::OutOfStock` のような自分の例外で伝える。`PG` の例外を外に漏らさない

## フォルダの形

```text
shopdb/
├── db/migrate/001_create_shop.sql
├── db/migrate/002_create_payments.sql
├── db/migrate/003_add_indexes.sql
├── lib/shop.rb
└── test/acceptance_test.rb
```

## 進め方

1. 第 20 章の表をもとに、`001` を書く。支払いの表は `002` に分ける
2. `place_order`、`pay`、`cancel` を、1 つずつテストに合格させる
3. 4 つの報告書を、まず正しい結果になるように書く
4. 速さのテストを動かし、間に合わないものを `EXPLAIN ANALYZE` で調べる
5. 必要な索引だけを `003` に書く。索引ごとに、どの SQL のためかをコメントに残す

## 受け入れテスト

テスト用のデータベースの中身を、最初に全部消します。`TEST_DATABASE_URL` が、消してよいデータベースを指しているかを確かめてから実行してください。

```bash
createdb shop_test
export TEST_DATABASE_URL=postgresql://localhost/shop_test
bundle exec ruby shopdb/test/acceptance_test.rb
```

```ruby
# shopdb/test/acceptance_test.rb
require "minitest/autorun"
require_relative "../../ch23/migrator"
require_relative "../lib/shop"

URL = ENV.fetch("TEST_DATABASE_URL")

# 最初に 1 回だけ、表を作り直す
Database.connect(URL).then do |db|
  db.exec("DROP SCHEMA public CASCADE; CREATE SCHEMA public")
  Migrator.new(db, File.expand_path("../db/migrate", __dir__)).run
  db.close
end

class ShopTestCase < Minitest::Test
  def setup
    @db = Database.connect(URL)
    @db.exec("TRUNCATE customers, products, orders, order_items, payments RESTART IDENTITY CASCADE")
    @db.exec("INSERT INTO customers (name, email) VALUES ('山田', 'y@example.com'), ('佐藤', 's@example.com')")
    @db.exec("INSERT INTO products (name, price, stock) VALUES ('りんご', 150, 10), ('牛乳', 220, 3), ('卵', 260, 5)")
    @shop = Shop.new(@db)
  end

  def teardown = @db.close

  def value(sql) = @db.exec(sql).first.values.first

  # 日時を指定して、支払い済みの注文を直接入れる
  def paid_order(at, items, customer_id: 1)
    id = value("INSERT INTO orders (customer_id, status, ordered_at) VALUES (#{customer_id}, 'paid', '#{at}') RETURNING id")
    items.each do |product_id, quantity|
      @db.exec("INSERT INTO order_items SELECT #{id}, id, #{quantity}, price FROM products WHERE id = #{product_id}")
    end
    id
  end

  # それぞれ自分の接続を持つ人が、同時に実行する
  def together(count)
    Array.new(count) do |i|
      Thread.new do
        db = Database.connect(URL)
        yield Shop.new(db), i
      rescue Shop::Error => error
        error.class
      ensure
        db&.close
      end
    end.map(&:value)
  end
end

class OrderTest < ShopTestCase
  def test_注文すると在庫が減る
    id = @shop.place_order(customer_id: 1, items: { 1 => 2, 2 => 1 })
    assert_equal 520, value("SELECT sum(quantity * unit_price) FROM order_items WHERE order_id = #{id}")
    assert_equal 8, value("SELECT stock FROM products WHERE id = 1")
  end

  def test_足りなければ何も残らない
    assert_raises(Shop::OutOfStock) { @shop.place_order(customer_id: 1, items: { 1 => 1, 2 => 4 }) }
    assert_equal [0, 10], [value("SELECT count(*) FROM orders"), value("SELECT stock FROM products WHERE id = 1")]
  end

  def test_空の注文と個数0は断る
    assert_raises(Shop::Invalid) { @shop.place_order(customer_id: 1, items: {}) }
    assert_raises(Shop::Invalid) { @shop.place_order(customer_id: 1, items: { 1 => 0 }) }
  end

  def test_同時に買っても売りすぎない
    results = together(10) { |shop, i| shop.place_order(customer_id: 1, items: i.even? ? { 1 => 1, 2 => 1 } : { 2 => 1, 1 => 1 }) }
    assert_equal 7, results.count(Shop::OutOfStock)
    assert_equal 0, value("SELECT stock FROM products WHERE id = 2")
  end
end

class PaymentTest < ShopTestCase
  def setup
    super
    @order = @shop.place_order(customer_id: 1, items: { 1 => 2 })
  end

  def test_支払う
    payment = @shop.pay(order_id: @order, key: "k1")
    assert_equal 300, payment["amount"]
    assert_equal "paid", value("SELECT status FROM orders WHERE id = #{@order}")
  end

  def test_同じキーで送り直すと同じ結果を返す
    ids = together(8) { |shop, _| shop.pay(order_id: @order, key: "k1")["id"] }
    assert_equal 1, ids.uniq.size
    assert_equal 1, value("SELECT count(*) FROM payments")
  end

  def test_違うキーの二重払いは断る
    @shop.pay(order_id: @order, key: "k1")
    assert_raises(Shop::AlreadyPaid) { @shop.pay(order_id: @order, key: "k2") }
  end

  def test_取り消すと在庫が1回だけ戻る
    results = together(5) { |shop, _| shop.cancel(order_id: @order) }
    assert_equal 1, results.count(true)
    assert_equal 10, value("SELECT stock FROM products WHERE id = 1")
    assert_raises(Shop::Invalid) { @shop.pay(order_id: @order, key: "k9") }
  end
end

class ReportTest < ShopTestCase
  def test_履歴を続きから読める
    ids = Array.new(5) { paid_order("2026-04-01 10:00+09", { 1 => 1 }) }
    first = @shop.history(customer_id: 1, limit: 2)
    second = @shop.history(customer_id: 1, limit: 2, after: first.last)
    third = @shop.history(customer_id: 1, limit: 2, after: second.last)
    assert_equal ids.reverse, [first, second, third].flatten.map { |row| row["id"] }
    assert_equal 150, first.first["total"]
  end

  def test_日ごとの売り上げは日本時間で0の日も出す
    paid_order("2026-04-01 23:59+09", { 1 => 1 })
    paid_order("2026-04-02 00:00+09", { 2 => 1 })
    paid_order("2026-04-04 08:00+09", { 3 => 1 })
    rows = @shop.daily_sales(from: Date.new(2026, 4, 1), to: Date.new(2026, 4, 4))
    assert_equal [150, 220, 0, 260], rows.map { |row| row["sales"] }
    assert_equal [150, 370, 370, 630], rows.map { |row| row["running_total"] }
  end

  def test_売れ筋は同じ順位を並べる
    paid_order("2026-04-01 10:00+09", { 1 => 2, 2 => 2, 3 => 1 })
    rows = @shop.top_products(from: Date.new(2026, 4, 1), to: Date.new(2026, 4, 30), limit: 2)
    assert_equal [["りんご", 1], ["牛乳", 1]], rows.map { |row| row.values_at("name", "position") }
  end

  def test_しばらく買っていない人
    paid_order("2026-03-01 10:00+09", { 1 => 1 }, customer_id: 1)
    paid_order("2026-05-01 10:00+09", { 1 => 1 }, customer_id: 2)
    names = @shop.inactive_customers(since: Date.new(2026, 4, 1)).map { |row| row["name"] }
    assert_equal %w[山田], names
  end
end

class SpeedTest < ShopTestCase
  # 注文 20 万件、明細 40 万件
  def setup
    super
    @db.exec("SET statement_timeout = 0")
    @db.exec("INSERT INTO customers (name, email) SELECT 'u' || n, 'u' || n || '@example.com' FROM generate_series(1, 5000) n")
    @db.exec(<<~SQL)
      INSERT INTO orders (customer_id, status, ordered_at)
      SELECT 1 + n % 5000, 'paid', '2026-01-01+09'::timestamptz + n * interval '2 minutes' FROM generate_series(1, 200000) n
    SQL
    @db.exec("INSERT INTO order_items SELECT o.id, p.id, 1, p.price FROM orders o CROSS JOIN products p WHERE p.id <= 2")
    @db.exec("ANALYZE")
  end

  def test_100ミリ秒以内に答える
    limits = {
      history: -> { @shop.history(customer_id: 77, limit: 20) },
      daily_sales: -> { @shop.daily_sales(from: Date.new(2026, 5, 1), to: Date.new(2026, 5, 31)) },
      top_products: -> { @shop.top_products(from: Date.new(2026, 5, 1), to: Date.new(2026, 5, 7), limit: 5) },
      inactive_customers: -> { @shop.inactive_customers(since: Date.new(2026, 9, 1)) }
    }
    limits.each do |name, query|
      times = Array.new(3) do
        started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
        query.call
        (Process.clock_gettime(Process::CLOCK_MONOTONIC) - started) * 1000
      end
      puts format("%-20s %6.1f ミリ秒", name, times.min)
      assert_operator times.min, :<, 100, name
    end
  end
end
```

## 仕上げに試すこと

1. `003` の索引を 1 つずつ外し、どのテストが遅くなるかを表にしてください
2. `pay` の `FOR UPDATE` を外すと、どのテストが失敗しますか。失敗しないとしたら、何が守っていますか
3. 第 3 部のメモ帳の `NoteStore` を、PostgreSQL に保存するように書き換えてください。使う側のコードは、何行変わりましたか

## 修了チェック

- [ ] `WHERE category <> '果物'` で、種類が空の行が消える理由（第 18 章）
- [ ] `UPDATE` を安全に実行する手順（第 18 章）
- [ ] `LEFT JOIN` の条件を、`WHERE` ではなく `ON` に書く理由（第 19 章）
- [ ] `count(*)` が、注文の数より多くなる理由（第 19 章）
- [ ] 明細に `unit_price` を持たせる理由（第 20 章）
- [ ] 複合インデックスの列の順番の決め方（第 21 章）
- [ ] 索引があるのに使われない、2 つの場合（第 21 章）
- [ ] `BEGIN` と `COMMIT` で囲んでも、売りすぎる理由（第 22 章）
- [ ] 二重の請求を、アプリの確認だけでは防げない理由（第 22 章）
- [ ] `$1` で渡すと、命令が変わらない理由（第 23 章）
- [ ] 接続の数の計算（第 23 章）

全部に答えられたら、第 4 部は修了です。次の第 5 部では、いよいよ Rails に進みます。自分で書いたルーター、コントローラ、`MiniRecord` が、本物ではどうなっているかを見ていきます。

---

[前へ：第23章 Ruby から使う](ch23-from-ruby.md) ｜ [目次](../README.md) ｜ [次へ：第4部 解答](answers.md)
