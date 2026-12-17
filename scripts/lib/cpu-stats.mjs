function nearestRank(sorted, percent) {
  const rank = Math.ceil((percent / 100) * sorted.length);

  return sorted[Math.max(rank, 1) - 1];
}

export function summarise(samples) {
  if (samples.length === 0) {
    return { count: 0, median: 0, p90: 0, max: 0 };
  }

  const sorted = [...samples].sort((a, b) => a - b);

  return {
    count: sorted.length,
    median: nearestRank(sorted, 50),
    p90: nearestRank(sorted, 90),
    max: sorted.at(-1) ?? 0,
  };
}

function topLevelObjects(text) {
  const objects = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }

      continue;
    }

    if (char === '"') {
      inString = true;
    } else if (char === "{") {
      if (depth === 0) {
        start = i;
      }

      depth += 1;
    } else if (char === "}" && depth > 0) {
      depth -= 1;

      if (depth === 0) {
        objects.push(text.slice(start, i + 1));
      }
    }
  }

  return objects;
}

export const CHECK_HEADER = "x-cpu-check";

function headerOf(request, name) {
  const headers = Object.entries(request?.headers ?? {});
  const found = headers.find(([key]) => key.toLowerCase() === name);

  return found?.[1];
}

export function parseTailEvents(text, { tag } = {}) {
  const events = [];

  for (const raw of topLevelObjects(text)) {
    let parsed;

    try {
      parsed = JSON.parse(raw);
    } catch {
      continue;
    }

    const request = parsed?.event?.request;
    const url = request?.url;

    if (typeof url !== "string") {
      continue;
    }

    if (tag !== undefined && headerOf(request, CHECK_HEADER) !== tag) {
      continue;
    }

    events.push({
      path: new URL(url).pathname,
      cpuTime: Number(parsed.cpuTime ?? 0),
      outcome: String(parsed.outcome ?? ""),
      timestamp: Number(parsed.eventTimestamp ?? 0),
      colo: String(request?.cf?.colo ?? ""),
    });
  }

  return events;
}

export function judgePath(path, events, { budgetMs, minSamples }) {
  const matching = events
    .filter((event) => event.path === path)
    .sort((a, b) => a.timestamp - b.timestamp);
  const stats = summarise(matching.map((event) => event.cpuTime));
  const exceeded = matching.some((event) => event.outcome === "exceededCpu");
  const colos = [
    ...new Set(matching.map((event) => event.colo).filter(Boolean)),
  ];
  let result = "pass";

  if (stats.count < minSamples) {
    result = "too few samples";
  } else if (exceeded) {
    result = "exceeded CPU";
  } else if (stats.p90 > budgetMs) {
    result = "over budget";
  }

  return {
    path,
    stats,
    series: matching.map((event) => event.cpuTime),
    colos,
    exceeded,
    result,
  };
}

export function pathsToRemeasure(rows) {
  if (
    rows.some((row) => row.result !== "pass" && row.result !== "over budget")
  ) {
    return [];
  }

  return rows
    .filter((row) => row.result === "over budget")
    .map((row) => row.path);
}

export function verdict(rounds, { budgetMs, minSamples }) {
  const rows = rounds.flat();
  const short = rows.filter((row) => row.result === "too few samples");

  if (short.length > 0) {
    return {
      code: 2,
      message: `Too few samples (fewer than ${minSamples}) for: ${short.map((row) => row.path).join(", ")}. The tail may be sampling, or the token may lack tail access.`,
    };
  }

  const exceeded = rows.filter((row) => row.result === "exceeded CPU");

  if (exceeded.length > 0) {
    return {
      code: 1,
      message: `A request ran out of CPU (exceededCpu) on: ${exceeded.map((row) => row.path).join(", ")}.`,
    };
  }

  const lastRound = new Map();

  for (const row of rows) {
    lastRound.set(row.path, row);
  }

  const over = [...lastRound.values()].filter(
    (row) => row.result === "over budget",
  );

  if (over.length > 0) {
    const detail = over.map((row) => {
      const p90s = rows
        .filter((each) => each.path === row.path)
        .map((each) => `${each.stats.p90} ms`);

      return `${row.path} (${p90s.join(", then ")})`;
    });

    return {
      code: 1,
      message: `90th percentile over ${budgetMs} ms in every round on: ${detail.join("; ")}.`,
    };
  }

  return { code: 0, message: "Every path is within the CPU budget." };
}
