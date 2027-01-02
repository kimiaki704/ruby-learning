# 第 7 部　総合演習

## 課題：アプリから使えるようにする

第 36〜39 章で作った API を仕上げ、それを使う iOS か Flutter のアプリを作ってください。アプリは、あなたの得意な所です。サーバーを作った目で、いつもの通信のコードを書き直してみましょう。

## サーバーの仕様

| 項目 | 決まり |
| --- | --- |
| 入口 | `/api/v1`。画面と同じモデルを使い、コントローラとシリアライザーを分ける |
| ログイン | メールアドレスとパスワード、Sign in with Apple。返すのは自分のトークン |
| 権限 | 第 39 章の表のとおり。入っていないものは 404、役割が足りなければ 403 |
| 一覧 | 締め切りの近い順。カーソルで続きを渡す。`status` で絞り込める |
| 失敗 | すべて `application/problem+json`。`type` で見分けられる |
| 送り直し | タスクの作成は `Idempotency-Key` を受け付ける。キーは**利用者ごと**に分ける |
| 通知 | コメントが付いたら、担当の人と、前にコメントした人の端末へ |
| 古いアプリ | `X-App-Version` が古ければ 426 |
| 説明書 | 全部の API を `docs/openapi.yaml` に載せ、テストで照らし合わせる |

演習 36-6 では、キーを全員で共有していました。ログインができたので、`user_id` を足してください。

## アプリの仕様

| 画面 | すること |
| --- | --- |
| ログイン | 失敗したら、理由を 1 文で出す。成功したら、次の起動ではこの画面を出さない |
| プロジェクト | 進み具合と一緒に並べる |
| タスク | 無限スクロール、引っ張って更新、足す、終わらせる、戻す |
| 1 件 | 詳しい内容とコメント。コメントを書ける |

- トークンは Keychain（Flutter なら、それを使うパッケージ）に置き、ログには出さない
- 「終わった」は、返事を待たずに画面を変え、失敗したら戻す
- 電波の悪い所で「足す」を押しても、2 件できない

## 進め方

1. 受け入れテストを写し、落ちることを確かめる
2. 説明書に、足りない API を書き足す。1 つ書くたびに、テストで照らし合わせる
3. アプリの通信の部分だけを先に作り、`curl` で試したことを、順番に呼ぶ
4. 画面をつなぐ
5. 下の「手で確かめる」を、全部試す

## 使い方のまとめ

- `remove_index :idempotency_keys, :key, unique: true`：索引を外す。足すときと同じことを書いておくと、元に戻せる
- `reversible { |direction| direction.up { execute "DELETE FROM idempotency_keys" } }`：`change` の中で、進めるときだけ SQL を動かす
- `add_index :idempotency_keys, %i[user_id key], unique: true`：2 つの列の組で、重なりを断る

## 受け入れテスト

