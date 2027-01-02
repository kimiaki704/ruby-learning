# 第 50 章　CI/CD とデプロイ：止めずに、何度でも出す

## この章のゴール

- 変更のたびに、テストと点検が自動で走るようにできる
- 利用者を待たせずに、新しい版へ切り替えられる
- 2 つの版が同時に動いても壊れない順番で、変更を出せる
- おかしいと気づいたら、すぐ前の版に戻せる
- サーバー、PaaS、クラウドを、自分が受け持つ範囲で比べられる

## iOS の視点

App Store に出したアプリは、審査を通り、何日もかけて広がります。まずい版を出したら、直した版が届くのを待つしかありません。だから、出す前に念入りに確かめます。

サーバーは逆です。1 日に何度でも出せて、すぐ戻せます。そのかわり、出した瞬間に、全員が新しい版を使います。だから、**小さく出して、すぐ確かめ、だめなら戻します。** 変更をためて一度に出すと、どれが悪かったのか分からなくなります。

## CI：変更のたびに、全部流す

手元で `bin/ci` と打つと、テストと点検が全部走ります。流す中身は `config/ci.rb` にあります。同じことを、プルリクエストのたびに GitHub の機械で行うのが、**CI** です。人は忘れますが、機械は忘れません。

`rails new` は、`.github/workflows/ci.yml` も作っています。ただし、そのままでは、版の固定が足りません。演習 50-3 の点検係に見せると、25 か所を指摘しました。次のように書き直します。

```yaml
# .github/workflows/ci.yml
name: CI

on:
  pull_request:
  push:
    branches: [main]
  schedule:
    - cron: "17 21 * * *"  # 毎朝 6:17。勧告は、コードを変えない日にも増える

permissions:
  contents: read

concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true

jobs:
  check:
    runs-on: ubuntu-26.04
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          fetch-depth: 0  # 前の説明書と比べるために、記録を全部取る
          persist-credentials: false
      - uses: ruby/setup-ruby@f9c4492e86def3e644ab32a0ef185eda5b0c20d0 # v1.342.0
        with:
          bundler-cache: true
      - run: bin/rubocop -f github
      - run: bin/brakeman --no-pager
      - run: bin/bundler-audit
      - run: bin/importmap audit
      - run: ruby script/dockerfile_lint.rb Dockerfile
      - run: ruby script/workflow_lint.rb .github/workflows/*.yml
      - name: API の説明書に、壊す変更がないか
        run: |
          git show origin/main:docs/openapi.yaml > tmp/old.yaml
          ruby script/api_diff.rb tmp/old.yaml docs/openapi.yaml

  test:
    runs-on: ubuntu-26.04
    timeout-minutes: 15
    services:
      postgres:
        image: postgres:18.7@sha256:6ffe8a1f493d046f17c6ba72238347d9b9c63bf90d1dd385ecee394942eaf8bc
        env:
          # テストのあいだだけ生きている、空のデータベース
          POSTGRES_HOST_AUTH_METHOD: trust
        ports:
          - 5432:5432
        options: >-
          --health-cmd "pg_isready -h 127.0.0.1"
          --health-interval 2s
          --health-retries 30
    env:
      RAILS_ENV: test
      DATABASE_URL: postgres://postgres@localhost:5432
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: ruby/setup-ruby@f9c4492e86def3e644ab32a0ef185eda5b0c20d0 # v1.342.0
        with:
          bundler-cache: true
      - run: bin/rails db:test:prepare test
      - run: bin/rails test:system
      - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        if: failure()
        with:
          name: screenshots
          path: tmp/screenshots
          if-no-files-found: ignore
```

