import { t } from '../i18n';
import { isRegularSearchQuery } from './openTabs';
import { getHistorySearchEnabled } from './storage';
import { MAX_HISTORY_SUGGESTIONS, PaletteItem } from './types';
import {
  formatUrlForDisplay,
  getFaviconUrl,
  isBookmarkletUrl,
  normalizeUrlForComparison,
  stripZeroWidthChars
} from './url';

// ブックマーク候補との重複除外後に上限件数を確保するため、余裕を持って多めに取得する
const HISTORY_FETCH_BUFFER_LIMIT = 30;

/**
 * ブラウザ履歴検索時の動作オプション
 */
export interface HistorySearchOptions {
  /** 空文字・空白のみのクエリでも直近の履歴一覧を取得するか（専用履歴検索モード向け、既定: `false`） */
  allowEmptyQuery?: boolean;
  /** `:` / `;` / 末尾 `/` 等の特殊記号クエリをそのまま履歴検索語として扱うか（専用履歴検索モード向け、既定: `false`） */
  ignoreSpecialPrefixes?: boolean;
  /** 候補アイテムに種別タグ（`履歴`）を付与するか（既定: `true`） */
  includeTypeTag?: boolean;
}

/**
 * 拡張機能にブラウザ履歴アクセス権限（`history`）が付与されているかを確認します。
 * API が利用できない場合や確認中に例外が発生した場合は安全に `false` を返します。
 * @returns 履歴権限が付与されている場合は true、未付与またはエラー時は false
 */
export async function hasHistoryPermission(): Promise<boolean> {
  try {
    if (typeof chrome === 'undefined' || !chrome.permissions?.contains) {
      return false;
    }
    return await chrome.permissions.contains({ permissions: ['history'] });
  } catch (err: unknown) {
    console.warn('履歴アクセス権限の確認に失敗しました:', err);
    return false;
  }
}

/**
 * ユーザーに対してブラウザ履歴アクセス権限（`history`）の許可を要求します。
 * 必ずクリック等のユーザージェスチャーコンテキストから直接呼び出す必要があります。
 * @returns ユーザーが許可した場合（または既に許可済みの場合）は true、拒否・エラー時は false
 */
export async function requestHistoryPermission(): Promise<boolean> {
  try {
    if (typeof chrome === 'undefined' || !chrome.permissions?.request) {
      return false;
    }
    return await chrome.permissions.request({ permissions: ['history'] });
  } catch (err: unknown) {
    console.warn('履歴アクセス権限の要求に失敗しました:', err);
    return false;
  }
}

/**
 * ユーザー設定とブラウザ権限の双方を考慮し、現在ブラウザ履歴検索が実効的に有効かを判定します。
 * ブラウザ側で権限が取り消されている場合も安全に `false` を返します。
 * @returns 設定が有効かつ履歴アクセス権限が付与されている場合は true
 */
export async function getEffectiveHistorySearchEnabled(): Promise<boolean> {
  const [settingEnabled, permissionGranted] = await Promise.all([
    getHistorySearchEnabled(),
    hasHistoryPermission()
  ]);
  return settingEnabled && permissionGranted;
}

/**
 * 検索入力文字列がブラウザ履歴検索の対象となるクエリかどうかを判定します。
 * 通常検索時は空文字・空白のみ・スラッシュのみ・`:` / `;` コマンド入力・末尾 `/` フォルダ指定を除外します。
 * 専用履歴検索モード用のオプション指定時は空クエリや特殊記号入りクエリも検索対象として許可します。
 * @param rawQuery - 検索欄の入力文字列
 * @param options - 空クエリ・特殊記号許可の動作オプション（任意）
 * @returns 履歴検索を実行すべき場合は true、除外すべき場合は false
 */
export function shouldSearchHistoryForQuery(
  rawQuery: string,
  options: Pick<HistorySearchOptions, 'allowEmptyQuery' | 'ignoreSpecialPrefixes'> = {}
): boolean {
  const trimmed = stripZeroWidthChars(rawQuery).trim();
  if (!trimmed) {
    return !!options.allowEmptyQuery;
  }
  if (options.ignoreSpecialPrefixes) {
    return true;
  }
  return isRegularSearchQuery(rawQuery);
}

/**
 * ブラウザ閲覧履歴を検索し、重複を除外したコマンドパレット用履歴アイテム配列を構築します。
 * `startTime: 0` を指定して過去 24 時間に限らず全履歴期間を検索対象とします。
 * @param rawQuery - 検索欄の入力文字列
 * @param excludeUrls - 上部の他候補に表示済みの URL 一覧（重複除外用。専用モード時は空配列を渡す）
 * @param limit - 返却する履歴候補の最大件数（デフォルト: `MAX_HISTORY_SUGGESTIONS`）
 * @param options - 空クエリ許可・特殊記号許可・種別タグ表示のオプション（任意）
 * @returns 変換された `PaletteItem[]`（エラー時や対象外クエリ時は空配列）
 */
export async function searchHistoryPaletteItems(
  rawQuery: string,
  excludeUrls: string[],
  limit: number = MAX_HISTORY_SUGGESTIONS,
  options: HistorySearchOptions = {}
): Promise<PaletteItem[]> {
  if (!shouldSearchHistoryForQuery(rawQuery, options)) return [];
  if (limit <= 0) return [];
  if (!(await hasHistoryPermission())) return [];

  if (typeof chrome === 'undefined' || !chrome.history?.search) {
    return [];
  }

  const trimmedQuery = stripZeroWidthChars(rawQuery).trim();

  try {
    const historyEntries = await chrome.history.search({
      text: trimmedQuery,
      startTime: 0,
      maxResults: Math.max(limit * 3, HISTORY_FETCH_BUFFER_LIMIT)
    });

    const excludeSet = new Set<string>();
    for (const url of excludeUrls) {
      const normalized = normalizeUrlForComparison(url);
      if (normalized) excludeSet.add(normalized);
    }

    const seenSet = new Set<string>();
    const items: PaletteItem[] = [];
    const includeTypeTag = options.includeTypeTag ?? true;
    const historyTag = includeTypeTag ? (t('popupHistoryTag') || '履歴') : undefined;

    for (const entry of historyEntries) {
      const url = entry.url?.trim();
      if (!url || isBookmarkletUrl(url)) continue;

      const normalized = normalizeUrlForComparison(url);
      if (!normalized || excludeSet.has(normalized) || seenSet.has(normalized)) {
        continue;
      }

      seenSet.add(normalized);
      const displayUrl = formatUrlForDisplay(url);
      const title = entry.title?.trim() || displayUrl;

      items.push({
        id: `history:${items.length}:${url}`,
        kind: 'history',
        title,
        subtitle: displayUrl,
        typeTag: historyTag,
        isPinned: false,
        faviconUrl: getFaviconUrl(url),
        // 履歴候補はニックネームを持たないため Tab 補完で検索欄を上書きしない
        fillText: '',
        executeValue: url
      });

      if (items.length >= limit) break;
    }

    return items;
  } catch (err: unknown) {
    console.warn('ブラウザ履歴の検索に失敗しました:', err);
    return [];
  }
}
