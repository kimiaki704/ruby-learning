# 第 44 章　Rails のテスト：種類、RSpec、ブラウザ

## この章のゴール

- 確かめたいことに合わせて、Rails のテストの種類を選べる
- fixtures と、その場で作るデータを使い分けられる
- 落ちた表示から、原因に早くたどり着ける
- RSpec で書かれたテストを読み、同じことを書ける
- ブラウザを動かすテストを、不安定にせずに書ける

## iOS の視点

XCUITest で、`sleep(3)` をあちこちに書いたことはありませんか。あとから `waitForExistence(timeout:)` を知って、書き直したはずです。Rails のブラウザのテストも、つまずく所は同じです。

もう 1 つ。Rails 4 のころに書いた `get :index` や `assigns(:tasks)` は、いまは使いません。前の章の言い方をすれば、あれは「中身」を確かめるテストでした。いまは、**リクエストを送り、返ってきたものを見ます。**

## 種類と置き場所

| 置き場所 | 確かめること | 親のクラス |
| --- | --- | --- |
| `test/models` | モデルの決まり、計算、SQL | `ActiveSupport::TestCase` |
| `test/integration` | リクエストから応答まで。権限、検証、画面の中身 | `ActionDispatch::IntegrationTest` |
| `test/mailers`、`test/jobs` | メールとジョブ（第 45 章） | `ActionMailer::TestCase`、`ActiveJob::TestCase` |
| `test/channels` | WebSocket につなげる人（第 37 章） | `ActionCable::Connection::TestCase` |
| `test/system` | 本物のブラウザで、画面の動きまで | `ApplicationSystemTestCase` |

迷ったら `test/integration` です。いちばん少ない手間で、いちばん多くの間違いを見つけます。

### 動かし方

```bash
bin/rails test                               # 全部。ブラウザのものは除く
bin/rails test test/models/task_test.rb:12   # 12 行目のテストだけ
bin/rails test -n /期限/                     # 名前で選ぶ
bin/rails test --fail-fast                   # 最初の失敗で止める
bin/rails test --profile 5                   # 遅いものを、5 つ教える
bin/rails test:system                        # ブラウザのものだけ
```

直しているあいだは、1 つのファイルだけを流します。区切りがついたら、全部を流します。

### 落ちたときに見る順番

1. **`Failure` か、`Error` か。** 期待と違ったのか、途中で例外が出たのか
2. **期待（Expected）と、実際（Actual）。** 302 なら、行き先まで読む
3. **`log/test.log`。** 届いたパラメータ、流れた SQL、状態コードが残っている
4. それでも分からなければ、`binding.break` で止めて、`response.body` を見る

「増えるはずが、増えなかった」と出たら、まず状態コードを見てください。ほとんどは、422 か 400 か 302 です。

## データの用意

### fixtures の仕組み

`test/fixtures` の YAML は、**最初に 1 回だけ**まとめて入ります。そのあと、テストは 1 つずつトランザクションの中で動き、終わると取り消されます（第 22 章）。だから、速くて、順番が変わっても影響し合いません。

弱点は、遠くにあることです。1 つ足すと、件数を数えているテストが、まとめて落ちます。

この教材では、次のように分けてきました。

- **登場人物は、fixtures に置く。** 利用者、プロジェクト、役割
- **そのテストの主役は、テストの中で作る。** 締め切りを過ぎたタスクなら、その場で作り、締め切りも見せる

### 取り消しが、じゃまになるとき

取り消される前の変更は、ほかの接続からは見えません。いくつものスレッドが同時に書くテスト（演習 36-6 の、10 個の同時の送信）では、そのクラスだけ取り消しをやめ、自分で片付けます。

```ruby
self.use_transactional_tests = false
teardown { IdempotencyKey.delete_all }
```

## RSpec を読む

ここまで、Rails に付いてくる Minitest を使ってきました。仕事で見る Rails のテストは、**RSpec** のことも多いはずです。言葉は違っても、していることは同じです。

```ruby
# Minitest
class AddTaskTest < ActionDispatch::IntegrationTest
  test "見るだけの人は、断られて、増えない" do
    sign_in_as users(:suzuki)
    assert_no_difference "Task.count" do
      post project_tasks_url(projects(:home)), params: { task: { title: "卵を買う" } }
    end
    assert_response :forbidden
  end
end
```

