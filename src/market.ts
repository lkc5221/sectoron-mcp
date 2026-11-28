import { parseDocument, DomUtils } from "htmlparser2";

export type MarketIndexSymbol = "SOX" | "SPX" | "IXIC" | "DJI" | "RUT";

export type MarketIndex = {
	symbol: MarketIndexSymbol;
	name: string;
	value: number;
	change_pct: number;
};

export type MarketSnapshot = {
	status: "available" | "unavailable";
	basis: "article_close";
	trade_date: string | null;
	quote_timezone: "America/New_York";
	retrieved_at: string;
	source_url: string | null;
	source_title: string | null;
	article_published_at: string | null;
	source_attribution: string;
	indices: MarketIndex[];
	message?: string;
};

type Node = ReturnType<typeof parseDocument>["children"][number];
type Element = Extract<Node, { name: string; children: unknown[] }>;

const ATTRIBUTION =
	"SECTORON article close, not a live quote. Values are extracted from one published briefing and are not independently verified market data.";
const DAY_MS = 86_400_000;
const compact = (value: string) => value.normalize("NFKC").replace(/\s+/g, "").toLowerCase();
const nodeText = (node: Node | ReturnType<typeof parseDocument>) =>
	DomUtils.textContent(node).replace(/\s+/g, " ").trim();
const isElement = (node: Node): node is Element => "name" in node && "children" in node;

function childText(node: Element, name: string): string {
	const child = node.children.find((entry) => isElement(entry) && entry.name === name);
	return child ? DomUtils.textContent(child).trim() : "";
}

function dateOnly(year: number, month: number, day: number): string | null {
	if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
	const parsed = new Date(Date.UTC(year, month - 1, day));
	if (
		parsed.getUTCFullYear() !== year ||
		parsed.getUTCMonth() !== month - 1 ||
		parsed.getUTCDate() !== day
	)
		return null;
	return parsed.toISOString().slice(0, 10);
}

function newYorkDate(instant: number): string {
	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone: "America/New_York",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).formatToParts(new Date(instant));
	const part = (type: string) => parts.find((entry) => entry.type === type)?.value;
	return `${part("year")}-${part("month")}-${part("day")}`;
}

function indexSymbol(label: string): MarketIndexSymbol | null {
	const key = compact(label);
	// Exact labels avoid treating Nasdaq-100, ETFs or futures as cash indices.
	const aliases: Record<MarketIndexSymbol, string[]> = {
		SPX: ["s&p500", "s&p500指数", "spx"],
		IXIC: ["ナスダック総合", "ナスダック総合指数", "nasdaqcomposite", "ixic"],
		DJI: [
			"ダウ工業株30種平均",
			"ダウ工業株30種平均指数",
			"ダウ平均",
			"dowjonesindustrialaverage",
			"djia",
			"dji",
		],
		RUT: ["ラッセル2000", "ラッセル2000指数", "russell2000", "rut"],
		SOX: [
			"フィラデルフィア半導体株指数(sox)",
			"フィラデルフィア半導体指数(sox)",
			"フィラデルフィア半導体株指数",
			"フィラデルフィア半導体指数",
			"philadelphiasemiconductorindex",
			"sox",
			"sox指数",
		],
	};
	for (const [symbol, names] of Object.entries(aliases))
		if (names.includes(key)) return symbol as MarketIndexSymbol;
	return null;
}

function closeValue(value: string): number | null {
	const normalized = value.normalize("NFKC").trim();
	if (!/^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/.test(normalized)) return null;
	const number = Number(normalized.replace(/,/g, ""));
	return Number.isFinite(number) && number > 0 ? number : null;
}

function percentage(value: string): number | null {
	const normalized = value
		.normalize("NFKC")
		.replace(/\u2212/g, "-")
		.trim();
	if (!/^[+-]?\d+(?:\.\d+)?\s*%$/.test(normalized)) return null;
	const number = Number(normalized.replace(/\s*%$/, ""));
	// A missing sign is accepted only for zero: do not guess the direction.
	if (number !== 0 && !/^[+-]/.test(normalized)) return null;
	return Number.isFinite(number) && number >= -100 ? number : null;
}