- **アクションは、40 桁のコミットの番号で固定する。** タグは、あとから別のコミットに付け替えられる。2025 年 3 月には、2 万 3 千のリポジトリが使っていたアクションのタグが書き換えられ、CI の秘密の値がログに流れた（[CVE-2025-30066](https://github.com/advisories/GHSA-mrrh-fwg8-r2c3)）
- **`ubuntu-latest` も使わない。** 2026 年の秋、中身が 24.04 から 26.04 に変わった
- **権限は、読むだけ。** 要る仕事にだけ、足していく
- **時間の上限を書く。** 初期値は 6 時間。止まらないテストが、課金を続ける
- **外の人が書いた文を、`run` に混ぜない。** プルリクエストの題名に、コマンドを書かれる

`trust` は、パスワードなしで入れる設定です。テストのあいだだけ生きている、空のデータベースだから許されます。

次に、GitHub の設定（ルールセット）で、**この 2 つが通らないと `main` に入らない**ようにします。ここまでして、はじめて CI が守りになります。

更新は、第 42 章の Dependabot に任せます。`package-ecosystem: docker` も足すと、`Dockerfile` の `@sha256:` も、プルリクエストで届きます。

## 止めずに切り替える

いまの版を止めてから、新しい版を起こすと、そのあいだ誰も答えません。検証用のコンテナで、4 人が見続けている最中に入れ替えました。

| 入れ替え方 | 成功 | 失敗 | 答えなかった時間 |
| --- | --- | --- | --- |
| 止めてから、起こす | 90 件 | **92 件** | 1.9 秒 |
| 起こして、確かめてから、切り替える | 583 件 | **0 件** | なし |

![新しい版を隣で起こし、/up が 200 になってから、入口の行き先を変える](../images/ch50-1.png)

**動かせる図**：[止めない入れ替え](https://kimiaki704.github.io/ruby-learning/part10/ch50-cicd-deploy.html#ch50-swap)

1. 新しい版を、古い版の隣で起こす
2. `/up` が 200 を返すまで待つ。返さなければ、ここでやめる。利用者は、何も気づかない
3. 新しく来た客を、新しい版へ回す
4. 古い版の客が帰るのを待ち、`TERM` を送る（第 48 章）

`/up` は、アプリが起動できたかだけを見ます。データベースの返事まで確かめたくなりますが、やめておきます。データベースが少し詰まっただけで、全部の機械が「不健康」になり、誰も答えなくなるからです。

### しばらく、2 つの版が同時に動く

切り替えのあいだ、古い版は、新しくなったデータベースを相手に動きます。古い版を動かしたまま、表を変えてみました。

| 変更 | 一覧を見る | 仕事を足す |
| --- | --- | --- |
| 空でもよい列を足す | 200 | 201 |
| 必ず要る列を、初期値なしで足す | 200 | **500** |
| この操作では使わない列を消す | 200 | **500** |
| 列の名前を変える | **500** | **500** |

使っていない列でも、消すと壊れます。Rails は起動したときの列を覚えていて、足すときに全部の列を書くからです。

だから、第 26 章の「広げてから、縮める」を、**別々の日に**出します。

1. 足すだけのマイグレーションを出す
2. 新しい列を使うコードを出す
3. 古い列を `ignored_columns` に入れたコードを出す
4. 次の日、古い列を消す

同じ心配は、列に残っているジョブの引数（第 45 章）、API の応答（第 35 章）、キャッシュの中身にもあります。

## Kamal で、自分のサーバーに出す

Rails の標準の道具は **Kamal** です。いま見た手順を、SSH 越しにしてくれます。第 48 章の練習用のサーバーに出してみましょう。

サーバーには、Docker を入れておきます。

```bash
lab$ sudo apt update && sudo apt install -y docker.io curl
lab$ sudo usermod -aG docker deploy
```

`docker` のグループに入った人は、root と同じことができます。`deploy` の鍵は、そのつもりで守ってください。

手元では、`Gemfile` の `development` に `gem "kamal", "2.12.0", require: false` を足し、`bundle install` と `bundle binstubs kamal` を実行します。

```yaml
# config/deploy.yml
service: taskapp
image: taskapp

servers:
  web:
    - 192.168.64.5
  job:
    hosts:
      - 192.168.64.5
    cmd: bin/jobs

# 入口。証明書は、公開するときに取る
proxy:
  app_port: 3000

# イメージは、手元の置き場から、SSH の道を通って届く
registry:
  server: localhost:5555

ssh:
  user: deploy

builder:
  arch: arm64

env:
  clear:
    DB_HOST: taskapp-db
    HTTPS_ONLY: false  # 証明書のない、練習のあいだだけ
  secret:
    - RAILS_MASTER_KEY
    - TASKAPP_DATABASE_PASSWORD

# 前の版の CSS や JavaScript も、しばらく残す
asset_path: /rails/public/assets

accessories:
  db:
    image: postgres:18.7@sha256:6ffe8a1f493d046f17c6ba72238347d9b9c63bf90d1dd385ecee394942eaf8bc
    host: 192.168.64.5
    env:
      clear:
        POSTGRES_USER: taskapp
      secret:
        - POSTGRES_PASSWORD:TASKAPP_DATABASE_PASSWORD
    directories:
      - data:/var/lib/postgresql
```

```bash
# .kamal/secrets　値ではなく、取り方だけを書く
RAILS_MASTER_KEY=$(cat config/master.key)
TASKAPP_DATABASE_PASSWORD=$(bin/rails credentials:fetch db.password)
```

- **`accessories`** は、入れ替えのときに触らないもの。データベースは、ここに置く
- **`arch`** は、サーバーの CPU。Apple シリコンの Mac の中なら `arm64`、多くのクラウドの機械は `amd64`
- データベースのパスワードは、`openssl rand -hex 32` で作り、`bin/rails credentials:edit` で `db:` の `password:` に書く

`rails new` で Kamal を外したので、`production.rb` には「いつも HTTPS」の設定が入っています。証明書のない練習用のサーバーでは、ログインが 422 で断られます。練習のあいだだけ、切れるようにします。

```ruby
# config/environments/production.rb
https = ENV.fetch("HTTPS_ONLY", "true") == "true"
config.assume_ssl = https
config.force_ssl = https
```

```bash
git add -A && git commit -m "Kamal の設定"
bin/kamal setup     # はじめの 1 回。データベースも起こす
bin/kamal deploy    # 2 回目から
bin/kamal app logs -f
bin/kamal app exec --interactive --reuse "bin/rails console"
```

終わったら、サーバーの番号をブラウザで開きます。組み立てられるのは、コミットしたものだけです。

イメージには、Git のコミットの番号が付きます。**どの版が動いているかを、いつでも言えます。** 試す場所と本番があるなら、組み立ては 1 回だけにして、同じイメージを両方へ出します。

慣れたら、`main` に入ったら CI が出す形にします。これが **CD** です。はじめは、自分の手で出し、何が起きるかを見てください。

## 戻す

```bash
bin/kamal app containers     # 残っている版を見る
bin/kamal rollback 版の番号
```

前のコンテナは残してあるので、組み立て直さずに戻れます。**先に戻し、原因はそのあとで調べます。**

ただし、**戻せるのはコードだけです。** 消した列も、書き換えたデータも戻りません。だから、マイグレーションは「戻さなくてよい」形にします。足しただけの列は、残っていても、前の版が困りません。

### 出すことと、使えるようにすることを分ける

コードは出しておき、あとからスイッチで入れる方法もあります。**機能フラグ**です。

```ruby
if Feature.on?(:new_board, Current.user)
```

まず自分だけ、次に 1 %、10 %、全員。おかしければ、出し直さずに切れます。演習 50-4 で作ります。広げ終わったら、旗と古いコードを消します。残すと、組み合わせが増えて、誰も試せなくなります。

## どこで動かすか

|  | 自分のサーバー ＋ Kamal | PaaS（Render、Heroku など） | クラウド（Cloud Run、ECS など） |
| --- | --- | --- | --- |
| 渡すもの | イメージ | ソースコード | イメージと、細かい設定 |
| 自分が受け持つ | OS の更新、バックアップ、見張り | ほぼアプリだけ | 組み合わせと、権限の設計 |
| よい所 | 中身が全部見える。費用が読みやすい | いちばん早く出せる | 大きくしやすい。会社で多い |
| つらい所 | 夜中に起きるのも自分 | 大きくなると高い。細かい所に手が届かない | 覚えることが多い |

学ぶためなら、左から始めるのがおすすめです。中が見えるからです。クラウドの部品は、もう知っているものの、別の名前です。

| 役目 | ここまでの道具 | AWS | Google Cloud |
| --- | --- | --- | --- |
| コンテナを動かす | Docker | ECS（Fargate） | Cloud Run |
| データベース | `db` のコンテナ | RDS | Cloud SQL |
| ファイル置き場 | フォルダ | S3 | Cloud Storage |
| 入口 | kamal-proxy | ALB | Cloud Load Balancing |
| イメージ置き場 | `localhost:5555` | ECR | Artifact Registry |
| 秘密の値 | `.env`、credentials | Secrets Manager | Secret Manager |
| ログ | `docker logs` | CloudWatch Logs | Cloud Logging |
| 誰が何をしてよいか | 利用者と権限 | IAM | IAM |

もっと広い対応は、[Google の比較表](https://docs.cloud.google.com/docs/get-started/aws-azure-gcp-service-comparison?hl=ja)にあります。

部品が増えてきたら、画面で 1 つずつ押さずに、ファイルに書いて作ります。**IaC**（Infrastructure as Code）と呼び、Terraform がよく使われます。変更をプルリクエストで見られ、同じものをもう 1 組作れます。

## 公開する前に

- [ ] ドメインの `A` レコードを、サーバーに向けた（第 4 章）
- [ ] `proxy` に `ssl: true` と `host: 自分のドメイン` を書いた。証明書は、Let's Encrypt から自動で届く
- [ ] `HTTPS_ONLY: false` を**消した**
- [ ] 外に開いているのは、22、80、443 だけ
- [ ] バックアップを毎日取り、サーバーの外に置き、**戻す練習をした**
- [ ] エラーの画面に、コードや設定が出ない
- [ ] 落ちたことに、利用者より先に気づける（第 51 章）

`force_ssl` は、「次からは必ず HTTPS で」とブラウザに覚えさせます（HSTS）。一度覚えると、しばらく元に戻せません。全部のページが HTTPS で開くことを、先に確かめます。

## まとめ

- CI は、版を全部固定し、通らなければ `main` に入れない
- 起こして、確かめて、切り替え、待ってから止める
- データベースの変更は、広げる日と、縮める日を分ける
- 先に戻す。原因は、そのあとで調べる
- 戻せるのはコードだけ。バックアップは、戻してみて、はじめてバックアップになる

## 演習課題

### 50-1 ★ 並べ替える

`tasks.notes` を `tasks.memo` に変えたいです。止めずに出せる順番に並べてください。1 つの版で出せるのは、1 行だけです。

```text
A. notes の列を消す
B. memo の列を足す
C. 読むのも書くのも memo だけにし、notes を ignored_columns に入れる
D. 書くときは両方に書く。読むのは notes
E. 前からある行の notes を、memo に写す
F. 書くときは両方に書く。読むのは memo
```

### 50-2 ★ 2 つの版

新しい版に切り替えている数十秒のあいだ、次の変更で困ることはありますか。

1. `DailyMailJob.perform_later(user)` を、`perform_later(user, date)` に変えた
2. API の応答に、`priority` という項目を足した
3. CSS のファイルを、大きく書き換えた
4. `Rails.cache` に入れる値を、文字列からハッシュに変えた。キーは同じ

### 50-3 ★★ ワークフローの点検係

```ruby
# ch50/workflow_lint_test.rb
require "minitest/autorun"
require_relative "workflow_lint"

class WorkflowLintTest < Minitest::Test
  SHA = ("a" * 40).freeze
  GOOD = <<~YAML.freeze
    on: pull_request
    permissions:
      contents: read
    jobs:
      test:
        runs-on: ubuntu-26.04
        timeout-minutes: 15
        services:
          postgres:
            image: postgres:18.7@sha256:#{"b" * 64}
        steps:
          - uses: actions/checkout@#{SHA} # v7.0.1
          - uses: ./.github/actions/setup
          - run: bin/rails test
  YAML

  def lint(text) = WorkflowLint.new(text).problems.map(&:to_a)

  def test_よいものには_何も言わない
    assert_empty lint(GOOD)
  end

  def test_アクションは_コミットの番号で固定する
    assert_equal [[12, :unpinned_action]], lint(GOOD.sub("@#{SHA} # v7.0.1", "@v7"))
    assert_equal [[12, :unpinned_action]], lint(GOOD.sub("@#{SHA}", "@main"))
  end

  def test_番号だけでは_人が読めない
    assert_equal [[12, :no_version]], lint(GOOD.sub(" # v7.0.1", ""))
  end

  def test_イメージと_機械の版も固定する
    assert_equal [[10, :unpinned_image]], lint(GOOD.sub(/@sha256:b+/, ""))
    assert_equal [[6, :latest_runner]], lint(GOOD.sub("ubuntu-26.04", "ubuntu-latest"))
  end

  def test_権限と_時間の上限を書く
    assert_equal [[nil, :no_permissions]], lint(GOOD.sub("permissions:\n  contents: read\n", ""))
    assert_equal [["test", :no_timeout]], lint(GOOD.sub("    timeout-minutes: 15\n", ""))
  end

  def test_外の人が書いた文を_コマンドに混ぜない
    title = GOOD.sub("bin/rails test", 'echo "${{ github.event.pull_request.title }}"')
    assert_equal [[14, :injection]], lint(title)
    many = GOOD.sub("run: bin/rails test", "run: |\n          git fetch\n          git checkout ${{ github.head_ref }}")
    assert_equal [[16, :injection]], lint(many)

    # 環境変数を通せば、ただの文字として扱われる
    safe = "env:\n          TITLE: ${{ github.event.pull_request.title }}\n        run: echo \"$TITLE\""
    assert_empty lint(GOOD.sub("- run: bin/rails test", "- #{safe}"))
  end
end
```

合格したら、`script/` に置いて、CI の中から自分自身を点検させます。

### 50-4 ★★ 機能フラグ

```ruby
# test/models/feature_test.rb
require "test_helper"

class FeatureTest < ActiveSupport::TestCase
  test "知らない名前は、いつも切れている" do
    refute Feature.on?(:unknown, users(:yamada))
  end

  test "名指しした人には、割合に関係なく入る" do
    Feature.create!(name: "new_board", percentage: 0, user_ids: [users(:yamada).id])
    assert Feature.on?(:new_board, users(:yamada))
    refute Feature.on?(:new_board, users(:sato))
  end

  test "0 なら全員切れ、100 なら全員入る。ログインしていない人には、いつも切れている" do
    feature = Feature.create!(name: "new_board", percentage: 0)
    assert_empty chosen("new_board")
    feature.update!(percentage: 100)
    assert_equal 1_000, chosen("new_board").size
    refute Feature.on?(:new_board, nil)
  end

  test "割合に近い数の人が選ばれ、何度見ても同じ人" do
    Feature.create!(name: "new_board", percentage: 10)
    first = chosen("new_board")
    assert_in_delta 100, first.size, 30
    assert_equal first, chosen("new_board")
  end

  test "割合を増やしても、もう入っている人は外れない" do
    feature = Feature.create!(name: "new_board", percentage: 10)
    before = chosen("new_board")
    feature.update!(percentage: 30)
    assert_empty before - chosen("new_board")
  end

  test "機能が違えば、選ばれる人も違う" do
    %w[new_board fast_search].each { |name| Feature.create!(name: name, percentage: 10) }
    both = chosen("new_board") & chosen("fast_search")
    # 別々に選べば、両方に当たるのは 1,000 人のうち 10 人くらい
    assert_operator both.size, :<, 30
  end

  test "割合は、0 から 100 まで" do
    refute Feature.new(name: "x", percentage: 101).valid?
    refute Feature.new(name: "x", percentage: -1).valid?
  end

  private

  # データベースに入れない、番号だけの 1,000 人
  def chosen(name) = (1..1_000).select { |id| Feature.on?(name, User.new(id: id)) }
end
```

**使い方のまとめ**

- `Zlib.crc32("new_board:1") % 100`：名前と番号から決まる、0 から 99 の数。同じものからは、いつも同じ数になる

### 50-5 ★★ 戻す練習

バックアップを取り、別のデータベースに戻し、全部の表の行を数えて比べる `RestoreRehearsal` を、`lib/` に書いてください。

```ruby
# test/lib/restore_rehearsal_test.rb
require "test_helper"

class RestoreRehearsalTest < ActiveSupport::TestCase
  # 別の接続から見えるように、本当に書き込む
  self.use_transactional_tests = false

  test "戻したものは、全部の表で行の数が同じ" do
    result = RestoreRehearsal.new.run
    assert result.ok?, result.to_s
    assert_equal [Task.count, Task.count], result.tables.fetch("tasks")
    assert_operator result.bytes, :>, 1_000
    assert_includes result.to_s, "全部同じでした"
  end

  test "1 行でも足りなければ、気づく" do
    result = RestoreRehearsal.new.run { |copy| sql(copy, "DELETE FROM labels WHERE id = #{labels(:urgent).id}") }
    refute result.ok?
    assert_equal({ "labels" => [Label.count, Label.count - 1] }, result.differences)
  end

  test "書き出しているあいだに行が増えても、同じ瞬間で比べる" do
    done = false
    writer = Thread.new { Label.create!(name: SecureRandom.hex(4)) && sleep(0.001) until done }
    sleep 0.1
    3.times { assert RestoreRehearsal.new.run.ok? }
  ensure
    done = true
    writer.join
    Label.where("length(name) = 8").delete_all
  end

  test "うまくいかなくても、写しを残さない" do
    assert_raises(RuntimeError) { RestoreRehearsal.new.run { raise "途中で失敗" } }
    # テストは並んで走るので、自分の分だけを見る
    copy = "#{Label.connection.current_database}_rehearsal"
    assert_not_includes Label.connection.select_values("SELECT datname FROM pg_database"), copy
    assert_empty Rails.root.glob("tmp/#{copy}*")
  end

  private

  def sql(database, text)
    config = ActiveRecord::Base.connection_db_config.configuration_hash
    db = PG.connect(dbname: database, host: config[:host], user: config[:username], password: config[:password])
    db.exec(text)
  ensure
    db&.close
  end
end
```

3 つ目のテストが山場です。数えてから書き出すまでに増えた行で、数が合わなくなります。`pg_export_snapshot()` と、`pg_dump` の `--snapshot` を調べてください。

**使い方のまとめ**

書き出しているあいだの変化を見えなくするには、次の順で進めます。

1. `BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY` で始める。この接続からは、ずっと同じ瞬間の姿が見える
2. `SELECT pg_export_snapshot()` で、その瞬間に付いた名前をもらう
3. トランザクションを開けたまま、`pg_dump --snapshot=名前` で書き出す。行も、同じ接続で数える

- `result.getvalue(0, 0)`：1 行目の 1 つ目の値。`result.column_values(0)` は、1 つ目の列の値を全部
- `db.quote_ident("tasks")`：表の名前を、SQL に安全に入れられる形にする。名前は `$1` では渡せない
- `SELECT tablename FROM pg_tables WHERE schemaname = 'public'`：表の一覧
- `pg_dump --format=custom --file=ファイル 名前`、`createdb 名前`、`pg_restore --dbname=名前 ファイル`、`dropdb --if-exists 名前`：書き出す、作る、戻す、消す
- `system("createdb", name, exception: true)`：コマンドを動かす。失敗したら例外にする
- `FileUtils.rm_f(file)`：消す。初めからなくても、例外にしない

### 50-6 ★★★ 小さな Kamal

「起こして、確かめて、切り替え、待ってから止める」を、Ruby のプロセスで作ります。

```ruby
# ch50/version_app.rb　版の番号を答えるだけのアプリ
require "puma"
require "puma/server"

version = ENV.fetch("VERSION")
sleep 0.3  # 起動には、時間がかかる
app = lambda do |env|
  sleep 1 if env["PATH_INFO"] == "/slow"
  sick = version == "broken" && env["PATH_INFO"] == "/up"
  [sick ? 500 : 200, { "content-type" => "text/plain" }, [version]]
end

server = Puma::Server.new(app, nil, min_threads: 8, max_threads: 8)
server.add_tcp_listener("127.0.0.1", Integer(ENV.fetch("PORT")))
bell, button = IO.pipe
trap("TERM") { button.write_nonblock(".") }
server.run
bell.read(1)       # 合図が来るまで眠る
server.stop(true)  # 答え終わるのを待つ
```

```ruby
# ch50/tiny_deploy_test.rb
require "minitest/autorun"
require "net/http"
require "rbconfig"
require_relative "tiny_deploy"

class TinyDeployTest < Minitest::Test
  def setup
    @proxy = TinyProxy.new
    @proxy.start
    @deploy = TinyDeploy.new(@proxy, healthy_within: 3) do |version, port|
      [{ "VERSION" => version, "PORT" => port.to_s }, RbConfig.ruby, File.join(__dir__, "version_app.rb")]
    end
    assert @deploy.deploy("v1")
  end

  def teardown
    @deploy.stop
    @proxy.stop
  end

  def test_はじめの版が_答える
    assert_equal "v1", get("/")
  end

  def test_切り替えのあいだ_1_件も失敗しない
    seen = visit_while { assert @deploy.deploy("v2") }
    assert_equal %w[v1 v2], seen.uniq
    # v2 になったあと、v1 に戻ることはない（同時に来た客の、前後の入れ替わりは許す）
    assert_equal "v2", get("/")
    assert_operator seen.size, :>, 50
  end

  def test_健康でない版には_客を回さない
    seen = visit_while { refute @deploy.deploy("broken") }
    assert_equal ["v1"], seen.uniq
    assert_equal 1, @deploy.running.size
  end

  def test_途中の客には_古い版が答え終える
    slow = Thread.new { get("/slow") }
    sleep 0.2
    assert @deploy.deploy("v2")
    assert_equal "v1", slow.value
    assert_equal 1, @deploy.running.size
  end

  def test_1_つ前に戻せる
    assert @deploy.deploy("v2")
    assert @deploy.rollback
    assert_equal "v1", get("/")
  end

  private

  def get(path) = Net::HTTP.get_response(URI("http://127.0.0.1:#{@proxy.port}#{path}")).then { it.value || it.body }

  # ブロックのあいだ、4 人で休みなく見に行く。1 件でも失敗したら、例外になる
  def visit_while
    done = false
    people = Array.new(4) do
      Thread.new { [].tap { |seen| seen << get("/") until done } }
    end
    yield
    sleep 0.1
    done = true
    people.flat_map(&:value)
  ensure
    done = true
  end
end
```

`tiny_proxy.rb` と `tiny_deploy.rb` の 2 つに分けると、書きやすくなります。

**使い方のまとめ**

- `client.readline`：1 行読む。切断されていたら `EOFError` になる
- `IO.copy_stream(from, to, 100)`：100 バイトを、そのまま写す。数を省くと、終わりまで写す
- `response.is_a?(Net::HTTPOK)`：200 か
- `ready.wait(lock, 3)`：演習 46-5 の `ConditionVariable` で、3 秒まで待つ
- `Process.wait(pid, Process::WNOHANG)`：終わっていれば番号を、まだなら `nil` をすぐに返す

---

[前へ：第49章 コンテナ](ch49-containers.md) ｜ [目次](../README.md) ｜ [次へ：第51章 監視と障害対応](ch51-monitoring.md)
