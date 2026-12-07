import type { Locale } from '../i18n';

/**
 * ブックマークエントリの型定義
 */
export interface BookmarkEntry {
  url: string;
  title: string;
  score: number;
  last_used_at: number;
  created_at: number;
  is_pinned?: boolean;
  default_value?: string;
}

/**
 * 拡張機能全体のデータ構造
 */
export interface NickmarkData {
  bookmarks: Record<string, BookmarkEntry[]>;
}

/**
 * 動的に導出されるフォルダ情報の型定義
 */
export interface FolderInfo {
  /** フォルダの完全パスプレフィックス（例: "work", "infra/aws"） */
  path: string;
  /** フォルダの表示名（最後のセグメント。例: "aws"） */
  name: string;
  /** フォルダ階層の深さ（ルート直下は 0） */
  depth: number;
  /** 所属する全ニックネームのリスト（再帰的配下を含む） */
  nicknames: string[];
  /** 所属する一意な開く対象URL（重複除外後、ブックマークレット除外）の総件数 */
  openableUrlCount: number;
}

/**
 * フォルダ一括オープンの実行結果型
 */
export interface BatchOpenResult {
  /** 実行が成功したか（上限超過による中断の場合は false） */
  success: boolean;
  /** 実際に開いたタブの件数 */
  openedCount: number;
  /** 対象となった一意な URL の総件数 */
  totalCount: number;
  /** 上限超過により確認が必要な状態か */
  requiresConfirmation?: boolean;
  /** 確認が必要な場合のフォルダパス */
  folderPath?: string;
  /** 確認が必要な場合の URL リスト */
  urls?: string[];
  /** 確認が必要な場合のニックネームリスト */
  nicknames?: string[];
  /** エラーコードまたはエラーメッセージ（存在する場合） */
  error?: string;
}

/**
 * 通常検索におけるマッチ結果の型定義
 */
export interface ResolvedSearchMatch {
  nickname: string;
  entry: BookmarkEntry;
  resolvedUrl: string;
  tier: number;
  isDynamic: boolean;
  dynamicArg: string;
}

/**
 * サジェスト候補から遷移先ブックマークを特定するためのターゲット情報
 */
export interface SuggestedMatchTarget {
  nickname: string;
  resolvedUrl: string;
  templateUrl: string;
}

/**
 * コマンドパレット候補の種別
 */
export type PaletteItemKind =
  | 'bookmark'
  | 'bookmarklet'
  | 'folder'
  | 'command'
  | 'completion'
  | 'tab'
  | 'history'
  | 'web_search'
  | 'direct_url';

/**
 * `:add` コマンド入力時に表示する登録対象プレビュー情報
 */
export interface AddPreviewMeta {
  /** 登録対象種別 */
  mode: 'currentTab' | 'directUrl' | 'bookmarklet';
  /** 正規化後のニックネーム（未入力時は空文字） */
  nickname: string;
  /** 登録対象 URL またはブックマークレットコード */
  targetUrl: string;
  /** 登録対象タイトル */
  targetTitle: string;
}

/**
 * コマンドパレットの 1 候補行を表す構造化モデル
 */
export interface PaletteItem {
  /** リスト描画用の一意キー */
  id: string;
  /** 候補種別 */
  kind: PaletteItemKind;
  /** 主見出し（ブックマークタイトル、コマンド説明、フォルダ名等） */
  title: string;
  /** 補助テキスト（表示用 URL、対象プレビュー等） */
  subtitle: string;
  /** ニックネームまたはコマンドラベル（任意） */
  badge?: string;
  /** 種別タグ（`[JS]`, `[%s]`, フォルダタブ数等、任意） */
  typeTag?: string;
  /** ピン留め表示フラグ（任意） */
  isPinned?: boolean;
  /** ファビコン画像 URL（任意） */
  faviconUrl?: string;
  /** `Tab` キー補完時に検索入力欄へ反映される文字列 */
  fillText: string;
  /** 確定実行時に渡されるコマンド文字列または解決済み URL */
  executeValue: string;
  /** 通常ブックマーク / ブックマークレット実行時のスコア更新用情報（任意） */
  matchTarget?: SuggestedMatchTarget;
  /** フォルダ一括オープン候補の場合の対象フォルダパス（任意） */
  folderPath?: string;
  /** 開いているタブ候補の場合の対象タブ ID（任意） */
  tabId?: number;
  /** 開いているタブ候補の場合の対象ウィンドウ ID（任意） */
  windowId?: number;
  /** `:add` 入力時の登録対象プレビュー情報（任意） */
  previewMeta?: AddPreviewMeta;
}

