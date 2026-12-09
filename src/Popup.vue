<template>
  <div
    class="palette-root"
    :class="{ 'is-newtab-mode': isNewTabMode }"
    @keydown="handleGlobalKeyDown"
    @mousemove.capture="handleContainerMouseMove"
  >
    <!-- 新しいタブモード時のみページ上部に控えめなブランドヘッダーを表示する -->
    <div v-if="isNewTabMode" class="newtab-brand-header">
      <img
        v-if="brandIconUrl"
        :src="brandIconUrl"
        class="newtab-brand-icon"
        alt=""
        aria-hidden="true"
      />
      <span class="newtab-brand-name">Nickmark</span>
    </div>

    <div
      class="palette-container"
      :class="{ 'is-newtab-card': isNewTabMode }"
    >
    <!-- 検索入力ヘッダーエリア -->
    <div class="palette-search-bar">
      <!-- 検索モードおよびコマンド入力に応じた先頭アイコンを表示する -->
      <i
        v-if="searchMode === 'tabs'"
        class="pi pi-window-maximize search-leading-icon"
        aria-hidden="true"
      />
      <i
        v-else-if="searchMode === 'history'"
        class="pi pi-history search-leading-icon"
        aria-hidden="true"
      />
      <CommandPromptIcon
        v-else-if="isCommandInput"
        class="search-leading-icon"
      />
      <i
        v-else
        class="pi pi-search search-leading-icon"
        aria-hidden="true"
      />
      <InputText
        ref="searchInputRef"
        v-model="query"
        class="palette-input"
        :class="{ 'is-opening': isOpeningPage }"
        :placeholder="searchPlaceholder"
        :readonly="isOpeningPage"
        :aria-busy="isOpeningPage"
        autofocus
        autocomplete="off"
        spellcheck="false"
        role="combobox"
        aria-autocomplete="list"
        :aria-expanded="shouldShowList"
        :aria-activedescendant="activeOptionId"
        @input="handleUserInput"
        @keydown="handleInputKeyDown"
      />
      <!-- 一覧・設定画面への控えめなクイックアクセスアイコン（Tab移動対象外） -->
      <div class="palette-header-actions">
        <Button
          type="button"
          icon="pi pi-list"
          severity="secondary"
          text
          rounded
          size="small"
          tabindex="-1"
          :disabled="isOpeningPage"
          :aria-label="tr('openOptionsTooltip') || 'ブックマーク一覧画面を開く'"
          v-tooltip.bottom="tr('openOptionsTooltip') || 'ブックマーク一覧画面を開く'"
          @click="openOptions"
        />
        <Button
          type="button"
          icon="pi pi-cog"
          severity="secondary"
          text
          rounded
          size="small"
          tabindex="-1"
          :disabled="isOpeningPage"
          :aria-label="tr('openPreferencesTooltip') || '設定画面を開く'"
          v-tooltip.bottom="tr('openPreferencesTooltip') || '設定画面を開く'"
          @click="openPreferences"
        />
      </div>
    </div>

    <!-- ポップアップ完結型のフィードバック通知バナー -->
    <div v-if="feedback" class="palette-feedback">
      <Message :severity="feedback.severity" :closable="false">
        {{ feedback.message }}
      </Message>
    </div>

    <!-- :add 入力時に現在のページがすでに登録済みであることを知らせるバナー -->
    <div v-if="alreadyBookmarkedNotice" class="palette-feedback">
      <Message severity="info" :closable="false">
        {{ alreadyBookmarkedNotice }}
      </Message>
    </div>

    <!-- フォルダ一括オープン安全上限超過時の確認 UI -->
    <div v-if="pendingBatchConfirm" class="batch-confirm-box" role="alertdialog" aria-modal="true">
      <div class="batch-confirm-header">
        <i class="pi pi-exclamation-triangle batch-confirm-icon" aria-hidden="true" />
        <span class="batch-confirm-title">
          {{ t('confirmBatchOpenTitle') || '大量タブオープンの確認' }}
        </span>
      </div>
      <p class="batch-confirm-message">
        {{
          t('confirmBatchOpenMessage', [
            pendingBatchConfirm.folderPath,
            String(pendingBatchConfirm.urls.length),
            String(pendingBatchConfirm.maxLimit)
          ]) ||
          `フォルダ「${pendingBatchConfirm.folderPath}」には ${pendingBatchConfirm.urls.length} 件のタブが含まれています。安全上限（${pendingBatchConfirm.maxLimit}件）を超えていますが、すべて開きますか？`
        }}
      </p>
      <div class="batch-confirm-actions">
        <Button
          type="button"
          :label="`${t('cancelBtn') || 'キャンセル'} (Esc)`"
          severity="secondary"
          text
          size="small"
          @click="cancelBatchOpen"
        />
        <Button
          type="button"
          :label="`${t('confirmBatchOpenBtn') || 'すべて開く'} (Enter)`"
          severity="warn"
          size="small"
          :loading="isExecuting"
          @click="confirmBatchOpen"
        />
      </div>
    </div>

    <!-- ページ遷移確定後の読み込み中表示（候補リスト・Tips をすべて非表示にして表示） -->
    <div
      v-else-if="openingTarget"
      class="palette-opening"
      role="status"
      aria-live="polite"
    >
      <i class="pi pi-spin pi-spinner opening-spinner" aria-hidden="true" />
      <div class="opening-body">
        <div class="opening-status-text">
          {{ tr('popupOpeningPage') || 'ページを開いています...' }}
        </div>
        <div v-if="openingTarget.title" class="opening-target-title">
          {{ openingTarget.title }}
        </div>
        <div v-if="openingTarget.subtitle" class="opening-target-subtitle">
          {{ openingTarget.subtitle }}
        </div>
      </div>
    </div>

    <!-- 候補リスト（入力が空でない場合のみ表示） -->
    <div
      v-else-if="shouldShowList"
      ref="listContainerRef"
      class="palette-list"
      :class="{ 'is-pointer-active': isPointerHoverActive }"
      role="listbox"
      @scroll="suppressPointerHover"
    >
      <div v-if="items.length === 0 && !isHistorySearchPending" class="palette-empty">
        <i class="pi pi-info-circle" aria-hidden="true" />
        <span>{{ t('popupNoMatches') || '一致する候補が見つかりませんでした。' }}</span>
      </div>

      <template v-for="(item, index) in items" :key="item.id">
        <!-- URL 直接オープン候補セクション見出し（通常検索時のみ表示） -->
        <div
          v-if="searchMode === 'all' && index === bookmarkItems.length && directUrlItems.length > 0"
          class="palette-section-header"
          role="presentation"
        >
          <i class="pi pi-globe section-header-icon" aria-hidden="true" />
          <span>{{ tr('popupDirectUrlSectionTitle') || 'URL を開く' }}</span>
        </div>

        <!-- デフォルト検索エンジン候補セクション見出し（通常検索時のみ表示） -->
        <div
          v-if="
            searchMode === 'all' &&
            index === bookmarkItems.length + directUrlItems.length &&
            defaultSearchItems.length > 0
          "
          class="palette-section-header"
          role="presentation"
        >
          <i class="pi pi-search section-header-icon" aria-hidden="true" />
          <span>{{ tr('popupDefaultSearchSectionTitle') || 'Web 検索' }}</span>
        </div>

        <!-- 開いているタブ候補セクション見出し（通常検索時のみ表示） -->
        <div
          v-if="
            searchMode === 'all' &&
            index === bookmarkItems.length + directUrlItems.length + defaultSearchItems.length &&
            openTabItems.length > 0
          "
          class="palette-section-header"
          role="presentation"
        >
          <i class="pi pi-window-maximize section-header-icon" aria-hidden="true" />
          <span>{{ tr('popupOpenTabsSectionTitle') || '開いているタブ' }}</span>
        </div>

        <!-- ブラウザ履歴候補セクション見出し（通常検索時のみ表示） -->
        <div
          v-if="
            searchMode === 'all' &&
            index ===
              bookmarkItems.length +
                directUrlItems.length +
                defaultSearchItems.length +
                openTabItems.length &&
            historyItems.length > 0
          "
          class="palette-section-header"
          role="presentation"
        >
          <i class="pi pi-history section-header-icon" aria-hidden="true" />
          <span>{{ tr('popupHistorySectionTitle') || 'ブラウザ履歴' }}</span>
        </div>

        <div
          :id="`palette-option-${index}`"
          :ref="el => setOptionRef(index, el)"
          class="palette-item"
          :class="{ 'is-selected': index === selectedIndex }"
          role="option"
          :aria-selected="index === selectedIndex"
          @mouseenter="handleItemPointerHover(index)"
          @mousemove="handleItemPointerHover(index)"
          @click="handleItemClick($event, item)"
        >
          <!-- 左側種別アイコン / favicon -->
          <div class="item-icon-wrap">
            <span v-if="item.kind === 'folder'" class="item-emoji" aria-hidden="true">📁</span>
            <i
              v-else-if="item.kind === 'bookmarklet'"
              class="pi pi-code item-icon item-icon-code"
              aria-hidden="true"
            />
            <img
              v-else-if="item.faviconUrl && !failedFavicons.has(item.faviconUrl)"
              :src="item.faviconUrl"
              class="item-favicon"
              alt=""
              @error="markFaviconFailed(item.faviconUrl)"
            />
            <CommandPromptIcon
              v-else-if="item.kind === 'command' || item.kind === 'completion'"
              class="item-icon item-icon-cmd"
            />
            <i
              v-else-if="item.kind === 'tab'"
              class="pi pi-window-maximize item-icon item-icon-tab"
              aria-hidden="true"
            />
            <i
              v-else-if="item.kind === 'history'"
              class="pi pi-history item-icon item-icon-history"
              aria-hidden="true"
            />
            <i
              v-else-if="item.kind === 'web_search'"
              class="pi pi-search item-icon item-icon-search"
              aria-hidden="true"
            />
            <i
              v-else-if="item.kind === 'direct_url'"
              class="pi pi-globe item-icon item-icon-direct-url"
              aria-hidden="true"
            />
            <i v-else class="pi pi-globe item-icon" aria-hidden="true" />
          </div>

          <!-- 中央タイトル・バッジ・URL / 説明 -->
          <div class="item-body">
            <div class="item-top-row">
              <span v-if="item.badge" class="item-badge">{{ item.badge }}</span>
              <span class="item-title">{{ item.title }}</span>
              <i
                v-if="item.isPinned"
                class="pi pi-thumbtack item-pin-icon"
                aria-hidden="true"
              />
              <span v-if="item.typeTag" class="item-type-tag">{{ item.typeTag }}</span>
            </div>
            <div class="item-subtitle">{{ item.subtitle }}</div>
          </div>
        </div>
      </template>
    </div>

    <!-- 起動直後など入力が空の空白領域に表示するクリック切替可能な Tips エリア -->
    <div
      v-else-if="shouldShowTips"
      class="palette-tips"
      role="button"
      tabindex="-1"
      :aria-label="tr('popupTipsNextHint') || 'クリックで次のヒントを表示'"
      v-tooltip.bottom="tr('popupTipsNextHint') || 'クリックで次のヒントを表示'"
      @mousedown.prevent
      @click="cycleTip"
    >
      <i
        :class="['pi', currentTip?.icon || 'pi-lightbulb', 'tips-leading-icon']"
        aria-hidden="true"
      />
      <div class="tips-content">
        <span class="tips-badge">{{ tr('popupTipsBadge') || 'TIP' }}</span>
        <span class="tips-text">{{ currentTipText }}</span>
      </div>
      <i class="pi pi-refresh tips-next-icon" aria-hidden="true" />
    </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import InputText from 'primevue/inputtext';
