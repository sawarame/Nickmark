import { getCurrentLocale, t } from '../i18n';
import {
  BookmarkEntry,
  BookmarkletExecutionResult,
  CommandExecutionResult,
  TabDisposition
} from './types';
import {
  extractBookmarkletCode,
  getHelpUrl,
  hasForbiddenNicknameChars,
  isBookmarkletUrl,
  isNickmarkNewTab,
  isNickmarkNewTabUrl,
  isRestrictedTabUrl,
  isSameUrl,
  isUserScriptsAvailable,
  normalizeCommandPrefix,
  normalizeNicknamePath,
  normalizeUrlForComparison
} from './url';
import {
  createBookmarkEntry,
  getSaveErrorMessage,
  loadBookmarksData,
  saveBookmarksData,
  updateScore
} from './storage';
import { activateTabById } from './openTabs';

/**
 * ブックマークレット実行時のエラー種別に応じた通知メッセージを返します。
 * @param kind - エラー種別（'restricted' | 'not_allowed' | 'empty' | 'failed'）
 * @param detail - 実行エラー詳細文字列（'failed' 時のみ使用）
 * @returns ローカライズ済みメッセージ文字列と推奨表示時間（ミリ秒）
 */
export function buildBookmarkletErrorNotice(
  kind: 'restricted' | 'not_allowed' | 'empty' | 'failed',
  detail?: string
): { message: string; duration: number } {
  switch (kind) {
    case 'restricted':
      return {
        message:
          t('errorBookmarkletRestrictedPage') ||
          'このページ（ブラウザ内部ページやストア等）ではブックマークレットを実行できません。',
        duration: 4500
      };
    case 'not_allowed':
      return {
        message:
          t('errorUserScriptsNotAllowed') ||
          'ブックマークレットを実行するには、拡張機能の詳細設定（chrome://extensions）で「ユーザー スクリプトを許可する」を有効にしてください。',
        duration: 5000
      };
    case 'empty':
      return {
        message: t('errorBookmarkletEmpty') || 'ブックマークレットのコードが空です。',
        duration: 4000
      };
    case 'failed':
      return {
        message:
          t('errorBookmarkletExecutionFailed', [detail || '']) ||
          `ブックマークレットの実行中にエラーが発生しました: ${detail || ''}`,
        duration: 5000
      };
  }
}

/**
 * `chrome.userScripts` API を使用して指定タブのメインワールド（MAIN）上でブックマークレットを実行します。
 * 特殊ページや権限未有効時・実行エラー時は例外を投げず、エラー種別とメッセージを返します。
 * @param params - 実行対象のタブ情報およびブックマークレット情報
 * @returns 実行成否およびエラー詳細を含む結果オブジェクト
 */
export async function executeBookmarklet(params: {
  tabId: number;
  tabUrl?: string;
  bookmarkletUrl: string;
  matchedTemplateUrl?: string;
  matchedNickname?: string;
}): Promise<BookmarkletExecutionResult> {
  const { tabId, tabUrl, bookmarkletUrl, matchedTemplateUrl, matchedNickname } = params;

  if (isRestrictedTabUrl(tabUrl)) {
    const notice = buildBookmarkletErrorNotice('restricted');
    return { success: false, errorKind: 'restricted', errorMessage: notice.message };
  }

  if (!isUserScriptsAvailable()) {
    const notice = buildBookmarkletErrorNotice('not_allowed');
    return { success: false, errorKind: 'not_allowed', errorMessage: notice.message };
  }

  const code = extractBookmarkletCode(bookmarkletUrl).trim();
  if (!code) {
    const notice = buildBookmarkletErrorNotice('empty');
    return { success: false, errorKind: 'empty', errorMessage: notice.message };
  }

  try {
    const results = await chrome.userScripts.execute({
      target: { tabId },
      js: [{ code }],
      world: 'MAIN',
      injectImmediately: true
    });

    const failedResult = results?.find(res => 'error' in res && !!res.error);
    if (failedResult && 'error' in failedResult && failedResult.error) {
      const notice = buildBookmarkletErrorNotice('failed', failedResult.error);
      return { success: false, errorKind: 'failed', errorMessage: notice.message };
    }

    await updateScore(bookmarkletUrl, matchedTemplateUrl, matchedNickname);
    return { success: true };
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : String(err);
    const kind = /Cannot access|extensions gallery cannot be scripted|scheme/i.test(errMsg)
      ? 'restricted'
      : /userScripts|User scripts/i.test(errMsg)
        ? 'not_allowed'
        : 'failed';
    const notice = buildBookmarkletErrorNotice(kind, errMsg);
    return { success: false, errorKind: kind, errorMessage: notice.message };
  }
}

