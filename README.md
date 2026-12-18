# CredentialTool

資格情報の更新確認ツールです。各種IT資格・認定機関の公式ニュースやブログ・RSSを定期スクレイピングし、未連携の新着情報を Slack へ自動通知します。

## 主な機能

- **複数サイトの一括巡回（計12サイト）**: 公式サイトの HTML・JSON・RSS フィードから新着情報（日付・タイトル・説明・URL）を抽出
- **条件フィルタリング・書式整形**: サイトごとのタイトル/カテゴリ条件による絞り込み、および日付表記の `YYYY年M月D日` 統一
- **Slack 通知（引用スタイル）**: 未連携の新着情報のみを指定フォーマットで周知用チャンネルへ投稿
- **重複投稿・古い記事の投稿防止**: `PropertiesService`（`StateService`）にサイト別のプロパティ（`POSTED_NEWS_KEYS_<siteId>`、1サイトあたり最大50件・9KB制限内）で投稿済みキーを保持し、さらに過去7日より古い記事は未記録であっても投稿対象から除外（日付不明の記事は除く）
- **エラー集約通知**: HTTP ステータス異常（200以外）やパースエラーを収集し、エラー報告用 Webhook へまとめて通知
- **平日定期実行**: GAS の時間主導型トリガーにより、平日（月〜金）午前9時台に自動実行

## 前提条件・準備

- **Google Apps Script（GAS）環境**: スクリプトの配置および定期実行トリガーの設定用
- **Slack Incoming Webhook（2種類）**:
  - 通知用チャンネル（`#all-資格情報変更通知`）向けの Webhook URL（`SLACK_WEBHOOK_URL_NOTIFY`）
  - エラー報告先（`CWC_堀場義弘` DM等）向けの Webhook URL（`SLACK_WEBHOOK_URL_ERROR`）
- **Google Sheets プラグイン (`antigravity-plugins-official/plugin/gsheets`)**:
  - 対象資格一覧のスプレッドシートはアクセス権限が管理されているため、AIエージェントから直接スプレッドシートの参照や同期・更新を行うには、Antigravity の **Google Sheets プラグイン** を追加し、対象シートへのアクセス権を持つ Google アカウントでサインイン（連携）する必要があります。

## 対象の情報取得元（計12サイト）

1. IPA 独立行政法人情報処理推進機構（新着情報）
2. AWS Training and Certification ブログ（日本語）
3. 近日公開の AWS 認定（AWS Certification Coming Soon）
4. Google Cloud 公式ブログ（トレーニングと認定）
5. The Skills Hub Blog（Microsoft Community Hub）
6. Oracle認定資格ニュース from Googleニュース
7. LinuC ニュース・トピックス一覧
8. LPI 公式ブログ・記事一覧（日本語）
9. Learn with Cisco - Cisco Blogs
10. CompTIA プレスリリース（日本語公式）
11. CLOUD NATIVE COMPUTING FOUNDATION - Announcements
12. Cirtify お知らせ一覧

※ 各サイトの URL・`from` 文言・抽出フィルタ条件の詳細は [docs/01_overview.md](docs/01_overview.md) を参照してください。

## フォルダー構成

```text
src/
  gas/       Google Apps Script ソース（Config.js, Scrapers.js, SlackService.js, StateService.js, Main.js, IpaScraper.js）
test/
  gas/       テストコード（local_test.js, TestScrapers.js, TestIpaScraper.js）
docs/        設計・運用ドキュメント（01_overview.md, 02_gas_setup_guide.md, sample_gcp.html）
```

## セットアップ・運用手順

詳細な手順は [docs/02_gas_setup_guide.md](docs/02_gas_setup_guide.md) を参照してください。

1. `src/gas/` 配下の各 `.js` ファイルを GAS プロジェクトに `.gs` として配置します。
2. GAS の「プロジェクトの設定」→「スクリプト プロパティ」に `SLACK_WEBHOOK_URL_NOTIFY` と `SLACK_WEBHOOK_URL_ERROR` を登録します。
3. `checkConfiguration` で設定を確認し、`setDailyWeekdayTrigger` を実行して平日9:00の定期実行トリガーを登録します。

## テスト・検証

- **ローカル単体テスト（Node.js）**:
  ```bash
  node test/gas/local_test.js
  ```
- **GAS エディタ上でのテスト**:
  - `testScrapeAllSites()`（[test/gas/TestScrapers.js](test/gas/TestScrapers.js)）: 全サイトの取得・フィルタ結果と Slack 投稿フォーマットをログ出力（Slack 送信なし）
  - `testAggregatedErrorNotification()`（[test/gas/TestScrapers.js](test/gas/TestScrapers.js)）: エラー集約通知の送信テスト

※ 検証基準およびコーディング規約の詳細は [AGENTS.md](AGENTS.md) を参照してください。

## ドキュメント

- [処理概要（要件・情報取得元一覧）](docs/01_overview.md)
- [GAS セットアップ手順書](docs/02_gas_setup_guide.md)
- [検証方法・コーディング規約（AGENTS.md）](AGENTS.md)
