const tagPattern = /<(?:script|link)\b[^>]*>/gi;
const urlAttributePattern = /\b(?:src|href)\s*=\s*"([^"]+)"/i;

export function assetUrls(html, base) {
  const origin = new URL(base).origin;
  const urls = new Set();

  for (const [tag] of html.matchAll(tagPattern)) {
    const raw = urlAttributePattern.exec(tag)?.[1];

    if (raw === undefined) {
      continue;
    }

    const url = new URL(raw.replaceAll("&amp;", "&"), base);

    if (url.origin === origin && /\.(?:js|css)$/.test(url.pathname)) {
      urls.add(url.href);
    }
  }

  return [...urls];
}

const chunkPattern =
  /["'`](?:\.\/|\/?assets\/)([\w.-]+-[\w-]{8}\.(?:js|css))(?=["'`])/g;

export function chunkUrls(script, scriptUrl) {
  const urls = new Set();

  for (const match of script.matchAll(chunkPattern)) {
    urls.add(new URL(match[1], scriptUrl).href);
  }

  return [...urls];
}

async function statusOf(fetchUrl, url) {
  try {
    const response = await fetchUrl(url);
    const body = await response.text();

    return { status: response.status, body };
  } catch (error) {
    return { status: 0, error: String(error) };
  }
}

function describe(url, outcome) {
  const what = outcome.status === 0 ? outcome.error : outcome.status;

  return `GET ${new URL(url).pathname}: ${what}`;
}

function plainVersion(id) {
  return id.replaceAll("-", "").toLowerCase();
}

function sameVersion(a, b) {
  return plainVersion(a) === plainVersion(b);
}

function versionOf(body) {
  try {
    const parsed = JSON.parse(body);

    return typeof parsed?.version === "string" ? parsed.version : "none";
  } catch {
    return "none";
  }
}

async function checkHealth(fetchUrl, base, expectVersion) {
  const url = new URL("/api/health", base).href;
  const outcome = await statusOf(fetchUrl, url);

  if (outcome.status !== 200) {
    return [describe(url, outcome)];
  }

  if (expectVersion === undefined) {
    return [];
  }

  const version = versionOf(outcome.body);

  return sameVersion(version, expectVersion)
    ? []
    : [`GET /api/health: version ${version}, waiting for ${expectVersion}`];
}

async function checkAssets(fetchUrl, linked, maxAssets) {
  const seen = new Set(linked);
  const failures = [];
  let wave = linked;

  while (wave.length > 0) {
    const outcomes = await Promise.all(
      wave.map(async (url) => ({
        url,
        outcome: await statusOf(fetchUrl, url),
      })),
    );
    const next = [];

    for (const { url, outcome } of outcomes) {
      if (outcome.status !== 200) {
        failures.push(describe(url, outcome));
        continue;
      }

      if (!url.endsWith(".js")) {
        continue;
      }

      for (const chunk of chunkUrls(outcome.body, url)) {
        if (!seen.has(chunk) && seen.size < maxAssets) {
          seen.add(chunk);
          next.push(chunk);
        }
      }
    }

    wave = next;
  }

  return { failures, checked: seen.size };
}

export async function checkOnce(
  fetchUrl,
  base,
  { expectVersion, maxAssets = 100 } = {},
) {
  const root = new URL("/", base).href;
  const page = await statusOf(fetchUrl, root);

  if (page.status !== 200) {
    return { ok: false, failures: [describe(root, page)] };
  }

  const linked = assetUrls(page.body, base);

  if (linked.length === 0) {
    return {
      ok: false,
      failures: ["GET /: no script or stylesheet in the page"],
    };
  }

  const [assets, health] = await Promise.all([
    checkAssets(fetchUrl, linked, maxAssets),
    checkHealth(fetchUrl, base, expectVersion),
  ]);
  const failures = [...assets.failures, ...health];

  return { ok: failures.length === 0, failures, checked: assets.checked + 2 };
}

export async function waitUntilReady({
  check,
  sleep,
  now,
  timeoutMs,
  intervalMs,
  passesNeeded,
  log = () => {},
}) {
  const deadline = now() + timeoutMs;
  let passes = 0;
  let attempts = 0;
  let lastFailures = [];

  for (;;) {
    attempts += 1;

    const result = await check();

    if (result.ok) {
      passes += 1;
      log(
        `Attempt ${attempts}: all ${result.checked} requests answered as expected (${passes} of ${passesNeeded} in a row).`,
      );

      if (passes >= passesNeeded) {
        return { ready: true, attempts, failures: [] };
      }
    } else {
      passes = 0;
      lastFailures = result.failures;
      log(`Attempt ${attempts}: not ready. ${result.failures.join("; ")}`);
    }

    if (now() + intervalMs > deadline) {
      return { ready: false, attempts, failures: lastFailures };
    }

    await sleep(intervalMs);
  }
}
