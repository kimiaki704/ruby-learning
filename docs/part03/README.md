# 第 3 部　Web サーバーと Rack

## この部で学ぶこと

第 1 部で HTTP サーバーを、第 2 部で Ruby を学びました。この部では、その間を埋めます。1 人ずつしか相手にできないサーバーから始めて、Rails に似た小さなフレームワークまでを、自分の手で積み上げます。

![第 14 章の並行処理から、Rack、ルーターとビュー、コントローラへと下から順に積み上げる](../images/part03-1.png)

作るフレームワークの名前は Mikan です。使える機能は少なくても、骨組みは Rails と同じです。第 5 部で Rails を学ぶとき、「あの処理のことだ」と思い当たる場面が増えます。

ライブラリは、`puma`・`rack`・`rack-session` の 3 つだけを使います。

## 章の一覧と進捗チェック

本文を読み、★ と ★★ の演習を終えたらチェックを付けてください。

- [ ] [第14章 並行処理](ch14-concurrency.md) 競合状態を見つけて直し、Puma のプロセス数とスレッド数を計算できる
- [ ] [第15章 Rack](ch15-rack.md) Rack アプリとミドルウェアを書き、順番の意味を説明できる
- [ ] [第16章 ルーティングとビュー](ch16-routing-views.md) パスから値を取り出し、エスケープを忘れない仕組みで HTML を返せる
- [ ] [第17章 ミニフレームワーク](ch17-mini-framework.md) コントローラとセッションの仕組みを説明し、Rails のソースを探せる
- [ ] [総合演習](capstone.md) 受け入れテストに合格するメモ帳アプリを書ける

答え合わせは [解答](answers.md) で行います。

## もっと深く学ぶための資料

| 資料 | 特徴 | 合う章 |
| --- | --- | --- |
| [Rack の仕様](https://github.com/rack/rack/blob/main/SPEC.rdoc)（英語） | 約束の全文。短いので、一度通して読む価値がある | 15 |
| [Puma の設計](https://github.com/puma/puma/blob/main/docs/architecture.md)（英語） | リアクターとスレッドプールの図がある | 14 |
| [Rails をアプリケーションサーバーに合わせる](https://guides.rubyonrails.org/tuning_performance_for_deployment.html)（英語） | スレッド数の決め方を、Rails の開発者が説明した公式の手引き | 14 |
| [MDN のセキュリティ](https://developer.mozilla.org/ja/docs/Web/Security) | XSS や CSRF を、ブラウザの側から説明 | 16、17 |

---

[前へ：第2部 解答](../part02/answers.md) ｜ [目次](../README.md) ｜ [次へ：第14章 並行処理](ch14-concurrency.md)
