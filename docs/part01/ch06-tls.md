# 第 6 章　TLS と HTTPS：安全な通信路を作る

## この章のゴール

- TLS が守る 3 つのことと、守らないことを説明できる
- 証明書の検証で確かめていることを、順を追って説明できる
- HTTPS のエラーから、原因を切り分けられる
- 手元で HTTPS サーバーを動かし、証明書の期限を調べる道具を書ける

## iOS の視点

Proxyman や Charles で自分のアプリの HTTPS 通信を見るとき、端末にルート証明書を入れて「信頼する」設定をします。なぜ必要なのでしょうか。

これらの道具は、アプリとサーバーの間に割り込み、サーバーのふりをします。ふつうは TLS がそれを見破ります。だから利用者が自分で、「この証明書も信じてよい」と OS に教えているのです。この章では、TLS が割り込みを見破る仕組みを学びます。

## TLS が守る 3 つのこと

| 守ること | 防ぐもの | 使う技術 |
| --- | --- | --- |
| 秘密 | 途中の人に読まれる | 共通鍵暗号 |
| 改ざんの検知 | 途中の人に書き換えられる | 認証付き暗号 |
| 相手の確認 | 偽のサーバーに繋がる | 証明書と電子署名 |

同じリクエストを HTTP と HTTPS で送り、`tcpdump` で記録して比べました。HTTP の記録には、トークンがそのまま残っています。

```text
GET / HTTP/1.1
Host: 127.0.0.1:8080
User-Agent: curl/8.5.0
Accept: */*
Authorization: Bearer secret-token
```

HTTPS の記録には、`secret-token` という文字列は 1 度も出てきません。読めたのは、接続先の名前だけでした。

次のことは、TLS では守れません。

- **どこに繋いだか。** IP アドレスは見えます。ホスト名も、接続の最初に送る SNI で見えることが多いです。
- **相手が誠実かどうか。** 証明書が示すのは、その名前の持ち主だということだけです。詐欺サイトも、自分の名前の証明書は取れます。
- **サーバーに届いたあと。** 保存のしかたが悪ければ、そこから漏れます。

## 鍵の使い方は 2 種類

|  | 共通鍵暗号 | 公開鍵暗号 |
| --- | --- | --- |
| 鍵 | 両側が同じ鍵を持つ | 公開鍵と秘密鍵の組 |
| 速さ | 速い | 遅い |
| 弱点 | 鍵をどうやって渡すか | 大量のデータには向かない |
| TLS での役割 | 本文の暗号化 | 鍵の共有と、相手の確認 |

TLS は両方を組み合わせます。最初に公開鍵の技術で共通の鍵を作り、あとは速い共通鍵暗号で本文を守ります。

### やってみよう：盗聴されても困らない鍵の作り方

```ruby
# ch06/key_exchange.rb
require "openssl"

# それぞれが自分の鍵ペアを作る
app    = OpenSSL::PKey.generate_key("X25519")
server = OpenSSL::PKey.generate_key("X25519")

# 相手に渡すのは公開鍵だけ（盗聴されてもよい）
app_public    = OpenSSL::PKey.read(app.public_to_der)
server_public = OpenSSL::PKey.read(server.public_to_der)

# 自分の秘密鍵と相手の公開鍵から、同じ値が計算できる
secret_in_app    = app.derive(server_public)
secret_in_server = server.derive(app_public)

puts secret_in_app.unpack1("H*")
puts secret_in_server.unpack1("H*")
puts secret_in_app == secret_in_server
```

同じ値が 2 行並び、最後に `true` が出ます。通信路を流れるのは公開鍵 2 つだけで、両方を見てもこの値は計算できません。

