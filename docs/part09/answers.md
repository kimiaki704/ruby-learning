# 第 9 部　解答と解説

先に自分の答えを書いてから読んでください。コードの解答は一例です。動きが仕様どおりなら、書き方が違っていても正解です。

## 第 43 章

### 43-1 の解答

1. **単体。** 条件の組み合わせが多く、速く、たくさん試したい
2. **結合。** 役割を調べる所と、応答をつなぐ所を、まとめて確かめたい
3. **単体。** 読み取る部品だけで分かる。結合では、「間違いが画面に出る」ことを 1 本だけ
4. **単体（モデル）。** データベースは本物を使う。SQL の間違いを見つけたいから
5. **E2E。** 登録、ログイン、JavaScript、画面の移り変わりがつながっているか。止まると困る流れ
6. **E2E。** 確認の画面は、ブラウザの中でしか出ない
7. **結合。** 決済サービスは代役にし、「止まっている」返事をさせる
8. **書かない。** 目で見る。色で意味を伝えているなら、色だけに頼っていないかを確かめる（第 31 章）

### 43-2 の解答

1. 空、空白だけ、1 文字、50 文字、51 文字、前後に空白を付けた 50 文字（通る）
2. 昨日、今日。昨日で終わっているもの。締め切りなし
3. 0 件、20 件、21 件。欲を言えば、20 件目と 21 件目が、2 つのページで重ならず、抜けないこと

2 の「締め切りなし」のように、**値がない場合**は忘れやすい所です。

### 43-3 の解答

```ruby
# ch43/shipping_fee_test.rb
require "minitest/autorun"
require_relative "broken_fees"

class ShippingFeeTest < Minitest::Test
  def test_5000_円から無料になる
    assert_equal 600, fee(total: 4_999)
    assert_equal 0, fee(total: 5_000)
  end

  def test_遠い所は_いつでも_600_円高い
    %w[北海道 沖縄県].each do |prefecture|
      assert_equal 1_200, fee(total: 4_999, prefecture:), prefecture
      assert_equal 600, fee(total: 5_000, prefecture:), prefecture
    end
  end

  def test_冷蔵は_無料のときも_300_円
    assert_equal 900, fee(total: 4_999, cool: true)
    assert_equal 300, fee(total: 5_000, cool: true)
    assert_equal 1_500, fee(total: 1_000, prefecture: "北海道", cool: true)
  end

  def test_合計は_1_円から
    assert_equal 600, fee(total: 1)
    assert_raises(ArgumentError) { fee(total: 0) }
  end

  private

  def fee(total:, prefecture: "東京都", **) = ShippingFee.call(total:, prefecture:, **)
end
```

壊れた実装と、見つけたテストは次のとおりです。

| 番号 | 間違い | 見つける値 |
| --- | --- | --- |
| 1 | `>=` ではなく `>` | ちょうど 5,000 円 |
| 2 | 無料のとき、冷蔵の 300 円も消える | 5,000 円で冷蔵 |
| 3 | 沖縄を忘れている | 沖縄 |
| 4 | 遠い所も、5,000 円から 0 円になる | 遠い所で 5,000 円 |
| 5 | 冷蔵の 300 円を足してから、5,000 円と比べる | 4,999 円で冷蔵 |
| 6 | 北海道だけ、冷蔵が 600 円 | 北海道で冷蔵 |
| 7 | 0 円を受け取ってしまう | 0 円 |

5 番は、条件を 2 つ重ねないと見つかりません。表を書いていれば、右下と左下の境目を試すことに気づきます。

### 43-4 の解答

```ruby
# ch43/postal_code.rb　郵便番号から住所を引く
require "json"
require "net/http"

class PostalCode
  class Unavailable < StandardError; end
  class Invalid < StandardError; end

  # 外と話すのは、この部品だけ。7 桁を受け取り、JSON の文字列を返す
  class HttpSource
    def initialize(base = "https://zipcloud.ibsnet.co.jp") = @base = URI(base)

    def fetch(digits)
      http = Net::HTTP.new(@base.host, @base.port)
      http.use_ssl = @base.scheme == "https"
      http.open_timeout = http.read_timeout = 2
      response = http.start { http.get("/api/search?zipcode=#{digits}") }
      raise Unavailable, "状態コード #{response.code}" unless response.is_a?(Net::HTTPSuccess)

      response.body.dup.force_encoding(Encoding::UTF_8)
    rescue SystemCallError, SocketError, Timeout::Error, OpenSSL::SSL::SSLError => error
      raise Unavailable, error.class.name
    end
  end

  def initialize(source: HttpSource.new) = @source = source

  # 見つからなければ nil
  def address(code)
    digits = code.to_s.delete("-－ 　").tr("０-９", "0-9")
    raise Invalid, code unless digits.match?(/\A\d{7}\z/)

    result = JSON.parse(@source.fetch(digits))
    raise Unavailable, result["message"] unless result["status"] == 200

    first = result["results"]&.first or return
    first.values_at("address1", "address2", "address3").join
  rescue JSON::ParserError
    raise Unavailable, "JSON ではない返事"
  end
end
```

- `HttpSource` は、文字を取ってくるだけです。判断は何もしていません。だから、代役に替えても失うものがほとんどありません
- 失敗は `Unavailable` の 1 種類にまとめました。呼ぶ側は、「つながらない」と「503」を区別しなくて済みます
- 本物の返事の形は、変わることがあります。`REAL=1` のテストは、1 日に 1 回、CI から流すくらいがちょうどよいです

### 43-5 の解答

```ruby
# ch43/flaky_fixed_test.rb
require "minitest/autorun"
require "securerandom"
require "socket"

# 1 いまの時刻を、外から渡せるようにする
class Greeting
  def self.message(now: Time.now) = now.hour < 12 ? "おはようございます" : "こんにちは"
end

# 2 みんなで 1 つの数を持たず、使う人ごとに作る
class Counter
  attr_reader :count

  def initialize = @count = 0
  def up = @count += 1
end

# 3 テストは正しかった。1 万通りでは、本当に重なる
class Coupon
  def self.issue = SecureRandom.alphanumeric(10)
end

# 4 終わりを知る手がかりを返す
class Notifier
  attr_reader :sent

  def initialize = @sent = []
  def deliver(text) = Thread.new { sleep(rand / 50) and @sent << text }
end

class FlakyFixedTest < Minitest::Test
  def test_1_正午の前と後で_あいさつが変わる
    assert_equal "おはようございます", Greeting.message(now: Time.new(2026, 12, 29, 11, 59))
    assert_equal "こんにちは", Greeting.message(now: Time.new(2026, 12, 29, 12, 0))
  end

  def test_2_0_から始まり_増える
    counter = Counter.new
    assert_equal 0, counter.count
    counter.up
    assert_equal 1, counter.count
  end

  def test_3_クーポンは重ならない
    codes = Array.new(100) { Coupon.issue }
    assert_equal codes.uniq, codes
  end

  def test_4_知らせが届く
    notifier = Notifier.new
    assert notifier.deliver("牛乳を買う").join(5), "5 秒待っても終わりません"
    assert_equal ["牛乳を買う"], notifier.sent
  end

  def test_5_待ち受ける
    server = TCPServer.new("127.0.0.1", 0)  # 0 は「空いている番号を選んで」
    port = server.addr[1]
    client = TCPSocket.new("127.0.0.1", port)
    assert_equal port, client.peeraddr[1]
  ensure
    [client, server].compact.each(&:close)
  end
end
```

|  | 原因 | 落ちるとき |
| --- | --- | --- |
| 1 | いまの時刻 | 正午を過ぎると、いつも |
| 2 | 残り物 | 「増える」のテストが先に動いたとき |
| 3 | 乱数。**本体の間違い** | 100 枚のうち、2 枚が重なったとき。約 4 割 |
| 4 | 待ち方 | 仕事に 0.01 秒より長くかかったとき |
| 5 | ポートの取り合い | 同じテストを、2 つ同時に流したとき |

