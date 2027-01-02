# 第 49 章　コンテナ：動く環境ごと運ぶ

## この章のゴール

- コンテナが「区切られたプロセス」だと、仕組みから説明できる
- Rails アプリのイメージを、小さく、安全に作れる
- 設定、ログ、データの置き場所と、止まり方を、本番向けに決められる
- Compose で、データベースごと手元に立ち上げられる
- イメージに秘密が残っていないかを、自分で確かめられる

## iOS の視点

App Store に出すのは、ソースコードではなく、組み立て終わったアプリです。審査に出したものと、利用者の手元で動くものは、同じ 1 つのファイルです。

サーバーの世界では、長いあいだ、本番の機械の上で `git pull` と `bundle install` をしていました。Ruby の版も、OS のライブラリも、手元とは違います。「手元では動くのに」が、そこから生まれました。

コンテナの**イメージ**は、アプリと、Ruby と、OS のファイルを、まとめて 1 つにしたものです。手元で確かめたものが、そのまま本番で動きます。

## コンテナは、区切られたプロセス

![仮想マシンは OS ごと分ける。コンテナは、同じ Linux の上でプロセスを区切るだけ](../images/ch49-1.png)

第 48 章で作った仮想マシンは、OS ごと分かれています。コンテナは違います。1 つの Linux の上で、プロセスの**見える範囲**と**使える量**を区切るだけです。

```text
コンテナの中から    PID 1        sleep 77
外の Linux から     PID 13850    sleep 77    （同じプロセス）
```

| 区切るもの | 仕組みの名前 | 中から見ると |
| --- | --- | --- |
| 見える範囲 | namespace | 自分が 1 番。ほかのプロセスも、外の通信の口も見えない |
| 使える量 | cgroup | メモリーと CPU に上限がある |
| ファイル | イメージ | 別の OS の上にいるように見える |

区切るだけなので、0.25 秒で始まります。Mac には Linux がないので、裏で仮想マシンが 1 つだけ動きます。

## 使いはじめる

