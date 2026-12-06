const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");

function harness() {
	const tools = new Map();
	const resources = new Map();
	const lifecycle = { created: 0, closed: 0 };
	const now = Date.parse("2026-11-28T01:00:00Z");
	class TestDate extends Date {
		constructor(...args) {
			super(...(args.length ? args : [now]));
		}
		static now() {
			return now;
		}
	}
	const transpile = (source) =>
		ts.transpileModule(source, {
			compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
		}).outputText;
	const searchModule = { exports: {} };
	vm.runInNewContext(transpile(fs.readFileSync("src/search.ts", "utf8")), {
		exports: searchModule.exports,
	});
	const marketModule = { exports: {}, require, URL, Intl, Date: TestDate };
	vm.runInNewContext(transpile(fs.readFileSync("src/market.ts", "utf8")), marketModule);
	const uiContract = { exports: {}, require };
	vm.runInNewContext(transpile(fs.readFileSync("src/ui-contract.ts", "utf8")), uiContract);
	const watchModule = { exports: {}, require: name => name === "./search" ? searchModule.exports : require(name), URL, Date:TestDate, AbortSignal, TextDecoder, fetch: (...args) => context.fetch(...args) };
	vm.runInNewContext(transpile(fs.readFileSync("src/watchlist.ts", "utf8")), watchModule);
	const appHtml = fs.readFileSync("src/generated/news-app.html", "utf8");
	const item = (id, title, summary, tags, date = "Fri, 30 Oct 2026 00:00:00 GMT") =>
		`<item><title>${title}</title><description><![CDATA[${summary}]]></description><link>https://example.com/${id}</link><guid>https://example.com/?p=${id}</guid><pubDate>${date}</pubDate>${tags.map((tag) => `<category domain="ticker"><![CDATA[${tag}]]></category>`).join("")}</item>`;
	const fixture = `<rss><channel>${[
		item(1, "NVIDIA chip launch", "AI &amp; Chips", ["NVDA", "半導体", "AI &amp; Chips"]),
		item(2, "NVDA text only", "NVDA", ["NVDAX"]),
		item(3, "Google update", "data center investment", ["GOOG"]),
		item(4, "Alphabet earnings", "Cloud", ["GOOGL"]),
		item(5, "Tesla update", "EV", ["TSLA"]),
		item(6, "Security update", "ransomware", []),
		item(7, "Unrelated chipotle", "Other news", []),
		item(8, "No keywords here", "Other", ["サイバーセキュリティ"]),
		item(9, "AMD update", "Other", ["AMD"]),
		item(10, "Apple update", "Other", ["AAPL"]),
		item(11, "Microsoft update", "Other", ["MSFT"]),
		item(12, "Silicon Motion update", "Other", ["SIMO"]),
		item(13, "Anthropic product update", "Other", []),
		item(14, "SpaceX launch plan", "Other", []),
		item(15, "Broadcom update", "Other", ["AVGO"]),
		item(16, "Adobe update", "Other", ["ADBE"]),
	].join("")}</channel></rss>`;
	const context = {
		exports: {},
		Error,
		Date: TestDate,
		URL,
		Request,
		Response,
		Headers,
		AbortController,
		TextDecoder,
		TextEncoder,
		Uint8Array,
		ReadableStream,
		setTimeout,
		clearTimeout,
		fetch: async (url) => {
			assert.equal(url, "https://sectoron.net/feed/");
			return new Response(fixture, { headers: { "content-type": "application/rss+xml" } });
		},
		require: (name) => {
			if (name === "./article") return articleContext.exports;
			if (name === "./search") return searchModule.exports;
			if (name === "./watchlist") return watchModule.exports;
			if (name === "./market") return marketModule.exports;
			if (name === "./ui-contract") return uiContract.exports;
			if (name === "./generated/news-app.html") return { __esModule: true, default: appHtml };
			if (name === "zod") return require("zod");
			if (name === "@modelcontextprotocol/server")
				return {
					McpServer: class {
						constructor(info) {
							assert.equal(info.version, "1.4.0");
							lifecycle.created++;
						}
						registerTool(name, options, callback) {
							tools.set(name, { options, callback });
						}
						registerResource(name, uri, options, callback) {
							resources.set(uri, { name, uri, options, callback });
						}
						async close() {
							lifecycle.closed++;
						}
					},
				};
			if (name === "agents/mcp/server")
				return {
					createMcpHandler: (factory) => {
						factory();
						return () => new Response("MCP handler reached");
					},
				};
			throw new Error(`Unexpected import: ${name}`);
		},
	};
	const articleContext = {
		exports: {},
		require,
		URL,
		AbortController,
		TextDecoder,
		setTimeout,
		clearTimeout,
		Error,
		fetch: (...args) => context.fetch(...args),
	};
	vm.runInNewContext(transpile(fs.readFileSync("src/article.ts", "utf8")), articleContext);
	vm.runInNewContext(transpile(fs.readFileSync("src/index.ts", "utf8")), context);
	const call = async (name, args) => {
		const tool = tools.get(name);
		const result = await tool.callback(tool.options.inputSchema.parse(args));
		return { raw: result, data: JSON.parse(result.content[0].text) };
	};
	return {
		call,
		context,
		tools,
		resources,
		lifecycle,
		appHtml,
		uiContract: uiContract.exports,
		worker: context.exports.default,
		request: async (path, init) =>
			context.exports.default.fetch(
				new Request(`https://sectoron-mcp.example${path}`, init),
				{},
				{ waitUntil() {} },
			),
		search: searchModule.exports,
		article: articleContext.exports,
		articleContext,
	};
}

