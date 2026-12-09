/**
 * デフォルト検索エンジン検索機能・ストレージ設定・多言語定義のユニットテスト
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
 * @returns ストレージ・タブ・検索 API の状態および呼び出し履歴制御オブジェクト
 */
function installChromeMock() {
  const localStore = {};
  const syncStore = {};
  const storageListeners = [];
  const callLog = {
    searchQuery: [],
    tabsCreate: [],
    tabsRemove: []
  };

  let searchQueryError = null;
  let nextCreatedTabId = 500;
  let createdTabOverride = null;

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

  const searchApi = {
    query: async queryInfo => {
      callLog.searchQuery.push(queryInfo);
      if (searchQueryError) {
        throw searchQueryError;
      }
    }
  };

  globalThis.chrome = {
    runtime: {
      id: 'test-extension-id',
      getURL: p => `chrome-extension://test-extension-id/${p.replace(/^\/+/, '')}`
    },
    i18n: {
      getUILanguage: () => 'ja',
      getMessage: (key, substitutions) => {
        const subs = Array.isArray(substitutions)
          ? substitutions
          : substitutions !== undefined
            ? [String(substitutions)]
            : [];
        const map = {
          popupDefaultSearchSectionTitle: 'Web 検索',
          popupDefaultSearchItemTitle: `「${subs[0] ?? ''}」を検索`,
          popupDefaultSearchItemSubtitle: 'ブラウザのデフォルト検索エンジンで検索',
          popupDefaultSearchTag: '検索'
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
    search: searchApi,
    tabs: {
      create: async props => {
        callLog.tabsCreate.push(props);
        if (createdTabOverride !== null) {
          return createdTabOverride;
        }
        return { id: nextCreatedTabId++, ...props };
      },
      remove: async tabId => {
        callLog.tabsRemove.push(tabId);
      }
    }
  };

  return {
    localStore,
    syncStore,
    callLog,
    setSearchQueryError(err) {
      searchQueryError = err;
    },
    setCreatedTabOverride(tab) {
      createdTabOverride = tab;
    },
    setSearchApiAvailable(available) {
      globalThis.chrome.search = available ? searchApi : undefined;
    },
    reset() {
      for (const k of Object.keys(localStore)) delete localStore[k];
      for (const k of Object.keys(syncStore)) delete syncStore[k];
      callLog.searchQuery.length = 0;
      callLog.tabsCreate.length = 0;
      callLog.tabsRemove.length = 0;
      searchQueryError = null;
      createdTabOverride = null;
      nextCreatedTabId = 500;
      globalThis.chrome.search = searchApi;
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
let defaultSearchMod;
let storageMod;
let typesMod;

before(() => {
  mock = installChromeMock();
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nickmark-default-search-test-'));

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
        path.join(repoRoot, 'src/shared/defaultSearch.ts'),
        path.join(repoRoot, 'src/shared/storage.ts')
      ]
    }),
    'utf8'
  );

  const tscBin = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  execFileSync(tscBin, ['-p', tsconfigPath], { cwd: repoRoot, stdio: 'pipe' });
  fs.symlinkSync(path.join(repoRoot, 'node_modules'), path.join(tempDir, 'node_modules'), 'dir');

  defaultSearchMod = require(path.join(tempDir, 'shared/defaultSearch.js'));
  storageMod = require(path.join(tempDir, 'shared/storage.js'));
  typesMod = require(path.join(tempDir, 'shared/types.js'));
});

after(() => {
  if (tempDir && fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

describe('shouldShowDefaultSearchFallback', () => {
  test('設定 ON・通常モード・通常クエリのときはブックマーク候補の有無にかかわらず true を返す', () => {
    const queries = ['TypeScript 使い方', 'gh', 'g nickmark', 'example.com', 'https://example.com/'];
    for (const rawQuery of queries) {
      assert.equal(
        defaultSearchMod.shouldShowDefaultSearchFallback({
          enabled: true,
          searchMode: 'all',
          hasPendingBatchConfirm: false,
          rawQuery
        }),
        true,
        `query "${rawQuery}" では常に true を返すべき`
      );
    }
  });

  test('設定 OFF のときは false を返す', () => {
    assert.equal(
      defaultSearchMod.shouldShowDefaultSearchFallback({
        enabled: false,
        searchMode: 'all',
        hasPendingBatchConfirm: false,
        rawQuery: 'hello'
      }),
      false
    );
  });

  test('専用検索モード（tabs / history）では false を返す', () => {
    for (const mode of ['tabs', 'history']) {
      assert.equal(
        defaultSearchMod.shouldShowDefaultSearchFallback({
          enabled: true,
          searchMode: mode,
          hasPendingBatchConfirm: false,
          rawQuery: 'hello'
        }),
        false
      );
    }
  });

  test('大量オープン確認ダイアログ表示中は false を返す', () => {
    assert.equal(
      defaultSearchMod.shouldShowDefaultSearchFallback({
        enabled: true,
        searchMode: 'all',
        hasPendingBatchConfirm: true,
        rawQuery: 'hello'
      }),
      false
    );
  });

  test('空文字・空白・コマンド・末尾スラッシュ（非 URL）・スラッシュのみは false を返す', () => {
    const excludedQueries = ['', '   ', '\u200B  ', ':add', ';ls', 'work/', '/work/', '/', '///'];
    for (const rawQuery of excludedQueries) {
      assert.equal(
        defaultSearchMod.shouldShowDefaultSearchFallback({
          enabled: true,
          searchMode: 'all',
          hasPendingBatchConfirm: false,
          rawQuery
        }),
        false,
        `query "${rawQuery}" は除外されるべき`
      );
    }
  });

  test('Popup.vue の defaultSearchItems 算出がブックマーク件数による抑止を行わない', () => {
    const popupSource = fs.readFileSync(path.join(repoRoot, 'src/Popup.vue'), 'utf8');
    const match = popupSource.match(
      /const defaultSearchItems = computed\([\s\S]*?\n\}\);/
    );
    assert.ok(match, 'defaultSearchItems の算出定義が存在すること');
    assert.equal(
      match[0].includes('bookmarkItemsCount'),
      false,
      'defaultSearchItems に bookmarkItemsCount による抑止条件が含まれないこと'
    );
  });
});

describe('buildDefaultSearchPaletteItem', () => {
  test('入力文字列をトリム・ゼロ幅文字除去してフォールバック候補アイテムを構築する', () => {
    const item = defaultSearchMod.buildDefaultSearchPaletteItem('  \u200Bchrome extensions  ');
    assert.ok(item);
    assert.equal(item.id, defaultSearchMod.DEFAULT_WEB_SEARCH_ITEM_ID);
    assert.equal(item.kind, 'web_search');
    assert.equal(item.executeValue, 'chrome extensions');
    assert.equal(item.fillText, '');
    assert.equal(item.title, '「chrome extensions」を検索');
    assert.equal(item.subtitle, 'ブラウザのデフォルト検索エンジンで検索');
    assert.equal(item.typeTag, '検索');
  });

  test('空文字や空白のみの入力では null を返す', () => {
    assert.equal(defaultSearchMod.buildDefaultSearchPaletteItem(''), null);
    assert.equal(defaultSearchMod.buildDefaultSearchPaletteItem('   \u200B '), null);
  });
});

describe('executeDefaultSearch', () => {
  test('currentTab かつ currentTabId 指定時は tabId のみを指定して検索する', async () => {
    mock.reset();
    await defaultSearchMod.executeDefaultSearch('  nickmark query  ', 'currentTab', 42);
    assert.equal(mock.callLog.searchQuery.length, 1);
    assert.deepEqual(mock.callLog.searchQuery[0], {
      text: 'nickmark query',
      tabId: 42
    });
    assert.equal('disposition' in mock.callLog.searchQuery[0], false);
  });

  test('currentTab で currentTabId 未指定時は disposition: CURRENT_TAB を指定して検索する', async () => {
    mock.reset();
    await defaultSearchMod.executeDefaultSearch('nickmark query', 'currentTab');
    assert.equal(mock.callLog.searchQuery.length, 1);
    assert.deepEqual(mock.callLog.searchQuery[0], {
      text: 'nickmark query',
      disposition: 'CURRENT_TAB'
    });
    assert.equal('tabId' in mock.callLog.searchQuery[0], false);
  });

  test('newForegroundTab 時は disposition: NEW_TAB を指定して検索する', async () => {
    mock.reset();
    await defaultSearchMod.executeDefaultSearch('nickmark query', 'newForegroundTab', 42);
    assert.equal(mock.callLog.searchQuery.length, 1);
    assert.deepEqual(mock.callLog.searchQuery[0], {
      text: 'nickmark query',
      disposition: 'NEW_TAB'
    });
    assert.equal('tabId' in mock.callLog.searchQuery[0], false);
  });

  test('newBackgroundTab 時はバックグラウンドタブを作成し tabId のみを指定して検索する', async () => {
    mock.reset();
    await defaultSearchMod.executeDefaultSearch('bg search', 'newBackgroundTab', 42);
    assert.deepEqual(mock.callLog.tabsCreate, [{ active: false }]);
    assert.equal(mock.callLog.searchQuery.length, 1);
    assert.deepEqual(mock.callLog.searchQuery[0], {
      text: 'bg search',
      tabId: 500
    });
    assert.equal('disposition' in mock.callLog.searchQuery[0], false);
    assert.equal(mock.callLog.tabsRemove.length, 0);
  });

  test('newBackgroundTab で検索に失敗した場合は作成した空タブを削除してエラーを送出する', async () => {
    mock.reset();
    mock.setSearchQueryError(new Error('search failed'));
    await assert.rejects(
      () => defaultSearchMod.executeDefaultSearch('bg fail', 'newBackgroundTab'),
      /search failed/
    );
    assert.deepEqual(mock.callLog.tabsCreate, [{ active: false }]);
    assert.deepEqual(mock.callLog.tabsRemove, [500]);
  });

  test('chrome.search API が利用不可の場合はエラーを送出する', async () => {
    mock.reset();
    mock.setSearchApiAvailable(false);
    await assert.rejects(
      () => defaultSearchMod.executeDefaultSearch('test', 'currentTab'),
      /chrome\.search API is not available/
    );
  });

  test('空クエリの場合は chrome.search.query を呼び出さずに終了する', async () => {
    mock.reset();
    await defaultSearchMod.executeDefaultSearch('   ', 'currentTab', 1);
    assert.equal(mock.callLog.searchQuery.length, 0);
    assert.equal(mock.callLog.tabsCreate.length, 0);
  });
});

describe('defaultSearchFallbackEnabled ストレージ設定と同期', () => {
  test('未保存時のデフォルト値は true であり、ローカル保存・取得・キャッシュ更新ができる', async () => {
    mock.reset();
    storageMod.updateSyncEnabledCache(false);
    storageMod.clearDefaultSearchFallbackEnabledCache();

    assert.equal(await storageMod.getDefaultSearchFallbackEnabled(true), true);

    await storageMod.setDefaultSearchFallbackEnabled(false);
    assert.equal(mock.localStore[typesMod.DEFAULT_SEARCH_FALLBACK_ENABLED_STORAGE_KEY], false);
    assert.equal(await storageMod.getDefaultSearchFallbackEnabled(), false);

    // 外部からの storage.onChanged イベントでキャッシュが最新化される
    mock.localStore[typesMod.DEFAULT_SEARCH_FALLBACK_ENABLED_STORAGE_KEY] = true;
    mock.emitStorageChanged(
      {
        [typesMod.DEFAULT_SEARCH_FALLBACK_ENABLED_STORAGE_KEY]: {
          oldValue: false,
          newValue: true
        }
      },
      'local'
    );
    assert.equal(await storageMod.getDefaultSearchFallbackEnabled(), true);
  });

  test('同期 ON 時は sync と local 双方に保存され、loadPopupInitialData が正しく読み込む', async () => {
    mock.reset();
    await storageMod.setSyncEnabled(true);
    storageMod.clearDefaultSearchFallbackEnabledCache();

    await storageMod.setDefaultSearchFallbackEnabled(false);
    assert.equal(mock.syncStore[typesMod.DEFAULT_SEARCH_FALLBACK_ENABLED_STORAGE_KEY], false);
    assert.equal(mock.localStore[typesMod.DEFAULT_SEARCH_FALLBACK_ENABLED_STORAGE_KEY], false);

    const initial = await storageMod.loadPopupInitialData();
    assert.equal(initial.defaultSearchFallbackEnabled, false);

    // sync 側で未設定の場合はデフォルト true にフォールバックする
    delete mock.syncStore[typesMod.DEFAULT_SEARCH_FALLBACK_ENABLED_STORAGE_KEY];
    const initialDefault = await storageMod.loadPopupInitialData();
    assert.equal(initialDefault.defaultSearchFallbackEnabled, true);
  });
});

describe('マニフェスト権限および 5 言語メッセージ定義', () => {
  test('manifest.json の permissions に search が定義されている', () => {
    const manifestPath = path.join(repoRoot, 'package/manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    assert.ok(Array.isArray(manifest.permissions));
    assert.ok(manifest.permissions.includes('search'));
  });

  test('全 5 言語にデフォルト検索フォールバック用のメッセージキーが定義されている', () => {
    const locales = ['en', 'ja', 'zh_CN', 'zh_TW', 'ko'];
    const requiredKeys = [
      'defaultSearchFallbackTitle',
      'defaultSearchFallbackLabel',
      'defaultSearchFallbackDescription',
      'popupDefaultSearchSectionTitle',
      'popupDefaultSearchItemTitle',
      'popupDefaultSearchItemSubtitle',
      'popupDefaultSearchTag',
      'errorDefaultSearchFailed'
    ];

    for (const locale of locales) {
      const msgPath = path.join(repoRoot, `package/_locales/${locale}/messages.json`);
      const messages = JSON.parse(fs.readFileSync(msgPath, 'utf8'));
      for (const key of requiredKeys) {
        assert.ok(
          messages[key] && typeof messages[key].message === 'string' && messages[key].message.length > 0,
          `${locale}/messages.json に ${key} が定義されていること`
        );
      }
      assert.ok(
        messages.popupDefaultSearchItemTitle.message.includes('$1'),
        `${locale} の popupDefaultSearchItemTitle に $1 が含まれること`
      );
      assert.equal(
        messages.popupDefaultSearchItemTitle.placeholders?.['1']?.content,
        '$1',
        `${locale} の popupDefaultSearchItemTitle に placeholders.1 が定義されていること`
      );
    }
  });
});
