import { App, applyHostStyleVariables } from "@modelcontextprotocol/ext-apps";
import { SECTORS, COMPANIES } from "../src/search.ts";
import logo from "./assets/sectoron-logo.png";
import { sourceUrl, decodeResult, cleanArticle, normalizeDetail, articleTickers, excerpt, validMarket, queryForPayload } from "./data.mjs";

const messages = {
  ko: {
    marketTab: "시장 브리핑", linkFailed: "원문을 열지 못했어요. 아래 주소를 복사해 브라우저에서 열어 주세요.", copyLink: "링크 복사", linkAddress: "원문 주소", copyDone: "원문 주소를 복사했어요.", copyHint: "선택된 주소를 길게 눌러 복사해 주세요.",
    latest: "최신 뉴스", market: "시장 브리핑", explore: "분야별 탐색", search: "기업명 또는 티커로 검색", searchHint: "엔비디아, AMD, ALAB…", searchGo: "검색", sectors: "관심 있는 분야부터", tickers: "반도체 주요 종목", refresh: "새로 조회", results: "최근 기사", resultsCount: "건", original: "일본어 원문", sourceExcerpt: "원문 발췌", read: "핵심 읽기", open: "원문 보기", back: "기사 목록으로", more: "최대 10건까지 보기", less: "5건만 보기", feed: "최근 RSS 기사 기준 · 전체 아카이브 검색 아님", time: "발행 시각 JST", home: "SECTORON 공식 사이트", loading: "기사를 불러오고 있어요", connecting: "뉴스 화면을 연결하고 있어요", error: "기사를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.", previous: "아래에는 마지막으로 조회한 결과가 표시돼요.", retry: "다시 시도", empty: "최근 RSS에서 일치하는 기사를 찾지 못했어요", emptyBody: "다른 종목이나 분야를 선택해 보세요. 검색 범위 밖의 과거 기사는 포함되지 않아요.", unsupported: "이 화면의 검색 버튼을 연결하지 못했어요. 대화에서 원하는 종목이나 분야를 요청하거나 SECTORON 원문을 열어 주세요.", welcome: "관심 있는 뉴스를 선택해 보세요", welcomeBody: "분야와 종목 버튼으로 뉴스를 이어서 살펴볼 수 있어요.", indexTitle: "기사 기준 시장 지표", indexMissing: "최근 시장 브리핑에서 기준일이 확인되는 종가를 찾지 못했어요.", tradeDate: "미국 거래일", close: "종가", prevClose: "등락률은 전 거래일 종가 대비", articleBasis: "SECTORON 기사에 기재된 수치 · 실시간 시세 아님", source: "출처 기사", dateUnknown: "발행 시각 미확인", copied: "원문 링크를 직접 눌러 열어 주세요.", detailNote: "아래는 SECTORON 일본어 원문에서 추출한 내용이에요.", noDetail: "추출 가능한 본문이 없어요. 원문에서 확인해 주세요.", semiconductor: "반도체", ai_datacenters: "AI 데이터센터", cybersecurity: "사이버보안", SPX: "S&P 500", SOX: "필라델피아 반도체", IXIC: "나스닥 종합", DJI: "다우", RUT: "러셀 2000", newsType: "뉴스", briefingType: "시장", analysisType: "기업 분석", columnType: "칼럼", reportType: "리포트", language: "화면 언어", relatedTickers: "관련 종목 뉴스", limited: "현재 검색 결과는 최대 10건이에요", noQuote: "지수 정보 없음",
  },
  ja: {
    marketTab: "市場動向", linkFailed: "原文を開けませんでした。下のURLをコピーしてブラウザーで開いてください。", copyLink: "URLをコピー", linkAddress: "原文URL", copyDone: "原文URLをコピーしました。", copyHint: "選択されたURLを長押ししてコピーしてください。",
    latest: "最新ニュース", market: "市場ブリーフィング", explore: "分野から探す", search: "企業名・ティッカーで検索", searchHint: "NVIDIA、AMD、ALAB…", searchGo: "検索", sectors: "気になる分野から", tickers: "半導体の主要銘柄", refresh: "再取得", results: "最近の記事", resultsCount: "件", original: "日本語原文", sourceExcerpt: "原文の抜粋", read: "要点を読む", open: "原文を開く", back: "記事一覧へ", more: "最大10件まで見る", less: "5件に戻す", feed: "最近のRSS記事が対象 · 全記事の検索ではありません", time: "公開時刻 JST", home: "SECTORON公式サイト", loading: "記事を読み込んでいます", connecting: "ニュース画面に接続しています", error: "記事を取得できませんでした。少し待ってから再試行してください。", previous: "下には直前に取得した結果を表示しています。", retry: "再試行", empty: "最近のRSSに該当する記事がありません", emptyBody: "別の銘柄や分野を選んでみてください。RSSの対象外となった過去記事は含まれません。", unsupported: "この画面の検索ボタンに接続できませんでした。会話で銘柄や分野を指定するか、SECTORONの原文をご覧ください。", welcome: "気になるニュースを選んでください", welcomeBody: "分野と銘柄のボタンから、関連するニュースを続けて探せます。", indexTitle: "記事に基づく市場指標", indexMissing: "最近の市場ブリーフィングから、取引日を確認できる終値を取得できませんでした。", tradeDate: "米国取引日", close: "終値", prevClose: "騰落率は前営業日終値比", articleBasis: "SECTORON記事の掲載値 · リアルタイム株価ではありません", source: "出典記事", dateUnknown: "公開時刻不明", copied: "原文リンクを直接押して開いてください。", detailNote: "以下はSECTORONの日本語原文からの抜粋です。", noDetail: "抽出できる本文がありません。原文をご確認ください。", semiconductor: "半導体", ai_datacenters: "AIデータセンター", cybersecurity: "サイバーセキュリティ", SPX: "S&P 500", SOX: "フィラデルフィア半導体", IXIC: "ナスダック総合", DJI: "ダウ平均", RUT: "ラッセル2000", newsType: "ニュース", briefingType: "市況", analysisType: "企業分析", columnType: "コラム", reportType: "レポート", language: "表示言語", relatedTickers: "関連銘柄のニュース", limited: "検索結果は最大10件です", noQuote: "指数情報なし",
  },
  en: {
    marketTab: "Market", linkFailed: "The article could not be opened. Copy its URL below and open it in your browser.", copyLink: "Copy link", linkAddress: "Article URL", copyDone: "Article URL copied.", copyHint: "Copy the selected URL to open it in your browser.",
    latest: "Latest news", market: "Market briefing", explore: "Explore sectors", search: "Search company or ticker", searchHint: "NVIDIA, AMD, ALAB…", searchGo: "Search", sectors: "Choose a sector", tickers: "Semiconductor stocks", refresh: "Refresh", results: "Recent articles", resultsCount: "articles", original: "Japanese original", sourceExcerpt: "Source excerpt", read: "Read highlights", open: "Open article", back: "Back to articles", more: "Show up to 10 articles", less: "Show 5 articles", feed: "Recent RSS articles only · Not a full archive search", time: "Publication times JST", home: "Visit SECTORON", loading: "Loading articles", connecting: "Connecting the news view", error: "We couldn't load the articles. Please try again shortly.", previous: "The previous results remain below.", retry: "Try again", empty: "No matching articles in the recent RSS feed", emptyBody: "Choose another stock or sector. Older articles outside the feed are not included.", unsupported: "Search buttons could not connect in this view. Ask for a company or sector in the conversation, or open the original SECTORON articles.", welcome: "Choose what to explore", welcomeBody: "Use the sector and ticker buttons to keep exploring related news.", indexTitle: "Market figures from the article", indexMissing: "No closing values with a confirmed trading date were available in the recent market briefing.", tradeDate: "US trading date", close: "close", prevClose: "Change vs. previous trading close", articleBasis: "Values published by SECTORON · Not live quotes", source: "Source article", dateUnknown: "Publication time unavailable", copied: "Please use the original article link to open the page.", detailNote: "The following are excerpts from SECTORON's original Japanese article.", noDetail: "No article sections could be extracted. Please open the original article.", semiconductor: "Semiconductors", ai_datacenters: "AI data centers", cybersecurity: "Cybersecurity", SPX: "S&P 500", SOX: "Philadelphia Semiconductor", IXIC: "Nasdaq Composite", DJI: "Dow Jones", RUT: "Russell 2000", newsType: "News", briefingType: "Market", analysisType: "Company analysis", columnType: "Column", reportType: "Report", language: "Display language", relatedTickers: "Related stock news", limited: "Up to 10 search results are shown", noQuote: "No index data",
  },
};
Object.assign(messages.ja,{watch:"銘柄ニュース＋予定",watchHint:"例：NVDA, AVGO, ADBE",watchSchedule:"発表予定（日本時間）",watchEmpty:"Pocketに該当する掲載予定はありません。",watchPartial:"日付によってはまだ掲載対象外です。",watchFailed:"Pocketの予定を取得できませんでした。",watchNewsFailed:"ニュースを取得できませんでした。",watchLink:"投資カレンダーを見る"});
Object.assign(messages.ko,{watch:"종목 뉴스·일정",watchHint:"예: NVDA, AVGO, ADBE",watchSchedule:"발표 일정 (일본시간)",watchEmpty:"포켓에 게시된 해당 일정이 없어요.",watchPartial:"아직 포켓에 등록되지 않은 날짜가 있어요.",watchFailed:"포켓 일정을 불러오지 못했어요.",watchNewsFailed:"뉴스를 불러오지 못했어요.",watchLink:"투자 캘린더 보기"});
Object.assign(messages.en,{watch:"Watchlist news & dates",watchHint:"e.g. NVDA, AVGO, ADBE",watchSchedule:"Upcoming dates (Japan time)",watchEmpty:"No matching dates in Pocket's published coverage.",watchPartial:"Pocket does not yet cover every date in this period.",watchFailed:"Could not load the Pocket calendar.",watchNewsFailed:"Could not load recent news.",watchLink:"Open investment calendar"});
const presetTickers = ["NVDA", "AMD", "ALAB", "AVGO", "MU", "TSM", "KLAC", "ASML"];
const localeKey = value => /^ko/i.test(value ?? "") ? "ko" : /^ja/i.test(value ?? "") ? "ja" : "en";
const initialLocale = new URLSearchParams(location.search).get("locale") || navigator.language || "ja";
const state = { locale: localeKey(initialLocale), manualLocale: false, bridge: "connecting", data: null, detail: null, query: { name: "get_latest_news", arguments: { limit: 5 } }, pending: null, busy: false, error: "", info: "", linkFallback: "", searchDraft: "", explore: false, serial: 0 };
const root = document.getElementById("app");
let app;
let classicResize;
let hostInitialArguments;
let hostContext = {};
const text = key => messages[state.locale][key] ?? key;
const isReady = () => ["mcp", "classic", "standalone"].includes(state.bridge);