/** Read an explicitly labelled US cash close date; never use publication date as the close date. */
function captionDate(caption: string, publishedAt: number, retrievedAt: number): string | null {
	const normalized = caption.normalize("NFKC");
	const publicationDay = newYorkDate(publishedAt);
	const publicationYear = Number(publicationDay.slice(0, 4));
	const knownDates = new Set<string>();
	const matches = [
		...normalized.matchAll(
			/(?:^|[。;；\n])\s*(?:米国|米東部時間)\s*(?:(\d{4})年)?(\d{1,2})月(\d{1,2})日(?:\([月火水木金土日]\))?\s*の?\s*(?:現物)?終値(?=[。;；\s]|$)/g,
		),
		...normalized.matchAll(
			/(?:^|[。;；\n])\s*(?:US|U\.S\.)\s+(?:cash|market)\s+close\s*:\s*(\d{4})-(\d{2})-(\d{2})(?=[。;；\s]|$)/gi,
		),
	];
	for (const match of matches) {
		const month = Number(match[2]);
		const day = Number(match[3]);
		// Only the year can be inferred, using proximity to the article's US publication day.
		// This handles a December 31 close in an early-January briefing without rolling it forward.
		const years = match[1] ? [Number(match[1])] : [publicationYear, publicationYear - 1];
		const candidates = years
			.map((year) => dateOnly(year, month, day))
			.filter((date): date is string => date !== null)
			.filter((date) => {
				const age = (Date.parse(publicationDay) - Date.parse(date)) / DAY_MS;
				return age >= 0 && age <= 14 && date <= newYorkDate(retrievedAt);
			});
		if (candidates.length !== 1) return null;
		knownDates.add(candidates[0]);
	}
	return knownDates.size === 1 ? [...knownDates][0] : null;
}

function tableCaption(table: Element): string {
	const own = table.children.filter((node) => isElement(node) && node.name === "caption");
	const figure =
		table.parent && isElement(table.parent) && table.parent.name === "figure"
			? table.parent
			: null;
	const adjacent = figure
		? figure.children.filter((node) => isElement(node) && node.name === "figcaption")
		: [];
	return [...own, ...adjacent].map(nodeText).join("\n");
}

type TableResult = { indices: MarketIndex[]; tradeDate: string | null; invalid: boolean };

function parseCloseTable(
	table: Element,
	publishedAt: number,
	retrievedAt: number,
): TableResult | null {
	const rows = DomUtils.findAll((node) => node.name === "tr", table.children).map((row) =>
		row.children
			.filter((node) => isElement(node) && ["td", "th"].includes(node.name))
			.map(nodeText),
	);
	let headerIndex = -1;
	let labelColumn = -1;
	let closeColumn = -1;
	let changeColumn = -1;
	for (let row = 0; row < rows.length; row++) {
		const headings = rows[row].map(compact);
		if (headings.some((heading) => /先物|futures|予想|forecast|週間|weekly/.test(heading)))
			return null;
		const label = headings.findIndex((heading) => /^(指数|株価指数|index)$/.test(heading));
		const close = headings.findIndex((heading) =>
			/^(終値|close|closinglevel|closingvalue)$/.test(heading),
		);
		const change = headings.findIndex((heading) =>
			/^(前営業日比|前営業日比\(%\)|前日比|前日比\(%\)|dailychange\(%\)|change\(%\))$/.test(
				heading,
			),
		);
		if (label >= 0 && close >= 0 && change >= 0) {
			headerIndex = row;
			labelColumn = label;
			closeColumn = close;
			changeColumn = change;
			break;
		}
	}
	if (headerIndex < 0) return null;
	const indices: MarketIndex[] = [];
	let invalid = false;
	const symbols = new Set<MarketIndexSymbol>();
	for (const cells of rows.slice(headerIndex + 1)) {
		const name = cells[labelColumn] ?? "";
		const symbol = indexSymbol(name);
		if (!symbol) continue;
		const value = closeValue(cells[closeColumn] ?? "");
		const change = percentage(cells[changeColumn] ?? "");
		if (value === null || change === null || symbols.has(symbol)) {
			invalid = true;
			continue;
		}
		symbols.add(symbol);
		indices.push({ symbol, name, value, change_pct: change });
	}
	if (!indices.length && !invalid) return null;
	const caption = tableCaption(table);
	// A futures/weekly table is not a cash-close card, even if its column names look familiar.
	if (/先物|futures|週間|weekly/i.test(caption)) invalid = true;
	return { indices, tradeDate: captionDate(caption, publishedAt, retrievedAt), invalid };
}

