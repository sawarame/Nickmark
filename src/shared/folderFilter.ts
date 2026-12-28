import { FolderInfo } from './types';
import { normalizeNicknamePath } from './url';

/**
 * すべてのフォルダを表示する選択値
 */
export const ALL_FOLDERS_VALUE = '__ALL__';

/**
 * 未分類（ルート）のみを表示する選択値
 */
export const ROOT_FOLDER_VALUE = '__ROOT__';

/**
 * ブックマーク一覧のフォルダ絞り込みコンボボックス用選択肢モデル
 */
export interface FolderFilterOption {
  /** 選択値（'__ALL__' | '__ROOT__' | 正規化済みフォルダパス） */
  value: string;
  /** ドロップダウン候補一覧に表示するラベル（例: 'すべてのフォルダ', '📁 work/gh (3)'） */
  label: string;
  /** コンボボックス入力欄に表示する文字列（'__ALL__' 選択時は空文字） */
  inputText: string;
  /** キーワード検索の照合対象文字列 */
  searchText: string;
}

/**
 * 特殊選択肢（すべてのフォルダ・未分類）のローカライズ済みラベル定義
 */
export interface FolderFilterLabels {
  allLabel: string;
  rootLabel: string;
}

/**
 * 抽出済みフォルダ情報とローカライズ済みラベルから、フォルダ絞り込みコンボボックス用の選択肢配列を構築します。
 * 先頭に「すべてのフォルダ」「未分類（ルート）」を配置し、以降のフォルダはパスのアルファベット順で並べます。
 * @param folders - `extractFolders` で抽出されたフォルダ情報マップ
 * @param labels - 特殊選択肢のローカライズ済みラベル
 * @returns コンボボックス用の選択肢配列
 */
export function buildFolderFilterOptions(
  folders: Map<string, FolderInfo>,
  labels: FolderFilterLabels
): FolderFilterOption[] {
  const options: FolderFilterOption[] = [
    {
      value: ALL_FOLDERS_VALUE,
      label: labels.allLabel,
      inputText: '',
      searchText: labels.allLabel
    },
    {
      value: ROOT_FOLDER_VALUE,
      label: labels.rootLabel,
      inputText: labels.rootLabel,
      searchText: labels.rootLabel
    }
  ];

  const sortedFolders = Array.from(folders.values()).sort((a, b) =>
    a.path.localeCompare(b.path)
  );
  for (const folder of sortedFolders) {
    options.push({
      value: folder.path,
      label: `📁 ${folder.path} (${folder.openableUrlCount})`,
      inputText: folder.path,
      searchText: folder.path
    });
  }

  return options;
}

/**
 * 入力クエリに応じてフォルダ選択肢配列を絞り込みます。
 * 大文字・小文字を区別せず、空白区切りで複数ワードが入力された場合は AND 部分一致で判定します。
 * クエリが空（または空白のみ）の場合は全選択肢のコピーを返します。
 * @param options - 絞り込み対象の全フォルダ選択肢配列
 * @param rawQuery - コンボボックスの入力文字列
 * @returns 条件に一致するフォルダ選択肢の配列
 */
export function filterFolderOptions(
  options: readonly FolderFilterOption[],
  rawQuery: string | undefined | null
): FolderFilterOption[] {
  const trimmed = (rawQuery ?? '').trim();
  if (!trimmed) {
    return [...options];
  }

  const tokens = trimmed.toLowerCase().split(/\s+/).filter(Boolean);
  return options.filter(option => {
    const targetLower = option.searchText.toLowerCase();
    return tokens.every(token => targetLower.includes(token));
  });
}

/**
 * AutoComplete の `complete` イベント契機で、絞り込みを行わず全候補一覧を表示すべきかを判定します。
 * フォーカス展開（`completeOnFocus`）時、および空クエリ（`dropdownMode="blank"` 等）時は全候補を表示します。
 * @param originalEvent - PrimeVue `AutoCompleteCompleteEvent.originalEvent`
 * @param query - 検索クエリ文字列
 * @returns 全候補一覧を表示すべき場合は true
 */
