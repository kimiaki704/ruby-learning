# 第 23 章　Ruby から使う：安全に、使い回して

## この章のゴール

- `pg` で接続し、結果を Ruby の型で受け取れる
- 値を必ずプレースホルダで渡し、SQL インジェクションを防げる
- トランザクションの範囲を、例外に強い形で書ける
- 接続プールの大きさを、データベースの上限から逆算できる
- N+1 問題を見つけ、まとめて取り出す形に直せる
- データベースを使うテストを、何度でも同じ結果で動かせる

## iOS の視点

`URLSession` を使うとき、文字列をつないで URL を作らずに、`URLComponents` に渡しました。利用者の入力に `&` や `=` が入っていても、区切りと間違えられないようにするためです。

SQL でも、値と命令を混ぜないことが、最も大事な決まりです。混ざると、壊れるだけでは済みません。

接続の扱いも似ています。`URLSession` を使い回すと速いのは、接続を作り直さずに済むからでした（第 1 章）。データベースの接続は、それよりずっと貴重です。

## つなぐ

`Gemfile` に `gem "pg", "1.7.1"` を足して `bundle install` を実行します。接続先は、環境変数で渡します。

```bash
export DATABASE_URL=postgresql://localhost/orders_lab
psql orders_lab -f ch23/seed.sql
```

```sql
-- ch23/seed.sql
\i ch20/schema.sql
INSERT INTO customers (name, email) VALUES ('山田', 'yamada@example.com'), ('佐藤', 'sato@example.com');
INSERT INTO products (name, price, stock) VALUES ('りんご', 150, 10), ('牛乳', 220, 5), ('食パン', 260, 0);
```

```ruby
# ch23/connect.rb
require "pg"

connection = PG.connect(ENV.fetch("DATABASE_URL"))
rows = connection.exec("SELECT id, name, price, stock > 0 AS available FROM products ORDER BY id")
rows.each { |row| p row }

# 数や時刻を、Ruby の型に変えて受け取る
connection.type_map_for_results = PG::BasicTypeMapForResults.new(connection)
p connection.exec("SELECT id, price, stock > 0 AS available, now() AS at FROM products WHERE id = 1").first
```

```text
{"id" => "1", "name" => "りんご", "price" => "150", "available" => "t"}
{"id" => "2", "name" => "牛乳", "price" => "220", "available" => "t"}
{"id" => "3", "name" => "食パン", "price" => "260", "available" => "f"}
{"id" => 1, "price" => 150, "available" => true, "at" => 2026-12-26 11:25:56.574991 +0900}
```

何もしないと、数字も真偽も文字列で届きます。データベースとの会話は、もともと文字で行われているからです。`type_map_for_results` を設定すると、Ruby の型に変えてくれます。

毎回同じ設定をするので、接続を作る場所を 1 つにまとめます。

```ruby
# ch23/database.rb
require "pg"
require_relative "../ch14/connection_pool"

module Database
  # 接続を 1 本作る。どの接続も、同じ設定にそろえる
  def self.connect(url = ENV.fetch("DATABASE_URL"))
    connection = PG.connect(url, connect_timeout: 3)
    connection.exec("SET statement_timeout = '5s'; SET client_min_messages = warning")
    connection.type_map_for_results = PG::BasicTypeMapForResults.new(connection)
    connection.type_map_for_queries = PG::BasicTypeMapForQueries.new(connection)
    connection
  end

  def self.pool(size: 5) = ConnectionPool.new(size: size, timeout: 3) { connect }

  # 例外が起きたら取り消す。すでにトランザクションの中なら、その一部だけを取り消せるようにする
  def self.transaction(connection)
    nested = connection.transaction_status == PG::PQTRANS_INTRANS
    connection.exec(nested ? "SAVEPOINT nested" : "BEGIN")
    result = yield
    connection.exec(nested ? "RELEASE SAVEPOINT nested" : "COMMIT")
    finished = true
    result
  ensure
    connection.exec(nested ? "ROLLBACK TO SAVEPOINT nested" : "ROLLBACK") unless finished
  end
end
```

`statement_timeout` は、5 秒を超えた SQL を止める設定です。1 つの遅い問い合わせが、ほかの全員を巻き込むのを防ぎます。

## 値は、必ず分けて渡す