```ruby
# test/integration/api/acceptance_test.rb
require "test_helper"

# iPhone のアプリになったつもりで、ログインからログアウトまでを通す
class Api::AcceptanceTest < ApiTestCase
  test "ログインして、タスクを読み、足し、終わらせ、ログアウトする" do
    @token = nil
    post "/api/v1/session", params: { email: "sato@example.com", password: SignInHelper::PASSWORD }, as: :json
    assert_schema "SignedIn"
    @token = json["token"]

    get "/api/v1/projects"
    assert_schema "ProjectList"
    home = json["projects"].find { |project| project["name"] == "家のこと" }
    assert_equal({ "done" => 0, "total" => 2 }, home["progress"])

    # 返事が届く前に切れたので、同じキーで送り直した
    2.times do
      post "/api/v1/projects/#{home["id"]}/tasks", params: { title: "卵を買う", due_on: "2030-01-01" }, as: :json,
        headers: { "Idempotency-Key" => "acceptance-1" }
      assert_response :created
      assert_schema "Task"
    end
    task = json
    assert_equal ["電気代を払う", "牛乳を買う", "卵を買う"], all_titles(home["id"])

    put "/api/v1/tasks/#{task["id"]}/completion"
    assert_equal "done", json["status"]
    post "/api/v1/tasks/#{task["id"]}/comments", params: { body: "2 パック買いました" }, as: :json
    assert_schema "Comment"
    get "/api/v1/projects/#{home["id"]}/tasks", params: { status: "todo" }
    assert_equal %w[電気代を払う 牛乳を買う], json["tasks"].pluck("title")

    delete "/api/v1/session"
    get "/api/v1/projects"
    assert_response :unauthorized
    assert_schema "Problem"
  end

  test "どの失敗も、同じ形で返る" do
    failures = {
      400 => -> { get "/api/v1/projects/#{projects(:home).id}/tasks?cursor=x" },
      403 => -> { sign_in(:suzuki) && delete("/api/v1/tasks/#{tasks(:milk).id}") },
      404 => -> { sign_in(:tanaka) && get("/api/v1/tasks/#{tasks(:milk).id}") },
      422 => -> { sign_in(:yamada) && patch("/api/v1/tasks/#{tasks(:milk).id}", params: { title: " " }, as: :json) },
      426 => -> { get "/api/v1/projects", headers: { "X-App-Version" => "0.9" } },
      401 => -> { @token = "x" and get("/api/v1/projects") }
    }
    ENV["MINIMUM_APP_VERSION"] = "1.0"
    failures.each do |status, action|
      action.call
      assert_equal [status, "application/problem+json"], [response.status, response.media_type]
      assert_schema "Problem"
    end
  ensure
    ENV.delete("MINIMUM_APP_VERSION")
  end

  test "全部の API が、説明書に載っている。説明書にだけあるものもない" do
    routes = Rails.application.routes.routes.filter_map do |route|
      path = route.path.spec.to_s.delete_suffix("(.:format)")
      next unless path.start_with?("/api/v1/")

      "#{route.verb.downcase} #{path.gsub(/:(\w+)/, '{\1}')}"
    end
    documented = YAML.load_file(Rails.root.join("docs/openapi.yaml"))["paths"].flat_map do |path, operations|
      (operations.keys & %w[get post put patch delete]).map { |verb| "#{verb} #{path}" }
    end
    # Rails は PATCH と PUT の両方の道を作る。説明書には、使ってほしいほうだけを書く
    twins = ["put /api/v1/tasks/{id}", "patch /api/v1/tasks/{task_id}/completion", "patch /api/v1/session/push_token"]
    assert_equal (routes - twins).sort, documented.sort
  end

  private

  def sign_in(person) = @token = users(person).sessions.issue_token

  def all_titles(project_id)
    titles = []
    cursor = nil
    loop do
      get "/api/v1/projects/#{project_id}/tasks", params: { limit: 1, cursor: cursor }.compact
      titles += json["tasks"].pluck("title")
      break titles unless (cursor = json["next_cursor"])
    end
  end
end
```

最後のテストは、ルートと説明書を突き合わせます。API を足して説明書を忘れると、ここで止まります。

### 手で確かめる

- [ ] アプリを閉じて開き直しても、ログインしたままになっている
- [ ] ブラウザの「ログイン中の端末」から切ると、アプリがログインの画面に戻る
- [ ] 機内モードで「足す」を押すと、入力が消えずに残り、あとで送れる
- [ ] 見るだけの役割にすると、書くためのボタンが消える。古い画面から押しても、分かる言葉で断られる
- [ ] サーバーを止めると、「つながりません」と出て、もう一度試せる
- [ ] `MINIMUM_APP_VERSION` を上げると、更新のお願いが出る
- [ ] 文字の大きさを最大にしても、VoiceOver でも、使える

## 仕上げに試すこと

1. 練習用の IdP（第 38 章）を動かし、アプリからもログインできるようにする。`ASWebAuthenticationSession` で、自分のサーバーのログイン画面を開く
2. サーバーの選択肢に `blocked`（止まっている）を足す。古いアプリで、一覧が消えないことを確かめる
3. タスクが 1,000 件あるプロジェクトを作り、最後まで一気にスクロールする。サーバーのログで、1 回ごとの時間が変わらないことを見る

## 修了チェック

- [ ] 画面から名詞を探し、URL と状態コードを決められる（第 35 章）
- [ ] カーソルが、件数のずれと遅さをどう防ぐかを説明できる（第 35 章）
- [ ] モデルをそのまま JSON にしない理由を言える（第 36 章）
- [ ] 説明書と実物のずれを、テストで見つけられる（第 36 章）
- [ ] パスワードに遅いハッシュを使い、トークンに速いハッシュを使う理由を言える（第 37 章）
- [ ] Cookie とトークンを、相手に合わせて使い分けられる（第 37 章）
- [ ] `state`、PKCE、`nonce` が、それぞれ何を防ぐかを言える（第 38 章）
- [ ] 401、403、404、422 を使い分けられる（第 39 章）
- [ ] 権限の表を作り、できないことまでテストできる（第 39 章）
- [ ] 古いアプリを動かしたまま、項目の名前を変える手順を言える（第 35、39 章）

これで、使う側と作る側の両方が分かるようになりました。次の第 8 部では、攻撃する人の目で、自分のアプリを見直します。

---

[前へ：第39章 認可とアプリ連携](ch39-authorization.md) ｜ [目次](../README.md) ｜ [次へ：第7部 解答](answers.md)
