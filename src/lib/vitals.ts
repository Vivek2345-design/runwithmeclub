// Page speed as real visitors meet it (Core Web Vitals). No address, account or cookie is stored with a timing.
import { z } from "zod";
import { db } from "./db";
import { routeLabel } from "./routes";

export const METRICS = {
  LCP: { label: "Largest content shown", good: 2500, poor: 4000, unit: "ms" },
  INP: { label: "Response to a tap or key", good: 200, poor: 500, unit: "ms" },
  CLS: { label: "Layout jumping", good: 0.1, poor: 0.25, unit: "" },
  FCP: { label: "First content shown", good: 1800, poor: 3000, unit: "ms" },
  TTFB: { label: "Server's first reply", good: 800, poor: 1800, unit: "ms" },
} as const;
export type Metric = keyof typeof METRICS;

export const vitalSchema = z.object({
  metric: z.enum(["LCP", "INP", "CLS", "FCP", "TTFB"]),
  value: z.number().min(0).max(600_000),
  path: z.string().startsWith("/").max(300),
  device: z.enum(["mobile", "desktop"]),
});

export async function recordVital(v: z.infer<typeof vitalSchema>) {
  await db.webVital.create({ data: { metric: v.metric, value: v.value, route: routeLabel(v.path), device: v.device } });
}

export type VitalRow = { metric: Metric; device: string; p75: number; samples: number };

/** The figure three visits in four are at or under, which is how Google judges a page. */
export async function vitalsSummary(days = 28, now = new Date()): Promise<VitalRow[]> {
  const since = new Date(now.getTime() - days * 86400000);
  const rows = await db.$queryRaw<{ metric: Metric; device: string; p75: number; samples: bigint }[]>`
    SELECT "metric", "device", percentile_cont(0.75) WITHIN GROUP (ORDER BY "value") AS p75, COUNT(*) AS samples
    FROM "WebVital" WHERE "createdAt" >= ${since} GROUP BY "metric", "device" ORDER BY "metric", "device"`;
  return rows.map((r) => ({ ...r, samples: Number(r.samples) }));
}

/** The pages where the largest content takes longest to appear. */
export async function slowestPages(days = 28, now = new Date()): Promise<{ route: string; p75: number; samples: number }[]> {
  const since = new Date(now.getTime() - days * 86400000);
  const rows = await db.$queryRaw<{ route: string; p75: number; samples: bigint }[]>`
    SELECT "route", percentile_cont(0.75) WITHIN GROUP (ORDER BY "value") AS p75, COUNT(*) AS samples
    FROM "WebVital" WHERE "createdAt" >= ${since} AND "metric" = 'LCP' GROUP BY "route" ORDER BY p75 DESC LIMIT 8`;
  return rows.map((r) => ({ ...r, samples: Number(r.samples) }));
}

export const pruneVitals = (now = new Date()) => db.webVital.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - 35 * 86400000) } } });