検索欄に `' OR '1' = '1` と打ち込まれたとします。文字列をつないで SQL を作っていると、データベースに届く文は次の形になります。

```text
SELECT name FROM customers WHERE email = '' OR '1' = '1'
```

`'1' = '1'` はいつも真なので、全員の名前が返ります。入力の中の `'` が、文字列の終わりとして働いたためです。値のつもりの文字が命令に化けるこの攻撃を、SQL インジェクションと呼びます。

防ぎ方は、命令と値を**別々に送る**ことです。SQL には `$1` という場所だけを書き、値は配列で渡します。

```ruby
# ch23/safe_input.rb
require_relative "database"

connection = Database.connect
input = "' OR '1' = '1"  # 利用者が検索欄に入れた文字

rows = connection.exec_params("SELECT name FROM customers WHERE email = $1", [input])
puts "見つかった数: #{rows.ntuples}"

# いくつあるか分からない値は、配列にして 1 つで渡す
rows = connection.exec_params("SELECT name FROM products WHERE id = ANY($1::bigint[]) ORDER BY id", [[1, 3]])
puts rows.map { |row| row["name"] }.join("、")

# 列の名前は $1 にできない。使ってよいものを表にして、そこから選ぶ
SORTS = { "price" => "price ASC", "new" => "id DESC" }.freeze
order = SORTS.fetch("price")
puts connection.exec("SELECT name FROM products ORDER BY #{order} LIMIT 1").first["name"]

# LIKE の % と _ は、文字として扱う
keyword = "100%"
pattern = "%#{keyword.gsub(/[\\%_]/) { |char| "\\#{char}" }}%"
puts connection.exec_params("SELECT count(*) FROM products WHERE name LIKE $1", [pattern]).first["count"]
```

```text
見つかった数: 0
りんご、食パン
りんご
0
```

`$1` に入った値は、どんな文字でもただの値です。データベースは、先に命令の形を決めてから値を受け取るので、命令が変わることはありません。

| 渡したいもの | 方法 |
| --- | --- |
| 値 | `$1` |
| 個数の決まらない値 | 配列にして `= ANY($1)` |
| 列の名前、並び順 | `$1` にできない。使ってよいものの表から選ぶ |
| `LIKE` の検索語 | `%`・`_`・`\` の前に `\` を付けてから `$1` で渡す |

「危ない文字を取り除く」方法は使いません。必ず漏れが出ますし、`O'Brien` さんが登録できなくなります。

## トランザクション

注文の処理を、1 つのクラスにまとめます。

```ruby
# ch23/order_repository.rb
require_relative "database"

class OrderRepository
  class OutOfStock < StandardError; end
  class NotFound < StandardError; end

  def initialize(connection)
    @db = connection
  end

  # items は { 商品の id => 個数 }。注文の id を返す
  def place(customer_id:, items:)
    Database.transaction(@db) do
      order_id = insert_order(customer_id)
      # 商品の id の順に押さえる。順番がそろえば、デッドロックは起きない
      items.sort.each { |product_id, quantity| add_item(order_id, product_id, quantity) }
      order_id
    end
  rescue PG::ForeignKeyViolation
    raise NotFound, "利用者が見つかりません: #{customer_id}"
  end

  # 注文と明細を、1 回の問い合わせで取り出す
  def find(id)
    rows = @db.exec_params(<<~SQL, [id]).to_a
      SELECT o.id, o.status, p.name, i.quantity, i.unit_price
      FROM orders o
      JOIN order_items i ON i.order_id = o.id
      JOIN products p ON p.id = i.product_id
      WHERE o.id = $1
      ORDER BY p.id
    SQL
    raise NotFound, "注文が見つかりません: #{id}" if rows.empty?

    items = rows.map { |row| row.slice("name", "quantity", "unit_price") }
    { "id" => id, "status" => rows.first["status"], "items" => items,
      "total" => items.sum { |item| item["quantity"] * item["unit_price"] } }
  end

  private

  def insert_order(customer_id)
    @db.exec_params("INSERT INTO orders (customer_id) VALUES ($1) RETURNING id", [customer_id]).first["id"]
  end

  def add_item(order_id, product_id, quantity)
    product = @db.exec_params(<<~SQL, [product_id, quantity]).first
      UPDATE products SET stock = stock - $2 WHERE id = $1 AND stock >= $2 RETURNING price
    SQL
    raise OutOfStock, "在庫が足りません: 商品 #{product_id}" if product.nil?

    @db.exec_params(<<~SQL, [order_id, product_id, quantity, product["price"]])
      INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES ($1, $2, $3, $4)
    SQL
  end
end
```

