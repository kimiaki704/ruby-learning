# 第 10 部　解答と解説

先に自分の答えを書いてから読んでください。コードの解答は一例です。動きが仕様どおりなら、書き方が違っていても正解です。

## 第 48 章

### 48-1 の解答

1. 読める。書き換えられない。アプリのコードは、これでよい
2. 何もできない。設定は systemd が読んで渡すので、`hello` が読めなくても動く
3. グループとして、読むことと、実行ができる。書き換えられない
4. 持ち主なので、一覧を見る、中に入る、ファイルを作る・消す、が全部できる。ほかの人は、入ることもできない

`777` にすると、誰でも書き換えられます。アプリのコードなら、どのプロセスに穴があっても、そこから好きなコードを仕込まれます。設定のファイルなら、秘密の値が、誰にでも読まれます。直すのは持ち主です。`ps -eo user,args` で、どの利用者が触ろうとしているかを見て、その人に必要な分だけを渡します。

### 48-2 の解答

1. `TERM` で止まった。新しい版と入れ替わるときの、ふつうの終わり方。何もしなくてよい。Puma は、全員に答え終わっても 143 で終わる
2. 137 は `KILL`。誰もしていないなら、メモリー不足で Linux が選んで落とした。`journalctl -k` と、メモリーを使っている所を見る。起こし直しても、また起きる
3. 設定がない。`EnvironmentFile` の場所と中身を見る。待っていても直らないのに、systemd は起こし続ける
4. コマンドが見つからない。パスの書き間違いか、入っていない。systemd は、シェルの設定（`.zshrc` など）を読まないので、手元で動いても、ここでは見つからないことがある
5. 同じ番号を、もう誰かが使っている。`ss -tlnp` で相手を見る。前の版が、まだ止まっていないことが多い

### 48-3 の解答

```ruby
# ch48/settings.rb　環境変数を、起動のときに 1 回だけ、まとめて確かめる
class Settings
  class Invalid < StandardError; end

  REQUIRED = Object.new.freeze
  READERS = {
    string: ->(text) { text },
    integer: ->(text) { Integer(text, 10, exception: false) },
    # 「true のつもりで ture」を、黙って false にしない
    boolean: ->(text) { { "true" => true, "false" => false }[text] },
    list: ->(text) { text.split(",").map(&:strip).reject(&:empty?) }
  }.freeze

  Item = Data.define(:name, :type, :default, :secret, :only) do
    def key = name.to_s.upcase

    # [値, 直す所] を返す
    def read(env)
      text = env[key].to_s.strip
      return default.equal?(REQUIRED) ? [nil, "ありません"] : [default, nil] if text.empty?

      value = READERS.fetch(type).call(text)
      [value, problem_with(value, text)]
    end

    private

    def problem_with(value, text)
      # いまの値を見せると、直しやすい。秘密の値だけは見せない
      hint = "（いまの値: #{text}）" unless secret
      return "#{type} として読めません#{hint}" if value.nil?

      "#{only.join("、")} のどれかにしてください#{hint}" if only && !only.include?(value)
    end
  end

  def self.define(&) = new.tap { |settings| settings.instance_eval(&) }

  def initialize = @items = []

  READERS.each_key do |type|
    define_method(type) do |name, default: REQUIRED, secret: false, only: nil|
      @items << Item.new(name:, type:, default:, secret:, only:)
    end
  end

  def load(env = ENV)
    results = @items.to_h { |item| [item, item.read(env)] }
    problems = results.filter_map { |item, (_, problem)| "#{item.key}: #{problem}" if problem }
    raise Invalid, "設定に、直す所が #{problems.size} つあります\n#{problems.join("\n")}" if problems.any?

    Values.new(results.transform_values(&:first))
  end

  # 読み取った値。表示しても、秘密の値は出ない
  class Values
    def initialize(values)
      @values = values.freeze
      values.each { |item, value| define_singleton_method(item.name) { value } }
    end

    def inspect
      shown = @values.map { |item, value| "#{item.name}=#{item.secret ? "[隠しました]" : value.inspect}" }
      "#<Settings #{shown.join(" ")}>"
    end
    alias to_s inspect
  end
end
```

- **まとめて教える。** 1 つずつ落ちると、直して、出して、また落ちる、を繰り返す
- **`"ture"` を通さない。** `ENV["FORCE_SSL"] == "true"` と書くと、書き間違いが、黙って `false` になる
- **間違った値は見せる。ただし、秘密の値は見せない。** エラーの文は、ログに残る

`Object.new` を初期値に使ったのは、「決めていない」と「`nil` に決めた」を分けるためです。

### 48-4 の解答

```ruby
# ch48/graceful_server.rb　止まれと言われたら、いまの客に答えてから終わる
require "socket"

class GracefulServer
  def initialize(port:, grace: 25)
    @socket = TCPServer.new("127.0.0.1", port)
    @grace = grace
    @workers = []
    @bell, @button = IO.pipe
  end

  # 終了コードを返す。全員に答え終わったら 0、待ちきれなかったら 1
  def run
    %w[TERM INT].each { |signal| trap(signal) { @button.write_nonblock(".") } }
    puts "started pid=#{Process.pid} port=#{@socket.local_address.ip_port}"
    serve_next until stop_requested?
    # 窓口を閉める。ここから先、新しい接続は断られる
    @socket.close
    puts "stopping: 残り #{@workers.count(&:alive?)} 件"
    finish_all? ? 0 : 1
  end

  private

  # 次の客が来るか、ベルが鳴るまで眠る
  def stop_requested? = IO.select([@socket, @bell]).first.include?(@bell)

  def serve_next
    @workers.select!(&:alive?)
    @workers << Thread.new(@socket.accept) { |client| answer(client) }
  end

  def finish_all?
    deadline = now + @grace
    @workers.each { |worker| worker.join([deadline - now, 0].max) }
    @workers.none?(&:alive?)
  end

  def answer(client)
    path = client.gets.to_s.split[1]
    nil until client.gets.to_s.strip.empty?
    sleep 1 if path == "/slow"
    client.write "HTTP/1.1 200 OK\r\nContent-Length: 3\r\nConnection: close\r\n\r\nok\n"
  rescue SystemCallError
    # 客が先に帰った
  ensure
    client.close
  end

  def now = Process.clock_gettime(Process::CLOCK_MONOTONIC)
end

if __FILE__ == $PROGRAM_NAME
  $stdout.sync = true
  server = GracefulServer.new(port: Integer(ENV.fetch("PORT", "8080")), grace: Float(ENV.fetch("GRACE", "25")))
  exit server.run
end
```

- 合図が来たら、`trap` がパイプに 1 文字書く。`IO.select` は、客とパイプの両方を見張っているので、すぐ目を覚ます
- 先に `@socket.close`。待っているあいだに来た客は、断られて、ほかのサーバーへ回れる
- 待つのは、締め切りまで。何も送ってこない客が 1 人いるだけで、いつまでも止まれなくなるのを防ぐ
- 待ちきれなかったら、1 で終わる。外から見て、無理に止めたことが分かる

### 48-5 の解答

```bash
# ch48/server/setup.sh　練習用のサーバーの中で動かす
set -eu
# 動かすためだけの利用者。ログインはできない
sudo useradd --system --shell /usr/sbin/nologin hello
sudo install -d -m 755 /srv/hello
sudo install -m 644 hello_server.rb /srv/hello/
# 先に、root だけが読める空のファイルを作ってから、中身を書く
sudo install -m 600 /dev/null /etc/hello.env
echo "APP_NAME=hello" | sudo tee -a /etc/hello.env > /dev/null
sudo install -m 644 hello.service /etc/systemd/system/
sudo install -m 644 10-lab.conf /etc/ssh/sshd_config.d/
sudo sshd -t                       # 書き間違いがないか、先に確かめる
sudo systemctl restart ssh
sudo systemctl daemon-reload
sudo systemctl enable --now hello
```

`hello.service` と `10-lab.conf` は、本文のとおりです。点検の前は、9 つのうち 1 つだけが ○ でした。「外に開いているのは、SSH だけ」です。

`tee` を使うのは、`sudo echo … > /etc/hello.env` では書けないからです。`>` で書き込むのはシェルで、シェルは `sudo` の外にいます。

### 48-6 の解答

