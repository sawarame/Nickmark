/**
 * URL / ドメイン直接オープン機能・末尾スラッシュ判定整合性・Web 検索表示順・多言語定義のユニットテスト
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
 * @returns タブ・ウィンドウ・ストレージ操作の呼び出し履歴および制御オブジェクト
 */
function installChromeMock() {
  const localStore = {};
  const syncStore = {};
  const callLog = {
    tabsQuery: [],
    tabsUpdate: [],
    tabsCreate: [],
    windowsUpdate: []
  };

  let mockTabs = [];

  /**
   * ストレージ領域に対するモックオブジェクトを生成します。
   * @param store - バックエンドのインメモリオブジェクト
   * @returns Chrome StorageArea 互換モック
   */
  const createArea = store => ({
    async get(keys) {
      if (keys === null || keys === undefined) return { ...store };
      if (typeof keys === 'string') return keys in store ? { [keys]: store[keys] } : {};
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
      for (const key of list) delete store[key];
    },
    async clear() {
      for (const key of Object.keys(store)) delete store[key];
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
          popupDirectUrlSectionTitle: 'URL を開く',
          popupDirectUrlItemSubtitle: 'URL を直接開く',
          popupDirectUrlTag: 'URL'
        };
        return map[key] || '';
      }
    },
    storage: {
      local: createArea(localStore),
      sync: createArea(syncStore),
      onChanged: {
        addListener: () => undefined,
        removeListener: () => undefined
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
        return { id: tabId, ...props };
      },
      create: async props => {
        callLog.tabsCreate.push(props);
        return { id: 999, ...props };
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
    reset() {
      for (const k of Object.keys(localStore)) delete localStore[k];
      for (const k of Object.keys(syncStore)) delete syncStore[k];
      callLog.tabsQuery.length = 0;
      callLog.tabsUpdate.length = 0;
      callLog.tabsCreate.length = 0;
      callLog.windowsUpdate.length = 0;
      mockTabs = [];
    }
  };
}

let tempDir;
let mock;
let directUrlMod;
let openTabsMod;
let historyMod;
let defaultSearchMod;
let commandsMod;

before(() => {
  mock = installChromeMock();
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nickmark-direct-url-test-'));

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
        path.join(repoRoot, 'src/shared/directUrl.ts'),
        path.join(repoRoot, 'src/shared/openTabs.ts'),
        path.join(repoRoot, 'src/shared/history.ts'),
        path.join(repoRoot, 'src/shared/defaultSearch.ts'),
        path.join(repoRoot, 'src/shared/commands.ts')
      ]
    }),
    'utf8'
  );

  const tscBin = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  execFileSync(tscBin, ['-p', tsconfigPath], { cwd: repoRoot, stdio: 'pipe' });
  fs.symlinkSync(path.join(repoRoot, 'node_modules'), path.join(tempDir, 'node_modules'), 'dir');

  directUrlMod = require(path.join(tempDir, 'shared/directUrl.js'));
  openTabsMod = require(path.join(tempDir, 'shared/openTabs.js'));
  historyMod = require(path.join(tempDir, 'shared/history.js'));
  defaultSearchMod = require(path.join(tempDir, 'shared/defaultSearch.js'));
  commandsMod = require(path.join(tempDir, 'shared/commands.js'));
});