- **`Database.transaction` のブロックで囲む。** 例外が起きれば取り消し、最後まで進めば確定する。戻り値は、ブロックの値
- **SQL の中で、在庫を確かめて減らす。** 第 22 章の 1 つ目の直し方
- **データベースの例外を、自分の言葉に直す。** 使う側は `PG::ForeignKeyViolation` を知らなくてよい（第 12 章）

このように、データの出し入れを受け持つクラスをリポジトリと呼びます。SQL が散らばらないので、あとから速くするときも、直す場所は 1 つで済みます。

在庫 5 の牛乳を、20 人が同時に注文します。

```ruby
# ch23/order_race.rb
# 在庫 5 の牛乳を、20 人が同時に 1 つずつ注文する
require_relative "order_repository"

pool = Database.pool(size: 5)
results = Array.new(20) do
  Thread.new do
    pool.with { |db| OrderRepository.new(db).place(customer_id: 1, items: { 2 => 1 }) }
    :ok
  rescue OrderRepository::OutOfStock
    :sold_out
  end
end.map(&:value)

p results.tally
pool.with { |db| p db.exec("SELECT stock FROM products WHERE id = 2").first }
```

```text
{ok: 5, sold_out: 15}
{"stock" => 0}
```

ちょうど 5 件だけ成功しました。

## 接続プール

接続には、TCP のハンドシェイクと認証が要ります。PostgreSQL の側では、接続ごとにプロセスが 1 つ作られます。

```ruby
# ch23/connect_cost.rb
require_relative "database"

def measure(label)
  started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  yield
  puts format("%-28s %6.1f ミリ秒", label, (Process.clock_gettime(Process::CLOCK_MONOTONIC) - started) * 1000)
end

measure("毎回つなぐ（100 回）") do
  100.times do
    connection = Database.connect
    connection.exec("SELECT 1")
    connection.close
  end
end

pool = Database.pool(size: 1)
measure("使い回す（100 回）") { 100.times { pool.with { |connection| connection.exec("SELECT 1") } } }
```

```text
毎回つなぐ（100 回）                  746.6 ミリ秒
使い回す（100 回）                    11.0 ミリ秒
```

同じマシンの中でも、これだけ違います。サーバーが別のマシンにあれば、差はもっと開きます。`Database.pool` は、演習 14-5 で書いた `ConnectionPool` です。

![サーバー 2 台、ワーカー 2 つずつ、プール 5 本なら、データベースへの接続は合計 20 本になる](../images/ch23-1.png)

