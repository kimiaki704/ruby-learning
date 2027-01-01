# 第 7 部　API と認証・認可

## この部で学ぶこと

アプリ開発の経験が、いちばん生きる部です。いつも使う側だった API を、こんどは作る側から見ます。第 5、6 部のタスク管理アプリに、iOS や Flutter から使う入口を足し、ログインと権限を付けます。

![ブラウザは Cookie、アプリはトークンで話す。外の Google・Apple、通知のサーバーともつながる](../images/part07-1.png)

ログインが付くと、アプリは「みんなで同じものを見る」から、「自分のものだけが見える」に変わります。ここから先は、公開しても恥ずかしくない作りを目指します。

## 章の一覧と進捗チェック

本文を読み、★ と ★★ の演習を終えたらチェックを付けてください。

- [ ] [第35章 API 設計](ch35-api-design.md) アプリの画面から、長く使える API の形を決められる
- [ ] [第36章 API の実装とスキーマ](ch36-api-implementation.md) JSON API を作り、説明書と照らし合わせるテストを書ける
- [ ] [第37章 認証](ch37-authentication.md) パスワードとトークンを安全に扱い、画面とアプリの両方でログインできる
- [ ] [第38章 OAuth と OpenID Connect](ch38-oauth-oidc.md) 「Google でログイン」の裏側を説明し、自分のアプリに足せる
- [ ] [第39章 認可とアプリ連携](ch39-authorization.md) 見てよいもの、してよいことを守り、通知を送れる
- [ ] [総合演習](capstone.md) 自分のサーバーにつながる、iOS か Flutter のアプリが動く

答え合わせは [解答](answers.md) で行います。

## もっと深く学ぶための資料

| 資料 | 特徴 | 合う章 |
| --- | --- | --- |
| [Google の API 設計ガイド](https://docs.cloud.google.com/apis/design?hl=ja) | 大きな会社の決まりを、理由と一緒に読める日本語の資料 | 35、36 |
| [OpenAPI の学習サイト](https://learn.openapis.org/)（英語） | 説明書の書き方を、最初から順に学べる | 36 |
| [OWASP の認証の早見表](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html)（英語） | してよいこと、いけないことの一覧。困ったときに引く | 37 |
| [passkeys.dev](https://passkeys.dev/)（英語） | パスキーを入れるための手引き | 37 |
| [OAuth 2.0 Simplified](https://www.oauth.com/)（英語） | OAuth の流れを、図と例で説明した本。Web で読める | 38 |
| [Apple の通知の説明](https://developer.apple.com/documentation/usernotifications/setting-up-a-remote-notification-server)（英語） | サーバーから APNs へ送るための公式の説明 | 39 |

---

[前へ：第6部 解答](../part06/answers.md) ｜ [目次](../README.md) ｜ [次へ：第35章 API 設計](ch35-api-design.md)