after(() => {
  if (tempDir && fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

describe('resolveDirectNavigationUrl: URL / ドメイン判定とスキーム補完', () => {
  test('明示的な http:// / https:// URL を正規化して返す', () => {
    const cases = [
      ['https://example.com', 'https://example.com/'],
      ['https://example.com/', 'https://example.com/'],
      ['HTTP://EXAMPLE.COM/Path?q=1#top', 'http://example.com/Path?q=1#top'],
      ['http://localhost:3000/api', 'http://localhost:3000/api'],
      ['https://192.168.1.1/', 'https://192.168.1.1/'],
      ['https://[::1]:8080/health', 'https://[::1]:8080/health'],
      ['http://intranet/dashboard', 'http://intranet/dashboard'],
      ['  \u200Bhttps://example.com/docs/  ', 'https://example.com/docs/']
    ];

    for (const [input, expected] of cases) {
      assert.equal(
        directUrlMod.resolveDirectNavigationUrl(input),
        expected,
        `input "${input}" が "${expected}" に解決されるべき`
      );
    }
  });

  test('スキーム省略の一般ドメインに https:// を補完する', () => {
    const cases = [
      ['example.com', 'https://example.com/'],
      ['EXAMPLE.COM/', 'https://example.com/'],
      ['sub.example.co.jp/docs', 'https://sub.example.co.jp/docs'],
      ['sub.example.co.jp/docs/', 'https://sub.example.co.jp/docs/'],
      ['example.com:8443/app?tab=1#sec', 'https://example.com:8443/app?tab=1#sec'],
      ['example.xn--q9jyb4c', 'https://example.xn--q9jyb4c/'],
      ['my-app.dev/v1/users', 'https://my-app.dev/v1/users']
    ];

    for (const [input, expected] of cases) {
      assert.equal(
        directUrlMod.resolveDirectNavigationUrl(input),
        expected,
        `input "${input}" が "${expected}" に解決されるべき`
      );
    }
  });

  test('スキーム省略の localhost / IPv4 / IPv6 に http:// を補完する', () => {
    const cases = [
      ['localhost', 'http://localhost/'],
      ['LOCALHOST/', 'http://localhost/'],
      ['localhost:3000', 'http://localhost:3000/'],
      ['localhost:3000/admin?debug=1#top', 'http://localhost:3000/admin?debug=1#top'],
      ['127.0.0.1', 'http://127.0.0.1/'],
      ['127.0.0.1:8080', 'http://127.0.0.1:8080/'],
      ['192.168.0.1/login', 'http://192.168.0.1/login'],
      ['10.0.0.1:5173/', 'http://10.0.0.1:5173/'],
      ['[::1]', 'http://[::1]/'],
      ['[::1]:3000/api', 'http://[::1]:3000/api']
    ];

    for (const [input, expected] of cases) {
      assert.equal(
        directUrlMod.resolveDirectNavigationUrl(input),
        expected,
        `input "${input}" が "${expected}" に解決されるべき`
      );
    }
  });

  test('非 URL 入力・数値表記・コマンド・許可外スキーム・不正ホスト/ポートを除外する', () => {
    const excluded = [
      '',
      '   ',
      '\u200B\uFEFF',
      'hello',
      'work/',
      '/work/',
      '/',
      '///',
      'example.com search',
      'https://example.com extra',
      ':add example.com',
      ';ls',
      'v1.0',
      '3.14',
      '1.2.3',
      '256.0.0.1',
      '192.168.1.999',
      '010.0.0.1',
      'a.b',
      '-example.com',
      'example-.com',
      'example..com',
      '.example.com',
      'example.com.',
      'my_file.txt',
      'user@example.com',
      'localhost:0',
      'localhost:65536',
      'example.com:abc',
      'https://example.com:0',
      'https://',
      'http://',
      'javascript:alert(1)',
      'javascript:123',
      'chrome://settings',
      'edge://newtab',
      'file:///etc/hosts',
      'data:text/plain,hello',
      'mailto:test@example.com',
      'ftp://example.com',
      'about:blank'
    ];

    for (const input of excluded) {
      assert.equal(
        directUrlMod.resolveDirectNavigationUrl(input),
        null,
        `input "${input}" は null を返すべき`
      );
    }
  });
});

describe('buildDirectUrlPaletteItem: パレット候補生成', () => {
  test('通常検索モードで有効なドメインから直接オープン候補を生成する', () => {
    const item = directUrlMod.buildDirectUrlPaletteItem({
      searchMode: 'all',
      hasPendingBatchConfirm: false,
      rawQuery: 'example.com/docs'
    });

    assert.ok(item);
    assert.equal(item.id, directUrlMod.DIRECT_URL_ITEM_ID);
    assert.equal(item.kind, 'direct_url');
    assert.equal(item.title, 'https://example.com/docs');
    assert.equal(item.subtitle, 'URL を直接開く');
    assert.equal(item.typeTag, 'URL');
    assert.equal(item.fillText, '');
    assert.equal(item.executeValue, 'https://example.com/docs');
    assert.ok(item.faviconUrl.includes('_favicon'));
  });

  test('専用検索モード（tabs / history）および確認ダイアログ表示中は null を返す', () => {
    for (const mode of ['tabs', 'history']) {
      assert.equal(
        directUrlMod.buildDirectUrlPaletteItem({
          searchMode: mode,
          hasPendingBatchConfirm: false,
          rawQuery: 'https://example.com'
        }),
        null
      );
    }

    assert.equal(
      directUrlMod.buildDirectUrlPaletteItem({
        searchMode: 'all',
        hasPendingBatchConfirm: true,
        rawQuery: 'https://example.com'
      }),
      null
    );
  });
});

describe('末尾スラッシュを含む URL / ドメインと通常フォルダ指定の整合性', () => {
  test('末尾 / の URL・ドメインは通常検索（タブ・履歴・Web 検索）の対象として許可される', () => {
    const urlWithTrailingSlash = [
      'https://example.com/',
      'example.com/',
      'example.com/docs/',
      'localhost:3000/',
      '127.0.0.1:8080/api/'
    ];

    for (const rawQuery of urlWithTrailingSlash) {
      assert.equal(openTabsMod.isRegularSearchQuery(rawQuery), true, `isRegularSearchQuery: ${rawQuery}`);
      assert.equal(historyMod.shouldSearchHistoryForQuery(rawQuery), true, `shouldSearchHistoryForQuery: ${rawQuery}`);
      assert.equal(
        defaultSearchMod.shouldShowDefaultSearchFallback({
          enabled: true,
          searchMode: 'all',
          hasPendingBatchConfirm: false,
          rawQuery,
          bookmarkItemsCount: 0
        }),
        true,
        `shouldShowDefaultSearchFallback: ${rawQuery}`
      );
    }
  });

  test('URL / ドメインではない末尾 /（フォルダ指定）は従来通り除外される', () => {
    const folderQueries = ['work/', '/work/', 'infra/aws/', '/', '///'];
    for (const rawQuery of folderQueries) {
      assert.equal(openTabsMod.isRegularSearchQuery(rawQuery), false, `isRegularSearchQuery: ${rawQuery}`);
      assert.equal(historyMod.shouldSearchHistoryForQuery(rawQuery), false, `shouldSearchHistoryForQuery: ${rawQuery}`);
      assert.equal(
        defaultSearchMod.shouldShowDefaultSearchFallback({
          enabled: true,
          searchMode: 'all',
          hasPendingBatchConfirm: false,
          rawQuery,
          bookmarkItemsCount: 0
        }),
        false,
        `shouldShowDefaultSearchFallback: ${rawQuery}`
      );
    }
  });
});

describe('直接オープン時の既存タブ移動とタブ遷移（openUrlWithDisposition）', () => {
  test('switchToExistingTab 有効かつ同一 URL の既存タブがある場合は既存タブへ移動する', async () => {
    mock.reset();
    mock.setMockTabs([
      { id: 10, windowId: 10, active: true, url: 'https://current.example/' },
      { id: 25, windowId: 10, active: false, url: 'https://example.com/' }
    ]);

    const switched = await commandsMod.openUrlWithDisposition(
      'https://example.com/',
      'currentTab',
      10,
      { switchToExistingTab: true, currentWindowId: 10 }
    );

    assert.equal(switched, true);
    assert.deepEqual(mock.callLog.tabsUpdate, [{ tabId: 25, props: { active: true } }]);
    assert.equal(mock.callLog.tabsCreate.length, 0);
  });

  test('既存タブがない場合または新規タブ指定時は指定 disposition に従って開く', async () => {
    mock.reset();
    mock.setMockTabs([
      { id: 10, windowId: 10, active: true, url: 'https://current.example/' }
    ]);

    const switched = await commandsMod.openUrlWithDisposition(
      'https://example.com/docs',
      'newBackgroundTab',
      10,
      { switchToExistingTab: false, currentWindowId: 10 }
    );

    assert.equal(switched, false);
    assert.deepEqual(mock.callLog.tabsCreate, [
      { url: 'https://example.com/docs', active: false }
    ]);
  });
});

describe('Popup.vue 表示順構成および 5 言語メッセージ定義', () => {
  test('Popup.vue の候補結合順およびセクション順序がブックマーク→URL→Web検索→タブ→履歴になっている', () => {
    const popupSource = fs.readFileSync(path.join(repoRoot, 'src/Popup.vue'), 'utf8');

    const directHeaderIdx = popupSource.indexOf('popupDirectUrlSectionTitle');
    const searchHeaderIdx = popupSource.indexOf('popupDefaultSearchSectionTitle');
    const tabsHeaderIdx = popupSource.indexOf('popupOpenTabsSectionTitle');
    const historyHeaderIdx = popupSource.indexOf('popupHistorySectionTitle');

    assert.ok(directHeaderIdx !== -1, 'URL を開くセクション見出しが存在すること');
    assert.ok(searchHeaderIdx !== -1, 'Web 検索セクション見出しが存在すること');
    assert.ok(tabsHeaderIdx !== -1, '開いているタブセクション見出しが存在すること');
    assert.ok(historyHeaderIdx !== -1, 'ブラウザ履歴セクション見出しが存在すること');
    assert.ok(
      directHeaderIdx < searchHeaderIdx &&
        searchHeaderIdx < tabsHeaderIdx &&
        tabsHeaderIdx < historyHeaderIdx,
      'セクション見出しが URL → Web 検索 → 開いているタブ → ブラウザ履歴 の順であること'
    );

    assert.match(
      popupSource,
      /\[\s*\.\.\.bookmarkItems\.value,\s*\.\.\.directUrlItems\.value,\s*\.\.\.defaultSearchItems\.value,\s*\.\.\.openTabItems\.value\s*\]/,
      'syncItems がブックマーク→URL→Web検索→開いているタブの順で結合されていること'
    );
  });

  test('全 5 言語に URL 直接オープン用のメッセージキーが定義されている', () => {
    const locales = ['en', 'ja', 'zh_CN', 'zh_TW', 'ko'];
    const requiredKeys = [
      'popupDirectUrlSectionTitle',
      'popupDirectUrlItemSubtitle',
      'popupDirectUrlTag'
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
    }
  });
});