[Docker Desktop](https://docs.docker.com/desktop/) を入れます。個人の学習なら無料です。会社で使うときは、[条件](https://docs.docker.com/subscription/desktop-license/)を確かめてください。

```bash
docker run --rm -it ruby:4.0.10-slim irb
```

| コマンド | すること |
| --- | --- |
| `docker run イメージ コマンド` | 作って動かす。`--rm` は終わったら捨てる、`-d` は裏で動かす |
| `docker ps -a` | 一覧。終わったものも、終了コードと一緒に出る |
| `docker logs -f 名前` | 標準出力を見る |
| `docker exec -it 名前 bash` | 動いている中に入る |
| `docker stop 名前` | `TERM` を送り、10 秒待って `KILL` |

**中に書いたファイルは、コンテナと一緒に消えます。** 残したいものは、外に置きます。

## イメージは、層の積み重ね

作り方を `Dockerfile` に書きます。上から 1 行ずつ、変わったファイルだけの**層**ができます。変わっていない層は使い回し、変わった所から下は、全部作り直します。

`rails new` で外した道具を、ここで足します。形は、Rails が作るものと、ほぼ同じです。

```dockerfile
# Dockerfile
FROM docker.io/library/ruby:4.0.10-slim@sha256:a8dbaa17068941812c9eeee3cfccf8ee4e46ca862eb70edf12659bc261b49f57 AS base
WORKDIR /rails

# 動かすのに要るもの
RUN apt-get update -qq && \
    apt-get install --no-install-recommends -y curl libjemalloc2 postgresql-client && \
    ln -s /usr/lib/$(uname -m)-linux-gnu/libjemalloc.so.2 /usr/local/lib/libjemalloc.so && \
    rm -rf /var/lib/apt/lists /var/cache/apt/archives

ENV RAILS_ENV="production" \
    BUNDLE_DEPLOYMENT="1" \
    BUNDLE_PATH="/usr/local/bundle" \
    BUNDLE_WITHOUT="development:test" \
    LD_PRELOAD="/usr/local/lib/libjemalloc.so"

# 組み立てる場所。ここで入れたものは、最後のイメージに残らない
FROM base AS build
RUN apt-get update -qq && \
    apt-get install --no-install-recommends -y build-essential git libpq-dev libyaml-dev pkg-config && \
    rm -rf /var/lib/apt/lists /var/cache/apt/archives

# gem は、めったに変わらない。コードより先に入れる
COPY Gemfile Gemfile.lock ./
RUN bundle install && \
    rm -rf ~/.bundle/ "${BUNDLE_PATH}"/ruby/*/cache && \
    bundle exec bootsnap precompile -j 1 --gemfile

COPY . .
RUN bundle exec bootsnap precompile -j 1 app/ lib/
RUN SECRET_KEY_BASE_DUMMY=1 ./bin/rails assets:precompile

# アプリが書き換えてよいのは、この 2 つだけ
RUN chown -R 1000:1000 log tmp

# 最後のイメージ。できたものだけを写す
FROM base
RUN groupadd --system --gid 1000 rails && \
    useradd rails --uid 1000 --gid 1000 --create-home --shell /bin/bash
COPY --from=build "${BUNDLE_PATH}" "${BUNDLE_PATH}"
COPY --from=build /rails /rails
USER 1000:1000

ENTRYPOINT ["/rails/bin/docker-entrypoint"]
EXPOSE 3000
CMD ["./bin/rails", "server"]
```

**動かせる図**：[イメージの層](https://kimiaki704.github.io/ruby-learning/part10/ch49-containers.html#ch49-layers)

- **gem が先、コードがあと。** コードを 1 行直しただけなら、gem は入れ直さない。検証では、はじめの 49 秒が、2 回目は 5 秒になった
- **組み立てる場所を分ける。** 検証では、コンパイラーの入った段が 1.53 GB、最後のイメージが 817 MB。小さいほど、運ぶのが速く、穴も減る
- **中身まで固定する。** `4.0.10-slim` という名前は同じまま、中身は入れ替わる。OS の修正が入るたびに、作り直されるからだ。`@sha256:` は、中身から決まる番号
- **アプリに、自分のコードを書き換えさせない。** 書けるのは `log` と `tmp` だけ（第 48 章）
- **`SECRET_KEY_BASE_DUMMY=1`。** 組み立てるだけなら、本物の鍵は要らない

番号は、作るときに調べ直します。上の値は、2026 年 12 月のものです。

```bash
docker buildx imagetools inspect ruby:4.0.10-slim
```

写したくないものは、`.dockerignore` に書きます。

```text
# Git の記録と、秘密の値
/.git/
/.env*
/config/master.key
/config/credentials/*.key

# 手元で作られたもの
/.bundle
/log/*
/tmp/*
!/log/.keep
!/tmp/.keep
/storage/*
/public/assets
/node_modules/
/coverage/

# 動かすのに要らないもの
/.github
/.dockerignore
/Dockerfile*
/compose*.yaml
/config/deploy*.yml
/.kamal
/test/
/docs/
```

### 入口と、止まり方

イメージの入口は、`bin/docker-entrypoint` です。`chmod +x` を忘れないでください。

```bash
#!/bin/bash -e

# サーバーを始めるときだけ、データベースを用意する
if [ "${@: -2:1}" == "./bin/rails" ] && [ "${@: -1:1}" == "server" ]; then
  ./bin/rails db:prepare
fi

exec "${@}"
```

最後の `exec` が大切です。外して、止まるまでの時間を測りました。

| 入口の最後 | 止まるまで | 終わり方 |
| --- | --- | --- |
| `exec "${@}"` | 0.2 秒 | いまの客に答えてから止まる |
| `"${@}"` | **10.2 秒** | 終了コード 137。答えている途中でも切られる |

`exec` は、bash を Puma に置き換えます。書かないと、bash が 1 番のプロセスのまま残り、`TERM` は bash に届きます。1 番のプロセスは、受け取ると決めていない合図を無視します。だから 10 秒待たされて、`KILL` されます。

`CMD bin/rails server` と、かっこなしで書くのも避けます。あいだに、シェルがはさまるからです。

## 秘密は、消しても残る

```dockerfile
COPY token.txt /tmp/token.txt
RUN rm /tmp/token.txt
```

動かして `ls` すると、`token.txt` はありません。でも、`docker save` でイメージを書き出すと、下の層に、そのまま入っていました。**層は、足すことしかできません。** `ARG` で渡した値も、`docker history` に出ます。

- **組み立てに要る秘密**は、その 1 行のあいだだけ見せる

```dockerfile
# docker build --secret id=token,src=token.txt . で渡す
RUN --mount=type=secret,id=token ./fetch-private-data /run/secrets/token
```

- **動かすのに要る秘密**は、イメージに入れず、起動するときに環境変数で渡す

書き間違いの多くは、`docker build --check .` が教えてくれます。

## Compose：まとめて立ち上げる

いくつものコンテナを、1 つのファイルに書きます。まず、データベースだけです。

```yaml
# compose.yaml
name: taskapp

services:
  db:
    image: postgres:18.7@sha256:6ffe8a1f493d046f17c6ba72238347d9b9c63bf90d1dd385ecee394942eaf8bc
    environment:
      POSTGRES_USER: taskapp
      POSTGRES_PASSWORD: ${DB_PASSWORD:?.env に DB_PASSWORD を書いてください}
    ports:
      - "127.0.0.1:5433:5432"
    volumes:
      - db:/var/lib/postgresql
    healthcheck:
      test: ["CMD", "pg_isready", "-h", "127.0.0.1", "-U", "taskapp"]
      interval: 2s
      retries: 30

volumes:
  db:
```

```bash
echo "DB_PASSWORD=$(openssl rand -hex 16)" >> .env
docker compose up -d --wait    # 準備ができるまで待つ
docker compose logs -f db
docker compose down            # 片付ける。データは残る
```

- **`${DB_PASSWORD:?…}`** は、`.env` から読む。なければ、理由を言って止まる。`.env` は、Git に入れない
- **`127.0.0.1:` を付ける。** 左が Mac、右が中の番号。付けないと、同じ Wi-Fi の人にも開く
- **データの場所は `/var/lib/postgresql`。** 18 から変わった。古い記事の `/var/lib/postgresql/data` に置くと、起動しない

`docker compose down -v` は、データも消します。打つ前に、`-v` が付いていないかを見てください。

コンテナどうしは、サービスの名前で呼び合います。Rails のコンテナから見たデータベースは、`localhost` ではなく **`db`** です。`localhost` は、そのコンテナ自身のことです。`config/database.yml` の `production` の `primary` に、1 行足します。

```yaml
    host: <%= ENV["DB_HOST"] %>
```

毎日の開発では、アプリは Mac で、データベースだけをコンテナで動かすのが楽です。全部をコンテナで動かすのは、出す前の確かめです。

## 本番で決めること

| 決めること | 決め方 |
| --- | --- |
| 設定 | 環境変数で渡す。**同じイメージ**を、手元でも、試す場所でも、本番でも動かす |
| 役目 | 1 つのコンテナに 1 つ。Web とワーカーは、同じイメージで、コマンドだけ変える |
| ログ | 標準出力へ。Docker の初期設定には上限がないので、`max-size` を決める |
| メモリー | 上限を決める。超えると 137 で終わり、`docker inspect` に `OOMKilled: true` と残る |
| データ | コンテナの外。本番のデータベースは、できれば、バックアップまで受け持つサービスに任せる |
| 健康 | `/up` を見て、答えないものには客を回さない（第 50 章） |

## まとめ

- コンテナは、見える範囲と使える量を区切った、ただのプロセス
- 変わりにくいものから順に積む。組み立ての道具は、最後のイメージに残さない
- 入口は `exec` で終える。`TERM` を、アプリに届ける
- 秘密は、一度でも層に入ったら消せない。起動するときに渡す
- データとログは、コンテナの外に置く

## 演習課題

### 49-1 ★ どこから作り直すか

本文の `Dockerfile` で、次のものが変わったら、どの行から作り直しますか。

1. `app/models/task.rb`
2. `Gemfile.lock`
3. `log/development.log`
4. 動かすのに要るパッケージに、`libvips` を足した

### 49-2 ★ 直す所を見つける

直す所が、少なくとも 7 つあります。

```dockerfile
FROM ruby:latest
ENV DATABASE_PASSWORD=...
COPY . /app
WORKDIR /app
RUN apt-get update
RUN apt-get install -y build-essential libpq-dev
RUN bundle install
CMD bin/rails server -b 0.0.0.0
```

### 49-3 ★★ 全部のせる

本文の `compose.yaml` に、`web`（Rails）と `job`（`bin/jobs`）を足してください。次の点検が、全部 ○ になれば合格です。

```ruby
# ch49/compose_check.rb　Rails アプリのフォルダで動かす
require "json"
require "net/http"
require "open3"

def compose(*command) = Open3.capture2e("docker", "compose", *command)
def sql(text) = compose("exec", "-T", "db", "psql", "-U", "taskapp", "-d", "postgres", "-Atc", text).first.strip
def up? = Net::HTTP.get_response(URI("http://127.0.0.1:3000/up")).code == "200"

# 新しい接続を断り、いまの客に答えてから止まったか
def stops_cleanly?(service)
  began = Time.now
  compose("stop", service)
  id = compose("ps", "-aq", service).first.strip
  code = Open3.capture2e("docker", "inspect", "-f", "{{.State.ExitCode}}", id).first.strip
  Time.now - began < 10 && code != "137"
end

def report(checks)
  checks.each { |name, ok| puts "#{ok ? "○" : "×"} #{name}" }
  exit false unless checks.values.all?
end

# はじめに、書き方
services = JSON.parse(compose("config", "--format", "json").first).fetch("services")
db, web, job = %w[db web job].map { |name| services.fetch(name, {}) }
ports = services.values.flat_map { |service| service["ports"].to_a }
message, status = compose("--env-file", File::NULL, "config")
order = [[web, "db"], [job, "web"]]
report(
  ".env がなければ、理由を言って止まる" => !status.success? && message.include?("DB_PASSWORD"),
  "データベースのイメージは、中身まで固定してある" => db["image"].to_s.match?(/:18\.\d+@sha256:\h{64}\z/),
  "窓口は、Mac の中にだけ開いている" => ports.all? { |port| port["host_ip"] == "127.0.0.1" },
  "web と job は、同じイメージ" => web["image"] && web["image"] == job["image"],
  "前のものの準備ができてから、次を始める" => order.all? do |service, before|
    service.dig("depends_on", before, "condition") == "service_healthy"
  end,
  "止めるとき、30 秒待つ" => [web, job].all? { |service| service["stop_grace_period"] == "30s" },
  "ログに、大きさの上限がある" => services.values.all? { |service| service.dig("logging", "options", "max-size") }
)

# 次に、動かしてみる
output, status = compose("up", "-d", "--build", "--wait")
abort output unless status.success?
answers = up?
root = compose("exec", "-T", "web", "id", "-u").first.strip == "0"
clean = %w[job web].all? { |service| stops_cleanly?(service) }
sql("CREATE TABLE memo (body text)")
compose("down")
compose("up", "-d", "--wait", "db")
report(
  "/up が 200 を返す" => answers,
  "root ではない利用者で動いている" => !root,
  "きれいに止まる" => clean,
  "作り直しても、データは残る" => sql("DROP TABLE memo") == "DROP TABLE"
)
```

同じことを 2 回書きたくなったら、YAML の `&` と `*`、`<<` を調べてください。

### 49-4 ★★ Dockerfile の点検係

気をつける所を、毎回思い出すのは無理です。プログラムに見てもらいます。

```ruby
# ch49/dockerfile_lint_test.rb
require "minitest/autorun"
require_relative "dockerfile_lint"

class DockerfileLintTest < Minitest::Test
  RUBY = "ruby:4.0.10-slim@sha256:#{"a" * 64}".freeze
  GOOD = <<~DOCKERFILE.freeze
    FROM #{RUBY} AS base
    ENV RAILS_ENV="production" BUNDLE_WITHOUT="development:test"
    FROM base AS build
    COPY Gemfile Gemfile.lock ./
    RUN bundle install
    COPY . .
    RUN SECRET_KEY_BASE_DUMMY=1 ./bin/rails assets:precompile
    FROM base
    COPY --from=build /rails /rails
    USER 1000:1000
    CMD ["./bin/rails", "server"]
  DOCKERFILE

  def lint(text) = DockerfileLint.new(text).problems.map(&:to_a)

  def test_よいものには_何も言わない
    assert_empty lint(GOOD)
  end

  def test_中身まで固定していない_元のイメージ
    ["ruby", "ruby:latest", "ruby:4.0.10-slim"].each do |image|
      assert_equal [[1, :unpinned]], lint(GOOD.sub(RUBY, image)), image
    end
  end

  def test_root_のまま終わる
    assert_equal [[10, :root]], lint(GOOD.sub("USER 1000:1000\n", ""))
    assert_equal [[10, :root]], lint(GOOD.sub("1000:1000", "root"))
    # 途中の段で決めた利用者は、最後の段には関係ない
    assert_equal [[11, :root]], lint(GOOD.sub("USER 1000:1000\n", "").sub("COPY . .", "USER 1000\nCOPY . ."))
  end

  def test_秘密に見える名前
    assert_equal [[3, :secret]], lint(GOOD.sub("FROM base AS build", "ENV API_KEY=x\nFROM base AS build"))
    assert_equal [[3, :secret]], lint(GOOD.sub("FROM base AS build", "ARG GITHUB_TOKEN\nFROM base AS build"))
  end

  def test_合図の届かない書き方
    assert_equal [[11, :shell_form]], lint(GOOD.sub('["./bin/rails", "server"]', "./bin/rails server"))
  end

  def test_gem_より先に_全部写している
    assert_equal [[4, :copy_first]], lint(GOOD.sub("COPY . .\n", "").sub("COPY Gemfile Gemfile.lock ./", "COPY . ."))
  end

  def test_続きの行は_1_つの命令として読む
    # 間にコメントがはさまっても、まだ続いている
    long = <<~'DOCKERFILE'.chomp
      COPY . .
      RUN apt-get update && \
        # gem を入れる
        bundle install
    DOCKERFILE
    text = GOOD.sub("COPY . .\n", "").sub("COPY Gemfile Gemfile.lock ./\nRUN bundle install", long)
    assert_equal [[4, :copy_first]], lint(text)
    # そのあとの行の番号も、ずれない
    text = text.sub('["./bin/rails", "server"]', "./bin/rails server")
    assert_equal [[4, :copy_first], [12, :shell_form]], lint(text)
  end
end
```

**使い方のまとめ**

- `["a \\", "b", "c"].slice_when { |line, _| !line.end_with?("\\") }.to_a` → `[["a \\", "b"], ["c"]]`：隣どうしを比べ、真になった所で切る
- `["A", "b", "A", "c"].slice_before("A").to_a` → `[["A", "b"], ["A", "c"]]`：合うものの手前で切る
- `[1, 2, 3].rfind { |n| n < 3 }` → `2`：後ろから探した、はじめの 1 つ

### 49-5 ★★ 消したはずの秘密を探す

`docker save` で書き出したイメージから、全部の層を調べる `LayerSearch` を書いてください。イメージは、`tar` の中に `tar` が入ったものです。Ruby に付いている `Gem::Package::TarReader` で読めます。

```ruby
# ch49/layer_search_test.rb
require "minitest/autorun"
require "json"
require "rubygems/package"
require "stringio"
require "tmpdir"
require "zlib"
require_relative "layer_search"

class LayerSearchTest < Minitest::Test
  def setup = @dir = Dir.mktmpdir
  def teardown = FileUtils.remove_entry(@dir)

  def test_どの層に_何があるかを答える
    image = save_image([{ "etc/hosts" => "", "app/master.key" => "k" }, { "app/config.rb" => "" }])
    hits = LayerSearch.new(image).find(/\.key\z/)
    assert_equal [[1, "app/master.key", false]], hits.map(&:to_a)
  end

  def test_あとの層で消したものも_見つける
    # 「.wh.名前」という空のファイルは、「その名前を消した」という印
    image = save_image([{ "tmp/token.txt" => "secret" }, { "app/a.rb" => "" }, { "tmp/.wh.token.txt" => "" }])
    assert_equal [[1, "tmp/token.txt", true]], LayerSearch.new(image).find(/token/).map(&:to_a)
  end

  def test_消したあとに_また作られたら_残っている
    layers = [{ "a.key" => "1" }, { ".wh.a.key" => "" }, { "a.key" => "2" }]
    hits = LayerSearch.new(save_image(layers)).find(/key/)
    assert_equal [[1, "a.key", true], [3, "a.key", false]], hits.map(&:to_a)
  end

  def test_縮めてある層も_そのままの層も読める
    image = save_image([{ "a.key" => "" }, { "b.key" => "" }], gzip: [true, false])
    assert_equal %w[a.key b.key], LayerSearch.new(image).find(/key/).map(&:path)
  end

  private

  # docker save が作るものと、同じ形のファイルを作る
  def save_image(layers, gzip: [])
    blobs = layers.each_with_index.to_h do |files, index|
      body = tar(files)
      ["blobs/sha256/#{index}", gzip[index] ? Zlib.gzip(body) : body]
    end
    manifest = JSON.generate([{ Config: "blobs/sha256/config", Layers: blobs.keys }])
    path = File.join(@dir, "image.tar")
    File.binwrite(path, tar(blobs.merge("manifest.json" => manifest)))
    path
  end

  def tar(files)
    io = StringIO.new("".b)
    Gem::Package::TarWriter.new(io) do |writer|
      files.each { |name, body| writer.add_file_simple(name, 0o644, body.bytesize) { it.write(body) } }
    end
    io.string
  end
end
```

合格したら、自分のイメージを `master.key` と `.env` で調べます。

**使い方のまとめ**

```ruby
require "rubygems/package"
require "stringio"

box = StringIO.new("".b)
Gem::Package::TarWriter.new(box) do |tar|
  tar.add_file_simple("a/b.txt", 0o644, 2) { |file| file.write("ok") }
end
box.rewind

Gem::Package::TarReader.new(box).each do |entry|
  puts entry.full_name   # 名前
  puts entry.file?       # フォルダーではなく、ファイルか
  puts entry.read        # 中身
  entry.rewind           # もう一度、先頭から読めるようにする
end
```

- イメージの中の `manifest.json`：`[{"Layers": ["層のファイル名", …]}]` の形。下の層から順に並ぶ
- `head == "\x1F\x8B".b`：先頭の 2 バイトがこれなら、gzip で縮めてある。`Zlib::GzipReader.new(io)` で、戻しながら読める
- `Gem::Package::TarInvalidError`：tar ではなかったときの例外
- `{ a: 1, b: 2 }.fetch_values(:b, :a)` → `[2, 1]`：決めた順に、値をまとめて取り出す

### 49-6 ★★★ 小さなコンテナ

`docker run` の中身を、Ruby で作ります。第 48 章の、練習用のサーバーの中で動かします。

```bash
mac$ docker export $(docker create ubuntu:26.04) -o box.tar
mac$ limactl copy box.tar lab:/tmp/
lab$ mkdir box && sudo tar -xf /tmp/box.tar -C box
```

イメージが、ただのファイルの束だと分かります。`unshare`、`chroot`、`/sys/fs/cgroup` を調べてください。

```ruby
# ch49/tiny_container_test.rb　sudo ruby tiny_container_test.rb
require "minitest/autorun"
require "socket"
require_relative "tiny_container"

class TinyContainerTest < Minitest::Test
  ROOT = File.join(__dir__, "box")

  def sh(script, **)
    reader, writer = IO.pipe
    status = TinyContainer.new(ROOT, **).run("sh", "-c", script, out: writer)
    writer.close
    [reader.read, status.exitstatus]
  end

  def test_中のコマンドを動かし_終わり方を返す
    assert_equal ["hello\n", 3], sh("echo hello; exit 3")
  end

  def test_1_番のプロセスになり_ほかは見えない
    output, = sh("echo $$; ls /proc | grep -c '^[0-9]*$'")
    pid, count = output.split.map(&:to_i)
    assert_equal 1, pid
    assert_operator count, :<, 5
  end

  def test_名前を変えても_外は変わらない
    before = Socket.gethostname
    assert_equal ["inside\n", 0], sh("cat /proc/sys/kernel/hostname", hostname: "inside")
    assert_equal before, Socket.gethostname
  end

  def test_外のファイルは_見えない
    assert_equal ["no\n", 0], sh("test -e #{__FILE__} && echo yes || echo no")
  end

  def test_外とは_通信できない
    output, = sh("cat /proc/net/dev")
    assert_equal ["lo"], output.scan(/^\s*(\w+):/).flatten
  end

  def test_決めた量より多くメモリーを使うと_落とされる
    # 改行のない 200 MB を、tail が抱え込む
    script = "head -c 200000000 /dev/zero | tail -n 1 | wc -c"
    assert_equal ["200000000\n", 0], sh(script, memory: 400_000_000)
    refute_equal "200000000\n", sh(script, memory: 50_000_000).first
  end
end
```

**使い方のまとめ**

- `unshare --mount --uts --ipc --net --pid --fork --kill-child コマンド`：マウント、名前、通信、プロセスの番号を、外と分けて動かす
- `/sys/fs/cgroup/` の中にフォルダーを作ると、組ができる。`memory.max` に上限のバイト数を、`cgroup.procs` に番号を書くと、その組に入る。終わったら `Dir.rmdir` で消す
- `fork { exec(…) }`：別のプロセスを作り、その中身をコマンドに置きかえる。`exec` から先は戻ってこない
- `Dir.chroot(root)` と `Dir.chdir("/")`：見えるいちばん上を `root` に変え、そこへ移る
- `mount -t proc proc …/proc`：中のプロセスの一覧が見えるように、`/proc` を付け直す
- `exec(command, unsetenv_others: true)`：外の環境変数を渡さない
- `status.exitstatus || (128 + status.termsig)`：合図で止められたときも、終了コードにする

---

[前へ：第48章 Linux とプロセス](ch48-linux.md) ｜ [目次](../README.md) ｜ [次へ：第50章 CI/CD とデプロイ](ch50-cicd-deploy.md)
