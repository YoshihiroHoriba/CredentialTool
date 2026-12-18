/**
 * @file local_test.js
 * @description Node.js環境でのConfig・Scrapers・IpaScraperパース・フィルタ検証スクリプト
 */
const fs = require('fs');
const path = require('path');

const configCode = fs.readFileSync(path.join(__dirname, '../../src/gas/Config.js'), 'utf8');
const scrapersCode = fs.readFileSync(path.join(__dirname, '../../src/gas/Scrapers.js'), 'utf8');
const ipaScraperCode = fs.readFileSync(path.join(__dirname, '../../src/gas/IpaScraper.js'), 'utf8');
const stateServiceCode = fs.readFileSync(path.join(__dirname, '../../src/gas/StateService.js'), 'utf8');

eval(`
${configCode}
${scrapersCode}
${ipaScraperCode}
${stateServiceCode}
global.TARGET_SITES = TARGET_SITES;
global.CONFIG = CONFIG;
global.Scrapers = Scrapers;
global.IpaScraper = IpaScraper;
global.StateService = StateService;
`);

console.log('--- 0. Config TARGET_SITES Check ---');
if (TARGET_SITES.length !== 12) {
  throw new Error(`Expected 12 target sites in Config.js, got ${TARGET_SITES.length}`);
}

console.log('--- 1. IPA Parser & Exclude Keyword Filter Test ---');
const ipaHtml = `
<ul class="news-list">
  <li class="news-list__item" data-search="exam">
    <a href="/shiken/fe.html" class="news-list__inner">
      <ul class="news-list__data-box">
        <li class="news-list__label">試験情報</li>
        <li class="news-list__date">2026年11月20日</li>
      </ul>
      <p class="news-list__ttl">基本情報技術者試験の案内</p>
    </a>
  </li>
  <li class="news-list__item" data-search="exam">
    <a href="/shiken/maint.html" class="news-list__inner">
      <ul class="news-list__data-box">
        <li class="news-list__label">試験情報</li>
        <li class="news-list__date">2026年11月21日</li>
      </ul>
      <p class="news-list__ttl">システムメンテナンスのお知らせ</p>
    </a>
  </li>
  <li class="news-list__item" data-search="exam">
    <a href="/shiken/pass.html" class="news-list__inner">
      <ul class="news-list__data-box">
        <li class="news-list__label">試験情報</li>
        <li class="news-list__date">2026年11月22日</li>
      </ul>
      <p class="news-list__ttl">合格者受験番号一覧を掲載しました</p>
    </a>
  </li>
</ul>
`;
const ipaSite = TARGET_SITES.find(s => s.id === 'ipa');
let ipaItems = Scrapers.parseIpa(ipaHtml, ipaSite);
if (ipaSite.titleFilter) {
  ipaItems = ipaItems.filter(it => ipaSite.titleFilter(it.title));
}
ipaItems = ipaItems.map(it => ({ ...it, from: ipaSite.from }));
console.log('IPA Items after filter:', ipaItems.length);
if (ipaItems.length !== 1 || ipaItems[0].from !== 'IPA(情報処理推進機構)の最新情報より') {
  throw new Error('IPA parser or exclude keyword filter failed');
}
// 後方互換ラッパー IpaScraper.parseHtml の動作も検証（相対パスが絶対URLへ変換されること）
const ipaCompatItems = IpaScraper.parseHtml(ipaHtml, '試験情報');
if (ipaCompatItems.length !== 3 ||
    ipaCompatItems[0].title !== '基本情報技術者試験の案内' ||
    ipaCompatItems[0].url !== 'https://www.ipa.go.jp/shiken/fe.html') {
  throw new Error('IpaScraper compatibility wrapper failed');
}