/**
 * タブの開き方を明示指定する修飾キー（Shift / Cmd / Ctrl / Alt）が押下されているかを判定します。
 * @param modifiers - キーボードまたはマウスイベントの修飾キー押下状態
 * @returns いずれかの修飾キーが押下されている場合は true、すべて未押下の場合は false
 */
export function hasTabModifierKey(modifiers: {
  shiftKey?: boolean;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
}): boolean {
  return Boolean(
    modifiers.shiftKey || modifiers.metaKey || modifiers.ctrlKey || modifiers.altKey
  );
}

/**
 * URL 遷移時の追加オプション
 */
export interface NavigateUrlOptions {
  /** すでに同じ URL が開いているタブへ移動する機能を有効にするか（修飾キーなし かつ 設定 ON の場合のみ true） */
  switchToExistingTab?: boolean;
  /** 現在のウィンドウ ID（既存タブ検索時の優先順位判定に使用） */
  currentWindowId?: number;
}

/**
 * 指定されたタブ一覧から、対象 URL と正規化比較で一致する既存タブを優先順位付きで検索します。
 * 優先順位:
 * 1. 現在のウィンドウのアクティブタブ
 * 2. 現在のウィンドウの他タブ
 * 3. 他ウィンドウのアクティブタブ
 * 4. 他ウィンドウの他タブ
 * タブ側の比較対象 URL は `tab.url || tab.pendingUrl` とし、URL またはタブ ID を持たないタブは除外します。
 * @param tabs - 検索対象のタブ一覧（`chrome.tabs.query({})` の結果）
 * @param targetUrl - 遷移先の解決済み URL
 * @param currentWindowId - 現在のウィンドウ ID（未取得時は undefined）
 * @returns 最も優先度の高い一致タブ（見つからない場合は undefined）
 */
export function findMatchingExistingTab(
  tabs: readonly chrome.tabs.Tab[],
  targetUrl: string,
  currentWindowId?: number
): chrome.tabs.Tab | undefined {
  const normalizedTarget = normalizeUrlForComparison(targetUrl);
  if (!normalizedTarget) return undefined;

  let bestTab: chrome.tabs.Tab | undefined;
  let bestPriority = Number.POSITIVE_INFINITY;

  for (const tab of tabs) {
    if (typeof tab.id !== 'number') continue;
    const tabUrl = tab.url || tab.pendingUrl;
    if (!tabUrl) continue;
    if (normalizeUrlForComparison(tabUrl) !== normalizedTarget) continue;

    const isCurrentWindow =
      currentWindowId !== undefined && tab.windowId === currentWindowId;
    const isActive = Boolean(tab.active);
    // 0: 現ウィンドウ・アクティブ, 1: 現ウィンドウ・他タブ, 2: 他ウィンドウ・アクティブ, 3: 他ウィンドウ・他タブ
    const priority = (isCurrentWindow ? 0 : 2) + (isActive ? 0 : 1);

    if (priority < bestPriority) {
      bestPriority = priority;
      bestTab = tab;
      if (priority === 0) break;
    }
  }

  return bestTab;
}

/**
 * 指定 URL と一致する既存タブを全ウィンドウから検索し、見つかった場合はそのタブへ移動します。
 * - 現在アクティブなタブ自身と一致した場合はリロードや再遷移を行わず true を返します。
 * - 現在のウィンドウ内の別タブと一致した場合はそのタブをアクティブにして true を返します。
 * - 別ウィンドウのタブと一致した場合は対象タブをアクティブ化し、そのウィンドウを前面フォーカスして true を返します。
 * - 一致タブが見つからない場合やタブ切替に失敗した場合は false を返します（呼び出し元で通常遷移へフォールバック）。
 * @param targetUrl - 遷移先の解決済み URL
 * @param currentTabId - 現在のアクティブタブ ID（任意）
 * @param currentWindowId - 現在のウィンドウ ID（任意）
 * @returns 既存タブへの切り替え（または現在タブ一致による維持）を完了した場合は true、通常遷移が必要な場合は false
 */
