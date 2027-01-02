# 第 3 部　総合演習

## 課題：メモ帳アプリ

自作の Mikan の上に、毎日使えるメモ帳を作ります。書く、読む、直す、消す、探すがそろった、初めての「ふつうの Web アプリ」です。

```bash
export SESSION_SECRET=$(ruby -rsecurerandom -e 'puts SecureRandom.hex(64)')
bundle exec puma memo/config.ru -b tcp://127.0.0.1:9292
```

### 画面

| メソッドとパス | すること |
| --- | --- |
| `GET /notes` | 一覧。更新の新しい順に 10 件ずつ。`q` で題名と本文を探し、`page` でページを選ぶ |
| `GET /notes/new`、`POST /notes` | 新しく書く。成功したら、書いたメモの画面へ移る |
| `GET /notes/:id` | 1 件を読む |
| `GET /notes/:id/edit`、`PATCH /notes/:id` | 書き直す |
| `DELETE /notes/:id` | 消して、一覧へ移る |

### API

| メソッドとパス | 返すもの |
| --- | --- |
| `GET /api/notes` | `{"notes": [{"id", "title", "body", "updated_at"}, …]}` |
| `GET /api/notes/:id` | 1 件。なければ 404 で `{"error": {"code": "not_found", "message": "…"}}` |

### 決まり

- 題名は 1〜100 文字、本文は 10,000 文字まで。違反は 422 で、入力を残したまま理由を見せる
- メモは 1 つの JSON ファイルに保存する。場所は環境変数 `NOTES_FILE` で変えられる。複数のワーカーから同時に書いても壊れない
- 書き込みには、すべて CSRF の合言葉を求める
- どんな `page` や `q` が来ても、500 にしない
- `ETag` を付け、変わっていなければ 304 を返す
- 応答に `x-request-id` を付け、第 2 部の `logstat` で読める形のログを書く

## フォルダの形

```text
memo/
├── config.ru                 ミドルウェアとルート
├── note_store.rb             保存。第 12 章の AtomicFile を使う
├── notes_controller.rb       画面
├── api_controller.rb         JSON
├── views/layout.html.erb
├── views/notes/              index、show、new、edit、_form
└── test/acceptance_test.rb
```

これまでに書いた部品を、`require_relative` で読み込んで使います。

| 部品 | 作った場所 |
| --- | --- |
| `AtomicFile` | 演習 12-6 |
| `AccessLog`、`RequestId` | 第 15 章 |
| `Etag` | 演習 15-5 |
| `CsrfProtection` | 演習 17-5 |
| Mikan | 第 17 章 |

飛ばした演習があれば、解答のコードを使って構いません。

## 進め方

1. `NoteStore` を書く。`create`・`search`・`find` を、`irb` で呼んで確かめる
2. 一覧と新規作成だけを動かす。合言葉はあとで足す
3. 1 件の表示、編集、削除を足す
4. ミドルウェアを重ねる。順番の理由を、コメントに書いておく
5. API を足す

テストは、上から 1 つずつ通します。`-i /書いた/` のように、名前で絞り込めます。

## 使い方のまとめ

- `25.ceildiv(10)` → `3`：割り算をして、切り上げる。全部で何ページかが分かる
- `99.clamp(1, 3)` → `3`：範囲からはみ出した数を、端の数にする
- `(1..25).to_a.slice(20, 10)` → `[21, 22, 23, 24, 25]`：20 番目から、10 件まで取り出す
- `Integer("abc", 10, exception: false) || 1` → `1`：数でなければ、代わりの数にする
- `Time.now.utc.iso8601(6)`：時刻を、世界共通の形の文字にする。`6` は、秒より下の桁の数。`require "time"` が要る

## 受け入れテスト

`Browser` は、画面を操作する人の代わりです。Cookie を覚え、フォームに埋め込まれた合言葉を読み取って送ります。

