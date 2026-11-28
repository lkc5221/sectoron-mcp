// Optional interaction QA for the standalone UI. Run after build:ui with
// Playwright + Chromium available. These fixtures are never deployed.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require("playwright");
const { buildSync } = require("esbuild");

const html = fs.readFileSync(path.resolve(__dirname, "../src/generated/news-app.html"));
const requests = [];
let failNext = false;
const market = {
  status: "available", basis: "article_close", trade_date: "2026-01-02", quote_timezone: "America/New_York",
  source_url: "https://sectoron.net/ui-test-briefing/", source_title: "Test fixture", article_published_at: "2026-01-02T23:00:00Z", retrieved_at: "2026-01-03T01:00:00Z",
  indices: [{ symbol: "SOX", value: 1234.56, change_pct: 2.5 }, { symbol: "SPX", value: 5000, change_pct: -0.2 }, { symbol: "IXIC", value: 20000, change_pct: 0.3 }, { symbol: "DJI", value: 40000, change_pct: 0.1 }, { symbol: "RUT", value: 2000, change_pct: 0 }],
};
function result(name, args) {
  if (name === "get_article_detail") return { content: [], structuredContent: { source: "SECTORON", title: "半導体の技術を読む — Test fixture", url: args.url, published_at: "2026-01-02T23:00:00Z", sections: [{ heading: "SECTORON INSIGHT", text: "This is an isolated browser test fixture." }] } };
  const articles = args.ticker === "ZZZZ" ? [] : Array.from({ length: args.limit ?? 5 }, (_, i) => ({ id: i + 1, title: `半導体・AIデータセンターの最新動向 — Test fixture ${i + 1}`, summary: "This is an isolated browser test fixture. <img src=x onerror=alert(1)> News text must not become executable HTML.", published_at: "2026-01-02T23:00:00Z", url: `https://sectoron.net/ui-test-${i + 1}/`, tags: ["ニュース", args.ticker ?? "NVDA", "AMD"] }));
  return { content: [], structuredContent: { source: "SECTORON", articles, count: articles.length, ...(args.ticker ? { ticker: args.ticker } : {}), ...(args.sector ? { sector: args.sector } : {}), ...(name === "get_market_briefing" ? { view: "market" } : {}), ...(name === "preview_daily_topic_digest" ? { view: "digest", topics: args.topics, query_arguments: args } : {}), market_snapshot: args.ticker === "ZZZZ" ? { status: "unavailable", basis: "article_close" } : market } };
}
const hostScript = buildSync({
  stdin: { contents: `
    import { AppBridge, PostMessageTransport } from "@modelcontextprotocol/ext-apps/app-bridge";
    const frame = document.getElementById("app-frame");
    window.hostCalls = [];
    const bridge = new AppBridge(null, { name: "SECTORON QA host", version: "1.0.0" }, { openLinks: {}, serverTools: {} }, { hostContext: { theme: "dark", locale: "ko-KR", displayMode: "inline" } });
    bridge.oncalltool = async query => { window.hostCalls.push(query); return (await fetch("/test/call-tool", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(query)})).json(); };
    bridge.onopenlink = async ({url}) => { if (window.denyLink) return {isError:true}; window.openedUrl = url; return {}; };
    bridge.oninitialized = async () => {
      const query = { name: "search_news_by_sector", arguments: { sector: "semiconductors", limit: 5 } };
      await bridge.sendToolInput({ arguments: query.arguments });
      await bridge.sendToolResult(await bridge.oncalltool(query));
    };
    window.hostBridge = bridge;
    await bridge.connect(new PostMessageTransport(frame.contentWindow, frame.contentWindow));
    frame.src = "/embedded";
  `, resolveDir: path.resolve(__dirname, ".."), loader: "js" }, bundle: true, write: false, format: "esm", minify: true, platform: "browser", target: "es2022",
}).outputFiles[0].text;
const classicScript = `
  window.hostCalls = [];
  window.openai = {
    theme: "light", locale: "ja-JP", toolInput: {limit:10}, toolOutput: ${JSON.stringify(result("get_latest_news", {limit:10}).structuredContent)},
    callTool: async (name, args) => { const query = {name,arguments:args}; window.hostCalls.push(query); return (await fetch("/test/call-tool", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(query)})).json(); },
    openExternal: async ({href}) => { window.openedUrl = href; }
  };
`;
const hostHTML = script => `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Isolated UI host test</title><style>body{margin:0}iframe{width:100%;height:1200px;border:0}</style><iframe title="SECTORON test app" id="app-frame" ${script ? "" : 'src="/classic-embedded"'}></iframe>${script ? '<script type="module" src="/test/host.js"></script>' : ""}`;
let standaloneCalls = 0;
const server = http.createServer(async (req, res) => {
  if (req.url.startsWith("/app")) { res.writeHead(200, { "Content-Type": "text/html" }); res.end(html); return; }
  if (req.url === "/embedded") { res.writeHead(200, { "Content-Type": "text/html" }); res.end(html); return; }
  if (req.url === "/classic-embedded") { res.writeHead(200, { "Content-Type": "text/html" }); res.end(html.toString().replace('<script type="module">', `<script>${classicScript}</script><script type="module">`)); return; }
  if (req.url === "/test/host.js") { res.writeHead(200, { "Content-Type": "application/javascript" }); res.end(hostScript); return; }
  if (["/test/mcp-host", "/test/classic-host"].includes(req.url)) { res.writeHead(200, { "Content-Type": "text/html" }); res.end(hostHTML(req.url === "/test/mcp-host")); return; }
  if (["/api/news", "/test/call-tool"].includes(req.url) && req.method === "POST") {
    if (req.url === "/api/news") standaloneCalls++;
    let body = ""; for await (const chunk of req) body += chunk;
    const query = JSON.parse(body); requests.push(query);
    res.writeHead(failNext ? 503 : 200, { "Content-Type": "application/json" });
    if (failNext) { failNext = false; res.end(JSON.stringify({ error: "fixture_failure" })); return; }
    res.end(JSON.stringify(result(query.name, query.arguments ?? {}))); return;
  }
  res.writeHead(404); res.end();
});
(async () => {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const browser = await chromium.launch({ headless: true, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}), args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ viewport: { width: 375, height: 812 }, locale: "ko-KR" });
    const errors = []; page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/app?locale=ko`);
    await page.locator(".article").first().waitFor();
    assert.equal(await page.locator(".article").count(), 5);
    assert.equal(await page.locator(".article img").count(), 0);
    assert.match(await page.locator(".market-note").first().textContent(), /실시간 시세 아님/);
    for (const width of [375, 768, 1440]) {
      await page.setViewportSize({ width, height: 950 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `horizontal overflow at ${width}`);
    }
    await page.setViewportSize({ width: 375, height: 812 });
    await page.getByRole("button", { name: "ALAB", exact: true }).click();
    await page.waitForFunction(() => document.querySelector("#results-heading")?.textContent.includes("ALAB"));
    assert.equal(requests.at(-1).name, "search_news_by_ticker");
    assert.equal(requests.at(-1).arguments.ticker, "ALAB");
    await page.getByRole("button", { name: "핵심 읽기", exact: true }).first().click();
    await page.locator(".detail-panel").waitFor();
    await page.getByRole("button", { name: "기사 목록으로" }).click();
    assert.match(await page.locator("#results-heading").textContent(), /ALAB/);
    await page.getByRole("button", { name: "최대 10건까지 보기" }).click();
    await page.waitForFunction(() => document.querySelectorAll(".article").length === 10);
    assert.equal(requests.at(-1).arguments.limit, 10);
    await page.getByRole("button", { name: "반도체", exact: true }).click();
    await page.waitForFunction(() => document.querySelector("#results-heading")?.textContent.startsWith("반도체"));
    assert.equal(requests.at(-1).arguments.sector, "semiconductors");
    failNext = true;
    await page.getByRole("button", { name: "새로 조회" }).click();
    await page.getByRole("alert").waitFor();
    await page.getByRole("button", { name: "다시 시도" }).click();
    await page.waitForFunction(() => !document.querySelector('[role="alert"]'));
    await page.getByRole("searchbox").fill("ZZZZ");
    await page.getByRole("button", { name: "검색", exact: true }).click();
    await page.waitForFunction(() => !!document.querySelector(".empty h3"));
    assert.equal(await page.locator(".index-card").count(), 0);
    await page.getByRole("combobox").selectOption("ja");
    assert.equal(await page.getAttribute("html", "lang"), "ja");
    await page.getByRole("button", { name: "最新ニュース", exact: true }).first().click();
    await page.locator(".article").first().waitFor();
    await page.screenshot({ path: "/tmp/sectoron-ui-smoke-light.png", fullPage: true });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.reload(); await page.locator(".article").first().waitFor();
    await page.screenshot({ path: "/tmp/sectoron-ui-smoke-dark.png", fullPage: true });
    const callsBeforeHostTests = standaloneCalls;
    await page.goto(`http://127.0.0.1:${server.address().port}/test/mcp-host`);
    let frame = page.frameLocator("#app-frame");
    await frame.locator(".article").first().waitFor();
    assert.match(await frame.locator("#results-heading").textContent(), /^반도체/);
    assert.equal(await frame.locator("html").getAttribute("data-theme"), "dark");
    await frame.getByRole("button", { name: "시장 브리핑", exact: true }).click();
    await page.waitForFunction(() => window.hostCalls.at(-1)?.name === "get_market_briefing");
    await frame.getByRole("button", { name: "ALAB", exact: true }).click();
    await page.waitForFunction(() => window.hostCalls.at(-1)?.arguments.ticker === "ALAB");
    await frame.getByRole("link", { name: "출처 기사" }).click();
    await page.waitForFunction(() => window.openedUrl === "https://sectoron.net/ui-test-briefing/");
    await page.evaluate(() => { window.denyLink = true; });
    await frame.getByRole("link", { name: "출처 기사" }).click();
    await frame.locator(".link-fallback input").waitFor();
    assert.equal(await frame.locator(".link-fallback input").inputValue(), "https://sectoron.net/ui-test-briefing/");
    await page.evaluate(() => window.hostBridge.sendHostContextChange({locale:"ja-JP",safeAreaInsets:{top:35,right:30,bottom:40,left:30}}));
    await frame.locator('html[lang="ja"]').waitFor();
    assert.equal(await frame.locator("html").getAttribute("data-theme"), "dark", "partial locale update preserves host theme");
    assert.equal(await frame.locator(".shell").evaluate(el => getComputedStyle(el).paddingLeft), "30px");
    await page.goto(`http://127.0.0.1:${server.address().port}/test/classic-host`);
    frame = page.frameLocator("#app-frame");
    await frame.locator(".article").first().waitFor();
    assert.equal(await frame.locator("html").getAttribute("lang"), "ja");
    assert.equal(await frame.locator(".article").count(), 10);
    await frame.getByRole("button", {name:"5件に戻す"}).waitFor();
    await frame.getByRole("button", { name: "ALAB", exact: true }).click();
    await frame.locator("#results-heading").filter({hasText:"ALAB"}).waitFor();
    assert.equal(await page.frames()[1].evaluate(() => window.hostCalls.at(-1)?.arguments.ticker), "ALAB");
    const digestArguments = {topics:["cybersecurity"],hours:48,limit:10,exclude_urls:["https://sectoron.net/previous/"]};
    await page.frames()[1].evaluate(async args => {
      const output = await window.openai.callTool("preview_daily_topic_digest", args);
      window.openai.toolInput = args;
      window.dispatchEvent(new CustomEvent("openai:set_globals", {detail:{globals:{toolInput:args,toolOutput:output.structuredContent}}}));
    }, digestArguments);
    await frame.getByRole("button", {name:"再取得",exact:true}).click();
    await frame.getByRole("button", {name:"5件に戻す"}).waitFor();
    assert.deepEqual(await page.frames()[1].evaluate(() => window.hostCalls.at(-1)), {name:"preview_daily_topic_digest",arguments:digestArguments});
    await frame.getByRole("button", {name:"5件に戻す"}).click();
    await page.frames()[1].waitForFunction(() => document.querySelectorAll(".article").length === 5);
    assert.deepEqual(await page.frames()[1].evaluate(() => window.hostCalls.at(-1)), {name:"preview_daily_topic_digest",arguments:{...digestArguments,limit:5}});
    assert.equal(standaloneCalls, callsBeforeHostTests, "embedded apps must not bypass the host with direct API calls");
    assert.deepEqual(errors, []);
    console.log("PASS: 375/768/1440 layouts, ticker/sector search, article/back, 5→10, retry, empty market, locale, untrusted text, light/dark rendering, official MCP Apps bridge and classic host bridge.");
    console.log(`Read-only fixture requests: ${requests.length}`);
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); server.close(); process.exitCode = 1; });