```ruby
# spec/requests/tasks_spec.rb
require "rails_helper"

RSpec.describe "タスクを足す", type: :request do
  let(:project) { create(:project) }

  before { sign_in_as member.user }

  context "見るだけの人のとき" do
    let(:member) { create(:membership, :viewer, project:) }

    it "断られて、増えない" do
      expect { add_task }.not_to change(Task, :count)
      expect(response).to have_http_status(:forbidden)
    end
  end

  context "書ける人のとき" do
    let(:member) { create(:membership, project:) }

    it "増えて、プロジェクトのページへ移る" do
      expect { add_task }.to change(project.tasks, :count).by(1)
      expect(response).to redirect_to(project_path(project))
    end
  end

  def add_task = post(project_tasks_path(project), params: { task: { title: "卵を買う" } })
end
```

| Minitest | RSpec |
| --- | --- |
| `class …Test` | `RSpec.describe "…"`。中に `context` で場合分け |
| `test "…"` | `it "…"` |
| `setup` | `before` |
| `users(:yamada)`（fixtures） | `let(:user) { create(:user) }`（FactoryBot） |
| `assert_equal 3, x` | `expect(x).to eq(3)` |
| `assert_difference "Task.count"` | `expect { … }.to change(Task, :count).by(1)` |
| `assert_response :forbidden` | `expect(response).to have_http_status(:forbidden)` |
| `assert_predicate x, :done?` | `expect(x).to be_done` |

読むときに、つまずきやすい所が 3 つあります。

- **`let` は、使ったときに初めて動く。** 使わなければ、何も作られない。先に作りたいときは `let!`
- **`context` の中で `let` を書き直すと、外側の `before` にも効く。** 上の例の `member` がそう。`before` は 1 つなのに、ログインする人が変わる
- **`build` は作るだけ、`create` は保存までする。** 保存しなくてよいなら `build` のほうが速い

データは、FactoryBot の「ひな形」から作ります。

```ruby
# spec/factories.rb
FactoryBot.define do
  factory :user do
    name { "山田" }
    sequence(:email) { |number| "user#{number}@example.com" }
    password { SignIn::PASSWORD }
  end

  factory :project do
    name { "家のこと" }
  end

  factory :membership do
    user
    project
    role { "member" }

    trait(:owner) { role { "owner" } }
    trait(:viewer) { role { "viewer" } }
  end

  factory :task do
    project
    title { "牛乳を買う" }

    trait(:done) { status { "done" } }
    trait(:overdue) { due_on { Date.yesterday } }
  end
end
```

入れるときは、`Gemfile` に 2 つ足し、`bin/rails generate rspec:install` を実行します。

```ruby
group :development, :test do
  gem "factory_bot_rails", "6.5.1"
  gem "rspec-rails", "8.1.0"
end
```

どちらがよいかは、好みの問題です。**入った会社のものに合わせ、1 つのアプリに 2 つを混ぜない。** これだけ守れば、困りません。

## ブラウザを動かす

JavaScript が関わる動きは、リクエストのテストでは確かめられません。Rails のシステムテストは、本物の Chrome を、画面を出さずに動かします。

```bash
bin/rails generate system_test tasks
```

できた `test/application_system_test_case.rb` に、少し足します。

```ruby
# test/application_system_test_case.rb
require "test_helper"

# ボタンの aria-label でも探せるようにする
Capybara.enable_aria_label = true

class ApplicationSystemTestCase < ActionDispatch::SystemTestCase
  driven_by :selenium, using: :headless_chrome, screen_size: [1400, 1400]

  def log_in(email)
    visit new_session_url
    fill_in "メールアドレス", with: email
    fill_in "パスワード", with: SignInHelper::PASSWORD
    click_on "ログイン"
    assert_button "ログアウト"
  end
end
```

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
end
```

ボタンや入力欄は、**利用者に見える文字**で探します。`#btn-3` のような目印で探すと、見た目が壊れていても通ってしまいます。文字で探せないなら、読み上げを使う人にも見つけられません。

タスクの前にある丸いボタンには、文字がありません。`aria-label="終わった：牛乳を買う"` と付けてあります（第 31 章）。Capybara は、ふつう `aria-label` を見ないので、`enable_aria_label` を入れました。

### 待ち方

Turbo は、画面をあとから差し替えます。押した直後には、まだ変わっていません。Capybara の多くのメソッドは、**見つかるまで 2 秒ほど待ってくれます。** 待たない書き方をすると、ときどき落ちます。

| ときどき落ちる | 待ってくれる |
| --- | --- |
| `sleep 1` | `assert_text "作りました"` |
| `assert_equal 3, all("li.task").size` | `assert_selector "li.task", count: 3` |
| `assert_not page.has_text?("牛乳")` | `assert_no_text "牛乳"` |
| `assert_equal "/", page.current_path` | `assert_current_path "/"` |
| 押してすぐ `assert Task.last.done?` | 画面の変化を確かめてから、データベースを見る |

