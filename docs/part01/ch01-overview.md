# 第 1 章　全体像：1 回の API リクエストで起きること

## この章のゴール

- クライアント、サーバー、プロトコルという言葉を、自分のアプリに当てはめて説明できる
- TCP/IP の 4 つの層の役割と、データが包まれていく様子を説明できる
- 1 回の HTTPS リクエストを段階に分け、遅い場所と失敗した場所を見分けられる

## iOS の視点

アプリから API を呼ぶコードは、たった 1 行です。

```swift
let (data, response) = try await URLSession.shared.data(from: url)
```

この `await` の間に、OS は次の仕事をしています。

1. `api.example.com` という名前を、IP アドレスに変える
2. そのアドレスのマシンと、TCP の接続を作る
3. TLS で相手が本物かを確かめ、暗号化の鍵を決める
4. HTTP のリクエストを送り、レスポンスを受け取る

`URLError` にたくさんの種類があるのは、失敗する場所がこれだけあるからです。バックエンドを学ぶ第一歩は、この 1 行を段階に分解することです。

## クライアントとサーバー

サーバーとは、待ち受けて答えるプログラムのことです。特別なマシンの名前ではありません。話しかける側をクライアント、待ち受けて答える側をサーバーと呼びます。

役割は、通信ごとに決まります。アプリから見ればサーバーである Rails も、データベースに話しかけるときはクライアントです。

| 通信 | クライアント | サーバー |
| --- | --- | --- |
| 一覧画面を開く | iOS アプリ | Rails アプリ |
| データを読み出す | Rails アプリ | データベース |
| プッシュ通知を送る | Rails アプリ | APNs |

## プロトコルは約束ごと

通信の両側にいるのは、別の人が別の言語で作ったプログラムです。それでも会話できるのは、メッセージの形と順番を先に決めてあるからです。この約束ごとをプロトコルと呼びます。

Swift の `protocol` が「この型はこのメソッドを持つ」という約束なら、通信のプロトコルは「このバイト列を送ったら、こう返す」という約束です。多くは RFC という文書で公開されています。

## 4 つの層に分ける

通信に必要な仕事は多いので、TCP/IP では 4 つの層に分担させています。

| 層 | 受け持つ仕事 | 宛先の書き方 | プロトコルの例 |
| --- | --- | --- | --- |
| アプリケーション層 | 会話の内容 | URL、ドメイン名 | HTTP、DNS、TLS |
| トランスポート層 | マシンの中の、どのプログラムに届けるか | ポート番号 | TCP、UDP |
| インターネット層 | 世界中の、どのマシンに届けるか | IP アドレス | IP |
| リンク層 | 隣の機器まで、電気や電波で運ぶ | MAC アドレス | Ethernet、Wi-Fi |

層に分ける利点は、ほかの層を気にせずに済むことです。Wi-Fi から 5G に変わっても、`URLSession` を使うコードは変わりません。

現場では「L4 ロードバランサー」「L7 で振り分ける」という言い方もします。これは OSI 参照モデルという 7 層の分け方の番号です。L4 はトランスポート層、L7 はアプリケーション層と読み替えてください。

## カプセル化：層を下りるたびに包まれる

送る側では、データが層を下りるたびに、その層のヘッダーが前に付きます。手紙を封筒に入れ、それをもっと大きな封筒に入れていくイメージです。受け取る側は、外側から順に封筒を開けます。

![カプセル化 · 色の付いた部分が、その層で付くヘッダー](../images/ch01-1.png)