**動かせる図**：[接続の数](https://kimiaki704.github.io/ruby-learning/part04/ch23-from-ruby.html#ch23-conns)

- 1 つのワーカーに必要な接続は、スレッドの数と同じ。それより少ないと、接続待ちの列ができる
- 全体の数は、台数 × ワーカー × スレッド。PostgreSQL の `max_connections` の既定は 100
- ジョブの処理や、手作業の `psql` も接続を使う。余裕を残す
- 台数が増えて足りなくなったら、PgBouncer のような、接続をまとめる中継役を間に置く

1 本の接続を、2 つのスレッドで同時に使ってはいけません。会話が混ざり、他人の結果を受け取ることがあります。

## N+1 問題

注文を 200 件表示し、それぞれに利用者の名前を添えます。

```ruby
# ch23/n_plus_one.rb
# 使い方: DATABASE_URL=postgresql://localhost/shop_big ruby ch23/n_plus_one.rb
require_relative "database"

db = Database.connect
orders = db.exec("SELECT id, customer_id FROM orders ORDER BY id DESC LIMIT 200").to_a

def measure(label)
  started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
  names = yield
  puts format("%-24s %5.1f ミリ秒（%d 件）", label, (Process.clock_gettime(Process::CLOCK_MONOTONIC) - started) * 1000, names.size)
end

measure("1 件ずつ 200 回") do
  orders.map { |order| db.exec_params("SELECT name FROM customers WHERE id = $1", [order["customer_id"]]).first["name"] }
end

measure("まとめて 1 回") do
  ids = orders.map { |order| order["customer_id"] }.uniq
  found = db.exec_params("SELECT id, name FROM customers WHERE id = ANY($1::bigint[])", [ids])
  by_id = found.to_h { |row| row.values_at("id", "name") }
  orders.map { |order| by_id.fetch(order["customer_id"]) }
end
```

```text
1 件ずつ 200 回               15.6 ミリ秒（200 件）
まとめて 1 回                   1.0 ミリ秒（200 件）
```

1 回の一覧に対して、件数の N 回だけ問い合わせが増えるので、N+1 と呼びます。1 回ずつは速いので、手元では気づきません。サーバーとデータベースの間が 1 ミリ秒離れると、200 回で 200 ミリ秒が加わります。

直し方は 2 つです。`JOIN` で 1 回にするか、`id` を集めて `ANY` でまとめて引くか。第 11 章の「先に索引を作る」と同じ考え方です。Rails の `includes` は、2 つ目の方法を自動で行います（第 27 章）。

## データベースを使うテスト

テストのたびにデータが残ると、2 回目に結果が変わります。トランザクションを始めてからテストを動かし、最後に必ず取り消します。

```bash
createdb orders_test
psql orders_test -f ch20/schema.sql
export TEST_DATABASE_URL=postgresql://localhost/orders_test
```

```ruby
# ch23/database_test_case.rb
require "minitest/autorun"
require_relative "database"

# テストごとにトランザクションを始め、終わったら必ず元に戻す
class DatabaseTestCase < Minitest::Test
  def setup
    @db = Database.connect(ENV.fetch("TEST_DATABASE_URL"))
    @db.exec("BEGIN")
  end

  def teardown
    @db.exec("ROLLBACK")
    @db.close
  end

  def insert_customer(name = "山田", email: "#{name}@example.com")
    @db.exec_params("INSERT INTO customers (name, email) VALUES ($1, $2) RETURNING id", [name, email]).first["id"]
  end

  def insert_product(name, price:, stock: 10)
    sql = "INSERT INTO products (name, price, stock) VALUES ($1, $2, $3) RETURNING id"
    @db.exec_params(sql, [name, price, stock]).first["id"]
  end
end
```

```ruby
# ch23/order_repository_test.rb
require_relative "database_test_case"
require_relative "order_repository"

class OrderRepositoryTest < DatabaseTestCase
  def setup
    super
    @orders = OrderRepository.new(@db)
    @customer = insert_customer
    @apple = insert_product("りんご", price: 150, stock: 3)
    @milk = insert_product("牛乳", price: 220, stock: 1)
  end

  def stock(id) = @db.exec_params("SELECT stock FROM products WHERE id = $1", [id]).first["stock"]

  def test_注文して取り出す
    order = @orders.find(@orders.place(customer_id: @customer, items: { @milk => 1, @apple => 2 }))
    assert_equal 520, order["total"]
    assert_equal %w[りんご 牛乳], order["items"].map { |item| item["name"] }
    assert_equal 1, stock(@apple)
  end

  def test_値上げしても過去の合計は変わらない
    id = @orders.place(customer_id: @customer, items: { @apple => 1 })
    @db.exec_params("UPDATE products SET price = 999 WHERE id = $1", [@apple])
    assert_equal 150, @orders.find(id)["total"]
  end

  def test_一つでも足りなければ何も残らない
    assert_raises(OrderRepository::OutOfStock) do
      @orders.place(customer_id: @customer, items: { @apple => 1, @milk => 2 })
    end
    assert_equal 0, @db.exec("SELECT count(*) FROM orders").first["count"]
    assert_equal 3, stock(@apple)
  end

  def test_いない注文
    assert_raises(OrderRepository::NotFound) { @orders.find(0) }
  end
end
```

テストの中で `place` を呼ぶと、トランザクションが入れ子になります。`Database.transaction` は、すでに中にいれば `SAVEPOINT` という目印を置き、そこまでだけを取り消します。Rails のテストも、同じ仕組みで動いています。

開発用とテスト用のデータベースは、必ず分けてください。テストが、開発中のデータを消すことがあります。

## 表の変更を管理する

本番のデータベースに、手で `ALTER TABLE` を打つのは危険です。どの環境に、何を実行したかが分からなくなります。

変更を 1 つずつファイルにして、番号の順に実行し、実行したものを記録する。この仕組みをマイグレーションと呼びます。演習 23-4 で作ります。Rails には、最初から付いています（第 26 章）。

## まとめ

- 値は `$1` で渡す。列の名前は、使ってよいものの表から選ぶ
- トランザクションは、例外が起きても必ず取り消される形で囲む
- 接続は使い回す。数は、台数 × ワーカー × スレッド
- N+1 は、`JOIN` か `ANY` でまとめて直す
- テストはトランザクションの中で動かし、最後に取り消す

## 演習課題

### 23-1 ★ 安全なものを選ぶ

`params` は利用者の入力です。安全なものはどれですか。危ないものは、直し方を書いてください。

```ruby
① db.exec_params("SELECT * FROM products WHERE id = $1", [params["id"]])
② db.exec("SELECT * FROM products WHERE id = #{params["id"].to_i}")
③ db.exec("SELECT * FROM products ORDER BY #{params["sort"]}")
④ db.exec_params("SELECT * FROM products WHERE name LIKE $1", ["%#{params["q"]}%"])
⑤ db.exec_params("SELECT * FROM products ORDER BY $1", [params["sort"]])
```

### 23-2 ★ 接続を数える

サーバー 3 台で、それぞれワーカー 4 つ、スレッド 5 本。ジョブを処理するプロセスが 2 つあり、それぞれスレッド 10 本です。`max_connections` は 100 です。

1. いま、最大で何本の接続を使いますか
2. アクセスが増えたので、サーバーを 6 台にします。何が起きますか
3. 台数を増やす前に、できることを 2 つ挙げてください

### 23-3 ★★ 条件の組み合わせで探す

どの条件も省ける商品検索を書いてください。SQL を組み立てながら、値はすべて `$1`、`$2` … で渡します。

```ruby
# ch23/product_search_test.rb
require_relative "database_test_case"
require_relative "product_search"

class ProductSearchTest < DatabaseTestCase
  def setup
    super
    insert_product("りんごジュース", price: 300)
    insert_product("青りんご", price: 180, stock: 0)
    insert_product("100%ジュース", price: 250)
  end

  def names(**conditions) = ProductSearch.new(@db).call(**conditions).map { |row| row["name"] }

  def test_条件がなければ全部を新しい順に
    assert_equal %w[100%ジュース 青りんご りんごジュース], names
  end

  def test_条件を組み合わせる
    assert_equal %w[青りんご りんごジュース], names(keyword: "りんご", sort: "price")
    assert_equal %w[りんごジュース], names(keyword: "りんご", in_stock: true)
    assert_equal %w[100%ジュース], names(price: 200..280)
    assert_equal %w[100%ジュース りんごジュース], names(price: 200.., sort: "price")
  end

  def test_記号もただの文字として探す
    assert_equal %w[100%ジュース], names(keyword: "0%")
    assert_empty names(keyword: "' OR 1=1 --")
  end

  def test_知らない並び順は断る
    assert_raises(ArgumentError) { names(sort: "price; DROP TABLE products") }
  end
end
```

### 23-4 ★★ マイグレーション

```ruby
# ch23/migrator_test.rb
require "tmpdir"
require_relative "database_test_case"
require_relative "migrator"

class MigratorTest < DatabaseTestCase
  def setup
    super
    # 空の場所で試す
    @db.exec("CREATE SCHEMA scratch; SET LOCAL search_path = scratch")
    @dir = Dir.mktmpdir
    write("001_create_notes.sql", "CREATE TABLE notes (id bigint PRIMARY KEY);")
    write("002_add_title.sql", "ALTER TABLE notes ADD COLUMN title text;")
  end

  def teardown
    super
    FileUtils.remove_entry(@dir)
  end

  def write(name, sql) = File.write("#{@dir}/#{name}", sql)
  def migrate = Migrator.new(@db, @dir).run

  def columns
    @db.exec("SELECT column_name FROM information_schema.columns WHERE table_schema = 'scratch' AND table_name = 'notes'")
       .map { |row| row["column_name"] }.sort
  end

  def test_番号の順に実行する
    assert_equal %w[001_create_notes 002_add_title], migrate
    assert_equal %w[id title], columns
  end

  def test_実行済みのものは飛ばす
    migrate
    write("003_add_body.sql", "ALTER TABLE notes ADD COLUMN body text;")
    assert_equal %w[003_add_body], migrate
    assert_empty migrate
  end

  def test_失敗したファイルは何も残さない
    write("003_broken.sql", "ALTER TABLE notes ADD COLUMN body text; ALTER TABLE nothing ADD COLUMN x text;")
    error = assert_raises(Migrator::Error) { migrate }
    assert_includes error.message, "003_broken"
    assert_equal %w[id title], columns
  end
end
```

`BEGIN` の中で `CREATE TABLE` を実行しても取り消せるのは、PostgreSQL の大きな強みです。2 台のサーバーが同時に実行しても壊れないように、`pg_advisory_lock` も調べて使ってください。

### 23-5 ★★ まとめて入れる

2 万件の商品を、次の 3 つの方法で入れ、時間を比べてください。

1. 1 行ずつ `INSERT` する
2. 1,000 行をまとめて 1 つの `INSERT` にする
3. `COPY` を使う（`PG::Connection#copy_data`）

**使い方のまとめ**

- `[1, 2, 3, 4, 5].each_slice(2).to_a` → `[[1, 2], [3, 4], [5]]`：決まった数ずつに分ける
- `[["りんご", 150], ["牛乳", 220]].flatten` → `["りんご", 150, "牛乳", 220]`：入れ子の配列を、平らにする

`COPY` は、`copy_data` のブロックの中で、1 行ずつ送ります。

```ruby
encoder = PG::TextEncoder::CopyRow.new
db.copy_data("COPY products (name, price, stock) FROM STDIN", encoder) do
  db.put_copy_data(["りんご", "150", "10"])   # 値は、文字列にして渡す
end
```

### 23-6 ★★★ 小さな ActiveRecord

クラスを 1 行書くだけで、表の列がメソッドになる `MiniRecord` を作ります。第 2 部のメタプログラミングと、第 4 部の SQL が、ここで合わさります。

```ruby
# ch23/mini_record_test.rb
require_relative "database_test_case"
require_relative "mini_record"

class MiniRecordTest < DatabaseTestCase
  class Product < MiniRecord; end

  def setup
    super
    MiniRecord.connection = @db
    @apple = Product.create(name: "りんご", price: 150, stock: 3)
    @milk = Product.create(name: "牛乳", price: 220, stock: 0)
  end

  def test_クラス名から表を決め_列をメソッドにする
    assert_equal "products", Product.table_name
    found = Product.find(@apple.id)
    assert_equal ["りんご", 150], [found.name, found.price]
    assert_raises(NoMethodError) { found.color }
  end

  def test_条件をつなげられる
    assert_equal %w[牛乳], Product.where(price: 200..).map(&:name)
    assert_equal %w[りんご 牛乳], Product.where(name: %w[牛乳 りんご]).order(:price).map(&:name)
    assert_equal %w[牛乳], Product.where(stock: 0).where(price: 220).limit(1).map(&:name)
  end

  def test_必要になるまで問い合わせない
    log = []
    MiniRecord.logger = ->(sql) { log << sql }
    query = Product.where(price: 150)
    assert_empty log
    query.to_a
    assert_equal ["SELECT * FROM products WHERE price = $1"], log
  ensure
    MiniRecord.logger = nil
  end

  def test_変えて保存する
    @apple.price = 180
    @apple.save
    assert_equal 180, Product.find(@apple.id).price
  end

  def test_見つからない
    assert_raises(MiniRecord::RecordNotFound) { Product.find(0) }
  end

  def test_知らない列では探せない
    assert_raises(ArgumentError) { Product.where("1=1; --": 1).to_a }
  end
end
```

これが書けたら、Rails のモデルを「魔法」と感じることは、もうないはずです。

**使い方のまとめ**

- `case value when Range then …`：範囲かどうかで分ける。`nil`、`Array`、`Range` のように、種類を並べられる
- `(1..)` の `begin` と `end`：始まりと終わり。書いていなければ `nil`
- `(1...3).exclude_end?` → `true`：`...` で書いた、終わりを含まない範囲か

---

[前へ：第22章 トランザクション](ch22-transactions.md) ｜ [目次](../README.md) ｜ [次へ：第4部 総合演習](capstone.md)
