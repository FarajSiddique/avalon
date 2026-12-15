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

export async function checkOnce(fetchUrl, base, readPaths = ["/api/health"]) {
  const root = new URL("/", base).href;
  const page = await statusOf(fetchUrl, root);

  if (page.status !== 200) {
    return { ok: false, failures: [describe(root, page)] };
  }

  const assets = assetUrls(page.body, base);

  if (assets.length === 0) {
    return {
      ok: false,
      failures: ["GET /: no script or stylesheet in the page"],
    };
  }

  const others = [
    ...assets,
    ...readPaths.map((path) => new URL(path, base).href),
  ];
  const outcomes = await Promise.all(
    others.map(async (url) => ({
      url,
      outcome: await statusOf(fetchUrl, url),
    })),
  );
  const failures = outcomes
    .filter(({ outcome }) => outcome.status !== 200)
    .map(({ url, outcome }) => describe(url, outcome));

  return { ok: failures.length === 0, failures, checked: others.length + 1 };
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
        `Attempt ${attempts}: every request answered 200 (${passes} of ${passesNeeded} in a row).`,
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
