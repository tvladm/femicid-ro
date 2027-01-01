import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AdminUser } from "@/lib/auth/types";
import { createAdministrator, createTestDatabase, type TestDatabase } from "./db";

/**
 * What the collection does with a source that misbehaves, against a throwaway
 * database and two fictional sites. Nothing here describes a real event.
 */

let db: TestDatabase;
let admin: AdminUser;
let site: Server;
let sourceId: string;
const requests: string[] = [];
/** What the database says while a page is being read. */
const meanwhile: Record<string, Record<string, unknown>> = {};

let pipeline: typeof import("@/lib/ingestion/pipeline");
let pool: typeof import("@/lib/db/pool");

const SITE = "https://www.cinstit.fictiv.test";
const TITLE = "Știre fictivă: Femeie ucisă de soț în comuna inventată";
const page = (body: string) => `<!doctype html><html lang="ro"><head><title>${TITLE}</title></head><body><article><h1>${TITLE}</h1><p>${body}</p></article></body></html>`;
const item = (url: string, title = TITLE) => `<item><title>${title}</title><link>${url}</link><pubDate>${new Date().toUTCString()}</pubDate></item>`;
const LINKS = [
  `${SITE}/stiri/proprie`,
  "https://m.cinstit.fictiv.test/stiri/mobil",
  "https://strain.fictiv.test/reclama",
  `${SITE}/stiri/trimite-afara`,
];

beforeAll(async () => {
  db = await createTestDatabase();
  admin = await createAdministrator(db, "admin");
  site = createServer(async (req, res) => {
    const address = `${req.headers.host} ${req.url}`;
    requests.push(address);
    if (req.url === "/feed.xml") {
      meanwhile.feed = (await db.admin.query("select consecutive_failures, next_check_at > now() as later from femicid.news_sources")).rows[0];
      return res.writeHead(200, { "content-type": "application/rss+xml" }).end(`<rss version="2.0"><channel><title>Ziar fictiv</title>${LINKS.map((l) => item(l)).join("")}</channel></rss>`);
    }
    if (req.url === "/stiri/proprie") {
      meanwhile.article = (
        await db.admin.query("select attempts, next_attempt_at > now() as later from femicid.candidate_articles where url like '%/stiri/proprie'")
      ).rows[0];
      return res.writeHead(200, { "content-type": "text/html" }).end(page("Poveste inventată pentru teste: o femeie a fost ucisă de soțul ei."));
    }
    if (req.url === "/stiri/mobil" && req.headers.host?.startsWith("m.")) return res.writeHead(301, { location: `${SITE}/stiri/mobil` }).end();
    if (req.url === "/stiri/mobil") return res.writeHead(200, { "content-type": "text/html" }).end(page("Altă poveste inventată pentru teste."));
    if (req.url === "/stiri/trimite-afara") return res.writeHead(302, { location: "https://strain.fictiv.test/reclama" }).end();
    if (req.url === "/reclama") return res.writeHead(200, { "content-type": "text/html" }).end(page("O femeie a fost ucisă de soț, spune o pagină străină, inventată pentru teste."));
    return res.writeHead(404).end();
  });
  await new Promise<void>((r) => site.listen(0, "127.0.0.1", r));
  const port = (site.address() as AddressInfo).port;
  Object.assign(process.env, {
    DATABASE_URL: db.appUrl,
    FEMICID_DATA_SOURCE: "database-demo",
    FEMICID_TEST_FETCH_HOSTS: ["www.cinstit", "m.cinstit", "strain"].map((h) => `${h}.fictiv.test=127.0.0.1:${port}`).join(","),
  });
  delete process.env.FEMICID_AI_PROVIDER;
  await db.admin.query("update femicid.ingestion_settings set min_host_interval_seconds = 1");
  pipeline = await import("@/lib/ingestion/pipeline");
  pool = await import("@/lib/db/pool");
  sourceId = await (await import("@/lib/ingestion/sources")).createSource(admin, {
    name: "Ziarul Cinstit (fictiv)",
    kind: "rss",
    feedUrl: `${SITE}/feed.xml`,
    homepageUrl: `${SITE}/`,
    searchQuery: null,
    linkPattern: null,
    scope: null,
    countyCode: null,
    enabled: true,
    monitor: true,
    termsChecked: true,
    pollIntervalHours: 1,
    maxItemsPerRun: 50,
    notes: null,
  });
}, 60_000);

