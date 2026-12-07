import type { Locale } from '../i18n';
import { OpeningPageState, PaletteItem, TabDisposition } from './types';
import { getHelpUrl, normalizeCommandPrefix } from './url';

/**
 * 読み込み中表示テキスト解決時に使用するオプション
 */
export interface ResolveOpeningPageOptions {
  /** メッセージキーをローカライズ文字列へ解決する翻訳関数 */
  translate: (key: string, substitutions?: string[]) => string;
  /** `:help` の遷移先 URL 解決に使用する現在ロケール */
  locale: Locale;
}

/**
 * タイトルと補足テキスト（URL 等）を整形し、重複表示を避けた `OpeningPageState` を生成します。
 * @param rawTitle - 主見出しとして表示するタイトル文字列
 * @param rawSubtitle - 補足として表示する URL または説明文字列（任意）
 * @returns 正規化された `OpeningPageState`
 */
function buildOpeningPageState(rawTitle: string, rawSubtitle?: string): OpeningPageState {
  const title = rawTitle.trim();
  const subtitle = (rawSubtitle || '').trim();

  if (!title && subtitle) {
    return { title: subtitle };
  }
  if (subtitle && subtitle !== title) {
    return { title, subtitle };
  }
  return { title };
}

/**
 * 指定されたコマンド文字列がページ遷移を伴うコマンド（`:ls` / `:prefs` / `:help`、`;` 開始を含む）である場合、
 * 読み込み中ビューに表示するターゲット情報を返します。対象外コマンドの場合は null を返します。
 * @param commandText - 実行対象のコマンド文字列
 * @param item - 候補リストから実行された場合のパレット候補アイテム（任意）
 * @param options - 翻訳関数および現在ロケール情報
 * @returns 読み込み中表示用のターゲット情報（対象外コマンド時は null）
 */
export function resolveOpeningPageStateForCommand(
  commandText: string,
  item: PaletteItem | undefined,
  options: ResolveOpeningPageOptions
): OpeningPageState | null {
  const normalized = normalizeCommandPrefix(commandText.trim());
  if (!normalized) return null;

  const cmd = normalized.split(/\s+/)[0] || '';
  const fallbackSubtitle = item?.subtitle?.trim() || '';

  if (cmd === ':ls') {
    const title =
      options.translate('openOptionsTooltip') ||
      fallbackSubtitle ||
      'ブックマーク一覧画面を開く';
    return buildOpeningPageState(title);
  }

  if (cmd === ':prefs') {
    const title =
      options.translate('openPreferencesTooltip') ||
      fallbackSubtitle ||
      '設定画面を開く';
    return buildOpeningPageState(title);
  }

  if (cmd === ':help') {
    const title =
      options.translate('helpMenu') ||
      fallbackSubtitle ||
      'ヘルプページ';
    const helpUrl = getHelpUrl(options.locale);
    return buildOpeningPageState(title, helpUrl);
  }

  return null;
}

/**
 * パレット候補アイテムとタブの開き方（disposition）から、確定直後に読み込み中ビューへ切り替えるべきかを判定し、
 * 対象であれば表示用のターゲット情報（タイトル・URL／補足）を返します。
 * バックグラウンドタブ起動（`newBackgroundTab`）、フォルダ一括オープン、ブックマークレット、補完行、
 * およびポップアップ完結コマンド（`:add`, `:addall`, `:rm` 等）は対象外として null を返します。
 * @param item - 実行対象のパレット候補アイテム
 * @param disposition - タブの開き方
 * @param options - 翻訳関数および現在ロケール情報
 * @returns 読み込み中表示用のターゲット情報（対象外の場合は null）
 */
export function resolveOpeningPageStateForItem(
  item: PaletteItem,
  disposition: TabDisposition,
  options: ResolveOpeningPageOptions
): OpeningPageState | null {
  if (item.kind === 'command') {
    return resolveOpeningPageStateForCommand(item.executeValue, item, options);
  }

  if (item.kind === 'tab') {
    return buildOpeningPageState(item.title || item.executeValue, item.subtitle || item.executeValue);
  }

  if (
    item.kind === 'bookmark' ||
    item.kind === 'history' ||
    item.kind === 'direct_url' ||
    item.kind === 'web_search'
  ) {
    if (disposition === 'newBackgroundTab') {
      return null;
    }

    if (item.kind === 'web_search') {
      return buildOpeningPageState(item.title || item.executeValue, item.subtitle);
    }

    return buildOpeningPageState(
      item.title || item.executeValue,
      item.subtitle || item.executeValue
    );
  }

  return null;
}

/**
 * ページ遷移処理が正常終了した後も、読み込み中表示をそのまま維持すべきかどうかを判定します。
 * ポップアップモードでの通常／新規フォアグラウンド遷移、および新しいタブモードでの現在タブ遷移や既存タブ切替クローズでは
 * 閉じる／ページ切替直前のチラつきを防ぐため true を返します。
 * 新しいタブモードで別タブへ新規作成（`newForegroundTab`）して元の新しいタブを残す場合のみ false を返します。
 * @param params - 動作モード・タブの開き方・既存タブへ切り替えたかどうかの情報
 * @returns 読み込み中表示を維持したままにする場合は true、解除して再操作可能に戻す場合は false
 */
export function shouldKeepOpeningStateAfterNavigation(params: {
  isNewTabMode: boolean;
  disposition: TabDisposition;
  switchedToExistingTab: boolean;
}): boolean {
  if (params.disposition === 'newBackgroundTab') {
    return false;
  }
  if (params.isNewTabMode && !params.switchedToExistingTab && params.disposition === 'newForegroundTab') {
    return false;
  }
  return true;
}
