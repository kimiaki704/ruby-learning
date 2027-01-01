# 第 10 部　本番運用と卒業制作

## この部で学ぶこと

作ったものを、ほかの人が使える場所へ出し、動かし続けます。そして最後に、**自分のサービス**を、企画から公開まで通します。

![手元のコードが、CI とイメージを通ってサーバーに届き、見張りが次の直しにつなげる](../images/part10-1.png)

出すことは、終わりではありません。壊れたら気づき、戻し、直して、また出す。この輪を、小さく速く回せるようになることが、この部の目標です。

## 章の一覧と進捗チェック

本文を読み、★ と ★★ の演習を終えたらチェックを付けてください。

- [ ] [第48章 Linux とプロセス](ch48-linux.md) Linux のサーバーに入り、アプリを安全に動かし続けられる
- [ ] [第49章 コンテナ](ch49-containers.md) アプリを、動く環境ごと 1 つのイメージにできる
- [ ] [第50章 CI/CD とデプロイ](ch50-cicd-deploy.md) テストを通ったものだけを、止めずに出し、すぐ戻せる
- [ ] [第51章 監視と障害対応](ch51-monitoring.md) 利用者より先に気づき、決めた順番で止め、振り返れる
- [ ] [補講 写真を預かる](extra-photos.md) 大きなファイルを、アプリのサーバーを通さずに、安全に預かれる（写真を扱う人だけ）
- [ ] [第52章 卒業制作](ch52-graduation.md) 自分のサービスを公開し、選んだ理由を話せる

答え合わせと、卒業制作の見本は [解答](answers.md) にあります。

第 48 章で作る練習用のサーバーは、第 50 章でも使います。Mac の中で動くので、費用はかかりません。公開するときにだけ、サーバーとドメインを借ります。

## もっと深く学ぶための資料

| 資料 | 特徴 | 合う章 |
| --- | --- | --- |
| [［試して理解］Linux のしくみ](https://gihyo.jp/book/2022/978-4-297-13148-7)（武内覚） | プロセス、メモリー、コンテナを、実験と図で確かめながら読める | 48、49 |
| [Dockerfile のベストプラクティス](https://docs.docker.com/build/building/best-practices/)（英語） | イメージを小さく、安全にする書き方の、公式のまとめ | 49 |
| [Kamal のドキュメント](https://kamal-deploy.org/docs/configuration/overview/)（英語） | `deploy.yml` に書けることの全部 | 50 |
| [GitHub Actions を安全に使う](https://docs.github.com/ja/actions/reference/security/secure-use) | 版の固定、権限、秘密の値の扱い | 50 |
| [入門 監視](https://www.oreilly.com/library/view/-/9784873118642/)（Mike Julian） | 何を見て、いつ知らせるかを、短く学べる | 51 |
| [Site Reliability Engineering](https://sre.google/sre-book/table-of-contents/)（英語） | Google が公開している本。6 章「監視」、15 章「振り返り」から読む | 51 |

---

[前へ：第9部 解答](../part09/answers.md) ｜ [目次](../README.md) ｜ [次へ：第48章 Linux とプロセス](ch48-linux.md)
