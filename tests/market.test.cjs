const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");

const moduleContext = { exports: {}, require, URL, Intl };
vm.runInNewContext(
	ts.transpileModule(fs.readFileSync("src/market.ts", "utf8"), {
		compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
	}).outputText,
	moduleContext,
);
const extract = (xml, at = "2026-11-28T01:00:00Z") =>
	JSON.parse(JSON.stringify(moduleContext.exports.extractMarketSnapshot(xml, at)));

// Small synthetic examples test extraction semantics, not actual market prices.
const basicRows = [
	["S&amp;P 500", "7,000.25", "+1.60%"],
	["ナスダック総合", "24,000.50", "−2.31%"],
	["ダウ工業株30種平均", "50,000.75", "0.00%"],
	["ラッセル2000", "2,700.00", "＋1.71％"],
	["フィラデルフィア半導体株指数（SOX）", "9,000.10", "+4.69%"],
];
const table = (
	rows = basicRows,
	caption = "米国11月27日の現物終値。比較は米国11月25日終値。",
	headings = ["指数", "終値", "前営業日比"],
) =>
	`<figure><table><thead><tr>${headings.map((x) => `<th>${x}</th>`).join("")}</tr></thead><tbody>${rows.map((row) => `<tr>${row.map((x) => `<td>${x}</td>`).join("")}</tr>`).join("")}</tbody></table><figcaption>${caption}</figcaption></figure>`;
const item = (html = table(), opts = {}) =>
	`<item><title>${opts.title || "2026年11月28日 米国市場ブリーフィング"}</title><link>${opts.url || `https://sectoron.net/us-market-briefing-${opts.day || "2026-11-28"}/`}</link><pubDate>${opts.published || "Fri, 27 Nov 2026 23:00:00 +0000"}</pubDate><description><![CDATA[${html}]]></description>${opts.content ? `<content:encoded><![CDATA[${opts.content}]]></content:encoded>` : ""}</item>`;
const feed = (...entries) =>
	`<rss xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel>${entries.join("")}</channel></rss>`;

test("extracts only a source-labelled table, normalizes explicit signs, and keeps comparison dates separate", () => {
	const data = extract(feed(item()));
	assert.equal(data.status, "available");
	assert.equal(data.trade_date, "2026-11-27");
	assert.equal(data.basis, "article_close");
	assert.equal(data.quote_timezone, "America/New_York");
	assert.equal(data.article_published_at, "2026-11-27T23:00:00.000Z");
	assert.equal(data.retrieved_at, "2026-11-28T01:00:00Z");
	assert.equal(data.source_url, "https://sectoron.net/us-market-briefing-2026-11-28/");
	assert.deepEqual(
		data.indices.map((x) => x.symbol),
		["SPX", "IXIC", "DJI", "RUT", "SOX"],
	);
	assert.equal(data.indices.find((x) => x.symbol === "SOX").value, 9000.1);
	assert.equal(data.indices.find((x) => x.symbol === "IXIC").change_pct, -2.31);
	assert.equal(data.indices.find((x) => x.symbol === "DJI").change_pct, 0);
	assert.equal(data.indices.find((x) => x.symbol === "RUT").change_pct, 1.71);
});

test("the latest briefing with missing data prevents fallback to an older one", () => {
	const older = item(table(), {
		day: "2026-11-27",
		published: "Thu, 26 Nov 2026 23:00:00 +0000",
	});
	const latest = item("<p>米国市場は休場です。</p>");
	const data = extract(feed(older, latest));
	assert.equal(data.status, "unavailable");
	assert.equal(data.source_url, "https://sectoron.net/us-market-briefing-2026-11-28/");
	assert.deepEqual(data.indices, []);
});

test("publication date and article title never substitute for a missing or invalid trade date", () => {
	for (const caption of [
		"基準日時は不明です。",
		"米国11月31日の現物終値。",
		"比較は米国11月25日終値。",
		"米国11月28日の現物終値。",
		"米国1月27日の現物終値。",
	])
		assert.equal(extract(feed(item(table(basicRows, caption)))).status, "unavailable", caption);
});

test("December closes resolve to the previous year in January, using the explicit month and day", () => {
	const data = extract(
		feed(
			item(table(basicRows, "米国12月31日の現物終値。"), {
				day: "2027-01-02",
				published: "Fri, 01 Jan 2027 23:00:00 +0000",
			}),
		),
		"2027-01-02T01:00:00Z",
	);
	assert.equal(data.status, "available");
	assert.equal(data.trade_date, "2026-12-31");
});

test("explicit full-year date and an English cash-close caption are supported", () => {
	for (const caption of ["米国2026年11月27日の現物終値。", "US cash close: 2026-11-27"])
		assert.equal(extract(feed(item(table(basicRows, caption)))).trade_date, "2026-11-27");
});