test("all configured company aliases and tickers resolve, including Google share classes", async () => {
	const h = harness();
	for (const company of h.search.COMPANIES) {
		for (const alias of [...company.aliases, ...company.tickers]) {
			const { data } = await h.call("search_news_by_company", { company: ` ${alias} ` });
			assert.equal(data.resolved_company, company.name);
			assert.deepEqual(data.tickers, Array.from(company.tickers));
			assert.equal(data.count, company.name === "Alphabet" ? 2 : 1);
			assert.match(data.search_scope, /Recent RSS/);
		}
	}
});

test("ticker compatibility: exact tags, normalized case, limits and no title fallback", async () => {
	const h = harness();
	const { data } = await h.call("search_news_by_ticker", { ticker: " nvda ", limit: 1 });
	assert.equal(data.count, 1);
	assert.equal(data.articles[0].id, 1);
	assert.deepEqual(data.articles[0].tags, ["NVDA", "半導体", "AI & Chips"]);
	assert.equal((await h.call("search_news_by_ticker", { ticker: "NONE" })).data.count, 0);
});

test("theme aliases search titles, summaries and categories without Latin substring false positives", async () => {
	const h = harness();
	for (const sector of h.search.SECTORS)
		for (const alias of sector.aliases) {
			const { data } = await h.call("search_news_by_sector", { sector: alias });
			assert.equal(data.resolved_sector, sector.name);
			assert.equal(data.count, sector.name === "cybersecurity" ? 2 : 1);
		}
	assert.equal(
		(await h.call("search_news_by_sector", { sector: "반도체", limit: 1 })).data.count,
		1,
	);
});

test("unknown company/theme returns explicit empty results without fetching or inventing news", async () => {
	const h = harness();
	h.context.fetch = () => {
		throw new Error("Must not fetch");
	};
	for (const [tool, args] of [
		["search_news_by_company", { company: "Unknown" }],
		["search_news_by_sector", { sector: "Unknown" }],
	]) {
		const { data } = await h.call(tool, args);
		assert.equal(data.count, 0);
		assert.deepEqual(data.articles, []);
		assert.match(data.message, /No matching/);
		assert.match(data.reason, /Unsupported/);
	}
});

test("latest news, RSS diagnostics, sorting and limits remain supported", async () => {
	const h = harness();
	const latest = (await h.call("get_latest_news", { limit: 2 })).data;
	assert.equal(latest.count, 2);
	assert.match(latest.search_scope, /Recent RSS/);
	assert.equal(latest.articles[0].summary, "AI & Chips");
	const connection = (await h.call("test_rss_connection", {})).data;
	assert.equal(connection.ok, true);
	assert.equal(connection.isRSS, true);
	h.context.fetch = async () =>
		new Response(
			"<rss><channel><item><title>Old</title><link>https://example.com/old</link><pubDate>Thu, 29 Oct 2026 00:00:00 GMT</pubDate></item><item><title>New</title><link>https://example.com/new</link><pubDate>Fri, 30 Oct 2026 00:00:00 GMT</pubDate></item></channel></rss>",
		);
	assert.equal((await h.call("get_latest_news", { limit: 1 })).data.articles[0].title, "New");
});

test("RSS searches do not silently truncate matching articles beyond 100 items", async () => {
	const h = harness();
	h.context.fetch = async () =>
		new Response(
			`<rss><channel>${Array.from({ length: 101 }, (_, i) => `<item><title>Article ${i}</title><link>https://example.com/${i}</link>${i === 100 ? "<category>NVDA</category>" : ""}</item>`).join("")}</channel></rss>`,
		);
	assert.equal((await h.call("search_news_by_company", { company: "NVIDIA" })).data.count, 1);
	assert.equal((await h.call("search_news_by_ticker", { ticker: "NVDA" })).data.count, 1);
});