```ruby
# ch48/supervisor.rb　いくつものプロセスを動かし続ける、小さな見張り番
class Supervisor
  Child = Struct.new(:name, :command, :pid, :reader, :crashes, :started, :wake_at)
  HEALTHY = 10  # この秒数もてば、落ちた回数を数え直す

  def initialize(commands, out: $stdout, wait: 1, grace: 10, give_up_after: 5)
    @children = commands.map { |name, command| Child.new(name:, command:, crashes: 0, wake_at: 0) }
    @out = out
    @lock = Mutex.new
    @wait = wait
    @grace = grace
    @give_up_after = give_up_after
    @stopping = false
  end

  # 合図の中からも呼ばれるので、印を付けるだけにする
  def stop = @stopping = true

  # 終了コードを返す。頼まれて止まったら 0、あきらめて止まったら 1
  def run
    look_around until @stopping || hopeless
    say hopeless.name, "#{hopeless.crashes} 回続けて落ちたので、あきらめます" if hopeless
    stop_all
    hopeless ? 1 : 0
  end

  private

  def look_around
    @children.each { |child| child.pid ? check(child) : wake(child) }
    sleep 0.01
  end

  def hopeless = @children.find { |child| child.crashes >= @give_up_after }

  def wake(child)
    return if now < child.wake_at

    reader, writer = IO.pipe
    # 自分だけの組にすると、孫のプロセスにも合図が届く
    child.pid = Process.spawn(child.command, out: writer, err: writer, pgroup: true)
    writer.close
    child.started = now
    child.reader = Thread.new { reader.each_line { |line| say(child.name, line.chomp) } }
  end

  def check(child)
    _, status = Process.wait2(child.pid, Process::WNOHANG)
    return unless status

    child.crashes = 0 if now - child.started > HEALTHY
    pause = @wait * (2**child.crashes)
    child.crashes += 1
    child.wake_at = now + pause
    gone(child, "終わりました（終了コード #{code(status)}）。#{pause} 秒後に起こします")
  end

  def stop_all
    signal(:TERM)
    deadline = now + @grace
    sleep 0.01 while reap.any? && now < deadline
    signal(:KILL)
    sleep 0.01 while reap.any?
  end

  # まだ動いている子を返す
  def reap
    running = @children.select(&:pid)
    running.each { |child| gone(child, "止まりました") if Process.wait(child.pid, Process::WNOHANG) }
    running.select(&:pid)
  end

  def signal(name)
    @children.select(&:pid).each do |child|
      say child.name, "#{name} を送ります"
      Process.kill(name, -child.pid)
    end
  end

  def gone(child, message)
    child.reader.join(1)  # 最後の出力を読み終わるまで待つ
    child.pid = nil
    say child.name, message
  end

  def code(status) = status.exitstatus || (128 + status.termsig)
  def say(name, message) = @lock.synchronize { @out.puts "#{name} | #{message}" }
  def now = Process.clock_gettime(Process::CLOCK_MONOTONIC)
end

if __FILE__ == $PROGRAM_NAME
  # Procfile の「名前: コマンド」を読む
  commands = File.readlines("Procfile", chomp: true).to_h { |line| line.split(": ", 2) }
  $stdout.sync = true
  supervisor = Supervisor.new(commands)
  %w[TERM INT].each { |signal| trap(signal) { supervisor.stop } }
  exit supervisor.run
end
```

- **起こす間を、2 倍ずつ延ばす。** 設定の間違いのように、何度起こしてもだめなとき、機械を忙しくさせない
- **あきらめたら、1 で終わる。** 黙って半分だけ動いているより、全部止まったほうが、早く気づける
- **組（プロセスグループ）に送る。** `bin/rails` が、中で別のプロセスを起こしていることがある。親だけを止めると、孫が残って、番号をふさぐ
- **`stop` は、印を付けるだけ。** `trap` の中から呼んでも困らない

終わった子は、`wait` で受け取るまで、番号だけが残ります。これを、ゾンビと呼びます。1 番のプロセスになったプログラムは、親をなくした孫も受け取る役目があります。コンテナで大切になります（第 49 章）。

## 第 49 章

### 49-1 の解答

1. `COPY . .` から下。gem は、入れ直さない
2. `COPY Gemfile Gemfile.lock ./` から下。gem も、コードの組み立ても、やり直す
3. どこも作り直さない。`.dockerignore` で外してあるので、変わったことにならない
4. はじめの `RUN apt-get …` から下、全部。`base` を元にしている、組み立ての段も、最後の段も作り直す

迷ったら、組み立てたときの表示を見ます。使い回した行には、`CACHED` と出ます。

### 49-2 の解答

1. **`ruby:latest`**：今日と来月で、中身が違う。版と `@sha256:` を書く
2. **`ENV` に秘密**：イメージを受け取った人なら、誰でも `docker history` で読める
3. **`COPY . /app` が先**：コードを 1 行直すたびに、gem を全部入れ直す
4. **`.dockerignore` がない**なら、`.env` も `.git` も入ってしまう
5. **`apt-get update` が、別の行**：この層だけが使い回され、古い一覧のまま入れようとして、ある日失敗する。`&&` で 1 行にする
6. **コンパイラーが残る**：段を分ける
7. **root のまま**：`USER` を書く
8. **`CMD` にかっこがない**：止まれの合図が、アプリに届かないことがある
9. **`RAILS_ENV` がない**：開発用の設定のまま、本番に出る

### 49-3 の解答

```yaml
# compose.yaml　本番と同じイメージを、手元で動かす
name: taskapp

x-logging: &logging
  options:
    max-size: 10m
    max-file: "3"

x-app: &app
  build: .
  image: taskapp:local
  environment:
    DB_HOST: db
    TASKAPP_DATABASE_PASSWORD: ${DB_PASSWORD:?.env に DB_PASSWORD を書いてください}
    RAILS_MASTER_KEY: ${RAILS_MASTER_KEY:?.env に RAILS_MASTER_KEY を書いてください}
  stop_grace_period: 30s
  logging: *logging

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
    logging: *logging

  web:
    <<: *app
    ports:
      - "127.0.0.1:3000:3000"
    depends_on:
      db:
        condition: service_healthy
    healthcheck:
      test: ["CMD", "curl", "-f", "http://localhost:3000/up"]
      interval: 2s
      retries: 30

  job:
    <<: *app
    command: ["./bin/jobs"]
    depends_on:
      web:
        condition: service_healthy

volumes:
  db:
```

- `x-` で始まる名前は、Compose が無視する。使い回す部品を置く場所になる
- `job` は `web` を待つ。`web` の入口が `db:prepare` で表を作り終わるまで、仕事を始めない
- `pg_isready` に `-h 127.0.0.1` を付けた。はじめの 1 回だけ、PostgreSQL は用意のためにいったん立ち上がる。そのときはソケットだけで待つので、付けておくと、本当に使えるようになってから「準備ができた」になる

### 49-4 の解答

```ruby
# ch49/dockerfile_lint.rb　ruby ch49/dockerfile_lint.rb Dockerfile
class DockerfileLint
  Problem = Data.define(:line, :rule) do
    def to_a = [line, rule]
    def to_s = "#{line} 行目　#{MESSAGES.fetch(rule)}"
  end
  Step = Data.define(:line, :name, :rest)

  MESSAGES = {
    unpinned: "元のイメージを、@sha256: まで書いて固定してください",
    root: "最後の段が root のままです。USER を書いてください",
    secret: "秘密の値は、ENV や ARG に書くとイメージに残ります",
    shell_form: "合図がアプリに届きません。[\"…\"] の形で書いてください",
    copy_first: "bundle install より先に全部写すと、毎回入れ直しになります"
  }.freeze
  SECRET = /\b\w*(PASSWORD|SECRET|TOKEN|API_KEY|MASTER_KEY)\w*/

  def initialize(text) = @steps = parse(text)

  def problems
    found = unpinned + root + secrets + shell_forms + copied_first
    found.sort_by(&:line)
  end

  private

  # 「\」で続く行を、1 つの命令にまとめる。行の番号は、はじめの行
  def parse(text)
    lines = text.lines(chomp: true).each.with_index(1).reject { |line, _| line.match?(/\A\s*(#|\z)/) }
    lines.slice_when { |(line, _), _| !line.end_with?("\\") }.map { |group| step(group) }
  end

  def step(group)
    name, rest = group.map { |line, _| line.delete_suffix("\\").strip }.join(" ").split(" ", 2)
    Step.new(line: group.first.last, name: name.upcase, rest: rest.to_s)
  end

  def named(*names) = @steps.select { |step| names.include?(step.name) }
  def report(rule, steps) = steps.map { |step| Problem.new(line: step.line, rule:) }

  def unpinned
    stages = named("FROM").filter_map { |step| step.rest[/\bAS\s+(\S+)/i, 1] }
    bad = named("FROM").reject do |step|
      image = step.rest.split.find { |word| !word.start_with?("--") }
      stages.include?(image) || image.match?(/@sha256:\h{64}\z/)
    end
    report(:unpinned, bad)
  end

  def root
    last_stage = @steps.slice_before { |step| step.name == "FROM" }.to_a.last
    user = last_stage.rfind { |step| step.name == "USER" }
    return [] if user && !user.rest.match?(/\A(root|0)\b/)

    report(:root, [user || last_stage.last])
  end

  def secrets = report(:secret, named("ENV", "ARG").select { |step| step.rest.match?(SECRET) })
  def shell_forms = report(:shell_form, named("CMD", "ENTRYPOINT").reject { |step| step.rest.start_with?("[") })

  def copied_first
    install = @steps.index { |step| step.name == "RUN" && step.rest.include?("bundle install") }
    return [] unless install

    report(:copy_first, @steps.first(install).select { |step| step.name == "COPY" && step.rest.match?(/\A\.\s/) })
  end
end

if __FILE__ == $PROGRAM_NAME
  problems = ARGV.flat_map { |path| DockerfileLint.new(File.read(path)).problems }
  puts problems
  exit problems.empty?
end
```