export async function trySwitchToExistingTab(
  targetUrl: string,
  currentTabId?: number,
  currentWindowId?: number
): Promise<boolean> {
  if (!normalizeUrlForComparison(targetUrl)) return false;

  try {
    let effectiveWindowId = currentWindowId;
    let effectiveTabId = currentTabId;

    if (effectiveWindowId === undefined) {
      const activeTabs = await chrome.tabs.query({ active: true, currentWindow: true });
      if (activeTabs.length > 0) {
        effectiveWindowId = activeTabs[0].windowId;
        if (effectiveTabId === undefined) {
          effectiveTabId = activeTabs[0].id;
        }
      }
    }

    const allTabs = await chrome.tabs.query({});
    const matchedTab = findMatchingExistingTab(allTabs, targetUrl, effectiveWindowId);
    if (!matchedTab || typeof matchedTab.id !== 'number') {
      return false;
    }

    const isCurrentActiveTab =
      (effectiveTabId !== undefined && matchedTab.id === effectiveTabId) ||
      (effectiveWindowId !== undefined &&
        matchedTab.windowId === effectiveWindowId &&
        Boolean(matchedTab.active));

    if (isCurrentActiveTab) {
      // すでに現在アクティブなタブ自身で同じ URL が開かれている場合はリロードせず維持する
      return true;
    }

    await activateTabById(matchedTab.id, matchedTab.windowId, effectiveWindowId);
    return true;
  } catch (err: unknown) {
    console.warn('既存タブの検索・切り替えに失敗したため通常遷移へフォールバックします:', err);
    return false;
  }
}

/**
 * 修飾キーの押下状態および設定値・現在タブ状態から、ポップアップ遷移時のタブの開き方を決定します。
 * - Shift キー併用時: 設定や現在タブにかかわらず新しいバックグラウンドタブで開きます。
 * - Cmd/Ctrl/Alt キー併用時: 設定や現在タブにかかわらず新しいフォアグラウンドタブで開きます。
 * - 修飾キーなし: 「デフォルトで別タブで開く」が有効でも、「“新しいタブ”のときはそのタブで開く」が有効かつ
 *   現在のタブが新しいタブである場合は現在のタブ（currentTab）で開きます。
 * @param modifiers - キーボードまたはマウスイベントの修飾キー押下状態
 * @param openInNewTabByDefault - デフォルトで別タブで開く設定が有効かどうか
 * @param openInCurrentIfNewTab - 新しいタブのときはそのタブで開く設定が有効かどうか（省略時は false）
 * @param isCurrentTabNewTab - 現在のアクティブタブが新しいタブページかどうか（省略時は false）
 * @returns 決定されたタブの開き方（TabDisposition）
 */
export function resolvePopupTabDisposition(
  modifiers: { shiftKey?: boolean; metaKey?: boolean; ctrlKey?: boolean; altKey?: boolean },
  openInNewTabByDefault: boolean,
  openInCurrentIfNewTab: boolean = false,
  isCurrentTabNewTab: boolean = false
): TabDisposition {
  if (modifiers.shiftKey) return 'newBackgroundTab';
  if (modifiers.metaKey || modifiers.ctrlKey || modifiers.altKey) return 'newForegroundTab';
  if (!openInNewTabByDefault) return 'currentTab';
  if (openInCurrentIfNewTab && isCurrentTabNewTab) return 'currentTab';
  return 'newForegroundTab';
}

/**
 * ブックマークの学習スコアを更新せずに、指定された URL をタブの開き方に応じて開きます。
 * `options.switchToExistingTab` が有効（かつバックグラウンド指定でない場合）は、
 * 同じ URL を開いている既存タブを検索してフォーカス移動し、見つからない場合のみ通常遷移を行います。
 * ブラウザ履歴候補などスコア更新対象外の遷移で使用します。
 * @param targetUrl - 遷移先の解決済み URL
 * @param disposition - タブの開き方（現在タブ / 新規フォアグラウンド / 新規バックグラウンド）
 * @param tabId - 現在タブ更新時に使用するタブ ID（省略時は現在のアクティブタブ）
 * @param options - 既存タブ移動に関する追加オプション（任意）
 * @returns 既存タブへ移動した場合は true、通常の遷移・新規タブ作成を行った場合は false
 */