test("future, weekly, Nasdaq-100 and ETF data are not passed off as the cash index", () => {
	assert.equal(
		extract(feed(item(table(basicRows, "米国11月27日の現物終値。先物。")))).status,
		"unavailable",
	);
	assert.equal(
		extract(feed(item(table(basicRows, "米国11月27日の現物終値。週間騰落率。")))).status,
		"unavailable",
	);
	assert.equal(
		extract(feed(item(table(basicRows, undefined, ["指数先物", "終値", "前営業日比"])))).status,
		"unavailable",
	);
	const data = extract(
		feed(
			item(
				table([
					["ナスダック100", "10,000.00", "+1.00%"],
					["QQQ", "500.00", "+1.00%"],
					["SOXX", "300.00", "+1.00%"],
					basicRows[4],
				]),
			),
		),
	);
	assert.equal(data.status, "available");
	assert.deepEqual(
		data.indices.map((x) => x.symbol),
		["SOX"],
	);
});

test("ambiguous close tables or duplicate index rows are unavailable rather than combined", () => {
	for (const html of [
		table() + table(),
		table() + table([["SOX", "8,100.00", "-2.00%"]]),
		table([...basicRows, ["SOX", "8,100.00", "-2.00%"]]),
		table() + table(basicRows, "基準日なし"),
	])
		assert.equal(extract(feed(item(html))).status, "unavailable");
});

test("conflicting explicit close dates in a caption are unavailable", () => {
	assert.equal(
		extract(feed(item(table(basicRows, "米国11月27日の現物終値。米国11月25日の現物終値。"))))
			.status,
		"unavailable",
	);
});

test("malformed prices, missing percentages and unknown positive directions fail closed", () => {
	for (const row of [
		["SOX", "9,00.10", "+4.69%"],
		["SOX", "0", "+4.69%"],
		["SOX", "9,000.10", "4.69%"],
		["SOX", "9,000.10", "+4.69"],
		["SOX", "9,000.10", "−"],
		["SOX", "9,000.10", "-101%"],
	])
		assert.equal(extract(feed(item(table([row])))).status, "unavailable", row.join(" / "));
});

test("stale feed content retains its trade date and article attribution without a live/latest claim", () => {
	const data = extract(feed(item()), "2026-12-10T01:00:00Z");
	assert.equal(data.status, "available");
	assert.equal(data.trade_date, "2026-11-27");
	assert.equal(data.basis, "article_close");
	assert.match(data.source_attribution, /not a live quote/);
	assert.match(data.message, /not a live market quote/);
});

test("hidden or executable markup cannot provide or override quote rows", () => {
	const hidden = `<div hidden>${table([["SOX", "1.00", "+99.00%"]])}</div>`;
	const script = `<script>${table([["SOX", "1.00", "+99.00%"]])}</script>`;
	const data = extract(feed(item(hidden + script + table())));
	assert.equal(data.status, "available");
	assert.equal(data.indices.find((x) => x.symbol === "SOX").value, 9000.1);
});

test("unrelated, premarket and external-origin feed entries never become a quote source", () => {
	for (const url of [
		"https://sectoron.net/us-market-premarket-2026-11-28/",
		"https://evil.example/us-market-briefing-2026-11-28/",
		"https://sectoron.net.evil.example/us-market-briefing-2026-11-28/",
		"http://sectoron.net/us-market-briefing-2026-11-28/",
		"https://user:pass@sectoron.net/us-market-briefing-2026-11-28/",
	]) {
		const data = extract(feed(item(table(), { url })));
		assert.equal(data.status, "unavailable");
		assert.equal(data.source_url, null);
	}
});

test("invalid/future publication metadata or duplicate briefing revisions do not fall back", () => {
	assert.equal(extract(feed(item(table(), { published: "not a date" }))).status, "unavailable");
	assert.equal(
		extract(feed(item(table(), { published: "Sat, 28 Nov 2026 23:00:00 +0000" }))).status,
		"unavailable",
	);
	assert.equal(extract(feed(item(), item())).status, "unavailable");
});

test("full content is preferred to an excerpt and malformed/unstructured RSS never invents a quote", () => {
	assert.equal(
		extract(feed(item("<p>記事の抜粋</p>", { content: table() }))).status,
		"available",
	);
	assert.equal(
		extract(feed(item("SOX 9,000.10 +4.69% 米国11月27日の現物終値。"))).status,
		"unavailable",
	);
	assert.equal(extract("invalid RSS").status, "unavailable");
	assert.equal(extract(feed(item()), "not a time").status, "unavailable");
});
