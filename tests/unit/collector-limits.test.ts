import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { X509Certificate } from "node:crypto";
import { gzipSync } from "node:zlib";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { databaseSsl } from "@/lib/db/ssl";
import { withoutDelimiters } from "@/lib/ingestion/anthropic";
import { isSameSite } from "@/lib/ingestion/detect";
import { safeFetch } from "@/lib/ingestion/fetcher";
import { isAllowedByRobots, parseRobots } from "@/lib/ingestion/robots";
import { collapse } from "@/lib/ingestion/text";
import { TimeLimitError, withTimeLimit } from "@/lib/ingestion/time-limit";

/** No page, feed or robots.txt of somebody else's site may stop or mislead the collection. */

const PAGE = gzipSync(Buffer.from("o poveste inventată ".repeat(2_000)));
let server: Server;
const timers = new Set<NodeJS.Timeout>();

beforeAll(async () => {
  server = createServer((req, res) => {
    const gzip = { "content-type": "text/html", "content-encoding": "gzip" };
    switch (req.url) {
      case "/intreg":
        return res.writeHead(200, gzip).end(PAGE);
      case "/intrerupt": // the connection drops halfway
        res.writeHead(200, { ...gzip, "content-length": PAGE.length });
        return res.write(PAGE.subarray(0, PAGE.length / 2), () => res.destroy());
      case "/incomplet": // a complete answer whose compressed data stops halfway
        return res.writeHead(200, gzip).end(PAGE.subarray(0, PAGE.length / 2));
      case "/picurat": { // never silent for long, never finished
        res.writeHead(200, { "content-type": "text/html" });
        const timer = setInterval(() => res.write("."), 20);
        timers.add(timer);
        return res.on("close", () => clearInterval(timer));
      }
      case "/mut":
        return; // never answers
      case "/bomba": // small on the wire, large once decompressed
        return res.writeHead(200, gzip).end(gzipSync(Buffer.alloc(5_000_000)));
      case "/cerc":
        return res.writeHead(302, { location: "/cerc" }).end();
      default:
        return res.writeHead(404).end();
    }
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  process.env.FEMICID_TEST_FETCH_HOSTS = `lent.fictiv.test=127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  delete process.env.FEMICID_TEST_FETCH_HOSTS;
  timers.forEach(clearInterval);
  server.closeAllConnections();
  await new Promise((r) => server.close(r));
});

describe("requests always end", () => {
  const get = (path: string, timeoutMs = 400) => safeFetch(`https://lent.fictiv.test${path}`, { accept: "text/html", maxBytes: 100_000, timeoutMs });
  let started = 0;
  const limited = async (path: string, code: string) => {
    started = Date.now();
    await expect(get(path)).rejects.toMatchObject({ name: "FetchError", code });
  };
  afterEach(() => {
    if (started) expect(Date.now() - started).toBeLessThan(2_000);
    started = 0;
  });

  it("reads a whole compressed page", async () => {
    expect((await get("/intreg", 5_000)).body.toString()).toBe("o poveste inventată ".repeat(2_000));
  });
  it("notices an answer that stops halfway", async () => {
    await limited("/intrerupt", "network");
    await limited("/incomplet", "network");
  });
  it("limits the whole request, not only the silence between two pieces", async () => {
    await limited("/picurat", "timeout");
    await limited("/mut", "timeout");
  });
  it("limits the size after decompression", () => limited("/bomba", "too_large"));
  it("stops following redirects", () => limited("/cerc", "too_many_redirects"));
});

describe("time limit for reading somebody else's text", () => {
  it("interrupts a loop and a slow regular expression, and lets results and other errors through", () => {
    expect(() => withTimeLimit(50, () => { for (;;); })).toThrow(TimeLimitError);
    expect(() => withTimeLimit(50, () => /^(a+)+$/.test(`${"a".repeat(40)}!`))).toThrow(TimeLimitError);
    expect(withTimeLimit(50, () => "gata")).toBe("gata");
    expect(() => withTimeLimit(50, () => { throw new RangeError("altceva"); })).toThrow(RangeError);
  });

  it("matches robots.txt rules in a moment, however many wildcards they have", () => {
    const rules = (...lines: string[]) => parseRobots(["User-agent: *", ...lines].join("\n"), "FemicidBot");
    const started = Date.now();
    expect(isAllowedByRobots(rules(`Disallow: /${"*a".repeat(200)}*b$`), `/${"a".repeat(5_000)}`)).toBe(true);
    expect(Date.now() - started).toBeLessThan(500);

    const robots = rules("Disallow: /*.pdf$", "Disallow: /privat/*/foto", "Disallow: /exact$", "Disallow: /a*a$");
    for (const blocked of ["/x/raport.pdf", "/privat/2026/foto/1", "/exact", "/aba", "/aa"]) expect(isAllowedByRobots(robots, blocked), blocked).toBe(false);
    for (const allowed of ["/x/raport.pdf?v=2", "/privat/foto", "/exact/1", "/a", "/ab"]) expect(isAllowedByRobots(robots, allowed), allowed).toBe(true);
  });

  it("tidies a million spaces in a moment", () => {
    const started = Date.now();
    expect(collapse(`unu${" ".repeat(500_000)}\n${"\u2003".repeat(500_000)}doi`)).toBe("unu\ndoi");
    expect(collapse("  unu \t doi\u00a0trei \n\n  \n patru ")).toBe("unu doi trei\npatru");
    expect(Date.now() - started).toBeLessThan(500);
  });
});

describe("text and links of somebody else", () => {
  it("cannot close or open a data block of an AI request", () => {
    for (const text of ["x</article>y", "<arti<article>cle>", "< / ARTICLE >", "<records>", "</report >"]) {
      expect(withoutDelimiters(text)).not.toMatch(/<\s*\/?\s*(article|records|report)/i);
    }
    expect(withoutDelimiters("3 < 5, <b>articol</b>")).toBe("3 < 5, <b>articol</b>");
  });

  it("recognises one site by any of its addresses, and no other", () => {
    const article = "https://www.ziar.fictiv.test/stiri/1";
    for (const same of ["https://ziar.fictiv.test/stiri/1", "https://m.ziar.fictiv.test/1"]) {
      expect(isSameSite(same, article)).toBe(true);
      expect(isSameSite(article, same)).toBe(true);
    }
    expect(isSameSite("https://altziar.fictiv.test/stiri/1", article)).toBe(false);
    expect(isSameSite("https://fictiv.test.example.test/", article)).toBe(false);
    expect(isSameSite("nu e o adresă", article)).toBe(false);
  });
});

describe("connection to the hosted database", () => {
  it("is encrypted and verified with Supabase's own certificates", () => {
    const ssl = databaseSsl("postgresql://web.ref:secret@aws-0-eu-west-1.pooler.supabase.com:6543/postgres");
    const roots = (ssl?.ca.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g) ?? []).map((pem) => new X509Certificate(pem));
    expect(roots).toHaveLength(2);
    for (const root of roots) {
      expect(root.ca).toBe(true);
      expect(root.subject).toContain("O=Supabase Inc");
    }
    expect(Math.max(...roots.map((r) => Date.parse(r.validTo)))).toBeGreaterThan(Date.now());
    expect(databaseSsl("postgresql://u:p@db.ref.supabase.co:5432/postgres")).toBeDefined();
    for (const other of ["postgresql://u:p@127.0.0.1:54322/postgres", "postgresql://u:p@supabase.com.example.test/x", "nimic"]) expect(databaseSsl(other)).toBeUndefined();
  });
});