test("network and invalid RSS errors remain errors, not empty search results", async () => {
	const h = harness();
	for (const response of [
		() => {
			throw new Error("network failed");
		},
		() => new Response("unavailable", { status: 503 }),
		() => new Response("<html>not RSS</html>"),
	]) {
		h.context.fetch = async () => response();
		for (const [tool, args] of [
			["get_latest_news", {}],
			["search_news_by_ticker", { ticker: "NVDA" }],
			["search_news_by_company", { company: "NVIDIA" }],
			["search_news_by_sector", { sector: "반도체" }],
		]) {
			const result = await h.tools
				.get(tool)
				.callback(h.tools.get(tool).options.inputSchema.parse(args));
			assert.equal(result.isError, true);
		}
	}
	h.context.fetch = async () => {
		throw new Error("network failed");
	};
	assert.equal((await h.tools.get("test_rss_connection").callback({})).isError, true);
});

test("supported searches with no matching RSS articles return empty results", async () => {
	const h = harness();
	h.context.fetch = async () =>
		new Response(
			"<rss><channel><item><title>Unrelated</title><link>https://example.com/unrelated</link></item></channel></rss>",
		);
	for (const [tool, args] of [
		["search_news_by_company", { company: "NVIDIA" }],
		["search_news_by_sector", { sector: "반도체" }],
	]) {
		const { raw, data } = await h.call(tool, args);
		assert.equal(raw.isError, undefined);
		assert.equal(data.count, 0);
		assert.deepEqual(data.articles, []);
		assert.match(data.message, /No matching/);
	}
});

test("tool input schemas reject invalid limits and blank new search inputs", async () => {
	const h = harness();
	await assert.rejects(h.call("search_news_by_company", { company: " ", limit: 1 }));
	await assert.rejects(h.call("search_news_by_sector", { sector: " ", limit: 1 }));
	await assert.rejects(h.call("get_latest_news", { limit: 11 }));
	await assert.rejects(h.call("search_news_by_ticker", { ticker: "NVDA", limit: 0 }));
});

test("captured real article structure yields attributed bounded section excerpts", async () => {
	const h = harness();
	const html = fs.readFileSync("tests/fixtures/sectoron-article.html", "utf8");
	h.context.fetch = async () =>
		new Response(html, { headers: { "content-type": "text/html; charset=UTF-8" } });
	const { data } = await h.call("get_article_detail", {
		url: "https://sectoron.net/example-article/",
	});
	assert.match(data.title, /Orange Cyberdefense/);
	assert.match(data.why_important.text, /大量の脅威情報/);
	assert.equal(data.why_important.source, "SECTORON original");
	assert.equal(data.ai_interpretation, null);
	assert.equal(data.summary_type, "extractive_original_text");
	assert.ok(data.sections.some((section) => section.heading === "SECTORONの視点"));
	assert.ok(data.sections.every((section) => section.text.length <= 181));
	assert.ok(data.sections.length <= 8);
	assert.ok(!JSON.stringify(data.sections).includes("Views:"));
	assert.equal(data.site_guidance.website, "https://sectoron.net");
});

test("missing importance remains absent and navigation/scripts do not become article text", () => {
	const h = harness();
	const result = h.article.extractArticle(
		'<nav>bad</nav><article id="post-1"><h1>A &amp; B</h1><div class="entry-content"><h2>ニュース概要</h2><div><p>Actual <strong>text</strong></p></div><script>bad()</script><aside><p>Sidebar text</p></aside><div class="post-views"><p>Views: 99</p></div></div></article>',
	);
	assert.equal(result.title, "A & B");
	assert.equal(result.why_important, null);
	assert.equal(result.why_important_status, "not_found_in_source");
	assert.equal(result.sections[0].text, "Actual text");
	assert.throws(
		() => h.article.extractArticle("<html>Login or security challenge</html>"),
		/markup not found/,
	);
});

test("article fetching rejects other hosts, credentials, ports and protocol before making a request", async () => {
	const h = harness();
	let calls = 0;
	h.context.fetch = async () => {
		calls++;
		throw new Error("Must not fetch");
	};
	for (const url of [
		"https://evil.example/a",
		"https://sectoron.net.evil.example/a",
		"https://sub.sectoron.net/a",
		"http://sectoron.net/a",
		"https://user:pass@sectoron.net/a",
		"https://sectoron.net:8443/a",
		"https://127.0.0.1/a",
	]) {
		await assert.rejects(h.article.fetchSource(url, "text/html"), /Only HTTPS/);
	}
	assert.equal(calls, 0);
});

test("external redirects are never fetched, safe relative redirects work and loops are bounded", async () => {
	const h = harness();
	const calls = [];
	h.context.fetch = async (url, options) => {
		calls.push(url);
		assert.equal(options.redirect, "manual");
		return new Response(null, {
			status: 302,
			headers: { location: "https://evil.example/trap" },
		});
	};
	await assert.rejects(
		h.article.fetchSource("https://sectoron.net/a", "text/html"),
		/Only HTTPS/,
	);
	assert.equal(calls.length, 1);
	calls.length = 0;
	h.context.fetch = async (url) => {
		calls.push(url);
		return calls.length === 1
			? new Response(null, { status: 301, headers: { location: "/safe" } })
			: new Response("safe");
	};
	assert.equal(
		(await h.article.fetchSource("https://sectoron.net/a", "text/html")).url,
		"https://sectoron.net/safe",
	);
	assert.equal(calls.length, 2);
	let count = 0;
	h.context.fetch = async () => {
		count++;
		return new Response(null, { status: 302, headers: { location: "/loop" } });
	};
	await assert.rejects(
		h.article.fetchSource("https://sectoron.net/a", "text/html"),
		/excessive redirects/,
	);
	assert.equal(count, 4);
});

