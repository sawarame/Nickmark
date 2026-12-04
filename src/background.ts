import { getCurrentLocale, initI18n, t } from './i18n';
import {
  DEFAULT_SEARCH_FALLBACK_ENABLED_STORAGE_KEY,
  ENABLED_PRESETS_STORAGE_KEY,
  OPEN_IN_CURRENT_IF_NEW_TAB_STORAGE_KEY,
  OPEN_IN_NEW_TAB_STORAGE_KEY,
  OPEN_NICKMARK_ON_NEW_TAB_STORAGE_KEY,
  OPEN_TAB_SEARCH_ENABLED_STORAGE_KEY,
  RuntimeMessage,
  SWITCH_TO_EXISTING_TAB_STORAGE_KEY,
  SYNC_KEY_PREFIX,
  THEME_COLOR_STORAGE_KEY
} from './shared/types';
import { getHelpUrl } from './shared/url';
import {
  clearBookmarksCache,
  clearDefaultSearchFallbackEnabledCache,
  clearEnabledPresetsCache,
  clearOpenInCurrentIfNewTabCache,
  clearOpenInNewTabCache,
  clearOpenNickmarkOnNewTabCache,
  clearOpenTabSearchEnabledCache,
  clearSwitchToExistingTabCache,
  clearThemeColorCache,
  getSyncEnabled,
  loadBookmarksData,
  updateDefaultSearchFallbackEnabledCache,
  updateEnabledPresetsCache,
  updateHistorySearchEnabledCache,
  updateListSortOrderCache,
  updateMaxBatchOpenTabsCache,
  updateOpenInCurrentIfNewTabCache,
  updateOpenInNewTabCache,
  updateOpenNickmarkOnNewTabCache,
  updateOpenTabSearchEnabledCache,
  updateSwitchToExistingTabCache,
  updateSyncEnabledCache,
  updateThemeColorCache
} from './shared/storage';
import { executeBookmarklet } from './shared/commands';
import {
  handleNewTabCreated,
  handleNewTabUpdated,
  handleTabRemoved
} from './shared/newTab';

// 共有型・定数・ユーティリティ・ストレージ・コマンド操作関数をバックグラウンドモジュールからも再エクスポート
export * from './shared/types';
export * from './shared/url';
export * from './shared/toast';
export * from './shared/listSort';
export * from './shared/bookmarkImport';
export * from './shared/presets';
export * from './shared/theme';
export * from './shared/storage';
export * from './shared/search';
export * from './shared/openTabs';
export * from './shared/defaultSearch';
export * from './shared/newTab';
export * from './shared/commands';