コツは 1 つです。**操作したら、画面がどう変わったかを確かめてから、次へ進む。**

落ちたときの画面は、`tmp/screenshots` に残ります。まず、それを見てください。

### 増やしすぎない

ブラウザのテストは、1 本に 1 秒ほどかかります。同じ時間で、結合テストなら 6 本流せます。「登録」「最初のタスク」「支払い」のような、止まったら困る流れと、JavaScript でしかできない動きに絞ります。入力の間違いの細かい場合分けは、結合テストに任せます。

## 速く保つ

テストが遅いと、流さなくなります。流さないテストは、ないのと同じです。

- **並列で動かす。** `test_helper.rb` の `parallelize` が、CPU の数だけプロセスを分ける。50 本より少ないときは、1 つで動く
- **遅いものから直す。** `--profile` で見つける。いちばん上は、最初に動いたせいで準備の時間を背負っていることもある。2 回測る
- **外へ行かない。** 通信は、代役に替える
- **わざと遅いものを、速くする。** パスワードのハッシュは、テストのあいだだけ軽くしてある。`has_secure_password` は、Rails が自動でそうしてくれる

## まとめ

- 迷ったら `test/integration`。リクエストを送り、返ってきたものを見る
- 登場人物は fixtures、主役はその場で作る
- 「増えない」と言われたら、状態コードから見る
- RSpec は、`let` が使うまで動かないことを覚えれば読める
- ブラウザのテストは、画面の変化を待ってから次へ進む

## 演習課題

### 44-1 ★ どこに書くか

それぞれ、どの置き場所に書きますか。

1. 期限切れのタスクだけを返す `Task.overdue`
2. ログインしていない人が開くと、ログインの画面へ移る
3. 入力した文字数が、打つたびに変わる
4. 招待のメールの宛先と、リンクの URL
5. よその人のブラウザから、WebSocket につなごうとすると断られる
6. API の応答が、説明書どおりの形をしている

### 44-2 ★ 落ちた表示を読む

本物の表示です。原因と、次に見る所を答えてください。

```text
1) Expected response to be a <2XX: success>, but was a <302: Found>
   redirect to <http://www.example.com/session/new>

2) "Task.count" didn't change by 1, but by 0.
   Expected: 4
     Actual: 3

3) Expected: "佐藤"
     Actual: "山田".

4) Capybara::ElementNotFound: Unable to find field "題名" that is not disabled
```

2 のテストは、`post project_tasks_url(project), params: { title: "卵を買う" }` と送っていました。

### 44-3 ★★ アプリを、わざと壊す

演習 43-6 の `Mutator` を `lib/mutator.rb` に写し、アプリのコードを 1 か所ずつ壊して、テストが気づくかを調べてください。

```ruby
# script/mutate.rb
# script/mutate.rb　アプリのコードを 1 か所ずつ壊し、テストが気づくかを見る
# 例: ruby script/mutate.rb app/models/project_policy.rb test/integration/authorization_test.rb
require "open3"
require_relative "../lib/mutator"

source, *tests = ARGV
abort "先にコミットしてください（途中で止めたとき、元に戻せるように）" unless system("git", "diff", "--quiet", "--", source)

original = File.read(source)
mutants = Mutator.new(original).mutants
begin
  survivors = mutants.select do |mutant|
    File.write(source, mutant.code)
    _, status = Open3.capture2e("bin/rails", "test", "--fail-fast", *tests)
    status.success?
  end
ensure
  File.write(source, original)
end

survivors.each { |mutant| puts "#{source}:#{mutant.line}　#{mutant.from} を #{mutant.to} に変えても、落ちません" }
puts "#{mutants.size} 個のうち、#{mutants.size - survivors.size} 個を見つけました"
```

正直に言うと、この教材のアプリでも、`app/models` の全部に走らせたら、**141 個のうち 69 個が見逃されました。** テストは 191 本あり、全部合格していました。残ったものを見て、テストを足すべきか、放っておいてよいかを、1 つずつ決めてください。自分のアプリでは、まず `project_policy.rb`、`invitation.rb`、`task.rb` から試します。

### 44-4 ★★ RSpec で書く

演習 39-4 の `invitations_test.rb` を、RSpec に書き直してください。`context` で場合を分け、同じ形の確かめが 2 回出てきたら `shared_examples` にまとめます。

**使い方のまとめ**

- `RSpec.configure { |config| config.include SignIn, type: :request }`：自分で作ったモジュールを、リクエストの spec で使えるようにする
- `config.include FactoryBot::Syntax::Methods`：`create(:user)` と短く書けるようにする
- `config.include ActiveSupport::Testing::TimeHelpers`：`travel` を使えるようにする
- `expect(project.members).to contain_exactly(guest)`：順番を気にせず、中身がちょうど同じか
- `shared_examples "作れない" do |role:, status:|` … `end` と、`it_behaves_like "作れない", role: "viewer", status: 403`：同じ確かめを、値を変えて使い回す

