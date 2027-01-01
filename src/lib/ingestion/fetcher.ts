import "server-only";
import { lookup as dnsLookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import type { LookupFunction, Socket } from "node:net";
import { pipeline } from "node:stream/promises";
import tls from "node:tls";
import zlib from "node:zlib";
import { getDataSource, getSiteUrl } from "@/lib/config/site";
import { isBlockedAddress } from "./net";

/**
 * Outbound HTTP client for feeds, robots.txt and article pages.
 *
 * - http(s) on the default ports only; no credentials in URLs;
 * - every resolved address must be public (checked inside the socket's own
 *   DNS lookup, so a host cannot resolve differently after the check);
 * - redirects are followed manually (at most 5), each one re-validated;
 * - response size (after decompression) and the total time of the request, body included, are capped;
 * - identifies itself with a descriptive User-Agent.
 *
 * Egress proxy (optional): FEMICID_FETCH_PROXY="http://proxy-host:port" sends
 * every request through an HTTP CONNECT tunnel, for hosts whose outbound
 * traffic must go through a proxy. The address check still runs whenever the
 * host name resolves locally; where only the proxy can resolve names, the
 * proxy is the boundary that keeps private networks out of reach. Unset by
 * default (direct connections).
 *
 * Tests: FEMICID_TEST_FETCH_HOSTS="stiri.fictiv.test=127.0.0.1:3299" maps
 * fictional host names to a local fixture server. It is ignored when the
 * site serves real data (FEMICID_DATA_SOURCE=database).
 */

export const ROBOTS_TOKEN = "FemicidBot";

export function userAgent(): string {
  const site = getSiteUrl();
  return site ? `${ROBOTS_TOKEN}/1.0 (+${new URL("/metodologie#automatizare", site).toString()})` : `${ROBOTS_TOKEN}/1.0`;
}

export type FetchErrorCode = "invalid_url" | "blocked_address" | "too_large" | "timeout" | "too_many_redirects" | "network";

export class FetchError extends Error {
  constructor(
    readonly code: FetchErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "FetchError";
  }
}

export interface FetchOptions {
  accept: string;
  maxBytes: number;
  timeoutMs: number;
  headers?: Record<string, string>;
  maxRedirects?: number;
}

export interface FetchResult {
  status: number;
  /** Final URL after redirects. */
  url: string;
  headers: Record<string, string>;
  body: Buffer;
}

function testHostMap(): Map<string, { host: string; port: number }> {
  const raw = process.env.FEMICID_TEST_FETCH_HOSTS?.trim();
  const map = new Map<string, { host: string; port: number }>();
  if (!raw || getDataSource() === "database") return map;
  for (const entry of raw.split(",")) {
    const [name, target] = entry.split("=").map((s) => s.trim());
    const [host, port] = (target ?? "").split(":");
    if (name && host && /^\d+$/.test(port ?? "")) map.set(name.toLowerCase(), { host, port: Number(port) });
  }
  return map;
}

/** Validates a URL for fetching; throws FetchError("invalid_url"). */
export function validateFetchUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new FetchError("invalid_url", "Adresă invalidă.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new FetchError("invalid_url", "Doar adrese http(s).");
  if (url.username || url.password) throw new FetchError("invalid_url", "Adresa nu poate conține credențiale.");
  if (url.port && url.port !== "80" && url.port !== "443") throw new FetchError("invalid_url", "Doar porturile standard sunt permise.");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!/^[a-z0-9.-]+\.[a-z0-9-]{2,63}$/i.test(host) || /^\d+(\.\d+){3}$/.test(host)) {
    throw new FetchError("invalid_url", "Adresa trebuie să folosească un nume de domeniu public.");
  }
  return url;
}

const safeLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { all: true, family: options.family, hints: options.hints }, (error, addresses) => {
    if (error) return callback(error, "", 4);
    const list = addresses as { address: string; family: number }[];
    if (list.length === 0 || list.some((a) => isBlockedAddress(a.address))) {
      return callback(new FetchError("blocked_address", "Adresa indică o rețea privată sau rezervată."), "", 4);
    }
    if (options.all) return (callback as unknown as (e: null, a: typeof list) => void)(null, list);
    callback(null, list[0].address, list[0].family);
  });
};

/** The configured egress proxy, or null. Only plain-HTTP CONNECT proxies. */
export function fetchProxy(): URL | null {
  const raw = process.env.FEMICID_FETCH_PROXY?.trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new FetchError("invalid_url", "FEMICID_FETCH_PROXY nu este o adresă validă.");
  }
  if (url.protocol !== "http:") throw new FetchError("invalid_url", "FEMICID_FETCH_PROXY trebuie să fie o adresă http://.");
  return url;
}

/**
 * Address check before a proxied request: refused if the name resolves
 * locally to a private or reserved address; allowed if it does not resolve
 * locally at all (the proxy resolves it).
 */
function checkResolvesPublic(hostname: string): Promise<void> {
  return new Promise((resolve, reject) => {
    dnsLookup(hostname, { all: true }, (error, addresses) => {
      if (error) return resolve();
      const list = addresses as { address: string }[];
      if (list.some((a) => isBlockedAddress(a.address))) {
        return reject(new FetchError("blocked_address", "Adresa indică o rețea privată sau rezervată."));
      }
      resolve();
    });
  });
}

const timedOut = () => new FetchError("timeout", "Timpul de așteptare a expirat.");