import Button from 'primevue/button';
import Message from 'primevue/message';
import CommandPromptIcon from './components/CommandPromptIcon.vue';
import { getCurrentLocale, hasI18nMessagesReady, initI18n, t } from './i18n';
import {
  BatchOpenConfirmationData,
  BookmarkEntry,
  BookmarkletExecutionResult,
  DEFAULT_OPEN_TAB_SEARCH_ENABLED,
  DEFAULT_SEARCH_FALLBACK_ENABLED,
  DEFAULT_SEARCH_FALLBACK_ENABLED_STORAGE_KEY,
  DEFAULT_SWITCH_TO_EXISTING_TAB,
  ENABLED_PRESETS_STORAGE_KEY,
  MAX_DEDICATED_HISTORY_SUGGESTIONS,
  MAX_HISTORY_SUGGESTIONS,
  OPEN_IN_CURRENT_IF_NEW_TAB_STORAGE_KEY,
  OPEN_IN_NEW_TAB_STORAGE_KEY,
  OPEN_TAB_SEARCH_ENABLED_STORAGE_KEY,
  OpeningPageState,
  PaletteItem,
  PopupSearchMode,
  PresetId,
  RuntimeMessage,
  SWITCH_TO_EXISTING_TAB_STORAGE_KEY,
  SYNC_KEY_PREFIX,
  TabDisposition,
  THEME_COLOR_STORAGE_KEY,
  TipEntry
} from './shared/types';
import {
  executeNickmarkCommand,
  hasTabModifierKey,
  NavigateUrlOptions,
  navigateWithDisposition,
  openUrlWithDisposition,
  resolvePopupTabDisposition
} from './shared/commands';
import {
  hasHistoryPermission,
  searchHistoryPaletteItems,
  shouldSearchHistoryForQuery
} from './shared/history';
import { activateTabById, buildOpenTabPaletteItems } from './shared/openTabs';
import {
  buildDefaultSearchPaletteItem,
  executeDefaultSearch,
  shouldShowDefaultSearchFallback
} from './shared/defaultSearch';
import { buildDirectUrlPaletteItem } from './shared/directUrl';
import {
  resolveOpeningPageStateForCommand,
  resolveOpeningPageStateForItem,
  shouldKeepOpeningStateAfterNavigation
} from './shared/openingState';
import {
  createPointerSelectionState,
  PointerSelectionState,
  recordPointerMove,
  resolveHoverSelectedIndex,
  suppressPointerHoverState
} from './shared/pointerSelection';
import {
  mergeBookmarksWithPresets,
  formatHtmlLink,
  formatMarkdownLink,
  isPresetHtmllinkUrl,
  isPresetMdlinkUrl
} from './shared/presets';
import { buildPaletteSuggestions, findNicknamesForUrl } from './shared/search';
import {
  canCycleSearchModeForQuery,
  cycleSearchMode,
  normalizeSearchMode,
  SearchModeAvailability
} from './shared/searchMode';
import {
  getDefaultSearchFallbackEnabled,
  getEnabledPresetIds,
  getMaxBatchOpenTabs,
  getOpenInCurrentIfNewTab,
  getOpenInNewTab,
  getOpenTabSearchEnabled,
  getSwitchToExistingTab,
  getThemeColor,
  loadBookmarksData,
  loadPopupInitialData,
  openFolderUrls,
  updateScore
} from './shared/storage';
import { applyThemeColor } from './shared/theme';
import { formatTipMessage, pickRandomTipIndex, POPUP_TIPS } from './shared/tips';
import { showInPageToastOnly } from './shared/toast';
import { isChromeNewTab, isCommandPrefixQuery, isRestrictedTabUrl } from './shared/url';

// 連続入力時の履歴検索過多を抑えるデバウンス待機時間（ミリ秒）
const HISTORY_SEARCH_DEBOUNCE_MS = 80;

/**
 * コンポーネントの動作モード定義（ポップアップ / 新しいタブ検索ページ）
 */
const props = withDefaults(
  defineProps<{
    /** 表示モード（既定: 'popup'） */
    mode?: 'popup' | 'newtab';
  }>(),
  {
    mode: 'popup'
  }
);

/**
 * 新しいタブ検索ページ（`newtab.html`）として動作しているかどうかを返します。
 * @returns 新しいタブモードの場合は true
 */
const isNewTabMode = computed((): boolean => props.mode === 'newtab');

/**
 * 新しいタブヘッダーに表示する拡張機能アイコン画像の URL を取得します。
 * @returns アイコン画像 URL（取得不可時は空文字）
 */
const brandIconUrl = computed((): string => {
  try {
    if (typeof chrome !== 'undefined' && chrome.runtime?.getURL) {
      return chrome.runtime.getURL('icons/icon48.png');
    }
  } catch {
    // 拡張機能コンテキスト外では空文字を返す
  }
  return '';
});

/**
 * ポップアップ内フィードバック通知の状態インターフェース
 */
interface FeedbackState {
  severity: 'success' | 'info' | 'warn' | 'error';
  message: string;
}

// 検索・候補状態
const query = ref('');
const searchMode = ref<PopupSearchMode>('all');
const selectedIndex = ref(0);
const bookmarksSnapshot = ref<Record<string, BookmarkEntry[]>>({});
const enabledPresetIds = ref<PresetId[]>([]);
const currentTab = ref<chrome.tabs.Tab | undefined>(undefined);
const openTabsSnapshot = ref<chrome.tabs.Tab[]>([]);
const openTabSearchEnabled = ref(DEFAULT_OPEN_TAB_SEARCH_ENABLED);
const defaultSearchFallbackEnabled = ref(DEFAULT_SEARCH_FALLBACK_ENABLED);
const isHistorySearchActive = ref(false);
const openInNewTabByDefault = ref(false);
const openInCurrentIfNewTab = ref(false);
const switchToExistingTab = ref(DEFAULT_SWITCH_TO_EXISTING_TAB);
const historyItems = ref<PaletteItem[]>([]);
const isHistorySearchPending = ref(false);

// UI 状態
const i18nVersion = ref(0);
const i18nReady = ref<boolean>(hasI18nMessagesReady());
const isExecuting = ref(false);
const openingTarget = ref<OpeningPageState | null>(null);
const feedback = ref<FeedbackState | null>(null);
const pendingBatchConfirm = ref<BatchOpenConfirmationData | null>(null);
const failedFavicons = ref<Set<string>>(new Set());
const currentTipIndex = ref<number>(pickRandomTipIndex(POPUP_TIPS.length));
const pointerSelectionState = ref<PointerSelectionState>(createPointerSelectionState());

/**
 * ページ遷移が確定して読み込み中ビューを表示しているかどうかを返します。
 * @returns 読み込み中表示中の場合は true
 */
const isOpeningPage = computed((): boolean => {
  return openingTarget.value !== null;
});

/**
 * 実際のマウス移動を検知してホバーによる選択・背景色が有効になっているかどうかを返します。
 * @returns ポインターホバーが有効な場合は true
 */
const isPointerHoverActive = computed((): boolean => {
  return pointerSelectionState.value.isPointerHoverActive;
});

/**
 * 検索入力変更・候補リスト更新・キーボード移動・スクロール時にポインターホバーを抑止状態へ戻します。
 * @returns なし
 */
const suppressPointerHover = (): void => {
  pointerSelectionState.value = suppressPointerHoverState(pointerSelectionState.value);
};

/**
 * ポップアップ全体でのマウス移動をキャプチャフェーズで検知し、実座標変化があった場合のみホバー選択を有効化します。
 * @param event - マウスイベント
 * @returns なし
 */
const handleContainerMouseMove = (event: MouseEvent): void => {
  pointerSelectionState.value = recordPointerMove(pointerSelectionState.value, {
    clientX: event.clientX,
    clientY: event.clientY,
    screenX: event.screenX,
    screenY: event.screenY
  });
};

/**
 * 候補アイテム上のポインターホバー時に、ポインターホバーが有効な場合のみ選択インデックスを更新します。
 * @param index - カーソルが乗っている候補アイテムのインデックス
 * @returns なし
 */
const handleItemPointerHover = (index: number): void => {
  const nextIndex = resolveHoverSelectedIndex(
    pointerSelectionState.value,
    index,
    selectedIndex.value
  );
  if (nextIndex !== selectedIndex.value) {
    selectedIndex.value = nextIndex;
  }
};

/**
 * initI18n 完了後にもテンプレート上の翻訳テキストを再評価するためのラッパー関数です。
 * @param key - メッセージキー
 * @param substitutions - プレースホルダー（$1 等）へ埋め込む置換文字列配列（任意）
 * @returns 翻訳済み文字列
 */
const tr = (key: string, substitutions?: string[]): string => {
  void i18nVersion.value;
  return t(key, substitutions);
};

// DOM 参照・非同期制御
const searchInputRef = ref<any>(null);
const listContainerRef = ref<HTMLElement | null>(null);
const optionRefs = ref<Map<number, HTMLElement>>(new Map());
let feedbackDismissTimer: ReturnType<typeof setTimeout> | null = null;
let historyDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let historyRequestSeq = 0;
let lastSyncQuery = '';
let lastSyncMode: PopupSearchMode = 'all';

