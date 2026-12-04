import { t } from '../i18n';
import { PaletteItem, PopupSearchMode } from './types';
import {
  formatUrlForDisplay,
  getFaviconUrl,
  isCommandPrefixQuery,
  stripZeroWidthChars
} from './url';

/**
 * URL 直接オープン候補アイテムの固定 ID
 */
export const DIRECT_URL_ITEM_ID = 'direct-url:open';

/**
 * URL 直接オープン候補の生成判定に必要なコンテキストパラメータ
 */
export interface DirectUrlSuggestionParams {
  /** 現在の検索モード */
  searchMode: PopupSearchMode;
  /** フォルダ一括オープンの確認ダイアログが表示中か */
  hasPendingBatchConfirm: boolean;
  /** 検索入力欄の現在値 */
  rawQuery: string;
}

/**
 * DNS ドメインの単一ラベル（英数字・ハイフン、先頭末尾ハイフン不可、1〜63 文字）検証用正規表現
 */
const DOMAIN_LABEL_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/;

/**
 * 一般ドメインの TLD（最終ラベル：2 文字以上の英字または Punycode `xn--...`）検証用正規表現
 */
const DOMAIN_TLD_REGEX = /^(?:[a-zA-Z]{2,}|xn--[a-zA-Z0-9-]{2,})$/;

/**
 * IPv4 アドレスの 4 オクテット構造検証用正規表現
 */
const IPV4_REGEX = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

/**
 * ブラケット付き IPv6 リテラルおよび任意ポート部の構造検証用正規表現
 */
const BRACKETED_IPV6_AUTHORITY_REGEX = /^\[([^\]]+)\](?::(\d+))?$/;

/**
 * ポート番号文字列が 1〜65535 の有効な整数（先頭ゼロ不可）であるかを判定します。
 * @param portStr - 検証対象のポート番号文字列
 * @returns 有効なポート番号であれば true、それ以外は false
 */
function isValidPortString(portStr: string): boolean {
  if (!/^[1-9]\d{0,4}$/.test(portStr)) return false;
  const port = Number(portStr);
  return Number.isInteger(port) && port >= 1 && port <= 65535;
}

/**
 * 指定されたホスト文字列が有効な IPv4 アドレス（各オクテット 0〜255、先頭ゼロの曖昧表記不可）であるかを判定します。
 * @param host - 検証対象のホスト文字列
 * @returns 有効な IPv4 アドレスであれば true、それ以外は false
 */
function isValidIpv4Host(host: string): boolean {
  const match = IPV4_REGEX.exec(host);
  if (!match) return false;
  for (let i = 1; i <= 4; i++) {
    const octetStr = match[i];
    const value = Number(octetStr);
    if (!Number.isInteger(value) || value < 0 || value > 255) {
      return false;
    }
    // 8 進数解釈や曖昧な先頭ゼロ表記（例: 010.0.0.1）を除外する
    if (String(value) !== octetStr) {
      return false;
    }
  }
  return true;
}

/**
 * 指定されたホスト文字列がスキーム省略時に許可する一般ドメイン（`<label>.<tld>`）であるかを判定します。
 * 誤判定防止のため TLD は 2 文字以上の英字または Punycode とし、不正ラベルや連続ドット・末尾ドットを除外します。
 * @param host - 検証対象のホスト文字列
 * @returns 有効な一般ドメインであれば true、それ以外は false
 */
function isValidBareDomainHost(host: string): boolean {
  if (!host || host.length > 253) return false;
  if (host.startsWith('.') || host.endsWith('.') || host.includes('..')) {
    return false;
  }

  const labels = host.split('.');
  if (labels.length < 2) return false;

  const tld = labels[labels.length - 1];
  if (!DOMAIN_TLD_REGEX.test(tld) || tld.endsWith('-')) {
    return false;
  }

  return labels.every(label => DOMAIN_LABEL_REGEX.test(label));
}

/**
 * 明示的な `http://` / `https://` URL から抽出されたホスト名が有効であるかを判定します。
 * `localhost`・IPv4・ブラケット付き IPv6・有効な DNS ラベル列（社内ホスト等の単一ラベル含む）を許可します。
 * @param hostname - `URL.hostname` の値
 * @returns 有効なホスト名であれば true、それ以外は false
 */
function isValidExplicitHostname(hostname: string): boolean {
  if (!hostname || hostname.length > 253) return false;
  if (hostname.startsWith('[') && hostname.endsWith(']')) {
    return hostname.length > 2;
  }
  if (hostname.toLowerCase() === 'localhost') return true;
  if (isValidIpv4Host(hostname)) return true;
  if (hostname.startsWith('.') || hostname.endsWith('.') || hostname.includes('..')) {
    return false;
  }

  const labels = hostname.split('.');
  return labels.every(label => DOMAIN_LABEL_REGEX.test(label));
}