/**
 * ブックマーク遷移時のタブの開き方
 */
export type TabDisposition = 'currentTab' | 'newForegroundTab' | 'newBackgroundTab';

/**
 * ページ遷移確定後にコマンドパレット／新しいタブへ表示する読み込み中ターゲット情報
 */
export interface OpeningPageState {
  /** 確定した遷移先のタイトル（1 行省略表示） */
  title: string;
  /** 確定した遷移先の URL または補足説明（1 行省略表示、任意） */
  subtitle?: string;
}

/**
 * 共通コマンド実行エンジンの処理結果ステータス
 */
export type CommandExecutionOutcome =
  | 'executed_close'
  | 'executed_keep_open'
  | 'success_toast'
  | 'info_prompt'
  | 'needs_confirmation'
  | 'error';

/**
 * フォルダ一括オープン上限超過時の確認用データ
 */
export interface BatchOpenConfirmationData {
  /** 対象フォルダパス */
  folderPath: string;
  /** 開く対象の一意 URL リスト */
  urls: string[];
  /** 所属するニックネームリスト */
  nicknames: string[];
  /** 現在の安全上限件数 */
  maxLimit: number;
}

/**
 * 共通コマンド実行エンジンの戻り値型
 */
export interface CommandExecutionResult {
  /** 実行結果ステータス */
  outcome: CommandExecutionOutcome;
  /** ユーザーへ提示する多言語メッセージ（任意） */
  message?: string;
  /** `info_prompt` 時に検索欄へ補完・維持する入力候補文字列（任意） */
  suggestedInput?: string;
  /** `needs_confirmation` 時の確認用データ（任意） */
  confirmation?: BatchOpenConfirmationData;
}

/**
 * ブックマークレット実行の結果型
 */
export interface BookmarkletExecutionResult {
  /** 実行に成功したかどうか */
  success: boolean;
  /** エラー種別（失敗時） */
  errorKind?: 'restricted' | 'not_allowed' | 'empty' | 'failed';
  /** ローカライズ済みのエラーメッセージ（失敗時） */
  errorMessage?: string;
}

/**
 * Service Worker と拡張機能 UI 間でやり取りするランタイムメッセージ型
 */
export type RuntimeMessage = {
  action: 'EXECUTE_BOOKMARKLET';
  payload: {
    tabId: number;
    tabUrl?: string;
    bookmarkletUrl: string;
    matchedTemplateUrl?: string;
    matchedNickname?: string;
  };
};

/**
 * ポップアップ起動直後の空白領域に表示する活用ヒント（Tip）の定義型
 */
export interface TipEntry {
  /** Tip を一意に識別する ID */
  id: string;
  /** `messages.json` 上の本文メッセージキー */
  messageKey: string;
  /** 表示に用いる PrimeIcons クラス名（任意。未指定時は電球アイコン） */
  icon?: string;
  /** メッセージ内の `$1` に OS 別の主修飾キー表記（`Cmd` または `Ctrl`）を展開するか */
  usesPrimaryModifier?: boolean;
}

/**
 * 一括オープン時のデフォルト安全上限タブ数
 */
export const DEFAULT_MAX_BATCH_OPEN_TABS = 20;

/**
 * Chrome Storage Sync におけるチャンクキーのプレフィックス
 */
export const SYNC_KEY_PREFIX = 'sync_data_';

/**
 * 有効化されたプリセット ID 配列を保存するストレージキー
 */
export const ENABLED_PRESETS_STORAGE_KEY = 'enabledPresets';

/**
 * デフォルトで別タブで開く設定を保存するストレージキー
 */
export const OPEN_IN_NEW_TAB_STORAGE_KEY = 'openInNewTab';

/**
 * 「デフォルトで別タブで開く」有効時、現在のタブが新しいタブならそのタブで開く設定を保存するストレージキー
 */
export const OPEN_IN_CURRENT_IF_NEW_TAB_STORAGE_KEY = 'openInCurrentIfNewTab';

