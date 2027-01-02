# 第 40 章　代表的な脆弱性：入力を信じない

## この章のゴール

- 多くの脆弱性に共通する原因を、1 文で言える
- SQL、HTML、URL、ファイルの場所で、それぞれ正しい守り方を選べる
- Rails が守ってくれる範囲と、自分で守る範囲を見分けられる
- 利用者が決めた URL へ、サーバーから安全に取りに行ける
- 安全なことを、テストで残せる

## iOS の視点

アプリの入力欄に文字を入れるのは、その端末の持ち主です。変な文字を入れても、困るのは本人だけでした。

サーバーは違います。入力は、世界中の誰からでも届きます。しかも、1 人が入れた文字が、**ほかの全員の画面に出ます**。`curl` で送れば、画面の入力制限も通りません。

`WKWebView` の `evaluateJavaScript` に文字列を埋め込み、引用符が入っていて壊れた経験はありませんか。この章で扱うのは、それと同じ種類の失敗です。

### 始める前の約束

この章の確かめ方は、**自分のアプリにだけ**試してください。許可なくほかの人のサイトで試すと、調べるだけのつもりでも、法律に触れることがあります。

## 文字が、命令に化ける

![SQL、HTML、URL、ファイルの場所、通信。行き先ごとに起きることと守り方が違う](../images/ch40-1.png)

どれも、原因は 1 つです。**ただの文字として渡したはずのものが、命令として読まれる。**

守り方も、3 つしかありません。

1. **混ぜない。** 命令と文字を、別々に渡す
2. **変換する。** 混ぜるしかないときは、行き先に合わせて、記号を無害な形に直す
3. **選ばせる。** 決まった選択肢の中からだけ選ぶ

入力の段階で「危ない記号を消す」のは、よい方法ではありません。`O'Brien` さんの名前も、`1 < 2` という題名も壊れます。何が危ないかは、行き先で変わるからです。

