/**
 * ブックマーク一覧画面のフォルダ絞り込みコンボボックス用純粋ロジックおよび
 * 5 言語翻訳メッセージ整合性のユニットテスト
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

let tempOutDir = '';
let folderFilterMod;

before(() => {
  tempOutDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nickmark-folder-filter-test-'));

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
        path.join(repoRoot, 'src', 'shared', 'folderFilter.ts'),
        path.join(repoRoot, 'src', 'shared', 'url.ts'),
        path.join(repoRoot, 'src', 'shared', 'types.ts')
      ]
    })
  );

  const tscBin = path.join(repoRoot, 'node_modules', '.bin', 'tsc');
  execFileSync(tscBin, ['-p', tsconfigPath], { cwd: repoRoot, stdio: 'pipe' });

  folderFilterMod = require(path.join(tempOutDir, 'shared', 'folderFilter.js'));
});

after(() => {
  if (tempOutDir && fs.existsSync(tempOutDir)) {
    fs.rmSync(tempOutDir, { recursive: true, force: true });
  }
});

/**
 * テスト用のフォルダ Map を生成します。
 * @returns FolderInfo の Map
 */
function createSampleFolders() {
  return new Map([
    [
      'work/gh',
      {
        path: 'work/gh',
        name: 'gh',
        depth: 1,
        nicknames: ['work/gh/repo'],
        openableUrlCount: 3
      }
    ],
    [
      'dev',
      {
        path: 'dev',
        name: 'dev',
        depth: 0,
        nicknames: ['dev/docs'],
        openableUrlCount: 2
      }
    ],
    [
      'Work/AWS',
      {
        path: 'Work/AWS',
        name: 'AWS',
        depth: 1,
        nicknames: ['Work/AWS/console'],
        openableUrlCount: 5
      }
    ]
  ]);
}

describe('buildFolderFilterOptions', () => {
  test('すべてのフォルダ・未分類（ルート）を先頭に配置し、フォルダをアルファベット順で構築する', () => {
    const options = folderFilterMod.buildFolderFilterOptions(createSampleFolders(), {
      allLabel: 'すべてのフォルダ',
      rootLabel: '未分類（ルート）'
    });

    assert.equal(options.length, 5);
    assert.deepEqual(options[0], {
      value: folderFilterMod.ALL_FOLDERS_VALUE,
      label: 'すべてのフォルダ',
      inputText: '',
      searchText: 'すべてのフォルダ'
    });
    assert.deepEqual(options[1], {
      value: folderFilterMod.ROOT_FOLDER_VALUE,
      label: '未分類（ルート）',
      inputText: '未分類（ルート）',
      searchText: '未分類（ルート）'
    });

    const folderValues = options.slice(2).map(o => o.value);
    assert.deepEqual(
      folderValues,
      ['dev', 'Work/AWS', 'work/gh'].sort((a, b) => a.localeCompare(b))
    );

    const workGh = options.find(o => o.value === 'work/gh');
    assert.equal(workGh.label, '📁 work/gh (3)');
    assert.equal(workGh.inputText, 'work/gh');
    assert.equal(workGh.searchText, 'work/gh');
  });
});

