import { describe, expect, it } from "vitest";
import { assetUrls, checkOnce, chunkUrls, waitUntilReady } from "./ready.mjs";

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

const routeChunk = [
  'const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["assets/engine-CdeMvxmV.js","assets/icons-DlE-zIBL.js","assets/room-CzSWvlLG.css"])))=>i.map(i=>d[i]);',
  'import{a as e}from"./constants-CGTeW9vi.js";',
  "e(async()=>{let{mountStarTable:e}=await import(`./engine-CdeMvxmV.js`);return{mountStarTable:e}});",
  'new Worker("./worker.js");fetch("https://cdn.example.com/assets/x-12345678.js");',
].join("");

function fakeFetch(statuses, bodies = {}) {
  const asked = [];

  const fetchUrl = async (url) => {
    const path = new URL(url).pathname;

    asked.push(path);

    const status = statuses[path] ?? 200;

    if (status === "timeout") {
      throw new Error("TimeoutError");
    }

    const body = path === "/" ? page : (bodies[path] ?? "ok");

    return new Response(body, { status });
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

describe("chunkUrls", () => {
  it("finds the chunks a built script loads later, in Vite's two spellings, and nothing else", () => {
    expect(chunkUrls(routeChunk, `${base}/assets/route-KmPbftmz.js`)).toEqual([
      `${base}/assets/engine-CdeMvxmV.js`,
      `${base}/assets/icons-DlE-zIBL.js`,
      `${base}/assets/room-CzSWvlLG.css`,
      `${base}/assets/constants-CGTeW9vi.js`,
    ]);
  });
});

describe("checkOnce", () => {
  it("follows a linked script to the chunk it imports later (#217: engine-*.js 404)", async () => {
    const { fetchUrl, asked } = fakeFetch(
      { "/assets/engine-CdeMvxmV.js": 404 },
      { "/assets/route-KmPbftmz.js": routeChunk },
    );
    const result = await checkOnce(fetchUrl, base);

    expect(result.ok).toBe(false);
    expect(result.failures).toEqual(["GET /assets/engine-CdeMvxmV.js: 404"]);
    expect(asked).toContain("/assets/constants-CGTeW9vi.js");
    expect(result.checked).toBe(9);
  });
  it("stops following chunks at the limit, so a chain of references cannot run away", async () => {
    const bodies = { "/assets/route-KmPbftmz.js": '"./c0-AAAAAAAA.js"' };

    for (let i = 0; i < 50; i += 1) {
      bodies[`/assets/c${i}-AAAAAAAA.js`] = `"./c${i + 1}-AAAAAAAA.js"`;
    }

    const { fetchUrl, asked } = fakeFetch({}, bodies);
    const result = await checkOnce(fetchUrl, base, { maxAssets: 10 });

    expect(result.ok).toBe(true);
    expect(result.checked).toBe(12);
    expect(asked.filter((path) => path.startsWith("/assets/c"))).toHaveLength(
      7,
    );
  });
  it("waits for the version the deploy reported, not the one before it", async () => {
    const old = fakeFetch(
      {},
      { "/api/health": '{"status":"ok","version":"old-version"}' },
    );
    const fresh = fakeFetch(
      {},
      { "/api/health": '{"status":"ok","version":"new-version"}' },
    );

    expect(
      (await checkOnce(old.fetchUrl, base, { expectVersion: "new-version" }))
        .failures,
    ).toEqual([
      "GET /api/health: version old-version, waiting for new-version",
    ]);
    expect(
      (await checkOnce(fresh.fetchUrl, base, { expectVersion: "new-version" }))
        .ok,
    ).toBe(true);
  });
  it("treats a version id with or without hyphens, in either case, as the same", async () => {
    const { fetchUrl } = fakeFetch(
      {},
      {
        "/api/health":
          '{"status":"ok","version":"885b5de5-802b-4cfc-9082-256b01597f15"}',
      },
    );

    expect(
      (
        await checkOnce(fetchUrl, base, {
          expectVersion: "885B5DE5802B4CFC9082256B01597F15",
        })
      ).ok,
    ).toBe(true);
  });
  it("does not accept a health check that names no version when one is expected", async () => {
    const { fetchUrl } = fakeFetch({}, { "/api/health": '{"status":"ok"}' });

    expect(
      (await checkOnce(fetchUrl, base, { expectVersion: "new-version" }))
        .failures,
    ).toEqual(["GET /api/health: version none, waiting for new-version"]);
  });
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
  const ok = { ok: true, failures: [], checked: 5 };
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
