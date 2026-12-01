import { getOpenNickmarkOnNewTab } from './storage';
import { getNickmarkNewTabUrl, isBrowserNewTabUrl } from './url';

/**
 * `tabs.onCreated` 時点で URL が未確定だった新規タブの追跡有効期限（ミリ秒）
 */
const PENDING_NEW_TAB_TTL_MS = 5000;

/**
 * `tabs.onCreated` 時点で URL 未確定だったタブ ID と登録タイムスタンプのマップ
 */
const pendingCreatedTabIds = new Map<number, number>();

/**
 * 現在 Nickmark ページへの差し替え処理を実行中のタブ ID 集合（重複実行防止用）
 */
const redirectingTabIds = new Set<number>();

/**
 * 有効期限を過ぎた追跡中のタブ ID をマップから除去します。
 * @param now - 現在時刻（ミリ秒）
 * @returns なし
 */
function pruneExpiredPendingTabs(now: number): void {
  for (const [tabId, createdAt] of pendingCreatedTabIds.entries()) {
    if (now - createdAt > PENDING_NEW_TAB_TTL_MS) {
      pendingCreatedTabIds.delete(tabId);
    }
  }
}

/**
 * 追跡中の URL 未確定新規タブ一覧および実行中フラグをすべてクリアします（テスト・初期化用）。
 * @returns なし
 */
export function clearPendingNewTabTracking(): void {
  pendingCreatedTabIds.clear();
  redirectingTabIds.clear();
}

/**
 * ブラウザ標準の新しいタブを Nickmark 専用ページ（`newtab.html`）の新規タブへ差し替えます。
 * `chrome.tabs.update` による同一タブ遷移では Chrome のアドレスバーにフォーカスが残り続けるため、
 * 非 NTP タブを `chrome.tabs.create` で作成してページ本体へフォーカスを移した直後に、
 * 元の新しいタブを `chrome.tabs.remove` で閉じます。
 * @param tab - 差し替え元となるブラウザ標準の新しいタブ情報
 * @returns Nickmark ページタブの作成に成功した場合は true、URL 未取得または失敗時は false
 */
async function replaceTabWithNickmarkNewTab(tab: chrome.tabs.Tab): Promise<boolean> {
  if (typeof tab?.id !== 'number') return false;
  if (redirectingTabIds.has(tab.id)) return false;

  const targetUrl = getNickmarkNewTabUrl();
  if (!targetUrl) return false;

  redirectingTabIds.add(tab.id);
  try {
    const createProps: chrome.tabs.CreateProperties = {
      url: targetUrl,
      active: tab.active ?? true
    };
    if (typeof tab.windowId === 'number') {
      createProps.windowId = tab.windowId;
    }
    if (typeof tab.index === 'number') {
      createProps.index = tab.index;
    }

    // ウィンドウ内唯一のタブ（Cmd+N 等）でウィンドウが閉じないよう、先に Nickmark タブを作成する
    await chrome.tabs.create(createProps);

    try {
      await chrome.tabs.remove(tab.id);
    } catch (removeErr: unknown) {
      // 元の新しいタブがすでに閉じられていた場合等はそのまま続行する
      console.warn('元の新しいタブのクローズに失敗しました:', removeErr);
    }

    return true;
  } catch (err: unknown) {
    console.warn('新しいタブの Nickmark ページへの差し替えに失敗しました:', err);
    return false;
  } finally {
    redirectingTabIds.delete(tab.id);
  }
}

/**
 * `chrome.tabs.onCreated` イベントを受け取り、設定が ON かつブラウザ標準の新しいタブであれば
 * Nickmark 検索ページの新規タブへ差し替えます。
 * 作成直後に URL が未確定（空文字）のタブは一時追跡し、初回の `onUpdated` で再判定します。
 * リンクからの新規タブ作成や拡張機能による明示 URL 指定タブは妨げません。
 * @param tab - 新規作成されたタブ情報
 * @returns Nickmark ページへ差し替えた場合は true、それ以外は false
 */
export async function handleNewTabCreated(tab: chrome.tabs.Tab): Promise<boolean> {
  if (typeof tab?.id !== 'number') return false;

  const now = Date.now();
  pruneExpiredPendingTabs(now);

  const enabled = await getOpenNickmarkOnNewTab();
  if (!enabled) {
    pendingCreatedTabIds.delete(tab.id);
    return false;
  }

  const rawUrl = (tab.pendingUrl || tab.url || '').trim();
  if (!rawUrl) {
    // 環境によって onCreated 時点で URL が空のケースがあるため、初回 onUpdated でのみ再判定する
    pendingCreatedTabIds.set(tab.id, now);
    return false;
  }

  pendingCreatedTabIds.delete(tab.id);
  if (!isBrowserNewTabUrl(rawUrl)) {
    return false;
  }

  return replaceTabWithNickmarkNewTab(tab);
}

/**
 * `chrome.tabs.onUpdated` イベントを受け取り、`onCreated` 時点で URL 未確定だった新規タブが
 * ブラウザ標準の新しいタブとして確定した場合のみ Nickmark 検索ページへ差し替えます。
 * 既存タブからの手動遷移など追跡対象外のタブには一切干渉しません。
 * @param tabId - 更新されたタブ ID
 * @param changeInfo - タブの変更内容
 * @param tab - 更新後のタブ情報
 * @returns Nickmark ページへ差し替えた場合は true、それ以外は false
 */
export async function handleNewTabUpdated(
  tabId: number,
  changeInfo: chrome.tabs.OnUpdatedInfo,
  tab: chrome.tabs.Tab
): Promise<boolean> {
  const createdAt = pendingCreatedTabIds.get(tabId);
  if (createdAt === undefined) return false;

  const now = Date.now();
  if (now - createdAt > PENDING_NEW_TAB_TTL_MS) {
    pendingCreatedTabIds.delete(tabId);
    return false;
  }

  const rawUrl = (changeInfo?.url || tab?.pendingUrl || tab?.url || '').trim();
  if (!rawUrl) {
    return false;
  }

  // 初回 URL 確定時に追跡を解除し、以降のページ遷移へ誤干渉しないようにする
  pendingCreatedTabIds.delete(tabId);

  const enabled = await getOpenNickmarkOnNewTab();
  if (!enabled || !isBrowserNewTabUrl(rawUrl)) {
    return false;
  }

  return replaceTabWithNickmarkNewTab({
    ...tab,
    id: tabId
  });
}

/**
 * タブが閉じられた際に、未確定新規タブの追跡情報をクリーンアップします。
 * @param tabId - 閉じられたタブ ID
 * @returns なし
 */
export function handleTabRemoved(tabId: number): void {
  pendingCreatedTabIds.delete(tabId);
  redirectingTabIds.delete(tabId);
}
