# 第 5 章　HTTP：リクエストとレスポンスの文法

## この章のゴール

- 生の HTTP/1.1 のリクエストとレスポンスを読み書きできる
- 状況に合うメソッドとステータスコードを選べる
- 本文の長さの伝え方、Cookie、キャッシュの仕組みを説明できる
- Ruby で最小の HTTP サーバーを書ける

## iOS の視点

`URLRequest` は、この章で学ぶ文字列を組み立てるための入れ物です。すでに知っているプロパティが、HTTP のどこに対応するかを見ておきます。

| Swift | HTTP の中の場所 |
| --- | --- |
| `httpMethod` | リクエスト行の 1 語目 |
| `url` のパスとクエリ | リクエスト行の 2 語目 |
| `url` のホスト | `Host` ヘッダー |
| `allHTTPHeaderFields` | ヘッダー |
| `httpBody` | 本文 |
| `HTTPURLResponse.statusCode` | レスポンスの 1 行目の数字 |

## メッセージの形

HTTP/1.1 のメッセージは、ターミナルでそのまま読める文字列です。TODO を 1 件作るリクエストは、次の形になります。

```http
POST /todos HTTP/1.1
Host: api.example.com
Content-Type: application/json
Content-Length: 27

{"title":"牛乳を買う"}
```

- 1 行目（リクエスト行）は、メソッド・対象・バージョン
- 2 行目から空行までが、ヘッダー
- 空行のあとが、本文

レスポンスも同じ構造です。違うのは 1 行目だけです。

```http
HTTP/1.1 201 Created
Location: /todos/1
Content-Type: application/json; charset=utf-8
Content-Length: 47

{"id":1,"title":"牛乳を買う","done":false}
```

行の終わりは、CR と LF の 2 文字（`\r\n`）です。

ここで第 3 章を思い出してください。TCP には区切りがありません。だから受け取る側は、空行までを読み、`Content-Length` を確かめ、本文をちょうどそのバイト数だけ読みます。HTTP の文法は、バイトストリームを区切るための決まりでもあるのです。