describe('filterFolderOptions', () => {
  test('空文字または空白のみのクエリでは全候補のコピーを返す', () => {
    const options = folderFilterMod.buildFolderFilterOptions(createSampleFolders(), {
      allLabel: 'すべてのフォルダ',
      rootLabel: '未分類（ルート）'
    });

    assert.deepEqual(folderFilterMod.filterFolderOptions(options, ''), options);
    assert.deepEqual(folderFilterMod.filterFolderOptions(options, '   '), options);
    assert.deepEqual(folderFilterMod.filterFolderOptions(options, null), options);
  });

  test('大文字・小文字を区別しない部分一致および空白区切り AND 部分一致で絞り込める', () => {
    const options = folderFilterMod.buildFolderFilterOptions(createSampleFolders(), {
      allLabel: 'すべてのフォルダ',
      rootLabel: '未分類（ルート）'
    });

    const workMatches = folderFilterMod.filterFolderOptions(options, 'WORK');
    assert.deepEqual(
      workMatches.map(o => o.value).sort(),
      ['Work/AWS', 'work/gh'].sort()
    );

    const andMatches = folderFilterMod.filterFolderOptions(options, 'work aws');
    assert.deepEqual(andMatches.map(o => o.value), ['Work/AWS']);

    const reversedAndMatches = folderFilterMod.filterFolderOptions(options, 'gh work');
    assert.deepEqual(reversedAndMatches.map(o => o.value), ['work/gh']);
  });

  test('「すべてのフォルダ」「未分類（ルート）」のラベル名も検索対象に含まれ、件数カッコには誤ヒットしない', () => {
    const options = folderFilterMod.buildFolderFilterOptions(createSampleFolders(), {
      allLabel: 'すべてのフォルダ',
      rootLabel: '未分類（ルート）'
    });

    assert.deepEqual(
      folderFilterMod.filterFolderOptions(options, '未分類').map(o => o.value),
      [folderFilterMod.ROOT_FOLDER_VALUE]
    );
    assert.deepEqual(
      folderFilterMod.filterFolderOptions(options, 'すべて').map(o => o.value),
      [folderFilterMod.ALL_FOLDERS_VALUE]
    );
    // 件数表記「(3)」のような表示装飾には誤ヒットしない
    assert.deepEqual(folderFilterMod.filterFolderOptions(options, '(3)'), []);
    assert.deepEqual(folderFilterMod.filterFolderOptions(options, 'nonexistent'), []);
  });
});

describe('shouldShowAllFolderOptionsOnComplete', () => {
  test('フォーカスイベントおよび空クエリでは全候補表示と判定し、通常入力では絞り込み対象と判定する', () => {
    assert.equal(
      folderFilterMod.shouldShowAllFolderOptionsOnComplete({ type: 'focus' }, 'work/gh'),
      true
    );
    assert.equal(
      folderFilterMod.shouldShowAllFolderOptionsOnComplete({ type: 'click' }, ''),
      true
    );
    assert.equal(
      folderFilterMod.shouldShowAllFolderOptionsOnComplete({ type: 'input' }, '   '),
      true
    );
    assert.equal(
      folderFilterMod.shouldShowAllFolderOptionsOnComplete({ type: 'input' }, 'work'),
      false
    );
  });
});

describe('getFolderInputText & extractFolderComboboxQuery', () => {
  test('選択値に応じて入力欄テキストを解決する（__ALL__ は空文字）', () => {
    const options = folderFilterMod.buildFolderFilterOptions(createSampleFolders(), {
      allLabel: 'すべてのフォルダ',
      rootLabel: '未分類（ルート）'
    });

    assert.equal(
      folderFilterMod.getFolderInputText(folderFilterMod.ALL_FOLDERS_VALUE, options, '未分類（ルート）'),
      ''
    );
    assert.equal(
      folderFilterMod.getFolderInputText(folderFilterMod.ROOT_FOLDER_VALUE, options, '未分類（ルート）'),
      '未分類（ルート）'
    );
    assert.equal(
      folderFilterMod.getFolderInputText('work/gh', options, '未分類（ルート）'),
      'work/gh'
    );
    assert.equal(
      folderFilterMod.getFolderInputText('/custom/path/', options, '未分類（ルート）'),
      'custom/path'
    );
  });

  test('文字列・オプションオブジェクト・null から安全にクエリ文字列を抽出する', () => {
    assert.equal(folderFilterMod.extractFolderComboboxQuery('work/gh'), 'work/gh');
    assert.equal(
      folderFilterMod.extractFolderComboboxQuery({
        value: 'work/gh',
        label: '📁 work/gh (3)',
        inputText: 'work/gh',
        searchText: 'work/gh'
      }),
      'work/gh'
    );
    assert.equal(
      folderFilterMod.extractFolderComboboxQuery({
        value: folderFilterMod.ALL_FOLDERS_VALUE,
        label: 'すべてのフォルダ',
        inputText: '',
        searchText: 'すべてのフォルダ'
      }),
      ''
    );
    assert.equal(folderFilterMod.extractFolderComboboxQuery(null), '');
    assert.equal(folderFilterMod.extractFolderComboboxQuery(undefined), '');
  });
});