### 44-5 ★★ ブラウザのテストを 2 本

次の 2 つを、システムテストで書いてください。

1. 「消す」を押すと確認が出る。やめれば残り、進めば消える（`dismiss_confirm` と `accept_confirm`）
2. 山田さんがタスクを終わらせると、同じ画面を開いている佐藤さんのほうも、読み直さずに変わる（`using_session`）

どちらも、10 回続けて流して、1 度も落ちないことを確かめてください。

**使い方のまとめ**

- `dismiss_confirm { click_on "消す" }`、`accept_confirm { … }`：確かめる窓で「キャンセル」を押す、「OK」を押す
- `using_session("佐藤さん") { … }`：別の人のブラウザとして動かす
- `assert_current_path`、`assert_no_link`：いまのパスと、リンクがないことを確かめる。画面が変わるまで、少し待ってくれる

### 44-6 ★★★ 小さな RSpec

`describe`、`let`、`before`、`it`、`expect` が動く `MiniSpec` を書いてください。魔法に見えるものは、第 10 章のクラスと、第 9 章のブロックでできています。

```ruby
# ch44/mini_spec_test.rb
require "minitest/autorun"
require_relative "mini_spec"

class MiniSpecTest < Minitest::Test
  def test_通ったものと_落ちたもの
    results = run_spec("足し算") do
      it("1 + 1 は 2") { expect(1 + 1).to eq(2) }
      it("1 + 1 は 3") { expect(1 + 1).to eq(3) }
    end
    assert_equal ["足し算 1 + 1 は 2", "足し算 1 + 1 は 3"], results.map(&:name)
    assert_equal [true, false], results.map(&:passed?)
    assert_equal "3 のはずが、2 でした", results.last.error.message
  end

  def test_let_は使うまで動かず_例ごとに_1_回だけ動く
    calls = 0
    run_spec("let") do
      let(:number) { calls += 1 }
      it("使わない") { expect(1).to eq(1) }
      it("2 回使う") { expect(number + number).to eq(2) }
    end
    assert_equal 1, calls
  end

  def test_context_の中で_let_を上書きできる
    results = run_spec("あいさつ") do
      let(:name) { "山田" }
      let(:message) { "#{name}さん、ようこそ" }
      it("ふつう") { expect(message).to eq("山田さん、ようこそ") }
      context("佐藤さんのとき") do
        let(:name) { "佐藤" }
        it("変わる") { expect(message).to eq("佐藤さん、ようこそ") }
      end
    end
    assert_equal ["あいさつ ふつう", "あいさつ 佐藤さんのとき 変わる"], results.map(&:name)
    assert results.all?(&:passed?)
  end

  def test_before_は_外から順に_例のたびに動く
    order = []
    run_spec("外") do
      before { order << :outer }
      it("外の例") { order << :example }
      context("中") do
        before { order << :inner }
        it("中の例") { order << :example }
      end
    end
    assert_equal %i[outer example outer inner example], order
  end

  def test_例どうしは_混ざらない
    results = run_spec("残り物") do
      it("置いていく") { @left = 1 }
      it("見えない") { expect(@left).to eq(nil) }
    end
    assert results.all?(&:passed?)
  end

  def test_not_to_と_be_と_例外
    results = run_spec("いろいろ") do
      it("空") { expect([]).to be_empty }
      it("空でない") { expect([1]).not_to be_empty }
      it("例外") { expect { Integer("a") }.to raise_error(ArgumentError) }
      it("例外が出ない") { expect { 1 }.to raise_error(ArgumentError) }
      it("途中で壊れる") { nil.upcase }
    end
    assert_equal [true, true, true, false, false], results.map(&:passed?)
    assert_kind_of NoMethodError, results.last.error
  end

  private

  def run_spec(...) = MiniSpec.describe(...).run
end
```

**使い方のまとめ**

- `Class.new(parent) { … }`：名前のないクラスを、その場で作る。`parent` を受けつぐ
- `class_exec(&block)`：ブロックを、そのクラスの中に書いたものとして動かす
- `object.instance_exec(&block)`：ブロックを、そのオブジェクトの中で動かす。`@` の付いた変数やメソッドが使える

---

[前へ：第43章 テスト戦略](ch43-test-strategy.md) ｜ [目次](../README.md) ｜ [次へ：第45章 非同期処理](ch45-async-jobs.md)