```ruby
# memo/test/acceptance_test.rb
require "json"
require "minitest/autorun"
require "rack"
require "tmpdir"

# 画面を操作する人の代わり。Cookie を覚え、フォームの合言葉を送る
class Browser
  attr_reader :response

  def initialize(app)
    @client = Rack::MockRequest.new(Rack::Lint.new(app))
    @cookie = ""
  end

  def get(path, headers = {}) = request("GET", path, headers)

  def submit(verb, path, fields = {})
    token = @response.body[/name="csrf_token" value="(\h+)"/, 1]
    request("POST", path, params: { "_method" => verb, "csrf_token" => token }.merge(fields))
  end

  def follow = get(@response["location"])
  def body = @response.body.dup.force_encoding("UTF-8")

  private

  def request(verb, path, options)
    @response = @client.request(verb, path, { "HTTP_COOKIE" => @cookie }.merge(options))
    @cookie = Array(@response.headers["set-cookie"]).first&.split(";")&.first || @cookie
    @response
  end
end

class MemoAcceptanceTest < Minitest::Test
  def setup
    @dir = Dir.mktmpdir
    ENV["NOTES_FILE"] = "#{@dir}/notes.json"
    ENV["SESSION_SECRET"] = "t" * 64
    ENV["APP_ENV"] = "test"
    @browser = start
  end

  def teardown = FileUtils.remove_entry(@dir)

  # アプリを起動し直す
  def start
    app = nil
    capture_io { app = Rack::Builder.parse_file(File.expand_path("../config.ru", __dir__)) }
    Browser.new(app)
  end

  def write(title, body = "本文")
    @browser.get("/notes/new")
    @browser.submit("POST", "/notes", "title" => title, "body" => body)
  end

  def test_書いたメモを読める
    assert_equal 303, write("買い物", "牛乳\n卵").status
    @browser.follow
    assert_includes @browser.body, "買い物"
    assert_includes @browser.body, "牛乳"
    assert_includes @browser.body, "保存しました"
    refute_includes @browser.get("/notes").body.force_encoding("UTF-8"), "保存しました"
  end

  def test_入力の誤りは422で入力を残す
    assert_equal 422, write("", "消えないで").status
    assert_includes @browser.body, "消えないで"
    assert_includes @browser.body, "1〜100 文字"
    assert_equal 422, write("あ" * 101).status
  end

  def test_タグを書かれても動かない
    write("<script>x</script>", "<img src=x>")
    @browser.follow
    refute_includes @browser.body, "<script>x"
    refute_includes @browser.body, "<img src=x>"
  end

  def test_編集と削除
    path = write("古い").headers["location"]
    @browser.get("#{path}/edit")
    @browser.submit("PATCH", path, "title" => "新しい", "body" => "")
    assert_includes @browser.follow.body.force_encoding("UTF-8"), "新しい"
    @browser.submit("DELETE", path)
    assert_equal 404, @browser.get(path).status
  end

  def test_検索とページ送り
    12.times { |i| write("メモ#{i}", i == 3 ? "牛乳を買う" : "") }
    @browser.get("/notes")
    assert_equal 10, @browser.body.scan("<li>").size
    assert_includes @browser.body, "メモ11"
    @browser.get("/notes?page=2")
    assert_equal 2, @browser.body.scan("<li>").size
    @browser.get("/notes?#{URI.encode_www_form(q: "牛乳")}")
    assert_equal 1, @browser.body.scan("<li>").size
    assert_includes @browser.body, "メモ3"
  end

  def test_おかしなページ番号でも落ちない
    %w[0 -1 abc 999999].each { |page| assert_equal 200, @browser.get("/notes?page=#{page}").status, page }
    assert_equal 200, @browser.get("/notes?page[]=1&q[a]=b").status
  end

  def test_再起動しても残る
    write("残る")
    @browser = start
    assert_includes @browser.get("/notes").body.force_encoding("UTF-8"), "残る"
  end

  def test_合言葉のない送信を断る
    @browser.get("/notes/new")
    assert_equal 403, @browser.submit("POST", "/notes", "title" => "x", "csrf_token" => "ちがう").status
  end

  def test_JSONで取り出す
    id = write("買い物").headers["location"][/\d+/].to_i
    response = @browser.get("/api/notes/#{id}")
    assert_equal "application/json", response["content-type"]
    note = JSON.parse(response.body)
    assert_equal [id, "買い物"], note.values_at("id", "title")
    assert_match(/\A\d{4}-\d\d-\d\dT.+(Z|[+-]\d\d:\d\d)\z/, note["updated_at"])
    assert_equal([id], JSON.parse(@browser.get("/api/notes").body).fetch("notes").map { it["id"] })
  end

  def test_JSONでは404もJSON
    response = @browser.get("/api/notes/999")
    assert_equal [404, "application/json"], [response.status, response["content-type"]]
    assert_equal "not_found", JSON.parse(response.body).dig("error", "code")
  end

  def test_変わっていなければ304
    write("買い物")
    tag = @browser.get("/api/notes")["etag"]
    assert_equal 304, @browser.get("/api/notes", "HTTP_IF_NONE_MATCH" => tag).status
  end

  def test_リクエストIDが付く
    assert_match(/\A\h{8}-/, @browser.get("/notes")["x-request-id"])
  end
end
```

```bash
bundle exec ruby memo/test/acceptance_test.rb
```

## 仕上げに試すこと

1. `-w 2` でワーカーを 2 つにし、2 つのブラウザから同時にメモを書いてください。両方残りますか
2. サーバーのログを `logstat` に渡し、いちばん遅い画面を調べてください
3. `memo/note_store.rb` は、読むたびにファイル全体を読みます。メモが 10 万件になったら、何が起きるでしょうか。`logstat` の数字で確かめてください。この不満が、第 4 部の出発点になります

## 修了チェック

何も見ずに、声に出して説明できたらチェックを付けてください。詰まったら、かっこの章に戻ります。

- [ ] スレッドを増やすと速くなる処理と、ならない処理の違い（第 14 章）
- [ ] 在庫が 1 つなのに 10 個売れる理由（第 14 章）
- [ ] デッドロックが起きる条件と、防ぎ方（第 14 章）
- [ ] ワーカーとスレッドの数を決める計算（第 14 章）
- [ ] Rack の 3 つの約束（第 15 章）
- [ ] `use` の順番を入れ替えると、何が変わるか（第 15 章）
- [ ] 404 と 405 の違い（第 16 章）
- [ ] エスケープしても危ない場所（第 16 章）
- [ ] 書き込みのあとに、303 で移動させる理由（第 16 章）
- [ ] コントローラの `@todos` が、ビューで読める仕組み（第 17 章）
- [ ] 署名で防げることと、防げないこと（第 17 章）

全部に答えられたら、第 3 部は修了です。次の第 4 部では、ファイルに代わる保存先として、データベースを学びます。

---

[前へ：第17章 ミニフレームワーク](ch17-mini-framework.md) ｜ [目次](../README.md) ｜ [次へ：第3部 解答](answers.md)
