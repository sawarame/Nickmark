/**
 * 新しいタブでの Nickmark 検索ページ自動遷移・設定同期・コマンド挙動・多言語定義のユニットテスト
 */
import test, { before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);

/**
 * テスト用のインメモリ Chrome API モックを生成してグローバルに登録します。
 * @returns ストレージ状態・タブモック・呼び出し履歴・onChanged トリガーを含む制御オブジェクト
 */
function installChromeMock() {
  const localStore = {};
  const syncStore = {};
  const storageListeners = [];
  const callLog = {
    tabsUpdate: [],
    tabsCreate: [],
    tabsRemove: [],
    windowsUpdate: [],
    openOptionsPageCount: 0,
    order: []
  };

  let mockTabs = [];
  let tabsUpdateError = null;
  let tabsCreateError = null;
  let tabsRemoveError = null;

  /**
   * ストレージ領域に対する get/set/remove/clear のモック実装を生成します。
   * @param store - バックエンドのインメモリオブジェクト
   * @returns Chrome StorageArea 互換モックオブジェクト
   */
  const createArea = store => ({
    async get(keys) {
      if (keys === null || keys === undefined) {
        return { ...store };
      }
      if (typeof keys === 'string') {
        return keys in store ? { [keys]: store[keys] } : {};
      }
      if (Array.isArray(keys)) {
        const result = {};
        for (const key of keys) {
          if (key in store) result[key] = store[key];
        }
        return result;
      }
      const result = {};
      for (const [key, fallback] of Object.entries(keys)) {
        result[key] = key in store ? store[key] : fallback;
      }
      return result;
    },
    async set(items) {
      Object.assign(store, items);
    },
    async remove(keys) {
      const list = Array.isArray(keys) ? keys : [keys];
      for (const key of list) {
        delete store[key];
      }
    },
    async clear() {
      for (const key of Object.keys(store)) {
        delete store[key];
      }
    }
  });

  globalThis.chrome = {
    runtime: {
      id: 'test-extension-id',
      getURL: p => `chrome-extension://test-extension-id/${p.replace(/^\/+/, '')}`,
      openOptionsPage: async () => {
        callLog.openOptionsPageCount += 1;
      }
    },
    i18n: {
      getUILanguage: () => 'ja',
      getMessage: key => {
        const map = {
          newTabAddCurrentTabNotSupported:
            '新しいタブページ自身はブックマーク登録できません。URL を直接指定してください（例: :add dev https://example.com）。',
          newTabBookmarkletNotSupported:
            '新しいタブページ上ではブックマークレットを実行できません。対象ページ上でポップアップから実行してください。'
        };
        return map[key] || '';
      }
    },
    storage: {
      local: createArea(localStore),
      sync: createArea(syncStore),
      onChanged: {
        addListener: fn => storageListeners.push(fn),
        removeListener: fn => {
          const idx = storageListeners.indexOf(fn);
          if (idx !== -1) storageListeners.splice(idx, 1);
        }
      }
    },
    tabs: {
      query: async queryInfo => {
        if (queryInfo && queryInfo.currentWindow) {
          return mockTabs.filter(t => t.windowId === 10);
        }
        return mockTabs;
      },
      update: async (tabId, props) => {
        callLog.tabsUpdate.push({ tabId, props });
        if (tabsUpdateError) {
          throw tabsUpdateError;
        }
        return { id: tabId, ...props };
      },
      create: async props => {
        callLog.tabsCreate.push(props);
        callLog.order.push('create');
        if (tabsCreateError) {
          throw tabsCreateError;
        }
        return { id: 999, ...props };
      },
      remove: async tabId => {
        callLog.tabsRemove.push(tabId);
        callLog.order.push('remove');
        if (tabsRemoveError) {
          throw tabsRemoveError;
        }
      }
    },
    windows: {
      update: async (windowId, props) => {
        callLog.windowsUpdate.push({ windowId, props });
        return { id: windowId, ...props };
      }
    }
  };

  return {
    localStore,
    syncStore,
    callLog,
    setMockTabs(tabs) {
      mockTabs = tabs;
    },
    setTabsUpdateError(err) {
      tabsUpdateError = err;
    },
    setTabsCreateError(err) {
      tabsCreateError = err;
    },
    setTabsRemoveError(err) {
      tabsRemoveError = err;
    },
    resetAll() {
      for (const k of Object.keys(localStore)) delete localStore[k];
      for (const k of Object.keys(syncStore)) delete syncStore[k];
      mockTabs = [];
      callLog.tabsUpdate.length = 0;
      callLog.tabsCreate.length = 0;
      callLog.tabsRemove.length = 0;
      callLog.windowsUpdate.length = 0;
      callLog.openOptionsPageCount = 0;
      callLog.order.length = 0;
      tabsUpdateError = null;
      tabsCreateError = null;
      tabsRemoveError = null;
    },
    emitStorageChanged(changes, area) {
      for (const listener of storageListeners) {
        listener(changes, area);
      }
    }
  };
}

