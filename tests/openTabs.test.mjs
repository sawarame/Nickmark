/**
 * 開いているタブ検索・切り替え機能およびストレージ設定・多言語定義のユニットテスト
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
 * @returns ストレージ状態・呼び出し履歴・onChanged トリガーを含むモック制御オブジェクト
 */
function installChromeMock() {
  const localStore = {};
  const syncStore = {};
  const storageListeners = [];
  const callLog = {
    tabsUpdate: [],
    windowsUpdate: [],
    tabsQuery: [],
    historySearch: []
  };

  let mockTabs = [];
  let mockHistoryEntries = [];
  let hasHistoryPerm = true;
  let tabsUpdateError = null;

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
      getURL: p => `chrome-extension://test-extension-id/${p.replace(/^\/+/, '')}`
    },
    i18n: {
      getUILanguage: () => 'ja',
      getMessage: key => {
        const map = {
          popupOpenTabTag: 'タブ',
          popupHistoryTag: '履歴'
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
    permissions: {
      contains: async () => hasHistoryPerm
    },
    history: {
      search: async query => {
        callLog.historySearch.push(query);
        return mockHistoryEntries;
      }
    },
    tabs: {
      query: async queryInfo => {
        callLog.tabsQuery.push(queryInfo);
        if (queryInfo && queryInfo.active && queryInfo.currentWindow) {
          return mockTabs.filter(t => t.active && t.windowId === 10);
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
      create: async props => ({ id: 999, ...props })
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
    setMockHistory(entries) {
      mockHistoryEntries = entries;
    },
    setHistoryPermission(granted) {
      hasHistoryPerm = granted;
    },
    setTabsUpdateError(err) {
      tabsUpdateError = err;
    },
    resetStores() {
      for (const k of Object.keys(localStore)) delete localStore[k];
      for (const k of Object.keys(syncStore)) delete syncStore[k];
      callLog.tabsUpdate.length = 0;
      callLog.windowsUpdate.length = 0;
      callLog.tabsQuery.length = 0;
      callLog.historySearch.length = 0;
      tabsUpdateError = null;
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
let openTabsMod;
let historyMod;
let storageMod;
let commandsMod;
let typesMod;

before(() => {
  mock = installChromeMock();
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nickmark-unit-test-'));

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
        path.join(repoRoot, 'src/shared/openTabs.ts'),
        path.join(repoRoot, 'src/shared/history.ts'),
        path.join(repoRoot, 'src/shared/storage.ts'),
        path.join(repoRoot, 'src/shared/commands.ts')
      ]
    }),
    'utf8'
  );

  const tscBin = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  execFileSync(tscBin, ['-p', tsconfigPath], { cwd: repoRoot, stdio: 'pipe' });

  // 一時ディレクトリから node_modules を解決できるようシンボリックリンクを作成する
  fs.symlinkSync(path.join(repoRoot, 'node_modules'), path.join(tempDir, 'node_modules'), 'dir');

  openTabsMod = require(path.join(tempDir, 'shared/openTabs.js'));
  historyMod = require(path.join(tempDir, 'shared/history.js'));
  storageMod = require(path.join(tempDir, 'shared/storage.js'));
  commandsMod = require(path.join(tempDir, 'shared/commands.js'));
  typesMod = require(path.join(tempDir, 'shared/types.js'));
});

after(() => {
  if (tempDir && fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

describe('通常検索クエリ判定 (isRegularSearchQuery / shouldSearchHistoryForQuery)', () => {
  test('空文字・空白のみ・ゼロ幅文字・コマンド・末尾スラッシュ・スラッシュのみを除外する', () => {
    const excluded = ['', '   ', '\u200B\uFEFF', ':add', ';ls', '  :rm foo', 'work/', '/work/', '/', '///'];
    for (const q of excluded) {
      assert.equal(openTabsMod.isRegularSearchQuery(q), false, `除外されるべきクエリ: ${JSON.stringify(q)}`);
      assert.equal(historyMod.shouldSearchHistoryForQuery(q), false, `履歴でも除外されるべきクエリ: ${JSON.stringify(q)}`);
    }
  });

  test('通常のキーワード・複数語・途中スラッシュ付き語句を許可する', () => {
    const allowed = ['github', 'aws prod', 'github/nickmark', '  \u200Bdocs api  '];
    for (const q of allowed) {
      assert.equal(openTabsMod.isRegularSearchQuery(q), true, `許可されるべきクエリ: ${JSON.stringify(q)}`);
      assert.equal(historyMod.shouldSearchHistoryForQuery(q), true, `履歴でも許可されるべきクエリ: ${JSON.stringify(q)}`);
    }
  });
});

describe('開いているタブの絞り込み・並び替え・上限 (filterAndSortOpenTabs / buildOpenTabPaletteItems)', () => {
  const sampleTabs = [
    { id: 1, windowId: 10, index: 0, active: true, title: 'GitHub Active', url: 'https://github.com/active' },
    { id: 2, windowId: 10, index: 2, active: false, title: 'GitHub Issues', url: 'https://github.com/sawarame/Nickmark/issues' },
    { id: 3, windowId: 10, index: 1, active: false, title: 'GitHub Pulls', url: 'https://github.com/sawarame/Nickmark/pulls', favIconUrl: 'https://github.com/favicon.ico' },
    { id: 4, windowId: 5, index: 0, active: false, title: 'GitHub Other Win A', url: 'https://github.com/other-a' },
    { id: 5, windowId: 20, index: 1, active: false, title: 'GitHub Other Win B2', url: 'https://github.com/other-b2' },
    { id: 6, windowId: 20, index: 0, active: false, title: 'GitHub Other Win B1', pendingUrl: 'https://github.com/other-b1' },
    { id: 7, windowId: 10, index: 3, active: false, title: 'No URL Tab' },
    { windowId: 10, index: 4, active: false, title: 'No ID Tab', url: 'https://github.com/no-id' },
    { id: 8, windowId: 10, index: 5, active: false, title: '', url: 'https://example.com/%E6%97%A5%E6%9C%AC%E8%AA%9E/docs' }
  ];

  test('現在アクティブタブ・URL なし・ID なしを除外し、現在ウィンドウ優先・index/windowId 昇順で返す', () => {
    const result = openTabsMod.filterAndSortOpenTabs(sampleTabs, 'github', {
      currentTabId: 1,
      currentWindowId: 10
    });
    assert.deepEqual(
      result.map(t => t.id),
      [3, 2, 4, 6, 5]
    );
  });

  test('スペース区切り AND 部分一致・大文字小文字非区別・ゼロ幅文字除去・デコード済み日本語 URL に対応', () => {
    const multiMatch = openTabsMod.filterAndSortOpenTabs(sampleTabs, '\u200B  GITHUB   nickmark  issues ', {
      currentTabId: 1,
      currentWindowId: 10
    });
    assert.deepEqual(multiMatch.map(t => t.id), [2]);

    const jpUrlMatch = openTabsMod.filterAndSortOpenTabs(sampleTabs, '日本語 docs', {
      currentTabId: 1,
      currentWindowId: 10
    });
    assert.deepEqual(jpUrlMatch.map(t => t.id), [8]);
  });

  test('コマンド入力や末尾スラッシュ時は空配列を返す', () => {
    assert.deepEqual(openTabsMod.filterAndSortOpenTabs(sampleTabs, ':add github', { currentTabId: 1, currentWindowId: 10 }), []);
    assert.deepEqual(openTabsMod.filterAndSortOpenTabs(sampleTabs, ';ls', { currentTabId: 1, currentWindowId: 10 }), []);
    assert.deepEqual(openTabsMod.filterAndSortOpenTabs(sampleTabs, 'github/', { currentTabId: 1, currentWindowId: 10 }), []);
  });

  test('表示上限は最大 10 件（MAX_OPEN_TAB_SUGGESTIONS = 10）に制限される', () => {
    assert.equal(typesMod.MAX_OPEN_TAB_SUGGESTIONS, 10);
    const manyTabs = Array.from({ length: 15 }, (_, i) => ({
      id: 100 + i,
      windowId: 10,
      index: i,
      active: false,
      title: `Match Tab ${i}`,
      url: `https://example.com/tab/${i}`
    }));
    const result = openTabsMod.buildOpenTabPaletteItems(manyTabs, 'match', {
      currentWindowId: 10
    });
    assert.equal(result.length, 10);
    assert.deepEqual(
      result.map(item => item.tabId),
      [100, 101, 102, 103, 104, 105, 106, 107, 108, 109]
    );
  });

  test('同一 URL の複数タブは重複統合されず各 tab.id ごとに PaletteItem が生成され、fillText は空文字となる', () => {
    const duplicateUrlTabs = [
      { id: 31, windowId: 10, index: 0, active: false, title: 'Docs A', url: 'https://example.com/docs', favIconUrl: 'https://example.com/icon.png' },
      { id: 32, windowId: 10, index: 1, active: false, title: '', url: 'https://example.com/docs' }
    ];
    const items = openTabsMod.buildOpenTabPaletteItems(duplicateUrlTabs, 'docs', {
      currentWindowId: 10
    });
    assert.equal(items.length, 2);
    assert.equal(items[0].id, 'tab:31');
    assert.equal(items[0].kind, 'tab');
    assert.equal(items[0].tabId, 31);
    assert.equal(items[0].windowId, 10);
    assert.equal(items[0].fillText, '');
    assert.equal(items[0].typeTag, 'タブ');
    assert.equal(items[0].faviconUrl, 'https://example.com/icon.png');

    assert.equal(items[1].id, 'tab:32');
    assert.equal(items[1].title, 'https://example.com/docs');
    assert.equal(items[1].fillText, '');
    assert.match(items[1].faviconUrl, /_favicon/);
  });
});

describe('ブラウザ履歴との重複 URL 除外連携', () => {
  test('excludeUrls にブックマーク URL と開いているタブ URL を渡すと履歴側から双方の重複 URL が除外される', async () => {
    mock.setHistoryPermission(true);
    mock.setMockHistory([
      { url: 'https://Example.com/bookmark/', title: 'Bookmark Dup' },
      { url: 'https://example.com/open-tab/', title: 'Open Tab Dup' },
      { url: 'https://example.com/history-only', title: 'History Only' }
    ]);

    const historyItems = await historyMod.searchHistoryPaletteItems('example', [
      'https://example.com/bookmark',
      'https://example.com/open-tab'
    ]);

    assert.equal(historyItems.length, 1);
    assert.equal(historyItems[0].executeValue, 'https://example.com/history-only');
  });
});

describe('タブ切り替え処理 (activateTabById / trySwitchToExistingTab)', () => {
  test('同一ウィンドウのタブ切り替えでは tabs.update のみ実行し windows.update は呼ばない', async () => {
    mock.resetStores();
    await openTabsMod.activateTabById(42, 10, 10);
    assert.deepEqual(mock.callLog.tabsUpdate, [{ tabId: 42, props: { active: true } }]);
    assert.deepEqual(mock.callLog.windowsUpdate, []);
  });

  test('別ウィンドウのタブ切り替えでは tabs.update の後に windows.update で前面化する', async () => {
    mock.resetStores();
    await openTabsMod.activateTabById(55, 20, 10);
    assert.deepEqual(mock.callLog.tabsUpdate, [{ tabId: 55, props: { active: true } }]);
    assert.deepEqual(mock.callLog.windowsUpdate, [{ windowId: 20, props: { focused: true } }]);
  });

  test('すでに閉じられたタブ等で tabs.update が失敗した場合は例外を送出し windows.update は呼ばない', async () => {
    mock.resetStores();
    mock.setTabsUpdateError(new Error('No tab with id: 999'));
    await assert.rejects(
      () => openTabsMod.activateTabById(999, 20, 10),
      /No tab with id: 999/
    );
    assert.deepEqual(mock.callLog.windowsUpdate, []);
  });

  test('trySwitchToExistingTab が共通ヘルパー経由で既存タブへ正常遷移する', async () => {
    mock.resetStores();
    mock.setMockTabs([
      { id: 1, windowId: 10, index: 0, active: true, url: 'https://example.com/current' },
      { id: 2, windowId: 20, index: 0, active: false, url: 'https://example.com/target' }
    ]);
    const switched = await commandsMod.trySwitchToExistingTab('https://example.com/target/', 1, 10);
    assert.equal(switched, true);
    assert.deepEqual(mock.callLog.tabsUpdate, [{ tabId: 2, props: { active: true } }]);
    assert.deepEqual(mock.callLog.windowsUpdate, [{ windowId: 20, props: { focused: true } }]);
  });
});

describe('ストレージ設定 openTabSearchEnabled と同期・キャッシュ動作', () => {
  test('未保存時はデフォルト true を返し、保存・同期優先・loadPopupInitialData・onChanged 反映が機能する', async () => {
    mock.resetStores();
    storageMod.updateSyncEnabledCache(false);
    storageMod.clearOpenTabSearchEnabledCache();

    // 未保存時はデフォルト ON
    assert.equal(typesMod.OPEN_TAB_SEARCH_ENABLED_STORAGE_KEY, 'openTabSearchEnabled');
    assert.equal(typesMod.DEFAULT_OPEN_TAB_SEARCH_ENABLED, true);
    assert.equal(await storageMod.getOpenTabSearchEnabled(true), true);

    // ローカル保存（OFF）
    await storageMod.setOpenTabSearchEnabled(false);
    assert.equal(mock.localStore.openTabSearchEnabled, false);
    assert.equal(await storageMod.getOpenTabSearchEnabled(true), false);

    // loadPopupInitialData（ローカル）
    const localInitial = await storageMod.loadPopupInitialData();
    assert.equal(localInitial.openTabSearchEnabled, false);

    // 同期 ON 時は sync 側が優先され、保存時は sync と local 双方に書き込まれる
    mock.localStore.isSyncEnabled = true;
    mock.syncStore.openTabSearchEnabled = true;
    storageMod.updateSyncEnabledCache(true);
    assert.equal(await storageMod.getOpenTabSearchEnabled(true), true);

    const syncInitial = await storageMod.loadPopupInitialData();
    assert.equal(syncInitial.openTabSearchEnabled, true);

    await storageMod.setOpenTabSearchEnabled(false);
    assert.equal(mock.syncStore.openTabSearchEnabled, false);
    assert.equal(mock.localStore.openTabSearchEnabled, false);

    // storage.onChanged によるリアルタイムキャッシュ更新と削除時のデフォルト復帰
    mock.emitStorageChanged(
      { openTabSearchEnabled: { oldValue: false, newValue: true } },
      'sync'
    );
    assert.equal(await storageMod.getOpenTabSearchEnabled(false), true);

    mock.emitStorageChanged(
      { openTabSearchEnabled: { oldValue: true, newValue: undefined } },
      'sync'
    );
    assert.equal(await storageMod.getOpenTabSearchEnabled(false), true);

    mock.emitStorageChanged(
      { openTabSearchEnabled: { oldValue: true, newValue: false } },
      'sync'
    );
    assert.equal(await storageMod.getOpenTabSearchEnabled(false), false);
  });
});

describe('全 5 言語 messages.json 整合性検証', () => {
  test('全 5 言語の JSON 構文が正しく、キー集合が完全一致し新規キーがすべて非空文字列である', () => {
    const locales = ['ja', 'en', 'zh_CN', 'zh_TW', 'ko'];
    const requiredNewKeys = [
      'popupOpenTabsSectionTitle',
      'popupOpenTabTag',
      'errorSwitchOpenTabFailed',
      'openTabSearchTitle',
      'openTabSearchLabel',
      'openTabSearchDescription'
    ];

    const keySets = new Map();
    for (const locale of locales) {
      const filePath = path.join(repoRoot, 'package', '_locales', locale, 'messages.json');
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      const keys = Object.keys(parsed).sort();
      keySets.set(locale, keys);

      for (const newKey of requiredNewKeys) {
        assert.ok(
          parsed[newKey] && typeof parsed[newKey].message === 'string' && parsed[newKey].message.trim().length > 0,
          `${locale} にキー ${newKey} の有効なメッセージが定義されていること`
        );
      }
    }

    const baseKeys = keySets.get('ja');
    for (const locale of locales.slice(1)) {
      assert.deepEqual(
        keySets.get(locale),
        baseKeys,
        `${locale} のメッセージキー一覧が ja と一致すること`
      );
    }
  });
});