**動かせる図**：[命令に化ける文字](https://kimiaki704.github.io/ruby-learning/part08/ch40-vulnerabilities.html#ch40-escape)

### SQL

```ruby
# 直す前。使わないこと
Task.where("title = '#{params[:title]}'")

# 直した後。値は、SQL とは別に渡される
Task.where(title: params[:title])
Task.where("title LIKE ?", "%#{Task.sanitize_sql_like(params[:q])}%")
```

文字列に `#{}` で埋め込むと、引用符 1 つで条件の形が変わります。全員分が見えたり、書き換えられたりします（SQL インジェクション）。`?` なら、値は最後まで値のままです（第 23 章）。

気をつけるのは、`?` で渡せない所です。列の名前と、`ASC`・`DESC` がそうです。`order`、`group`、`pluck`、`Arel.sql` に利用者の文字を渡さず、**表から選びます**（演習 40-4）。

### HTML

ERB の `<%= %>` は、`<` を `&lt;` に変換して出します。だから、題名に `<script>` と書かれても、ただの文字として見えます。

穴があくのは、変換を自分で止めた所です（XSS）。ほかの人の JavaScript が、ログイン中の全員の画面で動きます。

- `raw`、`html_safe`、`<%==` を使った所
- JavaScript の `innerHTML`（第 33 章）
- `<script>` の中に、ERB で値を埋めた所

自分のアプリを探してみてください。何も出なければ合格です。

```bash
grep -rnE "\braw\b|html_safe|<%==|innerHTML" app
```

### URL

タスクに「参考の URL」を付けられるようにします。画面ではリンクになります。

ここに、変換だけでは防げない穴があります。`javascript:` で始まる URL には、危ない記号が 1 つも入っていません。それでも、押すと JavaScript が動きます。そこで、保存するときに、始まりを確かめます。

```ruby
# app/models/concerns/referenced.rb
# 参考の URL。画面ではリンクになるので、http と https だけを受け取る
module Referenced
  extend ActiveSupport::Concern

  included do
    normalizes :reference_url, with: ->(url) { url.strip.gsub(/[^[:ascii:]]/) { |char| ERB::Util.url_encode(char) }.presence }
    validates :reference_url, length: { maximum: 2_000 }
    validate :reference_url_is_http, if: :reference_url
  end

  private

  def reference_url_is_http
    uri = URI.parse(reference_url)
    errors.add(:reference_url, :invalid) unless uri.is_a?(URI::HTTP) && uri.host.present? && uri.userinfo.nil?
  rescue URI::InvalidURIError
    errors.add(:reference_url, :invalid)
  end
end
```

「`javascript:` で始まるものを断る」とは書いていません。大文字や空白を混ぜる抜け道が、いくつもあるからです。**だめなものを並べず、よいものを決める。** これは、ほかの守りでも同じです。

```ruby
# test/integration/reference_test.rb
require "test_helper"

class ReferenceTest < ActionDispatch::IntegrationTest
  setup { sign_in_as users(:yamada) }

  test "http と https の URL は、リンクになる" do
    save_reference " https://example.com/milk?a=1&b=2 "
    get task_url(tasks(:milk))
    link = css_select("dd a").first
    assert_equal ["https://example.com/milk?a=1&b=2"] * 2, [link["href"], link.text]

    tasks(:milk).update_column(:reference_title, "牛乳の<b>選び方</b>")
    get task_url(tasks(:milk))
    assert_dom "dd a", "牛乳の<b>選び方</b>"
    assert_dom "dd a b", false
  end

  test "押すと何かが動く URL や、形のおかしなものは断る" do
    ["javascript:alert(1)", "JavaScript:alert(1)", " \tjavascript:alert(1)", "data:text/html,<script>alert(1)</script>",
     "//example.com/", "https://", "https://yamada:pass@example.com/", "file:///etc/passwd", "example.com"].each do |url|
      save_reference url
      assert_response 422, url
    end
  end

  test "日本語の URL も入れられる。空にすると消える" do
    save_reference "https://example.com/牛乳"
    assert_equal "https://example.com/%E7%89%9B%E4%B9%B3", tasks(:milk).reload.reference_url
    save_reference ""
    assert_nil tasks(:milk).reload.reference_url
  end

  test "URL を変えると、題名を取りに行くジョブが 1 つ入る" do
    assert_enqueued_with(job: FetchReferenceTitleJob, args: [tasks(:milk), "https://example.com/"]) { save_reference "https://example.com/" }
    assert_no_enqueued_jobs(only: FetchReferenceTitleJob) { patch task_url(tasks(:milk)), params: { task: { title: "豆乳" } } }
  end

  private

  def save_reference(url) = patch(task_url(tasks(:milk)), params: { task: { reference_url: url } })
end
```

## よそのサイトから、勝手に押される

![よそのサイトのページが、利用者のブラウザに勝手な送信をさせる](../images/ch40-2.png)

**動かせる図**：[CSRF](https://kimiaki704.github.io/ruby-learning/part08/ch40-vulnerabilities.html#ch40-csrf)

ログイン中の人が、よそのサイトを開いたとします。そのページは、あなたのアプリへの送信を、裏で行えます。ブラウザが Cookie を付けて送ると、サーバーには本人の操作に見えます（CSRF）。

Rails のフォームには、毎回違う印（`authenticity_token`）が入っています。よそのサイトは、その印を読めません。印のない送信は断られます。

守りは、もう 1 つあります。ログインの Cookie に付けた `SameSite=Lax` です。よそのサイトからの `POST` には、Cookie が付きません（第 37 章）。

```ruby
# test/integration/csrf_test.rb
require "test_helper"

class CsrfTest < ActionDispatch::IntegrationTest
  # テストでは、ふだん検査を切ってある。ここだけ本番と同じにする
  setup do
    sign_in_as users(:yamada)
    ActionController::Base.allow_forgery_protection = true
  end

  teardown { ActionController::Base.allow_forgery_protection = false }

  test "ログインしていても、印のない送信は受け付けない" do
    assert_no_difference -> { Project.count } do
      delete project_url(projects(:home))
      assert_response 422
    end
  end

  test "画面から受け取った印を付ければ、受け付ける" do
    get edit_project_url(projects(:home))
    token = css_select("form[action='#{project_path(projects(:home))}'] input[name=authenticity_token]").first["value"]
    patch project_url(projects(:home)), params: { project: { name: "家" }, authenticity_token: token }
    assert_redirected_to project_url(projects(:home))
  end

  test "API は、Cookie では動かない" do
    delete api_v1_task_url(tasks(:milk))
    assert_response :unauthorized
  end
end
```

自分で守る所は 2 つです。

- **`GET` で、何かを変えない。** `GET` は印の検査がなく、`Lax` の Cookie も付きます
- **`skip_forgery_protection` を書かない。** 必要に見えたら、API として分けるべき所かもしれません。API は Cookie を見ないので、CSRF は起きません

## サーバーに、お使いをさせられる

参考の URL を入れたら、そのページの題名を取ってきて、リンクの文字にしたくなりました。サーバーから `Net::HTTP` で取りに行けばよさそうです。

ここで立ち止まってください。URL を決めるのは利用者で、**取りに行くのは、内側にいるサーバー**です。

- `http://localhost:9200/`：同じ機械で動く、外には見せていないサービス
- `http://192.168.0.10/`：社内の管理画面
- `http://169.254.169.254/`：クラウドの、その機械だけに合い言葉を渡す窓口

外からは届かない場所に、代わりに行かせることができます（SSRF）。大きな情報漏れの原因にもなっています。

守りは、次のように重ねます。

1. `http` と `https`、80 番と 443 番だけにする
2. 名前から番地を調べ、**外の番地のときだけ**つなぐ
3. 調べた番地へ、そのままつなぐ。もう一度名前から調べると、そのあいだに答えを変えられる
4. 転送されたら、1 からやり直す。最初は外で、転送先が内側ということがある
5. 時間と大きさに、上限を付ける
6. 取ってきた文字も、利用者の入力と同じように疑う

外の番地かどうかは、次のように見分けます。

```ruby
# app/models/public_address.rb
# インターネットの向こう側の番地か。自分の機械や、社内の機械の番地なら false
module PublicAddress
  # 外の誰かを指すことのない番地。RFC 6890 の一覧から
  RESERVED = %w[
    0.0.0.0/8 10.0.0.0/8 100.64.0.0/10 127.0.0.0/8 169.254.0.0/16 172.16.0.0/12 192.0.0.0/24 192.0.2.0/24
    192.88.99.0/24 192.168.0.0/16 198.18.0.0/15 198.51.100.0/24 203.0.113.0/24 224.0.0.0/4 240.0.0.0/4
    2001::/23 2001:db8::/32 2002::/16 3fff::/20
  ].map { |range| IPAddr.new(range) }.freeze
  GLOBAL_IPV6 = IPAddr.new("2000::/3")

  def self.include?(address)
    # ::ffff:127.0.0.1 のような書き方は、native で 127.0.0.1 に直す
    ip = IPAddr.new(address.to_s.split("%").first).native
    return false if ip.ipv6? && !GLOBAL_IPV6.include?(ip)

    RESERVED.none? { |range| range.family == ip.family && range.include?(ip) }
  end
end
```

```ruby
# test/models/public_address_test.rb
require "test_helper"

class PublicAddressTest < ActiveSupport::TestCase
  test "外の番地だけを通す" do
    ["8.8.8.8", "93.184.215.14", "2606:4700::1111"].each { |ip| assert PublicAddress.include?(ip), ip }
  end

  test "自分の機械、社内、クラウドの管理用の番地は通さない" do
    %w[127.0.0.1 127.8.8.8 0.0.0.0 10.0.0.5 172.31.0.1 192.168.1.1 169.254.169.254 100.64.0.1 224.0.0.1 255.255.255.255
       ::1 :: fe80::1 fc00::1 ::ffff:127.0.0.1 ::ffff:10.0.0.1 64:ff9b::7f00:1 2002:7f00:1:: 2001:db8::1].each do |ip|
      assert_not PublicAddress.include?(ip), ip
    end
  end
end
```

残りは、演習 40-6 で組み立てます。取りに行くのはジョブに任せ、利用者を待たせません。

```ruby
# app/models/task.rb に足す
before_save -> { self.reference_title = nil }, if: :reference_url_changed?
after_save_commit -> { FetchReferenceTitleJob.perform_later(self, reference_url) },
  if: -> { saved_change_to_reference_url? && reference_url }
```

クラウドの側でも、サーバーから出てよい行き先を絞れます。コードの守りが破れたときの、2 枚目の壁になります。

## ファイルとコマンド

`send_file "files/#{params[:name]}"` のような書き方は、`../../config/master.key` と送られると、決めた場所の外が読めてしまいます。

いちばんよいのは、**利用者の文字を、場所に使わないこと**です。番号で受け取り、場所はデータベースから取り出します。どうしても名前で受け取るなら、演習 40-3 のように確かめます。

ほかのプログラムを呼ぶときは、1 つの文字列にせず、分けて渡します。

```ruby
# 直す前。使わないこと。シェルが、; や $( ) を命令として読む
system("convert #{path} thumb.png")

# 直した後。シェルを通さないので、path はただの文字のまま届く
system("convert", path, "thumb.png", exception: true)
```

## 早見表

| 行き先 | Rails が守ること | 自分で守ること |
| --- | --- | --- |
| SQL | `where(title: …)`、`?` | 列名と並び順は、表から選ぶ |
| HTML | `<%= %>` の変換 | `raw` と `html_safe` を使わない |
| リンクの URL | なし | `http` と `https` だけを保存する |
| 送信 | 印と `SameSite` | `GET` で変えない |
| 転送（`redirect_to`） | よそのサイトへは、例外で止める | `allow_other_host: true` に利用者の値を渡さない |
| ファイル | なし | 番号で探す。名前なら、場所を確かめる |
| コマンド | なし | 引数を分けて渡す |
| 通信 | なし | 外の番地だけ。上限を付ける |
| CSV | なし | `=` などで始まる文字を無害にする（第 5 部の総合演習） |

「なし」の行が、あなたの仕事です。

## まとめ

- 原因は 1 つ。文字が、命令として読まれること
- 混ぜない、行き先に合わせて変換する、選ばせる
- だめなものを並べず、よいものを決める
- 変更は `POST` 以降で。印と `SameSite` の両方で守る
- 利用者の決めた場所へ行くときは、外の番地か、毎回確かめる

## 演習課題

### 40-1 ★ 種類と直し方

どれも、直すためのコードです。何が起きるかと、直し方を答えてください。

```ruby
Project.order(params[:sort])                                  # 1
redirect_to params[:return_to], allow_other_host: true        # 2
send_file "storage/#{params[:name]}"                          # 3
system("pdftotext #{upload.original_filename}")               # 4
get "/tasks/:id/complete", to: "completions#create"           # 5
Net::HTTP.get(URI(params[:url]))                              # 6
```

```erb
<%= raw @task.notes %>                                        <%# 7 %>
<%= link_to "ブログ", @user.blog_url %>                       <%# 8 %>
```

### 40-2 ★ CSRF が起きるか

よそのサイトから送らせたとき、それぞれ成功しますか。

1. `SameSite=Lax` の Cookie でログインする画面へ、`POST`
2. 同じ画面の、`GET` で消せるリンク
3. `Authorization` ヘッダーで確かめる API へ、`DELETE`
4. `SameSite=None` の Cookie で、印の検査も切ってある画面へ、`POST`
5. ログインの画面そのもの

### 40-3 ★★ 外へ出さない

決めたフォルダーの中のファイルだけを返す `SafePath` を書いてください。

```ruby
# ch40/safe_path_test.rb
require "minitest/autorun"
require "tmpdir"
require_relative "safe_path"

class SafePathTest < Minitest::Test
  def setup
    @base = Dir.mktmpdir
    { "public/menu.txt" => "献立", "public/2026/note.txt" => "メモ", "public-old/secret.txt" => "秘密", "secret.txt" => "秘密" }.each do |name, text|
      path = File.join(@base, name)
      FileUtils.mkdir_p(File.dirname(path))
      File.write(path, text)
    end
    File.symlink(File.join(@base, "secret.txt"), File.join(@base, "public/link.txt"))
    @finder = SafePath.new(File.join(@base, "public"))
  end

  def teardown = FileUtils.remove_entry(@base)

  def test_中のファイルは_読める
    assert_equal "献立", File.read(@finder.call("menu.txt"))
    assert_equal "メモ", File.read(@finder.call("2026/note.txt"))
    assert_equal "献立", File.read(@finder.call("2026/../menu.txt"))
  end

  def test_外へは出られない
    ["../secret.txt", "2026/../../secret.txt", "/etc/passwd", "~/.ssh/id_ed25519", "link.txt"].each { |name| assert_refused name }
  end

  def test_名前が似ている隣のフォルダーにも_行けない
    assert_refused "../public-old/secret.txt"
  end

  def test_ないもの_フォルダー_おかしな文字も断る
    ["nai.txt", "", ".", "2026", "menu.txt\0.png"].each { |name| assert_refused name }
  end

  private

  def assert_refused(name) = assert_raises(SafePath::Refused, name.inspect) { @finder.call(name) }
end
```

`"public-old"` は、`"public"` で始まる名前です。`start_with?` だけでは足りないことがあります。

**使い方のまとめ**

- `File.realpath("2026/../menu.txt", root)`：`root` から見たパスを、`..` もリンクもたどり終えた形にする。なければ `SystemCallError` の仲間、`\0` が入っていれば `ArgumentError` になる
- `File.file?(path)`：ふつうのファイルか。フォルダーなら `false`

### 40-4 ★★ 並び順を選ばせる

タスクの一覧に、「新しい順」「題名順」「変えた順」を足してください。

```ruby
# test/models/task_sort_test.rb
require "test_helper"

class TaskSortTest < ActiveSupport::TestCase
  setup do
    @tasks = projects(:home).tasks
    tasks(:bill).update_columns(created_at: 1.day.ago, updated_at: 1.minute.ago)
    tasks(:milk).update_columns(created_at: 2.days.ago, updated_at: 1.hour.ago)
  end

  test "名前で、並び順を選べる" do
    assert_equal [tasks(:bill), tasks(:milk)], @tasks.sorted_by("newest")
    assert_equal [tasks(:bill), tasks(:milk)], @tasks.sorted_by("updated")
    assert_equal @tasks.order(:title).to_a, @tasks.sorted_by("title").to_a
  end

  test "知らない名前や、SQL の切れはしは、いつもの順になる" do
    default = @tasks.for_list.to_sql
    [nil, "", "password_digest", "title DESC", "title; DROP TABLE tasks", "(SELECT 1)", ["title"], { "title" => "asc" }].each do |name|
      assert_equal default, @tasks.sorted_by(name).to_sql, name.inspect
    end
  end
end
```

### 40-5 ★★ いやな入力の見本市

次の文字を、文字を受け取る**全部の入口**に流すテストを書いてください。題名、メモ、締め切り、担当、ラベル、絞り込み、URL の番号、ログイン、登録、招待、API の本文とカーソル、そして**ヘッダー**です。どれも 500 にならず、画面には文字のまま出ることを確かめます。

```ruby
NASTY = {
  "タグ" => %(<img src=x onerror="alert(1)">),
  "引用符" => %('"`;--),
  "SQL の記号" => "%' OR 1=1 --",
  "NUL" => "牛乳\u0000",
  "壊れた文字" => "\xE3\x81",
  "長すぎる" => "あ" * 100_000,
  "巨大な数" => "99999999999999999999"
}.freeze
```

正直に言うと、ここまで一緒に作ってきたアプリでも、4 つの入力で 500 になりました。見つけて、直してください。

**使い方のまとめ**

- `"A".ord` → `65`：文字の番号
- `params.to_unsafe_h`：許していない項目も含めて、届いたものを全部 Hash で取り出す。調べるときだけに使う
- `"牛乳\u0000".include?("\0")` → `true`：見えない文字 NUL が入っているか。PostgreSQL は、NUL の入った文字を受け付けない

### 40-6 ★★★ 安全なお使い

`SafeFetch` と、題名を取り出す `LinkPreview` を書いてください。

```ruby
# test/models/safe_fetch_test.rb
require "test_helper"
require "puma"
require "puma/server"