console.log('--- 2. AWS Blog Parser, Date Format & Title Filter Test ---');
const awsHtml = `
<article class="blog-post">
  <a href="/jp/blogs/news/aws-cert-update/" property="url">Link</a>
  <span property="name headline">AWS 認定資格に関するアップデート</span>
  <time datetime="2026-09-10T08:48:07+09:00">10 9月 2026</time>
  <p>AWS が認定試験を更新します。</p>
</article>
<article class="blog-post">
  <a href="/jp/blogs/news/general-post/" property="url">Link</a>
  <span property="name headline">一般的なクラウドトレーニング記事</span>
  <time datetime="2026-09-08T08:48:07+09:00">8 9月 2026</time>
  <p>一般的な記事です。</p>
</article>
`;
const awsSite = TARGET_SITES.find(s => s.id === 'aws_blog');
let awsItems = Scrapers.parseAwsBlog(awsHtml, awsSite);
if (awsSite.titleFilter) {
  awsItems = awsItems.filter(it => awsSite.titleFilter(it.title));
}
awsItems = awsItems.map(it => ({ ...it, from: awsSite.from }));
console.log('AWS Blog Items after filter:', awsItems.length);
console.log('AWS Blog Date format:', awsItems[0].date);
if (awsItems.length !== 1 || awsItems[0].date !== '2026年9月10日' || !awsItems[0].description) {
  throw new Error(`AWS Blog parser, date formatting, or filter failed. Expected '2026年9月10日', got '${awsItems[0].date}'`);
}

console.log('--- 3. AWS Coming Soon Parser Test ---');
const awsSoonHtml = `
<h2>試験の更新: AWS Certified CloudOps Engineer - Associate</h2>
<p>2025 年 9 月 9 日: 試験の登録が開始されます。</p>
<h2>関係のない見出し</h2>
<p>これは除外されるべきセクションです。</p>
`;
const awsSoonSite = TARGET_SITES.find(s => s.id === 'aws_coming_soon');
let awsSoonItems = Scrapers.parseAwsComingSoon(awsSoonHtml, awsSoonSite);
if (awsSoonSite.titleFilter) {
  awsSoonItems = awsSoonItems.filter(it => awsSoonSite.titleFilter(it.title));
}
awsSoonItems = awsSoonItems.map(it => ({ ...it, from: awsSoonSite.from }));
console.log('AWS Coming Soon Items:', awsSoonItems.length);
if (awsSoonItems.length !== 1 || awsSoonItems[0].from !== '近日公開の AWS 認定より' || !awsSoonItems[0].description) {
  throw new Error('AWS Coming Soon parser failed');
}

console.log('--- 4. Google Cloud Blog Parser Test with sample_gcp.html ---');
const sampleGcpPath = path.join(__dirname, '../../docs/sample_gcp.html');
const sampleGcpHtml = fs.readFileSync(sampleGcpPath, 'utf8');
const gcpSite = {
  id: 'gcp_blog',
  name: 'Google Cloud 公式ブログ（トレーニングと認定）',
  from: 'Google Cloud 公式ブログ（トレーニングと認定）より'
};
const gcpItems = Scrapers.parseGcpBlog(sampleGcpHtml, gcpSite);
console.log('GCP Items extracted from sample_gcp.html:', gcpItems.length);
if (gcpItems.length === 0) {
  throw new Error('GCP parser failed on sample_gcp.html');
}
const firstGcpItem = gcpItems[0];
console.log('First GCP Item Title:', firstGcpItem.title);
console.log('First GCP Item URL:', firstGcpItem.url);

const expectedTitle = 'AI にプロンプトを入力するだけではなく、AI を設計する - Professional Agentic Architect 認定資格のご紹介';
const expectedUrl = 'https://cloud.google.com/blog/ja/topics/training-certifications/google-cloud-agentic-architect-certification-dont-just-prompt-ai-design-it';

if (firstGcpItem.title !== expectedTitle) {
  throw new Error(`GCP 1st item title mismatch!\nExpected: "${expectedTitle}"\nGot:      "${firstGcpItem.title}"`);
}
if (firstGcpItem.url !== expectedUrl) {
  throw new Error(`GCP 1st item URL mismatch!\nExpected: "${expectedUrl}"\nGot:      "${firstGcpItem.url}"`);
}
console.log('GCP 1st item matches overview.md specification exactly!');