3 は、テストが正しく、本体がおかしい例です。1 万通りから 100 枚を選ぶと、4 割くらいの確率でどれかが重なります。「ときどき落ちるから」とテストを消していたら、同じクーポンが 2 人に渡っていました。

### 43-6 の解答

```ruby
# ch43/mutator.rb　コードを 1 か所だけ変えたものを、いくつも作る
require "prism"

class Mutator < Prism::Visitor
  Mutant = Data.define(:line, :from, :to, :code)

  SWAPS = { :> => ">=", :>= => ">", :< => "<=", :<= => "<", :== => "!=", :!= => "==", :+ => "-", :- => "+" }.freeze

  attr_reader :mutants

  def initialize(code)
    super()
    @code = code.b
    @mutants = []
    Prism.parse(code).value.accept(self)
  end

  def visit_call_node(node)
    replace(node.message_loc, SWAPS[node.name]) if SWAPS.key?(node.name) && node.arguments
    super
  end

  def visit_and_node(node) = replace(node.operator_loc, "||") && super
  def visit_or_node(node) = replace(node.operator_loc, "&&") && super
  def visit_true_node(node) = replace(node.location, "false")
  def visit_false_node(node) = replace(node.location, "true")
  def visit_integer_node(node) = replace(node.location, (node.value + 1).to_s)

  private

  # Prism の場所は、文字ではなくバイトで数える
  def replace(location, text)
    from = location.start_offset
    code = @code.dup
    code[from, location.length] = text.b
    code.force_encoding(Encoding::UTF_8)
    @mutants << Mutant.new(line: location.start_line, from: location.slice, to: text, code:)
  end
end
```

```ruby
# ch43/survivors.rb　例: ruby ch43/survivors.rb ch43/shipping_fee.rb ch43/shipping_fee_test.rb
require "fileutils"
require "rbconfig"
require "timeout"
require "tmpdir"
require_relative "mutator"

# 終わらなくなる変え方もある。20 秒で切り、「気づいた」とみなす
def passes?(file)
  pid = spawn(RbConfig.ruby, file, out: File::NULL, err: File::NULL)
  Timeout.timeout(20) { Process.wait2(pid).last.success? }
rescue Timeout::Error
  Process.kill(:KILL, pid)
  Process.wait(pid)
  false
end

source, test = ARGV
mutants = Mutator.new(File.read(source)).mutants

# 元のファイルには触らない。写しを作り、そちらを書き換えて試す
survivors = Dir.mktmpdir do |dir|
  FileUtils.cp_r("#{File.dirname(source)}/.", dir)
  mutants.select do |mutant|
    File.write(File.join(dir, File.basename(source)), mutant.code)
    passes?(File.join(dir, File.basename(test)))
  end
end

survivors.each { |mutant| puts "#{mutant.line} 行目の #{mutant.from} を #{mutant.to} に変えても、落ちません" }
puts "#{mutants.size} 個のうち、#{mutants.size - survivors.size} 個を見つけました"
exit survivors.empty?
```

43-3 のテストに向けると、`10 個のうち、10 個を見つけました` と出ます。本文に出てきた「思いつくまま書いた 5 本」では、6 個でした。カバレッジは、どちらも 100 % です。

残ったもの全部に、テストを足す必要はありません。`100` 文字の上限を `101` に変えても、困る人はいないでしょう。**残ったものを見て、「ここは壊れると困る」と思うかどうか**を考えるための道具です。

## 第 44 章

### 44-1 の解答

1. `test/models`
2. `test/integration`
3. `test/system`。JavaScript の動きなので、ブラウザが要る
4. `test/mailers`
5. `test/channels`
6. `test/integration`（第 36 章の `assert_schema`）

### 44-2 の解答

1. **ログインしていない。** `sign_in_as` を忘れている。あるいは、ログインが切れている
2. **400 が返っている。** 送る形は `params: { task: { title: "…" } }`。`task` で包んでいないので、`params.expect` が断った。先に `assert_response` を書いておくと、すぐに気づける
3. **fixtures の思い違い。** 牛乳の担当は、山田さん。離れた場所にあるデータは、こういう勘違いを生む
4. **画面の文字と違う。** 画面には「タイトル」と書いてある。`tmp/screenshots` の絵を見れば、1 秒で分かる

### 44-3 の解答例

この教材のアプリの結果です。`app/models` の全部で 141 個を試し、69 個が残りました。

| 残ったもの | 数 | 決めたこと |
| --- | --- | --- |
| 長さの上限や、待つ秒数が 1 違うだけ | 39 | 放っておく |
| 検証の `true` を `false` にした | 11 | 10 個は、データベースの制約も守っているか、小さな違い。**1 つは本物の抜け** |
| 境目の `>` と `>=` | 6 | 続きの印が、ちょうど全部のときに付かないことだけ足した |
| 通知を、やり直すかの判断 | 5 | **全部、本物の抜け。** 単体テストを足した |
| `SafeFetch` | 3 | **1 つは本物の抜け** |
| 進み具合 | 3 | 2 つは、どこからも呼ばれていない `complete?` だった。コードごと消した |
| そのほか | 2 | **1 つは本物の抜け** |

いちばん驚いたのは、`SafeFetch` です。

```ruby
raise Refused, "外の番地ではありません" unless found.any? && found.all? { |ip| @addresses.include?(ip) }
```

この `&&` を `||` に変えると、**内側の番地へも行けるようになります。** 第 40 章でいちばん大切な守りです。それなのに、テストは通りました。

テストは、`http://127.0.0.1/` を断ることだけを確かめていました。手元の 80 番では何も動いていないので、守りがなくても「つながらない」という別の理由で断られていたのです。**正しい答えが、間違った理由で出ていました。** 理由まで確かめるように直します。

```ruby
# test/models/safe_fetch_test.rb（一部）
test "ふだんは、自分の機械へは行かない" do
  ["http://127.0.0.1/", "http://localhost/", "http://[::1]/", "http://169.254.169.254/latest/meta-data/",
   "http://2130706433/", "http://0x7f.1/"].each do |url|
    # つながらなかったのではなく、番地を見て断ったこと
    assert_equal "外の番地ではありません", assert_refused(SafeFetch.new, url).message
  end
  assert_equal "使えないポートです", assert_refused(SafeFetch.new, "#{@base}/page").message
end
```

残りの抜けも、同じように足しました。

- **ID トークンを出した人**（第 38 章）。`verify_iss` を外しても、誰も気づかなかった
- **締め切りのないタスクをまたぐ「続き」**（第 36 章）。テストのデータに、締め切りのないタスクが 2 件なかった

```ruby
# test/integration/api/v1/apple_session_test.rb（一部）
test "出した人が違うものは 401" do
  post api_v1_apple_session_url, params: { identity_token: token_for("1001", "a", iss: "https://nise.example"), nonce: "a" }, as: :json
  assert_response :unauthorized
end
```

```ruby
# test/models/push_test.rb
require "test_helper"

class PushTest < ActiveSupport::TestCase
  test "待てば直る失敗だけ、やり直す" do
    assert_equal [0, 429, 500, 503], [0, 200, 400, 403, 410, 429, 499, 500, 503].select { |status| result(status).temporary? }
  end

  test "もう届かない端末は、宛先を消す" do
    assert_predicate result(410), :gone?
    assert_predicate result(400, "BadDeviceToken"), :gone?
    assert_not result(400, "PayloadTooLarge").gone?
  end

  private

  def result(status, reason = nil) = Push::Result.new(status: status, reason: reason)
end
```

カバレッジは、「その行を通ったか」しか教えてくれません。壊してみて、初めて「見張っていたか」が分かります。

### 44-4 の解答例

```ruby
# spec/support/sign_in.rb
module SignIn
  PASSWORD = "tesuto-dake-no-aikotoba"

  def sign_in_as(user)
    post session_path, params: { session: { email: user.email, password: PASSWORD } }
  end
end

RSpec.configure do |config|
  config.include FactoryBot::Syntax::Methods
  config.include ActiveSupport::Testing::TimeHelpers
  config.include SignIn, type: :request
end
```

