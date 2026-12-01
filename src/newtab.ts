/**
 * 新しいタブ検索ページ（newtab.html）のエントリーポイント
 */
import Popup from './Popup.vue';
import { mountNickmarkPopupApp } from './shared/popupBootstrap';

mountNickmarkPopupApp(Popup, { mode: 'newtab' });