test("response size is checked for both content-length and streamed bodies", async () => {
	const h = harness();
	h.context.fetch = async () =>
		new Response("small", { headers: { "content-length": "1000001" } });
	await assert.rejects(
		h.article.fetchSource("https://sectoron.net/a", "text/html"),
		/size limit/,
	);
	h.context.fetch = async () => new Response(new Uint8Array(1000001));
	await assert.rejects(
		h.article.fetchSource("https://sectoron.net/a", "text/html"),
		/size limit/,
	);
});

test("one deadline aborts stalled requests and stalled response bodies", async () => {
	const h = harness();
	h.articleContext.setTimeout = (callback) => setTimeout(callback, 5);
	h.context.fetch = async (_url, options) =>
		new Promise((_resolve, reject) =>
			options.signal.addEventListener("abort", () => reject(new Error("timeout"))),
		);
	await assert.rejects(h.article.fetchSource("https://sectoron.net/a", "text/html"), /timeout/);
	h.context.fetch = async (_url, options) =>
		new Response(
			new ReadableStream({
				start(controller) {
					options.signal.addEventListener("abort", () =>
						controller.error(new Error("body timeout")),
					);
				},
			}),
		);
	await assert.rejects(
		h.article.fetchSource("https://sectoron.net/a", "text/html"),
		/body timeout/,
	);
});

test("relevance precedes recency; ties use date; unrelated articles are not added to fill five", async () => {
	const h = harness();
	const item = (id, title, summary, date, tags = "NVDA") =>
		`<item><title>${title}</title><description>${summary}</description><link>https://sectoron.net/${id}</link><pubDate>${date}</pubDate><category>${tags}</category></item>`;
	h.context.fetch = async () =>
		new Response(
			`<rss><channel>${[
				item(
					"secondary",
					"Market report",
					"NVIDIA semiconductor news",
					"Fri, 30 Oct 2026 00:00:00 GMT",
				),
				item(
					"direct-old",
					"NVIDIA semiconductor update",
					"Other",
					"Wed, 28 Oct 2026 00:00:00 GMT",
				),
				item(
					"direct-new",
					"NVIDIA semiconductor launch",
					"Other",
					"Thu, 29 Oct 2026 00:00:00 GMT",
				),
				item("unrelated", "Unrelated", "Other", "Fri, 30 Oct 2026 01:00:00 GMT", "OTHER"),
			].join("")}</channel></rss>`,
		);
	for (const [tool, args] of [
		["search_news_by_company", { company: "NVIDIA" }],
		["search_news_by_ticker", { ticker: "NVDA" }],
		["search_news_by_sector", { sector: "반도체" }],
	]) {
		const { data } = await h.call(tool, args);
		assert.equal(data.count, 3);
		assert.deepEqual(
			data.articles.map((article) => article.url.split("/").pop()),
			["direct-new", "direct-old", "secondary"],
		);
		assert.equal(data.site_guidance.website, "https://sectoron.net");
	}
	const { data } = await h.call("get_latest_news", {});
	assert.equal(data.articles[0].url, "https://sectoron.net/unrelated");
});

test("article HTML type and missing body fail explicitly; RSS diagnostic preserves HTTP status", async () => {
	const h = harness();
	h.context.fetch = async () =>
		new Response("{}", { headers: { "content-type": "application/json" } });
	assert.equal(
		(await h.tools.get("get_article_detail").callback({ url: "https://sectoron.net/a" }))
			.isError,
		true,
	);
	h.context.fetch = async () => new Response("blocked", { status: 403 });
	const { data } = await h.call("test_rss_connection", {});
	assert.equal(data.status, 403);
	assert.equal(data.ok, false);
});

test("news UI tools preserve their JSON text fallback and return validated structured content", async () => {
	const h = harness();
	for (const [name, args] of [
		["open_news_home", {}],
		["get_market_briefing", {}],
		["get_latest_news", { limit: 2 }],
		["search_news_by_ticker", { ticker: "NVDA" }],
		["search_news_by_company", { company: "Google" }],
		["search_news_by_sector", { sector: "반도체" }],
		["search_news_by_sector", { sector: "Unknown" }],
		["preview_daily_topic_digest", {}],
	]) {
		const { raw, data } = await h.call(name, args);
		assert.notEqual(raw.isError, true, name);
		assert.deepEqual(JSON.parse(JSON.stringify(raw.structuredContent)), data, name);
		assert.equal(
			h.tools.get(name).options.outputSchema.safeParse(raw.structuredContent).success,
			true,
			name,
		);
	}
	const html = fs.readFileSync("tests/fixtures/sectoron-article.html", "utf8");
	h.context.fetch = async () => new Response(html, { headers: { "content-type": "text/html" } });
	const { raw, data } = await h.call("get_article_detail", {
		url: "https://sectoron.net/article/",
	});
	assert.deepEqual(JSON.parse(JSON.stringify(raw.structuredContent)), data);
	assert.equal(
		h.tools.get("get_article_detail").options.outputSchema.safeParse(raw.structuredContent)
			.success,
		true,
	);
	assert.equal(h.tools.get("test_rss_connection").options.outputSchema, undefined);
});