export async function openUrlWithDisposition(
  targetUrl: string,
  disposition: TabDisposition,
  tabId?: number,
  options?: NavigateUrlOptions
): Promise<boolean> {
  if (options?.switchToExistingTab && disposition !== 'newBackgroundTab') {
    const switched = await trySwitchToExistingTab(targetUrl, tabId, options.currentWindowId);
    if (switched) return true;
  }

  switch (disposition) {
    case 'currentTab':
      if (tabId !== undefined) {
        await chrome.tabs.update(tabId, { url: targetUrl });
      } else {
        await chrome.tabs.update({ url: targetUrl });
      }
      break;
    case 'newForegroundTab':
      await chrome.tabs.create({ url: targetUrl, active: true });
      break;
    case 'newBackgroundTab':
      await chrome.tabs.create({ url: targetUrl, active: false });
      break;
  }
  return false;
}

/**
 * 指定された URL へ遷移し、あわせて使用スコアを更新します。
 * 既存タブへの移動が成立した場合も、通常遷移時と同様にブックマークの学習スコアを更新します。
 * @param targetUrl - 遷移先の解決済み URL
 * @param disposition - タブの開き方（現在タブ / 新規フォアグラウンド / 新規バックグラウンド）
 * @param tabId - 現在タブ更新時に使用するタブ ID（省略時は現在のアクティブタブ）
 * @param matchedTemplateUrl - スコア更新用のテンプレート URL（任意）
 * @param matchedNickname - スコア更新用のニックネーム（任意）
 * @param options - 既存タブ移動に関する追加オプション（任意）
 * @returns 既存タブへ移動した場合は true、通常の遷移・新規タブ作成を行った場合は false
 */
export async function navigateWithDisposition(
  targetUrl: string,
  disposition: TabDisposition,
  tabId?: number,
  matchedTemplateUrl?: string,
  matchedNickname?: string,
  options?: NavigateUrlOptions
): Promise<boolean> {
  await updateScore(targetUrl, matchedTemplateUrl, matchedNickname);
  return openUrlWithDisposition(targetUrl, disposition, tabId, options);
}

/**
 * ブックマーク辞書を保存し、成功時は `success_toast`、失敗時は `error` の実行結果を返します。
 * @param bookmarks - 保存対象のブックマーク辞書
 * @param successMessage - 保存成功時のメッセージ
 * @returns 保存結果を格納した `CommandExecutionResult`
 */
async function saveBookmarksResult(
  bookmarks: Record<string, BookmarkEntry[]>,
  successMessage: string
): Promise<CommandExecutionResult> {
  try {
    await saveBookmarksData(bookmarks);
    return { outcome: 'success_toast', message: successMessage };
  } catch (err: unknown) {
    return { outcome: 'error', message: getSaveErrorMessage(err) };
  }
}

/**
 * ニックネーム使用不可文字エラー用のローカライズ済みメッセージを返します。
 * @returns エラーメッセージ文字列
 */
function getForbiddenNicknameMessage(): string {
  return (
    t('errorNicknameForbiddenChars') ||
    'ニックネームに使用できない文字（空白、: ; \\ % ? # & = * " \' ` < > | など）が含まれています。'
  );
}

/**
 * コマンド実行時の呼び出し元コンテキストオプション
 */
export interface ExecuteNickmarkCommandOptions {
  /** Nickmark 専用の新しいタブページ（`newtab.html`）から呼び出されているかどうか */
  isNewTabPage?: boolean;
}

/**
 * Nickmark のコマンド（`:add`, `:addall`, `:rm`, `:ls`, `:prefs`, `:help`、および `;` 起動）を実行します。
 * UI への副作用（ポップアップ内フィードバック、確認ダイアログ等）は直接行わず、
 * 呼び出し元が解釈できる `CommandExecutionResult` を返します。
 * @param resolvedContent - 実行するコマンド文字列
 * @param currentTab - 現在アクティブなタブ情報
 * @param options - 呼び出し元コンテキストオプション（任意）
 * @returns コマンドの実行結果オブジェクト
 */
