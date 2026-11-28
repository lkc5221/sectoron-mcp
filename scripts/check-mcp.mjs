import assert from "node:assert/strict";

const endpoint = process.argv[2];
if (!endpoint) throw new Error("Usage: node scripts/check-mcp.mjs <MCP endpoint>");
let id = 0;
async function rpc(method, params) {
	const response = await fetch(endpoint, {
		method: "POST",
		headers: {
			"content-type": "application/json",
			accept: "application/json, text/event-stream",
		},
		body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
		signal: AbortSignal.timeout(20000),
	});
	assert.equal(response.ok, true, `${method}: HTTP ${response.status}`);
	const body = await response.text();
	const event = body.split("\n").find((line) => line.startsWith("data:"));
	const payload = JSON.parse(event ? event.slice(5).trim() : body);
	if (payload.error) throw new Error(`${method}: ${JSON.stringify(payload.error)}`);
	return payload.result;
}
const init = await rpc("initialize", {
	protocolVersion: "2025-03-26",
	capabilities: {},
	clientInfo: { name: "sectoron-release-check", version: "1.4.0" },
});
assert.equal(init.serverInfo.version, "1.4.0");
const { tools } = await rpc("tools/list", {});
for (const name of [
	"open_news_home",
	"get_market_briefing",
	"get_latest_news",
	"search_news_by_ticker",
	"search_news_by_company",
	"search_news_by_sector",
	"preview_daily_topic_digest",
	"get_article_detail",
]) {
	const tool = tools.find((tool) => tool.name === name);
	assert.ok(tool, `Missing tool: ${name}`);
	assert.equal(tool.annotations.readOnlyHint, true);
	assert.equal(tool._meta.ui.resourceUri, "ui://sectoron/news-v1.html");
	assert.ok(tool._meta.ui.visibility.includes("app"));
	assert.equal(tool.outputSchema.type, "object");
}
const resource = await rpc("resources/read", { uri: "ui://sectoron/news-v1.html" });
assert.equal(resource.contents[0].mimeType, "text/html;profile=mcp-app");
assert.ok(resource.contents[0].text.includes("data:image/png;base64,"));
assert.ok(resource.contents[0].text.includes("SECTOR ON News"));
async function call(name, args) {
	const result = await rpc("tools/call", { name, arguments: args });
	assert.notEqual(result.isError, true, JSON.stringify(result));
	const text = JSON.parse(result.content.find((item) => item.type === "text").text);
	assert.deepEqual(result.structuredContent, text);
	return result.structuredContent;
}
const home = await call("open_news_home", {});
assert.equal(home.view, "home");
assert.ok(Array.isArray(home.articles));
assert.equal(home.market_snapshot.basis, "article_close");
if (home.market_snapshot.status === "available") {
	assert.match(home.market_snapshot.trade_date, /^\d{4}-\d{2}-\d{2}$/);
	assert.match(home.market_snapshot.source_url, /^https:\/\/sectoron\.net\//);
	assert.ok(home.market_snapshot.indices.length > 0);
}
const sector = await call("search_news_by_sector", { sector: "반도체", limit: 5 });
assert.equal(sector.resolved_sector, "semiconductors");
assert.ok(sector.count <= 5);
if (sector.articles[0]) {
	const detail = await call("get_article_detail", { url: sector.articles[0].url });
	assert.equal(detail.summary_type, "extractive_original_text");
	assert.equal(detail.ai_interpretation, null);
}
const empty = await call("search_news_by_company", { company: "unsupported-release-check" });
assert.equal(empty.count, 0);
console.log(
	JSON.stringify({
		endpoint,
		version: init.serverInfo.version,
		tools: tools.length,
		uiBytes: Buffer.byteLength(resource.contents[0].text),
		articles: home.count,
		market: home.market_snapshot.status,
		tradeDate: home.market_snapshot.trade_date,
		semiconductorArticles: sector.count,
		articleDetail: Boolean(sector.articles[0]),
		unsupportedCompany: "empty",
	}),
);
