import { t } from '../i18n';
import { isRegularSearchQuery } from './openTabs';
import { PaletteItem, PopupSearchMode, TabDisposition } from './types';
import { stripZeroWidthChars } from './url';

/**
 * デフォルト検索エンジン用フォールバック候補アイテムの固定 ID
 */
export const DEFAULT_WEB_SEARCH_ITEM_ID = 'web-search:default';

/**
 * フォールバック検索候補の表示条件判定に必要なコンテキストパラメータ
 */
export interface DefaultSearchFallbackParams {
  /** 「デフォルトの検索エンジンで検索」設定が有効か */
  enabled: boolean;
  /** 現在の検索モード */
  searchMode: PopupSearchMode;
  /** フォルダ一括オープンの確認ダイアログが表示中か */
  hasPendingBatchConfirm: boolean;
  /** 検索入力欄の現在値 */
  rawQuery: string;
  /** ブックマーク候補（プリセット・フォルダ候補含む）の件数 */
  bookmarkItemsCount: number;
}

/**
 * 現在の検索状態において、ブラウザのデフォルト検索エンジンで検索するフォールバック候補を表示すべきか判定します。
 * 設定 ON・通常検索モード・確認ダイアログ非表示・通常検索クエリ・ブックマーク候補 0 件のすべてを満たす場合のみ true を返します。
 * @param params - 表示条件判定用の状態パラメータ
 * @returns フォールバック候補を表示すべき場合は true
 */
export function shouldShowDefaultSearchFallback(
  params: DefaultSearchFallbackParams
): boolean {
  if (!params.enabled) return false;
  if (params.searchMode !== 'all') return false;
  if (params.hasPendingBatchConfirm) return false;
  if (params.bookmarkItemsCount > 0) return false;
  return isRegularSearchQuery(params.rawQuery);
}

/**
 * 入力クエリからブラウザのデフォルト検索エンジンで検索するためのパレット候補アイテムを生成します。
 * ゼロ幅文字除去・トリム後に空となるクエリの場合は null を返します。
 * @param rawQuery - 検索入力欄の入力文字列
 * @returns 生成されたフォールバック候補アイテム（無効入力時は null）
 */
export function buildDefaultSearchPaletteItem(rawQuery: string): PaletteItem | null {
  const normalizedQuery = stripZeroWidthChars(rawQuery).trim();
  if (!normalizedQuery) return null;

  return {
    id: DEFAULT_WEB_SEARCH_ITEM_ID,
    kind: 'web_search',
    title:
      t('popupDefaultSearchItemTitle', [normalizedQuery]) ||
      `「${normalizedQuery}」を検索`,
    subtitle:
      t('popupDefaultSearchItemSubtitle') ||
      'ブラウザのデフォルト検索エンジンで検索',
    typeTag: t('popupDefaultSearchTag') || '検索',
    fillText: '',
    executeValue: normalizedQuery
  };
}

/**
 * `chrome.search.query()` を用いて、指定されたタブの開き方（disposition）に従い
 * ブラウザのデフォルト検索エンジンで検索を実行します。
 * `chrome.search.query` では `disposition` と `tabId` が排他指定のため、用途に応じて一方のみを指定します。
 * @param queryText - 検索するキーワード文字列
 * @param disposition - タブの開き方（`'currentTab'` / `'newForegroundTab'` / `'newBackgroundTab'`）
 * @param currentTabId - 現在のタブ ID（`currentTab` 時に指定可能な場合は対象タブへ直接検索する）
 * @returns 検索実行完了を示す Promise
 */
export async function executeDefaultSearch(
  queryText: string,
  disposition: TabDisposition,
  currentTabId?: number
): Promise<void> {
  const text = stripZeroWidthChars(queryText).trim();
  if (!text) return;

  if (typeof chrome === 'undefined' || typeof chrome.search?.query !== 'function') {
    throw new Error('chrome.search API is not available.');
  }

  if (disposition === 'newBackgroundTab') {
    const createdTab = await chrome.tabs.create({ active: false });
    if (typeof createdTab?.id !== 'number') {
      throw new Error('Failed to create background tab for search.');
    }
    try {
      await chrome.search.query({ text, tabId: createdTab.id });
    } catch (err: unknown) {
      // 検索実行に失敗した場合は作成した空タブをベストエフォートで閉じる
      await chrome.tabs.remove(createdTab.id).catch(() => undefined);
      throw err;
    }
    return;
  }

  if (disposition === 'newForegroundTab') {
    await chrome.search.query({ text, disposition: 'NEW_TAB' });
    return;
  }

  if (typeof currentTabId === 'number') {
    await chrome.search.query({ text, tabId: currentTabId });
  } else {
    await chrome.search.query({ text, disposition: 'CURRENT_TAB' });
  }
}
