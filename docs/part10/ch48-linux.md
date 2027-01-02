# 第 48 章　Linux とプロセス：サーバーの中を歩く

## この章のゴール

- プロセスがどう終わったかを、終了コードから読み取れる
- `TERM` と `KILL` の違いを説明し、きれいに止まるプログラムを書ける
- 権限の表示を読み、必要なだけの権限に絞れる
- SSH の鍵でサーバーに入り、アプリを動かし続けられる
- 困ったときに、最初に打つ 5 つのコマンドを言える

## iOS の視点

iOS アプリも、1 つのプロセスです。メモリーが足りなくなると、前触れなく落とされます。裏に回ると、数秒のうちに片付けを済ませます。サンドボックスの外には触れません。

サーバーでも、同じことが起きます。違うのは、**片付けの決まりも、触れてよい範囲も、自分で決める**ことです。そして、落ちたアプリを開き直してくれる利用者は、いません。

## 練習用のサーバーを用意する

本番のサーバーは、たいてい Linux です。macOS と似ていますが、アプリを動かし続ける仕組みや、ファイルの場所が違います。Mac の中に、もう 1 台の Linux を作ります。

```bash
mise use lima@2.3.1
limactl start --name=lab --plain --vm-type=vz --network=vzNAT template:ubuntu-26.04
limactl shell lab
```

`--plain` を付けると、Mac のファイルが中から見えるような便利な機能が切れて、本物のサーバーに近くなります。中に入ったら、Ruby を入れます。

```bash
sudo apt update && sudo apt install -y ruby
```

止めるときは `limactl stop lab`、捨てるときは `limactl delete lab` です。**壊しても、すぐ作り直せるサーバー**です。遠慮なく触ってください。

この章では、Mac で打つものに `mac$`、サーバーの中で打つものに `lab$` と付けます。

## プロセスの一生

動いているプログラム 1 つが、1 つのプロセスです。番号（PID）と、親があります。`ps -eo pid,ppid,user,args --forest` で、親子の形が見えます。いちばん上の親は、1 番です。

終わるときは、数字を 1 つ残します。**終了コード**です。シェルでは、直後に `echo $?` と打つと見えます。

| 終了コード | 意味 |
| --- | --- |
| 0 | 無事に終わった |
| 1〜125 | プログラムが、失敗だと言って終わった |
| 126 | ファイルはあるが、実行してよい権限がない |
| 127 | そんなコマンドはない |
| 128 + n | n 番の合図で終わらされた。**137 は KILL、143 は TERM** |

### シグナル：外からの合図

| 合図 | 番号 | 意味 | プログラムが受け取れるか |
| --- | --- | --- | --- |
| `HUP` | 1 | 端末が閉じた。「設定を読み直して」の意味にも使う | はい |
| `INT` | 2 | Ctrl-C | はい |
| `KILL` | 9 | その場で消す | **いいえ** |
| `TERM` | 15 | 「止まってください」。`kill` の初期値。新しい版を出すたびに届く | はい |

`KILL` は、プログラムに知らされません。片付ける暇がないので、最後の手段です。

### 実験：答えている途中で、止める

標準ライブラリだけのサーバーです。

```ruby
# ch48/hello_server.rb
# 標準ライブラリだけの、小さなサーバー
require "socket"

$stdout.sync = true                          # ためずに、すぐ書き出す
name = ENV.fetch("APP_NAME")                 # ないときは、ここで止まる
port = Integer(ENV.fetch("PORT", "8080"))
server = TCPServer.new("127.0.0.1", port)
puts "started pid=#{Process.pid} port=#{port}"

loop do
  Thread.new(server.accept) do |client|
    path = client.gets.to_s.split[1]
    nil until client.gets.to_s.strip.empty?  # ヘッダーを読み飛ばす
    sleep 2 if path == "/slow"
    body = "#{name}: #{path}\n"
    client.write "HTTP/1.1 200 OK\r\nContent-Length: #{body.bytesize}\r\n" \
                 "Connection: close\r\n\r\n#{body}"
    puts "200 #{path}"
  ensure
    client.close
  end
end
```

