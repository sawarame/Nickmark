import { t } from '../i18n';
import { resolveDirectNavigationUrl } from './directUrl';
import { MAX_OPEN_TAB_SUGGESTIONS, PaletteItem } from './types';
import {
  formatUrlForDisplay,
  getFaviconUrl,
  isCommandPrefixQuery,
  normalizeNicknamePath,
  stripZeroWidthChars
} from './url';

/**
 * 開いているタブの絞り込み・並び替えオプション
 */
export interface OpenTabSearchOptions {
  /** 現在アクティブなタブの ID（指定時は自身を候補から除外する） */
  currentTabId?: number;
  /** 現在のウィンドウ ID（指定時は同一ウィンドウ内のタブを優先表示する） */
  currentWindowId?: number;
  /** 返却するタブ候補の最大件数（`null` 指定時は上限なし全件返却、既定: `MAX_OPEN_TAB_SUGGESTIONS`） */
  limit?: number | null;
  /** 空文字・空白のみのクエリでも有効な全タブを返すか（専用タブ検索モード向け、既定: `false`） */
  allowEmptyQuery?: boolean;
  /** `:` / `;` / 末尾 `/` 等の特殊記号クエリを通常検索語として扱うか（専用タブ検索モード向け、既定: `false`） */
  ignoreSpecialPrefixes?: boolean;
  /** 候補アイテムに種別タグ（`タブ`）を付与するか（既定: `true`） */
  includeTypeTag?: boolean;
}

/**
 * 検索入力文字列が通常検索（開いているタブ検索・ブラウザ履歴検索・デフォルト検索フォールバック）の対象クエリかどうかを判定します。
 * 空文字、空白のみ、スラッシュのみ、`:` / `;` コマンド入力、および URL / ドメインではない末尾 `/` のフォルダ一括指定時は `false` を返します。
 * `https://example.com/` や `example.com/docs/` のように URL / ドメインと判定される末尾 `/` 入力は対象として許可します。
 * @param rawQuery - 検索欄の入力文字列
 * @returns 通常検索の対象クエリである場合は true、除外すべき場合は false
 */
export function isRegularSearchQuery(rawQuery: string): boolean {
  const trimmed = stripZeroWidthChars(rawQuery).trim();
  if (!trimmed) return false;
  if (isCommandPrefixQuery(trimmed)) return false;
  if (trimmed.endsWith('/')) {
    return resolveDirectNavigationUrl(trimmed) !== null;
  }
  if (trimmed.includes('/') && !normalizeNicknamePath(trimmed)) return false;
  return true;
}

/**
 * タブオブジェクトから検索・表示対象の有効な URL（`tab.url || tab.pendingUrl`）を取得します。
 * @param tab - 対象の Chrome タブ情報
 * @returns トリム済みの URL 文字列（URL を持たない場合は空文字）
 */
function resolveTabUrl(tab: chrome.tabs.Tab): string {
  return (tab.url || tab.pendingUrl || '').trim();
}

/**
 * パーセントエンコードされた URL 文字列を安全にデコードします。
 * 不正なエスケープ列を含む場合は例外を投げず元の文字列をそのまま返します。
 * @param rawUrl - デコード対象の URL 文字列
 * @returns デコード済みの URL 文字列（失敗時は元の文字列）
 */
function safeDecodeUri(rawUrl: string): string {
  try {
    return decodeURI(rawUrl);
  } catch {
    return rawUrl;
  }
}

/**
 * 全ウィンドウのタブ一覧から、入力クエリに一致するタブを絞り込み・並び替えして返します。
 * - 現在アクティブなタブ自身、タブ ID を持たないタブ、および URL を持たないタブは除外します。
 * - ゼロ幅文字を除去・トリムしたクエリを空白区切りでトークン化し、全トークンがタイトルまたは URL
 *   （`decodeURI` 済みの URL を含む）に含まれるタブ（大文字・小文字非区別 AND 部分一致）を抽出します。
 * - 現在のウィンドウ内のタブを優先し、同一ウィンドウ内は `tab.index` 昇順、他ウィンドウ同士は
 *   `windowId` 昇順・`tab.index` 昇順で安定ソートします。
 * @param tabs - 検索対象のタブ一覧（`chrome.tabs.query({})` の結果）
 * @param rawQuery - 検索欄の入力文字列
 * @param options - 除外タブ・現在ウィンドウ優先・上限件数のオプション
 * @returns 絞り込み・並び替え・上限適用済みのタブ配列
 */