let tempDir;
let mock;
let urlMod;
let storageMod;
let newTabMod;
let commandsMod;
let searchMod;
let presetsMod;
let defaultSearchMod;
let typesMod;

before(() => {
  mock = installChromeMock();
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nickmark-newtab-test-'));

  const tsconfigPath = path.join(tempDir, 'tsconfig.test.json');
  fs.writeFileSync(
    tsconfigPath,
    JSON.stringify({
      compilerOptions: {
        target: 'ES2022',
        module: 'commonjs',
        moduleResolution: 'node',
        esModuleInterop: true,
        skipLibCheck: true,
        strict: false,
        noImplicitAny: false,
        rootDir: path.join(repoRoot, 'src'),
        outDir: tempDir,
        typeRoots: [path.join(repoRoot, 'node_modules', '@types')],
        types: ['chrome'],
        ignoreDeprecations: '6.0'
      },
      files: [
        path.join(repoRoot, 'src/shared/url.ts'),
        path.join(repoRoot, 'src/shared/storage.ts'),
        path.join(repoRoot, 'src/shared/newTab.ts'),
        path.join(repoRoot, 'src/shared/commands.ts'),
        path.join(repoRoot, 'src/shared/search.ts'),
        path.join(repoRoot, 'src/shared/presets.ts'),
        path.join(repoRoot, 'src/shared/defaultSearch.ts')
      ]
    }),
    'utf8'
  );

  const tscBin = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  execFileSync(tscBin, ['-p', tsconfigPath], { cwd: repoRoot, stdio: 'pipe' });

  fs.symlinkSync(path.join(repoRoot, 'node_modules'), path.join(tempDir, 'node_modules'), 'dir');

  urlMod = require(path.join(tempDir, 'shared/url.js'));
  storageMod = require(path.join(tempDir, 'shared/storage.js'));
  newTabMod = require(path.join(tempDir, 'shared/newTab.js'));
  commandsMod = require(path.join(tempDir, 'shared/commands.js'));
  searchMod = require(path.join(tempDir, 'shared/search.js'));
  presetsMod = require(path.join(tempDir, 'shared/presets.js'));
  defaultSearchMod = require(path.join(tempDir, 'shared/defaultSearch.js'));
  typesMod = require(path.join(tempDir, 'shared/types.js'));
});