function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}
function icon(name) {
  const paths = {
    search: ["m21 21-4.5-4.5", "M19 10.5a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0"],
    arrow: ["M5 12h14", "m13 6 6 6-6 6"],
    back: ["M19 12H5", "m11 18-6-6 6-6"],
    external: ["M14 3h7v7", "m10 14 11-11", "M21 14v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h6"],
    news: ["M5 3h14v18H5z", "M8 7h8", "M8 11h8", "M8 15h5"],
    chart: ["M4 3v17h17", "m7 14 4-5 4 3 6-8"],
    grid: ["M3 3h7v7H3z", "M14 3h7v7h-7z", "M3 14h7v7H3z", "M14 14h7v7h-7z"],
    globe: ["M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0", "M3 12h18", "M12 3c5 5 5 13 0 18-5-5-5-13 0-18"],
    refresh: ["M20 7a9 9 0 0 0-15-2L2 8", "M2 3v5h5", "M4 17a9 9 0 0 0 15 2l3-3", "M22 21v-5h-5"],
  };
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.65");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "icon");
  for (const d of paths[name] ?? paths.arrow) {
    const path = document.createElementNS(svg.namespaceURI, "path"); path.setAttribute("d", d); svg.append(path);
  }
  return svg;
}
function button(label, className, action, iconName) {
  const node = element("button", className);
  node.type = "button";
  if (iconName) node.append(icon(iconName));
  if (label) node.append(element("span", "", label));
  node.addEventListener("click", action);
  return node;
}
function actionButton(label, className, query, iconName) {
  const node = button(label, className, () => runQuery(query), iconName);
  node.disabled = !isReady() || query.replayable === false;
  return node;
}
function link(label, href, className, iconName) {
  const validated = sourceUrl(href) ?? pocketCalendarUrl(href);
  if (!validated) return element("span", className, label);
  const node = element("a", className, label);
  node.href = validated; node.target = "_blank"; node.rel = "noopener noreferrer";
  if (iconName) node.append(icon(iconName));
  node.addEventListener("click", async event => {
    if (state.bridge === "mcp") {
      event.preventDefault();
      try { const result = await app.openLink({ url: validated }); if (result?.isError) throw new Error("link_denied"); }
      catch { state.info = text("linkFailed"); state.linkFallback = validated; render(); }
    } else if (state.bridge === "classic" && typeof window.openai?.openExternal === "function") {
      event.preventDefault();
      try { await window.openai.openExternal({ href: validated }); }
      catch { state.info = text("linkFailed"); state.linkFallback = validated; render(); }
    }
  });
  return node;
}
function pocketCalendarUrl(value) {
  try { const u=new URL(value); return u.origin==="https://pocket.sectoron.net" && !u.username && !u.password && u.pathname==="/calendar" ? u.href : null; }
  catch { return null; }
}
function formatDate(value) {
  const date = new Date(value);
  if (!value || !Number.isFinite(date.getTime())) return text("dateUnknown");
  return new Intl.DateTimeFormat(state.locale === "ko" ? "ko-KR" : state.locale === "ja" ? "ja-JP" : "en-US", { timeZone: "Asia/Tokyo", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).format(date) + " JST";
}
function sectorLabel(name) { return text(name === "semiconductors" ? "semiconductor" : name); }
function activeQuery() { return state.pending && state.busy ? state.pending : state.query; }
function viewName(query = state.query) {
  if (query.name === "get_watchlist_briefing") return query.arguments.companies.join(" · ") + " · " + text("watch");
  if (query.name === "search_news_by_ticker") return `${query.arguments.ticker} · ${text("results")}`;
  if (query.name === "search_news_by_company") return `${query.arguments.company} · ${text("results")}`;
  if (query.name === "search_news_by_sector") {
    const sector = SECTORS.find(s => [s.name, ...s.aliases].some(alias => alias.toLowerCase() === String(query.arguments.sector).toLowerCase()));
    return `${sector ? sectorLabel(sector.name) : query.arguments.sector} · ${text("results")}`;
  }
  if (query.name === "get_market_briefing") return text("market");
  if (query.name === "preview_daily_topic_digest") return `${query.arguments.topics.map(sectorLabel).join(" · ")} · ${text("results")}`;
  return text("latest");
}
function category(tags) {
  if (tags.includes("企業分析")) return text("analysisType");
  if (tags.includes("コラム")) return text("columnType");
  if (tags.includes("市況")) return text("briefingType");
  if (tags.includes("レポート")) return text("reportType");
  return text("newsType");
}
function renderHeader(shell) {
  const header = element("header", "header");
  const brand = element("div", "brand");
  const image = element("img", "brand-image"); image.src = logo; image.alt = "SECTORON"; image.width = 48; image.height = 48;
  const wordmark = element("div"); wordmark.append(element("h1", "brand-name", "SECTOR ON News"), element("p", "brand-kicker", "US TECHNOLOGY NEWS & INSIGHTS"));
  brand.append(image, wordmark);
  const locale = element("label", "locale"); locale.append(icon("globe"), element("span", "sr-only", text("language")));
  const select = element("select"); select.setAttribute("aria-label", text("language"));
  for (const [value, label] of [["ja", "日本語"], ["ko", "한국어"], ["en", "English"]]) { const option = element("option", "", label); option.value = value; select.append(option); }
  select.value = state.locale; select.addEventListener("change", () => { state.locale = select.value; state.manualLocale = true; render(); }); locale.append(select);
  header.append(brand, locale); shell.append(header);
}
function renderNavigation(shell) {
  const nav = element("nav", "tabbar"); nav.setAttribute("aria-label", "SECTORON");
  const query = activeQuery();
  const latest = actionButton(text("latest"), "tab" + (!state.explore && ["get_latest_news", "open_news_home"].includes(query.name) ? " active" : ""), { name: "get_latest_news", arguments: { limit: 5 } }, "news");
  const market = actionButton(text("marketTab"), "tab" + (!state.explore && query.name === "get_market_briefing" ? " active" : ""), { name: "get_market_briefing", arguments: { limit: 5 } }, "chart");
  const explore = button(text("explore"), "tab" + (state.explore || query.name.startsWith("search_") ? " active" : ""), () => { state.explore = true; render(); document.getElementById("company-search")?.focus(); }, "grid");
  for (const item of [latest, market, explore]) item.setAttribute("aria-pressed", String(item.classList.contains("active")));
  nav.append(latest, market, explore); shell.append(nav);
  const form = element("form", "search"); form.setAttribute("role", "search");
  const input = element("input"); input.id = "company-search"; input.type = "search"; input.maxLength = 100; input.autocomplete = "off"; input.spellcheck = false; input.placeholder = text("searchHint"); input.setAttribute("aria-label", text("search")); input.value = state.searchDraft;
  input.addEventListener("input", () => { state.searchDraft = input.value; });
  const submit = button("", "", () => {}, "arrow"); submit.type = "submit"; submit.title = text("searchGo"); submit.setAttribute("aria-label", text("searchGo")); submit.disabled = !isReady();
  form.addEventListener("submit", event => {
    event.preventDefault(); const value = input.value.trim(); if (!value || !isReady()) return;
    const knownCompany = COMPANIES.find(c => [c.name, ...c.aliases, ...c.tickers].some(alias => alias.toLowerCase() === value.toLowerCase()));
    const ticker = /^[A-Za-z]{1,5}(?:\.[A-Za-z])?$/.test(value) && !knownCompany?.aliases.some(alias => alias.toLowerCase() === value.toLowerCase() && !knownCompany.tickers.includes(alias.toUpperCase()));
    runQuery(ticker ? { name: "search_news_by_ticker", arguments: { ticker: value.toUpperCase(), limit: 5 } } : { name: "search_news_by_company", arguments: { company: value, limit: 5 } });
  });
  form.append(icon("search"), input, submit); shell.append(form);
  const watch = button(text("watch"), "load-more watch-action", () => {
    const companies = input.value.split(/[,、，]+/).map(s=>s.trim()).filter(Boolean).slice(0,5);
    if (!companies.length || companies.some(s=>s.length>60)) { input.placeholder=text("watchHint"); input.focus(); return; }
    runQuery({name:"get_watchlist_briefing",arguments:{companies,period:companies.length>1?"this_week":"next"}});
  });
  watch.disabled = !isReady(); watch.title = text("watchHint"); shell.append(watch);
  const explorePanel = element("section", "explore"); explorePanel.setAttribute("aria-label", text("explore")); explorePanel.append(element("p", "section-eyebrow", text("sectors")));
  const sectors = element("div", "sectors");
  for (const sector of SECTORS) {
    const isActive = query.name === "search_news_by_sector" && [sector.name, ...sector.aliases].some(alias => alias.toLowerCase() === String(query.arguments.sector).toLowerCase());
    const chip = actionButton(sectorLabel(sector.name), "sector" + (isActive ? " active" : ""), { name: "search_news_by_sector", arguments: { sector: sector.name, limit: 5 } }); chip.setAttribute("aria-pressed", String(isActive)); sectors.append(chip);
  }
  const tickers = element("div", "tickers"); tickers.setAttribute("aria-label", text("tickers"));
  for (const ticker of presetTickers) {
    const isActive = query.name === "search_news_by_ticker" && query.arguments.ticker === ticker;
    const chip = actionButton(ticker, "ticker" + (isActive ? " active" : ""), { name: "search_news_by_ticker", arguments: { ticker, limit: 5 } }); chip.setAttribute("aria-pressed", String(isActive)); tickers.append(chip);
  }
  explorePanel.append(sectors, tickers); shell.append(explorePanel);
}
function renderMarket(shell) {
  if (!state.data?.market_snapshot || state.detail) return;
  const section = element("section", "market");
  const market = validMarket(state.data.market_snapshot);
  const heading = element("div", "section-heading"); const title = element("div"); title.append(element("h2", "", text("indexTitle")));
  if (market) title.append(element("p", "section-subtitle", `${text("tradeDate")} ${market.trade_date} · ${text("close")}`));
  heading.append(title);
  const source = market?.source_url ?? sourceUrl(state.data.market_snapshot.source_url);
  if (source) heading.append(link(text("source"), source, "quiet-link", "external"));
  section.append(heading);
  if (!market) { section.append(element("p", "market-unavailable", text("indexMissing"))); shell.append(section); return; }
  const grid = element("div", "market-grid");
  const indices = [...market.indices].sort((a, b) => a.symbol === "SOX" ? -1 : b.symbol === "SOX" ? 1 : 0);
  for (const index of indices) {
    const card = element("div", "index-card" + (index.symbol === "SOX" ? " featured" : ""));
    const label = element("div", "index-label"); label.append(element("span", "index-symbol", index.symbol), element("span", "", text(index.symbol)));
    const value = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(index.value);
    const change = `${index.change_pct > 0 ? "+" : index.change_pct < 0 ? "−" : ""}${Math.abs(index.change_pct).toFixed(2)}%`;
    card.append(label, element("div", "index-value", value), element("div", "index-change " + (index.change_pct > 0 ? "positive" : index.change_pct < 0 ? "negative" : "neutral"), change)); grid.append(card);
  }
  section.append(grid, element("p", "market-note", `${text("articleBasis")} · ${text("prevClose")}`)); shell.append(section);
}
function renderArticle(article) {
  const card = element("article", "article");
  const meta = element("div", "article-meta"); const time = element("time", "", formatDate(article.published_at));
  if (Number.isFinite(Date.parse(article.published_at))) time.dateTime = article.published_at;
  meta.append(element("span", "article-type", category(article.tags)), time);
  const title = element("h3"); title.lang = "ja"; title.append(link(article.title, article.url, "article-title"));
  card.append(meta, title);
  if (article.summary) { const summary = element("p", "article-summary", excerpt(article.summary, 160)); summary.lang = "ja"; card.append(summary); }
  const actions = element("div", "article-actions"); const tags = element("div", "article-tags"); tags.setAttribute("aria-label", text("relatedTickers"));
  for (const ticker of articleTickers(article.tags)) tags.append(actionButton(ticker, "tag", { name: "search_news_by_ticker", arguments: { ticker, limit: 5 } }));
  if (!tags.childElementCount) tags.append(element("span", "result-meta", text("sourceExcerpt")));
  actions.append(tags, actionButton(text("read"), "read-button", { name: "get_article_detail", arguments: { url: article.url } }, "arrow")); card.append(actions);
  return card;
}
function renderWatchCalendar(shell) {
  if(state.data?.view!=="watchlist"||!state.data.calendar)return;
  const cal=state.data.calendar,section=element("section","results watch-schedule");
  section.append(element("h2","",text("watchSchedule")));
  if(cal.status==="unavailable")section.append(element("p","market-note",text("watchFailed")));
  else {
    if(cal.status==="partial")section.append(element("p","market-note",text("watchPartial")));
    if(!cal.events?.length)section.append(element("p","market-note",text("watchEmpty")));
    else {
      const ul=element("ul","watch-events");
      for(const event of cal.events.slice(0,10))ul.append(element("li","",event.day+" · "+event.time+(/^\d{2}:\d{2}$/.test(event.time)?" JST":"")+" · "+event.title));
      section.append(ul);
    }
  }
  if(pocketCalendarUrl(cal.url))section.append(link(text("watchLink"),cal.url,"load-more"));
  shell.append(section);
}
function renderResults(shell) {
  const section = element("section", "results"); section.setAttribute("aria-busy", String(state.busy));
  const heading = element("div", "section-heading"); const title = element("div");
  const h2 = element("h2", "", viewName()); h2.id = "results-heading"; h2.tabIndex = -1; title.append(h2);
  const articles = (Array.isArray(state.data?.articles) ? state.data.articles : []).map(cleanArticle).filter(Boolean);
  if (state.data) title.append(element("p", "result-meta", `${articles.length} ${text("resultsCount")} · ${text("original")}`));
  const refresh = actionButton("", "refresh", state.query, "refresh"); refresh.setAttribute("aria-label", text("refresh")); refresh.title = text("refresh"); refresh.disabled = !isReady() || state.busy || state.query.replayable === false;
  heading.append(title, refresh); section.append(heading);
  const list = element("div", "article-list");
  if (!state.data && (state.busy || state.bridge === "connecting")) {
    for (let i = 0; i < 3; i++) { const skeleton = element("div", "skeleton"); skeleton.setAttribute("aria-hidden", "true"); list.append(skeleton); }
  } else if (!state.data) {
    const welcome = element("div", "empty"); welcome.append(icon("news"), element("h3", "", text("welcome")), element("p", "", text("welcomeBody"))); section.append(welcome);
  } else if (state.data?.news_status === "unavailable") {
    section.append(element("p", "market-note", text("watchNewsFailed")));
  } else if (!articles.length) {
    const empty = element("div", "empty"); empty.append(icon("search"), element("h3", "", text("empty")), element("p", "", text("emptyBody")), actionButton(text("latest"), "load-more", { name: "get_latest_news", arguments: { limit: 5 } })); section.append(empty);
  } else for (const article of articles) list.append(renderArticle(article));
  section.append(list);
  if (state.data && articles.length >= 5 && state.query.replayable !== false) {
    const current = state.query.arguments?.limit ?? 5;
    const query = { name: state.query.name === "open_news_home" ? "get_latest_news" : state.query.name, arguments: { ...state.query.arguments, limit: current >= 10 ? 5 : 10 } };
    section.append(actionButton(text(current >= 10 ? "less" : "more"), "load-more", query));
    if (current >= 10 && articles.length >= 10) section.append(element("p", "market-note", text("limited")));
  }
  shell.append(section);
}
function renderDetail(shell) {
  const detail = state.detail;
  const section = element("section", "detail");
  section.append(button(text("back"), "back", () => { state.detail = null; state.error = ""; state.info = ""; state.linkFallback = ""; render(); }, "back"));
  const panel = element("article", "detail-panel");
  const title = element("h2", "", typeof detail.title === "string" && detail.title.trim() ? detail.title : "SECTORON"); title.id = "results-heading"; title.lang = "ja"; title.tabIndex = -1;
  panel.append(title, element("p", "detail-source", `${formatDate(detail.published_at)} · ${text("detailNote")}`));
  const sections = Array.isArray(detail.sections) ? detail.sections.slice(0, 12) : [];
  if (!sections.length) panel.append(element("p", "article-summary", text("noDetail")));
  for (const item of sections) {
    if (typeof item?.text !== "string" || !item.text.trim()) continue;
    const content = element("section", "detail-section"); content.lang = "ja";
    if (typeof item.heading === "string") content.append(element("h3", "", item.heading)); content.append(element("p", "", item.text)); panel.append(content);
  }
  if (sourceUrl(detail.url)) panel.append(link(text("open"), detail.url, "detail-open", "external"));
  section.append(panel); shell.append(section);
}
function render() {
  document.documentElement.lang = state.locale;
  const shell = element("main", "shell"); renderHeader(shell); renderNavigation(shell);
  if (state.bridge === "unavailable" || state.error || state.info) {
    const notice = element("div", "notice" + (state.error ? " error" : "")); notice.setAttribute("role", state.error ? "alert" : "status");
    notice.append(element("span", "", state.bridge === "unavailable" ? text("unsupported") : state.error ? text("error") + (state.data ? " " + text("previous") : "") : state.info));
    if (state.error && isReady()) notice.append(button(text("retry"), "retry", () => runQuery(state.pending ?? state.query))); shell.append(notice);
  }
  if (state.linkFallback) {
    const fallback = element("div", "link-fallback");
    const address = element("input"); address.type = "text"; address.readOnly = true; address.value = state.linkFallback; address.setAttribute("aria-label", text("linkAddress"));
    address.addEventListener("click", () => address.select());
    fallback.append(address, button(text("copyLink"), "retry", async () => {
      try { if (!navigator.clipboard?.writeText) throw new Error("clipboard_unavailable"); await navigator.clipboard.writeText(state.linkFallback); state.info = text("copyDone"); render(); }
      catch { state.info = text("copyHint"); render(); const input = root.querySelector(".link-fallback input"); input?.focus(); input?.select(); }
    })); shell.append(fallback);
  }
  if (state.busy || state.bridge === "connecting") {
    const progress = element("div"); progress.setAttribute("role", "status"); progress.append(element("div", "loading-bar"), element("p", "loading-label", text(state.bridge === "connecting" ? "connecting" : "loading"))); shell.append(progress);
  }
  if (state.detail) renderDetail(shell); else { renderMarket(shell); renderWatchCalendar(shell); renderResults(shell); }
  const footer = element("footer", "footer"); const notes = element("div"); notes.append(element("p", "", text("feed")), element("p", "", text("time"))); footer.append(notes, link(text("home"), "https://sectoron.net/", "quiet-link", "external")); shell.append(footer);
  root.replaceChildren(shell);
  if (state.bridge === "classic" && typeof window.openai?.notifyIntrinsicHeight === "function") requestAnimationFrame(() => { try { window.openai.notifyIntrinsicHeight(document.documentElement.scrollHeight); } catch { /* optional host sizing */ } });
}
function acceptResult(raw, query) {
  const data = decodeResult(raw);
  if (Array.isArray(data.sections) && sourceUrl(data.url)) {
    state.detail = normalizeDetail(data, state.data?.articles);
  } else if (Array.isArray(data.articles)) {
    state.data = data; state.detail = null;
    state.query = query?.name && query.name !== "get_article_detail" ? query : queryForPayload(data);
    state.explore = false;
  } else throw new Error("unsupported_result");
  state.busy = false; state.error = ""; state.info = ""; state.linkFallback = ""; state.pending = null; render();
}
async function callTool(query) {
  query = { name: query.name, arguments: query.arguments };
  if (state.bridge === "classic") {
    let timer;
    try {
      return await Promise.race([
        window.openai.callTool(query.name, query.arguments),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("host_timeout")), 20_000); }),
      ]);
    } finally { clearTimeout(timer); }
  }
  if (state.bridge === "mcp") return app.callServerTool(query, { timeout: 20_000 });
  if (state.bridge === "standalone") {
    const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 20_000);
    try {
      const response = await fetch("/api/news", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(query), credentials: "omit", signal: controller.signal });
      if (!response.ok) throw new Error("news_request_failed");
      return await response.json();
    } finally { clearTimeout(timer); }
  }
  throw new Error("host_unavailable");
}
async function runQuery(query) {
  if (!isReady() || query.replayable === false) return;
  const serial = ++state.serial; state.busy = true; state.pending = query; state.error = ""; state.info = ""; state.linkFallback = ""; render();
  try {
    const result = await callTool(query); if (serial !== state.serial) return;
    acceptResult(result, query);
    if (query.name === "get_article_detail") { document.getElementById("results-heading")?.focus({ preventScroll: true }); root.querySelector(".detail")?.scrollIntoView({ block: "start", behavior: "smooth" }); }
  } catch {
    if (serial !== state.serial) return;
    state.busy = false; state.error = "request_failed"; render();
  }
}
function applyContext(context) {
  for (const [key, value] of Object.entries(context ?? {})) if (value !== undefined) hostContext[key] = value;
  const theme = hostContext.theme === "dark" ? "dark" : hostContext.theme === "light" ? "light" : matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  document.documentElement.dataset.theme = theme;
  if (context?.styles?.variables) applyHostStyleVariables(context.styles.variables);
  if (!state.manualLocale && hostContext.locale) state.locale = localeKey(hostContext.locale);
  if (hostContext.safeAreaInsets) for (const side of ["top", "right", "bottom", "left"]) {
    const inset = hostContext.safeAreaInsets[side];
    if (typeof inset === "number" && Number.isFinite(inset) && inset >= 0) document.documentElement.style.setProperty(`--host-safe-area-${side}`, `${inset}px`);
  }
}
function classicContext() { return { theme: window.openai?.theme, locale: window.openai?.locale }; }
async function initialize() {
  applyContext({}); render();
  if (typeof window.openai?.setOpenInAppUrl === "function") {
    try { Promise.resolve(window.openai.setOpenInAppUrl({ href: "https://sectoron-mcp.onlyjesus5221.workers.dev/app" })).catch(() => {}); } catch { /* optional host navigation */ }
  }
  if (window.openai && typeof window.openai.callTool === "function") {
    state.bridge = "classic"; applyContext(classicContext());
    window.addEventListener("openai:set_globals", event => {
      const globals = event.detail?.globals;
      applyContext({ ...classicContext(), ...globals });
      if (globals?.toolOutput) { try { const data = decodeResult(globals.toolOutput); acceptResult(data, queryForPayload(data, globals.toolInput ?? window.openai.toolInput)); } catch { state.error = "request_failed"; render(); } }
      else render();
    });
    if (window.openai.toolOutput) { try { const data = decodeResult(window.openai.toolOutput); acceptResult(data, queryForPayload(data, window.openai.toolInput)); } catch { state.error = "request_failed"; render(); } }
    else render();
    if (typeof ResizeObserver !== "undefined" && typeof window.openai.notifyIntrinsicHeight === "function") { classicResize = new ResizeObserver(() => { try { window.openai.notifyIntrinsicHeight(document.documentElement.scrollHeight); } catch { /* optional host sizing */ } }); classicResize.observe(root); }
    return;
  }
  // The browser endpoint is only for the first-party top-level /app page.
  // Embedded clients always go through their host's MCP bridge.
  if (window.parent === window && /^https?:$/.test(location.protocol) && /^\/app\/?$/.test(location.pathname)) {
    state.bridge = "standalone"; render(); await runQuery({ name: "open_news_home", arguments: {} }); return;
  }
  if (window.parent === window) { state.bridge = "unavailable"; render(); return; }
  app = new App({ name: "SECTOR ON News", version: "1.4.0" }, {}, { autoResize: true });
  app.ontoolinput = params => {
    hostInitialArguments = params.arguments ?? {};
  };
  app.ontoolresult = result => {
    try {
      const payload = decodeResult(result);
      acceptResult(payload, queryForPayload(payload, hostInitialArguments)); hostInitialArguments = undefined;
    }
    catch { state.busy = false; state.error = "request_failed"; render(); }
  };
  app.ontoolcancelled = () => { state.busy = false; state.pending = null; render(); };
  app.onhostcontextchanged = context => { applyContext(context); render(); };
  try { await app.connect(undefined, { timeout: 10_000 }); state.bridge = "mcp"; applyContext(app.getHostContext()); render(); }
  catch { state.bridge = "unavailable"; state.busy = false; render(); }
}
window.addEventListener("pagehide", () => { classicResize?.disconnect(); });
initialize();
