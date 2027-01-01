# 第 8 部　総合演習

## 課題：自分のアプリの診断レポート

第 5〜7 部で育てたタスク管理アプリを、**よその人が作ったものだと思って**調べ、見つけた弱い所を直し、報告書にまとめてください。

作った本人は、「ここは大丈夫」と思い込みます。だから、思い込みではなく、手順で調べます。仕事でも、公開の前や、大きな変更のあとに、同じことをします。

## 仕様

| 項目 | 決まり |
| --- | --- |
| 範囲 | 自分の機械で動かしている、自分のアプリだけ |
| 調べ方 | 下の点検表を、上から順に。1 行ごとに、**どうやって確かめたか**を書く |
| 見つける数 | 3 つ以上 |
| 直す数 | 2 つ以上。直す前に落ち、直した後に通るテストを付ける |
| 直さないもの | 理由と、見直す日を書く |
| 報告書 | `docs/security-report.md`。コードを読まない人にも、直す人にも役に立つように書く |

## 点検表

|  | 見る所 | 試すこと |
| --- | --- | --- |
| 1 | アクセス制御 | 持ち主、書ける人、見るだけの人、よその人の 4 人で、全部の URL を開く。番号を 1 つずらす。API でも同じことをする |
| 2 | 設定 | `curl -sI` でヘッダーを見る。Cookie の印（`HttpOnly`、`SameSite`）を見る |
| 3 | 依存 | 第 42 章の 3 つの道具を走らせる |
| 4 | 暗号化 | `psql` で全部の表を開き、読める形の秘密がないかを見る。ログも見る |
| 5 | インジェクション | 演習 40-5 の見本市を、最後に足した機能にも流す |
| 6 | 設計 | 招待、通知、書き出しを、「悪意のある人」「やめた人」「うっかりした人」の気持ちで使う |
| 7 | 認証 | パスワードを何回試せるか。ログインは、いつまで続くか。ログアウトしたら、本当に切れるか |
| 8 | 完全性 | 外から届くもの（Google の返事、取り込む CSV、取ってきたページ）を、確かめてから使っているか |
| 9 | 記録 | 自分で攻撃してみたあと、その跡が残っているか。秘密が残っていないか |
| 10 | 例外 | データベースを止める。通信を切る。同じボタンを、同時に 2 回押す |

## 報告書の型

```markdown
# 診断報告書：アプリの名前

- 診断した日：
- 範囲：（どこを見たか。どこは見ていないか）
- 使った道具：

## ひとことで

（いまも危ないか。何を急ぐか。3 行まで）

## 見つけたもの

### 1. 題名（深刻さ：高・中・低）

- 起きること：（誰が、何をされるか）
- 起こし方：（自分のアプリで再現する手順）
- 直し方：
- 確かめ方：（テストの名前）

## 理由を付けて、受け入れたもの

## 確かめて、問題がなかったもの
```

深刻さは、**起きたときのひどさ**と、**起こしやすさ**の 2 つで決めます。誰でも、いつでも、全員分のデータを見られるなら「高」です。

## 進め方

1. 受け入れテストを写して、走らせる。どれが落ちるかを見る
2. 点検表を、最後まで通す。**途中で直し始めない。** 見つけたら、書いておくだけにする
3. 深刻さを付けて、並べ替える
4. 上から順に、落ちるテストを書いてから直す
5. 全部のテストを走らせ、ほかを壊していないかを見る
6. 報告書を書き、1 日おいて読み直す

## 受け入れテスト

下のうち 3 つは、第 41 章まで作ってきたアプリでは**落ちます**。わざと残したのではなく、この教材を書きながら診断して、本当に見つけたものです。

