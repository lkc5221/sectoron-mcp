import { z } from "zod";
import { normalize, resolveCompany, matchesTicker, matchesSector } from "./search";

const POCKET = "https://pocket.sectoron.net";
const day = z
	.string()
	.regex(/^20\d\d-\d\d-\d\d$/)
	.refine((s) => {
		const d = new Date(s + "T00:00:00Z");
		return Number.isFinite(+d) && d.toISOString().slice(0, 10) === s;
	});
const pocketRow = z.object({
	id: z.string().min(1).max(140),
	kind: z.enum(["earnings", "macro"]),
	day,
	usDate: day,
	ticker: z.string().max(24).nullable(),
	title: z.string().max(300),
	time: z.string().max(80),
	at: z.string().nullable().optional(),
	dayUnconfirmed: z.boolean().optional(),
});
const feedSchema = z.object({
	version: z.literal(1),
	timeZone: z.literal("Asia/Tokyo"),
	month: z.string(),
	checkedAt: day,
	coverage: z.object({ from: day, to: day }),
	events: z.array(pocketRow).max(750),
});

export const watchInput = z.object({
	companies: z
		.array(z.string().trim().min(1).max(60))
		.min(1)
		.max(5)
		.describe(
			"Company names or ticker symbols only; never include positions, personal details, or balances.",
		),
	period: z.enum(["next", "this_week"]).default("next"),
	since: z.iso
		.datetime({ offset: true })
		.optional()
		.describe(
			"Optional previous-check timestamp supplied by the user; never infer it from missing history.",
		),
});

type WatchArticle = {
	id: number;
	title: string;
	summary: string;
	published_at: string;
	url: string;
	tags: string[];
};
type Target = { name: string; tickers: string[]; aliases: string[] };
export function watchTargets(companies: string[]): Target[] {
	const entries = companies.map((raw) => {
		const known = resolveCompany(raw);
		if (known) return known;
		if (
			/^[A-Za-z]{1,5}(?:\.[A-Za-z])?$/.test(raw) &&
			(raw === raw.toUpperCase() || raw.length <= 3)
		)
			return { name: raw.toUpperCase(), tickers: [raw.toUpperCase()], aliases: [] };
		return { name: raw, tickers: [], aliases: [raw] };
	});
	return [...new Map(entries.map((t) => [normalize(t.name), t])).values()];
}

export function watchArticles(articles: WatchArticle[], targets: Target[], since?: string) {
	const unique = new Map<string, WatchArticle>();
	for (const a of articles) {
		if (
			!Number.isFinite(Date.parse(a.published_at)) ||
			(since && Date.parse(a.published_at) <= Date.parse(since))
		)
			continue;
		const titleOnly = { title: a.title, summary: "", tags: a.tags };
		if (
			!targets.some((t) =>
				t.tickers.length
					? matchesTicker(a.tags, t.tickers)
					: t.aliases.some(
							(alias) =>
								normalize(alias).length >= 3 && matchesSector(titleOnly, [alias]),
						),
			)
		)
			continue;
		const u = new URL(a.url);
		u.search = "";
		u.hash = "";
		u.pathname = u.pathname.replace(/\/$/, "");
		if (!unique.has(u.href)) unique.set(u.href, a);
	}
	return [...unique.values()]
		.sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at))
		.slice(0, 3);
}

function jstDate(d: Date) {
	return new Date(+d + 9 * 3600000).toISOString().slice(0, 10);
}
function add(d: string, n: number) {
	return new Date(Date.parse(d + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
}
async function fixedPocketRead(month: string) {
	const signal = AbortSignal.timeout(5000);
	const res = await fetch(POCKET + "/api/calendar/v1?month=" + month, {
		redirect: "manual",
		signal,
		headers: { accept: "application/json" },
	});
	if (!res.ok || !res.body || Number(res.headers.get("content-length")) > 262144) {
		await res.body?.cancel();
		throw Error("Pocket calendar unavailable");
	}
	const reader = res.body.getReader(),
		decoder = new TextDecoder();
	let text = "",
		size = 0;
	try {
		for (;;) {
			const { value, done } = await reader.read();
			if (done) break;
			size += value.byteLength;
			if (size > 262144) {
				await reader.cancel();
				throw Error("Pocket calendar response too large");
			}
			text += decoder.decode(value, { stream: true });
		}
		text += decoder.decode();
	} finally {
		reader.releaseLock();
	}
	const data = feedSchema.parse(JSON.parse(text));
	if (data.month !== month || data.coverage.from > data.coverage.to)
		throw Error("Pocket calendar month mismatch");
	return data;
}

export async function watchSchedule(
	targets: Target[],
	period: "next" | "this_week",
	now = new Date(),
) {
	const today = jstDate(now);
	const weekday = new Date(today + "T00:00:00Z").getUTCDay();
	const monday = add(today, -((weekday + 6) % 7));
	const first = period === "next" ? today : monday;
	const last = add(first, 6);
	const days = Array.from({ length: 7 }, (_, i) => add(first, i));
	const months = [...new Set(days.map((d) => d.slice(0, 7)))];
	const feeds = await Promise.all(months.map((m) => fixedPocketRead(m).catch(() => null)));
	const monthFeeds = new Map(months.map((m, i) => [m, feeds[i]]));
	const eligible = (d: string) => {
		const f = monthFeeds.get(d.slice(0, 7));
		return Boolean(f && d >= f.coverage.from && d <= f.coverage.to);
	};
	const covered = days.filter(eligible);
	const tickers = targets.flatMap((t) => t.tickers);
	const events = feeds
		.flatMap((f, i) =>
			(f?.events ?? []).filter((e) => e.day.startsWith(months[i]) && eligible(e.day)),
		)
		.filter((e) => e.day >= first && e.day <= last && !e.dayUnconfirmed)
		.filter((e) => period !== "next" || !e.at || Date.parse(e.at) >= +now)
		.filter((e) =>
			e.kind === "earnings"
				? matchesTicker([e.ticker ?? ""], tickers)
				: /FOMC|(?:^|[^A-Z])(?:CPI|PCE)(?:$|[^A-Z])|雇用統計|消費者物価指数/i.test(e.title),
		)
		.sort(
			(a, b) =>
				a.day.localeCompare(b.day) ||
				(a.at && b.at
					? Date.parse(a.at) - Date.parse(b.at)
					: Number(Boolean(b.at)) - Number(Boolean(a.at))),
		);
	const unique = [...new Map(events.map((e) => [e.id, e])).values()];
	const listed =
		period === "next"
			? [unique.find((e) => e.kind === "earnings") ?? unique[0]].filter(
					(e) => e !== undefined,
				)
			: unique.slice(0, 10);
	return {
		status: !feeds.some(Boolean)
			? "unavailable"
			: covered.length === days.length
				? "available"
				: "partial",
		from: first,
		to: last,
		time_zone: "Asia/Tokyo",
		coverage_days: covered,
		url:
			POCKET +
			"/calendar?view=week&date=" +
			(listed[0]?.day ?? first) +
			(listed[0] ? "&focus=" + listed[0].day + "#schedule" : ""),
		events: listed.map(({ id, kind, day, usDate, ticker, title, time }) => ({
			id,
			kind,
			day,
			usDate,
			ticker,
			title,
			time,
		})),
		matching_events: unique.length,
	};
}