/**
 * 各専用検索モードの現在の利用可否（設定および権限状態）を算出します。
 * @returns 開いているタブ検索・ブラウザ履歴検索の有効状態オブジェクト
 */
const searchModeAvailability = computed((): SearchModeAvailability => {
  return {
    openTabSearchEnabled: openTabSearchEnabled.value,
    historySearchActive: isHistorySearchActive.value
  };
});

/**
 * 現在の検索モードに応じた入力欄プレースホルダー文言を返します。
 * @returns ローカライズ済みのプレースホルダー文字列
 */
const searchPlaceholder = computed((): string => {
  if (searchMode.value === 'tabs') {
    return tr('popupTabsModePlaceholder') || '開いているタブを検索...';
  }
  if (searchMode.value === 'history') {
    return tr('popupHistoryModePlaceholder') || 'ブラウザ履歴を検索...';
  }
  return tr('popupPlaceholder') || 'ニックネーム検索 または :add / :rm ...';
});

/**
 * 現在の入力がコマンドモード（通常検索時かつ `:` または `;` 開始）かどうかを判定します。
 * @returns コマンド入力中の場合は true
 */
const isCommandInput = computed((): boolean => {
  return searchMode.value === 'all' && isCommandPrefixQuery(query.value);
});

/**
 * ユーザー登録ブックマークに現在有効なプリセットを仮想合成した通常検索用の辞書を算出します。
 * 言語設定や有効プリセットの変更時にリアクティブに再評価されます。
 * @returns プリセット合成済みの検索用ブックマーク辞書
 */
const searchableBookmarks = computed((): Record<string, BookmarkEntry[]> => {
  void i18nVersion.value;
  return mergeBookmarksWithPresets(
    bookmarksSnapshot.value,
    enabledPresetIds.value,
    getCurrentLocale()
  );
});

/**
 * 検索入力文字列に基づいて同期算出されるブックマーク・コマンド候補リストを返します。
 * 専用検索モード（タブ／履歴）中、または入力が空の場合は空配列を返します。
 * 新しいタブモード時の通常検索では、ユーザー登録および定番プリセットのブックマークレット候補を除外します。
 * @returns ブックマーク・コマンド系パレット候補アイテム配列
 */
const bookmarkItems = computed((): PaletteItem[] => {
  if (searchMode.value !== 'all') return [];
  const targetBookmarks = isCommandInput.value
    ? bookmarksSnapshot.value
    : searchableBookmarks.value;
  return buildPaletteSuggestions(
    query.value,
    targetBookmarks,
    {
      url: currentTab.value?.url,
      title: currentTab.value?.title
    },
    {
      excludeBookmarklets: isNewTabMode.value
    }
  );
});

/**
 * 起動時取得した全ウィンドウのタブスナップショットから同期算出される「開いているタブ」候補リストを返します。
 * タブ専用モード時は空クエリでも上限なしで全件対象とし、通常検索時は設定 ON かつ通常クエリ時のみ最大 10 件を返します。
 * @returns 開いているタブ系パレット候補アイテム配列
 */
const openTabItems = computed((): PaletteItem[] => {
  void i18nVersion.value;
  if (!openTabSearchEnabled.value || pendingBatchConfirm.value) return [];
  if (searchMode.value === 'history') return [];

  if (searchMode.value === 'tabs') {
    return buildOpenTabPaletteItems(openTabsSnapshot.value, query.value, {
      currentTabId: currentTab.value?.id,
      currentWindowId: currentTab.value?.windowId,
      limit: null,
      allowEmptyQuery: true,
      ignoreSpecialPrefixes: true,
      includeTypeTag: false
    });
  }

  return buildOpenTabPaletteItems(openTabsSnapshot.value, query.value, {
    currentTabId: currentTab.value?.id,
    currentWindowId: currentTab.value?.windowId
  });
});

/**
 * 入力文字列が URL またはドメインと判定された場合にブックマーク直下へ表示する直接オープン候補リストを算出します。
 * @returns URL 直接オープン候補アイテム配列（条件未達時は空配列）
 */
const directUrlItems = computed((): PaletteItem[] => {
  void i18nVersion.value;
  const directItem = buildDirectUrlPaletteItem({
    searchMode: searchMode.value,
    hasPendingBatchConfirm: !!pendingBatchConfirm.value,
    rawQuery: query.value
  });
  return directItem ? [directItem] : [];
});

/**
 * 通常検索時にブックマーク（および URL 直接オープン）直下へ表示する
 * デフォルト検索エンジン候補リストを算出します。
 * @returns デフォルト検索エンジン候補アイテム配列（条件未達時は空配列）
 */
const defaultSearchItems = computed((): PaletteItem[] => {
  void i18nVersion.value;
  const shouldShow = shouldShowDefaultSearchFallback({
    enabled: defaultSearchFallbackEnabled.value,
    searchMode: searchMode.value,
    hasPendingBatchConfirm: !!pendingBatchConfirm.value,
    rawQuery: query.value
  });
  if (!shouldShow) return [];
  const searchItem = buildDefaultSearchPaletteItem(query.value);
  return searchItem ? [searchItem] : [];
});

/**
 * 同期的に算出される候補（ブックマーク・コマンド候補 → URL 直接オープン候補 → Web 検索候補 → 開いているタブ候補）を結合した配列を算出します。
 * @returns 同期候補アイテム配列
 */
const syncItems = computed((): PaletteItem[] => {
  return [
    ...bookmarkItems.value,
    ...directUrlItems.value,
    ...defaultSearchItems.value,
    ...openTabItems.value
  ];
});

/**
 * 同期候補（ブックマーク・コマンド・URL 直接オープン・Web 検索・開いているタブ）と下部のブラウザ履歴候補を結合した全候補リストを算出します。
 * @returns パレット表示用の結合候補アイテム配列
 */
const items = computed((): PaletteItem[] => {
  if (historyItems.value.length === 0) {
    return syncItems.value;
  }
  return [...syncItems.value, ...historyItems.value];
});

/**
 * 候補リストエリアを表示すべきかどうかを判定します。
 * 専用検索モード中は空入力でも表示し、通常検索モードでは 1 文字以上の入力がある場合に表示します。
 * @returns リスト表示条件を満たす場合は true
 */
const shouldShowList = computed((): boolean => {
  if (pendingBatchConfirm.value || isOpeningPage.value) return false;
  return searchMode.value !== 'all' || query.value.trim().length > 0;
});

/**
 * `:add` / `:a` コマンド入力時に現在開いているタブがすでにブックマーク登録済みである場合、
 * その登録済みニックネーム一覧を含むお知らせメッセージを算出します。
 * 単独の `:` 入力時や直接 URL／ブックマークレット指定時、専用モード中、または別コマンド入力時は null を返します。
 * @returns 既登録通知メッセージ文字列（未該当時は null）
 */
const alreadyBookmarkedNotice = computed((): string | null => {
  if (isNewTabMode.value || searchMode.value !== 'all' || !shouldShowList.value) return null;

  const firstToken = query.value.trimStart().split(/\s+/)[0] || '';
  if (firstToken.length < 2) return null;

  const addExecItem = bookmarkItems.value.find(item => item.id === 'cmd:add:exec');
  if (!addExecItem?.previewMeta || addExecItem.previewMeta.mode !== 'currentTab') {
    return null;
  }

  const targetUrl = addExecItem.previewMeta.targetUrl;
  if (!targetUrl) return null;

  const existingNicknames = findNicknamesForUrl(targetUrl, bookmarksSnapshot.value);
  if (existingNicknames.length === 0) return null;

  const joinedNicknames = existingNicknames.join(', ');
  return (
    tr('popupAddAlreadyBookmarkedNotice', [joinedNicknames]) ||
    `このページはすでにブックマークに登録されています（ニックネーム: ${joinedNicknames}）`
  );
});

/**
 * 現在選択されている Tip エントリを返します。
 * @returns 現在の Tip エントリ（存在しない場合は null）
 */
const currentTip = computed((): TipEntry | null => {
  return POPUP_TIPS[currentTipIndex.value] ?? null;
});

/**
 * 現在の言語設定および実行 OS に応じて解決された Tip 本文を返します。
 * @returns ローカライズ済みの Tip 本文文字列
 */
const currentTipText = computed((): string => {
  if (!currentTip.value) return '';
  return formatTipMessage(currentTip.value, tr);
});

/**
 * 空白状態向けの Tips エリアを表示すべきかどうかを判定します。
 * 通常検索モードかつ多言語辞書の読み込みが完了し、検索欄が空で、通知および確認ダイアログが表示されていない場合に true を返します。
 * @returns Tips 表示条件を満たす場合は true
 */
const shouldShowTips = computed((): boolean => {
  return (
    searchMode.value === 'all' &&
    query.value.trim().length === 0 &&
    !pendingBatchConfirm.value &&
    !isOpeningPage.value &&
    !feedback.value &&
    i18nReady.value &&
    currentTip.value !== null
  );
});

/**
 * スクリーンリーダー向けのアクティブ選択肢 ID を算出します。
 * @returns 選択中オプション要素の ID または undefined
 */
const activeOptionId = computed((): string | undefined => {
  if (!shouldShowList.value || items.value.length === 0) return undefined;
  return `palette-option-${selectedIndex.value}`;
});

/**
 * 待機中の履歴検索デバウンスタイマーをキャンセルします。
 * @returns なし
 */
const clearHistoryDebounceTimer = (): void => {
  if (historyDebounceTimer !== null) {
    clearTimeout(historyDebounceTimer);
    historyDebounceTimer = null;
  }
};

// 設定や権限の変更により現在表示中の専用検索モードが無効化された場合は自動で通常検索へ戻す
watch(searchModeAvailability, availability => {
  const normalized = normalizeSearchMode(searchMode.value, availability);
  if (normalized !== searchMode.value) {
    searchMode.value = normalized;
  }
});