```ruby
# spec/requests/invitations_spec.rb
require "rails_helper"

RSpec.describe "招待", type: :request do
  let(:project) { create(:project) }
  let(:guest) { create(:user, name: "田中") }
  let!(:url) { invitation_url(project.invitations.issue_token(role: "viewer")) }

  describe "招待の URL を使う" do
    before { sign_in_as guest }

    it "参加できる。使えるのは 1 回だけ" do
      patch url
      expect(response).to redirect_to(project_url(project))
      expect(project.members).to contain_exactly(guest)

      get url
      expect(response).to have_http_status(:not_found)
    end

    it "3 日で切れる" do
      travel 73.hours do
        get url
      end
      expect(response).to have_http_status(:not_found)
    end

    it "でたらめな URL は使えない" do
      get invitation_url("detarame")
      expect(response).to have_http_status(:not_found)
    end
  end

  it "ログインしていなくても、終わったら招待の画面に戻る" do
    get url
    sign_in_as guest
    expect(response).to redirect_to(url)
  end

  it "もう入っている人が使っても、役割は下がらない" do
    owner = create(:membership, :owner, project:)
    sign_in_as owner.user
    patch url
    expect(owner.reload).to be_owner
  end

  describe "招待の URL を作る" do
    shared_examples "作れない" do |role:, status:|
      it "#{status} になり、招待は増えない" do
        sign_in_as member.user
        expect do
          post project_invitations_url(project), params: { invitation: { role: } }
        end.not_to change(Invitation, :count)
        expect(response).to have_http_status(status)
      end
    end

    context "書ける人のとき" do
      let(:member) { create(:membership, project:) }

      it_behaves_like "作れない", role: "viewer", status: 403
    end

    context "管理する役割で招いたとき" do
      let(:member) { create(:membership, :owner, project:) }

      it_behaves_like "作れない", role: "owner", status: 422
    end
  end
end
```

`spec/rails_helper.rb` に、次の 1 行を足して読み込みます。

```ruby
Dir[Rails.root.join("spec/support/**/*.rb")].each { |file| require file }
```

- `let!(:url)` に `!` を付けたのは、**3 日の時計を、先に動かしはじめるため**です。`let` だと、`travel` のあとで初めて招待が作られ、期限が切れません
- `type: :request` と書くと、`get` や `post` が使えるようになります。置き場所から自動で決める設定もありますが、いまは勧められていません

### 44-5 の解答

```ruby
# test/system/tasks_test.rb
require "application_system_test_case"

class TasksTest < ApplicationSystemTestCase
  test "ログインして、タスクを足し、終わらせる" do
    log_in "yamada@example.com"
    click_on "家のこと"
    click_on "新しいタスク"
    fill_in "タイトル", with: "卵を買う"
    click_on "登録する"

    assert_text "卵を買うを作りました"
    click_on "終わった：卵を買う"
    assert_button "戻す：卵を買う"
  end

  test "消す前に、確かめる。やめれば残り、進めば消える" do
    log_in "yamada@example.com"
    visit task_url(tasks(:milk))

    dismiss_confirm { click_on "消す" }
    assert_selector "h1", text: "牛乳を買う"

    accept_confirm { click_on "消す" }
    assert_current_path project_path(projects(:home))
    assert_no_link "牛乳を買う"
  end

  test "ほかの人の画面も、読み直さずに変わる" do
    log_in "yamada@example.com"
    visit project_url(projects(:home))

    using_session "佐藤さんのブラウザ" do
      log_in "sato@example.com"
      visit project_url(projects(:home))
      # つながる前に変えると、知らせを受け取れない
      assert_selector "turbo-cable-stream-source[connected]", visible: :all
    end

    click_on "終わった：牛乳を買う"

    using_session "佐藤さんのブラウザ" do
      assert_button "戻す：牛乳を買う"
    end
  end
end
```

3 本目の `assert_selector "turbo-cable-stream-source[connected]"` が大切です。WebSocket がつながる前に変えると、知らせを受け取れません。これを書かないと、ときどき落ちるテストになります。

### 44-6 の解答

```ruby
# ch44/mini_spec.rb　RSpec の書き方を、小さく作ってみる
module MiniSpec
  class Failed < StandardError; end

  Result = Data.define(:name, :error) do
    def passed? = error.nil?
  end

  def self.describe(label, &) = Group.build(label, &)

  # describe と context は、クラスを作る。中の context は、子クラスになる
  class Group
    class << self
      attr_reader :label

      def build(label, &block)
        parent = self
        Class.new(self) do
          @label = [parent.label, label].compact.join(" ")
          class_exec(&block)
        end
      end

      def context(label, &) = children << build(label, &)
      def it(label, &block) = examples << [label, block]
      def before(&block) = hooks << block

      # let は、答えを覚えておくメソッドを作る。子クラスで書き直せば、上書きになる
      def let(name, &block)
        define_method(name) { memo.fetch(name) { memo[name] = instance_exec(&block) } }
      end

      def run = examples.map { |label, block| run_one(label, block) } + children.flat_map(&:run)

      def all_hooks = (superclass.respond_to?(:all_hooks) ? superclass.all_hooks : []) + hooks

      private

      def children = @children ||= []
      def examples = @examples ||= []
      def hooks = @hooks ||= []

      # 例 1 つにつき、新しい 1 個を作る。だから、例どうしは混ざらない
      def run_one(label, block)
        example = new
        (all_hooks + [block]).each { |step| example.instance_exec(&step) }
        Result.new(name: "#{self.label} #{label}", error: nil)
      rescue StandardError => error
        Result.new(name: "#{self.label} #{label}", error:)
      end
    end

    def expect(actual = nil, &block) = Expectation.new(block || actual)

    def eq(expected) = Matcher.new(expected.inspect) { |actual| actual == expected }

    def raise_error(expected)
      Matcher.new(expected.name) do |block|
        block.call
        false
      rescue expected
        true
      end
    end

    # be_empty は empty? を、be_done は done? を呼ぶ
    def method_missing(name, *)
      return super unless name.start_with?("be_")

      Matcher.new(name.to_s.delete_prefix("be_")) { |actual| actual.public_send("#{name.to_s.delete_prefix("be_")}?", *) }
    end

    def respond_to_missing?(name, include_private = false) = name.start_with?("be_") || super

    private

    def memo = @memo ||= {}
  end

  class Matcher
    attr_reader :label

    def initialize(label, &check)
      @label = label
      @check = check
    end

    def match?(actual) = @check.call(actual)
  end

  class Expectation
    def initialize(actual) = @actual = actual

    def to(matcher)
      matcher.match?(@actual) or raise Failed, "#{matcher.label} のはずが、#{@actual.inspect} でした"
    end

    def not_to(matcher)
      matcher.match?(@actual) and raise Failed, "#{matcher.label} ではないはずが、#{@actual.inspect} でした"
    end
  end
end
```

- `describe` は、`Class.new` で**クラスを作っているだけ**です。中の `context` は子クラスなので、外側の `let` も `before` も引き継ぎます
- `let` は、`define_method` でメソッドを作っています。だから、内側で同じ名前を書けば、上書きになります
- 例ごとに `new` しているので、`@left` のような値は次の例に残りません
- `be_empty` は、`method_missing` が `empty?` を呼んでいます

本物の RSpec も、大まかには同じ作りです。

## 第 45 章

### 45-1 の解答

1. **あと。** メールサーバーを待つ理由がない。返事は「登録があれば、届きます」（第 37 章）なので、結果も要らない
2. **その場。** 保存できたかどうかを、すぐ知りたい
3. **あと。** 何秒かかるか読めない。できあがったら、メールか画面で知らせる
4. **どちらもありえる。** 数秒で終わり、すぐ結果を見せたいなら、その場で。ただし、必ず時間の上限と冪等キーを付ける。混む売り出しなら、「受け付けました」と返して、あとにする
5. **その場。** 遅いなら、速くするのが先（第 47 章）
6. **あと。** 縮み終わるまでは、元の写真か、仮の絵を見せる