test("every interactive tool references a registered self-contained MCP App resource", async () => {
	const h = harness();
	const uri = "ui://sectoron/news-v1.html";
	const resource = h.resources.get(uri);
	assert.ok(resource);
	assert.equal(resource.options.mimeType, "text/html;profile=mcp-app");
	const { contents } = await resource.callback(new URL(uri));
	assert.equal(contents.length, 1);
	assert.equal(contents[0].uri, uri);
	assert.equal(contents[0].mimeType, "text/html;profile=mcp-app");
	assert.equal(typeof contents[0].text, "string");
	assert.equal(contents[0].text, h.appHtml);
	assert.match(contents[0].text, /<!doctype html>/i);
	assert.match(contents[0]._meta["openai/widgetDescription"], /not live quotes/);
	assert.deepEqual(Array.from(contents[0]._meta.ui.csp.connectDomains), []);
	for (const [name, { options }] of h.tools) {
		assert.equal(options.annotations.readOnlyHint, true, name);
		assert.equal(options.annotations.destructiveHint, false, name);
		if (name === "test_rss_connection") {
			assert.equal(options._meta, undefined);
			continue;
		}
		assert.equal(options._meta.ui.resourceUri, uri, name);
		assert.equal(options._meta["openai/outputTemplate"], uri, name);
		assert.equal(options._meta["openai/widgetAccessible"], true, name);
		assert.deepEqual(Array.from(options._meta.ui.visibility), ["model", "app"], name);
	}
});

function uiMarketFeed() {
	const quote =
		"<figure><table><thead><tr><th>指数</th><th>終値</th><th>前営業日比</th></tr></thead><tbody><tr><td>S&amp;P 500</td><td>7,000.25</td><td>+1.00%</td></tr><tr><td>SOX</td><td>9,000.10</td><td>−2.00%</td></tr></tbody></table><figcaption>米国11月27日の現物終値。比較は米国11月25日終値。</figcaption></figure>";
	const item = (slug, title, text, date, tags = []) =>
		`<item><title>${title}</title><description><![CDATA[${text}]]></description><link>https://sectoron.net/${slug}/</link><pubDate>${date}</pubDate>${tags.map((tag) => `<category>${tag}</category>`).join("")}</item>`;
	return `<rss><channel>${[
		item(
			"nvidia-chip-news",
			"NVIDIA semiconductor launch",
			"Original company news",
			"Fri, 27 Nov 2026 23:30:00 +0000",
			["NVDA"],
		),
		item(
			"us-market-briefing-2026-11-28",
			"米国市場ブリーフィング",
			quote,
			"Fri, 27 Nov 2026 23:00:00 +0000",
		),
		item(
			"us-market-premarket-2026-11-27",
			"開場前プレビュー",
			"Futures overview",
			"Fri, 27 Nov 2026 12:30:00 +0000",
		),
	].join("")}</channel></rss>`;
}

test("home and market views use one RSS response for linked article-close cards and scoped news", async () => {
	const h = harness();
	let fetches = 0;
	h.context.fetch = async () => {
		fetches++;
		return new Response(uiMarketFeed(), { headers: { "content-type": "application/rss+xml" } });
	};
	const home = (await h.call("open_news_home", {})).data;
	assert.equal(fetches, 1);
	assert.equal(home.view, "home");
	assert.equal(home.count, 3);
	assert.equal(home.market_snapshot.status, "available");
	assert.equal(home.market_snapshot.trade_date, "2026-11-27");
	assert.equal(
		home.market_snapshot.source_url,
		"https://sectoron.net/us-market-briefing-2026-11-28/",
	);
	assert.equal(home.market_snapshot.indices.find((x) => x.symbol === "SOX").change_pct, -2);
	assert.equal(home.market_snapshot.basis, "article_close");
	assert.match(home.market_snapshot.source_attribution, /not a live quote/);
	const market = (await h.call("get_market_briefing", {})).data;
	assert.equal(fetches, 2);
	assert.equal(market.view, "market");
	assert.equal(market.count, 2);
	assert.ok(
		market.articles.every((article) => /\/us-market-(briefing|premarket)-/.test(article.url)),
	);
	assert.equal((await h.call("get_market_briefing", { limit: 1 })).data.count, 1);
});