/**
 * Extract a source-labelled snapshot from the newest morning briefing in this RSS response.
 * A newer briefing with missing/ambiguous figures blocks fallback to an older report.
 * The function is read-only and does not request external quote data or execute source markup.
 */
export function extractMarketSnapshot(xml: string, retrievedAt: string): MarketSnapshot {
	const empty: MarketSnapshot = {
		status: "unavailable",
		basis: "article_close",
		trade_date: null,
		quote_timezone: "America/New_York",
		retrieved_at: retrievedAt,
		source_url: null,
		source_title: null,
		article_published_at: null,
		source_attribution: ATTRIBUTION,
		indices: [],
		message: "No dated morning market briefing is available in the recent RSS feed.",
	};
	try {
		const retrievedTime = Date.parse(retrievedAt);
		if (!Number.isFinite(retrievedTime)) return empty;
		const feed = parseDocument(xml, { xmlMode: true, decodeEntities: true });
		const entries = DomUtils.findAll((node) => node.name === "item", feed.children)
			.flatMap((item) => {
				try {
					const url = new URL(childText(item, "link"));
					const date = url.pathname.match(
						/^\/us-market-briefing-(\d{4})-(\d{2})-(\d{2})\/?$/,
					);
					if (
						url.protocol !== "https:" ||
						url.hostname !== "sectoron.net" ||
						url.port ||
						url.username ||
						url.password ||
						!date
					)
						return [];
					const briefingDate = dateOnly(
						Number(date[1]),
						Number(date[2]),
						Number(date[3]),
					);
					if (!briefingDate) return [];
					const publishedTime = Date.parse(childText(item, "pubDate"));
					return [
						{
							url: url.href,
							briefingDate,
							title: nodeText(parseDocument(childText(item, "title"))),
							publishedTime,
							html:
								childText(item, "content:encoded") ||
								childText(item, "description"),
						},
					];
				} catch {
					return [];
				}
			})
			.sort(
				(a, b) =>
					b.briefingDate.localeCompare(a.briefingDate) ||
					(Number.isFinite(b.publishedTime) ? b.publishedTime : 0) -
						(Number.isFinite(a.publishedTime) ? a.publishedTime : 0),
			);
		const latest = entries[0];
		if (!latest) return empty;
		const snapshot: MarketSnapshot = {
			...empty,
			source_url: latest.url,
			source_title: latest.title || null,
			article_published_at: Number.isFinite(latest.publishedTime)
				? new Date(latest.publishedTime).toISOString()
				: null,
			message: "The latest briefing does not contain one unambiguous dated cash-close table.",
		};
		if (!Number.isFinite(latest.publishedTime) || latest.publishedTime > retrievedTime)
			return snapshot;
		// Two entries claiming the same briefing date may be conflicting revisions; fail closed.
		if (entries.length > 1 && entries[1].briefingDate === latest.briefingDate) return snapshot;
		const body = parseDocument(latest.html);
		for (const node of DomUtils.findAll(
			(node) =>
				["script", "style", "iframe", "noscript"].includes(node.name) ||
				"hidden" in node.attribs ||
				node.attribs["aria-hidden"] === "true" ||
				/display\s*:\s*none|visibility\s*:\s*hidden/i.test(node.attribs.style ?? ""),
			body.children,
		))
			DomUtils.removeElement(node);
		const tables = DomUtils.findAll((node) => node.name === "table", body.children)
			.map((table) => parseCloseTable(table, latest.publishedTime, retrievedTime))
			.filter((table): table is TableResult => table !== null);
		if (
			tables.length !== 1 ||
			tables[0].invalid ||
			!tables[0].tradeDate ||
			!tables[0].indices.length
		)
			return snapshot;
		return {
			...snapshot,
			status: "available",
			trade_date: tables[0].tradeDate,
			indices: tables[0].indices,
			message:
				"Article close; see trade_date and source_url. This is not a live market quote.",
		};
	} catch {
		return empty;
	}
}