**動かせる図**：[HTTP の形](https://kimiaki704.github.io/ruby-learning/part01/ch05-http.html#ch05-message)

### やってみよう：HTTP を手で送る

```bash
printf 'GET / HTTP/1.1\r\nHost: example.com\r\nConnection: close\r\n\r\n' | nc example.com 80
```

HTML とヘッダーが返ってきます。`Connection: close` は、返し終えたら切断してほしいという意味です。`curl` も `URLSession` も、内側ではこれと同じ文字列を送っています。

### URL の各部分の行き先

`https://api.example.com/todos?page=2#detail` を例にします。

| 部分 | 例 | 使われる場所 |
| --- | --- | --- |
| スキーム | `https` | TLS を使うかどうか |
| ホスト | `api.example.com` | DNS で引く名前、`Host` ヘッダー |
| ポート | 省略時は 443（http なら 80） | TCP の接続先 |
| パス | `/todos` | リクエスト行 |
| クエリ | `page=2` | リクエスト行 |
| フラグメント | `detail` | サーバーには送られない |

URL はアクセスログや履歴に残ります。パスワードやトークンを、クエリに入れてはいけません。

## メソッド：何をしてほしいか

| メソッド | 意味 | 安全 | 冪等 |
| --- | --- | --- | --- |
| GET | 取得する | はい | はい |
| HEAD | 本文なしで取得する | はい | はい |
| POST | 送った内容を処理させる。作成など | いいえ | いいえ |
| PUT | 丸ごと置き換える | いいえ | はい |
| PATCH | 一部を変える | いいえ | 保証されない |
| DELETE | 削除する | いいえ | はい |

「安全」は、サーバーの状態を変えないという意味です。「冪等」は、同じリクエストを何回送っても、結果が 1 回のときと変わらないという意味です。

冪等かどうかは、通信が途中で切れたときに効いてきます。レスポンスが届かなかった場合、処理が終わったのかどうか、アプリには分かりません。冪等なら安心してもう一度送れますが、注文の POST を送り直すと二重注文になります。

`URLSession` もこの区別を使います。冪等なリクエストは、接続が切れたときに自動で送り直すことがあり、POST は送り直しません（[Apple の技術 Q&A](https://developer.apple.com/library/archive/qa/qa1941/_index.html)）。GET でデータを変更する API を作ると、知らないうちに 2 回実行されかねません。

POST を安全に送り直したいときは、アプリが操作ごとに重複しない ID を作って送ります。サーバーは、同じ ID の 2 回目を処理せず、前回の結果を返します。第 22 章と第 36 章で実装します。

2026 年 6 月には、本文を付けられる安全なメソッドとして QUERY が標準に加わりました（[RFC 10008](https://www.rfc-editor.org/info/rfc10008/)）。対応が広がるのはこれからなので、この教材では使いません。

## ステータスコード：どうなったか

先頭の数字が、大きな分類です。2xx は成功、3xx は別の場所や変化なし、4xx は送った側の問題、5xx はサーバー側の問題を表します。

| コード | 意味 | 使う場面 |
| --- | --- | --- |
| 200 OK | 成功 | 取得や更新 |
| 201 Created | 作成した | `Location` で新しい場所を知らせる |
| 204 No Content | 成功。返す本文はない | 削除 |
| 301、308 | ずっと別の場所に移った | URL の変更。308 はメソッドも保つ |
| 302、303、307 | いまだけ別の場所へ | フォーム送信後の画面移動 |
| 304 Not Modified | 前回から変わっていない | キャッシュの再利用 |
| 400 Bad Request | 形が壊れている | JSON として読めない |
| 401 Unauthorized | 誰だか分からない | 未ログイン、トークンの期限切れ |
| 403 Forbidden | 誰だか分かるが、許可しない | 権限がない |
| 404 Not Found | 見つからない | 存在しない ID |
| 405 Method Not Allowed | そのメソッドは使えない | 使えるものを `Allow` ヘッダーで示す |
| 409 Conflict | いまの状態とぶつかる | 同時に更新した |
| 422 Unprocessable Content | 形は正しいが、内容が受け入れられない | 入力チェックのエラー |
| 429 Too Many Requests | 送りすぎ | 回数制限 |
| 500 Internal Server Error | サーバーの中で失敗した | 予想外の例外 |
| 502、503、504 | 中継や過負荷の問題 | 第 7 章で扱う |

4xx と 5xx の違いは、アプリの次の行動を決めます。4xx は、同じものを送り直しても結果は変わりません。入力を直してもらうか、ログイン画面に戻します。5xx と 429 は、時間をおいて送り直すと成功するかもしれません。

## よく使うヘッダー

ヘッダーは「名前: 値」の形で、名前の大文字と小文字は区別しません。

| ヘッダー | 付ける側 | 意味 |
| --- | --- | --- |
| `Host` | リクエスト | どのサイト宛てか。HTTP/1.1 では必須 |
| `Content-Type` | 両方 | 本文の形式 |
| `Accept` | リクエスト | 受け取りたい形式 |
| `Authorization` | リクエスト | 認証の情報。`Bearer トークン` など |
| `User-Agent` | リクエスト | クライアントの種類 |
| `Location` | レスポンス | 移動先、作成した場所 |
| `Retry-After` | レスポンス | 何秒後に試してほしいか |

`Host` のおかげで、1 つの IP アドレスを共有しながら、たくさんのサイトを動かせます。

## 本文の長さを伝える 3 つの方法

**1. `Content-Length`。** 長さが先に分かっているときに使います。文字数ではなくバイト数です。`{"message":"ようこそ"}` は 18 文字ですが、UTF-8 では 26 バイトです。Ruby なら `length` ではなく `bytesize` を使います。

**2. `Transfer-Encoding: chunked`。** 作りながら送るときに使います。かたまりごとに長さ（16 進数）を付け、長さ 0 で終わりを知らせます。次の例は `Hello, World` です。

```text
5
Hello
7
, World
0

```

**3. 接続を閉じる。** 切断されたところが終わりです。最後まで届いたのか、途中で切れたのかを区別できないのが弱点です。

## 本文の形式

| `Content-Type` | 本文の形 | 使う場面 |
| --- | --- | --- |
| `application/json` | `{"title":"milk"}` | API |
| `application/x-www-form-urlencoded` | `title=milk&done=0` | HTML のフォーム |
| `multipart/form-data` | 境界の文字列で区切って並べる | ファイルのアップロード |

送った形式と `Content-Type` が食い違うと、サーバーは本文を読めません。400 や 415（対応していない形式）が返ってきたら、最初に確かめる場所です。

## Cookie：HTTP は前回を覚えていない

HTTP のリクエストは、1 回ごとに独立しています。ログイン状態を続けるには、毎回「自分は誰か」を示す必要があります。アプリでは `Authorization` ヘッダーのトークン、Web では Cookie がよく使われます。

Cookie は、サーバーが `Set-Cookie` で渡した値を、ブラウザが次回から `Cookie` で送り返す仕組みです。訪問回数を数えるサーバーで確かめます。

```ruby
# ch05/cookie_server.rb
require "socket"

server = TCPServer.new("127.0.0.1", 8080)
puts "http://127.0.0.1:8080 で待ち受け中"

loop do
  socket = server.accept
  count = 0
  while (line = socket.gets(chomp: true)) && !line.empty?
    count = $1.to_i if line =~ /\Acookie:.*\bcount=(\d+)/i   # 前回渡した値が返ってくる
  end

  count += 1
  body = "#{count} 回目の訪問です\n"
  socket.write "HTTP/1.1 200 OK\r\n"
  socket.write "Content-Type: text/plain; charset=utf-8\r\n"
  socket.write "Content-Length: #{body.bytesize}\r\n"
  socket.write "Set-Cookie: count=#{count}; Path=/; HttpOnly; SameSite=Lax\r\n"
  socket.write "Connection: close\r\n\r\n"
  socket.write body
  socket.close
end
```

`-c` は受け取った Cookie の保存、`-b` は送信です。最後の行では、自分で作った値を送ります。

```bash
curl -c /tmp/jar.txt -b /tmp/jar.txt http://127.0.0.1:8080/   # 1 回目の訪問です
curl -c /tmp/jar.txt -b /tmp/jar.txt http://127.0.0.1:8080/   # 2 回目の訪問です
curl -b 'count=9999' http://127.0.0.1:8080/                   # 10000 回目の訪問です
```

Cookie の中身は、送る側が自由に書き換えられます。もし `user_id=1` のような値をそのまま信じると、他人になりすませてしまいます。実際のアプリでは、推測できない乱数の ID か、署名や暗号化をした値を入れます。

| 属性 | 効果 |
| --- | --- |
| `HttpOnly` | JavaScript から読めなくする |
| `Secure` | HTTPS のときだけ送る |
| `SameSite=Lax` | 別のサイトから送られる POST などには付けない |
| `Max-Age` | 有効期間（秒） |

ログインに使う Cookie には、`HttpOnly`・`Secure`・`SameSite` の 3 つを付けます。

## キャッシュ：送らずに済ませる

同じものを何度も送らないための仕組みが、2 段階あります。

1. **聞かずに使う。** `Cache-Control: max-age=3600` なら、1 時間は手元のコピーを使います。
2. **変わったかだけを聞く。** サーバーが `ETag: "abc123"` という目印を付けます。次は `If-None-Match: "abc123"` を付けて聞き、同じなら本文なしの 304 が返ります。

| `Cache-Control` | 意味 |
| --- | --- |
| `max-age=3600` | 3600 秒は、聞かずに使ってよい |
| `no-cache` | 使う前に毎回、変わっていないか聞く |
| `no-store` | 保存しない |
| `private` | 利用者の端末にだけ保存してよい |

`no-cache` は「保存しない」ではありません。保存を禁じるのは `no-store` です。利用者ごとに内容が違うレスポンスに `private` や `no-store` を付け忘れると、途中の CDN が他人の情報を配ってしまうことがあります。

`URLSession` は、これらのヘッダーを見て自動でキャッシュします。「サーバーを直したのに、アプリの表示が古い」ときは、レスポンスの `Cache-Control` を確かめてください。

## やってみよう：最小の HTTP サーバー

ここまでの知識だけで、HTTP サーバーが書けます。

```ruby
# ch05/http_server.rb
require "socket"
require "json"

STATUS_TEXT = {
  200 => "OK", 404 => "Not Found", 405 => "Method Not Allowed"
}.freeze

# ① リクエストを読んで、扱いやすい Hash にする
def read_request(socket)
  request_line = socket.gets(chomp: true)
  return if request_line.nil?

  verb, target, _version = request_line.split(" ")
  path, query = target.split("?", 2)

  headers = {}
  while (line = socket.gets(chomp: true)) && !line.empty?   # 空行まで読む
    name, value = line.split(":", 2)
    headers[name.downcase] = value.strip                    # 名前は大文字小文字を区別しない
  end

  body = socket.read(headers.fetch("content-length", "0").to_i)
  { verb: verb, path: path, query: query, headers: headers, body: body }
end

# ② リクエストの内容から、返すものを決める
def route(request)
  case request
  in { verb: "GET", path: "/" }
    [200, { message: "ようこそ" }]
  in { verb: "GET", path: "/time" }
    [200, { now: Time.now.to_s }]
  in { path: "/" | "/time" }
    [405, { error: "このメソッドは使えません" }]
  else
    [404, { error: "見つかりません" }]
  end
end

# ③ HTTP の文法どおりに書き出す
def write_response(socket, status, data)
  body = JSON.generate(data)
  socket.write "HTTP/1.1 #{status} #{STATUS_TEXT.fetch(status)}\r\n"
  socket.write "Content-Type: application/json; charset=utf-8\r\n"
  socket.write "Content-Length: #{body.bytesize}\r\n"       # 文字数ではなくバイト数
  socket.write "Connection: close\r\n"
  socket.write "\r\n"
  socket.write body
end

server = TCPServer.new("127.0.0.1", 8080)
puts "http://127.0.0.1:8080 で待ち受け中"

loop do
  Thread.new(server.accept) do |socket|
    if (request = read_request(socket))
      status, data = route(request)
      write_response(socket, status, data)
      puts "#{request[:verb]} #{request[:path]} #{status}"
    end
  ensure
    socket.close
  end
end
```

```bash
curl -i http://127.0.0.1:8080/
curl -i http://127.0.0.1:8080/time
curl -i http://127.0.0.1:8080/nothing
curl -i -X POST http://127.0.0.1:8080/
```

ブラウザでも開けます。Rails も、この 3 つの仕事を育てたものです。① は Puma と Rack、② はルーティングとコントローラ、③ は `render` が受け持ちます。

`case` と `in` はパターンマッチで、Swift の `switch` にあたります。

この実装には、わざと穴を残してあります。壊れたリクエストで例外が起き、405 に必要な `Allow` ヘッダーがなく、本文の大きさに上限がありません。演習で直していきます。

## まとめ

- HTTP/1.1 は「1 行目、ヘッダー、空行、本文」の文字列
- 冪等なメソッドは送り直してよい。POST は工夫が要る
- 4xx は送った側、5xx はサーバー側の問題
- クライアントから届く値は、Cookie も含めて何でも書き換えられる

## 演習課題

### 5-1 ★ 手で送る

`http_server.rb` に `nc` で次の 4 つを送り、返ってきた内容を記録してください。

1. `/time` への GET
2. `/` への DELETE
3. 存在しないパスへの GET
4. `HELLO` と空行だけ

4 では何も返ってきません。サーバー側の表示を見て、原因と、本来返すべきステータスコードを答えてください。

### 5-2 ★ ステータスコードを選ぶ

TODO の API で、次のときに返すコードを答えてください。

1. TODO を新しく作った
2. 削除に成功し、返す内容がない
3. JSON の括弧が閉じていない
4. タイトルが空文字列だった
5. ログインせずに一覧を取ろうとした
6. ログイン済みの利用者が、他人の TODO を消そうとした
7. 存在しない ID を指定した
8. `/todos` に PUT を送った
9. 1 分間に 1000 回送ってきた
10. データベースに繋がらない

### 5-3 ★ 304 を体験する

好きなサイトの画像か CSS の URL を 1 つ選び、`curl -I URL` で `Cache-Control` と `ETag` を調べます。次に `curl -I -H 'If-None-Match: "（ETag の値）"' URL` を実行し、304 になることを確かめてください。`ETag` がない場合は、別の URL で試します。

### 5-4 ★★ TODO API を作る

`http_server.rb` を土台に、次の API を `ch05/todo_server.rb` に書いてください。データはメモリ上に持ちます。

| リクエスト | 成功したとき |
| --- | --- |
| `GET /todos` | 200 と配列 |
| `POST /todos`（本文 `{"title":"牛乳を買う"}`） | 201、`Location`、作成した内容 |
| `GET /todos/1` | 200 と 1 件 |
| `PATCH /todos/1`（本文 `{"done":true}`） | 200 と更新後の内容 |
| `DELETE /todos/1` | 204。本文なし |

失敗したときは、5-2 で選んだコードと `{"error":"理由"}` を返します。さらに次の 4 つを満たしてください。

- 405 には `Allow` ヘッダーを付ける
- `Content-Type` が `application/json` でなければ 415 を返す
- 本文が 64 KB を超えたら、読まずに 413 を返す
- 予想外の例外は 500 にし、詳しい内容はサーバーのログにだけ出す

```bash
curl -i -X POST -H 'Content-Type: application/json' \
  -d '{"title":"牛乳を買う"}' http://127.0.0.1:8080/todos
```

**使い方のまとめ**

- `JSON.parse('{"title":"牛乳"}')` → `{"title" => "牛乳"}`：JSON を読む。読めなければ `JSON::ParserError` になる。`require "json"` が要る
- `[1, 2].is_a?(Hash)` → `false`：その種類のものか
- `{ id: 1, done: false }.merge!({ done: true })` → `{id: 1, done: true}`：項目を上書きする。新しく作らず、元の Hash を書きかえる
- `Integer("abc", 10, exception: false)` → `nil`：数でなければ、例外にせずに `nil` を返す
- `(-1).negative?` → `true`：0 より小さいか
- `warn error.full_message`：例外の説明と起きた場所を、標準エラー出力に書く

`/todos/1` のようなパスからは、正規表現で番号を取り出せます。

```ruby
case ["GET", "/todos/12"]
in ["GET", "/todos"]
  puts "一覧"
in [_, %r{\A/todos/(\d+)\z}]   # _ は、何でもよいという印
  puts "#{$1} 番"              # $1 は、( ) に入った文字
else
  puts "そのほか"
end
```

### 5-5 ★★ HTTP クライアントを作る

`TCPSocket` だけを使い、`HttpClient.new.get(url)` がステータス・ヘッダー・本文を返す `ch05/http_client.rb` を書いてください。本文の長さの伝え方は、3 種類とも対応します。chunked は、次のサーバーで試せます。

```ruby
# ch05/chunked_server.rb
require "socket"

server = TCPServer.new("127.0.0.1", 8081)
puts "http://127.0.0.1:8081 で待ち受け中"

loop do
  socket = server.accept
  while (line = socket.gets) && line != "\r\n"
  end

  socket.write "HTTP/1.1 200 OK\r\n"
  socket.write "Content-Type: text/plain; charset=utf-8\r\n"
  socket.write "Transfer-Encoding: chunked\r\n"
  socket.write "Connection: close\r\n\r\n"
  ["1 つ目\n", "2 つ目\n", "3 つ目\n"].each do |piece|
    socket.write "#{piece.bytesize.to_s(16)}\r\n#{piece}\r\n"   # サイズ（16 進数）と中身
    sleep 0.3
  end
  socket.write "0\r\n\r\n"                                       # サイズ 0 が終わりの合図
  socket.close
end
```

**使い方のまとめ**

- `uri = URI.parse("http://example.com:8080/a?b=1")`：URL を分ける。`uri.scheme` は `"http"`、`uri.hostname` は `"example.com"`、`uri.port` は `8080`、`uri.request_uri` は `"/a?b=1"`。`require "uri"` が要る
- `"1a".to_i(16)` → `26`：16 進数として読む
- `socket.read(5)`：5 バイト届くまで待って読む。先に切断されたら、そこまでの分か `nil` が返る
- `socket.read`：相手が切断するまで、全部読む
- `"".b`：文字ではなく、バイトの並びとして扱う空の文字列。`<<` で後ろに足していく
- `"\xE3\x81\x82".b.force_encoding("UTF-8")` → `"あ"`：中身はそのままで、UTF-8 の文字として扱う
- `line = socket.gets or raise Error, "説明"`：`nil` なら、例外を投げる

### 5-6 ★★ URLSession で繋ぐ

5-4 のサーバーに、アプリと同じ `URLSession` で繋いでください。アプリは作らず、`ch05/todo_client.swift` に書いて、ターミナルで動かします。

```swift
// ch05/todo_client.swift
import Foundation

struct TodoAPI {
    // ここに list() と create(title:) を書く
}

let api = TodoAPI()
do {
    // 文字を渡したときは、それをタイトルにして追加する
    if CommandLine.arguments.count > 1 {
        let todo = try await api.create(title: CommandLine.arguments[1])
        print("追加:", todo.title)
    }
    for todo in try await api.list() {
        print(todo.id, todo.done ? "済" : "未", todo.title)
    }
} catch {
    print("失敗:", error.localizedDescription)
}
```

サーバーを `ruby ch05/todo_server.rb` で起動し、別のターミナルで 3 通りを試します。

```bash
swift ch05/todo_client.swift               # 一覧が出る
swift ch05/todo_client.swift 牛乳を買う    # 足してから、一覧が出る
swift ch05/todo_client.swift ""            # 断られた理由が出る
```

ATS は[アプリにだけかかる](https://developer.apple.com/forums/thread/734016)ので、ターミナルで動かすときの設定は要りません。同じコードをアプリに入れて HTTP で繋ぐときは、`Info.plist` の `NSAppTransportSecurity` に `NSAllowsLocalNetworking` = `YES` が必要です。リリース用の設定には入れないでください。

**使い方のまとめ**

- `URLRequest(url: url)` の `httpMethod`、`httpBody`：メソッドと本文を決める。ヘッダーは `setValue("application/json", forHTTPHeaderField: "Content-Type")`
- `try await URLSession.shared.data(for: request)`：`Data` と `URLResponse` の組が返る
- `(response as? HTTPURLResponse)?.statusCode`：ステータスの番号。404 や 422 でも例外にはならないので、自分で確かめる
- `try JSONEncoder().encode(["title": title])`、`try JSONDecoder().decode([Todo].self, from: data)`：JSON にする、JSON から戻す。`Todo` には `Codable` を付けておく
- `URL(string: "http://localhost:8080")!.appending(path: "todos")`：URL の後ろにパスを足す
- `LocalizedError` を付けた型の `errorDescription`：`error.localizedDescription` で出る文になる

### 5-7 ★★★ 接続を使い回す

`http_server.rb` を、1 本の接続で続けてリクエストを受け付けるように改造してください。リクエストに `Connection: close` があるか、5 秒間次が来なければ切断します。`curl -v http://127.0.0.1:8080/ http://127.0.0.1:8080/time` の出力に `Re-using existing` を含む行が出れば成功です。

---

[前へ：第4章 DNS](ch04-dns.md) ｜ [目次](../README.md) ｜ [次へ：第6章 TLS と HTTPS](ch06-tls.md)