// 同期候補（ブックマーク・コマンド・URL 直接オープン・Web 検索・開いているタブ）の変化時はポインターホバーを抑止し、
// クエリまたはモード変更時は先頭へリセット、同一条件内での非同期初期到着や設定同期時は既存選択位置を可能な限り維持する
watch(syncItems, (newSyncItems, oldSyncItems) => {
  const queryOrModeChanged =
    query.value !== lastSyncQuery || searchMode.value !== lastSyncMode;
  lastSyncQuery = query.value;
  lastSyncMode = searchMode.value;

  const prevList = [...(oldSyncItems ?? []), ...historyItems.value];
  const prevSelectedId =
    !queryOrModeChanged && selectedIndex.value >= 0
      ? (prevList[selectedIndex.value]?.id ?? items.value[selectedIndex.value]?.id)
      : undefined;

  suppressPointerHover();
  optionRefs.value.clear();

  const nextList = [...newSyncItems, ...historyItems.value];
  if (prevSelectedId) {
    const nextIdx = nextList.findIndex(item => item.id === prevSelectedId);
    if (nextIdx !== -1) {
      selectedIndex.value = nextIdx;
      return;
    }
  }
  selectedIndex.value = nextList.length > 0 ? 0 : -1;
});

// 検索入力および検索モードに応じて非同期でブラウザ履歴を検索し、レースコンディションを防ぎつつ候補へ反映する
watch(
  [query, searchMode, isHistorySearchActive, pendingBatchConfirm, isOpeningPage, bookmarkItems, openTabItems],
  ([
    newQuery,
    currentMode,
    historyActive,
    batchConfirm,
    openingPage,
    currentBookmarks,
    currentOpenTabs
  ]) => {
    clearHistoryDebounceTimer();

    if (openingPage) {
      historyRequestSeq += 1;
      isHistorySearchPending.value = false;
      return;
    }

    const isDedicatedHistory = currentMode === 'history';
    const historyOptions = isDedicatedHistory
      ? {
          allowEmptyQuery: true,
          ignoreSpecialPrefixes: true,
          includeTypeTag: false
        }
      : {};

    if (
      currentMode === 'tabs' ||
      !historyActive ||
      !!batchConfirm ||
      !shouldSearchHistoryForQuery(newQuery, historyOptions)
    ) {
      historyRequestSeq += 1;
      isHistorySearchPending.value = false;
      if (historyItems.value.length > 0) {
        historyItems.value = [];
      }
      return;
    }

    const seq = ++historyRequestSeq;
    isHistorySearchPending.value = true;
    // 専用履歴モード時はブックマークや開いているタブとの重複除外を行わず最大 50 件取得する
    const excludeUrls = isDedicatedHistory
      ? []
      : [
          ...currentBookmarks
            .filter(item => item.kind === 'bookmark')
            .map(item => item.executeValue),
          ...currentOpenTabs.map(item => item.executeValue)
        ];
    const limit = isDedicatedHistory
      ? MAX_DEDICATED_HISTORY_SUGGESTIONS
      : MAX_HISTORY_SUGGESTIONS;
    // 専用履歴モードの空クエリ切替時は待機時間なしで直近履歴を即時取得する
    const debounceMs =
      isDedicatedHistory && newQuery.trim().length === 0 ? 0 : HISTORY_SEARCH_DEBOUNCE_MS;

    const executeHistoryFetch = async (): Promise<void> => {
      const fetched = await searchHistoryPaletteItems(
        newQuery,
        excludeUrls,
        limit,
        historyOptions
      );
      if (seq !== historyRequestSeq || isOpeningPage.value) return;
      if (
        searchMode.value !== currentMode ||
        !isHistorySearchActive.value ||
        pendingBatchConfirm.value ||
        !shouldSearchHistoryForQuery(query.value, historyOptions)
      ) {
        isHistorySearchPending.value = false;
        historyItems.value = [];
        return;
      }

      // 履歴到着前に選択されていた候補（先頭の URL 直接オープン・Web 検索や手動移動先）を維持し、
      // 同期候補が 0 件だった場合のみ新しく到着した履歴候補の先頭を選択する
      const prevSelectedId =
        selectedIndex.value >= 0 ? items.value[selectedIndex.value]?.id : undefined;

      suppressPointerHover();
      optionRefs.value.clear();
      isHistorySearchPending.value = false;
      historyItems.value = fetched;

      if (prevSelectedId) {
        const nextIdx = items.value.findIndex(item => item.id === prevSelectedId);
        selectedIndex.value = nextIdx !== -1 ? nextIdx : items.value.length > 0 ? 0 : -1;
      } else {
        selectedIndex.value = items.value.length > 0 ? 0 : -1;
      }
    };

    if (debounceMs === 0) {
      void executeHistoryFetch();
    } else {
      historyDebounceTimer = setTimeout(() => {
        historyDebounceTimer = null;
        void executeHistoryFetch();
      }, debounceMs);
    }
  }
);

/**
 * 選択中オプション要素の参照を登録します。
 * @param index - 候補配列内のインデックス
 * @param el - DOM 要素またはコンポーネントインスタンス
 * @returns なし
 */
const setOptionRef = (index: number, el: unknown): void => {
  if (el instanceof HTMLElement) {
    optionRefs.value.set(index, el);
  } else {
    optionRefs.value.delete(index);
  }
};

/**
 * 成功フィードバック自動消去タイマーをキャンセルします。
 * @returns なし
 */
const clearFeedbackDismissTimer = (): void => {
  if (feedbackDismissTimer !== null) {
    clearTimeout(feedbackDismissTimer);
    feedbackDismissTimer = null;
  }
};

/**
 * ポップアップを閉じます。
 * @returns なし
 */
const closePopup = (): void => {
  clearFeedbackDismissTimer();
  window.close();
};

/**
 * 現在の動作コンテキスト（ポップアップまたは新しいタブページ）を閉じます。
 * 新しいタブモードでは対象タブ ID 指定の `chrome.tabs.remove` を優先して確実にタブを閉じます。
 * @returns 処理完了を示す Promise
 */
const closeCurrentContext = async (): Promise<void> => {
  clearFeedbackDismissTimer();
  if (isNewTabMode.value && currentTab.value?.id !== undefined) {
    try {
      await chrome.tabs.remove(currentTab.value.id);
      return;
    } catch {
      // タブが既に閉じられている場合等はフォールバックへ進む
    }
  }
  window.close();
};

/**
 * 新しいタブモード時にドキュメントタイトルを現在言語に合わせて更新します。
 * @returns なし
 */
const updateNewTabDocumentTitle = (): void => {
  if (!isNewTabMode.value || typeof document === 'undefined') return;
  document.title = tr('newTabPageTitle') || 'New Tab - Nickmark';
};

/**
 * 検索入力欄へフォーカスを移動します。
 * 既に DOM 要素が存在する場合は nextTick を待たずに同期的にフォーカスを適用します。
 * @returns フォーカス適用後の Promise
 */
const focusSearchInput = async (): Promise<void> => {
  const getInputEl = (): HTMLInputElement | null => {
    const rootEl = searchInputRef.value?.$el ?? searchInputRef.value;
    return rootEl?.tagName === 'INPUT' ? rootEl : rootEl?.querySelector?.('input') ?? null;
  };

  const tryFocus = (): boolean => {
    const inputEl = getInputEl();
    if (inputEl && typeof inputEl.focus === 'function') {
      inputEl.focus();
      return document.activeElement === inputEl;
    }
    return false;
  };

  if (tryFocus()) return;
  await nextTick();
  if (tryFocus()) return;

  // Chrome ポップアップ生成直後で初回フレーム前に focus() が効かない場合に備え、次フレームで未フォーカス時のみ補完する
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => {
      const active = document.activeElement;
      if (!active || active === document.body || active === document.documentElement) {
        tryFocus();
      }
    });
  }
};

/**
 * Favicon 画像の読み込み失敗を記録し、代替アイコンへ切り替えます。
 * @param url - 読み込みに失敗したファビコン URL
 * @returns なし
 */
const markFaviconFailed = (url?: string): void => {
  if (!url) return;
  const next = new Set(failedFavicons.value);
  next.add(url);
  failedFavicons.value = next;
};

/**
 * ページ遷移の確定直後に読み込み中表示へ切り替え、待機中・進行中の履歴検索を即座にキャンセルします。
 * @param target - 表示する遷移先ターゲット情報
 * @returns なし
 */
const startOpeningPage = (target: OpeningPageState): void => {
  clearFeedbackDismissTimer();
  feedback.value = null;
  clearHistoryDebounceTimer();
  historyRequestSeq += 1;
  isHistorySearchPending.value = false;
  suppressPointerHover();
  openingTarget.value = target;
};

/**
 * ページ遷移の読み込み中表示を解除し、通常操作可能な状態へ戻します。
 * @returns なし
 */
const clearOpeningPage = (): void => {
  openingTarget.value = null;
};

/**
 * ユーザーによる直接入力時に、進行中の自動クローズおよび過去フィードバックをクリアします。
 * @returns なし
 */
const handleUserInput = (): void => {
  if (isOpeningPage.value) return;
  suppressPointerHover();
  clearFeedbackDismissTimer();
  feedback.value = null;
};

/**
 * 表示中の Tip とは異なる別の Tip へ切り替え、検索入力欄へのフォーカスを維持します。
 * @returns フォーカス適用完了を示す Promise
 */
const cycleTip = async (): Promise<void> => {
  currentTipIndex.value = pickRandomTipIndex(POPUP_TIPS.length, currentTipIndex.value);
  await focusSearchInput();
};

/**
 * ブックマーク一覧画面（管理画面）を開きます。
 * ポップアップモードではポップアップを閉じ、新しいタブモードでは既存の一覧タブ再利用後に新しいタブを閉じます。
 * @returns 処理完了を示す Promise
 */
const openOptions = async (): Promise<void> => {
  if (isOpeningPage.value) return;
  if (chrome.runtime.openOptionsPage) {
    await chrome.runtime.openOptionsPage();
    await closeCurrentContext();
    return;
  }
  const listUrl = chrome.runtime.getURL('list.html');
  if (isNewTabMode.value && currentTab.value?.id !== undefined) {
    await chrome.tabs.update(currentTab.value.id, { url: listUrl });
    return;
  }
  await chrome.tabs.create({ url: listUrl });
  closePopup();
};

/**
 * 設定画面を開きます。
 * 新しいタブモードでは現在のタブで直接遷移し、ポップアップモードでは新規タブで開いてポップアップを閉じます。
 * @returns 処理完了を示す Promise
 */