test("a filtered search keeps its result limit while deriving market data from the same full RSS", async () => {
	const h = harness();
	let fetches = 0;
	h.context.fetch = async () => {
		fetches++;
		return new Response(uiMarketFeed());
	};
	for (const [tool, args] of [
		["search_news_by_ticker", { ticker: "NVDA", limit: 1 }],
		["search_news_by_company", { company: "NVIDIA", limit: 1 }],
		["search_news_by_sector", { sector: "반도체", limit: 1 }],
	]) {
		const before = fetches;
		const { data } = await h.call(tool, args);
		assert.equal(fetches - before, 1);
		assert.equal(data.count, 1);
		assert.equal(data.articles[0].url, "https://sectoron.net/nvidia-chip-news/");
		assert.equal(data.market_snapshot.trade_date, "2026-11-27");
		assert.equal(data.market_snapshot.indices.length, 2);
	}
});

test("read-only digest preserves topic, time window, exclusion, deduplication and relevance semantics", async () => {
	const h = harness();
	const item = (slug, title, text, date) =>
		`<item><title>${title}</title><description>${text}</description><link>https://sectoron.net/${slug}/</link><pubDate>${date}</pubDate></item>`;
	const direct = item(
		"direct",
		"Semiconductor launch",
		"Other",
		"Fri, 27 Nov 2026 12:00:00 +0000",
	);
	h.context.fetch = async () =>
		new Response(
			`<rss><channel>${[
				direct,
				direct,
				item(
					"secondary",
					"Market report",
					"semiconductor",
					"Fri, 27 Nov 2026 13:00:00 +0000",
				),
				item(
					"excluded",
					"AI data center expansion",
					"Other",
					"Fri, 27 Nov 2026 14:00:00 +0000",
				),
				item("old", "Semiconductor old news", "Other", "Thu, 26 Nov 2026 12:00:00 +0000"),
				item(
					"future",
					"Semiconductor future news",
					"Other",
					"Sat, 28 Nov 2026 02:00:00 +0000",
				),
				item("unrelated", "Sports report", "Other", "Fri, 27 Nov 2026 14:30:00 +0000"),
			].join("")}</channel></rss>`,
		);
	const { data } = await h.call("preview_daily_topic_digest", {
		topics: ["semiconductors", "ai_datacenters"],
		hours: 24,
		exclude_urls: ["https://sectoron.net/excluded/"],
	});
	assert.equal(data.mode, "preview_only");
	assert.equal(data.notification_sent, false);
	assert.equal(data.subscription_created, false);
	assert.equal(data.count, 2);
	assert.equal(data.excluded_url_count, 1);
	assert.deepEqual(
		data.articles.map((article) => article.url),
		["https://sectoron.net/direct/", "https://sectoron.net/secondary/"],
	);
	assert.ok(data.articles.every((article) => article.matched_topics.includes("semiconductors")));
	assert.equal(data.since, "2026-11-27T01:00:00.000Z");
	assert.equal(data.until, "2026-11-28T01:00:00.000Z");
});

test("new entrypoint failures remain explicit tool errors with no fabricated structured data", async () => {
	const h = harness();
	h.context.fetch = async () => new Response("source unavailable", { status: 503 });
	for (const name of ["open_news_home", "get_market_briefing", "get_latest_news"]) {
		const result = await h.tools.get(name).callback({});
		assert.equal(result.isError, true);
		assert.equal(result.structuredContent, undefined);
		assert.match(result.content[0].text, /503/);
	}
	const invalid = await h.tools.get("get_market_briefing").callback({ limit: 100 });
	assert.equal(invalid.isError, true);
	assert.equal(invalid.structuredContent, undefined);
});

test("the app route serves its bundled UI with bounded browser capabilities and keeps MCP routes intact", async () => {
	const h = harness();
	for (const path of ["/app", "/app/"]) {
		const response = await h.request(path);
		assert.equal(response.status, 200);
		assert.match(response.headers.get("content-type"), /^text\/html/);
		assert.equal(response.headers.get("x-content-type-options"), "nosniff");
		assert.match(response.headers.get("content-security-policy"), /connect-src 'self'/);
		assert.match(response.headers.get("content-security-policy"), /frame-ancestors 'none'/);
		assert.equal(await response.text(), h.appHtml);
	}
	const head = await h.request("/app", { method: "HEAD" });
	assert.equal(head.status, 200);
	assert.match(head.headers.get("content-type"), /^text\/html/);
	assert.equal(await head.text(), "");
	const unsupported = await h.request("/app", { method: "POST" });
	assert.equal(unsupported.status, 405);
	assert.equal(unsupported.headers.get("allow"), "GET, HEAD");
	const challenge = await h.request("/.well-known/openai-apps-challenge");
	assert.equal(challenge.status, 200);
	assert.match(challenge.headers.get("content-type"), /^text\/plain/);
	assert.equal(challenge.headers.get("cache-control"), "no-store");
	assert.ok((await challenge.text()).length > 0);
	assert.equal(await (await h.request("/mcp")).text(), "MCP handler reached");
});

