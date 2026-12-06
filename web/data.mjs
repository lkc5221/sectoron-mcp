// All feed text is untrusted. Keep URL validation and result decoding separate
// from rendering so no article markup is ever inserted into the document.
export function sourceUrl(value) {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.hostname !== "sectoron.net" || url.port || url.username || url.password) return null;
    return url.href;
  } catch { return null; }
}

export function decodeResult(raw) {
  if (raw?.isError) throw new Error("tool_error");
  if (raw?.result) return decodeResult(raw.result);
  if (raw?.structuredContent && typeof raw.structuredContent === "object") return decodeResult(raw.structuredContent);
  if (raw?.toolOutput) return decodeResult(raw.toolOutput);
  if (Array.isArray(raw?.content)) {
    for (const block of raw.content) {
      if (block.type !== "text" || typeof block.text !== "string") continue;
      try { return decodeResult(JSON.parse(block.text)); } catch { /* try the next text block */ }
    }
    throw new Error("missing_result");
  }
  if (typeof raw === "string") return decodeResult(JSON.parse(raw));
  if (!raw || typeof raw !== "object" || raw.error) throw new Error("missing_result");
  return raw;
}

export function cleanArticle(item) {
  const url = sourceUrl(item?.url);
  if (!url || typeof item.title !== "string" || !item.title.trim()) return null;
  return {
    id: item.id,
    title: item.title.trim(),
    summary: typeof item.summary === "string" ? item.summary : "",
    published_at: typeof item.published_at === "string" ? item.published_at : "",
    url,
    tags: Array.isArray(item.tags) ? item.tags.filter(tag => typeof tag === "string").slice(0, 12) : [],
  };
}

export function normalizeDetail(detail, articles = []) {
  const url = sourceUrl(detail?.url);
  if (!url) return null;
  const listed = (Array.isArray(articles) ? articles : []).map(cleanArticle).find(article => article?.url === url);
  const extractedTitle = typeof detail.title === "string" ? detail.title.trim() : "";
  const genericTitle = !extractedTitle || /^SECTOR\s*ON(?:\s+NEWS)?$/i.test(extractedTitle);
  const title = genericTitle && listed?.title ? listed.title : extractedTitle;
  const hasPublishedTime = typeof detail.published_at === "string" && Number.isFinite(Date.parse(detail.published_at));
  return { ...detail, url, title, published_at: hasPublishedTime ? detail.published_at : listed?.published_at ?? "" };
}

export function articleTickers(tags) {
  return [...new Set(tags.map(tag => tag.trim()).filter(tag => /^[A-Z]{1,5}(?:\.[A-Z])?$/.test(tag)))].slice(0, 6);
}

export function excerpt(text, limit = 160) {
  const cleaned = String(text ?? "").replace(/\s+/g, " ").trim();
  const chars = Array.from(cleaned);
  return chars.length > limit ? chars.slice(0, limit).join("") + "…" : cleaned;
}

export function validMarket(snapshot) {
  if (snapshot?.status !== "available" || snapshot.basis !== "article_close" || !/^\d{4}-\d{2}-\d{2}$/.test(snapshot.trade_date ?? "") || !sourceUrl(snapshot.source_url)) return null;
  const day = new Date(`${snapshot.trade_date}T00:00:00Z`);
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0, 10) !== snapshot.trade_date) return null;
  const allowed = new Set(["SOX", "SPX", "IXIC", "DJI", "RUT"]);
  const seen = new Set();
  const indices = (Array.isArray(snapshot.indices) ? snapshot.indices : []).filter(index => {
    if (!allowed.has(index?.symbol) || seen.has(index.symbol) || !Number.isFinite(index.value) || index.value <= 0 || !Number.isFinite(index.change_pct)) return false;
    seen.add(index.symbol);
    return true;
  });
  return indices.length ? { ...snapshot, indices, source_url: sourceUrl(snapshot.source_url) } : null;
}

export function queryForPayload(data, input) {
  if (data?.view === "watchlist" && Array.isArray(data.watch_query?.companies)) {
    return { name:"get_watchlist_briefing", arguments:data.watch_query };
  }
  const args = { ...(data?.query_arguments ?? {}), ...(input ?? {}) };
  const isDigest = data?.view === "digest" || Array.isArray(args.topics);
  const limit = Number.isInteger(args.limit) && args.limit >= 1 && args.limit <= 10 ? args.limit : isDigest ? 10 : 5;
  if (isDigest) {
    const allowed = new Set(["semiconductors", "ai_datacenters", "cybersecurity"]);
    const topics = [...new Set((Array.isArray(args.topics) ? args.topics : Array.isArray(data.topics) ? data.topics : ["semiconductors", "ai_datacenters"]).filter(topic => allowed.has(topic)))].slice(0, 3);
    const elapsedHours = (Date.parse(data?.until) - Date.parse(data?.since)) / 3_600_000;
    const hours = Number.isInteger(args.hours) && args.hours >= 1 && args.hours <= 168 ? args.hours : Number.isInteger(elapsedHours) && elapsedHours >= 1 && elapsedHours <= 168 ? elapsedHours : 24;
    const hasExclusions = Array.isArray(args.exclude_urls);
    const exclude_urls = hasExclusions ? args.exclude_urls.filter(url => typeof url === "string").slice(0, 100) : [];
    return { name: "preview_daily_topic_digest", arguments: { topics, hours, limit, exclude_urls }, ...(!topics.length || (!hasExclusions && data?.excluded_url_count > 0) ? { replayable: false } : {}) };
  }
  if (typeof args.ticker === "string" || typeof data?.ticker === "string") return { name: "search_news_by_ticker", arguments: { ticker: args.ticker ?? data.ticker, limit } };
  if (typeof args.company === "string" || typeof data?.company === "string") return { name: "search_news_by_company", arguments: { company: args.company ?? data.company, limit } };
  if (typeof args.sector === "string" || typeof data?.sector === "string") return { name: "search_news_by_sector", arguments: { sector: args.sector ?? data.sector, limit } };
  if (data?.view === "market" || data?.mode === "market_briefing") return { name: "get_market_briefing", arguments: { limit } };
  return { name: "get_latest_news", arguments: { limit } };
}