const openPreferences = async (): Promise<void> => {
  if (isOpeningPage.value) return;
  const prefsUrl = chrome.runtime.getURL('preferences.html');
  if (isNewTabMode.value && currentTab.value?.id !== undefined) {
    await chrome.tabs.update(currentTab.value.id, { url: prefsUrl });
    return;
  }
  await chrome.tabs.create({ url: prefsUrl });
  closePopup();
};

/**
 * 候補リスト内のハイライトインデックスを指定方向へ移動し、表示領域内へ追従スクロールさせます。
 * @param delta - 移動量（+1 で下、-1 で上）
 * @returns なし
 */
const moveSelection = (delta: number): void => {
  const len = items.value.length;
  if (len === 0) return;

  suppressPointerHover();
  const current = selectedIndex.value < 0 ? 0 : selectedIndex.value;
  selectedIndex.value = (current + delta + len) % len;

  nextTick(() => {
    const el = optionRefs.value.get(selectedIndex.value);
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest' });
    }
  });
};

/**
 * 専用検索モードを解除して通常検索モード（`'all'`）へ戻し、検索入力欄へフォーカスを維持します。
 * @returns なし
 */
const resetSearchMode = (): void => {
  if (searchMode.value === 'all') return;
  suppressPointerHover();
  clearFeedbackDismissTimer();
  feedback.value = null;
  searchMode.value = 'all';
  selectedIndex.value = 0;
  void focusSearchInput();
};

/**
 * 検索モードを指定方向（`Tab`: `+1`、`Shift+Tab`: `-1`）へ切り替え、必要に応じて空入力を正規化します。
 * @param direction - 切り替え方向（`1`: 順方向、`-1`: 逆方向）
 * @returns モードが変更された場合は true
 */
const switchSearchMode = (direction: 1 | -1): boolean => {
  const nextMode = cycleSearchMode(
    searchMode.value,
    searchModeAvailability.value,
    direction
  );
  if (nextMode === searchMode.value) {
    return false;
  }

  suppressPointerHover();
  clearFeedbackDismissTimer();
  feedback.value = null;
  // 空白のみが入力されていた場合は空文字に正規化してから専用モードへ遷移する
  if (query.value !== '') {
    query.value = '';
  }
  searchMode.value = nextMode;
  selectedIndex.value = 0;
  if (listContainerRef.value) {
    listContainerRef.value.scrollTop = 0;
  }
  void focusSearchInput();
  return true;
};

/**
 * 現在ハイライトされている候補の補完文字列（`fillText`）を検索入力欄へ反映します。
 * @returns なし
 */
const applyTabCompletion = (): void => {
  const target = items.value[selectedIndex.value] ?? items.value[0];
  if (!target || !target.fillText) return;

  suppressPointerHover();
  clearFeedbackDismissTimer();
  feedback.value = null;
  query.value = target.fillText;
  focusSearchInput();
};

/**
 * キーボードまたはマウスイベントの修飾キーと設定値からタブの開き方（disposition）を判定します。
 * 新しいタブモードでは修飾キーなしの場合、`openInNewTab` 設定にかかわらず現在のタブで遷移します。
 * @param event - KeyboardEvent または MouseEvent
 * @returns タブの開き方
 */
const getDispositionFromEvent = (event: KeyboardEvent | MouseEvent): TabDisposition => {
  return resolvePopupTabDisposition(
    event,
    isNewTabMode.value ? false : openInNewTabByDefault.value,
    openInCurrentIfNewTab.value,
    isChromeNewTab(currentTab.value)
  );
};

/**
 * ポップアップ内に一時的な成功メッセージを表示し、一定時間後にメッセージのみ自動で消去します。
 * @param message - 表示する成功メッセージ
 * @returns なし
 */
const showSuccessFeedback = (message: string): void => {
  clearFeedbackDismissTimer();
  feedback.value = { severity: 'success', message };
  feedbackDismissTimer = setTimeout(() => {
    feedback.value = null;
    feedbackDismissTimer = null;
  }, 2500);
};

/**
 * コマンド文字列を共有コマンドエンジン経由で実行し、戻り値に応じてポップアップ内の表示やクローズを制御します。
 * @param commandText - 実行するコマンド文字列
 * @returns 処理完了を示す Promise
 */
const runCommandInPopup = async (commandText: string): Promise<void> => {
  const result = await executeNickmarkCommand(commandText, currentTab.value, {
    isNewTabPage: isNewTabMode.value
  });

  switch (result.outcome) {
    case 'executed_close':
      await closeCurrentContext();
      break;
    case 'executed_keep_open':
      // 新しいタブモードで :ls / :prefs / :help が現在タブ遷移を開始した場合は読み込み中表示を維持する
      if (!isOpeningPage.value) {
        await focusSearchInput();
      }
      break;
    case 'success_toast':
      clearOpeningPage();
      bookmarksSnapshot.value = await loadBookmarksData();
      query.value = '';
      showSuccessFeedback(result.message || '');
      await focusSearchInput();
      break;
    case 'info_prompt':
      clearOpeningPage();
      feedback.value = {
        severity: 'info',
        message: result.message || ''
      };
      if (result.suggestedInput !== undefined) {
        query.value = result.suggestedInput;
      }
      await focusSearchInput();
      break;
    case 'needs_confirmation':
      clearOpeningPage();
      if (result.confirmation) {
        pendingBatchConfirm.value = result.confirmation;
      }
      break;
    case 'error':
      clearOpeningPage();
      feedback.value = {
        severity: 'error',
        message: result.message || ''
      };
      await focusSearchInput();
      break;
  }
};

/**
 * 指定されたフォルダパスのブックマークを一括で開き、安全上限超過時は確認ダイアログを表示します。
 * @param folderPath - 開く対象のフォルダパス
 * @returns 処理完了を示す Promise
 */
const executeFolderBatchOpenInPopup = async (folderPath: string): Promise<void> => {
  const result = await openFolderUrls(folderPath, false, undefined);
  if (result.requiresConfirmation && result.folderPath && result.urls) {
    const maxLimit = await getMaxBatchOpenTabs();
    pendingBatchConfirm.value = {
      folderPath: result.folderPath,
      urls: result.urls,
      nicknames: result.nicknames || [],
      maxLimit
    };
    return;
  }

  if (!result.success) {
    feedback.value = {
      severity: 'error',
      message:
        result.error === 'NO_OPENABLE_URLS'
          ? t('errorBatchOpenZeroUrls', [folderPath]) ||
            `フォルダ「${folderPath}」には開く対象のURLがありません。`
          : t('errorNicknameNotFound', [folderPath]) ||
            `フォルダ「${folderPath}」が見つかりませんでした。`
    };
  }

  await focusSearchInput();
};

/**
 * 一時 `textarea` と `document.execCommand('copy')` を用いたフォールバックコピーを実行します。
 * `onCopy` を指定すると `copy` イベント経由で複数 MIME タイプ（`text/html` 等）を書き込めます。
 * @param plainText - 選択用テキストエリアに設定するプレーンテキスト
 * @param onCopy - 任意指定の `copy` イベントハンドラ
 * @returns コピーに成功した場合は true、失敗した場合は false
 */
const execCommandCopyFallback = (
  plainText: string,
  onCopy?: (event: ClipboardEvent) => void
): boolean => {
  let textarea: HTMLTextAreaElement | null = null;
  try {
    textarea = document.createElement('textarea');
    textarea.value = plainText;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '0';
    textarea.style.left = '0';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    if (onCopy) {
      document.addEventListener('copy', onCopy, true);
    }
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    if (onCopy) {
      document.removeEventListener('copy', onCopy, true);
    }
    textarea?.remove();
  }
};

/**
 * ポップアップ自身のドキュメントフォーカスと User Activation を用いてプレーンテキストをクリップボードへ書き込みます。
 * `navigator.clipboard.writeText` を優先し、失敗時は一時 `textarea` と `document.execCommand('copy')` へフォールバックします。
 * @param text - クリップボードへコピーする文字列
 * @returns コピーに成功した場合は true、失敗した場合は false
 */
const copyTextInPopup = async (text: string): Promise<boolean> => {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Clipboard API が利用不可または拒否された場合は execCommand フォールバックへ進む
    }
  }

  return execCommandCopyFallback(text);
};

/**
 * ポップアップ自身のドキュメントフォーカスと User Activation を用いて `text/html` と `text/plain` の両方を同時にクリップボードへ書き込みます。
 * `navigator.clipboard.write`（`ClipboardItem`）を優先し、失敗時は `copy` イベントの `clipboardData.setData` を用いた
 * `document.execCommand('copy')` フォールバックで両 MIME タイプを書き込みます。
 * @param html - `text/html` として書き込む HTML 文字列
 * @param plain - `text/plain` として書き込むプレーンテキスト文字列
 * @returns コピーに成功した場合は true、失敗した場合は false
 */
const copyMultiMimeInPopup = async (html: string, plain: string): Promise<boolean> => {
  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard?.write &&
    typeof ClipboardItem !== 'undefined'
  ) {
    try {
      const clipboardItem = new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([plain], { type: 'text/plain' })
      });
      await navigator.clipboard.write([clipboardItem]);
      return true;
    } catch {
      // ClipboardItem が利用不可または拒否された場合は copy イベント経由の execCommand フォールバックへ進む
    }
  }

  return execCommandCopyFallback(plain, (event: ClipboardEvent) => {
    event.preventDefault();
    if (event.clipboardData) {
      event.clipboardData.setData('text/html', html);
      event.clipboardData.setData('text/plain', plain);
    }
  });
};

/**
 * クリップボードコピー系プリセット（`mdlink` / `htmllink`）をポップアップ内で直接実行します。
 * 通常ページでは対象タブ上部に完了トーストを表示してポップアップを閉じ、
 * スクリプト注入不可ページ等ではポップアップ内フィードバックで完了を通知します。
 * @param item - 実行対象のパレット候補アイテム
 * @param mode - 実行するコピー種別（`'mdlink'` または `'htmllink'`）
 * @returns 処理完了を示す Promise
 */
