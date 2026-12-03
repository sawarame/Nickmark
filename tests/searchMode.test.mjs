/**
 * Tab キーによる検索モード切り替え（通常／開いているタブ／ブラウザ履歴）および
 * 専用モード時の検索・Tips・多言語定義のユニットテスト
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
 * @returns 呼び出しログとモックデータ制御オブジェクト
 */
function installChromeMock() {
  const callLog = {
    historySearch: []
  };

  let mockHistoryEntries = [];
  let hasHistoryPerm = true;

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
      local: {
        get: async () => ({}),
        set: async () => {},
        remove: async () => {},
        clear: async () => {}
      },
      sync: {
        get: async () => ({}),
        set: async () => {},
        remove: async () => {},
        clear: async () => {}
      },
      onChanged: {
        addListener: () => {},
        removeListener: () => {}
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
    }
  };

  return {
    callLog,
    setHistoryEntries(entries) {
      mockHistoryEntries = entries;
    },
    setHistoryPermission(granted) {
      hasHistoryPerm = granted;
    },
    resetLogs() {
      callLog.historySearch.length = 0;
    }
  };
}

let tempOutDir = '';
let mockEnv;
let typesMod;
let searchModeMod;
let openTabsMod;
let historyMod;
let tipsMod;

before(() => {
  mockEnv = installChromeMock();
  tempOutDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nickmark-search-mode-test-'));

  const tsconfigPath = path.join(tempOutDir, 'tsconfig.test.json');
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
        outDir: tempOutDir,
        typeRoots: [path.join(repoRoot, 'node_modules', '@types')],
        types: ['chrome'],
        ignoreDeprecations: '6.0'
      },
      files: [
        path.join(repoRoot, 'src', 'shared', 'searchMode.ts'),
        path.join(repoRoot, 'src', 'shared', 'openTabs.ts'),
        path.join(repoRoot, 'src', 'shared', 'history.ts'),
        path.join(repoRoot, 'src', 'shared', 'tips.ts')
      ]
    }),
    'utf8'
  );

  const tscBin = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  execFileSync(tscBin, ['-p', tsconfigPath], { cwd: repoRoot, stdio: 'pipe' });

  // 一時ディレクトリから node_modules を解決できるようシンボリックリンクを作成する
  fs.symlinkSync(
    path.join(repoRoot, 'node_modules'),
    path.join(tempOutDir, 'node_modules'),
    'dir'
  );

  typesMod = require(path.join(tempOutDir, 'shared', 'types.js'));
  searchModeMod = require(path.join(tempOutDir, 'shared', 'searchMode.js'));
  openTabsMod = require(path.join(tempOutDir, 'shared', 'openTabs.js'));
  historyMod = require(path.join(tempOutDir, 'shared', 'history.js'));
  tipsMod = require(path.join(tempOutDir, 'shared', 'tips.js'));
});

after(() => {
  if (tempOutDir && fs.existsSync(tempOutDir)) {
    fs.rmSync(tempOutDir, { recursive: true, force: true });
  }
});

