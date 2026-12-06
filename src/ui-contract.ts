import { z } from "zod";

export const NEWS_UI_URI = "ui://sectoron/news-v1.html";
export const NEWS_UI_MIME = "text/html;profile=mcp-app";

const indexSchema = z.object({
	symbol: z.enum(["SOX", "SPX", "IXIC", "DJI", "RUT"]),
	name: z.string(),
	value: z.number(),
	change_pct: z.number(),
});

export const marketSnapshotSchema = z.object({
	status: z.enum(["available", "unavailable"]),
	basis: z.literal("article_close"),
	trade_date: z.string().nullable(),
	quote_timezone: z.literal("America/New_York"),
	retrieved_at: z.string(),
	source_url: z.string().nullable(),
	source_title: z.string().nullable(),
	article_published_at: z.string().nullable(),
	source_attribution: z.string(),
	indices: z.array(indexSchema),
	message: z.string().optional(),
});

const articleSchema = z.object({
	id: z.number(),
	title: z.string(),
	summary: z.string(),
	published_at: z.string(),
	url: z.string(),
	tags: z.array(z.string()),
	matched_topics: z.array(z.string()).optional(),
});

const siteGuidanceSchema = z.object({ website: z.string(), ja: z.string(), ko: z.string() });

export const newsOutputSchema = z.object({
	source: z.literal("SECTORON"),
	site_guidance: siteGuidanceSchema,
	search_scope: z.string(),
	count: z.number().int().nonnegative(),
	articles: z.array(articleSchema),
	website: z.string().optional(),
	view: z.enum(["home", "market", "latest", "search", "digest", "watchlist"]).optional(),
	market_snapshot: marketSnapshotSchema.optional(),
	news_status: z.enum(["available", "unavailable"]).optional(),
	watch_query: z
		.object({
			companies: z.array(z.string()),
			period: z.enum(["next", "this_week"]),
			since: z.string().optional(),
		})
		.optional(),
	calendar: z
		.object({
			status: z.enum(["available", "partial", "unavailable"]),
			from: z.string(),
			to: z.string(),
			time_zone: z.literal("Asia/Tokyo"),
			coverage_days: z.array(z.string()),
			url: z.string(),
			matching_events: z.number(),
			events: z.array(
				z.object({
					id: z.string(),
					kind: z.enum(["earnings", "macro"]),
					day: z.string(),
					usDate: z.string(),
					ticker: z.string().nullable(),
					title: z.string(),
					time: z.string(),
				}),
			),
		})
		.optional(),
	retrieved_at: z.string().optional(),
	ticker: z.string().optional(),
	company: z.string().optional(),
	resolved_company: z.string().nullable().optional(),
	tickers: z.array(z.string()).optional(),
	supported_companies: z.array(z.string()).optional(),
	sector: z.string().optional(),
	resolved_sector: z.string().nullable().optional(),
	supported_sectors: z.array(z.string()).optional(),
	message: z.string().optional(),
	reason: z.string().optional(),
	mode: z.literal("preview_only").optional(),
	notification_sent: z.literal(false).optional(),
	subscription_created: z.literal(false).optional(),
	since: z.string().optional(),
	until: z.string().optional(),
	topics: z.array(z.string()).optional(),
	query_arguments: z
		.object({
			topics: z.array(z.string()),
			hours: z.number().int().min(1).max(168),
			limit: z.number().int().min(1).max(10),
			exclude_urls: z.array(z.string()).max(100),
		})
		.optional(),
	excluded_url_count: z.number().int().nonnegative().optional(),
	note: z.string().optional(),
});

const sectionSchema = z.object({
	heading: z.string(),
	text: z.string(),
	truncated: z.boolean(),
	source: z.string(),
});

export const detailOutputSchema = z.object({
	source: z.literal("SECTORON"),
	url: z.string(),
	title: z.string().nullable(),
	published_at: z.string().nullable(),
	summary_type: z.literal("extractive_original_text"),
	sections: z.array(sectionSchema),
	why_important: sectionSchema.nullable(),
	why_important_status: z.enum(["found", "not_found_in_source"]),
	ai_interpretation: z.null(),
	attribution: z.string(),
	site_guidance: siteGuidanceSchema,
});

export const newsToolMeta = {
	ui: { resourceUri: NEWS_UI_URI, visibility: ["model", "app"] },
	"openai/outputTemplate": NEWS_UI_URI,
	"openai/widgetAccessible": true,
	"openai/toolInvocation/invoking": "Loading SECTORON news…",
	"openai/toolInvocation/invoked": "SECTORON news ready",
};

export const newsResourceMeta = {
	ui: {
		domain: "https://sectoron-mcp.onlyjesus5221.workers.dev",
		prefersBorder: true,
		csp: { connectDomains: [], resourceDomains: [] },
	},
	"openai/widgetDescription":
		"SECTOR ON News: recent Japanese news, source-dated market closing figures, sector and ticker navigation. All figures are article-based, not live quotes.",
	"openai/widgetPrefersBorder": true,
	"openai/widgetDomain": "https://sectoron-mcp.onlyjesus5221.workers.dev",
	"openai/widgetCSP": {
		connect_domains: [],
		resource_domains: [],
		redirect_domains: ["https://sectoron.net", "https://pocket.sectoron.net"],
	},
	"openai/ui": { availableDisplayModes: ["inline", "fullscreen"] },
};