console.log('\n--- 5. Microsoft Skills Hub Parser & Filter Test ---');
const msHtml = `
<script id="__NEXT_DATA__" type="application/json">
{
  "props": {
    "pageProps": {
      "apolloState": {
        "BlogTopicMessage:1": {
          "__typename": "BlogTopicMessage",
          "subject": "New Microsoft Certified Exam Available",
          "uid": 1,
          "postTime": "2026-11-17T12:00:03Z",
          "teaser@stripHtml": "Learn about the new Microsoft Certified path."
        },
        "BlogTopicMessage:2": {
          "__typename": "BlogTopicMessage",
          "subject": "Community updates for November",
          "uid": 2,
          "postTime": "2026-11-16T12:00:03Z"
        }
      }
    }
  }
}
</script>
<a href="/blog/skills-hub-blog/new-exam/1">Link</a>
`;
const msSite = {
  id: 'ms_skills_hub',
  name: 'The Skills Hub Blog（Microsoft Community Hub）',
  from: 'The Skills Hub Blog（Microsoft Community Hub）より',
  titleFilter: (title) => title.includes('Microsoft Certified')
};
let msItems = Scrapers.parseMsSkillsHub(msHtml, msSite);
if (msSite.titleFilter) {
  msItems = msItems.filter(it => msSite.titleFilter(it.title));
}
msItems = msItems.map(it => ({ ...it, from: msSite.from }));
console.log('MS Skills Hub Items after filter:', msItems.length);
if (msItems.length !== 1 || msItems[0].from !== 'The Skills Hub Blog（Microsoft Community Hub）より' || !msItems[0].description) {
  throw new Error('MS Skills Hub parser or filter failed');
}

console.log('\n--- 6. Oracle Google News RSS Parser Test ---');
const oracleXml = `
<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <item>
      <title>ORACLE MASTER Platinum DBA 2019 実技試験ハンズオン体験会を開催！ - Oracle Blogs</title>
      <link>https://news.google.com/rss/articles/sample1?oc=5</link>
      <pubDate>Wed, 14 Oct 2026 07:00:00 GMT</pubDate>
      <description>&lt;a href="https://news.google.com/rss/articles/sample1?oc=5"&gt;ORACLE MASTER&lt;/a&gt;</description>
      <source url="https://blogs.oracle.com">Oracle Blogs</source>
    </item>
  </channel>
</rss>
`;
const oracleSite = TARGET_SITES.find(s => s.id === 'oracle_news');
const oracleItems = Scrapers.parseOracleGoogleNewsRss(oracleXml, oracleSite).map(it => ({ ...it, from: oracleSite.from }));
console.log('Oracle RSS Items:', oracleItems.length, '| Date:', oracleItems[0]?.date);
if (oracleItems.length !== 1 ||
    oracleItems[0].from !== 'Oracle認定資格のニュースより' ||
    oracleItems[0].date !== '2026年10月14日' ||
    oracleItems[0].url !== 'https://news.google.com/rss/articles/sample1?oc=5') {
  throw new Error('Oracle Google News RSS parser failed');
}

console.log('\n--- 7. LinuC News Parser & Title Filter Test ---');
const linucHtml = `
<section class="container app-news-index">
  <!-- <ul>
    <li class="app-news-item">
      <span class="app-news-date">2018.02.23</span>
      <span class="app-news-body"><a href="#" target="_blank">ダミーお知らせ</a></span>
    </li>
  </ul> -->
  <ul>
    <li class="app-news-item">
      <span class="app-news-date">2026.11.24</span>
      <span class="app-news-body"><a href="https://linuc.org/study/samples/8727/" target="_blank">
        Linux技術者認定資格 LinuCレベル２ 201試験に関するサンプル問題を追加しました。
      </a></span>
    </li>
    <li class="app-news-item">
      <span class="app-news-date">2026.10.26</span>
      <span class="app-news-body"><a href="/campaign/202610.html" target="_blank">
        LinuC レベル3・4 再受験無料キャンペーン実施中！
      </a></span>
    </li>
  </ul>
</section>
`;
const linucSite = TARGET_SITES.find(s => s.id === 'linuc_news');
let linucItems = Scrapers.parseLinuCNews(linucHtml, linucSite);
if (linucSite.titleFilter) {
  linucItems = linucItems.filter(it => linucSite.titleFilter(it.title));
}
linucItems = linucItems.map(it => ({ ...it, from: linucSite.from }));
console.log('LinuC Items after filter:', linucItems.length, '| First Date:', linucItems[0]?.date);
if (linucItems.length !== 1 ||
    linucItems[0].from !== 'LinuC ニュース・トピックス一覧より' ||
    linucItems[0].date !== '2026年11月24日' ||
    linucItems[0].url !== 'https://linuc.org/study/samples/8727/') {
  throw new Error('LinuC News parser or filter failed');
}