// バックグラウンドの Service Worker 環境でのみ初期化とリスナー登録を行う
if (typeof window === 'undefined') {
  initI18n();

  // 起動時にブックマークキャッシュを先読みする
  loadBookmarksData().catch(err => {
    console.error('Failed to pre-warm bookmarks cache on startup:', err);
  });

  // ストレージの変更を監視し、キャッシュや言語設定を常に最新状態に保つ
  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area === 'local') {
      if (changes.language) {
        await initI18n(changes.language.newValue ?? null);
        chrome.contextMenus.update('help-page', {
          title: t('helpMenu')
        }, () => {
          // 拡張機能インストール直後などメニュー未作成時の runtime.lastError を無害化する
          void chrome.runtime.lastError;
        });
      }
      if (changes.isSyncEnabled) {
        updateSyncEnabledCache(!!changes.isSyncEnabled.newValue);
        clearBookmarksCache();
        clearEnabledPresetsCache();
        clearOpenInNewTabCache();
        clearOpenInCurrentIfNewTabCache();
        clearSwitchToExistingTabCache();
        clearOpenTabSearchEnabledCache();
        clearOpenNickmarkOnNewTabCache();
        clearDefaultSearchFallbackEnabledCache();
        clearThemeColorCache();
      }
      if (changes.maxBatchOpenTabs) {
        updateMaxBatchOpenTabsCache(changes.maxBatchOpenTabs.newValue);
      }
      if (changes.historySearchEnabled) {
        updateHistorySearchEnabledCache(!!changes.historySearchEnabled.newValue);
      }
      if (changes.listSortOrder) {
        updateListSortOrderCache(changes.listSortOrder.newValue);
      }
    }

    const isSync = await getSyncEnabled();
    if ((isSync && area === 'sync') || (!isSync && area === 'local')) {
      if (changes.bookmarks || Object.keys(changes).some(k => k.startsWith(SYNC_KEY_PREFIX))) {
        clearBookmarksCache();
      }
      if (changes[ENABLED_PRESETS_STORAGE_KEY]) {
        updateEnabledPresetsCache(changes[ENABLED_PRESETS_STORAGE_KEY].newValue);
      }
      if (changes[OPEN_IN_NEW_TAB_STORAGE_KEY]) {
        updateOpenInNewTabCache(changes[OPEN_IN_NEW_TAB_STORAGE_KEY].newValue);
      }
      if (changes[OPEN_IN_CURRENT_IF_NEW_TAB_STORAGE_KEY]) {
        updateOpenInCurrentIfNewTabCache(changes[OPEN_IN_CURRENT_IF_NEW_TAB_STORAGE_KEY].newValue);
      }
      if (changes[SWITCH_TO_EXISTING_TAB_STORAGE_KEY]) {
        updateSwitchToExistingTabCache(changes[SWITCH_TO_EXISTING_TAB_STORAGE_KEY].newValue);
      }
      if (changes[OPEN_TAB_SEARCH_ENABLED_STORAGE_KEY]) {
        updateOpenTabSearchEnabledCache(changes[OPEN_TAB_SEARCH_ENABLED_STORAGE_KEY].newValue);
      }
      if (changes[OPEN_NICKMARK_ON_NEW_TAB_STORAGE_KEY]) {
        updateOpenNickmarkOnNewTabCache(changes[OPEN_NICKMARK_ON_NEW_TAB_STORAGE_KEY].newValue);
      }
      if (changes[DEFAULT_SEARCH_FALLBACK_ENABLED_STORAGE_KEY]) {
        updateDefaultSearchFallbackEnabledCache(
          changes[DEFAULT_SEARCH_FALLBACK_ENABLED_STORAGE_KEY].newValue
        );
      }
      if (changes[THEME_COLOR_STORAGE_KEY]) {
        updateThemeColorCache(changes[THEME_COLOR_STORAGE_KEY].newValue);
      }
    }
  });

  // オプトイン設定が有効な場合、ブラウザ標準の新しいタブを Nickmark 検索ページへ自動遷移する
  chrome.tabs.onCreated.addListener(tab => {
    void handleNewTabCreated(tab);
  });

  chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    void handleNewTabUpdated(tabId, changeInfo, tab);
  });

  chrome.tabs.onRemoved.addListener(tabId => {
    handleTabRemoved(tabId);
  });

  // 拡張機能のインストール・更新時にコンテキストメニューを作成する
  chrome.runtime.onInstalled.addListener(async () => {
    await initI18n();
    chrome.contextMenus.create({
      id: 'help-page',
      title: t('helpMenu'),
      contexts: ['action']
    });
  });

  // コンテキストメニューのクリックイベント
  chrome.contextMenus.onClicked.addListener(async info => {
    if (info.menuItemId === 'help-page') {
      await initI18n();
      chrome.tabs.create({ url: getHelpUrl(getCurrentLocale()) });
    }
  });

  // ポップアップからのランタイムメッセージを受信する
  chrome.runtime.onMessage.addListener((message: RuntimeMessage, _sender, sendResponse) => {
    if (!message) return;

    if (message.action === 'EXECUTE_BOOKMARKLET') {
      executeBookmarklet(message.payload).then(result => {
        sendResponse(result);
      });
      return true;
    }
  });
}