**動かせる図**：[データの包み方](https://kimiaki704.github.io/ruby-learning/part01/ch01-overview.html#ch01-layers)

それぞれの層は、自分の封筒の表書きだけを読みます。途中のルーターが見るのは IP の表書きまでで、中の HTTP は読みません。そもそも HTTPS なら、中身は暗号文です。

道具の違いも、この図で整理できます。Proxyman や `curl -v` は一番内側の HTTP を見せる道具、`tcpdump` は IP と TCP の表書きを見せる道具です。

## 1 回のリクエストを時間順に見る

今度は同じリクエストを、時間の流れで見ます。上から下へ時間が進みます。

![初回の HTTPS リクエスト · 左の英語は、段階の終わりを表す curl の変数](../images/ch01-2.png)

**動かせる図**：[1 回のリクエスト](https://kimiaki704.github.io/ruby-learning/part01/ch01-overview.html#ch01-request)

往復の回数に注目してください。サーバーまでの往復に 100 ミリ秒かかるなら、TCP と TLS で 200 ミリ秒を使います。サーバーの処理が一瞬でも、最初の 1 バイトが返るのは早くて 300 ミリ秒後です。

2 回目のリクエストは、まだ開いている接続を使い回すので、①〜③ を省けます。`URLSession` をリクエストのたびに作らず使い回すほうが速いのは、このためです。

### やってみよう：curl で内訳を測る

次の内容を `ch01/timing.txt` に保存します。

```text
名前解決    %{time_namelookup}\n
TCP 接続    %{time_connect}\n
TLS 完了    %{time_appconnect}\n
最初の応答  %{time_starttransfer}\n
全体        %{time_total}\n
```

行末の `\n` も、そのまま書きます。curl はこのファイルの改行を無視するので、改行したい場所を `\n` で指示します。

この形式を使って、実際のサイトを測ります。

```bash
curl -w "@ch01/timing.txt" -o /dev/null -s https://example.com/
```

出力は次のような形になります。数値は環境で変わります。

```text
名前解決    0.012104
TCP 接続    0.021350
TLS 完了    0.043218
最初の応答  0.152077
全体        0.153402
```

単位は秒で、どれも開始からの累計です。差を取って読みます。この例では TCP に約 9 ミリ秒、TLS に約 22 ミリ秒、そこから最初の 1 バイトまでに約 109 ミリ秒です。一番長いのは、リクエストを送ってから応答が返るまでだと分かります。

同じ計測は、アプリからも `URLSessionTaskMetrics` でできます。

| 段階 | curl | URLSessionTaskTransactionMetrics |
| --- | --- | --- |
| ① 名前解決 | `time_namelookup` | `domainLookupStartDate`〜`domainLookupEndDate` |
| ② TCP 接続 | `time_connect` | `connectStartDate`〜`secureConnectionStartDate` |
| ③ TLS | `time_appconnect` | `secureConnectionStartDate`〜`secureConnectionEndDate` |
| ④ リクエストと処理 | `time_starttransfer` | `requestStartDate`〜`responseStartDate` |
| ⑤ 残りを受信 | `time_total` | `responseStartDate`〜`responseEndDate` |

## 失敗も層ごとに起きる

どの段階で失敗したかが分かれば、調べる場所が決まります。

| 段階 | 起きていること | `URLError` | curl | 最初に疑うもの |
| --- | --- | --- | --- | --- |
| 名前解決 | 名前に対応するアドレスがない | `cannotFindHost`（-1003） | 6 | ホスト名の誤り、DNS の設定 |
| TCP 接続 | 相手に接続を断られた | `cannotConnectToHost`（-1004） | 7 | サーバーが起動していない、ポートの違い |
| TCP 接続 | 返事が来ない | `timedOut`（-1001） | 28 | ファイアウォール |
| TLS | 証明書を信用できない | `serverCertificateUntrusted`（-1202）など | 60 | 期限切れ、ホスト名の不一致 |
| 通信中 | 接続が切れた | `networkConnectionLost`（-1005） | 52、56 | サーバーの異常終了、電波の切り替わり |
| HTTP | 会話はできたが、断られた | エラーにならない | 0 | ステータスコード |

最後の行が大事です。404 や 500 が返ってきても、`URLSession` はエラーを投げません。通信としては成功しているからです。ステータスコードを見て判断するのは、アプリの仕事として残ります。

## まとめ

- サーバーは、待ち受けて答えるプログラムのこと。役割は通信ごとに決まる
- 通信は 4 つの層に分かれ、層を下りるたびにヘッダーが付く
- 初回の HTTPS リクエストでは、HTTP の前に名前解決・TCP・TLS の往復がある
- 失敗した段階が分かれば、調べる場所が決まる

## 演習課題

### 1-1 ★ 画面が出るまでを説明する

自分が作ったアプリの一覧画面を思い浮かべてください。画面を開いてからデータが表示されるまでに起きることを、名前解決・TCP・TLS・HTTP・データベースという言葉を使って `ch01/notes.md` に書きます。エンジニアではない人が読んでも分かるように、それぞれに一言ずつ説明を添えてください。書いたものを公開するなら、仕事のアプリではなく、架空のアプリを題材にします。

### 1-2 ★ 3 つのサイトを測る

`curl -w` で好きなサイトを 3 つ、それぞれ 3 回ずつ測り、段階ごとの時間を表にまとめてください。

1. サイトごとに、一番時間がかかった段階はどれですか。
2. 2 回目以降で短くなった段階はありますか。理由も考えてください。

### 1-3 ★ わざと失敗させる

次のコマンドを 1 つずつ実行し、直後に `echo $?` で終了コードを確かめます。それぞれがどの段階の失敗なのか答えてください。

```bash
curl https://no-such-host.invalid/
curl http://127.0.0.1:59999/
curl https://expired.badssl.com/
curl -s -o /dev/null -w '%{http_code}\n' https://www.ruby-lang.org/no-such-page
```

`.invalid` は、存在しないことが決まっている名前です。[badssl.com](https://github.com/chromium/badssl.com) は、証明書の不具合を試すために公開されているサイトです。

### 1-4 ★★ URLSession で内訳を測る

アプリと同じ `URLSession` で、同じ URL を 2 回続けて呼び、内訳を測ります。Playground や Xcode のプロジェクトは要りません。次の内容を `ch01/metrics.swift` に保存すると、ターミナルだけで動きます。

```swift
// ch01/metrics.swift
import Foundation

final class MetricsLogger: NSObject, URLSessionTaskDelegate {
    // ここに urlSession(_:task:didFinishCollecting:) を書く
}

let url = URL(string: "https://example.com/")!
// 手元のキャッシュから返ると通信が起きないので、使わないように指定する
let request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData)
let logger = MetricsLogger()

for count in 1...2 {
    print("--- \(count) 回目 ---")
    _ = try await URLSession.shared.data(for: request, delegate: logger)
}
```

```bash
swift ch01/metrics.swift
```

`urlSession(_:task:didFinishCollecting:)` を実装し、本文の表の ① から ⑤ にかかった時間を表示してください。`isReusedConnection` と `networkProtocolName` も表示します。2 回目で省略された段階はどれですか。

**使い方のまとめ**

1 回の通信が終わると、`urlSession(_:task:didFinishCollecting:)` が呼ばれます。渡された `metrics` の `transactionMetrics` に、リクエストとレスポンスの 1 往復ごとの記録が入っています。① は、次のように書けます。

```swift
func urlSession(_ session: URLSession, task: URLSessionTask,
                didFinishCollecting metrics: URLSessionTaskMetrics) {
    for metric in metrics.transactionMetrics {
        if let start = metric.domainLookupStartDate,
           let end = metric.domainLookupEndDate {
            let seconds = end.timeIntervalSince(start)
            print("名前解決:", seconds * 1000, "ミリ秒")
        } else {
            print("名前解決: 省略")
        }
    }
}
```

- 時刻は、どれも `Date?`。通らなかった段階は `nil` になる
- `end.timeIntervalSince(start)`：2 つの時刻の差。単位は秒
- `metric.connectEndDate`：接続がすべて整った時刻。TLS の時間も入っているので、② の終わりには `secureConnectionStartDate` を使う
- `metric.isReusedConnection`：前の接続を使い回したら `true`
- `metric.networkProtocolName`：`h2` や `http/1.1` のような名前。型は `String?`

### 1-5 ★★ 報告から、調べる場所を決める

次の報告を受けました。それぞれ、どの段階から、何を調べ始めますか。理由も書いてください。

1. 社内の Wi-Fi でだけ API に繋がらない。携帯回線なら繋がる。エラーは -1001
2. 今朝から急に、全員のアプリで証明書のエラーが出る
3. 検証環境の API だけ -1003 になる
4. 自分の Mac で動かしている API に繋ぐと -1004 になる
5. 200 が返っているのに、一覧画面が空のまま

---

[前へ：第1部 ネットワークと HTTP](README.md) ｜ [目次](../README.md) ｜ [次へ：第2章 IP](ch02-ip.md)