const apiInit = (name, args = {}, headers = {}) => ({
	method: "POST",
	headers: { "content-type": "application/json; charset=utf-8", ...headers },
	body: JSON.stringify({ name, arguments: args }),
});

test("same-origin app actions return the real validated tool result and close their temporary server", async () => {
	const h = harness();
	h.context.fetch = async () => new Response(uiMarketFeed());
	for (const [name, args, origin] of [
		["open_news_home", {}, "https://sectoron-mcp.example"],
		["get_market_briefing", { limit: 1 }, undefined],
		["get_latest_news", { limit: 1 }, "https://sectoron-mcp.example"],
		["search_news_by_ticker", { ticker: "NVDA", limit: 1 }, undefined],
		["search_news_by_company", { company: "NVIDIA" }, undefined],
		["search_news_by_sector", { sector: "반도체" }, undefined],
		["preview_daily_topic_digest", {}, undefined],
	]) {
		const closed = h.lifecycle.closed;
		const response = await h.request(
			"/api/news",
			apiInit(name, args, origin ? { origin } : {}),
		);
		assert.equal(response.status, 200, name);
		assert.match(response.headers.get("content-type"), /^application\/json/, name);
		assert.equal(response.headers.get("cache-control"), "no-store", name);
		assert.equal(response.headers.get("x-content-type-options"), "nosniff", name);
		assert.equal(response.headers.get("access-control-allow-origin"), null, name);
		const result = await response.json();
		assert.notEqual(result.isError, true, name);
		assert.deepEqual(result.structuredContent, JSON.parse(result.content[0].text), name);
		assert.equal(
			h.tools.get(name).options.outputSchema.safeParse(result.structuredContent).success,
			true,
			name,
		);
		assert.equal(h.lifecycle.closed, closed + 1, name);
	}
	const html = fs.readFileSync("tests/fixtures/sectoron-article.html", "utf8");
	h.context.fetch = async () => new Response(html, { headers: { "content-type": "text/html" } });
	const response = await h.request(
		"/api/news",
		apiInit("get_article_detail", { url: "https://sectoron.net/article/" }),
	);
	const detail = await response.json();
	assert.equal(response.status, 200);
	assert.equal(detail.structuredContent.summary_type, "extractive_original_text");
	assert.equal(detail.structuredContent.ai_interpretation, null);
	assert.equal(h.lifecycle.created, h.lifecycle.closed + 1);
});

test("the app API rejects cross-origin requests, unsupported methods and invalid envelopes before fetching", async () => {
	const h = harness();
	h.context.fetch = () => {
		throw new Error("Rejected requests must not fetch");
	};
	const cases = [
		[apiInit("open_news_home", {}, { origin: "https://attacker.example" }), 403],
		[apiInit("open_news_home", {}, { origin: "null" }), 403],
		[apiInit("open_news_home", {}, { "sec-fetch-site": "cross-site" }), 403],
		[{ method: "GET" }, 405],
		[{ method: "OPTIONS" }, 405],
		[apiInit("open_news_home", {}, { "content-type": "text/plain" }), 415],
		[{ method: "POST", headers: { "content-type": "application/json" } }, 400],
		[{ ...apiInit("open_news_home"), body: "not json" }, 400],
		[apiInit("test_rss_connection"), 400],
		[apiInit("publish_article"), 400],
		[{ ...apiInit("open_news_home"), body: '{"name":"open_news_home","arguments":[]}' }, 400],
		[{ ...apiInit("open_news_home"), body: '{"name":"open_news_home","admin":true}' }, 400],
	];
	for (const [init, status] of cases) {
		const response = await h.request("/api/news", init);
		assert.equal(response.status, status);
		const data = await response.json();
		assert.equal(data.isError, true);
		assert.equal(data.structuredContent, undefined);
		assert.equal(response.headers.get("access-control-allow-origin"), null);
	}
	assert.equal(h.lifecycle.created, 1);
	assert.equal(h.lifecycle.closed, 0);
});