class SafeFetchTest < ActiveSupport::TestCase
  PAGES = {
    "/page" => [200, { "content-type" => "text/html; charset=utf-8" }, ["<title>牛乳の\n選び方</title>"]],
    "/to-page" => [302, { "location" => "/page" }, []],
    "/loop" => [302, { "location" => "/loop" }, []],
    "/to-inside" => [302, { "location" => "http://10.0.0.1/" }, []],
    "/to-file" => [302, { "location" => "file:///etc/passwd" }, []],
    "/image" => [200, { "content-type" => "image/png" }, ["PNG"]],
    "/big" => [200, { "content-type" => "text/html" }, ["あ" * 100_000]],
    "/tag" => [200, { "content-type" => "text/html" }, ["<title>&lt;script&gt;alert(1)&lt;/script&gt;</title>"]]
  }.freeze

  setup do
    @server = Puma::Server.new(->(env) { PAGES.fetch(env["PATH_INFO"]) })
    @server.add_tcp_listener("127.0.0.1", 0)
    @server.run
    @base = "http://127.0.0.1:#{port = @server.connected_ports.first}"
    # このテストの中だけ、自分の機械の 1 つのポートを「外」とみなす
    @fetch = SafeFetch.new(addresses: ["127.0.0.1"], ports: [80, 443, port])
  end

  teardown { @server.stop(true) }

  test "ページを取れる。転送にも付いていく" do
    assert_match "選び方", @fetch.html("#{@base}/page")
    assert_equal "牛乳の 選び方", LinkPreview.new(fetch: @fetch).title("#{@base}/to-page")
  end

  test "ふだんは、自分の機械へは行かない" do
    ["#{@base}/page", "http://127.0.0.1/", "http://localhost/", "http://[::1]/", "http://169.254.169.254/latest/meta-data/",
     "http://2130706433/", "http://0x7f.1/"].each { |url| assert_refused(SafeFetch.new, url) }
  end

  test "転送で、中へ連れて行かれない" do
    %w[/to-inside /to-file /loop].each { |path| assert_refused(@fetch, @base + path) }
  end

  test "HTML でないもの、大きすぎるもの、開いていないポートは断る" do
    %w[/image /big].each { |path| assert_refused(@fetch, @base + path) }
    assert_refused(@fetch, "http://127.0.0.1:1/")
    assert_refused(@fetch, "ftp://127.0.0.1/")
  end

  test "題名の中のタグは、ただの文字として届く" do
    assert_equal "<script>alert(1)</script>", LinkPreview.new(fetch: @fetch).title("#{@base}/tag")
  end

  private

  def assert_refused(fetch, url) = assert_raises(SafeFetch::Refused, url) { fetch.html(url) }
