import { PopupSearchMode } from './types';
import { stripZeroWidthChars } from './url';

/**
 * コマンドパレットの各専用検索モードが利用可能かを表す状態インターフェース
 */
export interface SearchModeAvailability {
  /** 「開いているタブ検索」設定が有効か */
  openTabSearchEnabled: boolean;
  /** 「ブラウザ履歴検索」設定が有効かつ `history` 任意権限が付与されているか */
  historySearchActive: boolean;
}

/**
 * 現在の設定・権限状態から、切り替えサイクルの対象となる検索モード一覧を順序通りに返します。
 * 常に通常検索（`'all'`）を先頭とし、有効な機能のみ `'tabs'` → `'history'` の順で含めます。
 * @param availability - 各検索機能の有効／権限状態
 * @returns 利用可能な検索モードの順序配列
 */
export function getAvailableSearchModes(
  availability: SearchModeAvailability
): PopupSearchMode[] {
  const modes: PopupSearchMode[] = ['all'];
  if (availability.openTabSearchEnabled) {
    modes.push('tabs');
  }
  if (availability.historySearchActive) {
    modes.push('history');
  }
  return modes;
}

/**
 * 現在の検索モードが設定・権限変更後も有効かを判定し、無効化された場合は通常検索（`'all'`）へ正規化します。
 * @param currentMode - 現在選択中の検索モード
 * @param availability - 各検索機能の有効／権限状態
 * @returns 正規化後の検索モード
 */
export function normalizeSearchMode(
  currentMode: PopupSearchMode,
  availability: SearchModeAvailability
): PopupSearchMode {
  const availableModes = getAvailableSearchModes(availability);
  return availableModes.includes(currentMode) ? currentMode : 'all';
}

/**
 * 利用可能な検索モード一覧の中で、現在のモードを指定方向（順方向 `+1` / 逆方向 `-1`）へループ切り替えします。
 * 通常検索以外のモードが 1 つも有効でない場合は常に `'all'` を返します。
 * @param currentMode - 現在の検索モード
 * @param availability - 各検索機能の有効／権限状態
 * @param direction - 切り替え方向（`1`: Tab 順方向、`-1`: Shift+Tab 逆方向、既定: `1`）
 * @returns 切り替え後の検索モード
 */
export function cycleSearchMode(
  currentMode: PopupSearchMode,
  availability: SearchModeAvailability,
  direction: 1 | -1 = 1
): PopupSearchMode {
  const availableModes = getAvailableSearchModes(availability);
  if (availableModes.length <= 1) {
    return 'all';
  }

  const currentIndex = availableModes.indexOf(currentMode);
  const baseIndex = currentIndex === -1 ? 0 : currentIndex;
  const nextIndex = (baseIndex + direction + availableModes.length) % availableModes.length;
  return availableModes[nextIndex];
}

/**
 * 現在の入力文字列が `Tab` / `Shift+Tab` による検索モード切り替えを許可する状態（空文字または空白のみ）かを判定します。
 * @param rawQuery - 検索入力欄の現在の文字列
 * @returns モード切り替えを許可する場合は true、1 文字以上の有効入力がある場合は false
 */
export function canCycleSearchModeForQuery(rawQuery: string): boolean {
  return stripZeroWidthChars(rawQuery).trim().length === 0;
}