`#` の行を先に取り除いてから、続きの行をまとめています。順番が逆だと、間にコメントがはさまったときに、命令が途中で切れます。

本物の道具には [hadolint](https://github.com/hadolint/hadolint) があります。それでも自分で書く意味は、**チームの決まり**を、人の代わりに言ってもらえることです。

### 49-5 の解答

```ruby
# ch49/layer_search.rb　docker save で書き出したイメージの、全部の層を調べる
#   docker save taskapp:local -o image.tar
#   ruby ch49/layer_search.rb image.tar 'master\.key|\.env|token'
require "json"
require "rubygems/package"
require "stringio"
require "zlib"

class LayerSearch
  # removed は、あとの層で消されていて、ふつうに動かすと見えないもの
  Hit = Data.define(:layer, :path, :removed) do
    def to_a = [layer, path, removed]
    def to_s = "#{layer} 層目　#{path}#{"　（消したつもりでも、残っています）" if removed}"
  end

  WHITEOUT = ".wh.".freeze

  def initialize(path) = @path = path

  def find(pattern)
    layers = names_by_layer
    layers.each_with_index.flat_map do |names, index|
      names.grep(pattern).reject { |name| File.basename(name).start_with?(WHITEOUT) }.map do |name|
        Hit.new(index + 1, name, layers.drop(index + 1).any? { |later| later.include?(mark_for(name)) })
      end
    end
  end

  private

  def mark_for(name) = File.join(File.dirname(name), WHITEOUT + File.basename(name)).delete_prefix("./")

  def names_by_layer
    contents = {}
    order = nil
    open_tar(File.open(@path, "rb")) do |entry|
      if entry.full_name == "manifest.json"
        order = JSON.parse(entry.read).first.fetch("Layers")
      elsif entry.file?
        contents[entry.full_name] = names_in(entry)
      end
    end
    contents.fetch_values(*order)
  end

  # 層ではないもの（設定の JSON など）は、空として扱う
  def names_in(entry)
    head = entry.read(2)
    entry.rewind
    io = head == "\x1F\x8B".b ? Zlib::GzipReader.new(entry) : StringIO.new(entry.read.to_s)
    names = []
    open_tar(io) { |file| names << file.full_name.delete_prefix("./") if file.file? }
    names
  rescue Gem::Package::TarInvalidError, ArgumentError
    []
  end

  def open_tar(io, &) = Gem::Package::TarReader.new(io).each(&)
end

if __FILE__ == $PROGRAM_NAME
  image, pattern = ARGV
  hits = LayerSearch.new(image).find(Regexp.new(pattern))
  puts hits.empty? ? "見つかりませんでした" : hits
  exit hits.empty?
end
```

本文の `token.txt` の例に向けると、こう出ました。

```text
2 層目　tmp/token.txt　（消したつもりでも、残っています）
```

書いている途中で、テストは全部通るのに、単独で動かすと落ちました。`require "stringio"` を忘れていて、テストの側が、たまたま読み込んでいたからです。**テストと、本当の使い方の両方で動かす**、がここでも効きます。

秘密を入れたイメージを、もうどこかへ送っていたら、消すだけでは足りません。その秘密を**使えなくして、作り直します**（第 41 章）。

### 49-6 の解答

```ruby
# ch49/tiny_container.rb　Linux の中で、sudo を付けて動かす
#   sudo ruby tiny_container.rb box sh
require "rbconfig"

class TinyContainer
  # 新しく区切るもの：マウント、名前、通信、プロセスの番号
  WALLS = %w[--mount --uts --ipc --net --pid].freeze

  def initialize(root, memory: 100_000_000, hostname: "box")
    @root = File.realpath(root)
    @memory = memory
    @hostname = hostname
  end

  # 中でコマンドを動かし、終わり方を返す
  def run(*command, **)
    with_limit do |limit|
      pid = fork do
        File.write("#{limit}/cgroup.procs", Process.pid)
        exec("unshare", *WALLS, "--fork", "--kill-child",
             RbConfig.ruby, __FILE__, "--inside", @root, @hostname, *command, **)
      end
      Process.wait2(pid).last
    end
  end

  # 区切りの中で動く側。ここではもう、1 番のプロセスになっている
  def self.enter(root, hostname, *command)
    File.write("/proc/sys/kernel/hostname", hostname)
    system("mount", "-t", "proc", "proc", "#{root}/proc", exception: true)
    Dir.chroot(root)
    Dir.chdir("/")
    exec(*command, unsetenv_others: true)
  end

  private

  # 使ってよいメモリーの上限。cgroup は、フォルダを作ってファイルに書くだけ
  def with_limit
    limit = "/sys/fs/cgroup/tiny-#{Process.pid}"
    Dir.mkdir(limit)
    File.write("#{limit}/memory.max", @memory)
    yield limit
  ensure
    Dir.rmdir(limit)
  end
end

if __FILE__ == $PROGRAM_NAME
  if ARGV.first == "--inside"
    TinyContainer.enter(*ARGV.drop(1))
  else
    root, *command = ARGV
    status = TinyContainer.new(root).run(*command)
    exit status.exitstatus || (128 + status.termsig)
  end
end
```

- `unshare` が、見える範囲を区切る。`--pid` と `--fork` で、中のプロセスが 1 番になる
- `/proc` を付け直さないと、`ps` に外のプロセスが見えてしまう
- cgroup は、フォルダを作り、ファイルに数字を書くだけ。`memory.max` を超えると、Linux が落とす
- `--net` で、通信の口は `lo` だけになる。Docker は、ここに仮想の線をつなぎ、外へ出られるようにしている

これは仕組みを知るためのもので、守りとしては足りません。中は root のままですし、`chroot` には抜け道があります。本物は、さらに `pivot_root` でファイルを切り離し、root の力を細かく取り上げ、呼べるシステムコールも絞っています。

## 第 50 章

### 50-1 の解答

**B → D → E → F → C → A** です。

1. B：空でもよい列を足す。古い版は、気づかない
2. D：両方に書く。ここから先に増える行は、`memo` にも入る
3. E：前からある行を写す。D より先にすると、写したあとに増えた行が漏れる
4. F：`memo` を読む。おかしければ、D の版に戻せる。まだ両方に書いているので、`notes` も新しい
5. C：`notes` を忘れさせる。ここから先は、D には戻せない
6. A：消す。C より先にすると、動いている版が、足すときに 500 を返す

6 回も出すのは、面倒に見えます。でも、**どの 1 歩でも、1 つ前に戻れます。**

### 50-2 の解答

1. 困る。列には、前の版が入れた、引数 1 つの仕事が残っている。`perform(user, date = nil)` のように、古い形も受け取る。逆に、新しい形で入れた仕事を、まだ止まっていない古いワーカーが取ることもある。だから、**受け取れるようにする版**を先に出し、**新しい形で入れる版**をあとに出す
2. 困らない。知らない項目は、読み飛ばすのが約束（第 35 章）
3. 古い HTML が、古い CSS を取りに来る。新しい版にはもうないので、404 になる。Kamal の `asset_path` は、両方の版のファイルを、しばらく置いておくための設定
4. 困る。新しい版が入れたハッシュを、古い版が文字列だと思って読む。逆も起きる。**キーに版を入れて**、別のものにする（第 46 章）

### 50-3 の解答

```ruby
# ch50/workflow_lint.rb　ruby ch50/workflow_lint.rb .github/workflows/*.yml
require "yaml"

class WorkflowLint
  Problem = Data.define(:where, :rule) do
    def to_a = [where, rule]
    def to_s = "#{where || "全体"}　#{MESSAGES.fetch(rule)}"
  end

  MESSAGES = {
    unpinned_action: "アクションを、40 桁のコミットの番号で固定してください",
    no_version: "番号のうしろに、「# v1.2.3」と版を書いてください",
    unpinned_image: "イメージを、@sha256: まで書いて固定してください",
    latest_runner: "latest は、ある日中身が変わります。版を書いてください",
    no_permissions: "permissions で、要る権限だけにしてください",
    no_timeout: "timeout-minutes を書いてください。初期値は 6 時間です",
    injection: "外の人が書ける値です。env を通して渡してください"
  }.freeze
  # プルリクエストの題名や枝の名前は、誰でも好きに書ける
  OUTSIDE = /\$\{\{[^}]*github\.(event\.|head_ref)/

  def initialize(text)
    @lines = text.lines(chomp: true).each.with_index(1).to_a
    @workflow = YAML.safe_load(text)
  end

  def problems = lines_with_problems + injections + missing

  private

  def lines_with_problems
    @lines.filter_map do |line, number|
      found = line.match(/\A[\s-]*(uses|image|runs-on):\s+(\S+)\s*(.*)/)
      rule = rule_for(*found.captures) if found
      Problem.new(where: number, rule:) if rule
    end
  end

  def rule_for(key, value, comment)
    case key
    when "uses" then action_rule(value, comment)
    when "image" then :unpinned_image unless value.match?(/@sha256:\h{64}\z/)
    when "runs-on" then :latest_runner if value.end_with?("-latest")
    end
  end

  def action_rule(name, comment)
    return if name.start_with?("./")
    return :unpinned_action unless name.match?(/@\h{40}\z/)

    :no_version unless comment.match?(/\A#\s*v\d+\.\d+/)
  end

  def injections
    bad = run_lines.select { |line, _| line.match?(OUTSIDE) }
    bad.map { |_, number| Problem.new(where: number, rule: :injection) }
  end

  # run の行と、「run: |」に続く、字下げの深い行
  def run_lines
    depth = nil
    @lines.select do |line, _|
      indent = line[/\A[\s-]*/].size
      depth = nil if depth && line.match?(/\S/) && indent <= depth
      depth = indent if line.match?(/\A[\s-]*run:/)
      depth
    end
  end

  def missing
    found = @workflow.key?("permissions") ? [] : [Problem.new(where: nil, rule: :no_permissions)]
    jobs = @workflow.fetch("jobs").reject { |_, job| job.key?("timeout-minutes") || job.key?("uses") }
    found + jobs.keys.map { |name| Problem.new(where: name, rule: :no_timeout) }
  end
end

if __FILE__ == $PROGRAM_NAME
  problems = ARGV.to_h { |path| [path, WorkflowLint.new(File.read(path)).problems] }.reject { |_, list| list.empty? }
  problems.each { |path, list| list.each { |problem| puts "#{path}:#{problem}" } }
  exit problems.empty?
end
```

`run` の中身は、「`run:` の行と、それより字下げの深い行」と考えました。`run: |` の次の行に書かれた `${{ … }}` も、見逃しません。

題名を直接書いてはいけないのは、GitHub が、シェルに渡す**前に**文字を埋め込むからです。題名が `"; curl … #` なら、そのままコマンドになります。`env` を通すと、ただの文字として届きます。SQL のプレースホルダと、同じ考え方です。

### 50-4 の解答

```ruby
# db/migrate/20261220100000_create_features.rb
class CreateFeatures < ActiveRecord::Migration[8.1]
  def change
    create_table :features do |t|
      t.string :name, null: false, index: { unique: true }
      t.integer :percentage, null: false, default: 0
      t.bigint :user_ids, array: true, null: false, default: []
      t.timestamps
      t.check_constraint "percentage BETWEEN 0 AND 100", name: "features_percentage_check"
    end
  end
end
```

```ruby
# app/models/feature.rb
# 機能の入り切り。コードを出すことと、使えるようにすることを分ける
class Feature < ApplicationRecord
  validates :name, presence: true, uniqueness: true
  validates :percentage, inclusion: 0..100

  def self.on?(name, user)
    return false unless user

    feature = find_by(name: name)
    feature.present? && feature.on_for?(user)
  end

  def on_for?(user) = user_ids.include?(user.id) || seat(user) < percentage

  private

  # 利用者ごとに決まる、0 から 99 の席。機能の名前を混ぜて、機能ごとに並びを変える
  def seat(user) = Zlib.crc32("#{name}:#{user.id}") % 100
end
```

- **くじ引きにしない。** `rand` だと、同じ人の画面が、開くたびに変わる
- **機能の名前を混ぜる。** 番号だけで決めると、いつも同じ人が、最初の実験台になる
- **割合を増やすと、席の数字が大きい人が、あとから加わる。** だから、もう入っている人は外れない
- **知らない名前は、切れている。** 片付け忘れや書き間違いが、安全な側に倒れる

1 つの画面で何度も聞くなら、`Current` に 1 回だけ読んで持たせます。

### 50-5 の解答

```ruby
# lib/restore_rehearsal.rb
# バックアップを取り、別のデータベースに戻して、同じかどうかを確かめる
class RestoreRehearsal
  Result = Data.define(:tables, :bytes, :dump_seconds, :restore_seconds) do
    # 行の数が違う表だけ。{ "tasks" => [1000, 999] } の形
    def differences = tables.reject { |_, (before, after)| before == after }
    def ok? = tables.any? && differences.empty?

    def to_s
      verdict = ok? ? "#{tables.size} 個の表が、全部同じでした" : "違います: #{differences}"
      size = (bytes / 1_000_000.0).round(1)
      "書き出し #{dump_seconds.round(1)} 秒（#{size} MB）、復元 #{restore_seconds.round(1)} 秒。#{verdict}"
    end
  end

  def initialize(config = ActiveRecord::Base.connection_db_config.configuration_hash)
    @source = config.fetch(:database)
    @copy = "#{@source}_rehearsal"
    @login = { host: config[:host], port: config[:port], user: config[:username] }.compact
    @env = { "PGPASSWORD" => config[:password] }.compact
  end

  # 戻したあとで何かしたいときは、ブロックに写しの名前が渡る
  def run
    file = Rails.root.join("tmp/#{@copy}.dump").to_s
    before, dump_seconds = dump(file)
    restore_seconds = clock { restore(file) }
    yield @copy if block_given?
    after = connect(@copy) { |db| counts(db) }
    Result.new(tables: before.to_h { |table, count| [table, [count, after[table]]] },
               bytes: File.size(file), dump_seconds:, restore_seconds:)
  ensure
    command("dropdb", "--if-exists", @copy)
    FileUtils.rm_f(file)
  end

  private

  # 数えるのと書き出すのを、同じ瞬間の姿で行う。途中で行が増えても、ずれない
  def dump(file)
    connect(@source) do |db|
      db.exec("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY")
      snapshot = db.exec("SELECT pg_export_snapshot()").getvalue(0, 0)
      seconds = clock { command("pg_dump", "--format=custom", "--snapshot=#{snapshot}", "--file=#{file}", @source) }
      [counts(db), seconds]
    end
  end

  def restore(file)
    command("dropdb", "--if-exists", @copy)
    command("createdb", @copy)
    command("pg_restore", "--exit-on-error", "--no-owner", "--dbname=#{@copy}", file)
  end

  def counts(db)
    tables = db.exec("SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY 1").column_values(0)
    tables.to_h { |table| [table, db.exec("SELECT count(*) FROM #{db.quote_ident(table)}").getvalue(0, 0).to_i] }
  end

  def connect(database)
    db = PG.connect(dbname: database, password: @env["PGPASSWORD"], **@login)
    yield db
  ensure
    db&.close
  end

  def command(name, *)
    options = { host: "--host", port: "--port", user: "--username" }
    login = @login.map { |key, value| "#{options.fetch(key)}=#{value}" }
    system(@env, name, *login, *, exception: true, err: File::NULL)
  end

  def clock
    began = Process.clock_gettime(Process::CLOCK_MONOTONIC)
    yield
    Process.clock_gettime(Process::CLOCK_MONOTONIC) - began
  end
end
```

10 万件のタスクで動かすと、こう出ました。

```text
書き出し 0.5 秒（3.0 MB）、復元 0.8 秒。19 個の表が、全部同じでした
```

- `REPEATABLE READ` のトランザクションは、始めた瞬間の姿を見続ける（第 22 章）。その「瞬間」に付いた名前を `pg_dump` に渡し、同じ姿を書き出してもらう。使わずに書くと、3 つ目のテストで数が合わなくなった
- 復元にかかった時間が、**本番のデータベースが壊れたときに、止まっている時間**の目安になる。データが増えると延びるので、ときどき測り直す
- 行の数が同じでも、中身まで同じとは限らない。大切な表は、合計の金額のような、意味のある数字も比べる

写しには、本番の個人情報が入っています。練習が終わったら、必ず消します。

### 50-6 の解答

```ruby
# ch50/tiny_proxy.rb　1 つの窓口で受けて、いまの行き先へ渡す
require "socket"

class TinyProxy
  attr_reader :port

  def initialize(port: 0)
    @server = TCPServer.new("127.0.0.1", port)
    @port = @server.local_address.ip_port
    @lock = Mutex.new
    @left = ConditionVariable.new
    @busy = Hash.new(0)  # 行き先ごとの、答えている途中の数
  end

  def start
    @thread = Thread.new { loop { Thread.new(@server.accept) { |client| serve(client) } } }
  end

  def stop
    @thread.kill
    @server.close
  end

  def switch_to(target) = @lock.synchronize { @target = target }

  # その行き先の客が、いなくなるまで待つ
  def drain(target, within:)
    deadline = now + within
    @lock.synchronize do
      @left.wait(@lock, deadline - now) while @busy[target].positive? && now < deadline
    end
  end

  private

  def serve(client)
    # 行き先を決めるのと、数えるのを、一度にする
    target = @lock.synchronize { @target.tap { |port| @busy[port] += 1 } }
    relay(client, target)
  rescue SystemCallError
    client.write("HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
  ensure
    client.close
    @lock.synchronize do
      @busy[target] -= 1
      @left.broadcast
    end
  end

  def relay(client, target)
    head = +""
    head << client.readline until head.end_with?("\r\n\r\n")
    app = TCPSocket.new("127.0.0.1", target)
    # 1 回答えたら切ってもらう。終わりが分かりやすい
    app.write(head.gsub(/^connection:.*\r\n/i, "").sub("\r\n", "\r\nConnection: close\r\n"))
    IO.copy_stream(client, app, head[/^content-length:\s*(\d+)/i, 1].to_i)
    IO.copy_stream(app, client)
  ensure
    app&.close
  end

  def now = Process.clock_gettime(Process::CLOCK_MONOTONIC)
end
```

```ruby
# ch50/tiny_deploy.rb　新しい版を起こし、健康を確かめてから、客を回す
require "net/http"
require_relative "tiny_proxy"

class TinyDeploy
  Release = Data.define(:version, :pid, :port)

  # ブロックは、版と番号を受け取り、起動するコマンドを返す
  def initialize(proxy, healthy_within: 30, drain_within: 30, &command)
    @proxy = proxy
    @command = command
    @healthy_within = healthy_within
    @drain_within = drain_within
    @current = @previous = nil
  end

  def deploy(version)
    fresh = boot(version)
    unless healthy?(fresh)
      kill(fresh)
      return false
    end

    @previous = @current
    @current = fresh
    @proxy.switch_to(fresh.port)
    retire(@previous) if @previous
    true
  end

  def rollback = deploy(@previous.version)
  def stop = running.each { |release| kill(release) }
  def running = [@previous, @current].compact.uniq.select { |release| alive?(release.pid) }

  private

  def boot(version)
    port = free_port
    Release.new(version:, pid: Process.spawn(*@command.call(version, port)), port:)
  end

  def healthy?(release)
    deadline = now + @healthy_within
    until (ok = up?(release.port)) || now > deadline || !alive?(release.pid)
      sleep 0.05
    end
    ok
  end

  def up?(port)
    Net::HTTP.get_response(URI("http://127.0.0.1:#{port}/up")).is_a?(Net::HTTPOK)
  rescue SystemCallError, EOFError
    false
  end

  # 古い版は、いまの客が帰ってから止める
  def retire(release)
    @proxy.drain(release.port, within: @drain_within)
    kill(release)
  end

  def kill(release)
    Process.kill(:TERM, release.pid)
    Process.wait(release.pid)
  rescue Errno::ESRCH, Errno::ECHILD
    # もう終わっている
  end

  def alive?(pid)
    Process.wait(pid, Process::WNOHANG).nil?
  rescue Errno::ECHILD
    false
  end

  def free_port = TCPServer.open("127.0.0.1", 0) { |server| server.local_address.ip_port }
  def now = Process.clock_gettime(Process::CLOCK_MONOTONIC)
end
```

- **行き先を決めるのと、数えるのを、同じロックの中でする。** 離すと、「誰もいない」と思って古い版を止めた直後に、1 人入ってくる
- **健康でない版は、止めて捨てる。** 入口の行き先は、一度も変えていない。利用者は気づかない
- **戻すのも、出すのと同じ手順。** 特別な道を作ると、いざというときに、そこが壊れている

本物の kamal-proxy は、これに加えて、証明書を取り、応答をためて遅い客から守り、行き先が複数あるときは分けて渡します。

## 第 51 章

### 51-1 の解答

1. **いま。** 大勢が困っていて、続いている
2. **知らせない。** エラーの受け箱に入れば、次の仕事の時間に見る
3. **朝。** いま困る人はいない。ただし、朝になったら必ず見る。2 日続けて止まると、戻せる所が古くなる
4. **知らせない。** 速く返せているなら、機械をよく使えているだけ
5. **いま。** エラーは 1 件も出ていないが、パスワードを忘れた人が、40 分入れずにいる
6. **朝。** あと 2 週間ほどある。毎晩起こされる理由にはならない
7. **いま。** 攻撃を疑う。回数の制限が効いているか、**成功が混じっていないか**を、監査ログで見る（第 41 章）

### 51-2 の解答

1. 600 万 × 0.1 % ＝ 6,000 件
2. 残りは 1,500 件。2 割 5 分
3. 1 時間に来るのは、600 万 ÷ 720 時間 ＝ およそ 8,333 件。その 1 % で、1 時間に 83 件ずつ減る。1,500 ÷ 83 ＝ **およそ 18 時間**
4. 先に、失敗を減らす仕事をする。どうしても出すなら、機能フラグで 1 % から始める。「気合いで気をつけて出す」は、選択肢に入れない

100 件に 1 件の失敗は、画面を見ているだけでは、まず気づけません。18 時間後に約束を破ることは、数字だけが教えてくれます。

### 51-3 の解答

```ruby
# lib/json_events.rb
# Rails.event の出来事を、1 行の JSON にして書く
class JsonEvents
  def initialize(io) = @io = io

  def emit(event)
    time = Time.at(0, event[:timestamp], :nanosecond).utc.iso8601(3)
    # context は、番号や利用者のように、どの出来事にも付くもの
    @io.puts({ time: time, name: event[:name], **event[:context], **event[:payload] }.compact.to_json)
  end
end
```

```ruby
# app/controllers/concerns/request_details.rb
# 記録に使うために、どこから来たかを控えておく
module RequestDetails
  extend ActiveSupport::Concern

  included do
    before_action do
      Current.ip_address = request.remote_ip
      # ここから先の出来事には、全部この番号が付く
      Rails.event.set_context(request_id: request.request_id)
    end
  end
end
```

```ruby
# app/models/current.rb
# このリクエストのあいだだけ、どこからでも読める値
class Current < ActiveSupport::CurrentAttributes
  attribute :session, :ip_address
  delegate :user, to: :session, allow_nil: true

  def session=(session)
    super
    Rails.event.set_context(user_id: session&.user_id)
  end
end
```

```ruby
# app/jobs/application_job.rb
class ApplicationJob < ActiveJob::Base
  # データベースの変更が決まってから、列に入れる
  self.enqueue_after_transaction_commit = true

  # 待っているあいだに、相手の行が消えた。することは、もうない
  discard_on ActiveJob::DeserializationError

  # 頼んだリクエストの番号を、列に一緒に入れておき、動くときに戻す
  around_perform do |_, block|
    Rails.event.set_context(request_id: @request_id) if @request_id
    block.call
  end

  def serialize = super.merge("request_id" => Rails.event.context[:request_id])

  def deserialize(data)
    super
    @request_id = data["request_id"]
  end
end
```

```ruby
# config/initializers/events.rb
# 画面の表示のような細かい出来事まで書くと、多すぎて読めない。要るものだけにする
names = %w[action_controller.request_completed active_job.completed active_job.discarded active_job.retry_stopped]

Rails.application.config.after_initialize do
  Rails.event.subscribe(JsonEvents.new($stdout)) do |event|
    Rails.env.production? && (names.include?(event[:name]) || event[:name].start_with?("app."))
  end
end
```

- **番号は、いちばん早い所で決める。** `RequestDetails` は、ログインの確認より先に動く。だから、断られたリクエストにも番号が付く
- **列に、番号も入れる。** `serialize` は列に書く形を、`deserialize` は読んだあとを受け持つ。「朝のメールが変だ」という問い合わせから、頼んだリクエストまでさかのぼれる
- **1 行で書く。** `to_json` は、改行を `\n` という 2 文字に変えるので、値の中に改行があっても崩れない

ふつうのログと二重になるので、本番では `RAILS_LOG_LEVEL` を `warn` にします。

### 51-4 の解答

```ruby
# db/migrate/20261221100000_create_error_groups.rb
class CreateErrorGroups < ActiveRecord::Migration[8.1]
  def change
    create_table :error_groups do |t|
      t.string :fingerprint, null: false, index: { unique: true }
      t.string :error_class, null: false
      t.string :place
      t.text :message
      t.jsonb :context, null: false, default: {}
      t.integer :occurrences, null: false, default: 0
      t.datetime :resolved_at
      t.timestamps
    end
  end
end
```

```ruby
# app/models/error_group.rb
# 同じ所で起きた、同じ種類のエラーを、1 行にまとめる
class ErrorGroup < ApplicationRecord
  # はじめてのときと、桁が増えたときだけ知らせる
  LOUD = [1, 10, 100, 1_000].freeze

  def self.count_up(error, context)
    place = Rails.backtrace_cleaner.clean(error.backtrace.to_a).first
    # 行の番号は、コードを 1 行足しただけで変わる。まとめるときは使わない
    fingerprint = Digest::SHA256.hexdigest("#{error.class}|#{place&.sub(/:\d+/, "")}")
    group = create_or_find_by!(fingerprint: fingerprint) { |new| new.error_class = error.class.name }
    group.count_up(place: place, message: error.message.truncate(500), context: context)
    group
  end

  # 直した印のあとに起きたら、1 から数え直す。だから、また知らせる
  def count_up(**details)
    with_lock do
      count = resolved_at? ? 1 : occurrences + 1
      update!(occurrences: count, resolved_at: nil, **details)
    end
  end

  def loud? = LOUD.include?(occurrences)
end
```

```ruby
# lib/error_inbox.rb
# Rails.error に届いたエラーを、まとめて、必要なときだけ知らせる
class ErrorInbox
  def initialize(groups: nil) = @groups = groups

  def report(error, handled:, severity:, context:, source: nil)
    return if severity == :info

    group = (@groups || ErrorGroup).count_up(error, details(context).merge(handled: handled, source: source))
    ErrorsMailer.alert(group).deliver_later if group.loud?
  rescue StandardError => trouble
    # 見張り番が転んで、本体まで倒してはいけない
    Rails.logger.error("ErrorInbox: #{trouble.class}: #{trouble.message}")
  end

  private

  # 文字と数字だけを残し、秘密の値は隠す
  def details(context)
    values = context.merge(Rails.event.context).select { |_, value| value.is_a?(String) || value.is_a?(Numeric) }
    ActiveSupport::ParameterFilter.new(Rails.application.config.filter_parameters).filter(values)
  end
end
```

```ruby
# app/mailers/errors_mailer.rb
class ErrorsMailer < ApplicationMailer
  def alert(group)
    @group = group
    mail to: ENV.fetch("ALERT_TO", "alert@example.com"),
         subject: "[エラー #{group.occurrences} 回目] #{group.error_class} #{group.place}"
  end
end
```

```ruby
# config/initializers/errors.rb
Rails.application.config.after_initialize { Rails.error.subscribe(ErrorInbox.new) }
```

- **まとめる目印に、文を使わない。** 「番号 5 がない」「番号 6 がない」が、別のものになってしまう
- **行の番号も使わない。** 上に 1 行足しただけで、同じエラーが「新しいエラー」として、また鳴る
- **自分のデータベースに書くのは、練習だから。** データベースが止まったときに、いちばん知りたいエラーが、いちばん届かない。本物のサービスは、外にある

### 51-5 の解答

```ruby
# lib/metrics.rb
# 数を数えるだけの係。Prometheus という道具が読める形で見せる
class Metrics
  # 「この秒数以下」で数える。目標の 0.3 秒の近くを、細かくしておく
  BOUNDS = [0.05, 0.1, 0.2, 0.3, 0.5, 1, 2.5, 5].freeze

  # このプロセスの数。Puma が 2 つなら、それぞれが別に数える
  def self.app = @app ||= new

  def initialize
    @lock = Mutex.new
    @statuses = Hash.new(0)
    @buckets = BOUNDS.to_h { |bound| [bound, 0] }
    @sum = 0.0
    @gauges = {}
  end

  # Rails.event から届く
  def emit(event)
    observe(status: event.dig(:payload, :status), seconds: event.dig(:payload, :duration_ms).to_f / 1000)
  end

  def observe(status:, seconds:)
    @lock.synchronize do
      @statuses["#{status.to_i / 100}xx"] += 1
      @sum += seconds
      # 0.2 秒なら、0.2 以下、0.3 以下…の全部に足す
      BOUNDS.each { |bound| @buckets[bound] += 1 if seconds <= bound }
    end
  end

  # 聞かれたときに調べる数
  def gauge(name, &) = @gauges[name] = Proc.new(&)

  def count = @statuses.values.sum

  # 本当の値は分からない。「この秒数以下に入っている」とだけ言える
  def percentile(percent)
    needed = count * percent / 100.0
    @buckets.find { |_, reached| reached >= needed }&.first || Float::INFINITY
  end

  def to_s = @lock.synchronize { "#{(statuses + durations + gauges).join("\n")}\n" }

  private

  def statuses
    ["# TYPE http_requests_total counter"] +
      @statuses.sort.map { |status, number| "http_requests_total{status=\"#{status}\"} #{number}" }
  end

  def durations
    name = "http_request_duration_seconds"
    ["# TYPE #{name} histogram"] +
      [*@buckets, ["+Inf", count]].map { |bound, number| "#{name}_bucket{le=\"#{bound}\"} #{number}" } +
      ["#{name}_sum #{@sum.round(3)}", "#{name}_count #{count}"]
  end

  def gauges
    @gauges.flat_map do |name, block|
      ["# TYPE #{name} gauge", "#{name} #{block.call.to_f.round(1)}"]
    rescue StandardError => error
      Rails.error.report(error, handled: true)
      []
    end
  end
end
```

```ruby
# app/controllers/metrics_controller.rb
class MetricsController < ActionController::API
  # 数字は、攻める側にも役に立つ。合言葉を知っている見張りにだけ見せる
  def show
    given = request.authorization.to_s.delete_prefix("Bearer ")
    secret = ENV["METRICS_TOKEN"].to_s
    return head(:not_found) if secret.empty? || !ActiveSupport::SecurityUtils.secure_compare(given, secret)

    render plain: Metrics.app.to_s
  end
end
```

```ruby
# config/initializers/metrics.rb
Rails.application.config.after_initialize do
  Rails.event.subscribe(Metrics.app) { |event| event[:name] == "action_controller.request_completed" }
  Metrics.app.gauge("jobs_oldest_seconds") { Time.current - (QueuedJob.minimum(:created_at) || Time.current) }
end
```

全部の時間を覚えておく代わりに、「0.3 秒以下が何件」と、入れ物ごとの数だけを持ちます。何億件来ても、大きさは変わりません。そのかわり、p95 は「0.3 秒以下のどこか」としか言えません。だから、**目標の近くに、入れ物の境目を置きます。**

利用者の番号や URL を、名前に付けたくなります。付けると、人の数だけ行が増え、見張る側が先に倒れます。1 人ずつのことは、ログに聞きます。

`config/initializers/metrics.rb` の `QueuedJob` は、演習 45-6 の列です。Solid Queue なら、`SolidQueue::ReadyExecution.minimum(:created_at)` に替えます。

落ちたのは、第 37 章の「ログインせずに開けるページは、これだけ」です。`/metrics` が増えたからです。合言葉がなければ 404 になることを確かめてから、一覧に足します。このテストが止めてくれたのは、第 45 章に続いて 2 回目です。

### 51-6 の解答例

1. 13:36:09 ごろから、ログインが終わらない。13:36:21 を最後に、**全部の人が、どの画面も開けない**
2. **入口とアプリのあいだの、行列の中**。順番が来てからは、35 ミリ秒で終わっている。アプリの記録だけを見ていると、「速いのに」と首をかしげることになる
3. ログインの処理が、外の API を 45 秒待っていた。SQL は 4 ミリ秒なので、残りは待ち時間。6 秒おきに 3 人がログインし、3 本のスレッドが全部ふさがった。4 人目からは、何のリクエストでも、空くまで待つ
4. **前の版に戻す。** 直前に変えたものが、ほかにない。「1 分間は大丈夫だった」は、無罪の証拠にならない。外の API が遅くなったのは、出したあとだった。原因が分かっていなくても、戻してよい
5. 中では、成功している。アプリは 45 秒後に 302 を返したが、入口は 30 秒であきらめていた。<strong>504 は「失敗した」ではなく、「結果が分からない」</strong>です。支払いのような操作なら、もう一度押した人から、2 回取ってしまう。だから、冪等キーが要る（第 36 章）

```markdown
# 振り返り：外の API が遅くなり、全部の画面が 2 分間開けなかった

- 日時：12 月 29 日 13:36〜13:38
- 影響：全部の利用者が、2 分 19 秒のあいだ、画面を開けないか、長く待たされた
- 気づいたきっかけ：外からの `/up` の見張り

## 時刻と出来事

- 13:35:08　ログインのときに外の API を呼ぶ版を出した
- 13:36:08　外の API が、45 秒かかるようになった
- 13:36:21　3 本のスレッドが、全部ふさがった
- 13:38:38　前の版に戻しはじめた
- 13:38:42　画面が、70 ミリ秒で開くようになった

## なぜ起きたか

- 外の API が遅くなった。これは、いつか必ず起きる
- 待つ時間に、上限を付けていなかった。初期値の 60 秒に任せていた
- ログインという、誰もが通る道の途中で、答えを待っていた
- レビューのときに、「相手が遅かったら」と聞く決まりがなかった

## うまくいったこと・運がよかったこと

- 前の版のコンテナが残っていて、2 秒で戻せた
- 出したばかりだったので、何を戻せばよいか、迷わなかった

## これからすること

| すること | 種類 | 担当 | 期限 |
| --- | --- | --- | --- |
| 外への通信に、2 秒の上限を付ける。なければテストが落ちるようにする | 防ぐ | A | 1/6 |
| 漏れたパスワードの確認は、ログインのあとに、ジョブでする | 防ぐ | A | 1/9 |
| 「入口の時間 − アプリの時間」をグラフにし、1 秒を超えたら知らせる | 早く気づく | B | 1/9 |
| 外の API を使う機能には、機能フラグを付ける | 早く直す | B | 1/16 |
```

「レビューで気をつける」と書かずに、**テストが落ちるようにする**と書いた所が大切です。人は忘れますが、テストは忘れません。

第 37 章の `BreachedPassword` は、はじめから 2 秒の上限を付け、相手が止まっていても登録を止めない作りでした。1 行の違いです。

## 補講：写真を預かる

### 補-1 の解答

1. **フォームで十分。** 小さく、1 枚だけ。受け取ったサーバーが、置き場へ移す
2. **直接。** しかも、分けて送る。S3 には、大きなものを何個かに切って送り、切れた所から続ける仕組み（マルチパートアップロード）がある
3. **直接。** ブラウザから別のオリジンへ送るので、置き場の側に CORS の許しが要る（第 33 章）。1 枚ごとに許可証を渡せば、失敗した 1 枚だけを送り直せる。PDF は、写真とは別の確かめ方をする
4. **ファイルではない。** 文字を 1 つ、JSON で送る

### 補-2 の解答

1. **見てよいタスクかを、確かめていない。** 番号を変えれば、ほかの人のタスクに付けられる（第 39 章）
2. **送られてきた名前を使っている。** `../../config/routes.rb` と送られると、アプリを書き換えられる。同じ名前なら、ほかの人の写真を上書きする
3. **種類を見ていない。** HTML や SVG を `public/` に置くと、自分のサイトの上で、他人のスクリプトが動く
4. **大きさの上限がない。** 全部をメモリーに広げるので、数人で止められる
5. **アプリのディスクに置いている。** 2 台目のサーバーからは見えず、コンテナを入れ替えると消える
6. **URL を知っていれば、誰でも、いつまでも見られる。** 退会しても、プロジェクトから外れても、見え続ける
7. **撮った場所が、そのまま配られる**
8. **失敗を見ていない。** `create` が失敗しても、成功と返る

### 補-3 の解答

```ruby
# photo/upload_ticket.rb
require "json"
require "openssl"
require "uri"

# 「この場所に、この種類の、この大きさのものを、この時刻まで」と書いた許可証
class UploadTicket
  LIFETIME = 5 * 60

  def initialize(secret:, base:)
    @secret = secret
    @base = base
  end

  # 渡す側（アプリのサーバー）
  def issue(key, type:, size:, now: Time.now)
    expires = now.to_i + LIFETIME
    query = { expires: expires, signature: sign("PUT", key, type, size, expires) }
    "#{@base}/#{key}?#{URI.encode_www_form(query)}"
  end

  # 受け取る側（置き場）。よければ、置く場所を返す
  def verify(method, url, type:, size:, now: Time.now)
    uri = URI(url)
    key = uri.path.delete_prefix("/")
    query = URI.decode_www_form(uri.query.to_s).to_h
    expires = query["expires"].to_i
    return if now.to_i > expires

    key if OpenSSL.secure_compare(sign(method, key, type, size, expires), query["signature"].to_s)
  end

  private

  # 配列のまま JSON にするので、項目の境目がはっきりする
  def sign(*items) = OpenSSL::HMAC.hexdigest("SHA256", @secret, JSON.generate(items))
end
```

- **比べるのは `secure_compare`。** `==` だと、何文字目まで合っていたかが、かかる時間に出る
- **項目を、ただつなげない。** `items.join` で署名すると、最後のテストが落ちる。種類の頭の 1 文字を、名前の終わりへ移した URL が、同じ署名で通ってしまう
- 本物の S3 の署名は、日付や地域からも鍵を作るので、もう少し長い。考え方は同じ

### 補-4 の解答

```ruby
# photo/image_probe.rb
# 先頭の数十バイトだけで、画像の種類と大きさを知る
class ImageProbe
  Result = Data.define(:type, :width, :height) do
    def deconstruct = to_h.values
  end

  # 大きさが書いてある区切り。C4、C8、CC は、別の用途
  SIZE_MARKERS = [*0xC0..0xCF].freeze - [0xC4, 0xC8, 0xCC]

  def self.call(bytes) = new(bytes.b).call

  def initialize(bytes) = @bytes = bytes

  def call
    case @bytes
    when /\A\x89PNG\r\n\x1A\n.{4}IHDR/mn then result("image/png", @bytes.unpack("@16 N2"))
    when /\AGIF8[79]a/n then result("image/gif", @bytes.unpack("@6 v2"))
    when /\A\xFF\xD8/n then result("image/jpeg", jpeg_size)
    end
  end

  private

  def result(type, size)
    Result.new(type, *size) if size&.all?
  end

  # 区切りは「FF、種類、長さ、中身」の順。長さの分だけ飛ばして、次へ進む
  def jpeg_size
    at = 2
    while (mark, kind, length = @bytes.byteslice(at, 4)&.unpack("CCn")) && mark == 0xFF && length
      return @bytes.byteslice(at + 5, 4).to_s.unpack("n2").reverse if SIZE_MARKERS.include?(kind)

      at += 2 + length
    end
  end
end
```

JPEG の中で、大きさの印をただ探すと、`Exif` に入っている見本の写真のほうを先に見つけます。長さの分だけ飛ばしながら、区切りをたどってください。

先頭が正しくても、残りが正しいとは限りません。これは、早く断るためのものです。配る前には、やはり作り直します。

### 補-5 の解答

```ruby
# photo/jpeg_cleaner.rb
# JPEG から、撮った場所や機種を消す。画像そのものには触れないので、画質は変わらない
class JpegCleaner
  class Broken < StandardError; end

  START = "\xFF\xD8".b
  FINISH = "\xFF\xD9".b
  # 見え方を決めるので、残すもの
  NEEDED = ["JFIF\0", "ICC_PROFILE\0", "Adobe"].freeze

  def self.call(bytes) = new(bytes.b).call

  def initialize(bytes)
    @bytes = bytes
    @at = 0
  end

  def call
    raise Broken, "JPEG ではない" unless take(2) == START

    parts = [START]
    until (kind = marker) == 0xD9
      data = clean(kind, take(length))
      parts << segment(kind, data) if data
      parts << scan if kind == 0xDA
    end
    [*parts, FINISH].join
  end

  private

  def take(size)
    part = @bytes.byteslice(@at, size) if size >= 0
    raise Broken, "途中で切れている" if part.nil? || part.bytesize < size

    @at += size
    part
  end

  def marker
    mark, kind = take(2).unpack("C2")
    raise Broken, "区切りがない" unless mark == 0xFF

    kind
  end

  def length = take(2).unpack1("n") - 2
  def segment(kind, data) = [0xFF, kind, data.bytesize + 2].pack("CCn") + data

  # 画像の本体。次の区切りの手前まで。FF 00 と FF D0〜D7 は、本体の一部
  def scan
    finish = @bytes.index(/\xFF[^\x00\xD0-\xD7]/n, @at) or raise Broken, "終わりがない"
    take(finish - @at)
  end

  # 残すなら中身を、捨てるなら nil を返す
  def clean(kind, data)
    case kind
    when 0xE1 then orientation_only(data)
    when 0xE0..0xEF then data if NEEDED.any? { |name| data.start_with?(name) }
    when 0xFE then nil
    else data
    end
  end

  # Exif の中から、向きだけを取り出して、作り直す
  def orientation_only(exif)
    return unless exif.start_with?("Exif\0\0")

    turn = orientation(exif.byteslice(6..))
    "Exif\0\0MM\0*".b + [8, 1, 0x112, 3, 1, turn, 0, 0].pack("Nn3Nn2N") if (2..8).cover?(turn)
  end

  # 1 項目は 12 バイトで、番号、型、数、値の順に並ぶ
  def orientation(tiff)
    short, long = tiff.start_with?("II") ? %w[v V] : %w[n N]
    table = tiff.byteslice(tiff.byteslice(4, 4).unpack1(long).to_i..).to_s
    entries = table.byteslice(2..).to_s.scan(/.{12}/mn).first(table.unpack1(short).to_i)
    entries.find { |entry| entry.unpack1(short) == 0x112 }&.unpack1("@8 #{short}")
  end
end
```

- **「消すもの」ではなく、「残すもの」を決める。** 場所は、Exif のほかに、XMP や、機種ごとのメモにも入る。知らない区切りは、捨てる
- **向きだけは残す。** iPhone は、寝かせたままの画像と「右に 90 度回して見せる」という印を、別々に記録する。全部消すと、写真が横に倒れる
- **色の決まりも残す。** `ICC_PROFILE` を消すと、iPhone の鮮やかな色が、くすんで見える
- **終わりの印で切る。** うしろに別の写真が続く形式がある。そちらの Exif にも、場所が入っている

4.3 MB の写真を通すと、0.01 秒で、166 バイトだけ小さくなりました。画像の部分は、1 ドットも変わっていません。

## 第 52 章：卒業制作の見本

題材は「貸し借り帳」です。正解ではなく、**どれくらいの細かさで書けばよいか**の見本として見てください。

### 要件の 1 枚

**誰の、どんな困りごとか。** 友だちに本をよく貸す田中さん。誰に何を貸したかを、いつも忘れる。思い出しても、「返して」とは言いにくい。3 冊が行方不明になっている。

**何が変わるか。** 貸すときに 10 秒で残せる。返す日が近づくと、田中さんではなく、帳面のほうから、やんわり知らせてくれる。

**はじめの版でできること**

1. 品物を登録し、「誰に、いつまで」を付けて貸す
2. いま貸しているものを、返す日の順に見る。「返ってきた」を押す
3. 返す日の前の日の朝に、借りた人へメールが届く

**しないこと。** 写真、コメント、友だちの検索、貸し出しの予約、延長のお願い、iOS アプリ。どれも、3 人が 1 か月使ってから考える。

**うまくいったと言える数字。** 公開から 4 週間後に、3 人が、それぞれ 3 つ以上貸している。返す日までに戻った割合が、半分より多い。

**心配ごと。** 借りた人は、利用者ではないかもしれない。その人のメールアドレスを、本人に断らずに預かってよいのか。

→ 預からないことにした。貸した人が、知らせのリンクを自分で送る。借りた人が登録したときだけ、メールを送る。

### 表

```sql
CREATE TABLE items (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_id bigint NOT NULL REFERENCES users ON DELETE CASCADE,
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 100),
  isbn text
);
CREATE TABLE loans (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  item_id bigint NOT NULL REFERENCES items ON DELETE CASCADE,
  borrower_id bigint REFERENCES users ON DELETE SET NULL,
  borrower_name text NOT NULL,
  lent_on date NOT NULL,
  due_on date NOT NULL CHECK (due_on >= lent_on),
  returned_on date CHECK (returned_on >= lent_on)
);
-- 1 つの品物を、同時に 2 人へは貸せない
CREATE UNIQUE INDEX one_loan_at_a_time ON loans (item_id) WHERE returned_on IS NULL;
-- 同じ貸し借りについて、同じ日に 2 通は送らない
CREATE TABLE reminders (
  loan_id bigint NOT NULL REFERENCES loans ON DELETE CASCADE,
  sent_for date NOT NULL,
  PRIMARY KEY (loan_id, sent_for)
);
```

「いま貸しているか」という列は、作っていません。`returned_on` が空なら、貸しています。同じことを 2 か所に書くと、いつか食い違います（第 20 章）。

### 権限の表

|  | 持ち主 | 借りた人 | ほかの利用者 | ログインしていない人 |
| --- | --- | --- | --- | --- |
| 品物を足す、直す、消す | できる |  |  |  |
| 貸した記録を見る | できる | 自分が借りた分だけ |  |  |
| 「返ってきた」を押す | できる |  |  |  |
| 知らせのリンクを開く | できる | できる | できる | その 1 件の、題名と返す日だけ |

最後の行で、手が止まりました。リンクを知っている人には、見えてしまいます。だから、リンクに出すのは題名と日付だけにし、貸した人の名字も出さず、返ってきたら開けなくします。

### 外との約束

| 相手 | 遅いとき、止まったとき |
| --- | --- |
| 本の番号から題名を調べる API | 2 秒であきらめ、「手で書いてください」と出す。保存は止めない |
| メールを送るサービス | ジョブがやり直す。1 日たっても送れなければ、受け箱に入り、人が見る |
| Google のログイン | 使えないあいだ、新しいログインはできない。もう入っている人は、そのまま使える |

### 決めたことの記録

**1. ログインは、Google だけにする。** 迷ったのは、パスワードも用意するか。決めたのは、Google だけ。パスワードを預からなければ、漏らすこともなく、再設定の仕組みも要らない。引き受ける弱点は、Google を使わない人が入れないこと。考え直すのは、「使いたいのに入れない」と 2 人に言われたとき。

**2. 知らせは、毎朝のジョブで集める。** 迷ったのは、貸したときに「この日に送る」と予約する形。返す日を変えたり、早く返ってきたりしたときに、予約を消し忘れる。毎朝、その日の表を見て決めれば、いつも正しい。引き受ける弱点は、朝の 9 時に集中すること。考え直すのは、1 日に 1 万通を超えたとき。

**3. 1 つの品物は、同時に 1 人にしか貸せない。** アプリの確認だけでなく、データベースの一意の決まりで守る。2 人が同時に押しても、片方は必ず断られる（第 22 章）。

### 4 週目の終わり

画面は、ログイン、一覧、貸すときの入力の 3 つだけ。色も付いていない。でも、自分のドメインで開き、CI を通り、わざと落とすと 1 分後に電話が鳴る。田中さん本人が、もう 2 冊、登録している。

### 振り返って

うまくいったのは、2 人目の利用者に見せたのが、5 週目だったこと。「借りている側の一覧がほしい」と言われ、作る順番を入れ替えられました。先に全部作っていたら、写真の機能に 1 週間使っていたはずです。

---

[前へ：第52章 卒業制作](ch52-graduation.md) ｜ [目次](../README.md)