end
```

`http://2130706433/` は、`127.0.0.1` を 1 つの数で書いたものです。文字の形で弾こうとすると、こういう書き方がいくつも抜けます。`Net::HTTP` の `ipaddr=` を使うと、名前はそのままに、つなぐ番地を自分で決められます。

**使い方のまとめ**

```ruby
# 3 つ目の nil は、プロキシを使わないという意味
http = Net::HTTP.new("example.com", 443, nil)
http.use_ssl = true
http.ipaddr = "203.0.113.10"   # つなぐ番地。名前は example.com のまま
http.open_timeout = http.read_timeout = 3

http.start do
  http.request_get("/", "User-Agent" => "MyApp") do |response|
    # 届いた分ずつ、渡ってくる
    response.read_body { |chunk| puts chunk.bytesize }
  end
end
```

- `Addrinfo.getaddrinfo("example.com", nil, nil, :STREAM).map(&:ip_address)`：名前から、番地を全部調べる
- `response.is_a?(Net::HTTPSuccess)`、`response.is_a?(Net::HTTPRedirection)`：200 番台か、300 番台か
- `response.content_type`、`response.type_params["charset"]`：`Content-Type` の、種類と文字コード
- `URI.join("https://example.com/a/b", "../c").to_s` → `"https://example.com/c"`：転送先の書き方をそろえて、完全な URL にする
- `"a\xFF".encode("UTF-8", "ASCII", invalid: :replace, undef: :replace)`：読めない文字を、例外にせずに置きかえる

---

[前へ：第8部 セキュリティ](README.md) ｜ [目次](../README.md) ｜ [次へ：第41章 守りの仕組み](ch41-defenses.md)