### 45-2 の解答

1. **やり直す。** 混んでいるか、ちょっとした通信の乱れ
2. **捨てて、記録する。** 何度送っても届かない。その宛先には、もう送らない印を付ける。送り続けると、自分のドメインの評判が下がる
3. **残して、人が見る。** コードの間違い。やり直しても同じ
4. **捨てる。** 相手の行が、もうない
5. **やり直す。** ほかの仕事とぶつかっただけ（第 22 章）
6. **残して、人が見る。** 待っても直らず、しかも全員のメールが止まっている。**すぐに知らせがほしい失敗**

### 45-3 の解答

```ruby
# app/models/user.rb に足す
generates_token_for :daily_mail
```

```ruby
# app/controllers/daily_mails_controller.rb
# メールの「止める」から来る。ログインしていなくても使える
class DailyMailsController < ApplicationController
  allow_unauthenticated_access
  before_action :set_user

  # GET /daily_mail?token=…　たずねるだけ。開いただけでは止めない
  def show
  end

  # DELETE /daily_mail?token=…
  def destroy
    @user.update!(wants_daily_mail: false)
    redirect_to daily_mail_url(token: params[:token]), notice: t("notices.daily_mail_stopped"), status: :see_other
  end

  private

  def set_user
    @user = User.find_by_token_for(:daily_mail, params.expect(:token)) or raise ActiveRecord::RecordNotFound
  end
end
```

```erb
<%# app/views/daily_mails/show.html.erb %>
<% content_for :title, "毎朝のメール" %>
<h1>毎朝のメール</h1>
<% if @user.wants_daily_mail? %>
  <p>今日が締め切りのタスクを、毎朝 9 時に <%= @user.email %> へ送っています。</p>
  <%= button_to "メールを止める", daily_mail_path(token: params[:token]), method: :delete, class: "button primary" %>
<% else %>
  <p>止めてあります。</p>
<% end %>
```

```ruby
# app/mailers/tasks_mailer.rb
class TasksMailer < ApplicationMailer
  def due_today(user, tasks)
    @user = user
    @tasks = tasks
    @stop_url = daily_mail_url(token: user.generate_token_for(:daily_mail))
    mail to: user.email, subject: "今日が締め切りのタスクが #{tasks.size} 件あります"
  end
end
```

- **`GET` では止めません。** メールの中のリンクは、迷惑メールを調べる機械が先に開くことがあります。開いただけで止まると、本人が知らないうちに届かなくなります
- **印には、用途が入っています。** パスワードの再設定の印を持ってきても使えません
- **`DailyMailJob` の先頭でも、もう一度確かめます。** 列に入ってから動くまでに、止めた人がいるかもしれないからです

第 37 章で書いた「ログインせずに開けるページは、これだけ」のテストが、ここで落ちたはずです。うっかり開けてしまったのではないと確かめてから、`/daily_mail` を一覧に足します。**このテストは、まさにこの瞬間のためにありました。**

### 45-4 の解答

```ruby
# db/migrate/20261217120000_create_imports.rb
class CreateImports < ActiveRecord::Migration[8.1]
  def change
    create_table :imports do |t|
      t.references :project, null: false, foreign_key: { on_delete: :cascade }
      t.references :user, null: false, foreign_key: { on_delete: :cascade }
      t.binary :csv, null: false
      t.string :status, null: false, default: "waiting"
      t.integer :tasks_count, null: false, default: 0
      t.jsonb :messages, null: false, default: []
      t.timestamps
    end
  end
end
```

```ruby
# app/models/import.rb
# CSV の取り込み 1 回分。受け付けたら残し、あとでジョブが動かす
class Import < ApplicationRecord
  belongs_to :project
  belongs_to :user

  enum :status, { waiting: "waiting", done: "done", failed: "failed" }, validate: true

  after_create_commit -> { ImportJob.perform_later(self) }
  broadcasts_refreshes_to :itself

  # タスクを作ることと、「済んだ」という印を、同じトランザクションに入れる
  def run
    with_lock do
      next unless waiting?  # 2 回目は、何もしない

      result = TaskCsvImport.new(project, csv).call
      if result.success?
        update!(status: :done, tasks_count: result.tasks.size)
      else
        update!(status: :failed, messages: result.errors)
      end
    end
  end
end
```

```ruby
# app/jobs/import_job.rb
class ImportJob < ApplicationJob
  def perform(import) = import.run
end
```

```ruby
# app/controllers/imports_controller.rb
class ImportsController < ApplicationController
  MAX_BYTES = 1.megabyte

  before_action :set_project, only: %i[new create]
  before_action -> { authorize!(:edit_tasks, @project) }, only: %i[new create]

  def new
  end

  # 受け取って、控えるだけ。読むのは ImportJob
  def create
    file = params.expect(:file)
    return head :bad_request unless file.respond_to?(:read)
    return head :content_too_large if file.size > MAX_BYTES

    import = @project.imports.create!(user: Current.user, csv: file.read)
    redirect_to import_url(import), status: :see_other
  end

  # 進み具合。頼んだ本人だけが見られる
  def show
    @import = Current.user.imports.find(params.expect(:id))
  end

  private

  def set_project
    @project = find_project(params.expect(:project_id))
  end
end
```

```erb
<%# app/views/imports/show.html.erb %>
<% content_for :title, "CSV の取り込み" %>
<% turbo_refreshes_with method: :morph, scroll: :preserve %>
<%= turbo_stream_from @import %>
<nav aria-label="パンくず" class="breadcrumb"><%= link_to @import.project.name, @import.project %></nav>
<h1>CSV の取り込み</h1>
<% if @import.waiting? %>
  <p role="status">順番を待っています。終わると、この画面が変わります。</p>
<% elsif @import.done? %>
  <p role="status"><%= @import.tasks_count %> 件を取り込みました。</p>
<% else %>
  <div class="error-summary" role="alert">
    <p>取り込めませんでした。直してから、もう一度選んでください。</p>
    <ul><% @import.messages.each do |message| %><li><%= message %></li><% end %></ul>
  </div>
  <p><%= link_to "ファイルを選び直す", new_project_import_path(@import.project) %></p>
<% end %>
```

- **受け取ったファイルは、データベースに控えます。** 一時ファイルの場所を渡すと、別の機械のワーカーからは読めません
- **`with_lock` の中に、作ることと印を一緒に入れました。** 途中で倒れたら両方が取り消され、2 回目は `waiting?` で止まります
- `broadcasts_refreshes_to :itself` で、終わったときに、見ている画面へ「読み直して」と伝えます

第 5 部の受け入れテストのうち、取り込みの 2 本は、`perform_enqueued_jobs` で囲んで書き直します。動きが変わったのですから、テストが落ちるのは正しいことです。

### 45-5 の解答

```ruby
# app/jobs/clean_up_job.rb
# 毎日 4 時に、役目の終わった行を片付ける
class CleanUpJob < ApplicationJob
  BATCH = 1_000

  def perform
    leftovers.each do |name, rows|
      count = rows.in_batches(of: BATCH).delete_all
      logger.info("片付け: #{name} #{count} 件") if count.positive?
    end
  end

  private

  def leftovers
    {
      "使われていないログイン" => Session.where(last_used_at: ...Session::EXPIRES_AFTER.ago),
      "切れた招待" => Invitation.where(expires_at: ...Time.current),
      "送り直しのためのキー" => IdempotencyKey.where(created_at: ...1.day.ago),
      "朝のメールの印" => DailyMail.where(sent_for: ...30.days.ago.to_date),
      "済んだ取り込み" => Import.where.not(status: :waiting).where(created_at: ...7.days.ago),
      "監査ログ" => AuditEvent.where(created_at: ...1.year.ago)
    }
  end
end
```

```yaml
# config/recurring.yml の production: に足す
clean_up:
  class: CleanUpJob
  schedule: every day at 4am Asia/Tokyo
```

