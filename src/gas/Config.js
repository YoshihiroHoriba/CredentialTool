/**
 * @file Config.js
 * @description システム設定およびスクリプトプロパティの管理
 */

/**
 * IPA のタイトルから除外するキーワード一覧
 * docs/01_overview.md に基づき、運用告知や合格発表関連のノイズを除外する
 */
const IPA_EXCLUDE_KEYWORDS = [
  'メンテナンス',
  '合格発表スケジュール',
  '合格証書',
  '合格者受験番号一覧',
  'アンケート結果',
  '障害発生',
  'アクセス集中'
];

/**
 * 情報取得元サイトの定義
 * docs/01_overview.md の最新仕様に基づく設定
 */
const TARGET_SITES = [
  {
    id: 'ipa',
    name: 'IPA 独立行政法人情報処理推進機構',
    from: 'IPA(情報処理推進機構)の最新情報より',
    // クエリパラメータ (?=exam) はクライアント側JSフィルタ用のため、実HTML取得元にはベースURLを指定する
    url: 'https://www.ipa.go.jp/news/index.html',
    category: '試験情報', // ?=exam に相当するカテゴリでプログラム側で絞り込む
    titleFilter: (title) => !IPA_EXCLUDE_KEYWORDS.some(keyword => title.includes(keyword))
  },
  {
    id: 'aws_blog',
    name: 'AWS Training and Certification ブログ（日本語）',
    from: 'AWS Training and Certification ブログ（日本語）より',
    url: 'https://aws.amazon.com/jp/blogs/news/category/aws-training-and-certification/',
    // タイトルに「AWS 認定」または「AWS Certified」の表記があるもののみ
    titleFilter: (title) => title.includes('AWS 認定') || title.includes('AWS Certified')
  },
  {
    id: 'aws_coming_soon',
    name: '近日公開の AWS 認定（AWS Certification Coming Soon）',
    from: '近日公開の AWS 認定より',
    url: 'https://aws.amazon.com/jp/certification/coming-soon/',
    // ページ内の一般見出しを除外し、試験・認定関連の見出しのみを対象とする
    titleFilter: (title) => title.includes('試験') || title.includes('認定') || title.includes('AWS Certified')
  },
  {
    id: 'gcp_blog',
    name: 'Google Cloud 公式ブログ（トレーニングと認定）',
    from: 'Google Cloud 公式ブログ（トレーニングと認定）より',
    url: 'https://cloud.google.com/blog/ja/topics/training-certifications'
    // docs/01_overview.md の修正に伴いタイトルフィルタは設定なし（全件対象）
  },
  {
    id: 'ms_skills_hub',
    name: 'The Skills Hub Blog（Microsoft Community Hub）',
    from: 'The Skills Hub Blog（Microsoft Community Hub）より',
    url: 'https://techcommunity.microsoft.com/category/skills-hub/blog/skills-hub-blog',
    // タイトルに「Microsoft Certified」の表記があるもののみ
    titleFilter: (title) => title.includes('Microsoft Certified')
  },
  {
    id: 'oracle_news',
    name: 'Oracle認定資格ニュース from Googleニュース',
    from: 'Oracle認定資格のニュースより',
    url: 'https://news.google.com/rss/search?q=%22ORACLE%20MASTER%22%20OR%20%22Oracle%20%E8%AA%8D%E5%AE%9A%E8%B3%87%E6%A0%BC%22%20OR%20%22Oracle%20Cloud%20Infrastructure%20%E8%AA%8D%E5%AE%9A%22&hl=ja&gl=JP&ceid=JP:ja'
  },
  {
    id: 'linuc_news',
    name: 'LinuC ニュース・トピックス一覧',
    from: 'LinuC ニュース・トピックス一覧より',
    url: 'https://linuc.org/news/',
    // 全期間（1000件以上）が1ページに掲載されているため最新件数に制限
    maxItems: 30,
    // タイトルに「認定資格」を含むもののみSlackに投稿する
    titleFilter: (title) => title.includes('認定資格')
  },
  {
    id: 'lpi_articles',
    name: 'LPI 公式ブログ・記事一覧（日本語）',
    from: 'LPI 公式ブログ・記事一覧（日本語）より',
    url: 'https://www.lpi.org/ja/articles/region/japan-ja/',
    // カスタムUser-Agentでは403になるためGAS標準のUser-Agentを使用
    useDefaultUserAgent: true
  },
  {
    id: 'cisco_learning',
    name: 'Learn with Cisco - Cisco Blogs',
    from: 'Learn with Cisco - Cisco Blogsより',
    url: 'https://blogs.cisco.com/learning/feed'
  },
  {
    id: 'comptia_press',
    name: 'CompTIA プレスリリース（日本語公式）',
    from: 'CompTIA プレスリリース（日本語公式）より',
    url: 'https://www.comptia.org/ja-jp/about-us/news/press-releases/',
    // 全期間のプレスリリース（100件以上）が1ページに掲載されているため最新件数に制限
    maxItems: 30,
    // タイトルに「認定資格」を含む記事のみSlackに投稿する
    titleFilter: (title) => title.includes('認定資格')
  },
  {
    id: 'cncf_announcements',
    name: 'CLOUD NATIVE COMPUTING FOUNDATION - Announcements',
    from: 'CLOUD NATIVE COMPUTING FOUNDATION - Announcements より',
    url: 'https://www.cncf.io/announcements/'
  },
  {
    id: 'certify_news',
    name: 'Cirtify お知らせ一覧',
    from: 'Cirtify お知らせ一覧より',
    url: 'https://www.sikaku.gr.jp/sys/post?category%5B0%5D=1&category%5B1%5D=3',
    category: '情報処理'
  }
];

const CONFIG = {
  // 情報取得元サイト一覧
  TARGET_SITES: TARGET_SITES,

  // 1サイトあたりの過去の投稿済みキーの最大保持件数
  // サイトごとにプロパティを分割しつつ、GAS ScriptProperties の1プロパティ9KB制限を超過しないよう上限を設けています
  MAX_HISTORY_COUNT: 50,

  // 投稿対象とする記事の最大経過日数（日）
  // スクリプトプロパティに履歴がない状態（新規サイト追加・履歴上限押し出し・初期化直後）でも、
  // この日数を超えて古い記事を大量投稿しないための安全策
  MAX_ARTICLE_AGE_DAYS: 7,

  /**
   * スクリプトプロパティから設定値を取得
   * @param {string} key プロパティ名
   * @param {string} defaultValue デフォルト値（任意）
   * @return {string}
   */
  getProperty(key, defaultValue = '') {
    const props = PropertiesService.getScriptProperties();
    const value = props.getProperty(key);
    return value !== null && value !== '' ? value : defaultValue;
  },

  /**
   * 通知先（#all-資格情報変更通知 チャンネル）のWebhook URLを取得
   * @return {string}
   */
  getNotifyWebhookUrl() {
    return this.getProperty('SLACK_WEBHOOK_URL_NOTIFY');
  },

  /**
   * エラー情報投稿先（CWC_堀場義弘 DM用）のWebhook URLを取得
   * @return {string}
   */
  getErrorWebhookUrl() {
    return this.getProperty('SLACK_WEBHOOK_URL_ERROR');
  }
};