describe('resolveFolderSelectionOnBlur', () => {
  test('空欄または空白のみの場合は __ALL__ にリセットする', () => {
    const options = folderFilterMod.buildFolderFilterOptions(createSampleFolders(), {
      allLabel: 'すべてのフォルダ',
      rootLabel: '未分類（ルート）'
    });

    assert.equal(
      folderFilterMod.resolveFolderSelectionOnBlur('', options, 'work/gh'),
      folderFilterMod.ALL_FOLDERS_VALUE
    );
    assert.equal(
      folderFilterMod.resolveFolderSelectionOnBlur('   ', options, folderFilterMod.ROOT_FOLDER_VALUE),
      folderFilterMod.ALL_FOLDERS_VALUE
    );
  });

  test('既存フォルダパス（大文字小文字非区別・先頭末尾スラッシュ正規化）および特殊ラベルの完全一致を自動確定する', () => {
    const options = folderFilterMod.buildFolderFilterOptions(createSampleFolders(), {
      allLabel: 'すべてのフォルダ',
      rootLabel: '未分類（ルート）'
    });

    assert.equal(
      folderFilterMod.resolveFolderSelectionOnBlur('WORK/GH', options, folderFilterMod.ALL_FOLDERS_VALUE),
      'work/gh'
    );
    assert.equal(
      folderFilterMod.resolveFolderSelectionOnBlur('/work/aws/', options, folderFilterMod.ALL_FOLDERS_VALUE),
      'Work/AWS'
    );
    assert.equal(
      folderFilterMod.resolveFolderSelectionOnBlur('未分類（ルート）', options, 'work/gh'),
      folderFilterMod.ROOT_FOLDER_VALUE
    );
    assert.equal(
      folderFilterMod.resolveFolderSelectionOnBlur('すべてのフォルダ', options, 'work/gh'),
      folderFilterMod.ALL_FOLDERS_VALUE
    );
  });

  test('未一致テキストの場合は直前の有効な選択状態へ復元し、直前選択が消滅している場合は __ALL__ にフォールバックする', () => {
    const options = folderFilterMod.buildFolderFilterOptions(createSampleFolders(), {
      allLabel: 'すべてのフォルダ',
      rootLabel: '未分類（ルート）'
    });

    assert.equal(
      folderFilterMod.resolveFolderSelectionOnBlur('work', options, 'dev'),
      'dev'
    );
    assert.equal(
      folderFilterMod.resolveFolderSelectionOnBlur('unknown-folder', options, folderFilterMod.ROOT_FOLDER_VALUE),
      folderFilterMod.ROOT_FOLDER_VALUE
    );
    assert.equal(
      folderFilterMod.resolveFolderSelectionOnBlur('unknown-folder', options, 'deleted/folder'),
      folderFilterMod.ALL_FOLDERS_VALUE
    );
  });
});

describe('多言語リソースおよび List.vue 統合整合性', () => {
  test('全 5 言語の messages.json に folderFilterEmptyMessage が定義されている', () => {
    const locales = ['ja', 'en', 'zh_CN', 'zh_TW', 'ko'];
    for (const locale of locales) {
      const filePath = path.join(repoRoot, 'package', '_locales', locale, 'messages.json');
      const json = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      assert.equal(
        typeof json.folderFilterEmptyMessage?.message,
        'string',
        `${locale} に folderFilterEmptyMessage が不足しています`
      );
      assert.ok(
        json.folderFilterEmptyMessage.message.trim().length > 0,
        `${locale} の folderFilterEmptyMessage が空です`
      );
    }
  });

  test('List.vue のフォルダコンボボックスは入力欄表示に optionLabel="inputText" を使用し、候補表示には label スロットを使用する', () => {
    const listVuePath = path.join(repoRoot, 'src', 'List.vue');
    const source = fs.readFileSync(listVuePath, 'utf8');
    const folderFilterBlockMatch = source.match(
      /<AutoComplete[\s\S]*?inputId="folder-filter"[\s\S]*?<\/AutoComplete>/
    );
    assert.ok(folderFilterBlockMatch, 'List.vue に inputId="folder-filter" の AutoComplete が見つかりません');
    const block = folderFilterBlockMatch[0];
    assert.ok(
      block.includes('optionLabel="inputText"'),
      '候補選択時にフォルダ名のみを表示するため optionLabel="inputText" を指定してください'
    );
    assert.ok(
      block.includes('slotProps.option.label'),
      'ドロップダウン候補一覧には slotProps.option.label を表示してください'
    );
  });
});