/**
 * すでに同じ URL が開いているタブへ移動する設定を保存するストレージキー
 */
export const SWITCH_TO_EXISTING_TAB_STORAGE_KEY = 'switchToExistingTab';

/**
 * 「すでに同じ URL が開いているタブへ移動する」設定のデフォルト値
 */
export const DEFAULT_SWITCH_TO_EXISTING_TAB = true;

/**
 * ポップアップ検索に開いているタブを含める設定を保存するストレージキー
 */
export const OPEN_TAB_SEARCH_ENABLED_STORAGE_KEY = 'openTabSearchEnabled';

/**
 * 「ポップアップ検索に開いているタブを含める」設定のデフォルト値
 */
export const DEFAULT_OPEN_TAB_SEARCH_ENABLED = true;

/**
 * 新しいタブを開いたときに Nickmark の検索ページを表示する設定を保存するストレージキー
 */
export const OPEN_NICKMARK_ON_NEW_TAB_STORAGE_KEY = 'openNickmarkOnNewTab';

/**
 * 「新しいタブを開いたときに Nickmark を表示する」設定のデフォルト値
 */
export const DEFAULT_OPEN_NICKMARK_ON_NEW_TAB = false;

/**
 * ブックマーク候補が 0 件のときにデフォルト検索エンジンで検索する設定を保存するストレージキー
 */
export const DEFAULT_SEARCH_FALLBACK_ENABLED_STORAGE_KEY = 'defaultSearchFallbackEnabled';

/**
 * 「デフォルトの検索エンジンで検索」設定のデフォルト値
 */
export const DEFAULT_SEARCH_FALLBACK_ENABLED = true;

/**
 * 選択可能なテーマカラー識別子のリテラル型
 */
export type ThemeColor = 'emerald' | 'blue' | 'slate' | 'indigo' | 'orange' | 'rose';

/**
 * テーマカラー設定のデフォルト値（従来のグリーン基調）
 */
export const DEFAULT_THEME_COLOR: ThemeColor = 'emerald';

/**
 * テーマカラー設定を保存するストレージキー
 */
export const THEME_COLOR_STORAGE_KEY = 'themeColor';

/**
 * テーマカラー 1 件の静的定義モデル
 */
export interface ThemeColorDefinition {
  /** テーマカラー識別子（PrimeVue Aura プリミティブカラー名に対応） */
  id: ThemeColor;
  /** `messages.json` 上のカラー表示名メッセージキー */
  labelKey: string;
  /** 設定画面のスウォッチ表示に使用する代表色（500 番トーン） */
  swatchHex: string;
}

/**
 * 標準プリセットの種別
 */
export type PresetCategory = 'dynamic_url' | 'bookmarklet';

/**
 * 標準収録される全 18 件のプリセット ID リテラル型
 */
export type PresetId =
  | 'g'
  | 'b'
  | 'y'
  | 'nv'
  | 'bd'
  | 'ddg'
  | 'yt'
  | 'gh'
  | 'map'
  | 'tr'
  | 'wiki'
  | 'amz'
  | 'x'
  | 'npm'
  | 'mdn'
  | 'mdlink'
  | 'htmllink'
  | 'wayback';

/**
 * 内蔵プリセット 1 件の静的定義モデル
 */
export interface PresetDefinition {
  /** プリセットの一意な識別子（ニックネームと同一） */
  id: PresetId;
  /** 検索・呼び出しに使用するニックネーム */
  nickname: PresetId;
  /** プリセットの種別（動的 URL またはブックマークレット） */
  category: PresetCategory;
  /** `messages.json` 上のタイトルメッセージキー */
  titleKey: string;
  /** `messages.json` 上の補足説明メッセージキー（主にブックマークレットの内容表示用） */
  descriptionKey?: string;
  /** デフォルトの URL または `javascript:` コード */
  defaultUrl: string;
  /** ロケールごとの個別 URL マップ（言語により検索先ドメインが異なる `wiki` / `y` 等で指定） */
  localeUrls?: Partial<Record<Locale, string>>;
}

/**
 * 管理画面一覧のツールバーで選択可能な並び替え基準の型定義
 */