一度に 100 万行を消すと、長いトランザクションになります。そのあいだ、消した行のロックを持ち続け、途中で失敗すれば最初からやり直しです。1,000 件ずつなら、ほかの仕事が合間に入れて、途中で止まっても、そこまでの分は片付いています。

消す決まりを 1 か所に集めておくと、「このデータは、いつまで残りますか」と聞かれたときに、そのまま答えになります。

### 45-6 の解答

```ruby
# db/migrate/20261217130000_create_queued_jobs.rb
class CreateQueuedJobs < ActiveRecord::Migration[8.1]
  def change
    create_table :queued_jobs do |t|
      t.jsonb :payload, null: false
      t.datetime :run_at, null: false
      t.datetime :failed_at
      t.text :error
      t.timestamps
      t.index %i[run_at id], where: "failed_at IS NULL"
    end
  end
end
```

```ruby
# lib/table_queue_adapter.rb
# Active Job の頼みを、queued_jobs の 1 行にする
class TableQueueAdapter < ActiveJob::QueueAdapters::AbstractAdapter
  def enqueue(job) = enqueue_at(job, Time.current)

  # timestamp は、1970 年からの秒数
  def enqueue_at(job, timestamp)
    QueuedJob.create!(payload: job.serialize, run_at: Time.zone.at(timestamp))
  end
end
```

```ruby
# app/models/queued_job.rb
# 列の 1 行。Active Job が渡してきた仕事を、JSON のまま持っておく
class QueuedJob < ApplicationRecord
  scope :ready, -> { where(failed_at: nil, run_at: ..Time.current).order(:run_at, :id) }

  # 1 件取り出して動かす。することがなければ nil
  def self.work_one
    transaction do
      ready.lock("FOR UPDATE SKIP LOCKED").first&.tap(&:run)
    end
  end

  # 仕事が変えたことと、列から消すことを、一緒に決める
  def run
    transaction(requires_new: true) { ActiveJob::Base.execute(payload) }
    destroy!
  rescue StandardError => error
    update!(failed_at: Time.current, error: "#{error.class}: #{error.message}".truncate(1_000))
  end
end
```

```ruby
#!/usr/bin/env ruby
# 列を見張り、仕事を動かし続ける。止めるときは Ctrl-C か kill
require_relative "../config/environment"

stopping = false
%w[INT TERM].each { |signal| trap(signal) { stopping = true } }

puts "働きはじめます（pid #{Process.pid}）"
until stopping
  QueuedJob.work_one or sleep 1
end
puts "いまの仕事を終えたので、止まります"
```

`bin/worker` を動かして `kill` すると、いまの仕事を終えてから止まります。`trap` の中では、印を付けるだけです。合図が届いた瞬間に終わらせると、仕事が途中でちぎれます（第 48 章）。

この作りには、弱点もあります。仕事のあいだ、ずっとトランザクションを開き、データベースの接続を 1 本持ち続けます。10 分かかる仕事が 5 つあれば、5 本が 10 分ふさがります。

Solid Queue は、取り出すときだけ短いトランザクションを使い、「誰が持っているか」を別の表に書いて、すぐに手を放します。そのかわり、持ち主が急に倒れたことに気づく仕組みが要り、プロセスが定期的に「生きています」と書き込んでいます。

## 第 46 章

### 46-1 の解答

1. `public, max-age=31556952, immutable`。中身が変われば、名前が変わる
2. `public, max-age=3600` くらい。差し替えたら、最大で 1 時間は古い絵が出る。困るなら、名前にハッシュを入れる
3. `private, max-age=0, must-revalidate`。Rails の初期値のまま
4. `public, max-age=0, s-maxage=60`。CDN に 1 分だけ置く。ブラウザには置かせないので、直したらすぐに変わる
5. `no-store`。戻るボタンや、共有のパソコンで見られないように
6. `no-store`。**置かれると、止まっているのに「動いています」と答えてしまう**

### 46-2 の解答

1. **誰の一覧か。** 全員が、最初に開いた人のプロジェクトを見る。いちばん怖い間違い。`["projects", Current.user]` にする。そもそも、この問い合わせは速いので、置く必要がない
2. **日付と、権限。** 「期限切れ」の印は、日付で変わる
3. **ページの番号。** 全部のページが、1 ページ目になる
4. **形の版。** 1 週間のあいだ、古い配列が出てきて、`[:items]` で落ちる。`"ranking/v2"` にする

### 46-3 の解答

```ruby
# app/controllers/api/v1/tasks_controller.rb
def index
  return unless stale?(etag: list_version, template: false)

  tasks = @project.tasks.with_status(params[:status]).includes(:assignee, :labels)
  page = TaskPage.new(tasks, **params.permit(:limit, :cursor).to_h.symbolize_keys)
  render json: { tasks: page.tasks.map { |task| serialize(task) }, next_cursor: page.next_cursor }
end

private

# 一覧の答えを変えるもの。タスクは 1 件も読まずに分かる
def list_version
  ["tasks/v1", @project, @project.members, request.query_parameters]
end
```

`Task`、`TaskLabel`、`Comment` の `belongs_to` に、`touch: true` を付けます。1 つでも忘れると、テストのどれかが落ちます。

題名を取ってくるジョブは、`update_all` をやめ、モデルに頼む形に直しました。

```ruby
# app/jobs/fetch_reference_title_job.rb
class FetchReferenceTitleJob < ApplicationJob
  def perform(task, url)
    title = LinkPreview.new.title(url)
    task.reference_fetched(url, title) if title
  end
end
```

```ruby
# app/models/concerns/referenced.rb
# 取りに行っているあいだに、URL が変わっていたら書かない
def reference_fetched(url, title)
  with_lock { update!(reference_title: title) if reference_url == url }
end
```

速さのために書いた `update_all` が、5 章もあとになって、古い題名を見せる原因になりました。`update_all` を使うときは、`updated_at: Time.current` も一緒に渡す、と覚えておくのもよい方法です。

### 46-4 の解答

```ruby
# app/models/project_stats.rb
# プロジェクトの統計。全部のタスクを数えるので、答えをキャッシュに置く
class ProjectStats
  VERSION = 1  # 置いておく形を変えたら、増やす
  WEEKS = 8

  # 答えを変えるものを、全部キーに入れる。タスクが変わると、project の更新時刻も変わる（touch: true）
  def self.fetch(project, today: Date.current)
    Rails.cache.fetch(["project-stats", VERSION, project, today], expires_in: 1.day) { new(project, today).to_h }
  end

  def initialize(project, today)
    @tasks = project.tasks
    @today = today
  end

  def to_h = { weekly: weekly, open_by_assignee: open_by_assignee }

  private

  # [["2026-12-28", 3], …] 今週までの 8 週間。1 件もない週も、0 で入れる
  def weekly
    first = @today.beginning_of_week - (WEEKS - 1).weeks
    week = Arel.sql("date_trunc('week', completed_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Tokyo')::date")
    counts = @tasks.done.where(completed_at: first.beginning_of_day..).group(week).count
    Array.new(WEEKS) { |number| (first + number.weeks).then { |date| [date.iso8601, counts.fetch(date, 0)] } }
  end

  # 人の名前は変わるので、番号だけを置いておく。多い順
  def open_by_assignee
    @tasks.not_done.group(:assignee_id).count.sort_by { |id, count| [-count, id.to_i] }
  end
end
```

```ruby
# app/controllers/stats_controller.rb
class StatsController < ApplicationController
  # GET /projects/:project_id/stats
  def show
    @project = find_project(params.expect(:project_id))
    @stats = ProjectStats.fetch(@project)
    @names = User.where(id: @stats[:open_by_assignee].map(&:first)).pluck(:id, :name).to_h
  end
end
```

- キーには、`project` をそのまま渡しています。Rails が、番号と `updated_at` を取り出して使います。`touch: true` のおかげで、タスクが変われば変わります
- **名前は置かず、番号だけを置きました。** 名前を変えても、数え直さずに済みます。「変わりやすいもの」と「重いもの」は、分けて置きます
- 10 万件のプロジェクトで、数えるときは 37 ミリ秒、キャッシュからは 6 ミリ秒でした