export function filterAndSortOpenTabs(
  tabs: readonly chrome.tabs.Tab[],
  rawQuery: string,
  options: OpenTabSearchOptions = {}
): chrome.tabs.Tab[] {
  const limit =
    options.limit === null
      ? Number.POSITIVE_INFINITY
      : (options.limit ?? MAX_OPEN_TAB_SUGGESTIONS);
  if (limit <= 0) {
    return [];
  }

  const trimmed = stripZeroWidthChars(rawQuery).trim();
  if (!trimmed) {
    if (!options.allowEmptyQuery) {
      return [];
    }
  } else if (!options.ignoreSpecialPrefixes && !isRegularSearchQuery(rawQuery)) {
    return [];
  }

  const tokens = trimmed
    ? trimmed.toLowerCase().split(/\s+/).filter(Boolean)
    : [];

  const { currentTabId, currentWindowId } = options;

  const matched = tabs.filter(tab => {
    if (typeof tab.id !== 'number') return false;
    if (currentTabId !== undefined && tab.id === currentTabId) return false;

    const tabUrl = resolveTabUrl(tab);
    if (!tabUrl) return false;

    if (tokens.length === 0) return true;

    const titleLower = (tab.title || '').toLowerCase();
    const rawUrlLower = tabUrl.toLowerCase();
    const decodedUrlLower = safeDecodeUri(tabUrl).toLowerCase();

    return tokens.every(
      token =>
        titleLower.includes(token) ||
        rawUrlLower.includes(token) ||
        decodedUrlLower.includes(token)
    );
  });

  matched.sort((a, b) => {
    const aPriority = currentWindowId !== undefined && a.windowId === currentWindowId ? 0 : 1;
    const bPriority = currentWindowId !== undefined && b.windowId === currentWindowId ? 0 : 1;
    if (aPriority !== bPriority) return aPriority - bPriority;

    const aWindowId = typeof a.windowId === 'number' ? a.windowId : Number.MAX_SAFE_INTEGER;
    const bWindowId = typeof b.windowId === 'number' ? b.windowId : Number.MAX_SAFE_INTEGER;
    if (aWindowId !== bWindowId) return aWindowId - bWindowId;

    const aIndex = typeof a.index === 'number' ? a.index : Number.MAX_SAFE_INTEGER;
    const bIndex = typeof b.index === 'number' ? b.index : Number.MAX_SAFE_INTEGER;
    if (aIndex !== bIndex) return aIndex - bIndex;

    const aId = typeof a.id === 'number' ? a.id : Number.MAX_SAFE_INTEGER;
    const bId = typeof b.id === 'number' ? b.id : Number.MAX_SAFE_INTEGER;
    return aId - bId;
  });

  return Number.isFinite(limit) ? matched.slice(0, limit) : matched;
}

/**
 * 開いているタブ一覧を検索し、コマンドパレット表示用の `PaletteItem` 配列を構築します。
 * 各タブは固有の `tab.id` を持つ切り替え対象として個別に変換され、同一 URL の複数タブも統合しません。
 * @param tabs - 検索対象のタブ一覧（`chrome.tabs.query({})` の結果）
 * @param rawQuery - 検索欄の入力文字列
 * @param options - 除外タブ・現在ウィンドウ優先・上限件数のオプション
 * @returns 変換された開いているタブ候補の `PaletteItem[]`
 */
export function buildOpenTabPaletteItems(
  tabs: readonly chrome.tabs.Tab[],
  rawQuery: string,
  options: OpenTabSearchOptions = {}
): PaletteItem[] {
  const matchedTabs = filterAndSortOpenTabs(tabs, rawQuery, options);
  if (matchedTabs.length === 0) return [];

  const includeTypeTag = options.includeTypeTag ?? true;
  const tabTag = includeTypeTag ? (t('popupOpenTabTag') || 'タブ') : undefined;

  return matchedTabs.map(tab => {
    const tabUrl = resolveTabUrl(tab);
    const displayUrl = formatUrlForDisplay(tabUrl);
    const title = tab.title?.trim() || displayUrl;
    const faviconUrl = tab.favIconUrl?.trim() || getFaviconUrl(tabUrl);

    return {
      id: `tab:${tab.id}`,
      kind: 'tab',
      title,
      subtitle: displayUrl,
      typeTag: tabTag,
      isPinned: false,
      faviconUrl,
      // タブ候補はニックネームを持たないため Tab 補完で検索欄を上書きしない
      fillText: '',
      executeValue: tabUrl,
      tabId: tab.id,
      windowId: tab.windowId
    };
  });
}

/**
 * 指定されたタブ ID のタブをアクティブ化し、別ウィンドウに属している場合はそのウィンドウも前面化します。
 * 別ウィンドウへフォーカスを移した瞬間にポップアップが閉じてもタブ切替を取りこぼさないよう、
 * 先に `chrome.tabs.update` でタブをアクティブ化してから `chrome.windows.update` を実行します。
 * @param tabId - 切り替え先のタブ ID
 * @param windowId - 切り替え先タブが属するウィンドウ ID（任意）
 * @param currentWindowId - 現在のウィンドウ ID（任意）
 * @returns 切り替え完了を示す Promise
 */
export async function activateTabById(
  tabId: number,
  windowId?: number,
  currentWindowId?: number
): Promise<void> {
  await chrome.tabs.update(tabId, { active: true });

  const needsWindowFocus =
    typeof windowId === 'number' &&
    (currentWindowId === undefined || windowId !== currentWindowId);
  if (needsWindowFocus) {
    await chrome.windows.update(windowId, { focused: true });
  }
}