afterAll(async () => {
  await pool?.getPool().end();
  await db?.drop();
  await new Promise((r) => site?.close(r));
});

const run = () => pipeline.runSync({ trigger: "manual", triggeredBy: admin.userId });
const articles = async () =>
  (await db.admin.query("select url, status, attempts, next_attempt_at, last_error from femicid.candidate_articles order by url")).rows as {
    url: string;
    status: string;
    attempts: number;
    next_attempt_at: string | null;
    last_error: string | null;
  }[];

describe("links of a source", () => {
  it("must lead to the source's own site, also after redirects", async () => {
    const summary = await run();
    expect(summary).toMatchObject({ itemsSeen: 3, candidatesCreated: 3, failures: 1, aiStopped: false });

    const found = Object.fromEntries((await articles()).map((a) => [a.url, a]));
    expect(Object.keys(found)).toHaveLength(3);
    expect(Object.keys(found).some((url) => url.includes("strain"))).toBe(false);
    expect(found[`${SITE}/stiri/proprie`].status).toBe("pending_review");
    expect(found["https://m.cinstit.fictiv.test/stiri/mobil"].status).not.toBe("failed");
    expect(found[`${SITE}/stiri/trimite-afara`]).toMatchObject({ status: "failed", last_error: "Adresa articolului duce la alt site." });

    const { rows } = await db.admin.query("select log from femicid.ingestion_runs where id = $1", [summary.runId]);
    expect(JSON.stringify(rows[0].log)).toContain("1 legătură către alte site-uri, ignorate.");
  }, 60_000);
});

describe("a page or feed that stops the whole run", () => {
  it("was already counted as a failure, and forgotten once read", async () => {
    expect(meanwhile.feed).toEqual({ consecutive_failures: 1, later: true });
    expect(meanwhile.article).toEqual({ attempts: 1, later: true });
    const { rows } = await db.admin.query("select consecutive_failures from femicid.news_sources where id = $1", [sourceId]);
    expect(rows[0].consecutive_failures).toBe(0);
    expect((await articles()).find((a) => a.url.endsWith("/proprie"))).toMatchObject({ attempts: 0, next_attempt_at: null });
  });

  it("is given up after too many attempts, without being read again", async () => {
    await db.admin.query(
      "update femicid.candidate_articles set status = 'queued', attempts = $1, next_attempt_at = null, locked_until = null where url like '%/stiri/proprie'",
      [pipeline.MAX_ATTEMPTS],
    );
    requests.length = 0;
    await run();
    expect(requests.filter((r) => r.endsWith("/stiri/proprie"))).toEqual([]);
    expect((await articles()).find((a) => a.url.endsWith("/proprie"))).toMatchObject({
      status: "failed",
      last_error: "Articolul a oprit colectarea de mai multe ori.",
    });
  }, 60_000);
});

describe("one run at a time", () => {
  it("lets only one of two simultaneous runs work", async () => {
    const both = await Promise.all([run(), run()]);
    expect(both.map((r) => r.status).sort()).toEqual(["skipped", "succeeded"]);
  }, 60_000);

  it("waits for an active run, and takes over from one that was cut off", async () => {
    const { rows } = await db.admin.query("insert into femicid.ingestion_runs (trigger) values ('schedule') returning id");
    const waiting = await run();
    expect(waiting).toMatchObject({ runId: null, status: "skipped" });
    expect(waiting.message).toContain("în desfășurare");

    await db.admin.query("update femicid.ingestion_runs set started_at = now() - interval '10 minutes' where id = $1", [rows[0].id]);
    expect((await run()).status).toBe("succeeded");
    const { rows: old } = await db.admin.query("select status, finished_at from femicid.ingestion_runs where id = $1", [rows[0].id]);
    expect(old[0].status).toBe("failed");
    expect(old[0].finished_at).not.toBeNull();
  }, 60_000);
});