### 46-5 の解答

```ruby
# ch46/single_flight.rb　同じ計算を同時に頼まれたら、1 人だけが計算し、残りは答えを待つ
class SingleFlight
  # 計算 1 回分。答えか、例外のどちらかが入る
  class Call
    def initialize
      @lock = Mutex.new
      @done = ConditionVariable.new
      @finished = false
    end

    def run
      @value = yield
    rescue StandardError => error
      @error = error
    ensure
      @lock.synchronize do
        @finished = true
        @done.broadcast
      end
    end

    def wait = @lock.synchronize { @done.wait(@lock) until @finished }

    def result
      raise @error if @error

      @value
    end
  end

  def initialize
    @lock = Mutex.new
    @calls = {}
  end

  def fetch(key, &)
    call, mine = @lock.synchronize do
      @calls.key?(key) ? [@calls[key], false] : [@calls[key] = Call.new, true]
    end
    if mine
      call.run(&)
      @lock.synchronize { @calls.delete(key) }
    else
      call.wait
    end
    call.result
  end
end
```

条件変数（第 14 章）で待っています。`wait` を `until` で囲むのは、呼ばれていないのに目を覚ますことがあるからです。

これが守れるのは、1 つのプロセスの中だけです。プロセスが 10 個あれば、最大で 10 回計算します。全体で 1 回にしたいなら、データベースのロック（第 22 章）を使います。ふつうは、10 回なら十分です。

### 46-6 の解答

```ruby
# ch46/http_cache.rb　CDN の中で起きていること。みんなで使うキャッシュ
require "rack"

class HttpCache
  Entry = Data.define(:status, :headers, :body, :stored_at, :max_age, :vary)

  def initialize(app, clock: -> { Process.clock_gettime(Process::CLOCK_MONOTONIC) })
    @app = app
    @clock = clock
    @entries = {}
    @lock = Mutex.new
  end

  def call(env)
    return @app.call(env) unless cacheable_request?(env)

    entry = find(env)
    return respond(entry, "HIT") if entry && fresh?(entry)

    env = env.merge("HTTP_IF_NONE_MATCH" => entry.headers["etag"]) if entry&.headers&.key?("etag")
    status, headers, body = @app.call(env)
    headers = Rack::Headers[headers]
    if status == 304 && entry
      body.close if body.respond_to?(:close)
      return respond(store(env, entry.status, entry.headers.merge(headers), entry.body) || entry, "REVALIDATED")
    end
    return [status, headers.merge("x-cache" => "MISS"), body] unless shareable?(status, headers)

    respond(store(env, status, headers, read(body)), "MISS")
  end

  private

  # ログインの印が付いた頼みは、その人だけのもの
  def cacheable_request?(env)
    env["REQUEST_METHOD"] == "GET" && !env.key?("HTTP_AUTHORIZATION") && !env.key?("HTTP_COOKIE")
  end

  # 「みんなに見せてよい」と、はっきり書いてあるものだけを置く
  def shareable?(status, headers)
    control = directives(headers)
    status == 200 && control.key?("public") && max_age(control).positive? &&
      !control.key?("no-store") && !headers.key?("set-cookie") && headers["vary"] != "*"
  end

  def directives(headers)
    headers["cache-control"].to_s.downcase.split(",").to_h { |part| part.strip.split("=", 2).then { |name, value| [name, value] } }
  end

  def max_age(control) = (control["s-maxage"] || control["max-age"]).to_i

  def store(env, status, headers, body)
    return unless shareable?(status, headers)

    vary = headers["vary"].to_s.downcase.split(",").map(&:strip).sort
    entry = Entry.new(status:, headers:, body:, stored_at: @clock.call, max_age: max_age(directives(headers)), vary:)
    @lock.synchronize { (@entries[url(env)] ||= {})[variant(env, vary)] = entry }
    entry
  end

  def find(env)
    @lock.synchronize do
      @entries.fetch(url(env), {}).find { |key, entry| key == variant(env, entry.vary) }&.last
    end
  end

  def url(env) = [env["rack.url_scheme"], env["HTTP_HOST"], env["PATH_INFO"], env["QUERY_STRING"]].join(" ")
  def variant(env, vary) = vary.map { |name| [name, env["HTTP_#{name.upcase.tr("-", "_")}"]] }
  def age(entry) = (@clock.call - entry.stored_at).to_i
  def fresh?(entry) = age(entry) < entry.max_age

  def respond(entry, label)
    [entry.status, entry.headers.merge("age" => age(entry).to_s, "x-cache" => label), [entry.body]]
  end

  def read(body)
    text = +""
    body.each { |chunk| text << chunk }
    text
  ensure
    body.close if body.respond_to?(:close)
  end
end
```

- 「置いてはいけないもの」を並べるのではなく、**`public` と書いてあるものだけを置く**ことにしました。第 40 章の「よいものを決める」と同じです
- 本物の CDN は、設定しだいで `Cache-Control` を無視します。「画像だけ」のつもりが、`/users/me.jpg` のような URL を画像とみなして、個人の画面を置いてしまう。そんな攻撃も知られています
- `Vary: *` は、「何が違うかは言えない」という意味なので、置けません

## 第 47 章

### 47-1 の解答

平均 237 ミリ秒、p50 41 ミリ秒、p95 1,900 ミリ秒。

1. **p50 と p95 の 2 つ。** 「ふだんは 41 ミリ秒。でも、10 回に 1 回は 2 秒かかる」と伝えます。平均の 237 ミリ秒は、**1 回も起きていない時間**です。ふだんの遅さも、ひどいときの遅さも、伝えていません
2. 1 回で遅くないのは 9 割。5 回とも遅くないのは 0.9 × 0.9 × 0.9 × 0.9 × 0.9 ＝ 約 6 割。**4 割の人が、2 秒待ちます**

20 回しか測っていないので、p95 は、上から 2 番目のたった 1 つの値です。目標と比べるなら、数百回は測ります。

### 47-2 の解答

1. 40 × 0.15 ＝ 6 本以上。ぎりぎりでは行列ができるので、倍の 12 本は用意します。CPU を使うのは 0.05 秒なので、40 × 0.05 ＝ 2 コア分
2. Web は 1 台で 10 本、ワーカーは合わせて 20 本。(100 － 20) ÷ 10 ＝ 8 台が計算上の限界です。管理や移行のための接続も要るので、7 台までにします。それより増やすなら、接続をまとめる PgBouncer などを、あいだに置きます
3. 10 ÷ 0.08 ＝ 125 件。平均は p95 より短いので、実際には、それより多く返せます。本文の測定では 172 件でした

### 47-3 の解答

```ruby
# ch47/load_tester.rb　たくさんの人が同時に使うふりをして、時間を測る
require "net/http"

class LoadTester
  Result = Data.define(:times, :errors, :seconds) do
    def rate = (times.size + errors) / seconds

    # 小さい順に並べて、percent % の人がそれ以下で済む時間
    def percentile(percent)
      return if times.empty?

      times.sort[(times.size * percent / 100.0).ceil.clamp(1, times.size) - 1]
    end

    def to_s
      parts = [50, 95, 99].map { |percent| format("p%d %.1f ms", percent, percentile(percent).to_f * 1000) }
      format("%.0f 件/秒　%s　失敗 %d 件", rate, parts.join("　"), errors)
    end
  end

  def initialize(url, headers: {})
    @uri = URI(url)
    @headers = headers
  end

  # users 人が、seconds 秒のあいだ、返事が来るたびに次を送る
  def run(users:, seconds:)
    started = now
    deadline = started + seconds
    people = Array.new(users) { Thread.new { visit_until(deadline) } }.map(&:value)
    Result.new(times: people.flat_map(&:first), errors: people.sum(&:last), seconds: now - started)
  end

  private

  def visit_until(deadline)
    times = []
    errors = 0
    # 1 人 1 本の接続を、使い回す
    Net::HTTP.start(@uri.host, @uri.port) do |http|
      while now < deadline
        began = now
        response = http.get(@uri.request_uri, @headers)
        response.is_a?(Net::HTTPSuccess) ? times << (now - began) : errors += 1
      end
    end
    [times, errors]
  rescue SystemCallError, Timeout::Error, EOFError
    [times, errors + 1]
  end

  def now = Process.clock_gettime(Process::CLOCK_MONOTONIC)
end

if __FILE__ == $PROGRAM_NAME
  url, seconds = ARGV
  tester = LoadTester.new(url, headers: ENV["TOKEN"] ? { "Authorization" => "Bearer #{ENV["TOKEN"]}" } : {})
  [1, 2, 4, 8, 16, 32].each { |users| puts format("%2d 人　%s", users, tester.run(users:, seconds: (seconds || 5).to_i)) }
end
```