/** Opens a CONNECT tunnel to host:port through the proxy. */
function openTunnel(proxy: URL, host: string, port: number, signal: AbortSignal): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: proxy.hostname,
      port: Number(proxy.port || 80),
      method: "CONNECT",
      path: `${host}:${port}`,
      headers: { host: `${host}:${port}`, "user-agent": userAgent() },
      signal,
    });
    req.on("connect", (res, socket) => {
      if (res.statusCode !== 200) {
        socket.destroy();
        return reject(new FetchError("network", `Proxy-ul a refuzat conexiunea (HTTP ${res.statusCode}).`));
      }
      resolve(socket);
    });
    req.on("error", (e) => reject(signal.aborted ? timedOut() : new FetchError("network", `Proxy indisponibil: ${e.message}`)));
    req.end();
  });
}

function decompress(encoding: string | undefined): NodeJS.ReadWriteStream | null {
  switch ((encoding ?? "").trim().toLowerCase()) {
    case "gzip":
    case "x-gzip":
      return zlib.createGunzip();
    case "deflate":
      return zlib.createInflate();
    case "br":
      return zlib.createBrotliDecompress();
    default:
      return null;
  }
}

/** `signal` ends everything at the deadline, however slowly the server sends its answer. */
async function requestOnce(url: URL, options: FetchOptions, signal: AbortSignal): Promise<FetchResult> {
  const mapped = testHostMap().get(url.hostname.toLowerCase());
  const client = url.protocol === "https:" && !mapped ? https : http;
  const proxy = mapped ? null : fetchProxy();
  let tunnel: Socket | null = null;
  if (proxy) {
    await checkResolvesPublic(url.hostname);
    tunnel = await openTunnel(proxy, url.hostname, Number(url.port || (client === https ? 443 : 80)), signal);
  }
  const createConnection = tunnel
    ? () => (client === https ? tls.connect({ socket: tunnel, servername: url.hostname, ALPNProtocols: ["http/1.1"] }) : tunnel)
    : undefined;

  const res = await new Promise<http.IncomingMessage>((resolve, reject) => {
    const req = client.request(
      {
        protocol: client === https ? "https:" : "http:",
        hostname: mapped ? mapped.host : url.hostname,
        port: mapped ? mapped.port : url.port || undefined,
        path: `${url.pathname}${url.search}`,
        method: "GET",
        lookup: mapped || tunnel ? undefined : safeLookup,
        createConnection,
        servername: client === https ? url.hostname : undefined,
        headers: {
          host: url.host,
          "user-agent": userAgent(),
          accept: options.accept,
          "accept-encoding": "gzip, deflate, br",
          "accept-language": "ro,en;q=0.5",
          ...options.headers,
        },
        signal,
      },
      resolve,
    );
    req.on("error", (e) => reject(signal.aborted ? timedOut() : e instanceof FetchError ? e : new FetchError("network", `Eroare de rețea: ${e.message}`)));
    req.end();
  });

  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(res.headers)) if (v !== undefined) headers[k] = Array.isArray(v) ? v.join(", ") : v;
  const status = res.statusCode ?? 0;
  const result = (body: Buffer): FetchResult => ({ status, url: url.toString(), headers, body });
  if ((status >= 300 && status < 400) || status === 204 || status === 304) {
    res.on("error", () => {}); // its body is not wanted
    res.resume();
    return result(Buffer.alloc(0));
  }
  const tooLarge = () => new FetchError("too_large", "Răspunsul este prea mare.");
  const declared = Number(headers["content-length"]);
  if (Number.isFinite(declared) && declared > options.maxBytes * 4) {
    res.on("error", () => {});
    res.destroy();
    throw tooLarge();
  }
  const chunks: Buffer[] = [];
  let oversized = false;
  const collect = async (source: AsyncIterable<string | Buffer>) => {
    let size = 0;
    for await (const chunk of source as AsyncIterable<Buffer>) {
      size += chunk.length;
      oversized = size > options.maxBytes;
      if (oversized) throw tooLarge();
      chunks.push(chunk);
    }
  };
  const decoder = decompress(headers["content-encoding"]);
  try {
    // pipeline() also notices an answer that stops halfway; pipe() would wait for the rest for ever.
    await (decoder ? pipeline(res, decoder, collect, { signal }) : pipeline(res, collect, { signal }));
  } catch (error) {
    // pipeline() may report the stream it closed instead of the reason.
    if (oversized) throw tooLarge();
    if (signal.aborted) throw timedOut();
    throw new FetchError("network", `Răspuns invalid: ${(error as Error).message}`);
  }
  return result(Buffer.concat(chunks));
}

/** GET with SSRF protection, manual redirects, size and time limits. */
export async function safeFetch(rawUrl: string, options: FetchOptions): Promise<FetchResult> {
  const signal = AbortSignal.timeout(options.timeoutMs);
  let url = validateFetchUrl(rawUrl);
  for (let hop = 0; hop <= (options.maxRedirects ?? 5); hop++) {
    if (signal.aborted) throw timedOut();
    const result = await requestOnce(url, options, signal);
    if (result.status >= 300 && result.status < 400 && result.status !== 304) {
      const location = result.headers.location;
      if (!location) return result;
      url = validateFetchUrl(new URL(location, url).toString());
      continue;
    }
    return result;
  }
  throw new FetchError("too_many_redirects", "Prea multe redirecționări.");
}

/** Decodes a text response using the declared (or sniffed) charset. */
export function decodeText(result: FetchResult): string {
  const declared = result.headers["content-type"]?.match(/charset=["']?([\w-]+)/i)?.[1];
  const sniffed = result.body.subarray(0, 2048).toString("latin1").match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1];
  const xmlDecl = result.body.subarray(0, 200).toString("latin1").match(/<\?xml[^>]+encoding=["']([\w-]+)/i)?.[1];
  for (const label of [declared, sniffed, xmlDecl, "utf-8"]) {
    if (!label) continue;
    try {
      return new TextDecoder(label).decode(result.body);
    } catch {
      // Unknown label: try the next candidate.
    }
  }
  return result.body.toString("utf8");
}