export type ListSortOption =
  | 'default'
  | 'last_used_desc'
  | 'last_used_asc'
  | 'score_desc'
  | 'score_asc';

/**
 * 管理画面一覧のデフォルト並び替え設定
 */
export const DEFAULT_LIST_SORT_OPTION: ListSortOption = 'default';

/**
 * 管理画面一覧テーブルで列別フィルター対象となるフィールド種別
 */
export type FilterableColumnField = 'nickname' | 'title' | 'url';

/**
 * 単一列のフィルター UI 開閉および検索クエリ状態
 */
export interface ColumnFilterItemState {
  /** フィルター入力欄（テキストエリア）が展開表示されているか */
  open: boolean;
  /** 入力されている検索ワード文字列 */
  query: string;
}

/**
 * 一覧テーブル全 3 列のフィルター状態マップ
 */
export type ColumnFiltersState = Record<FilterableColumnField, ColumnFilterItemState>;

/**
 * 列別フィルタリング判定関数へ渡すクエリ文字列マップ
 */
export interface ColumnFilterQueries {
  nickname?: string;
  title?: string;
  url?: string;
}

/**
 * コマンドパレットの検索モード種別
 * - `'all'`: 通常検索（ブックマーク・コマンド・開いているタブ・履歴を統合検索）
 * - `'tabs'`: 開いているタブ専用検索モード
 * - `'history'`: ブラウザ履歴専用検索モード
 */
export type PopupSearchMode = 'all' | 'tabs' | 'history';

/**
 * ポップアップに同時表示する開いているタブ候補の最大件数（通常検索モード時）
 */
export const MAX_OPEN_TAB_SUGGESTIONS = 10;

/**
 * ポップアップに同時表示するブラウザ履歴候補の最大件数（通常検索モード時）
 */
export const MAX_HISTORY_SUGGESTIONS = 10;

/**
 * ブラウザ履歴専用検索モード時に同時表示する履歴候補の最大件数
 */
export const MAX_DEDICATED_HISTORY_SUGGESTIONS = 50;

/**
 * インポート対象ファイルの判別済みフォーマット種別
 */
export type ImportFileFormat = 'json' | 'chrome_html';

/**
 * インポート実行時の既存データに対する適用方式
 */
export type ImportApplyMode = 'merge' | 'overwrite';

/**
 * インポートファイルの解析・検証・正規化結果を保持する型定義
 */
export interface ParsedImportResult {
  /** 検出されたファイル形式 */
  format: ImportFileFormat;
  /** 正規化・重複排除済みのブックマーク候補辞書 */
  bookmarks: Record<string, BookmarkEntry[]>;
  /** 一意なニックネーム数 */
  nicknameCount: number;
  /** ブックマークエントリ総数 */
  bookmarkCount: number;
  /** 無効スキーム等によりスキップされた件数 */
  skippedCount: number;
}

/**
 * コマンドパレット型ポップアップの初期化時に一括取得するストレージデータの型定義
 */
export interface PopupInitialStorageData {
  /** 保存されている明示的な言語設定（未設定時は undefined） */
  language?: string;
  /** 正規化・重複排除済みのブックマーク辞書 */
  bookmarks: Record<string, BookmarkEntry[]>;
  /** 同期データパース失敗時などブックマーク読込のみ失敗した場合のエラー情報 */
  bookmarksError?: unknown;
  /** 有効化されている定番プリセット ID 配列 */
  enabledPresetIds: PresetId[];
  /** ブラウザ履歴検索設定の有効／無効フラグ */
  historySearchEnabled: boolean;
  /** デフォルトで別タブで開く設定の有効／無効フラグ */
  openInNewTab: boolean;
  /** 新しいタブのときはそのタブで開く設定の有効／無効フラグ */
  openInCurrentIfNewTab: boolean;
  /** すでに同じ URL が開いているタブへ移動する設定の有効／無効フラグ */
  switchToExistingTab: boolean;
  /** ポップアップ検索に開いているタブを含める設定の有効／無効フラグ */
  openTabSearchEnabled: boolean;
  /** ブックマーク候補 0 件時にデフォルト検索エンジンで検索する設定の有効／無効フラグ */
  defaultSearchFallbackEnabled: boolean;
  /** 適用するテーマカラー識別子 */
  themeColor: ThemeColor;
}
