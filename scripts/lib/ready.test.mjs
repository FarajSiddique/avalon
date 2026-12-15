import { describe, expect, it } from "vitest";
import { assetUrls, checkOnce, waitUntilReady } from "./ready.mjs";

const base = "https://pr-1-avalon.example.workers.dev";

const page = `<!DOCTYPE html><html><head>
<link rel="stylesheet" href="/assets/app-CA1q1Plc.css" data-precedence="default"/>
<link rel="modulepreload" href="/assets/index-DHWO6rnh.js" fetchPriority="low"/>
<link rel="modulepreload" href="/assets/route-KmPbftmz.js" fetchPriority="low"/>
<link rel="icon" type="image/svg+xml" href="/icon.svg"/>
<link rel="preconnect" href="https://fonts.example.com/x.css"/>
</head><body><script data-tsr-stream-part="">x</script>
<script type="module" async="" src="/assets/index-DHWO6rnh.js"></script>
</body></html>`;

function byText(a, b) {
  return a.localeCompare(b);
}

function fakeFetch(statuses) {
  const asked = [];

  const fetchUrl = async (url) => {
    const path = new URL(url).pathname;

    asked.push(path);

    const status = statuses[path] ?? 200;

    if (status === "timeout") {
      throw new Error("TimeoutError");
    }

    return new Response(path === "/" ? page : "ok", { status });
  };

  return { fetchUrl, asked };
}

function clock() {
  let time = 0;

  return {
    now: () => time,
    sleep: async (ms) => {
      time += ms;
    },
  };
}

function scripted(results) {
  let i = 0;

  return async () => {
    const result = results[Math.min(i, results.length - 1)];

    i += 1;

    return result;
  };
}

describe("assetUrls", () => {
  it("takes the page's own scripts and stylesheets once each, nothing else", () => {
    expect(assetUrls(page, base)).toEqual([
      `${base}/assets/app-CA1q1Plc.css`,
      `${base}/assets/index-DHWO6rnh.js`,
      `${base}/assets/route-KmPbftmz.js`,
    ]);
  });
  it("finds nothing in a page with no assets", () => {
    expect(assetUrls("<html><body>Error 1101</body></html>", base)).toEqual([]);
  });
});

describe("checkOnce", () => {
  it("is ok when the page, every asset and the health check answer 200", async () => {
    const { fetchUrl, asked } = fakeFetch({});
    const result = await checkOnce(fetchUrl, base);

    expect(result).toEqual({ ok: true, failures: [], checked: 5 });
    expect(asked.toSorted(byText)).toEqual([
      "/",
      "/api/health",
      "/assets/app-CA1q1Plc.css",
      "/assets/index-DHWO6rnh.js",
      "/assets/route-KmPbftmz.js",
    ]);
  });
  it("names the asset a fresh preview is not serving yet (#217: 404 and 500)", async () => {
    const { fetchUrl } = fakeFetch({
      "/assets/route-KmPbftmz.js": 404,
      "/assets/index-DHWO6rnh.js": 500,
    });
    const result = await checkOnce(fetchUrl, base);

    expect(result.ok).toBe(false);
    expect(result.failures.toSorted(byText)).toEqual([
      "GET /assets/index-DHWO6rnh.js: 500",
      "GET /assets/route-KmPbftmz.js: 404",
    ]);
  });
  it("stops at the page when / itself fails or times out", async () => {
    const { fetchUrl, asked } = fakeFetch({ "/": "timeout" });
    const result = await checkOnce(fetchUrl, base);

    expect(result).toEqual({
      ok: false,
      failures: ["GET /: Error: TimeoutError"],
    });
    expect(asked).toEqual(["/"]);
  });
  it("is not ok when the health check fails", async () => {
    const { fetchUrl } = fakeFetch({ "/api/health": 503 });

    expect((await checkOnce(fetchUrl, base)).failures).toEqual([
      "GET /api/health: 503",
    ]);
  });
});

describe("waitUntilReady", () => {
  const ok = { ok: true, failures: [] };
  const notYet = { ok: false, failures: ["GET /assets/x.js: 404"] };

  it("needs the passes in a row, so one lucky answer between failures is not enough", async () => {
    const result = await waitUntilReady({
      ...clock(),
      check: scripted([notYet, ok, notYet, ok, ok]),
      timeoutMs: 60_000,
      intervalMs: 3000,
      passesNeeded: 2,
    });

    expect(result).toEqual({ ready: true, attempts: 5, failures: [] });
  });
  it("gives up at the timeout with the last failures", async () => {
    const result = await waitUntilReady({
      ...clock(),
      check: scripted([notYet]),
      timeoutMs: 9000,
      intervalMs: 3000,
      passesNeeded: 2,
    });

    expect(result).toEqual({
      ready: false,
      attempts: 4,
      failures: ["GET /assets/x.js: 404"],
    });
  });
});
