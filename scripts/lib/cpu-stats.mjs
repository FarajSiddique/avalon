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

export function parseTailEvents(text) {
  const events = [];

  for (const raw of topLevelObjects(text)) {
    let parsed;

    try {
      parsed = JSON.parse(raw);
    } catch {
      continue;
    }

    const url = parsed?.event?.request?.url;

    if (typeof url !== "string") {
      continue;
    }

    events.push({
      path: new URL(url).pathname,
      cpuTime: Number(parsed.cpuTime ?? 0),
      outcome: String(parsed.outcome ?? ""),
    });
  }

  return events;
}
