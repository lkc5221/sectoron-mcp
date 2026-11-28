const { test } = require("node:test");
const assert = require("node:assert/strict");
const data = import("../web/data.mjs");

test("UI accepts only original HTTPS SECTORON URLs", async () => {
  const { sourceUrl } = await data;
  assert.equal(sourceUrl("https://sectoron.net/article/?a=1"), "https://sectoron.net/article/?a=1");
  for (const url of ["javascript:alert(1)", "https://sectoron.net.evil.test/", "https://user:password@sectoron.net/", "http://sectoron.net/", "https://sectoron.net:8443/", "/article/"]) assert.equal(sourceUrl(url), null);
});
test("UI decodes MCP structured and legacy text results, and rejects errors", async () => {
  const { decodeResult } = await data;
  const payload = { source: "SECTORON", articles: [] };
  assert.deepEqual(decodeResult({ structuredContent: payload }), payload);
  assert.deepEqual(decodeResult({ content: [{ type: "text", text: JSON.stringify(payload) }] }), payload);
  assert.deepEqual(decodeResult({ toolOutput: payload }), payload);
  assert.throws(() => decodeResult({ isError: true, structuredContent: payload }));
  assert.throws(() => decodeResult({ error: "RSS failed" }));
});
test("UI market cards require article basis, explicit date and a source", async () => {
  const { validMarket } = await data;
  const market = { status: "available", basis: "article_close", trade_date: "2026-01-02", source_url: "https://sectoron.net/briefing/", indices: [{ symbol: "SOX", value: 1234.56, change_pct: -1.25 }] };
  assert.equal(validMarket(market).indices[0].change_pct, -1.25);
  assert.equal(validMarket({ ...market, basis: "live" }), null);
  assert.equal(validMarket({ ...market, trade_date: null }), null);
  assert.equal(validMarket({ ...market, trade_date: "2026-02-31" }), null);
  assert.equal(validMarket({ ...market, source_url: "https://example.com/" }), null);
  assert.equal(validMarket({ ...market, indices: [{ symbol: "QQQ", value: 500, change_pct: 1 }] }), null);
  assert.equal(validMarket({ ...market, indices: [{ symbol: "SOX", value: NaN, change_pct: 1 }] }), null);
});
test("UI preserves plain source text and filters non-ticker categories", async () => {
  const { cleanArticle, articleTickers, excerpt } = await data;
  const article = cleanArticle({ title: "<img src=x onerror=alert(1)>", url: "https://sectoron.net/article/", summary: "<script>bad</script>", tags: ["企業分析", "NVDA", "KLAC", "NVDA", "S&P 500"] });
  assert.equal(article.title, "<img src=x onerror=alert(1)>"); // rendered only via textContent
  assert.deepEqual(articleTickers(article.tags), ["NVDA", "KLAC"]);
  assert.equal(excerpt(" A   B ", 3), "A B");
  assert.equal(excerpt("😀😀😀", 2), "😀😀…");
  assert.equal(cleanArticle({ title: "bad", url: "javascript:alert(1)" }), null);
});
test("UI preserves digest filters and host result limits when replaying queries", async () => {
  const { queryForPayload } = await data;
  const arguments_ = { topics: ["cybersecurity"], hours: 48, limit: 10, exclude_urls: ["https://sectoron.net/previous/"] };
  const payload = { view: "digest", topics: ["semiconductors"], since: "2026-01-01T00:00:00Z", until: "2026-01-02T00:00:00Z", excluded_url_count: 1 };
  assert.deepEqual(queryForPayload(payload, arguments_), { name: "preview_daily_topic_digest", arguments: arguments_ });
  assert.deepEqual(queryForPayload({ ...payload, query_arguments: arguments_ }), { name: "preview_daily_topic_digest", arguments: arguments_ });
  assert.equal(queryForPayload(payload).replayable, false);
  assert.equal(queryForPayload({ ticker: "NVDA" }, { ticker: "NVDA", limit: 10 }).arguments.limit, 10);
});
test("UI detail reuses known list metadata only for the same article URL", async () => {
  const { normalizeDetail } = await data;
  const listed = { url: "https://sectoron.net/nebius-sereact/", title: "NebiusとSereactの提携", published_at: "2026-11-28T01:38:00Z" };
  const detail = { url: listed.url, title: "SECTORON", published_at: null, sections: [] };
  const normalized = normalizeDetail(detail, [listed]);
  assert.equal(normalized.title, listed.title);
  assert.equal(normalized.published_at, listed.published_at);
  const extracted = normalizeDetail({ ...detail, title: "Extracted article title", published_at: "2026-11-28T02:00:00Z" }, [listed]);
  assert.equal(extracted.title, "Extracted article title");
  assert.equal(extracted.published_at, "2026-11-28T02:00:00Z");
  const unrelated = normalizeDetail({ ...detail, url: "https://sectoron.net/other/" }, [listed]);
  assert.equal(unrelated.title, "SECTORON");
  assert.equal(unrelated.published_at, "");
});