console.log('\n--- 8. LPI Articles Parser Test ---');
const lpiHtml = `
<div class="blog-list">
  <div class="item d-md-flex">
    <div class="image"><a href="https://www.lpi.org/ja/articles/sample-1/" class="img-bg"></a></div>
    <div class="text">
      <h3><a href="https://www.lpi.org/ja/articles/sample-1/">LPIの「Security Essentials」がISVマップに掲載</a></h3>
      <div class="post-excerpt page-body">
        <p>Linux Professional Institute（LPI）が提供する認定 &#8230; <a href="https://www.lpi.org/ja/articles/sample-1/" class="button-link">Read more</a></p>
      </div>
    </div>
  </div>
</div>
`;
const lpiSite = TARGET_SITES.find(s => s.id === 'lpi_articles');
const lpiItems = Scrapers.parseLpiArticles(lpiHtml, lpiSite).map(it => ({ ...it, from: lpiSite.from }));
console.log('LPI Items:', lpiItems.length, '| Desc:', lpiItems[0]?.description);
if (lpiItems.length !== 1 ||
    lpiItems[0].from !== 'LPI 公式ブログ・記事一覧（日本語）より' ||
    lpiItems[0].title !== 'LPIの「Security Essentials」がISVマップに掲載' ||
    lpiItems[0].description.includes('Read more') ||
    !lpiItems[0].description.includes('…')) {
  throw new Error('LPI Articles parser failed');
}

console.log('\n--- 9. Learn with Cisco - Cisco Blogs RSS Parser Test ---');
const ciscoXml = `
<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <item>
      <title>Your Year-End Guide to Cisco U. Learning Deals</title>
      <link>https://blogs.cisco.com/learning/learning-deals-2026/</link>
      <pubDate>Sat, 21 Nov 2026 00:16:36 +0000</pubDate>
      <description><![CDATA[Cisco U. Learning Deals offer significant year-end savings on various Cisco learning products.]]></description>
    </item>
  </channel>
</rss>
`;
const ciscoSite = TARGET_SITES.find(s => s.id === 'cisco_learning');
const ciscoItems = Scrapers.parseCiscoLearningRss(ciscoXml, ciscoSite).map(it => ({ ...it, from: ciscoSite.from }));
console.log('Cisco RSS Items:', ciscoItems.length, '| Date:', ciscoItems[0]?.date);
if (ciscoItems.length !== 1 ||
    ciscoItems[0].from !== 'Learn with Cisco - Cisco Blogsより' ||
    ciscoItems[0].date !== '2026年11月21日' ||
    !ciscoItems[0].description.includes('Cisco U. Learning Deals') ||
    ciscoItems[0].url !== 'https://blogs.cisco.com/learning/learning-deals-2026/') {
  throw new Error('Cisco Learning RSS parser failed');
}

console.log('\n--- 10. CompTIA Press Releases Parser & Title Filter Test ---');
const comptiaHtml = `
<article>
  <div class="pt-4 content-area" data-automation-id="content-page-main-content-area">
    <div class="RichTextBlock">
      <h4><a href="https://www.comptia.org/ja-jp/about-us/news/press-releases/sample-1/" tabindex="-1">CompTIA DataSys+ 認定資格 V2 発表</a></h4>
      <p>2026年10月13日</p>
      <h4><a href="/ja-jp/about-us/news/press-releases/sample-2/" tabindex="-1">CompTIAの分析レポート</a></h4>
      <p>2026年10月2日</p>
    </div>
  </div>
</article>
`;
const comptiaSite = TARGET_SITES.find(s => s.id === 'comptia_press');
let comptiaItems = Scrapers.parseCompTiaPressReleases(comptiaHtml, comptiaSite);
if (comptiaSite.titleFilter) {
  comptiaItems = comptiaItems.filter(it => comptiaSite.titleFilter(it.title));
}
comptiaItems = comptiaItems.map(it => ({ ...it, from: comptiaSite.from }));
console.log('CompTIA Items after filter:', comptiaItems.length, '| First Date:', comptiaItems[0]?.date);
if (comptiaItems.length !== 1 ||
    comptiaItems[0].from !== 'CompTIA プレスリリース（日本語公式）より' ||
    comptiaItems[0].date !== '2026年10月13日' ||
    comptiaItems[0].url !== 'https://www.comptia.org/ja-jp/about-us/news/press-releases/sample-1/') {
  throw new Error('CompTIA Press Releases parser or filter failed');
}