describe('searchMode モジュール（モード遷移・スキップ・正規化・空入力判定）', () => {
  test('両方の機能が有効な場合、Tab 順方向・Shift+Tab 逆方向で 3 モードがループする', () => {
    const bothEnabled = { openTabSearchEnabled: true, historySearchActive: true };

    assert.deepEqual(searchModeMod.getAvailableSearchModes(bothEnabled), [
      'all',
      'tabs',
      'history'
    ]);

    // 順方向 (Tab)
    assert.equal(searchModeMod.cycleSearchMode('all', bothEnabled, 1), 'tabs');
    assert.equal(searchModeMod.cycleSearchMode('tabs', bothEnabled, 1), 'history');
    assert.equal(searchModeMod.cycleSearchMode('history', bothEnabled, 1), 'all');

    // 逆方向 (Shift+Tab)
    assert.equal(searchModeMod.cycleSearchMode('all', bothEnabled, -1), 'history');
    assert.equal(searchModeMod.cycleSearchMode('history', bothEnabled, -1), 'tabs');
    assert.equal(searchModeMod.cycleSearchMode('tabs', bothEnabled, -1), 'all');
  });

  test('開いているタブ検索のみ有効な場合、履歴検索をスキップして通常 ↔ タブ間で切り替わる', () => {
    const tabsOnly = { openTabSearchEnabled: true, historySearchActive: false };

    assert.deepEqual(searchModeMod.getAvailableSearchModes(tabsOnly), ['all', 'tabs']);
    assert.equal(searchModeMod.cycleSearchMode('all', tabsOnly, 1), 'tabs');
    assert.equal(searchModeMod.cycleSearchMode('tabs', tabsOnly, 1), 'all');
    assert.equal(searchModeMod.cycleSearchMode('all', tabsOnly, -1), 'tabs');
    assert.equal(searchModeMod.cycleSearchMode('tabs', tabsOnly, -1), 'all');
  });

  test('ブラウザ履歴検索のみ有効な場合、タブ検索をスキップして通常 ↔ 履歴間で切り替わる', () => {
    const historyOnly = { openTabSearchEnabled: false, historySearchActive: true };

    assert.deepEqual(searchModeMod.getAvailableSearchModes(historyOnly), ['all', 'history']);
    assert.equal(searchModeMod.cycleSearchMode('all', historyOnly, 1), 'history');
    assert.equal(searchModeMod.cycleSearchMode('history', historyOnly, 1), 'all');
    assert.equal(searchModeMod.cycleSearchMode('all', historyOnly, -1), 'history');
    assert.equal(searchModeMod.cycleSearchMode('history', historyOnly, -1), 'all');
  });

  test('両方無効な場合は常に通常モードのままで切り替わらない', () => {
    const noneEnabled = { openTabSearchEnabled: false, historySearchActive: false };

    assert.deepEqual(searchModeMod.getAvailableSearchModes(noneEnabled), ['all']);
    assert.equal(searchModeMod.cycleSearchMode('all', noneEnabled, 1), 'all');
    assert.equal(searchModeMod.cycleSearchMode('all', noneEnabled, -1), 'all');
    assert.equal(searchModeMod.cycleSearchMode('tabs', noneEnabled, 1), 'all');
  });

  test('normalizeSearchMode は無効化されたモードを自動的に通常検索（all）へ戻す', () => {
    assert.equal(
      searchModeMod.normalizeSearchMode('tabs', {
        openTabSearchEnabled: true,
        historySearchActive: false
      }),
      'tabs'
    );
    assert.equal(
      searchModeMod.normalizeSearchMode('tabs', {
        openTabSearchEnabled: false,
        historySearchActive: true
      }),
      'all'
    );
    assert.equal(
      searchModeMod.normalizeSearchMode('history', {
        openTabSearchEnabled: true,
        historySearchActive: false
      }),
      'all'
    );
    assert.equal(
      searchModeMod.normalizeSearchMode('history', {
        openTabSearchEnabled: false,
        historySearchActive: true
      }),
      'history'
    );
  });

  test('canCycleSearchModeForQuery は空文字・空白のみ・ゼロ幅文字のみを許可し、有効文字ありを拒否する', () => {
    assert.equal(searchModeMod.canCycleSearchModeForQuery(''), true);
    assert.equal(searchModeMod.canCycleSearchModeForQuery('   \t '), true);
    assert.equal(searchModeMod.canCycleSearchModeForQuery('\u200B\uFEFF'), true);
    assert.equal(searchModeMod.canCycleSearchModeForQuery('a'), false);
    assert.equal(searchModeMod.canCycleSearchModeForQuery(':add'), false);
    assert.equal(searchModeMod.canCycleSearchModeForQuery('  gh  '), false);
  });
});