/**
 * 入力文字列が直接開くべき URL またはドメインであるかを判定し、
 * 該当する場合はスキーム補完および正規化済みの遷移先 URL 文字列を返します。
 * - 明示的な `http://` / `https://` URL: そのままパース・正規化して返す
 * - 一般ドメイン（スキーム省略）: `https://` を補完して返す
 * - `localhost` / IPv4 / ブラケット付き IPv6（スキーム省略）: `http://` を補完して返す
 * - 空白・コマンド（`:` / `;` 開始）・`http:` / `https:` 以外のスキーム・数値表記（`v1.0` 等）・メールアドレス・不正形式は `null` を返す
 * @param rawQuery - 検索入力欄の文字列
 * @returns 遷移可能な正規化済み URL 文字列（該当しない場合は null）
 */
export function resolveDirectNavigationUrl(rawQuery: string): string | null {
  if (!rawQuery || typeof rawQuery !== 'string') return null;

  const trimmed = stripZeroWidthChars(rawQuery).trim();
  if (!trimmed) return null;
  if (/\s/.test(trimmed)) return null;
  if (isCommandPrefixQuery(trimmed)) return null;

  // 1. 明示的な http:// または https:// URL の判定
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return null;
      }
      if (!isValidExplicitHostname(parsed.hostname)) {
        return null;
      }
      if (parsed.port && !isValidPortString(parsed.port)) {
        return null;
      }
      // 明示的な `:0` 指定など `parsed.port` が空に正規化されない無効ポートを念のため遮断する
      const rawAuthority = trimmed.replace(/^https?:\/\//i, '').split(/[/?#]/)[0] || '';
      if (/:0$/.test(rawAuthority)) {
        return null;
      }
      return parsed.href;
    } catch {
      return null;
    }
  }

  // http:// / https:// 以外の明示スキーム（chrome://, file://, ftp:// 等）は対象外
  if (trimmed.includes('://')) {
    return null;
  }

  // スキーム省略入力から authority 部（最初の /, ?, # より前）を抽出する
  const sepIndex = trimmed.search(/[/?#]/);
  const authority = sepIndex === -1 ? trimmed : trimmed.slice(0, sepIndex);
  if (!authority) return null;

  // メールアドレス（user@example.com）や認証情報付き表記はドメイン直接オープン対象外とする
  if (authority.includes('@')) {
    return null;
  }

  // 2. ブラケット付き IPv6 リテラル（例: [::1], [::1]:3000/path）
  if (authority.startsWith('[')) {
    const ipv6Match = BRACKETED_IPV6_AUTHORITY_REGEX.exec(authority);
    if (!ipv6Match) return null;
    const portStr = ipv6Match[2];
    if (portStr !== undefined && !isValidPortString(portStr)) {
      return null;
    }
    try {
      const parsed = new URL(`http://${trimmed}`);
      if (!parsed.hostname.startsWith('[') || !parsed.hostname.endsWith(']')) {
        return null;
      }
      return parsed.href;
    } catch {
      return null;
    }
  }

  // ホスト部と任意ポート部を分離する（`:` が複数ある場合やポート部が数値でない場合は除外し、javascript: / mailto: / about: 等も弾く）
  const colonParts = authority.split(':');
  if (colonParts.length > 2) {
    return null;
  }

  const host = colonParts[0];
  const portStr = colonParts.length === 2 ? colonParts[1] : undefined;
  if (!host) return null;
  if (portStr !== undefined && !isValidPortString(portStr)) {
    return null;
  }

  const lowerHost = host.toLowerCase();

  // 3. localhost または IPv4（http:// を補完）
  if (lowerHost === 'localhost' || isValidIpv4Host(host)) {
    try {
      const parsed = new URL(`http://${trimmed}`);
      return parsed.href;
    } catch {
      return null;
    }
  }

  // 4. 一般ドメイン（https:// を補完）
  if (isValidBareDomainHost(host)) {
    try {
      const parsed = new URL(`https://${trimmed}`);
      if (parsed.protocol !== 'https:' || !parsed.hostname) {
        return null;
      }
      return parsed.href;
    } catch {
      return null;
    }
  }

  return null;
}

/**
 * 現在の検索状態と入力文字列から、URL 直接オープン用のパレット候補アイテムを構築します。
 * 通常検索モード以外・確認ダイアログ表示中・URL / ドメイン非該当時は `null` を返します。
 * @param params - 検索状態および入力クエリパラメータ
 * @returns 生成された URL 直接オープン候補アイテム（条件未達時は null）
 */
export function buildDirectUrlPaletteItem(
  params: DirectUrlSuggestionParams
): PaletteItem | null {
  if (params.searchMode !== 'all') return null;
  if (params.hasPendingBatchConfirm) return null;

  const resolvedUrl = resolveDirectNavigationUrl(params.rawQuery);
  if (!resolvedUrl) return null;

  const displayUrl = formatUrlForDisplay(resolvedUrl);

  return {
    id: DIRECT_URL_ITEM_ID,
    kind: 'direct_url',
    title: displayUrl,
    subtitle: t('popupDirectUrlItemSubtitle') || 'URL を直接開く',
    typeTag: t('popupDirectUrlTag') || 'URL',
    isPinned: false,
    faviconUrl: getFaviconUrl(resolvedUrl),
    // 直接オープン候補はニックネームを持たないため Tab 補完で検索欄を上書きしない
    fillText: '',
    executeValue: resolvedUrl
  };
}