const executeClipboardPresetInPopup = async (
  item: PaletteItem,
  mode: 'mdlink' | 'htmllink'
): Promise<void> => {
  const tab = currentTab.value;
  const tabUrl = tab?.url;
  if (!tabUrl) {
    feedback.value = {
      severity: 'error',
      message:
        t('popupNoOpenableTabUrl') ||
        '現在のタブから登録可能な URL を取得できませんでした。'
    };
    return;
  }

  // ポップアップにフォーカスと User Activation が残っている間にクリップボード書き込みを実行する
  const formattedLink =
    mode === 'htmllink'
      ? formatHtmlLink(tab.title, tabUrl)
      : formatMarkdownLink(tab.title, tabUrl);
  const copied =
    mode === 'htmllink'
      ? await copyMultiMimeInPopup(formattedLink, formattedLink)
      : await copyTextInPopup(formattedLink);

  if (!copied) {
    feedback.value = {
      severity: 'error',
      message:
        t('errorMdlinkCopyFailed') || 'クリップボードへのコピーに失敗しました。'
    };
    return;
  }

  await updateScore(
    item.executeValue,
    item.matchTarget?.templateUrl,
    item.matchTarget?.nickname
  );

  const copiedMsg =
    t('presetMdlinkCopiedToast', [formattedLink]) || `Copied: ${formattedLink}`;
  const toastElementId =
    mode === 'htmllink' ? 'nickmark-htmllink-toast' : 'nickmark-mdlink-toast';

  if (tab.id !== undefined && !isRestrictedTabUrl(tabUrl)) {
    const toastShown = await showInPageToastOnly(
      tab.id,
      copiedMsg,
      2200,
      toastElementId
    );
    if (toastShown) {
      closePopup();
      return;
    }
  }

  // 特殊ページ等でページ内トーストを注入できない場合はポップアップ内で完了を通知する
  query.value = '';
  showSuccessFeedback(copiedMsg);
  await focusSearchInput();
};

/**
 * 指定された候補アイテムを実行します（URL 遷移、ブックマークレット、フォルダ一括オープン、補完またはコマンド）。
 * @param item - 実行対象の候補アイテム
 * @param disposition - 通常 URL 遷移時のタブの開き方
 * @param allowSwitchToExistingTab - 修飾キーなしの通常起動として既存タブへの移動を許可するか（既定: false）
 * @returns 処理完了を示す Promise
 */
const executeItem = async (
  item: PaletteItem,
  disposition: TabDisposition,
  allowSwitchToExistingTab: boolean = false
): Promise<void> => {
  if (isExecuting.value || isOpeningPage.value) return;
  clearFeedbackDismissTimer();
  feedback.value = null;
  isExecuting.value = true;

  const nextOpening = resolveOpeningPageStateForItem(item, disposition, {
    translate: tr,
    locale: getCurrentLocale()
  });
  if (nextOpening) {
    startOpeningPage(nextOpening);
  }

  try {
    if (item.kind === 'completion') {
      // `:rm` の複数 URL 警告など確定不能な案内行はコマンド実行に流してメッセージを表示する
      if (item.id.startsWith('cmd:rm:multi:')) {
        await runCommandInPopup(item.executeValue);
      } else {
        query.value = item.fillText;
        await focusSearchInput();
      }
      return;
    }

    const navigationOptions: NavigateUrlOptions = {
      switchToExistingTab: allowSwitchToExistingTab && switchToExistingTab.value,
      currentWindowId: currentTab.value?.windowId
    };

    if (item.kind === 'bookmark') {
      const switchedToExistingTab = await navigateWithDisposition(
        item.executeValue,
        disposition,
        currentTab.value?.id,
        item.matchTarget?.templateUrl,
        item.matchTarget?.nickname,
        navigationOptions
      );
      if (
        isOpeningPage.value &&
        !shouldKeepOpeningStateAfterNavigation({
          isNewTabMode: isNewTabMode.value,
          disposition,
          switchedToExistingTab
        })
      ) {
        clearOpeningPage();
      }
      if (isNewTabMode.value) {
        if (switchedToExistingTab) {
          await closeCurrentContext();
        } else if (disposition === 'newBackgroundTab') {
          await focusSearchInput();
        }
      } else if (disposition === 'newBackgroundTab') {
        await focusSearchInput();
      } else {
        closePopup();
      }
      return;
    }

    if (item.kind === 'tab') {
      if (typeof item.tabId !== 'number') {
        clearOpeningPage();
        feedback.value = {
          severity: 'error',
          message:
            tr('errorSwitchOpenTabFailed') ||
            'タブの切り替えに失敗しました。タブがすでに閉じられている可能性があります。'
        };
        await focusSearchInput();
        return;
      }

      try {
        await activateTabById(item.tabId, item.windowId, currentTab.value?.windowId);
        await closeCurrentContext();
      } catch (err: unknown) {
        console.warn('開いているタブへの切り替えに失敗しました:', err);
        clearOpeningPage();
        // すでに閉じられたタブをスナップショットから除外して候補一覧を最新化する
        openTabsSnapshot.value = openTabsSnapshot.value.filter(tab => tab.id !== item.tabId);
        feedback.value = {
          severity: 'error',
          message:
            tr('errorSwitchOpenTabFailed') ||
            'タブの切り替えに失敗しました。タブがすでに閉じられている可能性があります。'
        };
        await focusSearchInput();
      }
      return;
    }

    if (item.kind === 'history' || item.kind === 'direct_url') {
      const switchedToExistingTab = await openUrlWithDisposition(
        item.executeValue,
        disposition,
        currentTab.value?.id,
        navigationOptions
      );
      if (
        isOpeningPage.value &&
        !shouldKeepOpeningStateAfterNavigation({
          isNewTabMode: isNewTabMode.value,
          disposition,
          switchedToExistingTab
        })
      ) {
        clearOpeningPage();
      }
      if (isNewTabMode.value) {
        if (switchedToExistingTab) {
          await closeCurrentContext();
        } else if (disposition === 'newBackgroundTab') {
          await focusSearchInput();
        }
      } else if (disposition === 'newBackgroundTab') {
        await focusSearchInput();
      } else {
        closePopup();
      }
      return;
    }

    if (item.kind === 'web_search') {
      try {
        await executeDefaultSearch(item.executeValue, disposition, currentTab.value?.id);
        if (
          isOpeningPage.value &&
          !shouldKeepOpeningStateAfterNavigation({
            isNewTabMode: isNewTabMode.value,
            disposition,
            switchedToExistingTab: false
          })
        ) {
          clearOpeningPage();
        }
        if (isNewTabMode.value) {
          if (disposition === 'newBackgroundTab') {
            await focusSearchInput();
          }
        } else if (disposition === 'newBackgroundTab') {
          await focusSearchInput();
        } else {
          closePopup();
        }
      } catch (err: unknown) {
        console.warn('デフォルト検索エンジンでの検索に失敗しました:', err);
        clearOpeningPage();
        feedback.value = {
          severity: 'error',
          message:
            tr('errorDefaultSearchFailed') ||
            'デフォルトの検索エンジンでの検索に失敗しました。'
        };
        await focusSearchInput();
      }
      return;
    }

    if (item.kind === 'bookmarklet') {
      if (isNewTabMode.value) {
        feedback.value = {
          severity: 'error',
          message:
            tr('newTabBookmarkletNotSupported') ||
            '新しいタブページ上ではブックマークレットを実行できません。対象ページ上でポップアップから実行してください。'
        };
        await focusSearchInput();
        return;
      }

      if (isPresetMdlinkUrl(item.executeValue)) {
        await executeClipboardPresetInPopup(item, 'mdlink');
        return;
      }
      if (isPresetHtmllinkUrl(item.executeValue)) {
        await executeClipboardPresetInPopup(item, 'htmllink');
        return;
      }

      const tabId = currentTab.value?.id;
      if (tabId === undefined) {
        feedback.value = {
          severity: 'error',
          message:
            t('errorBookmarkletRestrictedPage') ||
            'このページ（ブラウザ内部ページやストア等）ではブックマークレットを実行できません。'
        };
        return;
      }

      const messagePayload: RuntimeMessage = {
        action: 'EXECUTE_BOOKMARKLET',
        payload: {
          tabId,
          tabUrl: currentTab.value?.url,
          bookmarkletUrl: item.executeValue,
          matchedTemplateUrl: item.matchTarget?.templateUrl,
          matchedNickname: item.matchTarget?.nickname
        }
      };

      const res = (await chrome.runtime.sendMessage(messagePayload)) as BookmarkletExecutionResult;
      if (res && res.success) {
        closePopup();
      } else {
        feedback.value = {
          severity: 'error',
          message:
            res?.errorMessage ||
            t('errorBookmarkletExecutionFailed', ['']) ||
            'ブックマークレットの実行中にエラーが発生しました。'
        };
      }
      return;
    }

    if (item.kind === 'folder' && item.folderPath) {
      await executeFolderBatchOpenInPopup(item.folderPath);
      return;
    }

    if (item.kind === 'command') {
      await runCommandInPopup(item.executeValue);
    }
  } catch (err: unknown) {
    console.error('コマンドパレット実行エラー:', err);
    clearOpeningPage();
    feedback.value = {
      severity: 'error',
      message: err instanceof Error ? err.message : String(err)
    };
    await focusSearchInput();
  } finally {
    isExecuting.value = false;
  }
};

/**
 * Enter キー押下時に選択中の候補（またはコマンド文字列）を実行します。
 * @param event - キーボードイベント
 * @returns 処理完了を示す Promise
 */
const executeSelectedOrQuery = async (event: KeyboardEvent): Promise<void> => {
  if (isExecuting.value || isOpeningPage.value) return;
  const target = items.value[selectedIndex.value] ?? items.value[0];
  if (target) {
    await executeItem(target, getDispositionFromEvent(event), !hasTabModifierKey(event));
    return;
  }

  // 候補が存在しない場合の安全処理（閉じずにフィードバックを表示）
  const trimmed = query.value.trim();
  if (!trimmed) return;

  if (searchMode.value === 'all' && isCommandPrefixQuery(trimmed)) {
    isExecuting.value = true;
    const nextOpening = resolveOpeningPageStateForCommand(trimmed, undefined, {
      translate: tr,
      locale: getCurrentLocale()
    });
    if (nextOpening) {
      startOpeningPage(nextOpening);
    }
    try {
      await runCommandInPopup(trimmed);
    } catch (err: unknown) {
      console.error('コマンド実行エラー:', err);
      clearOpeningPage();
      feedback.value = {
        severity: 'error',
        message: err instanceof Error ? err.message : String(err)
      };
      await focusSearchInput();
    } finally {
      isExecuting.value = false;
    }
  } else {
    feedback.value = {
      severity: 'warn',
      message: t('popupNoMatches') || '一致する候補が見つかりませんでした。'
    };
  }
};