`/slow` は、2 秒かけて答えます。開いてから 0.5 秒後に、止める合図を送りました。

| 合図 | このサーバー | Puma |
| --- | --- | --- |
| `TERM` | 返事のないまま切れた | **答え終わってから止まった**（1.5 秒後） |
| `KILL` | 返事のないまま切れた | 返事のないまま切れた |

切られた側には、`curl: (52) Empty reply from server` と出ます。iOS アプリなら、`URLError.networkConnectionLost` です。新しい版を出すたびに、誰かがこれを見ることになります。

![TERM なら、窓口を閉め、いまの客に答えてから終わる。KILL だと、途中で切れる](../images/ch48-1.png)

**動かせる図**：[TERM と KILL](https://kimiaki704.github.io/ruby-learning/part10/ch48-linux.html#ch48-term)

Puma は、`TERM` を受けると、まず窓口を閉めます。新しい接続は断り、いまの客に答えてから終わります。自分で書く常駐のプログラムも、同じにします。

待ってもらえる時間には、上限があります。Docker は 10 秒、Kubernetes は 30 秒、systemd は 90 秒が初期値です。過ぎると、`KILL` が届きます。

### Ruby で受け取る

受け取るには `trap` を使います。**中でするのは、印を付けることだけ**にします。

```ruby
stopping = false
trap("TERM") { stopping = true }
```

合図は、どの行の途中にも割り込みます。ロックを持っている最中に、同じロックを取りに行くと、永久に待つことになります。だから Ruby は、`trap` の中でロックを取らせません。ログを書こうとすると、`log writing failed. can't be called from trap context` と断られます。

## 権限：誰が、何をしてよいか

```text
lab$ ls -l /etc/passwd /etc/shadow
-rw-r--r-- 1 root root   1128 Dec 29 03:36 /etc/passwd
-rw-r----- 1 root shadow  600 Dec 29 03:36 /etc/shadow
```

左の 10 文字は、種類が 1 文字と、3 文字ずつの「持ち主」「グループ」「ほかの人」です。`r` は読む、`w` は書く、`x` は実行する。フォルダの `x` は、「中に入れる」です。

数字でも書きます。`r` が 4、`w` が 2、`x` が 1 で、足し算します。`644` は「持ち主は読み書き、ほかは読むだけ」、`600` は「持ち主だけ」です。

- **root は、この決まりを全部飛び越える。** ふだんは普通の利用者で入り、要るときだけ `sudo` を付ける
- **アプリは、root で動かさない。** アプリに穴があっても、できることがアプリの権限で止まる
- **アプリに、自分のコードを書き換えさせない。** 読めれば動く

## 設定は、環境変数で渡す

手元と本番で違うもの、秘密の値は、コードに書かず、外から渡します。環境変数は、親から子へ**写し**で渡ります。あとから書き換えても、動いているプロセスには届きません。変えたら、起動し直します。

コマンドの引数では、秘密を渡しません。別の利用者でも、`ps` で丸見えだからです。環境変数なら、本人と root しか読めません。

```text
lab$ cat /proc/365/environ
cat: /proc/365/environ: Permission denied
```

要る値は、`ENV.fetch("APP_NAME")` で読みます。なければ、起動したときに落ちます。`ENV["APP_NAME"]` だと `nil` のまま動き出し、夜中に、その行を初めて通ったときに落ちます。

## 動かし続ける：systemd

ターミナルを閉じても動き、落ちたら起き上がり、機械を入れ直したら自動で始まる。それを受け持つのが **systemd** です。Ubuntu の 1 番のプロセスは、これです。

```ini
# /etc/systemd/system/hello.service
[Unit]
Description=Hello server

[Service]
User=hello
EnvironmentFile=/etc/hello.env
ExecStart=/usr/bin/ruby /srv/hello/hello_server.rb
Restart=on-failure
RestartSec=2
TimeoutStopSec=30
NoNewPrivileges=true
ProtectSystem=strict

[Install]
WantedBy=multi-user.target
```

| 書いたこと | 意味 |
| --- | --- |
| `User` | 専用の利用者で動かす |
| `EnvironmentFile` | 設定。root だけが読めるファイルに置き、systemd が読んで渡す |
| `Restart`、`RestartSec` | 失敗で終わったら、2 秒後に起こす。`TERM` で静かに止まったときは、起こさない |
| `TimeoutStopSec` | `TERM` のあと 30 秒待ち、まだいれば `KILL` |
| `NoNewPrivileges` | あとから権限を増やせない |
| `ProtectSystem=strict` | ファイルを書き換えられない |

```bash
sudo systemctl daemon-reload        # 書き換えたら、読み直させる
sudo systemctl enable --now hello   # いま始め、次の起動でも始める
```

`KILL` で落としてみました。

```text
03:34:46 systemd: hello.service: Main process exited, code=killed, status=9/KILL
03:34:48 systemd: hello.service: Scheduled restart job, restart counter is at 1.
03:34:48 systemd: Started hello.service - Hello server.
```

ただし、**起こすだけで、直してはくれません。** `APP_NAME` を消すと、2 秒ごとに落ちては起き、いつまでも続きました。気づく仕組みが、別に要ります（第 51 章）。

Rails でも同じです。`bin/rails server` に 1 つ、`bin/jobs` に 1 つ書きます。`SOLID_QUEUE_IN_PUMA` を使えば 1 つで済みますが、片方の不調が、もう片方にも響きます。

## ログ：書くのはアプリ、集めるのは外

アプリは、標準出力に 1 行ずつ書くだけにします。systemd なら journald が、コンテナなら Docker が受け取ります。

```bash
journalctl -u hello -f                      # 流れてくるのを見る
journalctl -u hello --since "10 min ago"    # 10 分前から
journalctl -u hello -g KeyError             # その文字のある行だけ
```

`$stdout.sync = true` を忘れないでください。出す先が画面でないとき、Ruby は、まとめてから書きます。外してみると、1 秒たっても 0 バイトのままでした。そこで `KILL` すると、**いちばん見たい、落ちる直前の行が消えました。**

## SSH：鍵で入る

サーバーには、公開鍵で入ります（第 6 章）。秘密鍵は、Mac から出しません。サーバーに置くのは、`.pub` のほうだけです。

```bash
mac$ ssh-keygen -t ed25519 -f ~/.ssh/lab    # 合言葉も付ける
mac$ cat ~/.ssh/lab.pub                     # サーバーに置くのは、こちら
```

サーバーには `deploy` という利用者を作り、公開鍵を置きます。

```bash
lab$ sudo useradd --create-home --shell /bin/bash deploy
lab$ sudo install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
lab$ echo "ここに lab.pub の 1 行" | sudo tee /home/deploy/.ssh/authorized_keys
```

Mac の `~/.ssh/config` に書いておくと、`ssh lab` だけで入れます。

```text
Host lab
  HostName 192.168.64.5
  User deploy
  IdentityFile ~/.ssh/lab
  IdentitiesOnly yes
```

番号は、サーバーの中で `ip -4 -br addr` と打つと分かります。

- **はじめてつなぐと、指紋を見せて「続けますか」と聞かれる。** サーバーの中で `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` と打ち、同じことを確かめてから `yes`
- **`REMOTE HOST IDENTIFICATION HAS CHANGED!`** と出たら、サーバーを作り直したか、誰かが間に入っている。覚えがなければ、つながない
- **`UNPROTECTED PRIVATE KEY FILE!`** は、秘密鍵を、ほかの人も読める状態。使ってもらえない。`chmod 600` で直す

鍵で入れたら、パスワードでは入れないようにします。

```nginx
# /etc/ssh/sshd_config.d/10-lab.conf
PasswordAuthentication no
PermitRootLogin no
```

`sudo sshd -t` で書き間違いを確かめてから、`sudo systemctl restart ssh` です。**いまの接続は閉じずに、別のターミナルで入れることを確かめます。** 締め出されると、入る道がなくなります。

### 閉じた窓口をのぞく

さきほどのサーバーは、`127.0.0.1` で待っているので、外からはつながりません。データベースも、同じようにします。手元から見たいときは、SSH の中に道を通します。

```text
mac$ ssh -N -L 8081:127.0.0.1:8080 lab    # 開いたままにする
mac$ curl http://localhost:8081/          # 別のターミナルで
hello: /
```

## 困ったときの、最初の 5 つ

| コマンド | 見ること |
| --- | --- |
| `systemctl status 名前` | 動いているか。最後の数行のログ |
| `journalctl -u 名前 -n 50` | 何と言って落ちたか |
| `df -h` | ディスク。100 % だと、書き込みが全部失敗する |
| `free -h` | メモリー。足りなくなると、Linux が大きいプロセスを選んで `KILL` する |
| `ss -tlnp` | 待っている番号。`127.0.0.1` は中だけ、`0.0.0.0` は外にも開いている |

終了コードが 137 なのに、誰も `KILL` していない。そんなときは、メモリー不足を疑います。わざと使い切ってみると、記録が残っていました。

```text
lab$ journalctl -k -g "out of memory"
kernel: Out of memory: Killed process 296 (ruby) total-vm:2322724kB, anon-rss:1843756kB, …
```

## まとめ

- 終わり方は、終了コードに残る。137 は `KILL`、143 は `TERM`
- `TERM` を受けたら、窓口を閉め、いまの仕事を終えてから止まる
- アプリは専用の利用者で動かし、要る権限だけを渡す
- ログは標準出力へ。動かし続けるのも、集めるのも、外の仕組みに任せる
- 入口は SSH の鍵だけ。ほかは、外に開けない

## 演習課題

### 48-1 ★ 権限を読む

利用者 `hello`（グループも `hello`）は、それぞれ何ができますか。

```text
1. -rw-r--r-- 1 root  root  hello_server.rb
2. -rw------- 1 root  root  hello.env
3. -rwxr-x--- 1 root  hello deploy.sh
4. drwxr-x--- 2 hello hello log
```

もう 1 つ。「動かないときは、`chmod -R 777` で直る」という記事を見つけました。何がいけませんか。

### 48-2 ★ 終わり方を読む

何が起きて、次に何を見ますか。

1. 新しい版を出した直後に、終了コード 143
2. 何もしていないのに、終了コード 137。その前の 1 時間、メモリーが増え続けていた
3. 終了コード 1。2 秒ごとに起き直している。ログに `key not found: "APP_NAME" (KeyError)`
4. 終了コード 127
5. ログに `Address already in use - bind(2) for "127.0.0.1" port 8080 (Errno::EADDRINUSE)`

### 48-3 ★★ 設定を、起動のときに確かめる

設定の間違いは、1 つ直すと次が見つかる、を繰り返しがちです。まとめて教える `Settings` を書いてください。

```ruby
# ch48/settings_test.rb
require "minitest/autorun"
require_relative "settings"

class SettingsTest < Minitest::Test
  APP = Settings.define do
    string  :database_url, secret: true
    string  :mail_from
    integer :port, default: 3000
    boolean :force_ssl, default: true
    list    :allowed_hosts, default: []
    string  :log_level, default: "info", only: %w[debug info warn error]
  end
  GOOD = { "DATABASE_URL" => "postgres://db/app", "MAIL_FROM" => "app@example.com" }.freeze

  def load(more = {}) = APP.load(GOOD.merge(more))

  def test_ないものは_決めておいた値になる
    settings = load
    assert_equal "postgres://db/app", settings.database_url
    assert_equal [3000, true, [], "info"],
                 [settings.port, settings.force_ssl, settings.allowed_hosts, settings.log_level]
  end

  def test_文字を_使う形に直す
    settings = load("PORT" => "8080", "FORCE_SSL" => "false", "ALLOWED_HOSTS" => "a.example.com, b.example.com,")
    assert_equal 8080, settings.port
    assert_equal false, settings.force_ssl
    assert_equal %w[a.example.com b.example.com], settings.allowed_hosts
  end

  def test_直す所を_1_度に全部教える
    error = assert_raises(Settings::Invalid) do
      APP.load({ "PORT" => "80a", "MAIL_FROM" => "", "LOG_LEVEL" => "loud" })
    end
    assert_equal <<~TEXT.strip, error.message
      設定に、直す所が 4 つあります
      DATABASE_URL: ありません
      MAIL_FROM: ありません
      PORT: integer として読めません（いまの値: 80a）
      LOG_LEVEL: debug、info、warn、error のどれかにしてください（いまの値: loud）
    TEXT
  end

  def test_つづりを間違えた_true_を_黙って通さない
    error = assert_raises(Settings::Invalid) { load("FORCE_SSL" => "ture") }
    assert_includes error.message, "FORCE_SSL"
  end

  def test_秘密の値は_表示にもエラーにも出ない
    refute_includes load.inspect, "postgres://"
    refute_includes load.to_s, "postgres://"
    assert_includes load.inspect, "port=3000"

    keys = Settings.define { integer :pin, secret: true }
    error = assert_raises(Settings::Invalid) { keys.load({ "PIN" => "hunter2" }) }
    refute_includes error.message, "hunter2"
  end
end
```

**使い方のまとめ**

- `{ a: 1, b: 2 }.each_key.to_a` → `[:a, :b]`：キーだけを順に回す
- `Object.new.instance_eval { … }`：ブロックを、そのオブジェクトの中で動かす。`define` の中で `string :port` と書けるようになる

### 48-4 ★★ きれいに止まるサーバー

本文の `hello_server.rb` を、きれいに止まるように書き直します。`/slow` は、1 秒にします。待つ時間は、環境変数 `GRACE` で受け取ります。

```ruby
# ch48/graceful_server_test.rb
require "minitest/autorun"
require "rbconfig"
require "socket"

class GracefulServerTest < Minitest::Test
  def setup = start(grace: 5)

  def teardown
    Process.kill(:KILL, @pid)
    Process.wait(@pid)
  rescue Errno::ESRCH, Errno::ECHILD
    # もう終わっている
  end

  def test_ふだんは_ふつうに答える
    assert_equal "ok\n", answer(ask("/"))
  end

  def test_客がいなければ_すぐ終わる
    Process.kill(:TERM, @pid)
    status, seconds = wait
    assert_equal 0, status.exitstatus
    assert_operator seconds, :<, 0.5
  end

  def test_答えている途中なら_答えてから終わる
    slow = ask("/slow")
    Process.kill(:TERM, @pid)
    status, seconds = wait
    assert_equal "ok\n", answer(slow)
    assert_equal 0, status.exitstatus
    assert_in_delta 0.7, seconds, 0.4
  end

  def test_止まりはじめたら_新しい接続は断る
    slow = ask("/slow")
    Process.kill(:TERM, @pid)
    sleep 0.2
    assert_raises(Errno::ECONNREFUSED) { ask("/") }
    assert_equal "ok\n", answer(slow)
  end

  def test_待つ時間を過ぎたら_あきらめて_1_で終わる
    teardown
    start(grace: 0.2)
    client = TCPSocket.new("127.0.0.1", @port)  # つないだまま、何も送らない客
    sleep 0.3
    Process.kill(:INT, @pid)
    status, seconds = wait
    assert_equal 1, status.exitstatus
    assert_in_delta 0.2, seconds, 0.3
  ensure
    client&.close
  end

  private

  def start(grace:)
    reader, writer = IO.pipe
    env = { "PORT" => "0", "GRACE" => grace.to_s }
    @pid = Process.spawn(env, RbConfig.ruby, File.join(__dir__, "graceful_server.rb"), out: writer)
    writer.close
    @port = reader.gets[/port=(\d+)/, 1].to_i
  end

  # つないで頼み、サーバーが受け取るまで待つ。返事は、まだ読まない
  def ask(path)
    socket = TCPSocket.new("127.0.0.1", @port)
    socket.write "GET #{path} HTTP/1.1\r\nHost: localhost\r\n\r\n"
    sleep 0.3
    socket
  end

  def answer(socket) = socket.read.split("\r\n\r\n", 2).last

  def wait
    began = Process.clock_gettime(Process::CLOCK_MONOTONIC)
    _, status = Process.wait2(@pid)
    [status, Process.clock_gettime(Process::CLOCK_MONOTONIC) - began]
  end
end
```

`accept` で客を待ったままだと、合図が来ても進めません。`IO.select` と、`trap` の中から書き込める `IO.pipe` を調べてください。

**使い方のまとめ**

```ruby
reader, writer = IO.pipe

# 合図の中では、書くだけにする
trap("TERM") { writer.write_nonblock(".") }

# どちらかが読めるようになるまで眠る
ready, = IO.select([server, reader])
ready.include?(reader)   # true なら、止まれの合図が来た
```

- `IO.pipe`：片方に書いたものを、もう片方から読める、つながった 2 つの口
- `thread.join(3)`：3 秒まで、終わるのを待つ
- `exit 1`：終了コードを決めて終わる

### 48-5 ★★ 練習用のサーバーで、動かし続ける

`hello_server.rb` を、練習用のサーバーで動かし続けてください。次の点検が、全部 ○ になれば合格です。中で `sudo ruby server_check.rb` と打ちます。

```ruby
# ch48/server_check.rb　練習用のサーバーの中で、sudo を付けて動かす
CODE = "/srv/hello/hello_server.rb".freeze
SETTING = "/etc/hello.env".freeze

def run(*command) = IO.popen(command, err: File::NULL, &:read).strip
def main_pid = run("systemctl", "show", "-p", "MainPID", "--value", "hello").to_i
def hello_can?(flag) = system("sudo", "-u", "hello", "test", flag, CODE, err: File::NULL)

def only_root_reads?(path)
  File.exist?(path) && File.owned?(path) && (File.stat(path).mode & 0o777) == 0o600
end

def back_after_kill?
  old = main_pid
  return false if old.zero?

  Process.kill(:KILL, old)
  sleep 5
  main_pid.positive? && main_pid != old
end

def opened_ports
  addresses = run("ss", "-Hltn").lines.map { |line| line.split[3] }
  addresses.grep_v(/\A(127\.|\[::1\])/).map { |address| address[/\d+\z/].to_i }.uniq
end

ssh = run("sshd", "-T").lines.to_h { |line| line.chomp.split(" ", 2) }
checks = {
  "動いている" => run("systemctl", "is-active", "hello") == "active",
  "再起動しても、自動で始まる" => run("systemctl", "is-enabled", "hello") == "enabled",
  "root ではない利用者で動いている" => !["", "root"].include?(run("ps", "-o", "user=", "-p", main_pid.to_s)),
  "設定のファイルは、root だけが読める" => only_root_reads?(SETTING),
  "アプリは、コードを読めるが、書き換えられない" => hello_can?("-r") && !hello_can?("-w"),
  "外に開いているのは、SSH だけ" => opened_ports == [22],
  "パスワードでは入れない" => ssh["passwordauthentication"] == "no",
  "root では入れない" => ssh["permitrootlogin"] == "no",
  "無理やり落としても、5 秒以内に戻る" => back_after_kill?
}
checks.each { |name, ok| puts "#{ok ? "○" : "×"} #{name}" }
exit checks.values.all?
```

ファイルを送るには、`limactl copy ch48/hello_server.rb lab:/tmp/` を使います。設定のファイルは、先に空のまま `600` で作ってから、中身を書きます。

### 48-6 ★★★ 小さな見張り番

systemd の大切な所だけを、Ruby で作ってください。開発のとき、サーバーとワーカーをまとめて動かす道具になります。

```ruby
# ch48/supervisor_test.rb
require "minitest/autorun"
require "timeout"
require_relative "supervisor"

class SupervisorTest < Minitest::Test
  # 起こし直すまでの時間を短くして試す。0.05 秒、0.1 秒、0.2 秒…と、2 倍ずつ延ばす
  def supervise(commands, **)
    @log = StringIO.new
    @supervisor = Supervisor.new(commands, out: @log, wait: 0.05, **)
    @thread = Thread.new { @supervisor.run }
  end

  def teardown = @supervisor&.stop

  def test_出力の頭に_名前が付く
    supervise({ web: "echo hello; sleep 5", job: "echo working >&2; sleep 5" })
    wait_for(/^web \| hello$/, /^job \| working$/)
  end

  def test_落ちたら_間をあけて_起こし直す
    supervise({ web: "echo run; exit 3" }, give_up_after: 4)
    began = now
    assert_equal 1, @thread.value
    # 1 回目のあと 0.05、0.1、0.2 秒待って、4 回動かした
    assert_in_delta 0.35, now - began, 0.25
    assert_equal 4, @log.string.scan("web | run").size
    assert_includes @log.string, "終了コード 3"
  end

  def test_1_つがあきらめたら_ほかも止める
    supervise({ web: "exit 1", job: "trap 'echo bye; exit 0' TERM; echo ready; while :; do sleep 0.02; done" },
              give_up_after: 3)
    assert_equal 1, @thread.value
    assert_match(/^job \| bye$/, @log.string)
  end

  def test_止めると_全員に_TERM_を渡して待つ
    supervise({ web: "trap 'sleep 0.2; echo done; exit 0' TERM; echo ready; while :; do sleep 0.02; done" })
    wait_for(/ready/)
    @supervisor.stop
    assert_equal 0, @thread.value
    assert_match(/^web \| done$/, @log.string)
  end

  def test_TERM_を無視する相手は_待ってから_KILL
    supervise({ web: "trap '' TERM; echo ready; while :; do sleep 0.02; done" }, grace: 0.3)
    wait_for(/ready/)
    began = now
    @supervisor.stop
    assert_equal 0, @thread.value
    assert_in_delta 0.3, now - began, 0.25
    assert_includes @log.string, "KILL"
  end

  private

  def wait_for(*patterns) = Timeout.timeout(3) { sleep 0.01 until patterns.all? { @log.string.match?(it) } }
  def now = Process.clock_gettime(Process::CLOCK_MONOTONIC)
end
```

合格したら、次の `Procfile` を読んで動くようにします。Ctrl-C で、両方がきれいに止まれば完成です。

```text
web: bin/rails server
job: bin/jobs
```

**使い方のまとめ**

- `Process.spawn(command, out: writer, err: writer, pgroup: true)`：コマンドを動かし、出力を `writer` に流す。`pgroup: true` で、孫のプロセスも入る 1 つの組になる
- `Process.kill(:TERM, -pid)`：番号に `-` を付けると、組の全員に合図を送る
- `Process.wait2(pid, Process::WNOHANG)`：終わっていれば、番号と終わり方の組を返す。まだなら `nil`
- `status.exitstatus`、`status.termsig`：終了コード、または合図で止められたときの番号。片方は `nil` になる

---

[前へ：第10部 本番運用と卒業制作](README.md) ｜ [目次](../README.md) ｜ [次へ：第49章 コンテナ](ch49-containers.md)