console.log('\n--- 11. CNCF Announcements Parser Test ---');
const cncfHtml = `
<div class="post-archive__item">
  <div class="post-archive__text-wrapper">
    <span class="post-archive__title">
      <a href="https://www.cncf.io/announcements/2026/11/12/sample-award/">
        CNCF Recognizes Cloud Native Champions in 2026 Community Awards
      </a>
    </span>
    <div class="post-archive__excerpt">Annual awards honor leaders, maintainers, and documentarians building open source infrastructure.</div>
    <span class="post-archive__item_date">November 12, 2026</span>
  </div>
</div>
`;
const cncfSite = TARGET_SITES.find(s => s.id === 'cncf_announcements');
const cncfItems = Scrapers.parseCncfAnnouncements(cncfHtml, cncfSite).map(it => ({ ...it, from: cncfSite.from }));
console.log('CNCF Items:', cncfItems.length, '| First Date:', cncfItems[0]?.date);
if (cncfItems.length !== 1 ||
    cncfItems[0].from !== 'CLOUD NATIVE COMPUTING FOUNDATION - Announcements より' ||
    cncfItems[0].date !== '2026年11月12日' ||
    !cncfItems[0].description.includes('Annual awards honor leaders') ||
    cncfItems[0].url !== 'https://www.cncf.io/announcements/2026/11/12/sample-award/') {
  throw new Error('CNCF Announcements parser failed');
}

console.log('\n--- 12. Cirtify News Parser Test ---');
const certifyHtml = `
<div class="p-news-list">
  <div class="c-news-listblock">
    <a href="https://www.sikaku.gr.jp/sys/post/880?category=3">
      <div class="c-news-listblock__inner">
        <div class="c-news-category"><span class="u-cat1"><img src="/common/img/icon_43.png" alt=""></span></div>
        <div class="c-news-listblock__date">2026/12/01</div>
        <div class="c-news-listblock__title">社内行事に伴う休業時間帯のお知らせ</div>
      </div>
    </a>
  </div>
  <div class="c-news-listblock">
    <a href="/sys/post/878?category=3">
      <div class="c-news-listblock__inner">
        <div class="c-news-category"><span class="u-cat2">情報処理</span></div>
        <div class="c-news-listblock__date">2026/11/30</div>
        <div class="c-news-listblock__title">「C#プログラミング能力認定試験」の第1回公開試験を2027年6月に開催します。</div>
      </div>
    </a>
  </div>
</div>
`;
const certifySite = TARGET_SITES.find(s => s.id === 'certify_news');
const certifyItems = Scrapers.parseCertifyNews(certifyHtml, certifySite).map(it => ({ ...it, from: certifySite.from }));
console.log('Cirtify Items:', certifyItems.length, '| First Date:', certifyItems[0]?.date);
if (certifyItems.length !== 1 ||
    certifyItems[0].from !== 'Cirtify お知らせ一覧より' ||
    certifyItems[0].date !== '2026年11月30日' ||
    certifyItems[0].url !== 'https://www.sikaku.gr.jp/sys/post/878?category=3') {
  throw new Error('Cirtify News parser failed');
}

console.log('\n--- 13. Slack Message Format Preview Test ---');
const sampleItem = awsItems[0];
const lines = [
  sampleItem.from,
  `> *${sampleItem.title}*`,
  `> ${sampleItem.date}`
];
if (sampleItem.description) {
  lines.push(`> ${sampleItem.description}`);
}
lines.push(`> 詳細は<${sampleItem.url}|こちら>`);

const previewText = lines.join('\n');
console.log(previewText);