- **失敗した返事の時間は、混ぜません。** すぐに返る 503 が混ざると、壊れているのに「速くなった」ように見えます
- 時間には `Process.clock_gettime` を使います。`Time.now` は、時計の調整で前後することがあります
- この道具は、返事が遅くなると、送る数も減ります。本物の利用者は、そんなに遠慮してくれません。1 秒に決まった数を送り続けたいときは、k6 の `constant-arrival-rate` を使います

### 47-4 の解答

```ruby
# app/models/weekly_report.rb
# 1 週間の報告。人ごとに、終わらせた数、残っている数、いちばん長く過ぎているタスクを出す
class WeeklyReport
  Row = Data.define(:name, :done, :remaining, :oldest_overdue)

  def initialize(project, today: Date.current)
    @project = project
    @today = today
  end

  def rows
    counts = counts_by_assignee
    oldest = oldest_overdue_by_assignee
    @project.members.pluck(:id, :name).sort_by(&:last).map do |id, name|
      done, remaining = counts.fetch(id, [0, 0])
      Row.new(name: name, done: done, remaining: remaining, oldest_overdue: oldest[id])
    end
  end

  private

  # 月曜の始まりから、today が終わるまで
  def this_week = [@today.beginning_of_week.beginning_of_day, @today.next_day.beginning_of_day]

  # { 担当の番号 => [今週終わらせた数, 残っている数] }　数えるのは、データベース
  def counts_by_assignee
    done = Task.sanitize_sql(["count(*) FILTER (WHERE status = 'done' AND completed_at >= ? AND completed_at < ?)", *this_week])
    @project.tasks.group(:assignee_id)
      .pluck(:assignee_id, Arel.sql(done), Arel.sql("count(*) FILTER (WHERE status <> 'done')"))
      .to_h { |id, *numbers| [id, numbers] }
  end

  # { 担当の番号 => 題名 }　担当ごとに、並べた先頭の 1 件だけ
  def oldest_overdue_by_assignee
    @project.tasks.not_done.where(due_on: ...@today).order(:assignee_id, :due_on, :id)
      .pluck(Arel.sql("DISTINCT ON (assignee_id) assignee_id, title")).to_h
  end
end
```

- 直す前は、タスクを全部メモリーに読み、1 件ごとに担当の人を問い合わせていました（N+1）。直した後は、数えることも、並べることも、データベースに頼んでいます
- `count(*) FILTER (WHERE …)` は、条件に合うものだけを数えます。1 回の `GROUP BY` で、2 種類の数が出ます（第 19 章）
- `DISTINCT ON (assignee_id)` は、並べた順で、担当ごとに先頭の 1 件だけを残します

1,000 件のプロジェクトで、215 ミリ秒から 7 ミリ秒になりました。10 万件でも 49 ミリ秒です。

### 47-5 の解答

```ruby
# app/models/slow_request.rb
# 遅かったリクエストの内訳を、1 行にまとめる
class SlowRequest
  LIMIT = 500  # ミリ秒

  # event は、process_action.action_controller の知らせ
  def initialize(event)
    @event = event
    @payload = event.payload
  end

  def slow? = @event.duration >= LIMIT

  def to_s
    [
      "SLOW", "#{@event.duration.round}ms", @payload[:method], path, "#{@payload[:controller]}##{@payload[:action]}",
      @payload[:status] || "error", "db=#{@payload[:db_runtime].to_i}ms(#{@payload[:queries_count].to_i})",
      "view=#{@payload[:view_runtime].to_i}ms", "gc=#{@event.gc_time.round}ms", "objects=#{@event.allocations}"
    ].join(" ")
  end

  private

  # ? から後ろには、検索のことばやトークンが入っている。残さない
  def path = @payload[:path].to_s.split("?").first
end
```

```ruby
# config/initializers/slow_requests.rb
ActiveSupport::Notifications.subscribe("process_action.action_controller") do |event|
  slow = SlowRequest.new(event)
  Rails.logger.warn(slow.to_s) if slow.slow?
end
```

`?` から後ろを残さないのは、第 41 章と同じ理由です。`db` が大きければ SQL を、`gc` が大きければ物の作りすぎを、どちらも小さいのに遅ければ、外の返事を待っている所を疑います。

### 47-6 の解答

```ruby
# ch47/tiny_profiler.rb　1 ミリ秒ごとに「いま、どこを動かしているか」を書き留める
class TinyProfiler
  Report = Data.define(:value, :samples) do
    # その場所そのものにいた割合
    def self_share = share { |stack| stack.first(1) }

    # その場所と、そこから呼んだ先を合わせた割合
    def total_share = share(&:uniq)

    def to_s
      total = total_share
      self_share.first(5).map { |name, own| format("%4d%% %4d%%  %s", own * 100, total[name] * 100, name) }.unshift("自分  合計").join("\n")
    end

    private

    def share(&)
      counts = samples.flat_map(&).tally
      counts.transform_values { |count| count.fdiv(samples.size) }.sort_by { |name, value| [-value, name] }.to_h
    end
  end

  def self.run(interval: 0.001)
    samples = []
    depth = caller_locations(0).size  # ここより外側は、測りたいものではない
    before = trap("PROF") { samples << caller_locations(1) }
    ticker = start_ticker(interval)
    value = yield
    stop(ticker)
    Report.new(value:, samples: samples.map { |stack| labels(stack, depth) }.reject(&:empty?))
  ensure
    stop(ticker)
    trap("PROF", before || "DEFAULT")
  end

  # 合図を送り続ける、別のプロセス。中のスレッドだと、忙しいときに順番が回ってこない
  def self.start_ticker(interval)
    parent = Process.pid
    fork do
      trap("TERM") { exit!(0) }
      loop { sleep(interval) and Process.kill("PROF", parent) }
    rescue Errno::ESRCH
      exit!(0)  # 親がいなくなった
    end
  end

  def self.stop(ticker)
    return if ticker.nil? || Process.waitpid(ticker, Process::WNOHANG)

    Process.kill("TERM", ticker)
    Process.waitpid(ticker)
  rescue Errno::ESRCH, Errno::ECHILD
    nil  # もう止まっている
  end

  # いちばん外側の、このクラスと呼んだ側を取り除く
  def self.labels(stack, depth) = stack[0...-(depth + 1)].map(&:label)
end
```

中のスレッドで「1 ミリ秒ごとに見る」と書いても、うまくいきません。計算し続けるスレッドは、ほかのスレッドに 0.1 秒ほど順番を渡さないからです（第 14 章）。シグナルなら、動いている本人に割り込みます。

試しに、60,000 行の JSON のログを読む処理に向けると、時間の半分近くを `String#to_i` が使っていました。`Time.iso8601` の中で、数字を読んでいる所です。**予想では、JSON を読む所がいちばん重いと思っていました。** 測る前の予想は、よく外れます。

## 総合演習

### 報告書の例

**性能の報告：タスク管理アプリ**

**結論。** 10 万件のプロジェクトの画面が、42 秒から 0.04 秒になった。サーバーが使うメモリーは、1.3 GB から、ほとんど増えなくなった。API と書き出しも、2 倍から 6 倍速くなった。