after(() => {
  if (tempDir && fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

describe('新しいタブ URL 判定 (isBrowserNewTabUrl / isNickmarkNewTabUrl / isNewTabUrl / isChromeNewTab)', () => {
  test('ブラウザ標準の新しいタブと Nickmark の newtab.html を適切に判別する', () => {
    const nickmarkNewTabUrl = urlMod.getNickmarkNewTabUrl();
    assert.equal(nickmarkNewTabUrl, 'chrome-extension://test-extension-id/newtab.html');

    for (const browserUrl of [
      'chrome://newtab/',
      'CHROME://NEWTAB',
      'chrome://new-tab-page/?foo=1',
      'edge://newtab/',
      'brave://newtab/',
      'about:newtab'
    ]) {
      assert.equal(urlMod.isBrowserNewTabUrl(browserUrl), true);
      assert.equal(urlMod.isNickmarkNewTabUrl(browserUrl), false);
      assert.equal(urlMod.isNewTabUrl(browserUrl), true);
      assert.equal(urlMod.isChromeNewTab({ url: browserUrl }), true);
    }

    assert.equal(urlMod.isBrowserNewTabUrl(nickmarkNewTabUrl), false);
    assert.equal(urlMod.isNickmarkNewTabUrl(nickmarkNewTabUrl), true);
    assert.equal(urlMod.isNickmarkNewTabUrl(`${nickmarkNewTabUrl}?from=tab#top`), true);
    assert.equal(urlMod.isNewTabUrl(nickmarkNewTabUrl), true);
    assert.equal(urlMod.isChromeNewTab({ url: nickmarkNewTabUrl }), true);
    assert.equal(urlMod.isNickmarkNewTab({ pendingUrl: nickmarkNewTabUrl }), true);

    assert.equal(urlMod.isNewTabUrl('https://example.com'), false);
    assert.equal(urlMod.isNewTabUrl('chrome-extension://test-extension-id/list.html'), false);
  });
});

describe('新しいタブ設定ストレージ (getOpenNickmarkOnNewTab / setOpenNickmarkOnNewTab / storage.onChanged)', () => {
  test('デフォルト OFF で動作し、同期 ON/OFF に応じて保存先とキャッシュが連動する', async () => {
    mock.resetAll();
    storageMod.updateSyncEnabledCache(false);
    storageMod.clearOpenNickmarkOnNewTabCache();

    assert.equal(await storageMod.getOpenNickmarkOnNewTab(true), false);

    await storageMod.setOpenNickmarkOnNewTab(true);
    assert.equal(mock.localStore[typesMod.OPEN_NICKMARK_ON_NEW_TAB_STORAGE_KEY], true);
    assert.equal(mock.syncStore[typesMod.OPEN_NICKMARK_ON_NEW_TAB_STORAGE_KEY], undefined);
    assert.equal(await storageMod.getOpenNickmarkOnNewTab(), true);

    // 同期 ON へ切替時は sync と local の双方へ保存される
    await storageMod.setSyncEnabled(true);
    await storageMod.setOpenNickmarkOnNewTab(false);
    assert.equal(mock.syncStore[typesMod.OPEN_NICKMARK_ON_NEW_TAB_STORAGE_KEY], false);
    assert.equal(mock.localStore[typesMod.OPEN_NICKMARK_ON_NEW_TAB_STORAGE_KEY], false);
    assert.equal(await storageMod.getOpenNickmarkOnNewTab(), false);

    // storage.onChanged 経由でキャッシュが更新される
    mock.emitStorageChanged(
      { [typesMod.OPEN_NICKMARK_ON_NEW_TAB_STORAGE_KEY]: { newValue: true } },
      'sync'
    );
    assert.equal(await storageMod.getOpenNickmarkOnNewTab(), true);
  });
});

describe('新しいタブ自動遷移ハンドラ (handleNewTabCreated / handleNewTabUpdated / handleTabRemoved)', () => {
  test('設定 OFF 時は新しいタブを作成しても一切差し替えない', async () => {
    mock.resetAll();
    newTabMod.clearPendingNewTabTracking();
    storageMod.updateSyncEnabledCache(false);
    storageMod.updateOpenNickmarkOnNewTabCache(false);

    const redirected = await newTabMod.handleNewTabCreated({
      id: 101,
      windowId: 10,
      index: 2,
      active: true,
      pendingUrl: 'chrome://newtab/'
    });
    assert.equal(redirected, false);
    assert.equal(mock.callLog.tabsCreate.length, 0);
    assert.equal(mock.callLog.tabsRemove.length, 0);
  });

  test('設定 ON 時は onCreated のブラウザ標準新しいタブを newtab.html の新規タブ作成→元タブ削除の順で差し替える', async () => {
    mock.resetAll();
    newTabMod.clearPendingNewTabTracking();
    storageMod.updateSyncEnabledCache(false);
    storageMod.updateOpenNickmarkOnNewTabCache(true);

    const redirected = await newTabMod.handleNewTabCreated({
      id: 102,
      windowId: 10,
      index: 3,
      active: true,
      pendingUrl: 'chrome://newtab/'
    });
    assert.equal(redirected, true);
    assert.deepEqual(mock.callLog.order, ['create', 'remove']);
    assert.deepEqual(mock.callLog.tabsCreate[0], {
      url: 'chrome-extension://test-extension-id/newtab.html',
      active: true,
      windowId: 10,
      index: 3
    });
    assert.deepEqual(mock.callLog.tabsRemove, [102]);
  });

  test('tabs.create 失敗時は元タブを閉じずに false を返し、tabs.remove 失敗時も安全に true を返す', async () => {
    mock.resetAll();
    newTabMod.clearPendingNewTabTracking();
    storageMod.updateSyncEnabledCache(false);
    storageMod.updateOpenNickmarkOnNewTabCache(true);

    mock.setTabsCreateError(new Error('Window closed'));
    const failedRes = await newTabMod.handleNewTabCreated({
      id: 103,
      windowId: 10,
      index: 0,
      active: true,
      pendingUrl: 'chrome://newtab/'
    });
    assert.equal(failedRes, false);
    assert.equal(mock.callLog.tabsRemove.length, 0);

    mock.resetAll();
    storageMod.updateSyncEnabledCache(false);
    storageMod.updateOpenNickmarkOnNewTabCache(true);
    mock.setTabsRemoveError(new Error('No tab with id'));
    const partialRes = await newTabMod.handleNewTabCreated({
      id: 104,
      windowId: 10,
      index: 1,
      active: false,
      pendingUrl: 'chrome://newtab/'
    });
    assert.equal(partialRes, true);
    assert.equal(mock.callLog.tabsCreate[0].active, false);
  });

  test('onCreated 時点で URL が空のタブは初回 onUpdated で chrome://newtab/ が確定したときのみ差し替える', async () => {
    mock.resetAll();
    newTabMod.clearPendingNewTabTracking();
    storageMod.updateSyncEnabledCache(false);
    storageMod.updateOpenNickmarkOnNewTabCache(true);

    const createdRes = await newTabMod.handleNewTabCreated({ id: 201, windowId: 10, index: 4 });
    assert.equal(createdRes, false);
    assert.equal(mock.callLog.tabsCreate.length, 0);

    const updatedRes = await newTabMod.handleNewTabUpdated(
      201,
      { url: 'chrome://newtab/' },
      { id: 201, windowId: 10, index: 4, active: true, url: 'chrome://newtab/' }
    );
    assert.equal(updatedRes, true);
    assert.deepEqual(mock.callLog.order, ['create', 'remove']);
    assert.deepEqual(mock.callLog.tabsCreate[0], {
      url: 'chrome-extension://test-extension-id/newtab.html',
      active: true,
      windowId: 10,
      index: 4
    });
    assert.deepEqual(mock.callLog.tabsRemove, [201]);

    // 追跡解除後の onUpdated では再発火しない
    const secondRes = await newTabMod.handleNewTabUpdated(
      201,
      { url: 'chrome://newtab/' },
      { id: 201, windowId: 10, index: 4, active: true, url: 'chrome://newtab/' }
    );
    assert.equal(secondRes, false);
    assert.equal(mock.callLog.tabsCreate.length, 1);
  });

  test('リンクからの新規タブ・明示 URL・既存タブの手動遷移・newtab.html 自身は差し替えない', async () => {
    mock.resetAll();
    newTabMod.clearPendingNewTabTracking();
    storageMod.updateSyncEnabledCache(false);
    storageMod.updateOpenNickmarkOnNewTabCache(true);

    // リンクからの新規タブ作成
    assert.equal(
      await newTabMod.handleNewTabCreated({ id: 301, pendingUrl: 'https://example.com/' }),
      false
    );
    // Nickmark 自身の newtab.html（無限ループ防止）
    assert.equal(
      await newTabMod.handleNewTabCreated({
        id: 302,
        url: 'chrome-extension://test-extension-id/newtab.html'
      }),
      false
    );
    // 既存タブ（onCreated で未追跡）での chrome://newtab/ 遷移
    assert.equal(
      await newTabMod.handleNewTabUpdated(
        999,
        { url: 'chrome://newtab/' },
        { id: 999, url: 'chrome://newtab/' }
      ),
      false
    );
    // onCreated で URL 未確定後に通常 URL になったタブ
    await newTabMod.handleNewTabCreated({ id: 303 });
    assert.equal(
      await newTabMod.handleNewTabUpdated(
        303,
        { url: 'https://example.com/article' },
        { id: 303, url: 'https://example.com/article' }
      ),
      false
    );
    // 閉じられたタブの追跡解除
    await newTabMod.handleNewTabCreated({ id: 304 });
    newTabMod.handleTabRemoved(304);
    assert.equal(
      await newTabMod.handleNewTabUpdated(
        304,
        { url: 'chrome://newtab/' },
        { id: 304, url: 'chrome://newtab/' }
      ),
      false
    );

    assert.equal(mock.callLog.tabsCreate.length, 0);
    assert.equal(mock.callLog.tabsRemove.length, 0);
  });
});

describe('新しいタブモードでの遷移・コマンド実行挙動 (commands.ts)', () => {
  test('openUrlWithDisposition が既存タブ切替成否を boolean で返す', async () => {
    mock.resetAll();
    mock.setMockTabs([
      { id: 10, windowId: 1, index: 0, active: false, url: 'https://example.com/docs' },
      { id: 11, windowId: 1, index: 1, active: true, url: 'chrome-extension://test-extension-id/newtab.html' }
    ]);

    const switched = await commandsMod.openUrlWithDisposition(
      'https://example.com/docs',
      'currentTab',
      11,
      { switchToExistingTab: true, currentWindowId: 1 }
    );
    assert.equal(switched, true);
    assert.deepEqual(mock.callLog.tabsUpdate[0], { tabId: 10, props: { active: true } });

    mock.callLog.tabsUpdate.length = 0;
    const navigated = await commandsMod.openUrlWithDisposition(
      'https://example.com/new-page',
      'currentTab',
      11,
      { switchToExistingTab: true, currentWindowId: 1 }
    );
    assert.equal(navigated, false);
    assert.deepEqual(mock.callLog.tabsUpdate[0], {
      tabId: 11,
      props: { url: 'https://example.com/new-page' }
    });
  });

  test('新しいタブページ上では URL 未指定 :add を拒否し、URL 直接指定 :add や :addall / :prefs / :help を適切に処理する', async () => {
    mock.resetAll();
    storageMod.updateSyncEnabledCache(false);
    storageMod.clearBookmarksCache();

    const newTabObj = {
      id: 50,
      windowId: 10,
      url: 'chrome-extension://test-extension-id/newtab.html',
      title: '新しいタブ - Nickmark'
    };

    // URL 未指定 :add はエラー案内を返す
    const addCurrentRes = await commandsMod.executeNickmarkCommand(':add mypage', newTabObj, {
      isNewTabPage: true
    });
    assert.equal(addCurrentRes.outcome, 'error');
    assert.ok(addCurrentRes.message.includes('URL'));

    // URL 直接指定 :add は登録できる
    const addDirectRes = await commandsMod.executeNickmarkCommand(
      ':add ex https://example.com Example',
      newTabObj,
      { isNewTabPage: true }
    );
    assert.equal(addDirectRes.outcome, 'success_toast');
    const savedBookmarks = await storageMod.loadBookmarksData(true);
    assert.equal(savedBookmarks.ex.length, 1);
    assert.equal(savedBookmarks.ex[0].url, 'https://example.com');

    // :addall は newtab.html を登録対象から除外する
    mock.setMockTabs([
      newTabObj,
      { id: 51, windowId: 10, url: 'https://example.org/work', title: 'Work' },
      { id: 52, windowId: 10, url: 'chrome://settings/', title: 'Settings' }
    ]);
    const addAllRes = await commandsMod.executeNickmarkCommand(':addall batch', newTabObj, {
      isNewTabPage: true
    });
    assert.equal(addAllRes.outcome, 'success_toast');
    const afterAddAll = await storageMod.loadBookmarksData(true);
    assert.equal(afterAddAll.batch.length, 1);
    assert.equal(afterAddAll.batch[0].url, 'https://example.org/work');

    // :prefs は新しいタブモードでは現在のタブを遷移し executed_keep_open を返す
    const prefsRes = await commandsMod.executeNickmarkCommand(':prefs', newTabObj, {
      isNewTabPage: true
    });
    assert.equal(prefsRes.outcome, 'executed_keep_open');
    assert.deepEqual(mock.callLog.tabsUpdate[0], {
      tabId: 50,
      props: { url: 'chrome-extension://test-extension-id/preferences.html' }
    });

    // :help も新しいタブモードでは現在のタブを遷移する
    mock.callLog.tabsUpdate.length = 0;
    const helpRes = await commandsMod.executeNickmarkCommand(':help', newTabObj, {
      isNewTabPage: true
    });
    assert.equal(helpRes.outcome, 'executed_keep_open');
    assert.equal(mock.callLog.tabsUpdate[0].tabId, 50);
    assert.match(mock.callLog.tabsUpdate[0].props.url, /^https:\/\/sawara\.me\//);
  });

  test('新しいタブページ上でも :add <name> javascript:... によるブックマークレット直接登録と :rm による削除ができる', async () => {
    mock.resetAll();
    storageMod.updateSyncEnabledCache(false);
    storageMod.clearBookmarksCache();

    const newTabObj = {
      id: 50,
      windowId: 10,
      url: 'chrome-extension://test-extension-id/newtab.html',
      title: '新しいタブ - Nickmark'
    };

    // ブックマークレットの直接登録が成功する
    const addBmlRes = await commandsMod.executeNickmarkCommand(
      ':add myjs javascript:(() => { alert("hello"); })();',
      newTabObj,
      { isNewTabPage: true }
    );
    assert.equal(addBmlRes.outcome, 'success_toast');
    const saved = await storageMod.loadBookmarksData(true);
    assert.equal(saved.myjs?.length, 1);
    assert.equal(saved.myjs[0].url, 'javascript:(() => { alert("hello"); })();');

    // :rm で登録済みブックマークレットを削除できる
    const rmBmlRes = await commandsMod.executeNickmarkCommand(':rm myjs', newTabObj, {
      isNewTabPage: true
    });
    assert.equal(rmBmlRes.outcome, 'success_toast');
    const afterRm = await storageMod.loadBookmarksData(true);
    assert.equal(afterRm.myjs, undefined);
  });
});

describe('新しいタブモードの通常検索ブックマークレット除外 (search.ts / presets.ts)', () => {
  /**
   * テスト用のブックマークエントリを生成するヘルパー関数
   * @param url - ブックマーク URL またはブックマークレットコード
   * @param title - 表示タイトル
   * @param score - 学習スコア（既定: 1.0）
   * @param isPinned - ピン留め状態（既定: false）
   * @returns 生成されたブックマークエントリ
   */
  const createEntry = (url, title, score = 1.0, isPinned = false) => ({
    url,
    title,
    score,
    last_used_at: 0,
    created_at: 0,
    is_pinned: isPinned
  });

  test('excludeBookmarklets: true 時はユーザー登録および定番プリセットのブックマークレットが通常検索候補から除外され、通常ポップアップ相当（既定/false）では表示される', () => {
    const userBookmarks = {
      myjs: [createEntry('javascript:alert(1)', 'My JS Tool', 10, true)],
      upperjs: [createEntry('  JAVASCRIPT:console.log("hi")', 'Upper JS Tool', 8)],
      mixed: [
        createEntry('javascript:void(0)', 'Mixed Bookmarklet', 20, true),
        createEntry('https://example.com/mixed', 'Mixed Normal Site', 2)
      ],
      docs: [createEntry('https://example.com/docs', 'Docs', 5)]
    };

    const merged = presetsMod.mergeBookmarksWithPresets(
      userBookmarks,
      ['g', 'mdlink', 'htmllink', 'wayback'],
      'ja'
    );

    // ユーザー登録ブックマークレット（小文字・大文字・空白付き）は newtab 通常検索から除外される
    assert.deepEqual(
      searchMod.resolveRegularSearchMatches('myjs', merged, { excludeBookmarklets: true }),
      []
    );
    assert.deepEqual(
      searchMod.buildRegularPaletteItems('myjs', merged, { excludeBookmarklets: true }),
      []
    );
    assert.deepEqual(
      searchMod.buildPaletteSuggestions('upperjs', merged, undefined, { excludeBookmarklets: true }),
      []
    );

    // 定番プリセットのブックマークレット種別（mdlink / htmllink / wayback）もすべて除外される
    for (const presetNick of ['mdlink', 'htmllink', 'wayback']) {
      assert.deepEqual(
        searchMod.buildPaletteSuggestions(presetNick, merged, undefined, {
          excludeBookmarklets: true
        }),
        [],
        `プリセット ${presetNick} が newtab 通常検索候補から除外されていません`
      );
      // 通常のポップアップ相当（オプション省略 / false）では従来どおり表示される
      const popupItems = searchMod.buildPaletteSuggestions(presetNick, merged);
      assert.ok(
        popupItems.some(item => item.kind === 'bookmarklet' && item.badge === presetNick),
        `通常ポップアップでプリセット ${presetNick} が表示されません`
      );
    }

    // 動的 URL プリセット（g）や通常ブックマーク（docs）は newtab 通常検索でも表示される
    const googleItems = searchMod.buildPaletteSuggestions('g nickmark', merged, undefined, {
      excludeBookmarklets: true
    });
    assert.equal(googleItems.length, 1);
    assert.equal(googleItems[0].kind, 'bookmark');
    assert.equal(googleItems[0].badge, 'g');
    assert.equal(googleItems[0].executeValue, 'https://www.google.com/search?q=nickmark');

    // 同一ニックネームに通常 URL とブックマークレットが混在する場合は通常 URL のみ残る
    const mixedNewTab = searchMod.buildPaletteSuggestions('mixed', merged, undefined, {
      excludeBookmarklets: true
    });
    assert.equal(mixedNewTab.length, 1);
    assert.equal(mixedNewTab[0].kind, 'bookmark');
    assert.equal(mixedNewTab[0].executeValue, 'https://example.com/mixed');

    // 通常ポップアップ相当ではユーザー登録ブックマークレットも両方表示される
    const mixedPopup = searchMod.buildPaletteSuggestions('mixed', merged, undefined, {
      excludeBookmarklets: false
    });
    assert.equal(mixedPopup.length, 2);
    assert.equal(mixedPopup[0].kind, 'bookmarklet');
    assert.equal(mixedPopup[1].kind, 'bookmark');
  });

  test('ブックマークレットの除外は最大 30 件上限カットより前のマッチング段階で行われ、通常ブックマークの表示枠を減らさない', () => {
    const bookmarks = {};
    // 高スコア・ピン留めされたブックマークレットを 25 件登録する
    for (let i = 1; i <= 25; i++) {
      bookmarks[`item_bml_${String(i).padStart(2, '0')}`] = [
        createEntry(`javascript:void(${i})`, `Bookmarklet ${i}`, 100 + i, true)
      ];
    }
    // 通常ブックマークを 35 件登録する
    for (let i = 1; i <= 35; i++) {
      bookmarks[`item_url_${String(i).padStart(2, '0')}`] = [
        createEntry(`https://example.com/item/${i}`, `Item ${i}`, 10 + i * 0.1, false)
      ];
    }

    const newTabItems = searchMod.buildRegularPaletteItems('item_', bookmarks, {
      excludeBookmarklets: true
    });
    // 上限 30 件すべてが通常ブックマークで埋まり、ブックマークレットが 1 件も混ざらないこと
    assert.equal(newTabItems.length, 30);
    assert.ok(newTabItems.every(item => item.kind === 'bookmark'));

    // 比較: 通常ポップアップ相当では高スコア・ピン留めのブックマークレット 25 件＋通常ブックマーク 5 件の計 30 件になる
    const popupItems = searchMod.buildRegularPaletteItems('item_', bookmarks, {
      excludeBookmarklets: false
    });
    assert.equal(popupItems.length, 30);
    assert.equal(popupItems.filter(item => item.kind === 'bookmarklet').length, 25);
    assert.equal(popupItems.filter(item => item.kind === 'bookmark').length, 5);
  });

  test('ブックマークレットのみ一致するクエリではブックマーク候補 0 件扱いとなり、デフォルト検索エンジンフォールバック候補が先頭候補として成立する', () => {
    const merged = presetsMod.mergeBookmarksWithPresets(
      {
        myscript: [createEntry('javascript:alert(1)', 'My Script', 50, true)]
      },
      ['mdlink', 'htmllink', 'wayback'],
      'ja'
    );

    for (const query of ['myscript', 'mdlink', 'wayback']) {
      const bookmarkItems = searchMod.buildPaletteSuggestions(query, merged, undefined, {
        excludeBookmarklets: true
      });
      assert.deepEqual(bookmarkItems, []);

      const showFallback = defaultSearchMod.shouldShowDefaultSearchFallback({
        enabled: true,
        searchMode: 'all',
        hasPendingBatchConfirm: false,
        rawQuery: query
      });
      assert.equal(showFallback, true);

      const fallbackItem = defaultSearchMod.buildDefaultSearchPaletteItem(query);
      assert.ok(fallbackItem);
      const syncItems = [...bookmarkItems, fallbackItem];
      assert.equal(syncItems[0].kind, 'web_search');
      assert.equal(syncItems[0].executeValue, query);
    }
  });

  test('ブックマークレットのみを含むフォルダは通常検索候補に表示されず、通常 URL を含むフォルダのみ表示される', () => {
    const bookmarks = {
      'tools/js1': [createEntry('javascript:alert(1)', 'JS 1')],
      'tools/js2': [createEntry('javascript:alert(2)', 'JS 2')],
      'work/app': [createEntry('https://example.com/app', 'Work App')],
      'work/js': [createEntry('javascript:alert(3)', 'Work JS')]
    };

    const onlyBmlFolderItems = searchMod.buildRegularPaletteItems('tools/', bookmarks, {
      excludeBookmarklets: true
    });
    assert.deepEqual(onlyBmlFolderItems, []);

    const mixedFolderItems = searchMod.buildRegularPaletteItems('work/', bookmarks, {
      excludeBookmarklets: true
    });
    assert.equal(mixedFolderItems.length, 2);
    assert.equal(mixedFolderItems[0].kind, 'folder');
    assert.equal(mixedFolderItems[0].folderPath, 'work');
    assert.equal(mixedFolderItems[1].kind, 'bookmark');
    assert.equal(mixedFolderItems[1].executeValue, 'https://example.com/app');
  });

  test('excludeBookmarklets: true でもコマンドモード（:add / ;add / :rm / ;rm）ではブックマークレット候補およびプレビューが維持される', () => {
    const bookmarks = {
      myjs: [createEntry('javascript:alert(1)', 'My JS', 10)],
      mixed: [
        createEntry('https://example.com/a', 'Site A', 5),
        createEntry('javascript:alert(2)', 'Site JS', 5)
      ]
    };

    // :add でブックマークレットを直接指定したプレビューが通常どおり生成される
    const addItems = searchMod.buildPaletteSuggestions(
      ':add newjs javascript:alert(1)',
      bookmarks,
      { url: 'chrome-extension://test-extension-id/newtab.html', title: 'New Tab' },
      { excludeBookmarklets: true }
    );
    assert.equal(addItems[0].id, 'cmd:add:exec');
    assert.equal(addItems[0].typeTag, '[JS]');
    assert.equal(addItems[0].previewMeta?.mode, 'bookmarklet');

    // ;add プレフィックスでも同様に維持される
    const semiAddItems = searchMod.buildPaletteSuggestions(
      ';a newjs javascript:alert(1)',
      bookmarks,
      undefined,
      { excludeBookmarklets: true }
    );
    assert.equal(semiAddItems[0].id, 'cmd:add:exec');
    assert.equal(semiAddItems[0].previewMeta?.mode, 'bookmarklet');

    // :rm で単一ブックマークレットの候補が表示される
    const rmSingleItems = searchMod.buildPaletteSuggestions(':rm myjs', bookmarks, undefined, {
      excludeBookmarklets: true
    });
    assert.ok(rmSingleItems.some(item => item.executeValue === ':rm myjs'));

    // :rm で複数 URL（通常 URL + ブックマークレット）の個別削除候補にもブックマークレットが含まれる
    const rmMixedItems = searchMod.buildPaletteSuggestions(';rm mixed', bookmarks, undefined, {
      excludeBookmarklets: true
    });
    assert.ok(
      rmMixedItems.some(
        item => item.typeTag === '[JS]' && item.executeValue === ':rm mixed javascript:alert(2)'
      )
    );
  });
});

describe('多言語リソースと manifest.json の整合性チェック', () => {
  test('全 5 言語の messages.json に新しいタブ関連キーが漏れなく定義されている', () => {
    const locales = ['en', 'ja', 'zh_CN', 'zh_TW', 'ko'];
    const requiredKeys = [
      'openNickmarkOnNewTabTitle',
      'openNickmarkOnNewTabLabel',
      'openNickmarkOnNewTabDescription',
      'newTabPageTitle',
      'newTabAddCurrentTabNotSupported',
      'newTabBookmarkletNotSupported'
    ];

    for (const locale of locales) {
      const filePath = path.join(repoRoot, 'package', '_locales', locale, 'messages.json');
      const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      for (const key of requiredKeys) {
        assert.equal(
          typeof data[key]?.message,
          'string',
          `${locale}/messages.json にキー ${key} が存在しません`
        );
        assert.ok(
          data[key].message.trim().length > 0,
          `${locale}/messages.json のキー ${key} が空です`
        );
      }
    }
  });

  test('package/manifest.json に chrome_url_overrides が追加されていないこと', () => {
    const manifestPath = path.join(repoRoot, 'package', 'manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    assert.equal(manifest.chrome_url_overrides, undefined);
    assert.ok(manifest.permissions.includes('tabs'));
  });
});