export function shouldShowAllFolderOptionsOnComplete(
  originalEvent: { type?: string } | undefined | null,
  query: string | undefined | null
): boolean {
  if (originalEvent?.type === 'focus') {
    return true;
  }
  return (query ?? '').trim() === '';
}

/**
 * 選択中のフォルダ値に対応するコンボボックス入力欄の表示文字列を返します。
 * 「すべてのフォルダ」選択時はプレースホルダーを表示するため空文字を返します。
 * @param selectedFolderValue - 選択中のフォルダ値（'__ALL__' | '__ROOT__' | フォルダパス）
 * @param options - 現在のフォルダ選択肢配列
 * @param rootLabel - 「未分類（ルート）」のローカライズ済みラベル
 * @returns コンボボックス入力欄へ設定する文字列
 */
export function getFolderInputText(
  selectedFolderValue: string,
  options: readonly FolderFilterOption[],
  rootLabel: string
): string {
  if (selectedFolderValue === ALL_FOLDERS_VALUE) {
    return '';
  }
  if (selectedFolderValue === ROOT_FOLDER_VALUE) {
    return rootLabel;
  }
  const matched = options.find(opt => opt.value === selectedFolderValue);
  if (matched) {
    return matched.inputText;
  }
  return normalizeNicknamePath(selectedFolderValue);
}

/**
 * コンボボックスの v-model 値（文字列または候補オブジェクト）から入力テキスト文字列を安全に取り出します。
 * @param modelValue - AutoComplete のモデル値
 * @returns 取り出した文字列（null / undefined 等は空文字）
 */
export function extractFolderComboboxQuery(modelValue: unknown): string {
  if (typeof modelValue === 'string') {
    return modelValue;
  }
  if (
    modelValue &&
    typeof modelValue === 'object' &&
    'inputText' in modelValue &&
    typeof (modelValue as FolderFilterOption).inputText === 'string'
  ) {
    return (modelValue as FolderFilterOption).inputText;
  }
  return '';
}

/**
 * フォーカスアウト時または未フォーカス Enter 時に、コンボボックスの入力文字列から有効なフォルダ選択値を解決します。
 * - 空欄（空白のみ含む）は「すべてのフォルダ」（`__ALL__`）へリセットします。
 * - 既存フォルダパス（先頭・末尾スラッシュ正規化・大文字小文字非区別）または特殊項目ラベルと完全一致する場合はその選択肢を確定します。
 * - いずれにも一致しない未確定テキストの場合は直前の有効な選択状態へ復元します（直前の選択が存在しなくなっている場合は `__ALL__` へフォールバック）。
 * @param rawInput - 現在の入力文字列
 * @param options - 現在の有効なフォルダ選択肢配列
 * @param currentSelectedFolder - 現在の有効なフォルダ選択値
 * @returns 確定または復元後のフォルダ選択値
 */
export function resolveFolderSelectionOnBlur(
  rawInput: string | undefined | null,
  options: readonly FolderFilterOption[],
  currentSelectedFolder: string
): string {
  const trimmed = (rawInput ?? '').trim();
  if (!trimmed) {
    return ALL_FOLDERS_VALUE;
  }

  const lowerTrimmed = trimmed.toLowerCase();
  const normalizedLower = normalizeNicknamePath(trimmed).toLowerCase();

  for (const option of options) {
    if (option.value === ALL_FOLDERS_VALUE || option.value === ROOT_FOLDER_VALUE) {
      if (option.label.trim().toLowerCase() === lowerTrimmed) {
        return option.value;
      }
      continue;
    }

    if (
      (normalizedLower !== '' && option.value.toLowerCase() === normalizedLower) ||
      option.label.trim().toLowerCase() === lowerTrimmed
    ) {
      return option.value;
    }
  }

  const stillExists = options.some(option => option.value === currentSelectedFolder);
  return stillExists ? currentSelectedFolder : ALL_FOLDERS_VALUE;
}