/**
 * 候補行クリック時のハンドラです。修飾キーに応じて開き方を切り替えて実行します。
 * @param event - マウスイベント
 * @param item - クリックされた候補アイテム
 * @returns 処理完了を示す Promise
 */
const handleItemClick = async (event: MouseEvent, item: PaletteItem): Promise<void> => {
  await executeItem(item, getDispositionFromEvent(event), !hasTabModifierKey(event));
};

/**
 * 大量タブオープン確認ダイアログで「すべて開く」が選択された場合の処理を実行します。
 * @returns 処理完了を示す Promise
 */
const confirmBatchOpen = async (): Promise<void> => {
  if (!pendingBatchConfirm.value || isExecuting.value) return;
  isExecuting.value = true;

  try {
    const folderPath = pendingBatchConfirm.value.folderPath;
    pendingBatchConfirm.value = null;
    await openFolderUrls(folderPath, true, undefined);
    await focusSearchInput();
  } catch (err: unknown) {
    feedback.value = {
      severity: 'error',
      message: err instanceof Error ? err.message : String(err)
    };
  } finally {
    isExecuting.value = false;
  }
};

/**
 * 大量タブオープン確認をキャンセルし、検索入力へ戻ります。
 * @returns 処理完了を示す Promise
 */
const cancelBatchOpen = async (): Promise<void> => {
  pendingBatchConfirm.value = null;
  await focusSearchInput();
};

/**
 * 検索入力欄上のキー操作（IME ガード、候補移動、空入力時の Tab/Shift+Tab モード切替、Tab 補完、空入力時の Backspace モード解除、Enter 実行）を処理します。
 * @param event - キーボードイベント
 * @returns なし
 */
const handleInputKeyDown = (event: KeyboardEvent): void => {
  // 日本語 IME 変換確定中の Enter による誤実行を防止する
  if (event.isComposing || event.keyCode === 229) return;

  if (isOpeningPage.value) {
    if (event.key !== 'Escape') {
      event.preventDefault();
    }
    return;
  }

  if (event.key === 'ArrowDown' || (event.ctrlKey && !event.metaKey && !event.altKey && (event.key === 'n' || event.key === 'N'))) {
    event.preventDefault();
    moveSelection(1);
    return;
  }

  if (event.key === 'ArrowUp' || (event.ctrlKey && !event.metaKey && !event.altKey && (event.key === 'p' || event.key === 'P'))) {
    event.preventDefault();
    moveSelection(-1);
    return;
  }

  if (event.key === 'Tab') {
    event.preventDefault();
    if (!event.ctrlKey && !event.metaKey && !event.altKey) {
      if (canCycleSearchModeForQuery(query.value)) {
        switchSearchMode(event.shiftKey ? -1 : 1);
      } else if (searchMode.value === 'all' && !event.shiftKey) {
        applyTabCompletion();
      }
    }
    return;
  }

  if (
    event.key === 'Backspace' &&
    searchMode.value !== 'all' &&
    query.value === '' &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey
  ) {
    event.preventDefault();
    resetSearchMode();
    return;
  }

  if (event.key === 'Enter') {
    event.preventDefault();
    void executeSelectedOrQuery(event);
  }
};

/**
 * 読み込み中表示中に Escape キーが押された際の処理を実行します。
 * ポップアップモードではポップアップを閉じ、新しいタブモードでは読み込み中表示を解除して検索欄へフォーカスを戻します。
 * @param event - キーボードイベント
 * @returns なし
 */
const handleOpeningEscape = (event: KeyboardEvent): void => {
  if (!isOpeningPage.value || event.defaultPrevented) return;
  if (event.isComposing || event.keyCode === 229) return;
  if (event.key !== 'Escape') return;

  event.preventDefault();
  if (isNewTabMode.value) {
    clearOpeningPage();
    void focusSearchInput();
  } else {
    closePopup();
  }
};

/**
 * ポップアップ全体のグローバルキー操作（Esc によるモード解除・クローズ、確認ダイアログ上の Enter/Esc）を処理します。
 * @param event - キーボードイベント
 * @returns なし
 */
const handleGlobalKeyDown = (event: KeyboardEvent): void => {
  if (event.isComposing || event.keyCode === 229) return;

  if (isOpeningPage.value) {
    handleOpeningEscape(event);
    return;
  }

  if (pendingBatchConfirm.value) {
    if (event.key === 'Escape') {
      event.preventDefault();
      void cancelBatchOpen();
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      void confirmBatchOpen();
    }
    return;
  }

  if (event.key === 'Escape') {
    event.preventDefault();
    if (searchMode.value !== 'all') {
      clearFeedbackDismissTimer();
      feedback.value = null;
      searchMode.value = 'all';
      if (isNewTabMode.value) {
        query.value = '';
        selectedIndex.value = 0;
      }
      void focusSearchInput();
      return;
    }
    if (isNewTabMode.value) {
      clearFeedbackDismissTimer();
      feedback.value = null;
      query.value = '';
      selectedIndex.value = 0;
      void focusSearchInput();
      return;
    }
    closePopup();
  }
};

/**
 * ストレージ変更イベントに応じて言語設定、有効化プリセット、別タブ開き方設定、テーマカラーをリアクティブに同期します。
 * @param changes - 変更されたストレージキーの辞書
 * @param area - 変更が発生したストレージ領域
 * @returns 処理完了を示す Promise
 */
const handlePopupStorageChanged = async (
  changes: { [key: string]: chrome.storage.StorageChange },
  area: string
): Promise<void> => {
  if (area === 'local' && changes.language) {
    await initI18n(changes.language.newValue ?? null);
    i18nReady.value = true;
    i18nVersion.value += 1;
    updateNewTabDocumentTitle();
  }
  if (
    isNewTabMode.value &&
    !isOpeningPage.value &&
    (changes.bookmarks ||
      changes.isSyncEnabled ||
      Object.keys(changes).some(k => k.startsWith(SYNC_KEY_PREFIX)))
  ) {
    try {
      bookmarksSnapshot.value = await loadBookmarksData(true);
    } catch (err: unknown) {
      console.warn('ブックマークデータの再読み込みに失敗しました:', err);
    }
  }
  if (changes[ENABLED_PRESETS_STORAGE_KEY] || changes.isSyncEnabled) {
    enabledPresetIds.value = await getEnabledPresetIds(true);
  }
  if (changes[OPEN_IN_NEW_TAB_STORAGE_KEY] || changes.isSyncEnabled) {
    openInNewTabByDefault.value = await getOpenInNewTab(true);
  }
  if (changes[OPEN_IN_CURRENT_IF_NEW_TAB_STORAGE_KEY] || changes.isSyncEnabled) {
    openInCurrentIfNewTab.value = await getOpenInCurrentIfNewTab(true);
  }
  if (changes[SWITCH_TO_EXISTING_TAB_STORAGE_KEY] || changes.isSyncEnabled) {
    switchToExistingTab.value = await getSwitchToExistingTab(true);
  }
  if (changes[OPEN_TAB_SEARCH_ENABLED_STORAGE_KEY] || changes.isSyncEnabled) {
    openTabSearchEnabled.value = await getOpenTabSearchEnabled(true);
  }
  if (changes[DEFAULT_SEARCH_FALLBACK_ENABLED_STORAGE_KEY] || changes.isSyncEnabled) {
    defaultSearchFallbackEnabled.value = await getDefaultSearchFallbackEnabled(true);
  }
  if (area === 'local' && changes.historySearchEnabled) {
    const enabled = !!changes.historySearchEnabled.newValue;
    isHistorySearchActive.value = enabled ? await hasHistoryPermission() : false;
  }
  if (changes[THEME_COLOR_STORAGE_KEY] || changes.isSyncEnabled) {
    const nextThemeColor = await getThemeColor(true);
    applyThemeColor(nextThemeColor);
  }
};

/**
 * 全ウィンドウの開いているタブ一覧スナップショットを再取得します。
 * 新しいタブページを長時間開いたまま別タブから戻った際にも最新状態を反映するために使用します。
 * @returns 再取得完了を示す Promise
 */
const refreshOpenTabsSnapshot = async (): Promise<void> => {
  try {
    openTabsSnapshot.value = await chrome.tabs.query({});
  } catch (err: unknown) {
    console.warn('開いているタブ一覧の再取得に失敗しました:', err);
  }
};

/**
 * 新しいタブページへフォーカスや表示が戻った際、タブ一覧を更新し、未フォーカス状態であれば検索欄へフォーカスを戻します。
 * @returns なし
 */
const handleNewTabWindowFocus = (): void => {
  if (!isNewTabMode.value || isOpeningPage.value) return;
  void refreshOpenTabsSnapshot();
  if (!pendingBatchConfirm.value) {
    const active = document.activeElement;
    if (!active || active === document.body || active === document.documentElement) {
      void focusSearchInput();
    }
  }
};

/**
 * 新しいタブページの可視状態が復帰した際、開いているタブ一覧を最新化します。
 * @returns なし
 */
const handleNewTabVisibilityChange = (): void => {
  if (!isNewTabMode.value || isOpeningPage.value || document.visibilityState !== 'visible') return;
  void refreshOpenTabsSnapshot();
};

/**
 * 初期化処理: 即時入力フォーカスを行ったうえで、ストレージデータ・アクティブタブ情報・多言語設定を
 * 最小限の IPC で並列読み込みして反映します。
 * @returns 初期化完了を示す Promise
 */