export async function executeNickmarkCommand(
  resolvedContent: string,
  currentTab: chrome.tabs.Tab | undefined,
  options?: ExecuteNickmarkCommandOptions
): Promise<CommandExecutionResult> {
  const isNewTabPage = Boolean(options?.isNewTabPage || isNickmarkNewTab(currentTab));
  const trimmed = normalizeCommandPrefix(resolvedContent.trim());
  const parts = trimmed.split(/\s+/);
  const cmd = parts[0];

  if (cmd === ':ls') {
    if (chrome.runtime.openOptionsPage) {
      await chrome.runtime.openOptionsPage();
      return { outcome: 'executed_close' };
    }
    if (isNewTabPage && currentTab?.id !== undefined) {
      await chrome.tabs.update(currentTab.id, { url: chrome.runtime.getURL('list.html') });
      return { outcome: 'executed_keep_open' };
    }
    await chrome.tabs.create({ url: chrome.runtime.getURL('list.html') });
    return { outcome: 'executed_close' };
  }

  if (cmd === ':prefs') {
    const prefsUrl = chrome.runtime.getURL('preferences.html');
    if (isNewTabPage && currentTab?.id !== undefined) {
      await chrome.tabs.update(currentTab.id, { url: prefsUrl });
      return { outcome: 'executed_keep_open' };
    }
    await chrome.tabs.create({ url: prefsUrl });
    return { outcome: 'executed_close' };
  }

  if (cmd === ':help') {
    const helpUrl = getHelpUrl(getCurrentLocale());
    if (isNewTabPage && currentTab?.id !== undefined) {
      await chrome.tabs.update(currentTab.id, { url: helpUrl });
      return { outcome: 'executed_keep_open' };
    }
    await chrome.tabs.create({ url: helpUrl });
    return { outcome: 'executed_close' };
  }

  if (cmd === ':addall' || cmd === ':aa') {
    const nickname = normalizeNicknamePath(parts[1] || '');
    if (!nickname) {
      return {
        outcome: 'error',
        message: t('errorNicknameRequired') || 'ニックネームを指定してください。'
      };
    }
    if (hasForbiddenNicknameChars(nickname)) {
      return {
        outcome: 'error',
        message: getForbiddenNicknameMessage()
      };
    }

    const tabs = await chrome.tabs.query({ currentWindow: true });
    const bookmarks = await loadBookmarksData();
    if (!bookmarks[nickname]) bookmarks[nickname] = [];

    let addedCount = 0;
    for (const tab of tabs) {
      if (
        tab.url &&
        !tab.url.startsWith('chrome://') &&
        !tab.url.startsWith('edge://') &&
        !isNickmarkNewTabUrl(tab.url)
      ) {
        if (!bookmarks[nickname].some(b => isSameUrl(b.url, tab.url!))) {
          bookmarks[nickname].push(createBookmarkEntry(tab.url, tab.title || ''));
          addedCount++;
        }
      }
    }

    if (addedCount > 0) {
      return saveBookmarksResult(
        bookmarks,
        t('bookmarkAllAddedMessage', [addedCount.toString(), nickname]) ||
          `${addedCount} 件のタブを '${nickname}' として登録しました！`
      );
    }

    return {
      outcome: 'success_toast',
      message:
        t('bookmarkAlreadyExistsMessage', [nickname]) ||
        `このURLはすでにニックネーム「${nickname}」に登録されています。`
    };
  }

  if (cmd === ':add' || cmd === ':a') {
    const nickname = normalizeNicknamePath(parts[1] || '');
    if (!nickname) {
      return {
        outcome: 'info_prompt',
        message:
          t('popupAddEnterPrompt') ||
          'ニックネームを入力して Enter で登録してください（例: :add gh）',
        suggestedInput: ':add '
      };
    }
    if (hasForbiddenNicknameChars(nickname)) {
      return {
        outcome: 'error',
        message: getForbiddenNicknameMessage()
      };
    }

    const secondArg = parts[2] || '';
    const isBookmarkletArg = isBookmarkletUrl(secondArg);
    const isDirectHttpUrl = /^https?:\/\/\S+$/i.test(secondArg);
    const isDirectUrl = isBookmarkletArg || isDirectHttpUrl;

    if (!isDirectUrl && isNewTabPage) {
      return {
        outcome: 'error',
        message:
          t('newTabAddCurrentTabNotSupported') ||
          '新しいタブページ自身はブックマーク登録できません。URL を直接指定してください（例: :add gh https://github.com）'
      };
    }

    // ブックマークレットはコード内の空白を保持するためニックネーム以降の全文字列をコードとして取得する
    const rawAfterNicknameMatch = trimmed.match(/^:(?:add|a)\s+\S+\s+([\s\S]+)$/);
    const targetUrl = isBookmarkletArg
      ? (rawAfterNicknameMatch ? rawAfterNicknameMatch[1].trim() : secondArg)
      : isDirectHttpUrl
        ? secondArg
        : (currentTab?.url || '');
    const customTitle = isBookmarkletArg
      ? ''
      : isDirectHttpUrl
        ? parts.slice(3).join(' ').trim()
        : parts.slice(2).join(' ').trim();
    const defaultTitle = isDirectUrl ? '' : (currentTab?.title || '');

    if (!targetUrl) {
      return {
        outcome: 'error',
        message:
          t('popupNoOpenableTabUrl') ||
          '現在のタブから登録可能な URL を取得できませんでした。'
      };
    }

    const bookmarks = await loadBookmarksData();
    if (!bookmarks[nickname]) bookmarks[nickname] = [];
    const existingEntry = bookmarks[nickname].find(b => isSameUrl(b.url, targetUrl));

    if (!existingEntry) {
      bookmarks[nickname].push(createBookmarkEntry(targetUrl, customTitle || defaultTitle));
      return saveBookmarksResult(
        bookmarks,
        t('bookmarkAddedMessage', [nickname]) || `'${nickname}' として登録しました！`
      );
    }

    if (customTitle) {
      existingEntry.title = customTitle;
      return saveBookmarksResult(
        bookmarks,
        t('bookmarkTitleUpdatedMessage', [nickname]) ||
          `ニックネーム「${nickname}」のタイトルを更新しました！`
      );
    }

    return {
      outcome: 'success_toast',
      message:
        t('bookmarkAlreadyExistsMessage', [nickname]) ||
        `このURLはすでにニックネーム「${nickname}」に登録されています。`
    };
  }

  if (cmd === ':rm') {
    const rawNickname = parts[1];
    const rawAfterRmMatch = trimmed.match(/^:rm\s+\S+\s+([\s\S]+)$/);
    const urlToDelete = rawAfterRmMatch ? rawAfterRmMatch[1].trim() : '';

    if (!rawNickname) {
      return {
        outcome: 'error',
        message: t('errorNicknameRequired') || 'ニックネームを指定してください。'
      };
    }

    const bookmarks = await loadBookmarksData();
    const normNickname = normalizeNicknamePath(rawNickname);
    const nickname = bookmarks[normNickname] ? normNickname : rawNickname;

    if (!bookmarks[nickname]) {
      return {
        outcome: 'error',
        message: t('errorNicknameNotFound', [nickname]) || 'ニックネームが見つかりませんでした。'
      };
    }

    if (urlToDelete) {
      const initialLength = bookmarks[nickname].length;
      bookmarks[nickname] = bookmarks[nickname].filter(b => !isSameUrl(b.url, urlToDelete));
      if (bookmarks[nickname].length === 0) {
        delete bookmarks[nickname];
      }

      if (!bookmarks[nickname] || bookmarks[nickname].length < initialLength) {
        return saveBookmarksResult(
          bookmarks,
          t('bookmarkUrlRemovedMessage', [nickname]) || `'${nickname}' の URL を削除しました。`
        );
      }
      return {
        outcome: 'error',
        message: t('errorUrlNotFound', [nickname]) || 'URL が見つかりませんでした。'
      };
    }

    if (bookmarks[nickname].length > 1) {
      const message =
        t('errorMultipleUrlsFound') ||
        '複数の URL が登録されています。候補から選択してください。';
      return {
        outcome: 'info_prompt',
        message,
        suggestedInput: `:rm ${nickname} `
      };
    }

    delete bookmarks[nickname];
    return saveBookmarksResult(
      bookmarks,
      t('bookmarkRemovedMessage', [nickname]) || `'${nickname}' を削除しました。`
    );
  }

  return {
    outcome: 'error',
    message: t('popupNoMatches') || '一致する候補が見つかりませんでした。'
  };
}