if (!previewText.includes('> *AWS 認定資格に関するアップデート*') ||
    !previewText.includes('> 2026年9月10日') ||
    !previewText.includes('> AWS が認定試験を更新します。') ||
    !previewText.includes('> 詳細は<https://aws.amazon.com/jp/blogs/news/aws-cert-update/|こちら>')) {
  throw new Error('Slack message format verification failed');
}

console.log('\n--- 14. StateService Site-Split Storage Test ---');
// GAS PropertiesService のインメモリモック
const mockStore = {};
global.PropertiesService = {
  getScriptProperties: () => ({
    getProperty: (k) => (k in mockStore ? mockStore[k] : null),
    setProperty: (k, v) => { mockStore[k] = String(v); },
    deleteProperty: (k) => { delete mockStore[k]; }
  })
};

// 14-1. サイトごとに別々のプロパティへ保存されること
const stateTestItems = [
  { siteId: 'ipa', url: 'https://www.ipa.go.jp/news/1.html', title: 'IPAニュース1' },
  { siteId: 'aws_blog', url: 'https://aws.amazon.com/jp/blogs/1/', title: 'AWSブログ1' }
];
StateService.markMultipleAsPosted(stateTestItems);

if (!mockStore['POSTED_NEWS_KEYS_ipa'] || !mockStore['POSTED_NEWS_KEYS_aws_blog']) {
  throw new Error('StateService did not split keys per siteId');
}
if (!StateService.isAlreadyPosted(stateTestItems[0]) || !StateService.isAlreadyPosted(stateTestItems[1])) {
  throw new Error('StateService.isAlreadyPosted failed for site-split items');
}
if (StateService.isAlreadyPosted({ siteId: 'gcp_blog', url: 'https://www.ipa.go.jp/news/1.html', title: 'IPAニュース1' })) {
  throw new Error('StateService should isolate posted state per siteId');
}

// 14-2. 旧統合プロパティ（POSTED_NEWS_KEYS）との後方互換チェック
mockStore['POSTED_NEWS_KEYS'] = JSON.stringify(['https://cloud.google.com/blog/old::旧GCP記事']);
if (!StateService.isAlreadyPosted({ siteId: 'gcp_blog', url: 'https://cloud.google.com/blog/old', title: '旧GCP記事' })) {
  throw new Error('StateService legacy POSTED_NEWS_KEYS compatibility check failed');
}

// 14-3. サイト指定リセット・全体リセットの確認
StateService.resetPostedKeys('ipa');
if (mockStore['POSTED_NEWS_KEYS_ipa'] !== undefined || mockStore['POSTED_NEWS_KEYS_aws_blog'] === undefined) {
  throw new Error('StateService site-specific reset failed');
}
StateService.resetPostedKeys();
if (mockStore['POSTED_NEWS_KEYS_aws_blog'] !== undefined || mockStore['POSTED_NEWS_KEYS'] !== undefined) {
  throw new Error('StateService full reset failed');
}
console.log('StateService site-split, legacy compatibility, and reset tests passed!');

console.log('\n--- 15. Old Article Filter (MAX_ARTICLE_AGE_DAYS = 7) Test ---');
const baseDate = new Date(2026, 11, 7); // 2026年12月7日
if (StateService.isTooOldArticle({ date: '2026年12月7日' }, baseDate)) {
  throw new Error('Today article should not be treated as too old');
}
if (StateService.isTooOldArticle({ date: '2026年11月30日' }, baseDate)) {
  throw new Error('7 days old article should still be allowed');
}
if (!StateService.isTooOldArticle({ date: '2026年11月29日' }, baseDate)) {
  throw new Error('8 days old article should be excluded as too old');
}
if (StateService.isTooOldArticle({ date: '' }, baseDate) ||
    StateService.isTooOldArticle({ date: '近日公開' }, baseDate)) {
  throw new Error('Unknown-date article should not be excluded');
}
if (StateService.isTooOldArticle({ date: '2026年12月10日' }, baseDate)) {
  throw new Error('Future-date article should not be excluded');
}
console.log('Old article filter tests passed!');

console.log('\nAll Scraper, Date format, Filter, StateService, and Slack format tests passed successfully!');