**測り方。** CPU 2 コアの Linux。Puma は 1 プロセス、3 スレッド。本番の設定。`script/big_data.rb` の 10 万件。k6 を同じ機械で動かした。

**結果**

| 画面 | 直す前 | 直した後 | したこと |
| --- | --- | --- | --- |
| 一覧の画面 | 1 人で 42 秒。72 MB の HTML | 1 人 p50 36 / p95 41 ミリ秒。10 人 p95 473 ミリ秒 | 50 件ずつ。並びと同じインデックス。見出しの数とラベルをキャッシュ |
| 一覧の API | 1 人 p50 33 ミリ秒。10 人 p95 336 ミリ秒 | 1 人 p50 13 ミリ秒。10 人 p95 196 ミリ秒 | 並びと同じインデックス |
| 1 週間の報告 | なし | 1 人 p50 8 ミリ秒。10 人 p95 111 ミリ秒 | SQL で数え、キャッシュ |
| CSV の書き出し | 13.5 秒、886 MB | 2.1 秒、200 MB | 要る列だけを、SQL で受け取る |

**思ったより効かなかったこと。** 一覧を 50 件ずつにしただけでは、まだ 103 ミリ秒かかった。残りを調べると、**絞り込みの欄に出すラベルの一覧**に 46 ミリ秒、見出しの「何件中 何件」に 14 ミリ秒かかっていた。表に出ている 50 件ではなく、まわりの小さな部品が、10 万件を見ていた。

**これからすること。** 一覧の画面は、10 人で p95 473 ミリ秒。目標の 200 ミリ秒には届いていない。SQL はもう小さいので、プロセスを増やす。画面を組み立てる時間も減らしたい。

目標に届かなかったことも、そのまま書きます。**届かなかった数字は、次に何をするかを教えてくれます。**

### コードの例

```ruby
# db/migrate/20261218100000_add_list_indexes_to_tasks.rb
class AddListIndexesToTasks < ActiveRecord::Migration[8.1]
  # 書き込みを止めずに作る（第 26 章）
  disable_ddl_transaction!

  def change
    # API の一覧と、同じ並び
    add_index :tasks, "project_id, coalesce(due_on, 'infinity'::date), id", name: "index_tasks_for_api", algorithm: :concurrently
    # 画面の一覧と、同じ並び
    add_index :tasks, %i[project_id completed_at due_on id], order: { completed_at: :desc }, name: "index_tasks_for_list", algorithm: :concurrently
  end
end
```

```ruby
# app/models/list_page.rb
# 1 ページ分だけを読む。1 件多く読んで、続きがあるかを知る
class ListPage
  SIZE = 50
  LAST = 1_000  # でたらめに大きい数で、データベースを走らせない

  attr_reader :number

  def initialize(scope, number)
    @scope = scope
    @number = number.to_i.clamp(1, LAST)
  end

  def items = rows.first(SIZE)
  def next_number = (number + 1 if rows.size > SIZE && number < LAST)
  def previous_number = (number - 1 if number > 1)

  private

  def rows = @rows ||= @scope.limit(SIZE + 1).offset((number - 1) * SIZE).to_a
end
```

```ruby
# app/controllers/projects_controller.rb の show
@tasks = @project.tasks.filter_by(**@filter).includes(:assignee, :labels).sorted_by(params[:sort])
respond_to do |format|
  format.html { @page = ListPage.new(@tasks, params[:page]) }
  format.csv { send_data TaskCsvExport.new(@tasks).to_s, filename: "tasks-#{@project.id}.csv" }
end
```

```erb
<%# app/views/projects/show.html.erb　一覧のすぐ下 %>
<% if @page.previous_number || @page.next_number %>
  <nav class="pages" aria-label="ページ">
    <%= link_to "前の 50 件", project_path(@project, **@filter, sort: params[:sort], page: @page.previous_number), rel: "prev" if @page.previous_number %>
    <%= link_to "次の 50 件", project_path(@project, **@filter, sort: params[:sort], page: @page.next_number), rel: "next" if @page.next_number %>
  </nav>
<% end %>
```

見出しの数とラベルは、プロジェクトが変わるまで置いておきます。

```ruby
# app/models/project.rb
def progress
  return Progress.new(done: done_count, total: tasks_count) if has_attribute?(:tasks_count)

  Progress.new(**summary.slice(:done, :total))
end

def label_names = summary[:labels]

private

# 見出しと絞り込みに使う値。全部のタスクを見るので、変わるまで置いておく
def summary
  @summary ||= Rails.cache.fetch(["project-summary/v1", self], expires_in: 1.day, race_condition_ttl: 10.seconds) do
    counts = tasks.group(:status).count
    { done: counts.fetch("done", 0), total: counts.values.sum, labels: labels.pluck(:name) }
  end
end
```

絞り込みの欄と、タスクのフォームの `project.labels.map(&:name)` を、`project.label_names` に替えます。

1 週間の報告は、演習 47-4 の `WeeklyReport` に、キャッシュから取り出す入口を足します。

```ruby
# app/models/weekly_report.rb（一部）
# 人の名前も出るので、メンバーの更新時刻もキーに入れる。クラスではなく、ただのハッシュを置く
def self.fetch(project, today: Date.current)
  key = ["weekly-report", VERSION, project, project.members, today]
  Rails.cache.fetch(key, expires_in: 1.day, race_condition_ttl: 10.seconds) { new(project, today: today).rows.map(&:to_h) }
end
```

```ruby
# app/controllers/reports_controller.rb
class ReportsController < ApplicationController
  # GET /projects/:project_id/report
  def show
    @project = find_project(params.expect(:project_id))
    @rows = WeeklyReport.fetch(@project)
  end
end
```

```ruby
# app/jobs/weekly_reports_job.rb
# 毎週月曜の朝に動く。使っているプロジェクトを、管理している人に分ける
class WeeklyReportsJob < ApplicationJob
  def perform(week = Date.current.beginning_of_week)
    Membership.owner.joins(:project).merge(Project.active).includes(:project, :user).find_each do |membership|
      WeeklyReportJob.perform_later(membership.project, membership.user, week)
    end
  end
end
```

```ruby
# app/jobs/weekly_report_job.rb
require "net/smtp"

class WeeklyReportJob < ApplicationJob
  retry_on Net::OpenTimeout, Net::ReadTimeout, Net::SMTPServerBusy, Errno::ECONNREFUSED,
    wait: :polynomially_longer, attempts: 5

  def perform(project, user, week)
    # 待っているあいだに、管理する人ではなくなったのかもしれない
    return unless user.memberships.owner.exists?(project: project)

    WeeklyMail.once(project, user, week) { TasksMailer.weekly(user, project, week).deliver_now }
  end
end
```

```ruby
# app/models/weekly_mail.rb
# 「この人に、この週の報告を送った」という印
class WeeklyMail < ApplicationRecord
  belongs_to :project
  belongs_to :user

  def self.once(project, user, week)
    transaction do
      mark = { project_id: project.id, user_id: user.id, week: week }
      yield if insert(mark, unique_by: %i[project_id user_id week]).any?
    end
  end
end
```

```ruby
# app/mailers/tasks_mailer.rb（一部）
# week は、送る週の月曜日。その前の日までの 1 週間を数える
def weekly(user, project, week)
  @user = user
  @project = project
  @rows = WeeklyReport.new(project, today: week - 1).rows
  mail to: user.email, subject: "「#{project.name}」の 1 週間"
end
```

`week` は、送る週の月曜日です。報告するのは、その前の日までの 1 週間。月曜の朝 7 時に終わらせたタスクを数えないよう、`today` に日曜日を渡しています。

画面とメールの文面は、演習 46-4 の統計の画面と、朝のメールをまねて作れます。

```yaml
# config/recurring.yml の production: に足す
weekly_reports:
  class: WeeklyReportsJob
  schedule: every monday at 8am Asia/Tokyo
```

---

[前へ：第9部 総合演習](capstone.md) ｜ [目次](../README.md) ｜ [次へ：第10部 本番運用と卒業制作](../part10/README.md)