describe('開いているタブ専用モード（openTabs.ts）', () => {
  const sampleTabs = Array.from({ length: 15 }, (_, idx) => ({
    id: idx + 1,
    windowId: idx < 8 ? 10 : 20,
    index: idx,
    active: idx === 0,
    title: idx === 1 ? 'Local Server :3000/api' : `Tab Page ${idx + 1}`,
    url:
      idx === 1
        ? 'http://localhost:3000/api/'
        : idx === 2
          ? 'https://example.com/docs/guide/'
          : `https://example.com/page/${idx + 1}`
  }));

  test('専用モードでは空クエリでもアクティブタブ以外を上限なし（全件）で現在ウィンドウ優先順に返す', () => {
    const items = openTabsMod.buildOpenTabPaletteItems(sampleTabs, '', {
      currentTabId: 1,
      currentWindowId: 10,
      limit: null,
      allowEmptyQuery: true,
      ignoreSpecialPrefixes: true,
      includeTypeTag: false
    });

    // 15 件のうちアクティブタブ (id: 1) を除く 14 件すべてが返る
    assert.equal(items.length, 14);
    assert.equal(items[0].tabId, 2);
    assert.equal(items[6].tabId, 8);
    assert.equal(items[7].tabId, 9);
    // 専用モードでは種別タグが非表示（undefined）
    assert.equal(items[0].typeTag, undefined);
  });

  test('通常モードの既定挙動（空クエリ拒否・10 件上限・タブタグ付与）は後方互換を維持する', () => {
    assert.deepEqual(openTabsMod.buildOpenTabPaletteItems(sampleTabs, ''), []);

    const regularItems = openTabsMod.buildOpenTabPaletteItems(sampleTabs, 'example.com', {
      currentTabId: 1,
      currentWindowId: 10
    });
    assert.equal(regularItems.length, 10);
    assert.equal(regularItems[0].typeTag, 'タブ');
  });

  test('専用モードではコロン・セミコロン・末尾スラッシュも通常の検索キーワードとして絞り込める', () => {
    const colonMatched = openTabsMod.buildOpenTabPaletteItems(sampleTabs, ':3000', {
      currentTabId: 1,
      currentWindowId: 10,
      limit: null,
      allowEmptyQuery: true,
      ignoreSpecialPrefixes: true,
      includeTypeTag: false
    });
    assert.equal(colonMatched.length, 1);
    assert.equal(colonMatched[0].tabId, 2);

    const trailingSlashMatched = openTabsMod.buildOpenTabPaletteItems(sampleTabs, '/docs/guide/', {
      currentTabId: 1,
      currentWindowId: 10,
      limit: null,
      allowEmptyQuery: true,
      ignoreSpecialPrefixes: true,
      includeTypeTag: false
    });
    assert.equal(trailingSlashMatched.length, 1);
    assert.equal(trailingSlashMatched[0].tabId, 3);
  });
});