```ruby
# test/integration/security_test.rb
require "test_helper"

# 診断で見つけた弱点が、戻ってこないことを確かめる
class SecurityTest < ActionDispatch::IntegrationTest
  test "90 日使っていない端末は、画面でも API でも、ログアウトしている" do
    sign_in_as users(:yamada)
    token = { "Authorization" => "Bearer #{users(:yamada).sessions.issue_token}" }
    travel 91.days
    get root_url
    assert_redirected_to new_session_url
    get api_v1_projects_url, headers: token
    assert_response :unauthorized
  end

  test "使い続けていれば、切れない。書き込みは 1 日に 1 回まで" do
    sign_in_as users(:yamada)
    5.times do
      travel 60.days
      get root_url
      assert_response :success
    end
    before = Session.last.last_used_at
    travel 1.hour
    get root_url
    assert_equal before, Session.last.last_used_at
  end

  test "ログインの前に渡された印は、ログインのあとでは使えない" do
    ActionController::Base.allow_forgery_protection = true
    get new_session_url
    old = css_select("meta[name=csrf-token]").first["content"]
    post session_url, params: { authenticity_token: old, session: { email: "yamada@example.com", password: SignInHelper::PASSWORD } }
    assert_redirected_to root_url
    post projects_url, params: { authenticity_token: old, project_draft: { name: "勝手に作った" } }
    assert_response 422
  ensure
    ActionController::Base.allow_forgery_protection = false
  end

  test "どのページにも、守りのヘッダーが付く" do
    sign_in_as users(:yamada)
    [root_url, project_url(projects(:home)), task_url(tasks(:milk)), logins_url].each do |url|
      get url
      policy = response.headers["Content-Security-Policy"]
      assert_match "default-src 'self'", policy
      assert_match "frame-ancestors 'none'", policy
      assert_no_match(/unsafe-inline|unsafe-eval/, policy)
      assert_equal "nosniff", response.headers["X-Content-Type-Options"]
    end
  end

  test "ログに、パスワードもトークンも出ない" do
    output = StringIO.new
    logger = Logger.new(output)
    Rails.logger.broadcast_to(logger)
    post api_v1_session_url, params: { email: "yamada@example.com", password: SignInHelper::PASSWORD }, as: :json
    token = response.parsed_body["token"]
    get edit_password_url(token: "himitsu-no-link")
    get google_callback_url(code: "himitsu-no-code", state: "x")
    assert_match "[FILTERED]", output.string
    [SignInHelper::PASSWORD, token, "himitsu-no-link", "himitsu-no-code"].each { |secret| assert_not_includes output.string, secret }
  ensure
    Rails.logger.stop_broadcasting_to(logger)
  end
end
```

`google_callback_url` の行は、第 38 章の「Google でログイン」を足した人だけ、残してください。

### 手で確かめる

- [ ] 2 つのブラウザで別の人としてログインし、片方の URL をもう片方で開くと、404 になる
- [ ] 開発者ツールで Cookie を見ると、`session_id` に `HttpOnly` と `Lax` が付いている
- [ ] 画面を見ながら開発者ツールのコンソールを開いても、CSP の違反が出ていない
- [ ] 間違ったパスワードを続けて送ると、途中から断られる。記録の表に、その跡がある
- [ ] PostgreSQL を止めてから開くと、エラーの画面が出て、また動かすと元に戻る
- [ ] 報告書を、コードを読まない人に見せると、何が問題だったかが伝わる

## 仕上げに試すこと

1. 演習 41-6 の 6 桁の数字を、ログインに組み込む。スマートフォンをなくした人が、どうやって入り直すかまで考える
2. 退会を作る。書いたコメントと、1 人で持っているプロジェクトをどうするかを、先に決める。App Store では、アカウントを作れるアプリに、アプリの中から退会できることを求めている
3. 招待の一覧と、取り消しのボタンを作る
4. 攻撃の練習は、[Web Security Academy](https://portswigger.net/web-security)（英語、無料）のような、**練習のために作られた場所**でする。SQL インジェクションと XSS を 1 つずつ解くと、守る側の見方が変わる

## 修了チェック

- [ ] 多くの脆弱性に共通する原因を、1 文で言える（第 40 章）
- [ ] SQL、HTML、URL、ファイル、コマンドで、守り方を選べる（第 40 章）
- [ ] 印と `SameSite` が、それぞれ何を防ぐかを言える（第 40 章）
- [ ] 利用者の決めた URL へ取りに行くときの、守りを 5 つ言える（第 40 章）
- [ ] CSP を、知らせるだけの状態から入れていく手順を言える（第 41 章）
- [ ] 回数を、共有の場所で数える理由を言える（第 41 章）
- [ ] 秘密が漏れたとき、最初にすることを言える（第 41 章）
- [ ] 監査ログに残すものと、残してはいけないものを言える（第 41 章）
- [ ] 勧告を読み、「すぐ上げる」「待つ」「関係ない」を決められる（第 42 章）
- [ ] 道具で見つかる弱点と、人が見つける弱点の違いを言える（第 42 章）

これで、人に使ってもらう準備が、半分できました。残りの半分は、「たくさんの人が使っても、速く、壊れずに動くこと」です。次の第 9 部で扱います。

---

[前へ：第42章 依存パッケージと診断](ch42-dependencies.md) ｜ [目次](../README.md) ｜ [次へ：第8部 解答](answers.md)
