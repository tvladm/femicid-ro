import http from "node:http";
import net from "node:net";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { FetchError, fetchProxy, safeFetch } from "@/lib/ingestion/fetcher";

/**
 * FEMICID_FETCH_PROXY: requests go through an HTTP CONNECT tunnel. A fake
 * proxy maps the fictional host to a local server (names do not resolve
 * locally, so the proxy is what reaches them).
 */

let target: http.Server;
let proxy: net.Server;
const tunnels: string[] = [];
let refuse = false;

const listen = (server: net.Server) => new Promise<number>((r) => server.listen(0, "127.0.0.1", () => r((server.address() as AddressInfo).port)));
let proxyPort = 0;

beforeAll(async () => {
  target = http.createServer((req, res) => {
    res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
    res.end(`host=${req.headers.host} path=${req.url} ua=${req.headers["user-agent"]}`);
  });
  const targetPort = await listen(target);
  proxy = net.createServer((client) => {
    client.once("data", (chunk) => {
      const line = chunk.toString("latin1").split("\r\n")[0];
      const authority = line.split(" ")[1] ?? "";
      tunnels.push(`${line.split(" ")[0]} ${authority}`);
      if (refuse || !authority.endsWith(".fictiv.test:80")) {
        client.end("HTTP/1.1 403 Forbidden\r\n\r\n");
        return;
      }
      const upstream = net.connect(targetPort, "127.0.0.1", () => {
        client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
        upstream.pipe(client);
        client.pipe(upstream);
      });
    });
  });
  proxyPort = await listen(proxy);
});

afterAll(async () => {
  await new Promise((r) => target.close(r));
  await new Promise((r) => proxy.close(r));
});

afterEach(() => {
  delete process.env.FEMICID_FETCH_PROXY;
  delete process.env.FEMICID_TEST_FETCH_HOSTS;
  refuse = false;
  tunnels.length = 0;
});

const options = { accept: "text/plain", maxBytes: 10_000, timeoutMs: 5_000 };

describe("egress proxy", () => {
  it("is off unless configured, and accepts only http:// proxies", () => {
    expect(fetchProxy()).toBeNull();
    process.env.FEMICID_FETCH_PROXY = "socks5://127.0.0.1:1080";
    expect(() => fetchProxy()).toThrow(FetchError);
    process.env.FEMICID_FETCH_PROXY = `http://127.0.0.1:${proxyPort}`;
    expect(fetchProxy()?.port).toBe(String(proxyPort));
  });

  it("tunnels the request through CONNECT with the original host", async () => {
    process.env.FEMICID_FETCH_PROXY = `http://127.0.0.1:${proxyPort}`;
    const result = await safeFetch("http://stiri.fictiv.test/robots.txt?x=1", options);
    expect(result.status).toBe(200);
    expect(result.body.toString()).toBe("host=stiri.fictiv.test path=/robots.txt?x=1 ua=FemicidBot/1.0");
    expect(tunnels).toEqual(["CONNECT stiri.fictiv.test:80"]);
  });

  it("reports a refused tunnel as a network error", async () => {
    process.env.FEMICID_FETCH_PROXY = `http://127.0.0.1:${proxyPort}`;
    refuse = true;
    await expect(safeFetch("http://stiri.fictiv.test/", options)).rejects.toMatchObject({ code: "network", message: expect.stringContaining("403") });
  });

  it("still validates the address before using the proxy", async () => {
    process.env.FEMICID_FETCH_PROXY = `http://127.0.0.1:${proxyPort}`;
    await expect(safeFetch("http://127.0.0.1/", options)).rejects.toMatchObject({ code: "invalid_url" });
    await expect(safeFetch("http://stiri.fictiv.test:8080/", options)).rejects.toMatchObject({ code: "invalid_url" });
    expect(tunnels).toEqual([]);
  });
});
