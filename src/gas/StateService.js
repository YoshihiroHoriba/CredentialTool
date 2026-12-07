/**
 * @file StateService.js
 * @description 連携済み（投稿済み）情報の状態管理
 *
 * GAS の ScriptProperties は 1プロパティあたり 9KB のサイズ上限があるため、
 * 全サイトを 1つのプロパティにまとめず、サイト単位（POSTED_NEWS_KEYS_<siteId>）に
 * 分割して保存・管理する。
 */

const StateService = {
  PROPERTY_KEY_PREFIX: 'POSTED_NEWS_KEYS_',
  LEGACY_PROPERTY_KEY: 'POSTED_NEWS_KEYS',
  // GAS ScriptProperties の1プロパティ上限（9KB = 9,216バイト）に対する安全上限
  MAX_PROPERTY_BYTES: 8500,

  /**
   * サイトIDに対応するスクリプトプロパティ名を取得
   * @param {string} [siteId] サイトID（省略時は旧統合キー）
   * @return {string}
   */
  getPropertyKey(siteId) {
    return siteId ? `${this.PROPERTY_KEY_PREFIX}${siteId}` : this.LEGACY_PROPERTY_KEY;
  },

  /**
   * ニュースアイテムから一意なキーを生成
   * （URLが同一でもタイトルが変わるページに対応するため、URLとタイトルの組み合わせ）
   * @param {Object|string} itemOrUrl ニュースアイテム { url, title } または URL文字列
   * @return {string}
   */
  generateKey(itemOrUrl) {
    if (typeof itemOrUrl === 'string') {
      return itemOrUrl;
    }
    if (!itemOrUrl || !itemOrUrl.url) return '';
    return `${itemOrUrl.url}::${itemOrUrl.title || ''}`;
  },

  /**
   * 記事の日付が投稿対象期間（MAX_ARTICLE_AGE_DAYS）より古いか判定する
   * スクリプトプロパティに履歴がない場合でも古い記事を大量投稿しないためのガード。
   * なお、LPI公式ブログや「近日公開」など日付が取得できない記事は除外せず、
   * スクリプトプロパティ側の重複チェックに委ねる。
   *
   * @param {Object} item ニュースアイテム { date }
   * @param {Date} [baseDate] 判定基準日（テスト用に省略時は現在日時を使用）
   * @return {boolean} true: 古すぎるため投稿対象外, false: 投稿対象
   */
  isTooOldArticle(item, baseDate = new Date()) {
    if (!item || !item.date) return false;

    const articleDate = this._parseArticleDate(item.date);
    if (!articleDate) {
      // 日付が「近日公開」等の非日付文字列の場合は除外しない
      return false;
    }

    const maxAgeDays = (typeof CONFIG !== 'undefined' && typeof CONFIG.MAX_ARTICLE_AGE_DAYS === 'number')
      ? CONFIG.MAX_ARTICLE_AGE_DAYS
      : 7;

    // 時刻差による1日のズレを防ぐため、年月日（00:00:00）同士で経過日数を算出する
    const baseMidnight = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
    const articleMidnight = new Date(articleDate.getFullYear(), articleDate.getMonth(), articleDate.getDate());
    const diffDays = Math.floor((baseMidnight.getTime() - articleMidnight.getTime()) / (24 * 60 * 60 * 1000));

    return diffDays > maxAgeDays;
  },

  /**
   * すでにSlackへ投稿済みのアイテムか判定
   * @param {Object|string} itemOrUrl ニュースアイテムまたはURL
   * @param {string} [siteId] サイトID（省略時は itemOrUrl.siteId を参照）
   * @return {boolean} true: 投稿済み, false: 未連携
   */
  isAlreadyPosted(itemOrUrl, siteId) {
    const key = this.generateKey(itemOrUrl);
    if (!key) return true;

    const targetSiteId = siteId || (typeof itemOrUrl === 'object' && itemOrUrl ? itemOrUrl.siteId : '');
    const rawUrl = typeof itemOrUrl === 'string' ? itemOrUrl : itemOrUrl.url;

    // 1. 対象サイトの投稿済みキー一覧を確認
    const siteKeys = this._getKeysByPropertyKey(this.getPropertyKey(targetSiteId));
    if (siteKeys.includes(key) || siteKeys.includes(rawUrl)) {
      return true;
    }

    // 2. サイト別分割前の旧プロパティ（POSTED_NEWS_KEYS / POSTED_NEWS_URLS）が残っている場合も参照し、
    // 移行直後の重複投稿を防ぐ
    if (targetSiteId) {
      const legacyKeys = this._getLegacyKeys();
      if (legacyKeys.includes(key) || legacyKeys.includes(rawUrl)) {
        return true;
      }
    }

    return false;
  },

  /**
   * 投稿済みキー一覧を取得
   * @param {string} [siteId] サイトID（指定時は該当サイト分のみ、省略時は全サイト＋旧キーを合算）
   * @return {Array<string>}
   */
  getPostedKeys(siteId) {
    if (siteId) {
      return this._getKeysByPropertyKey(this.getPropertyKey(siteId));
    }

    const merged = new Set(this._getLegacyKeys());
    if (typeof CONFIG !== 'undefined' && Array.isArray(CONFIG.TARGET_SITES)) {
      for (const site of CONFIG.TARGET_SITES) {
        const siteKeys = this._getKeysByPropertyKey(this.getPropertyKey(site.id));
        for (const k of siteKeys) {
          merged.add(k);
        }
      }
    }
    return Array.from(merged);
  },

  /**
   * アイテムを投稿済みとして記録
   * @param {Object|string} itemOrUrl ニュースアイテムまたはURL
   * @param {string} [siteId] サイトID（省略時は itemOrUrl.siteId を参照）
   */
  markAsPosted(itemOrUrl, siteId) {
    this.markMultipleAsPosted([itemOrUrl], siteId);
  },

  /**
   * 複数のアイテムをサイトごとに一括で投稿済みとして記録
   * @param {Array<Object|string>} items ニュースアイテム配列
   * @param {string} [defaultSiteId] デフォルトのサイトID
   */
  markMultipleAsPosted(items, defaultSiteId = '') {
    if (!items || items.length === 0) return;

    // サイトIDごとにアイテムをグルーピング
    const groupedBySite = {};
    for (const item of items) {
      const key = this.generateKey(item);
      if (!key) continue;

      const targetSiteId = (typeof item === 'object' && item && item.siteId) ? item.siteId : defaultSiteId;
      if (!groupedBySite[targetSiteId]) {
        groupedBySite[targetSiteId] = [];
      }
      groupedBySite[targetSiteId].push(key);
    }

    const props = PropertiesService.getScriptProperties();
    const maxCount = (typeof CONFIG !== 'undefined' && CONFIG.MAX_HISTORY_COUNT) ? CONFIG.MAX_HISTORY_COUNT : 50;

    for (const targetSiteId in groupedBySite) {
      const propKey = this.getPropertyKey(targetSiteId);
      const existingKeys = this._getKeysByPropertyKey(propKey);
      const set = new Set(existingKeys);

      for (const key of groupedBySite[targetSiteId]) {
        set.add(key);
      }

      // 件数上限と9KB容量上限の両方を満たすように古いキーから切り詰める
      const updatedList = this._trimKeysToLimit(Array.from(set), maxCount);
      props.setProperty(propKey, JSON.stringify(updatedList));
    }
  },

  /**
   * 状態のリセット（テスト・デバッグ用）
   * @param {string} [siteId] サイトID（省略時は全サイト分および旧プロパティを削除）
   */
  resetPostedKeys(siteId) {
    const props = PropertiesService.getScriptProperties();
    if (siteId) {
      props.deleteProperty(this.getPropertyKey(siteId));
      return;
    }

    if (typeof CONFIG !== 'undefined' && Array.isArray(CONFIG.TARGET_SITES)) {
      for (const site of CONFIG.TARGET_SITES) {
        props.deleteProperty(this.getPropertyKey(site.id));
      }
    }
    props.deleteProperty(this.LEGACY_PROPERTY_KEY);
    props.deleteProperty('POSTED_NEWS_URLS');
  },

  /**
   * 指定プロパティキーからJSON配列を読み込む
   * @private
   * @param {string} propKey プロパティ名
   * @return {Array<string>}
   */
  _getKeysByPropertyKey(propKey) {
    const props = PropertiesService.getScriptProperties();
    const raw = props.getProperty(propKey);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      console.warn(`連携済みキーリスト(${propKey})のパースに失敗しました。空配列として扱います。`, e);
      return [];
    }
  },

  /**
   * サイト分割前の旧プロパティ（POSTED_NEWS_KEYS / POSTED_NEWS_URLS）からキーを読み込む
   * @private
   * @return {Array<string>}
   */
  _getLegacyKeys() {
    const keys = this._getKeysByPropertyKey(this.LEGACY_PROPERTY_KEY);
    if (keys.length > 0) return keys;
    return this._getKeysByPropertyKey('POSTED_NEWS_URLS');
  },

  /**
   * キー配列を最大件数および最大バイト数（9KB未満）以内に収まるよう先頭（古い方）から削減する
   * @private
   * @param {Array<string>} keys キー配列
   * @param {number} maxCount 最大保持件数
   * @return {Array<string>}
   */
  _trimKeysToLimit(keys, maxCount) {
    let list = keys.slice(-maxCount);
    while (list.length > 1 && this._getUtf8ByteLength(JSON.stringify(list)) > this.MAX_PROPERTY_BYTES) {
      list.shift();
    }
    return list;
  },

  /**
   * 文字列のUTF-8バイト長を算出する（GAS・Node両対応）
   * @private
   * @param {string} str 対象文字列
   * @return {number}
   */
  _getUtf8ByteLength(str) {
    return unescape(encodeURIComponent(str)).length;
  },

  /**
   * 記事の日付文字列（YYYY年M月D日 等）をDateオブジェクトへ変換する
   * @private
   * @param {string} dateStr 日付文字列
   * @return {Date|null} パースできない場合はnull
   */
  _parseArticleDate(dateStr) {
    if (!dateStr) return null;
    const match = /(\d{4})\s*[年./-]\s*(\d{1,2})\s*[月./-]\s*(\d{1,2})\s*日?/.exec(dateStr);
    if (!match) return null;

    const year = parseInt(match[1], 10);
    const month = parseInt(match[2], 10) - 1;
    const day = parseInt(match[3], 10);
    const parsed = new Date(year, month, day);

    if (parsed.getFullYear() !== year || parsed.getMonth() !== month || parsed.getDate() !== day) {
      return null;
    }
    return parsed;
  }
};
