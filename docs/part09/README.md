# 第 9 部　品質と性能

## この部で学ぶこと

動くものは、もう作れます。この部では、**変えても壊れないこと**と、**増えても遅くならないこと**を身につけます。

![テストが支え、ワーカーが重い仕事を引き受け、キャッシュが同じ仕事を減らす](../images/part09-1.png)

仕事で書くコードの多くは、新しいものではなく、いまあるものを変えるコードです。安心して変えられるかどうかは、テストと、数字で決まります。

## 章の一覧と進捗チェック

本文を読み、★ と ★★ の演習を終えたらチェックを付けてください。

- [ ] [第43章 テスト戦略](ch43-test-strategy.md) 何を、どの大きさで、どの値で確かめるかを決められる
- [ ] [第44章 Rails のテスト](ch44-rails-testing.md) Rails のテストを種類ごとに書き分け、RSpec も読める
- [ ] [第45章 非同期処理](ch45-async-jobs.md) 重い仕事をあとに回し、失敗と 2 重の実行に備えられる
- [ ] [第46章 キャッシュ](ch46-caching.md) 古いものや他人のものを見せずに、キャッシュを使える
- [ ] [第47章 性能計測](ch47-performance.md) 遅い所を測って見つけ、直したことを数字で示せる
- [ ] [総合演習](capstone.md) 10 万件でも速いアプリにし、性能の報告書を書ける

答え合わせは [解答](answers.md) で行います。

## もっと深く学ぶための資料

| 資料 | 特徴 | 合う章 |
| --- | --- | --- |
| [Rails テスティングガイド](https://railsguides.jp/testing.html) | Rails に付いているテストの道具を、公式の説明で一通り読める | 43、44 |
| [Everyday Rails](https://leanpub.com/everydayrailsrspec-jp) | RSpec で Rails のテストを書く、日本語で読める本。Rails 7.1 向けだが、考え方はいまも同じ | 44 |
| [Active Job の基礎](https://railsguides.jp/active_job_basics.html) | ジョブの書き方と Solid Queue の設定 | 45 |
| [Rails のキャッシュ機構](https://railsguides.jp/caching_with_rails.html) | キャッシュの種類と、キーの作られ方 | 46 |
| [HTTP キャッシュ（MDN）](https://developer.mozilla.org/ja/docs/Web/HTTP/Guides/Caching) | `Cache-Control` の組み合わせを、場面ごとに説明 | 46 |
| [Use The Index, Luke](https://use-the-index-luke.com/ja)（日本語） | インデックスを、開発者の目で学ぶ。Web で読める | 47 |
| [k6 のドキュメント](https://grafana.com/docs/k6/latest/)（英語） | 負荷試験の書き方 | 47 |

---

[前へ：第8部 解答](../part08/answers.md) ｜ [目次](../README.md) ｜ [次へ：第43章 テスト戦略](ch43-test-strategy.md)
