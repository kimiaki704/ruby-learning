# 第 0 章　開発環境と観察ツール

## この章のゴール

- 学習用リポジトリの中で、決まったバージョンの Ruby が動く
- 通信を観察する 5 つの道具が使える状態になっている
- 早見表を見ながら、第 1 部の Ruby コードを読める

### 必要なもの

- Mac。Apple シリコンならビルド済みの Ruby が入ります。Intel Mac ではその場でコンパイルするので、少し時間がかかります。
- [Homebrew](https://brew.sh/) と Git
- 好きなエディタ。VS Code なら拡張機能の「Ruby LSP」を入れると、補完と定義ジャンプが使えます。

### 使うバージョン

| 名前 | バージョン | 公開日 |
| --- | --- | --- |
| [Ruby](https://www.ruby-lang.org/en/news/2026/11/18/ruby-4-0-10-released/) | 4.0.10 | 2026-11-18 |
| [Rails](https://rubyonrails.org/category/releases)（第 5 部から使う） | 8.1.4.1 | 2026-11-04 |

出たばかりの版は、周りのライブラリが追いついていないことがあります。この教材では、公開から 2 週間以上たった版を選び、最後の桁まで固定して使います。

## Ruby を入れる

Ruby は、バージョン管理ツールの [mise](https://mise.jdx.dev/lang/ruby.html) で入れます。プロジェクトごとに版を切り替える道具で、Flutter の FVM と同じ役割です。macOS に最初から入っている `/usr/bin/ruby` は古いので使いません。

### 1. mise を入れる

```bash
brew install mise
echo 'eval "$(mise activate zsh)"' >> "${ZDOTDIR:-$HOME}/.zshrc"
```

新しいターミナルを開き、`mise doctor` で問題が報告されないことを確かめます。

### 2. 学習用リポジトリを作り、Ruby を固定する

```bash
mkdir -p ~/src/ruby-learning
cd ~/src/ruby-learning
git init

mise use ruby@4.0.10
mise lock
ruby -v
```

`ruby 4.0.10` で始まる行が出れば成功です。`mise use` は `mise.toml` に版を書き、`mise lock` は実際に入れるファイルの URL とチェックサムを `mise.lock` に記録します。Xcode の `Package.resolved` と同じく、どちらもコミットします。

### 3. 最初のコミットをする

```bash
printf '%s\n' '*.key.pem' '.DS_Store' '.env*' '*.tar' \
  '/memo/notes.json*' '/taskapp/' > .gitignore
git add .
git commit -m "学習環境を用意する"
```

`*.key.pem` は、第 6 章で作る秘密鍵のファイルです。後ろの 4 つも、あとの章でできます。順に、秘密の値、コンテナのイメージ、メモ帳に書いた中身、別のリポジトリに分ける Rails アプリです。どれもコミットしないので、先に除外しておきます。

### ディレクトリの決まり

```text
ruby-learning/
├── mise.toml
├── mise.lock
├── .gitignore
├── ch00/            ← 章ごとにディレクトリを作る
│   ├── greet.rb
│   └── notes.md     ← 「説明する」課題の答えやメモ
├── ch01/
│   ⋮
└── final/           ← 総合演習
```

この教材のコマンドは、すべて `ruby-learning` の直下で実行します。たとえば `ruby ch03/echo_server.rb` のように書きます。

## 通信を観察する道具

仕組みの説明を読んだら、必ず実物を見て確かめます。次の 5 つは macOS に最初から入っています。

| 道具 | 見えるもの | 主に使う章 |
| --- | --- | --- |
| `curl` | HTTP のリクエストとレスポンス、かかった時間 | 1、5、7 |
| `nc` | TCP の上を流れる生の文字列 | 3、5 |
| `lsof` | どのプロセスが、どのポートを使っているか | 3 |
| `dig` | DNS への問い合わせと答え | 4 |
| `openssl` | TLS の接続と、証明書の中身 | 6 |

次のコマンドで、それぞれが動くことを確かめます。

```bash
curl --version | head -1
nc -h 2>&1 | head -1
lsof -v 2>&1 | head -2
dig -v
openssl version
```

macOS の `openssl` は、LibreSSL という派生版です。オプションが本家と少し違うので、この教材では両方で動く書き方だけを使います。

### パケットそのものを見る tcpdump（任意）

`tcpdump` は、流れているパケットを 1 つずつ表示します。Proxyman や Charles より下の層が見えますが、管理者権限（`sudo`）が必要です。使うときは、次の 2 つを守ってください。

- 対象は自分の Mac の中の通信（`lo0`）だけにする。他人の通信を記録すると、法律や規則に触れることがあります。
- 会社の Mac では、先に社内ルールを確認する。使えない場合は、`curl -v` と `lsof` で代わりになります。本文には実際の出力例を載せてあります。

### うまくいかないとき

会社のネットワークなどでプロキシが設定されていると、`curl` が自分の Mac への通信までプロキシに送ることがあります。`env | grep -i proxy` で設定を確かめ、`curl --noproxy '*' http://127.0.0.1:8080/` のように付けて避けてください。

## Ruby の文法早見表

第 1 部のコードを読むための最小限です。くわしくは第 2 部で学ぶので、ここでは「Swift のあれだな」と分かれば十分です。

| やりたいこと | Swift | Ruby |
| --- | --- | --- |
| 変数 | `let x = 1`、`var x = 1` | `x = 1`（区別はない） |
| 文字列に値を埋め込む | `"\(name)さん"` | `"#{name}さん"` |
| 辞書 | `["port": 443]` | `{ "port" => 443 }`、`{ port: 443 }` |
| 関数 | `func add(_ a: Int, _ b: Int) -> Int` | `def add(a, b)` … `end` |
| nil かもしれない値 | `user?.name` | `user&.name` |
| 早期リターン | `guard let x else { return }` | `return if x.nil?` |
| クロージャ | `items.map { $0 * 2 }` | `items.map { it * 2 }` |
| エラー処理 | `do { … } catch { … }` | `begin … rescue => error … end` |
| 後始末 | `defer { … }` | `ensure …` |
| 出力 | `print(x)` | `puts x`、中身を調べるときは `p x` |
| 読み込み | `import Foundation` | `require "socket"`、`require_relative "cidr"` |

小さなクラスで、全体の形も見ておきます。

```ruby
# ch00/greet.rb
class Greeter
  attr_reader :name                 # 外から読めるプロパティを作る

  def initialize(name:)             # Swift の init(name:)
    @name = name                    # @ で始まるのがインスタンス変数
  end

  def greet(times: 1)
    times.times.map { |i| "#{i + 1}: こんにちは、#{name}さん" }   # 最後の式が戻り値になる
  end
end

greeter = Greeter.new(name: "山田")
puts greeter.greet(times: 2)
```

`{ |i| … }` の部分をブロックと呼びます。`i` がクロージャの引数です。長いときは `do |i| … end` とも書きます。

### Swift と違って、つまずきやすいところ

- **偽になるのは `nil` と `false` だけ。** `0` も空文字列 `""` も真です。
- **`:port` はシンボル。** 名前として使う軽い値で、文字列の `"port"` とは別物です。`{ port: 443 }` のキーはシンボルになります。
- **`?` や `!` はメソッド名の一部。** `nil?` は真偽を返し、`reject!` は元のオブジェクトを書き換えます。
- **型の宣言がない。** 間違った型を渡しても、実行するまでエラーになりません。だからテストの比重が大きくなります。
- **辞書にないキーは `nil` になる。** なければ困る値は `hash.fetch(:port)` で取り出し、ないときに例外を起こします。

## 演習課題

### 0-1 ★ バージョンが切り替わることを確かめる

`ruby-learning` の中と、ホームディレクトリの両方で `which ruby` と `ruby -v` を実行してください。結果が違う理由を、`ch00/notes.md` に 1〜2 文で書きます。

### 0-2 ★ irb で「真」と「数値」を調べる

`irb` を起動し、次の式の結果を予想してから実行してください。予想が外れたものに印を付けます。

```ruby
0 ? "真" : "偽"
"" ? "真" : "偽"
"12abc".to_i
"abc".to_i
Integer("12abc")
nil.to_a
{ port: 443 }["port"]
```

最後に考えてみてください。利用者が送ってきた文字列を数値に変えるとき、`to_i` と `Integer()` のどちらを使うべきでしょうか。

### 0-3 ★ アクセスログを集計する

次の内容を `ch00/access.log` に保存します。左から、時刻・メソッド・パス・ステータス・処理時間（ミリ秒）です。

```text
09:00:01 GET /todos 200 12
09:00:02 GET /todos/1 200 8
09:00:05 POST /todos 201 31
09:00:09 GET /todos/99 404 5
09:00:12 GET /todos 500 1203
09:00:15 GET /todos 200 10
```

このファイルを読み、次のように出力する `ch00/log_summary.rb` を書いてください。

```text
件数: 6
200: 3
201: 1
404: 1
500: 1
最も遅い: GET /todos 1203ms
```

ヒント：`File.readlines(path, chomp: true)` で行の配列になります。`split(" ")`、`tally`、`max_by` を [Ruby のリファレンス](https://docs.ruby-lang.org/ja/)で調べてみてください。

**使い方のまとめ**

- `"GET /todos 200".split(" ")` → `["GET", "/todos", "200"]`：空白で分ける
- `Integer("200")` → `200`：文字列を数にする
- `["200", "404", "200"].tally` → `{"200" => 2, "404" => 1}`：同じものを数える
- `{ "404" => 1, "200" => 3 }.sort` → `[["200", 3], ["404", 1]]`：キーの小さい順に並べる。`each do |status, count|` のように、組を 2 つの変数で受け取れる
- `[{ ms: 12 }, { ms: 31 }].max_by { |entry| entry[:ms] }` → `{ms: 31}`：ブロックの値が、いちばん大きいもの
- `[12, 31].size` → `2`：個数
- `Entry = Struct.new(:path, :ms)`：項目に名前を付けて持つ、小さなクラスを作る。`entry = Entry.new("/todos", 12)` と作り、`entry.ms` で読む
- `"#{__dir__}/access.log"`：いま書いているファイルと同じフォルダーにある `access.log`

---

[目次](../README.md) ｜ [次へ：第1部 ネットワークと HTTP](../part01/README.md)