describe('ブラウザ履歴専用モード（history.ts）', () => {
  test('shouldSearchHistoryForQuery は専用モードオプションで空文字・特殊記号クエリを許可する', () => {
    const dedicatedOpts = { allowEmptyQuery: true, ignoreSpecialPrefixes: true };

    assert.equal(historyMod.shouldSearchHistoryForQuery(''), false);
    assert.equal(historyMod.shouldSearchHistoryForQuery(':add'), false);
    assert.equal(historyMod.shouldSearchHistoryForQuery('docs/'), false);

    assert.equal(historyMod.shouldSearchHistoryForQuery('', dedicatedOpts), true);
    assert.equal(historyMod.shouldSearchHistoryForQuery('   ', dedicatedOpts), true);
    assert.equal(historyMod.shouldSearchHistoryForQuery(':3000', dedicatedOpts), true);
    assert.equal(historyMod.shouldSearchHistoryForQuery(';semi', dedicatedOpts), true);
    assert.equal(historyMod.shouldSearchHistoryForQuery('github.com/', dedicatedOpts), true);
  });

  test('専用モードでは空クエリで直近履歴を最大 50 件取得し、ブックマーク重複除外を行わず種別タグを非表示にする', async () => {
    mockEnv.resetLogs();
    mockEnv.setHistoryPermission(true);

    const entries = [
      { url: 'javascript:alert(1)', title: 'Bookmarklet' },
      ...Array.from({ length: 65 }, (_, idx) => ({
        url: `https://history.example.com/item/${idx + 1}`,
        title: `History Item ${idx + 1}`
      })),
      // 正規化 URL の重複エントリ
      { url: 'https://history.example.com/item/1', title: 'Duplicate Item 1' }
    ];
    mockEnv.setHistoryEntries(entries);

    const items = await historyMod.searchHistoryPaletteItems(
      '',
      [],
      typesMod.MAX_DEDICATED_HISTORY_SUGGESTIONS,
      {
        allowEmptyQuery: true,
        ignoreSpecialPrefixes: true,
        includeTypeTag: false
      }
    );

    assert.equal(typesMod.MAX_DEDICATED_HISTORY_SUGGESTIONS, 50);
    assert.equal(items.length, 50);
    assert.equal(items[0].executeValue, 'https://history.example.com/item/1');
    assert.equal(items[0].typeTag, undefined);
    assert.equal(mockEnv.callLog.historySearch.length, 1);
    assert.deepEqual(mockEnv.callLog.historySearch[0], {
      text: '',
      startTime: 0,
      maxResults: 150
    });
  });

  test('専用モードでは : や / を含むクエリもそのまま chrome.history.search に渡される', async () => {
    mockEnv.resetLogs();
    mockEnv.setHistoryPermission(true);
    mockEnv.setHistoryEntries([
      { url: 'http://localhost:3000/dashboard/', title: 'Local Dashboard' }
    ]);

    const items = await historyMod.searchHistoryPaletteItems(
      'localhost:3000/',
      [],
      typesMod.MAX_DEDICATED_HISTORY_SUGGESTIONS,
      {
        allowEmptyQuery: true,
        ignoreSpecialPrefixes: true,
        includeTypeTag: false
      }
    );

    assert.equal(items.length, 1);
    assert.equal(items[0].executeValue, 'http://localhost:3000/dashboard/');
    assert.equal(mockEnv.callLog.historySearch[0].text, 'localhost:3000/');
  });
});

describe('Tips・多言語定義・Popup.vue 統合チェック', () => {
  test('POPUP_TIPS に検索モード切り替え Tip が登録されている', () => {
    const tip = tipsMod.POPUP_TIPS.find(entry => entry.id === 'search-mode');
    assert.ok(tip, 'search-mode Tip が POPUP_TIPS に存在すること');
    assert.equal(tip.messageKey, 'popupTipSearchMode');
  });

  test('5 言語すべての messages.json に新規メッセージキーが非空で定義されている', () => {
    const locales = ['ja', 'en', 'ko', 'zh_CN', 'zh_TW'];
    const requiredKeys = [
      'popupTabsModePlaceholder',
      'popupHistoryModePlaceholder',
      'popupTipSearchMode'
    ];

    for (const locale of locales) {
      const filePath = path.join(repoRoot, 'package', '_locales', locale, 'messages.json');
      const json = JSON.parse(fs.readFileSync(filePath, 'utf-8'));

      for (const key of requiredKeys) {
        assert.ok(
          json[key] && typeof json[key].message === 'string' && json[key].message.trim().length > 0,
          `${locale}/messages.json に有効な ${key} が定義されていること`
        );
      }
    }
  });

  test('src/Popup.vue に検索モード切り替えの主要 UI・キーボード・同期処理が実装されている', () => {
    const popupSource = fs.readFileSync(path.join(repoRoot, 'src', 'Popup.vue'), 'utf-8');

    assert.ok(!popupSource.includes('search-mode-chip'));
    assert.ok(popupSource.includes('searchPlaceholder'));
    assert.ok(popupSource.includes('canCycleSearchModeForQuery'));
    assert.ok(popupSource.includes('cycleSearchMode'));
    assert.ok(popupSource.includes('normalizeSearchMode'));
    assert.ok(popupSource.includes("event.key === 'Backspace'"));
    assert.ok(popupSource.includes('changes.historySearchEnabled'));
    assert.ok(popupSource.includes("searchMode === 'all' && index === bookmarkItems.length"));
  });
});