test("the app API enforces its 8192-byte limit for declared, streamed and multibyte bodies", async () => {
	const h = harness();
	let fetches = 0;
	h.context.fetch = async () => {
		fetches++;
		return new Response(uiMarketFeed());
	};
	const init = apiInit("open_news_home");
	const exact = init.body.padEnd(8192, " ");
	const accepted = await h.request("/api/news", { ...init, body: exact });
	assert.equal(accepted.status, 200);
	assert.notEqual((await accepted.json()).isError, true);
	assert.equal(fetches, 1);
	const declared = await h.request("/api/news", {
		...init,
		headers: { ...init.headers, "content-length": "8193" },
	});
	assert.equal(declared.status, 413);
	const over = await h.request("/api/news", { ...init, body: `${exact} ` });
	assert.equal(over.status, 413);
	let cancelled = false;
	const streamed = new ReadableStream({
		start(controller) {
			controller.enqueue(new TextEncoder().encode(exact.slice(0, 4000)));
			controller.enqueue(new TextEncoder().encode(`${exact.slice(4000)} `));
		},
		cancel() {
			cancelled = true;
		},
	});
	const streamResponse = await h.request("/api/news", {
		...init,
		body: streamed,
		duplex: "half",
	});
	assert.equal(streamResponse.status, 413);
	assert.equal(cancelled, true);
	const multibyte = apiInit("search_news_by_company", { company: "가".repeat(2750) });
	assert.ok(multibyte.body.length < 8192);
	assert.ok(new TextEncoder().encode(multibyte.body).byteLength > 8192);
	assert.equal((await h.request("/api/news", multibyte)).status, 413);
	assert.equal(fetches, 1);
	assert.equal(h.lifecycle.closed, 1);
});

test("app actions retain source and validation errors as errors and close their server", async () => {
	const h = harness();
	let fetches = 0;
	h.context.fetch = async () => {
		fetches++;
		return new Response("unavailable", { status: 503 });
	};
	const response = await h.request("/api/news", apiInit("open_news_home"));
	assert.equal(response.status, 200);
	const failed = await response.json();
	assert.equal(failed.isError, true);
	assert.equal(failed.structuredContent, undefined);
	assert.match(failed.content[0].text, /503/);
	for (const [name, args] of [
		["get_market_briefing", { limit: 100 }],
		["get_article_detail", { url: "https://attacker.example/article" }],
	]) {
		const invalid = await (await h.request("/api/news", apiInit(name, args))).json();
		assert.equal(invalid.isError, true);
		assert.equal(invalid.structuredContent, undefined);
	}
	assert.equal(fetches, 1);
	assert.equal(h.lifecycle.closed, 3);
});

test("watchlist bridges RSS and live Pocket by JST month without sending company names upstream", async () => {
	const h=harness();
	const fetchRSS=h.context.fetch;
	const months=[];
	h.context.fetch=async (url,init)=>{
		if(url==="https://sectoron.net/feed/")return fetchRSS(url);
		const u=new URL(url);
		assert.equal(u.origin,"https://pocket.sectoron.net");
		assert.equal(u.pathname,"/api/calendar/v1");
		assert.deepEqual([...u.searchParams.keys()],["month"]);
		assert.equal(init.redirect,"manual");
		const month=u.searchParams.get("month");months.push(month);
		return Response.json({version:1,month,timeZone:"Asia/Tokyo",checkedAt:"2026-11-28",
			coverage:{from:"2026-11-01",to:"2026-12-31"}, events:month==="2026-12"?[
				{id:"avgo",kind:"earnings",day:"2026-12-02",usDate:"2026-12-01",ticker:"AVGO",title:"AVGO 決算発表",time:"米国引け後",at:null},
				{id:"cpi",kind:"macro",day:"2026-12-03",usDate:"2026-12-03",ticker:null,title:"米CPI",time:"22:30",at:"2026-12-03T08:30:00-05:00"},
				{id:"other",kind:"earnings",day:"2026-12-01",usDate:"2026-12-01",ticker:"OTHER",title:"OTHER",time:"時刻未定"},
			]:[]});
	};
	const {data,raw}=await h.call("get_watchlist_briefing",{companies:["ブロードコム","앤트로픽","NVDA"]});
	assert.equal(data.view,"watchlist");
	assert.equal(data.news_status,"available");
	assert.deepEqual(data.articles.map(x=>x.id).sort(),[1,13,15]);
	assert.deepEqual(months.sort(),["2026-11","2026-12"]);
	assert.equal(data.calendar.status,"available");
	assert.deepEqual(data.calendar.events.map(x=>[x.id,x.day,x.time]),[["avgo","2026-12-02","米国引け後"]]);
	assert.deepEqual(JSON.parse(JSON.stringify(raw.structuredContent)),data);
	const since=await h.call("get_watchlist_briefing",{companies:["NVDA"],since:"2026-11-01T00:00:00Z"});
	assert.equal(since.data.count,0);
	const web=await h.request("/api/news",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({name:"get_watchlist_briefing",arguments:{companies:["AVGO"]}})});
	assert.equal(web.status,200);
	assert.equal((await web.json()).structuredContent.calendar.events[0].id,"avgo");
});

test("Pocket outage keeps matched news and does not report no scheduled releases", async()=>{
	const h=harness();const fetchRSS=h.context.fetch;
	h.context.fetch=(url)=>url==="https://sectoron.net/feed/"?fetchRSS(url):Promise.resolve(new Response(null,{status:502}));
	const {data}=await h.call("get_watchlist_briefing",{companies:["Anthropic"],period:"this_week"});
	assert.equal(data.calendar.status,"unavailable");
	assert.equal(data.articles[0].id,13);
});