鍵の組は接続のたびに作って捨てます。だから、あとでサーバーの秘密鍵が漏れても、過去の通信は読めません。この性質を前方秘匿性と呼び、iOS の ATS も[必須にしています](https://developer.apple.com/documentation/security/preventing-insecure-network-connections)。

### やってみよう：署名で改ざんを見破る

```ruby
# ch06/signature.rb
require "openssl"

private_key = OpenSSL::PKey.generate_key("ED25519")
public_key = OpenSSL::PKey.read(private_key.public_to_der)

message = "振込先: 山田、金額: 1000 円"
signature = private_key.sign(nil, message)

puts public_key.verify(nil, signature, message)                          # 改ざんなし
puts public_key.verify(nil, signature, "振込先: 山田、金額: 9000 円")    # 1 文字でも変われば失敗
```

`true` と `false` が出ます。署名を作れるのは秘密鍵を持つ人だけで、確かめるのは公開鍵があれば誰でもできます。証明書は、この仕組みの応用です。

## 証明書：公開鍵に、名前と保証人を付けたもの

鍵の共有は、相手が偽物でもできてしまいます。「この公開鍵は、本当に api.example.com のものだ」と保証する第三者が必要です。この第三者が認証局で、保証の文書が証明書です。

証明書には、対象の名前、公開鍵、有効期間、発行した認証局、認証局の署名が入っています。

![信頼の連鎖](../images/ch06-1.png)

**動かせる図**：[証明書の確かめ方](https://kimiaki704.github.io/ruby-learning/part01/ch06-tls.html#ch06-certificate)

クライアントは、次のことを確かめます。1 つでも満たさなければ、接続をやめます。

1. 署名をたどって、OS が信頼するルート証明書に行き着くか
2. 証明書の名前が、接続したいホスト名と一致するか
3. 有効期間の中か
4. 取り消されていないか（確かめ方はクライアントによって違います）

よくある設定ミスは、中間証明書の送り忘れです。ブラウザは自分で補うことがあるので気づきにくく、`curl` や一部の端末でだけ失敗します。サーバーには、中間証明書までつなげたファイルを設定します。

### 有効期間は短くなっていく

公開の認証局が発行する証明書の最長期間は、[段階的に短くなります](https://www.digicert.com/faq/tls-ssl-certificate-validity)。

| 発行する時期 | 最長期間 |
| --- | --- |
| 2026 年 3 月 15 日から | 200 日 |
| 2027 年 3 月 15 日から | 100 日 |
| 2029 年 3 月 15 日から | 47 日 |

手作業で更新し続けるのは現実的ではなくなります。自動更新と、期限の監視が前提です。

## TLS 1.3 のハンドシェイク

鍵の共有と相手の確認を、1 往復で済ませます。

![TLS 1.3 のハンドシェイク](../images/ch06-2.png)

「鍵の材料」が、先ほどの `key_exchange.rb` で渡した公開鍵にあたります。サーバーは証明書と一緒に、ここまでのやり取りへの署名を送ります。証明書をコピーしただけの偽物は、秘密鍵を持たないので署名を作れません。

最初のメッセージには、接続先の名前（SNI）も入ります。1 つの IP アドレスで複数のサイトを動かすサーバーは、これを見てどの証明書を出すかを決めます。HTTP/2 を使うかどうかも、同じやり取りの中で決まります（ALPN）。

いま使うのは TLS 1.2 と 1.3 です。1.0 と 1.1 は廃止されました。1.3 の仕様は、2026 年 7 月に改訂された [RFC 9846](https://www.rfc-editor.org/rfc/rfc9846.html) にあります。

## やってみよう：証明書を観察する

```bash
openssl s_client -connect example.com:443 -servername example.com </dev/null 2>/dev/null \
  | openssl x509 -noout -subject -issuer -dates
```

対象の名前、発行した認証局、有効期間が表示されます。`-servername` が SNI の指定です。

## やってみよう：手元で HTTPS サーバーを動かす

自分専用の認証局を作り、`localhost` の証明書を発行します。長めのコードですが、証明書の中身を 1 つずつ埋めているだけです。

```ruby
# ch06/make_certs.rb
require "openssl"
require "securerandom"

DIR = "#{__dir__}/certs"
DAY = 24 * 60 * 60

def build_certificate(name:, key:, issuer:, issuer_key:, days:, ca: false, san: nil, usage: nil)
  cert = OpenSSL::X509::Certificate.new
  cert.version = 2                                   # X.509 v3 を表す値
  cert.serial = SecureRandom.random_number(2**128)
  cert.subject = OpenSSL::X509::Name.new([["CN", name]])
  cert.issuer = issuer ? issuer.subject : cert.subject
  cert.public_key = key
  cert.not_before = Time.now - 60
  cert.not_after = Time.now + days * DAY

  factory = OpenSSL::X509::ExtensionFactory.new(issuer || cert, cert)
  cert.add_extension(factory.create_extension("basicConstraints", ca ? "CA:TRUE" : "CA:FALSE", true))
  cert.add_extension(factory.create_extension("keyUsage", ca ? "keyCertSign,cRLSign" : "digitalSignature", true))
  cert.add_extension(factory.create_extension("subjectKeyIdentifier", "hash"))
  cert.add_extension(factory.create_extension("authorityKeyIdentifier", "keyid:always")) if issuer
  cert.add_extension(factory.create_extension("extendedKeyUsage", usage)) if usage
  cert.add_extension(factory.create_extension("subjectAltName", san)) if san
  cert.sign(issuer_key, "SHA256")
end

def new_key = OpenSSL::PKey::EC.generate("prime256v1")

def save(name, cert, key)
  File.write("#{DIR}/#{name}.pem", cert.to_pem)
  File.write("#{DIR}/#{name}.key.pem", key.private_to_pem, perm: 0o600)   # 自分だけが読める
end

Dir.mkdir(DIR) unless Dir.exist?(DIR)

# ① 自分専用の認証局（自分で自分に署名する）
ca_key = new_key
ca = build_certificate(name: "Backend Lab CA", key: ca_key, issuer: nil, issuer_key: ca_key, days: 30, ca: true)
save("ca", ca, ca_key)

# ② 認証局が署名した、localhost 用のサーバー証明書
server_key = new_key
server = build_certificate(
  name: "localhost", key: server_key, issuer: ca, issuer_key: ca_key, days: 7,
  san: "DNS:localhost,IP:127.0.0.1", usage: "serverAuth"
)
save("server", server, server_key)

puts "#{DIR} に ca.pem と server.pem を作りました"
```

次に、この証明書を使うサーバーを書きます。

```ruby
# ch06/https_server.rb
require "socket"
require "openssl"

certs = "#{__dir__}/certs"
context = OpenSSL::SSL::SSLContext.new
context.min_version = OpenSSL::SSL::TLS1_2_VERSION
context.add_certificate(
  OpenSSL::X509::Certificate.new(File.read("#{certs}/server.pem")),
  OpenSSL::PKey.read(File.read("#{certs}/server.key.pem"))
)

server = TCPServer.new("127.0.0.1", 8443)
puts "https://localhost:8443 で待ち受け中"

loop do
  Thread.new(server.accept) do |tcp|                    # ① TCP の接続
    tls = OpenSSL::SSL::SSLSocket.new(tcp, context)
    tls.accept                                          # ② TLS ハンドシェイク
    puts "#{tls.ssl_version} / #{tls.cipher.first}"

    while (line = tls.gets) && line != "\r\n"           # ③ ここからは第 5 章と同じ HTTP
    end
    body = "TLS の中から、こんにちは\n"
    tls.write "HTTP/1.1 200 OK\r\n"
    tls.write "Content-Type: text/plain; charset=utf-8\r\n"
    tls.write "Content-Length: #{body.bytesize}\r\n"
    tls.write "Connection: close\r\n\r\n"
    tls.write body
    tls.close
  rescue OpenSSL::SSL::SSLError, SystemCallError => error
    puts "失敗: #{error.message}"
  ensure
    tcp.close
  end
end
```

`ruby ch06/make_certs.rb`、`ruby ch06/https_server.rb` の順に実行し、別のターミナルから試します。

```bash
curl https://localhost:8443/                              # 失敗する（終了コード 60）
curl --cacert ch06/certs/ca.pem https://localhost:8443/   # 成功する
```

1 つ目が失敗するのは、自分で作った認証局を `curl` が知らないからです。2 つ目では「この認証局を信じる」と伝えました。Proxyman のルート証明書を端末に入れるのと、同じことをしています。

`curl -k` や、コードで検証を切る設定は使わないでください。偽のサーバーとも鍵を共有してしまい、TLS の意味がなくなります。正しい直し方は、信頼する認証局を指定することです。

本番では、アプリサーバーの手前にある CDN やロードバランサーが TLS を受け持つ構成が一般的です。第 7 章で扱います。

## よくあるエラー

| `curl` の表示や症状 | 原因 | 直し方 |
| --- | --- | --- |
| `certificate has expired` | 期限切れ | 更新する。自動更新が止まっていないか調べる |
| `no alternative certificate subject name matches` | 名前の不一致 | そのホスト名を含む証明書にする |
| `unable to get local issuer certificate` | 中間証明書の送り忘れ、知らない認証局 | 中間証明書を含めて設定する |
| 特定の端末でだけ失敗する | 端末の時計のずれ、古い OS | 端末の日時と OS の版を確かめる |
| 会社のネットワークでだけ失敗する | プロキシが通信を検査している | 社内の担当部署に確認する |

文言は `curl` の版によって少し違います。

## まとめ

- TLS は、秘密・改ざんの検知・相手の確認の 3 つを守る
- 証明書は、名前と公開鍵を結びつけ、認証局が署名で保証したもの
- 検証を切ってはいけない。信頼する認証局を指定する
- 有効期間は短くなっていく。自動更新と監視が前提になる

## 演習課題

### 6-1 ★ 証明書を調べる

よく使うサイトを 3 つ選び、`openssl` で発行した認証局、有効期間、残り日数を表にしてください。有効期間の長さは、本文の表の上限に収まっていますか。

### 6-2 ★ 鍵マークの意味を説明する

友人が「鍵マークが出ているから安全なサイトだ」と言っています。何が保証され、何は保証されないのか、専門用語を使わずに 3 文で説明してください。

### 6-3 ★ エラーを見分ける

次の URL を `curl` で開き、エラー文と原因を書いてください。本文の確認項目 1〜4 のどれで止まったのかも答えます。

- `https://expired.badssl.com/`
- `https://wrong.host.badssl.com/`
- `https://self-signed.badssl.com/`

### 6-4 ★★ 期限を調べる道具を作る

証明書の残り日数を調べる `ch06/cert_check.rb` を書いてください。

```text
$ ruby ch06/cert_check.rb example.com expired.badssl.com
正常  example.com  残り 62 日（2027-02-25 まで）
失敗  expired.badssl.com  SSL_connect ... certificate has expired
```

- 残り 14 日未満なら「注意」と表示する
- 注意か失敗が 1 つでもあれば、終了コードを 1 にする。定期実行して通知するときに使える
- 証明書の検証は切らない。ホスト名も検証する

ヒント：`OpenSSL::SSL::SSLContext#set_params` で安全な既定値が入ります。接続後の `peer_cert.not_after` が期限です。

**使い方のまとめ**

```ruby
tcp = TCPSocket.new("example.com", 443, connect_timeout: 5)

# 証明書とホスト名を確かめる設定にする
context = OpenSSL::SSL::SSLContext.new
context.set_params

# TCP の接続を、TLS で包む
tls = OpenSSL::SSL::SSLSocket.new(tcp, context)
tls.hostname = "example.com"   # 相手に伝え、証明書の名前とも比べる
tls.connect                    # だめなら OpenSSL::SSL::SSLError

tls.peer_cert.not_after        # 証明書の期限（Time）
```

- `(Time.utc(2027, 1, 3) - Time.utc(2027, 1, 1)) / (24 * 60 * 60)` → `2.0`：時刻どうしの引き算は、秒になる
- `2.9.floor` → `2`：小数点から下を切り捨てる
- `Time.utc(2027, 2, 25).strftime("%Y-%m-%d")` → `"2027-02-25"`：決まった形の文字列にする。手元の時刻で出すなら、先に `getlocal` で直す
- `[true, false].all?` → `false`：全部が真か
- `exit(false)`：終了コード 1 で終わる。`exit(true)` なら 0。`abort "説明"` は、説明を出して 1 で終わる

### 6-5 ★★ TODO API を HTTPS にする

5-4 で作った TODO API を、`https://localhost:8443/todos` で動くようにしてください。作ったあとで、HTTP の処理をどれだけ変更したかを確かめます。層に分かれていることの利点を、自分の言葉で書いてください。

**使い方のまとめ**

- `class HttpsTodoServer < TodoServer`：`TodoServer` のメソッドを、全部受けつぐクラスを作る
- `super(port)`：受けつぎ元の、同じ名前のメソッドを呼ぶ。Swift の `super.init(port)` にあたる
- `tls.sync_close = true`：`tls.close` と書くだけで、中の TCP の接続も閉じる

### 6-6 ★★★ クライアントの証明書も確かめる

サーバー同士の連携では、サーバーが接続元の証明書を求めることがあります（相互 TLS）。`make_certs.rb` にクライアント証明書の発行を加え、証明書のない接続を断る `ch06/mtls_server.rb` を書いてください。証明書の名前（CN）を使って「○○ として認識しました」と返します。

ヒント：`SSLContext` の `ca_file` と `verify_mode` を設定します。確認には `curl` の `--cert` と `--key` を使います。

**使い方のまとめ**

- `context.ca_file = "…/ca.pem"`：相手の証明書を確かめるときに、信じる認証局
- `context.verify_mode = OpenSSL::SSL::VERIFY_PEER | OpenSSL::SSL::VERIFY_FAIL_IF_NO_PEER_CERT`：証明書を求めて確かめる。出さない相手は断る
- `tls.peer_cert.subject.to_a`：証明書の名前。`[["CN", "batch-server-01", 12]]` のような配列で返る
- `[["CN", "a"], ["O", "b"]].find { |key, _value| key == "O" }` → `["O", "b"]`：条件に合う、はじめの 1 つ

---

[前へ：第5章 HTTP](ch05-http.md) ｜ [目次](../README.md) ｜ [次へ：第7章 本番の経路](ch07-production-path.md)