onMounted(async (): Promise<void> => {
  if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener(handlePopupStorageChanged);
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', handleOpeningEscape);
  }
  if (isNewTabMode.value && typeof window !== 'undefined' && typeof document !== 'undefined') {
    window.addEventListener('focus', handleNewTabWindowFocus);
    document.addEventListener('visibilitychange', handleNewTabVisibilityChange);
  }

  // 非同期データの到着を待たず、起動直後に検索欄へフォーカスを適用する
  void focusSearchInput();

  // ストレージ＋i18n 初期化とアクティブタブ取得を互いにブロックせず独立して並列実行する
  const initStorageAndI18n = async (): Promise<void> => {
    try {
      const initial = await loadPopupInitialData();
      bookmarksSnapshot.value = initial.bookmarks;
      if (initial.bookmarksError) {
        console.warn('ブックマークデータの読み込みに失敗しました:', initial.bookmarksError);
      }
      enabledPresetIds.value = initial.enabledPresetIds;
      openInNewTabByDefault.value = initial.openInNewTab;
      openInCurrentIfNewTab.value = initial.openInCurrentIfNewTab;
      switchToExistingTab.value = initial.switchToExistingTab;
      openTabSearchEnabled.value = initial.openTabSearchEnabled;
      defaultSearchFallbackEnabled.value = initial.defaultSearchFallbackEnabled;
      applyThemeColor(initial.themeColor);

      // 取得済みの言語設定と同期キャッシュを突き合わせ、必要な場合のみ辞書読込と再描画を行う
      // 履歴検索が OFF の場合は permissions.contains の呼び出し自体を省く
      const [i18nUpdatedResult, historyPermissionResult] = await Promise.allSettled([
        initI18n(initial.language ?? null),
        initial.historySearchEnabled ? hasHistoryPermission() : Promise.resolve(false)
      ]);

      i18nReady.value = true;
      if (i18nUpdatedResult.status === 'fulfilled' && i18nUpdatedResult.value) {
        i18nVersion.value += 1;
      }
      updateNewTabDocumentTitle();

      isHistorySearchActive.value =
        historyPermissionResult.status === 'fulfilled' && historyPermissionResult.value;
    } catch (err: unknown) {
      console.warn('初期ストレージデータの読み込みに失敗しました:', err);
      await initI18n().catch(() => false);
      i18nReady.value = true;
      i18nVersion.value += 1;
      updateNewTabDocumentTitle();
    }
  };

  const initTabs = async (): Promise<void> => {
    const resolveCurrentTab = async (): Promise<chrome.tabs.Tab | undefined> => {
      if (isNewTabMode.value && typeof chrome.tabs?.getCurrent === 'function') {
        const ownTab = await chrome.tabs.getCurrent();
        if (ownTab) return ownTab;
      }
      const activeTabs = await chrome.tabs.query({ active: true, currentWindow: true });
      return activeTabs[0];
    };

    const [activeResult, allResult] = await Promise.allSettled([
      resolveCurrentTab(),
      chrome.tabs.query({})
    ]);

    if (activeResult.status === 'fulfilled' && activeResult.value) {
      currentTab.value = activeResult.value;
    } else if (activeResult.status === 'rejected') {
      console.warn('アクティブタブ情報の取得に失敗しました:', activeResult.reason);
    }

    if (allResult.status === 'fulfilled') {
      openTabsSnapshot.value = allResult.value;
    } else {
      console.warn('開いているタブ一覧の取得に失敗しました:', allResult.reason);
    }
  };

  await Promise.all([initStorageAndI18n(), initTabs()]);
});

onUnmounted(() => {
  if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
    chrome.storage.onChanged.removeListener(handlePopupStorageChanged);
  }
  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', handleOpeningEscape);
  }
  if (isNewTabMode.value && typeof window !== 'undefined' && typeof document !== 'undefined') {
    window.removeEventListener('focus', handleNewTabWindowFocus);
    document.removeEventListener('visibilitychange', handleNewTabVisibilityChange);
  }
  clearFeedbackDismissTimer();
  clearHistoryDebounceTimer();
});
</script>

<style scoped>
.palette-root {
  display: contents;
}

.palette-root.is-newtab-mode {
  min-height: 100vh;
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: clamp(56px, 16vh, 148px) 1rem 2rem;
  box-sizing: border-box;
  background-color: var(--p-page-background);
  color: var(--p-text-color);
}

.newtab-brand-header {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  margin-bottom: 1.25rem;
  user-select: none;
}

.newtab-brand-icon {
  width: 28px;
  height: 28px;
  border-radius: 6px;
}

.newtab-brand-name {
  font-size: 1.25rem;
  font-weight: 700;
  letter-spacing: 0.01em;
  color: var(--p-text-color);
}

.palette-container {
  width: 600px;
  min-height: 120px;
  background-color: var(--p-content-background);
  color: var(--p-text-color);
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
}

.palette-container.is-newtab-card {
  width: min(640px, 100%);
  min-height: auto;
  border-radius: 12px;
  border: 1px solid var(--p-content-border-color);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.08);
  overflow: hidden;
}

.palette-container.is-newtab-card .palette-list {
  max-height: min(56vh, 480px);
}

.palette-search-bar {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.65rem 0.75rem;
  border-bottom: 1px solid var(--p-content-border-color);
  background-color: var(--p-content-background);
}

.search-leading-icon {
  width: 1rem;
  height: 1rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 1rem;
  color: var(--p-primary-color, #10b981);
  flex-shrink: 0;
  margin-left: 0.25rem;
}

.palette-input {
  flex: 1;
  min-width: 0;
  border: none;
  background: transparent;
  box-shadow: none;
  color: var(--p-text-color);
  font-size: 0.95rem;
  padding: 0.35rem 0.25rem;
}

.palette-input::placeholder {
  color: var(--p-text-muted-color);
  opacity: 1;
}

.palette-input:focus {
  outline: none;
  box-shadow: none;
}

.palette-input.is-opening {
  color: var(--p-text-muted-color);
  cursor: default;
}

.palette-opening {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 1rem 0.9rem;
  min-height: 68px;
  box-sizing: border-box;
  background-color: var(--p-content-background);
  color: var(--p-text-color);
}

.opening-spinner {
  font-size: 1.15rem;
  color: var(--p-primary-color, #10b981);
  flex-shrink: 0;
}

.opening-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}

.opening-status-text {
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--p-text-color);
}

.opening-target-title {
  font-size: 0.82rem;
  color: var(--p-text-color);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.opening-target-subtitle {
  font-size: 0.76rem;
  color: var(--p-text-muted-color);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.palette-header-actions {
  display: flex;
  align-items: center;
  gap: 0.15rem;
  flex-shrink: 0;
  opacity: 0.75;
  transition: opacity 0.15s ease;
}

.palette-header-actions:hover {
  opacity: 1;
}

.palette-feedback {
  padding: 0.5rem 0.75rem;
  border-bottom: 1px solid var(--p-content-border-color);
}

.batch-confirm-box {
  padding: 1rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  background-color: var(--p-content-background);
}

.batch-confirm-header {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.batch-confirm-icon {
  color: var(--p-amber-500, #f59e0b);
  font-size: 1.1rem;
}

.batch-confirm-title {
  font-size: 0.95rem;
  font-weight: 600;
  color: var(--p-text-color);
}

.batch-confirm-message {
  margin: 0;
  font-size: 0.85rem;
  line-height: 1.5;
  color: var(--p-text-muted-color);
}

.batch-confirm-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
}

.palette-list {
  max-height: 440px;
  overflow-y: auto;
  padding: 0.35rem;
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.palette-empty {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.85rem 0.75rem;
  color: var(--p-text-muted-color);
  font-size: 0.85rem;
}

.palette-section-header {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.45rem 0.65rem 0.25rem;
  margin-top: 0.25rem;
  border-top: 1px solid var(--p-content-border-color);
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--p-text-muted-color);
  user-select: none;
}

.palette-section-header:first-child {
  margin-top: 0;
  border-top: none;
}

.section-header-icon {
  font-size: 0.75rem;
  color: var(--p-text-muted-color);
}

.palette-item {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.5rem 0.65rem;
  border-radius: 6px;
  cursor: pointer;
  transition: background-color 0.1s ease;
}

.palette-list.is-pointer-active .palette-item:hover:not(.is-selected) {
  background-color: var(--p-content-hover-background);
}

.palette-item.is-selected {
  background-color: var(--p-highlight-background);
  color: var(--p-highlight-color);
}

.item-icon-wrap {
  width: 22px;
  height: 22px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.item-favicon {
  width: 16px;
  height: 16px;
  border-radius: 2px;
}

.item-emoji {
  font-size: 1rem;
  line-height: 1;
}

.item-icon {
  font-size: 0.95rem;
  color: var(--p-text-muted-color);
}

.item-icon-code {
  color: var(--p-amber-500, #f59e0b);
}

.item-icon-cmd {
  color: var(--p-primary-color, #10b981);
}

.item-icon-tab,
.item-icon-history {
  color: var(--p-text-muted-color);
}

.item-icon-search,
.item-icon-direct-url {
  color: var(--p-primary-color, #10b981);
}

.item-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.item-top-row {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  min-width: 0;
}

.item-badge {
  font-size: 0.72rem;
  font-weight: 600;
  padding: 0.1rem 0.4rem;
  border-radius: 4px;
  background-color: color-mix(in srgb, var(--p-primary-color) 16%, transparent);
  color: var(--p-primary-color);
  flex-shrink: 0;
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.item-title {
  font-size: 0.88rem;
  font-weight: 500;
  color: var(--p-text-color);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.item-pin-icon {
  font-size: 0.72rem;
  color: var(--p-primary-color, #10b981);
  flex-shrink: 0;
}

.item-type-tag {
  font-size: 0.7rem;
  padding: 0.05rem 0.35rem;
  border-radius: 4px;
  background-color: var(--p-content-hover-background);
  color: var(--p-text-muted-color);
  border: 1px solid var(--p-content-border-color);
  flex-shrink: 0;
}

.item-subtitle {
  font-size: 0.76rem;
  color: var(--p-text-muted-color);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.palette-tips {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.7rem 0.9rem;
  color: var(--p-text-muted-color);
  cursor: pointer;
  user-select: none;
  transition: background-color 0.15s ease;
  box-sizing: border-box;
  min-width: 0;
}

.palette-tips:hover {
  background-color: var(--p-content-hover-background);
}

.tips-leading-icon {
  font-size: 0.95rem;
  color: var(--p-primary-color, #10b981);
  flex-shrink: 0;
}

.tips-content {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: baseline;
  gap: 0.45rem;
  font-size: 0.8rem;
  line-height: 1.45;
}

.tips-badge {
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.03em;
  padding: 0.08rem 0.38rem;
  border-radius: 4px;
  background-color: color-mix(in srgb, var(--p-primary-color, #10b981) 14%, transparent);
  color: var(--p-primary-color, #10b981);
  flex-shrink: 0;
}

.tips-text {
  color: var(--p-text-muted-color);
  word-break: break-word;
}

.tips-next-icon {
  font-size: 0.8rem;
  color: var(--p-text-muted-color);
  opacity: 0.45;
  flex-shrink: 0;
  transition: opacity 0.15s ease;
}

.palette-tips:hover .tips-next-icon {
  opacity: 0.9;
}
</style>
