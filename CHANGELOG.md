# Changelog

このプロジェクトの主要な変更点はすべてこのファイルに記録されます。

本ファイルのフォーマットは [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) に準拠しており、バージョニングは [Semantic Versioning](https://semver.org/spec/v2.0.0.html) に従います。
各エントリには対応する GitHub Pull Request および Issue へのクリック可能なリンクを付与しており、開発者および AI エージェントが過去の変更経緯や設計コンテキストを迅速に追跡できるようにしています。

## [Unreleased]
> **Status**: Unreleased (not yet tagged or published)

現在、未リリースの変更はありません。

## [v2.2.6] - 2026-12-04
> **Status**: Released ([GitHub Release](https://github.com/sawarame/Nickmark/releases/tag/v2.2.6) | Tag: `v2.2.6`)

### Added
- **URL・ドメイン直接オープンと Web 検索表示順整理**: 入力された URL・ドメイン（`http(s)://`、一般ドメイン、`localhost`、IPv4 / IPv6）を直接開く機能を追加し、Web 検索候補の表示位置をブックマーク直下（開いているタブ・ブラウザ履歴の上）へ変更 ([PR #84](https://github.com/sawarame/Nickmark/pull/84), [Issue #83](https://github.com/sawarame/Nickmark/issues/83))
- **デフォルト検索エンジンフォールバック検索**: 通常検索でブックマーク候補が 0 件のときに、`chrome.search` API を用いてブラウザのデフォルト検索エンジンで検索できる機能および設定トグルを追加 ([PR #82](https://github.com/sawarame/Nickmark/pull/82), [Issue #81](https://github.com/sawarame/Nickmark/issues/81))

## [v2.2.5] - 2026-12-03
> **Status**: Released ([GitHub Release](https://github.com/sawarame/Nickmark/releases/tag/v2.2.5) | Tag: `v2.2.5`)

### Added
- **ポップアップ検索モード切替**: 検索入力が空の状態で `Tab` キーを押すことで検索モードを切り替えられる機能を追加 ([PR #80](https://github.com/sawarame/Nickmark/pull/80), [Issue #79](https://github.com/sawarame/Nickmark/issues/79))

## [v2.2.4] - 2026-12-02
> **Status**: Released ([GitHub Release](https://github.com/sawarame/Nickmark/releases/tag/v2.2.4) | Tag: `v2.2.4`)

### Added
- **新しいタブ検索ページ（オプトイン）**: 新しいタブを開いた際に Nickmark の検索ページを表示できるオプトイン機能を追加 ([PR #78](https://github.com/sawarame/Nickmark/pull/78), [Issue #77](https://github.com/sawarame/Nickmark/issues/77))

## [v2.2.3] - 2026-11-28
> **Status**: Released ([GitHub Release](https://github.com/sawarame/Nickmark/releases/tag/v2.2.3) | Tag: `v2.2.3`)

### Added
- **開いているタブ検索セクション**: ポップアップ検索候補のブックマークとブラウザ履歴の間に「開いているタブ」検索セクションを追加 ([PR #76](https://github.com/sawarame/Nickmark/pull/76), [Issue #74](https://github.com/sawarame/Nickmark/issues/74))
- **既存タブへのフォーカス移動**: 同じ URL を開いている既存タブがある場合に新規遷移せずそのタブへ移動する機能を追加 ([PR #75](https://github.com/sawarame/Nickmark/pull/75), [Issue #73](https://github.com/sawarame/Nickmark/issues/73))
- **紹介ランディングページ**: `/docs` 配下に Nickmark 拡張機能の紹介ページ（LP）を作成 ([PR #72](https://github.com/sawarame/Nickmark/pull/72), [Issue #71](https://github.com/sawarame/Nickmark/issues/71))

## [v2.2.2] - 2026-11-26
> **Status**: Released ([GitHub Release](https://github.com/sawarame/Nickmark/releases/tag/v2.2.2) | Tag: `v2.2.2`)

### Changed
- **設定画面トースト配色**: 設定画面の成功トースト色を選択中のテーマカラーに連動するよう変更 ([PR #69](https://github.com/sawarame/Nickmark/pull/69), [Issue #68](https://github.com/sawarame/Nickmark/issues/68))

### Fixed
- **グレーテーマの視認性**: グレーテーマ選択時のフォーカス色およびハイライト色を視認性の高い濃いトーンへ調整 ([PR #70](https://github.com/sawarame/Nickmark/pull/70), [Issue #66](https://github.com/sawarame/Nickmark/issues/66))

## [v2.2.1] - 2026-11-23
> **Status**: Released ([GitHub Release](https://github.com/sawarame/Nickmark/releases/tag/v2.2.1) | Tag: `v2.2.1`)

### Changed
- **一覧画面ヘッダ簡素化**: ブックマーク管理画面（`list.html`）のヘッダ見出しを「Nickmark」のみに簡素化 ([PR #63](https://github.com/sawarame/Nickmark/pull/63), [Issue #62](https://github.com/sawarame/Nickmark/issues/62))

### Fixed
- **マウス静止時の誤フォーカス防止**: ポップアップ候補表示時にマウスカーソルが静止している場合、カーソル位置の候補へ意図せずフォーカスが移らないよう修正 ([PR #65](https://github.com/sawarame/Nickmark/pull/65), [Issue #64](https://github.com/sawarame/Nickmark/issues/64))

## [v2.2.0] - 2026-11-23
> **Status**: Released ([GitHub Release](https://github.com/sawarame/Nickmark/releases/tag/v2.2.0) | Tag: `v2.2.0`)

### Added
- **多言語対応拡充**: 中国語（簡体字・繁体字）および韓国語への多言語対応と、設定画面での言語自動判定／手動切替機能を追加 ([PR #61](https://github.com/sawarame/Nickmark/pull/61), [Issue #60](https://github.com/sawarame/Nickmark/issues/60))

## [v2.1.1] - 2026-11-22
> **Status**: Released ([GitHub Release](https://github.com/sawarame/Nickmark/releases/tag/v2.1.1) | Tag: `v2.1.1`)

### Added
- **テーマカラー選択**: 設定画面から定番 6 色のテーマカラーを選択・適用できる機能を追加 ([PR #59](https://github.com/sawarame/Nickmark/pull/59), [Issue #55](https://github.com/sawarame/Nickmark/issues/55))

## [v2.1.0] - 2026-11-21
> **Status**: Released ([GitHub Release](https://github.com/sawarame/Nickmark/releases/tag/v2.1.0) | Tag: `v2.1.0`)

### Added
- **セミコロンによるコマンド起動とバリデーション**: `;`（セミコロン）でもコマンドモードを起動できるようにし、ニックネームの禁止文字バリデーションを追加 ([PR #58](https://github.com/sawarame/Nickmark/pull/58), [Issue #57](https://github.com/sawarame/Nickmark/issues/57))
- **検索エンジンプリセット拡充**: 定番プリセットに主要な検索エンジン 5 件を追加 ([PR #56](https://github.com/sawarame/Nickmark/pull/56), [Issue #54](https://github.com/sawarame/Nickmark/issues/54))

### Changed
- **ポップアップ起動の高速化**: コマンドパレット型ポップアップを開く際の遅延を解消 ([PR #53](https://github.com/sawarame/Nickmark/pull/53), [Issue #52](https://github.com/sawarame/Nickmark/issues/52))

### Removed
- **Omnibox 機能の廃止**: Chrome の `omnibox` 機能および関連権限・リソースを廃止し、インストール直後の「nm + Tab」標準案内表示を解消 ([PR #51](https://github.com/sawarame/Nickmark/pull/51), [Issue #21](https://github.com/sawarame/Nickmark/issues/21))

### Fixed
- **コマンドモードアイコン表示**: コマンドモード時のアイコンの色とサイズを検索（虫眼鏡）アイコンと統一 ([PR #50](https://github.com/sawarame/Nickmark/pull/50), [Issue #49](https://github.com/sawarame/Nickmark/issues/49))

## [v2.0.8] - 2026-11-20
> **Status**: Released ([GitHub Release](https://github.com/sawarame/Nickmark/releases/tag/v2.0.8) | Tag: `v2.0.8`)

### Added
- **既登録ページの通知バナー**: ポップアップで `:add` 入力時に、現在のページがすでにブックマーク済みであることを知らせる通知バナーを表示 ([PR #48](https://github.com/sawarame/Nickmark/pull/48), [Issue #46](https://github.com/sawarame/Nickmark/issues/46))
- **HTML リンクコピープリセット**: ページタイトルと URL を HTML 形式でクリップボードへコピーする `htmllink` プリセットを追加 ([PR #44](https://github.com/sawarame/Nickmark/pull/44), [Issue #43](https://github.com/sawarame/Nickmark/issues/43))

### Removed
- **`:open` コマンドの廃止**: 役割が重複していた `:open` コマンドを廃止 ([PR #47](https://github.com/sawarame/Nickmark/pull/47), [Issue #40](https://github.com/sawarame/Nickmark/issues/40))

### Fixed
- **ニックネーム・フォルダ名のスペース入力制限**: 一覧画面のニックネームおよびフォルダ名入力欄でスペース文字が入力できないよう制限 ([PR #45](https://github.com/sawarame/Nickmark/pull/45), [Issue #38](https://github.com/sawarame/Nickmark/issues/38))

## [v2.0.7] - 2026-11-19
> **Status**: Released ([GitHub Release](https://github.com/sawarame/Nickmark/releases/tag/v2.0.7) | Tag: `v2.0.7`)

### Added
- **新しいタブでの遷移挙動設定**: 「デフォルトで別タブで開く」有効時でも、現在が新しいタブページの場合は現在のタブで開く設定を追加 ([PR #42](https://github.com/sawarame/Nickmark/pull/42), [Issue #39](https://github.com/sawarame/Nickmark/issues/39))
- **フォルダ途中名での検索・一括オープン**: フルパス以外の中間フォルダ名でもフォルダ一括オープン候補を検索できるようにし、アルファベット順表示に対応 ([PR #41](https://github.com/sawarame/Nickmark/pull/41), [Issue #37](https://github.com/sawarame/Nickmark/issues/37))

## [v2.0.6] - 2026-11-18
> **Status**: Released ([GitHub Release](https://github.com/sawarame/Nickmark/releases/tag/v2.0.6) | Tag: `v2.0.6`)

### Added
- **別タブ優先オープン設定**: 設定画面にブックマークをデフォルトで新しいタブで開くオプションを追加 ([PR #35](https://github.com/sawarame/Nickmark/pull/35), [Issue #33](https://github.com/sawarame/Nickmark/issues/33))

### Changed
- **基礎ドキュメント整理**: Spec Kit 関連ファイルおよび不要スキルを削除し、基礎ドキュメントを最新化 ([PR #34](https://github.com/sawarame/Nickmark/pull/34))

### Fixed
- **`mdlink` プリセットのクリップボードコピー**: ポップアップから `mdlink` ブックマークレットを実行した際に正しくクリップボードへコピーされるよう修正 ([PR #36](https://github.com/sawarame/Nickmark/pull/36), [Issue #32](https://github.com/sawarame/Nickmark/issues/32))

## [v2.0.5] - 2026-11-17
> **Status**: Released ([GitHub Release](https://github.com/sawarame/Nickmark/releases/tag/v2.0.5) | Tag: `v2.0.5`)

### Added
- **ブックマーク一覧の列フィルター**: 管理画面のニックネーム・タイトル・URL 列に対するフィルター検索機能を追加 ([PR #31](https://github.com/sawarame/Nickmark/pull/31), [Issue #29](https://github.com/sawarame/Nickmark/issues/29))
- **定番プリセット機能**: よく使う動的 URL（`%s`）やブックマークレットを選択して登録できるプリセット機能を追加 ([PR #30](https://github.com/sawarame/Nickmark/pull/30), [Issue #28](https://github.com/sawarame/Nickmark/issues/28))

### Fixed
- **コマンド入力時のアイコン表示**: コマンド入力モード時の検索欄および候補一覧におけるコマンドアイコン表示を修正 ([PR #27](https://github.com/sawarame/Nickmark/pull/27), [Issue #26](https://github.com/sawarame/Nickmark/issues/26))

## [v2.0.4] - 2026-11-17
> **Status**: Released ([GitHub Release](https://github.com/sawarame/Nickmark/releases/tag/v2.0.4) | Tag: `v2.0.4`)

### Added
- **ブックマークインポート機能**: Nickmark 形式の JSON ファイルおよび Chrome ブックマーク HTML ファイルからのインポート機能を実装 ([PR #25](https://github.com/sawarame/Nickmark/pull/25), [Issue #23](https://github.com/sawarame/Nickmark/issues/23))

### Fixed
- **ダークモードの視認性修正**: ダークモード時の設定画面・ブックマーク一覧画面における背景色と文字色のコントラストを修正 ([PR #24](https://github.com/sawarame/Nickmark/pull/24), [Issue #22](https://github.com/sawarame/Nickmark/issues/22))

## [v2.0.3] - 2026-11-16
> **Status**: Released ([GitHub Release](https://github.com/sawarame/Nickmark/releases/tag/v2.0.3) | Tag: `v2.0.3`)

### Added
- **ブックマーク一覧の並び替え**: 管理画面で最終使用日時および利用スコアによる並び替え機能を実装 ([PR #20](https://github.com/sawarame/Nickmark/pull/20), [Issue #18](https://github.com/sawarame/Nickmark/issues/18))
- **ポップアップのランダム Tips 表示**: ポップアップ起動直後の空白領域に操作 Tips をランダム表示し、クリックで切り替えられる機能を実装 ([PR #19](https://github.com/sawarame/Nickmark/pull/19), [Issue #17](https://github.com/sawarame/Nickmark/issues/17))

## [v2.0.2] - 2026-11-15
> **Status**: Released ([GitHub Release](https://github.com/sawarame/Nickmark/releases/tag/v2.0.2) | Tag: `v2.0.2`)

### Changed
- **一覧テーブルのレイアウト改善とインライン編集**: 管理画面（`list.html`）の列幅固定・URL 1 行省略表示を適用し、編集ポップアップに代わるクリックによるインライン編集を実装 ([PR #16](https://github.com/sawarame/Nickmark/pull/16))

## [v2.0.1] - 2026-11-14
> **Status**: Released ([GitHub Release](https://github.com/sawarame/Nickmark/releases/tag/v2.0.1) | Tag: `v2.0.1`)

### Added
- **ブラウザ履歴検索（オプトイン）**: `optional_permissions`（`history`）を用いたオプトイン方式のブラウザ閲覧履歴検索をポップアップ候補へ追加 ([PR #15](https://github.com/sawarame/Nickmark/pull/15))

## [v2.0.0] - 2026-11-14
> **Status**: Released ([GitHub Release](https://github.com/sawarame/Nickmark/releases/tag/v2.0.0) | Tag: `v2.0.0`)

### Changed
- **コマンドパレット型ポップアップへの全面移行**: ポップアップ（`popup.html`）を従来の登録フォームから検索・動的 URL・ブックマークレット・コマンド実行を統合したコマンドパレット型ランチャーへ刷新し、オムニボックスへ移行案内を追加 ([PR #14](https://github.com/sawarame/Nickmark/pull/14))

## [v1.4.2] - 2026-11-10
> **Status**: Released ([GitHub Release](https://github.com/sawarame/Nickmark/releases/tag/v1.4.2) | Tag: `v1.4.2`)

### Fixed
- **フォルダ一括オープンの対象絞り込み**: フォルダ一括オープン時に同名の単体ブックマークが誤って開かれないよう除外 ([PR #13](https://github.com/sawarame/Nickmark/pull/13))

## [v1.4.1] - 2026-11-09
> **Status**: Released ([GitHub Release](https://github.com/sawarame/Nickmark/releases/tag/v1.4.1) | Tag: `v1.4.1`)

### Added
- **一覧タブの自動更新と通知配信改善**: ブックマーク追加時に開いている管理画面タブを自動更新し、トースト通知を確実に配送するよう改善 ([PR #12](https://github.com/sawarame/Nickmark/pull/12))

### Fixed
- **先頭スラッシュ付きニックネームの正規化**: 先頭に `/` を含むニックネームの正規化とフォルダ認識に関する不具合を修正 ([PR #11](https://github.com/sawarame/Nickmark/pull/11))

## [v1.4.0] - 2026-11-08
> **Status**: Released ([GitHub Release](https://github.com/sawarame/Nickmark/releases/tag/v1.4.0) | Tag: `v1.4.0`)

### Added
- **フォルダ管理・一括オープン機能**: スラッシュ区切りによるブックマークのフォルダ分け管理およびオムニボックスからのフォルダ一括オープン機能を実装（登録フォームのレイアウト崩れ修正を含む） ([PR #10](https://github.com/sawarame/Nickmark/pull/10))

## [v1.3.0] - 2026-11-08
> **Status**: Released ([GitHub Release](https://github.com/sawarame/Nickmark/releases/tag/v1.3.0) | Tag: `v1.3.0`)

### Added
- **ショートカットによるクイック登録**: キーボードショートカットからポップアップを開きブックマークを素早く登録できる機能を追加 ([PR #9](https://github.com/sawarame/Nickmark/pull/9))
- **開発フレームワーク整備**: Spec Kit の導入およびプロジェクト憲章・開発ガードレールを整備 ([PR #8](https://github.com/sawarame/Nickmark/pull/8))

## [v1.2.0] - 2026-11-03
> **Status**: Released ([GitHub Release](https://github.com/sawarame/Nickmark/releases/tag/v1.2.0) | Tag: `v1.2.0`)

### Added
- **ブックマークレット実行対応**: `chrome.userScripts` API を用いた `javascript:` ブックマークレットの登録・実行に対応 ([PR #6](https://github.com/sawarame/Nickmark/pull/6))
- **オムニボックス検索・コマンド強化**: ゼロ幅文字エンコーディングを用いたオムニボックス候補識別とブックマーク解決ロジックを強化 ([PR #5](https://github.com/sawarame/Nickmark/pull/5))

### Changed
- **拡張機能アイコン刷新**: 拡張機能アイコンのデザインを刷新し、`icon.svg` からの自動生成に対応 ([PR #7](https://github.com/sawarame/Nickmark/pull/7))

## [v1.1.2] - 2026-10-31
> **Status**: Released ([GitHub Release](https://github.com/sawarame/Nickmark/releases/tag/v1.1.2) | Tag: `v1.1.2`)

### Fixed
- **オムニボックスのフリーズ解消**: アドレスバー入力時に発生していたフリーズ・タイムアウトを解消 ([PR #3](https://github.com/sawarame/Nickmark/pull/3))

### Security
- **依存パッケージの脆弱性修正**: `sharp` を `0.35.5` へ更新して既知の脆弱性を修正 ([PR #4](https://github.com/sawarame/Nickmark/pull/4))

## [v1.1.1] - 2026-10-24
> **Status**: Released ([GitHub Release](https://github.com/sawarame/Nickmark/releases/tag/v1.1.1) | Tag: `v1.1.1`)

### Changed
- **管理画面・設定画面の UI 改善**: ブックマーク一覧画面と設定画面の UI を改善し、編集ダイアログの多言語対応を追加 ([PR #1](https://github.com/sawarame/Nickmark/pull/1))

### Fixed
- **オムニボックスのコマンド確定表示**: スペース入力によるコマンド確定時に実行表示へ正しく切り替わるよう修正 ([PR #2](https://github.com/sawarame/Nickmark/pull/2))

## [v1.1.0] - 2026-05-25
> **Status**: Released ([GitHub Release](https://github.com/sawarame/Nickmark/releases/tag/v1.1.0) | Tag: `v1.1.0`)

### Added
- **ブックマーク一覧の Favicon・リンク対応**: URL 列への Favicon 表示およびクリック可能なリンク化を実装（PR 運用導入前の直接コミットによる変更）

### Changed
- **ディレクトリ構成整理**: 拡張機能パッケージディレクトリを `Nickmark` から `package` へリネームし、仕様書（`.context/spec.md`）を更新

## [v1.0.14] - 2026-05-23
> **Status**: Released ([GitHub Release](https://github.com/sawarame/Nickmark/releases/tag/v1.0.14) | Tag: `v1.0.14`)

### Fixed
- **公開ワークフロー調整**: Chrome ウェブストア公開ワークフローのアップロードコマンドから自動公開フラグを削除

## [v1.0.13] - 2026-05-23
> **Status**: Released ([GitHub Release](https://github.com/sawarame/Nickmark/releases/tag/v1.0.13) | Tag: `v1.0.13`)

### Changed
- **公開ワークフロー設定**: Chrome ウェブストア公開ワークフローへ `PUBLISHER_ID` を追加

## [v1.0.12] - 2026-05-23
> **Status**: Released ([GitHub Release](https://github.com/sawarame/Nickmark/releases/tag/v1.0.12) | Tag: `v1.0.12`)

### Added
- **ピン留め機能と自動公開 CI**: ブックマークのピン留め機能・更新通知連携および Chrome ウェブストア公開用 GitHub Actions ワークフローを追加

### Fixed
- **パッケージ名の正規化**: `package.json` / `package-lock.json` のパッケージ名を小文字に正規化

## [v1.0.11] - 2026-05-18
> **Status**: Tagged only — not yet published as a GitHub Release (Tag: `v1.0.11`)

### Changed
- **同期エラーハンドリングとドキュメント**: 同期エラー処理の改善、コマンドエイリアス案内および `contextMenus` 権限説明を更新

## [v1.0.10] - 2026-05-17
> **Status**: Tagged only — not yet published as a GitHub Release (Tag: `v1.0.10`)

### Added
- **Google アカウント同期機能**: データ移行・競合解決ダイアログを備えた `chrome.storage.sync` 同期機能およびヘルプ用コンテキストメニューを追加

## [v1.0.9] - 2026-05-16
> **Status**: Tagged only — not yet published as a GitHub Release (Tag: `v1.0.9`)

### Added
- **`:addall` コマンド**: 現在のウィンドウで開いている全タブを一括登録する `:addall` コマンドを追加

## [v1.0.8] - 2026-05-16
> **Status**: Tagged only — not yet published as a GitHub Release (Tag: `v1.0.8`)

### Added
- **`:help` コマンド**: ロケールに応じたヘルプページを開く `:help` コマンドとコマンドドキュメントを追加

## [v1.0.7] - 2026-05-16
> **Status**: Tagged only — not yet published as a GitHub Release (Tag: `v1.0.7`)

### Added
- **設定画面と `:open` コマンド**: 日英多言語対応の設定画面（Preferences）および `:open` コマンドを追加

## [v1.0.6] - 2026-05-15
> **Status**: Tagged only — not yet published as a GitHub Release (Tag: `v1.0.6`)

### Added
- **ブックマーク一覧画面**: `List` コンポーネントによるブックマーク管理 UI を実装

### Changed
- **コマンド名変更**: 管理画面を開くコマンドを `:opt` / `:list` から `:ls` へ変更

### Fixed
- **トースト通知のフォールバック**: スクリプト実行権限のないページでのトースト通知処理を修正

## [v1.0.5] - 2026-05-13
> **Status**: Tagged only — not yet published as a GitHub Release (Tag: `v1.0.5`)

### Added
- **ブックマーク編集・JSON 管理**: 編集ダイアログおよび `vue3-ts-jsoneditor` を用いた JSON 一括管理機能を実装

## [v1.0.4] - 2026-05-13
> **Status**: Tagged only — not yet published as a GitHub Release (Tag: `v1.0.4`)

### Changed
- **バージョン更新**: マニフェストおよびパッケージのバージョンを `1.0.4` へ更新

## [v1.0.3] - 2026-05-11
> **Status**: Tagged only — not yet published as a GitHub Release (Tag: `v1.0.3`)

### Changed
- **オムニボックス候補・削除コマンド改善**: オムニボックス候補のタイトル／URL サマリー表示の強化、URL 指定付き削除コマンドの拡張、および `:option` から `:opt` へのコマンド名変更を実施

## [v1.0.2] - 2026-05-10
> **Status**: Tagged only — not yet published as a GitHub Release (Tag: `v1.0.2`)

### Changed
- **URL 比較・削除ロジック改善**: URL 比較ロジックとブックマーク削除処理の強化および多言語メッセージの追加

### Fixed
- **CI ワークフロー更新**: GitHub Actions ワークフローの `actions/checkout` バージョンを更新

## [v1.0.1] - 2026-05-09
> **Status**: Tagged only — not yet published as a GitHub Release (Tag: `v1.0.1`)

### Added
- **初期リリース**: Nickmark Chrome 拡張機能の基本実装（オムニボックス検索・コマンドモード、ブックマーク管理・JSON インポート／エクスポート、トースト通知、リリースタグ自動作成ワークフロー）

[Unreleased]: https://github.com/sawarame/Nickmark/compare/v2.2.6...HEAD
[v2.2.6]: https://github.com/sawarame/Nickmark/compare/v2.2.5...v2.2.6
[v2.2.5]: https://github.com/sawarame/Nickmark/compare/v2.2.4...v2.2.5
[v2.2.4]: https://github.com/sawarame/Nickmark/compare/v2.2.3...v2.2.4
[v2.2.3]: https://github.com/sawarame/Nickmark/compare/v2.2.2...v2.2.3
[v2.2.2]: https://github.com/sawarame/Nickmark/compare/v2.2.1...v2.2.2
[v2.2.1]: https://github.com/sawarame/Nickmark/compare/v2.2.0...v2.2.1
[v2.2.0]: https://github.com/sawarame/Nickmark/compare/v2.1.1...v2.2.0
[v2.1.1]: https://github.com/sawarame/Nickmark/compare/v2.1.0...v2.1.1
[v2.1.0]: https://github.com/sawarame/Nickmark/compare/v2.0.8...v2.1.0
[v2.0.8]: https://github.com/sawarame/Nickmark/compare/v2.0.7...v2.0.8
[v2.0.7]: https://github.com/sawarame/Nickmark/compare/v2.0.6...v2.0.7
[v2.0.6]: https://github.com/sawarame/Nickmark/compare/v2.0.5...v2.0.6
[v2.0.5]: https://github.com/sawarame/Nickmark/compare/v2.0.4...v2.0.5
[v2.0.4]: https://github.com/sawarame/Nickmark/compare/v2.0.3...v2.0.4
[v2.0.3]: https://github.com/sawarame/Nickmark/compare/v2.0.2...v2.0.3
[v2.0.2]: https://github.com/sawarame/Nickmark/compare/v2.0.1...v2.0.2
[v2.0.1]: https://github.com/sawarame/Nickmark/compare/v2.0.0...v2.0.1
[v2.0.0]: https://github.com/sawarame/Nickmark/compare/v1.4.2...v2.0.0
[v1.4.2]: https://github.com/sawarame/Nickmark/compare/v1.4.1...v1.4.2
[v1.4.1]: https://github.com/sawarame/Nickmark/compare/v1.4.0...v1.4.1
[v1.4.0]: https://github.com/sawarame/Nickmark/compare/v1.3.0...v1.4.0
[v1.3.0]: https://github.com/sawarame/Nickmark/compare/v1.2.0...v1.3.0
[v1.2.0]: https://github.com/sawarame/Nickmark/compare/v1.1.2...v1.2.0
[v1.1.2]: https://github.com/sawarame/Nickmark/compare/v1.1.1...v1.1.2
[v1.1.1]: https://github.com/sawarame/Nickmark/compare/v1.1.0...v1.1.1
[v1.1.0]: https://github.com/sawarame/Nickmark/compare/v1.0.14...v1.1.0
[v1.0.14]: https://github.com/sawarame/Nickmark/compare/v1.0.13...v1.0.14
[v1.0.13]: https://github.com/sawarame/Nickmark/compare/v1.0.12...v1.0.13
[v1.0.12]: https://github.com/sawarame/Nickmark/compare/v1.0.11...v1.0.12
[v1.0.11]: https://github.com/sawarame/Nickmark/compare/v1.0.10...v1.0.11
[v1.0.10]: https://github.com/sawarame/Nickmark/compare/v1.0.9...v1.0.10
[v1.0.9]: https://github.com/sawarame/Nickmark/compare/v1.0.8...v1.0.9
[v1.0.8]: https://github.com/sawarame/Nickmark/compare/v1.0.7...v1.0.8
[v1.0.7]: https://github.com/sawarame/Nickmark/compare/v1.0.6...v1.0.7
[v1.0.6]: https://github.com/sawarame/Nickmark/compare/v1.0.5...v1.0.6
[v1.0.5]: https://github.com/sawarame/Nickmark/compare/v1.0.4...v1.0.5
[v1.0.4]: https://github.com/sawarame/Nickmark/compare/v1.0.3...v1.0.4
[v1.0.3]: https://github.com/sawarame/Nickmark/compare/v1.0.2...v1.0.3
[v1.0.2]: https://github.com/sawarame/Nickmark/compare/v1.0.1...v1.0.2
[v1.0.1]: https://github.com/sawarame/Nickmark/releases/tag/v1.0.1
