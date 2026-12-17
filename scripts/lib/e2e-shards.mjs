const separator = " › ";

export function testKey(file, titles) {
  return [file, ...titles].join(separator);
}

export function listedTests(report) {
  const tests = [];

  function walk(suite, file, titles) {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests) {
        tests.push({
          project: test.projectName,
          file,
          titles: [...titles, spec.title],
        });
      }
    }

    for (const child of suite.suites ?? []) {
      walk(child, file, [...titles, child.title]);
    }
  }

  for (const fileSuite of report.suites) {
    walk(fileSuite, fileSuite.file, []);
  }

  return tests;
}

function median(values) {
  const sorted = [...values].toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);

  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function estimateFor(durations) {
  const known = Object.values(durations);
  const fallback = known.length ? median(known) : 1;

  return (test) => durations[testKey(test.file, test.titles)] ?? fallback;
}

export function planShards(tests, durations, total) {
  const estimate = estimateFor(durations);
  const shards = Array.from({ length: total }, () => ({
    seconds: 0,
    tests: [],
  }));
  const heaviestFirst = tests
    .map((test, index) => ({ test, index, seconds: estimate(test) }))
    .toSorted((a, b) => b.seconds - a.seconds || a.index - b.index);

  for (const { test, index, seconds } of heaviestFirst) {
    const lightest = shards.reduce((best, shard) =>
      shard.seconds < best.seconds ? shard : best,
    );

    lightest.seconds += seconds;
    lightest.tests.push({ test, index });
  }

  return shards.map((shard) => ({
    seconds: shard.seconds,
    tests: shard.tests
      .toSorted((a, b) => a.index - b.index)
      .map((entry) => entry.test),
  }));
}

export function testListLine(test) {
  return [`[${test.project}]`, test.file, ...test.titles].join(separator);
}

export function parseShard(value) {
  const match = /^(\d+)\/(\d+)$/.exec(value ?? "");
  const current = Number(match?.[1]);
  const total = Number(match?.[2]);

  if (!match || current < 1 || current > total) {
    throw new Error(`expected a shard like 1/4, got ${value}`);
  }

  return { current, total };
}

const resultLine =
  /[✓✘]\s+\d+ \[e2e\] › e2e\/([\w.-]+):\d+:\d+ › (.+) \((\d+(?:\.\d+)?)(ms|s|m)\)\s*$/;

const ansi = new RegExp(`${String.fromCharCode(27)}\\[[\\d;]*m`, "g");

const trailingTags = /(?:\s+@[\w-]+)+$/;

const unitSeconds = { ms: 0.001, s: 1, m: 60 };

export function durationsFromLogs(logs) {
  const samples = new Map();

  for (const log of logs) {
    for (const line of log.replaceAll(ansi, "").split("\n")) {
      const match = resultLine.exec(line);

      if (!match) {
        continue;
      }

      const [, file, title, amount, unit] = match;
      const key = testKey(
        file,
        title.replace(trailingTags, "").split(separator),
      );
      const seconds = Number(amount) * unitSeconds[unit];

      samples.set(key, [...(samples.get(key) ?? []), seconds]);
    }
  }

  return Object.fromEntries(
    [...samples]
      .map(([key, values]) => [key, Math.round(median(values))])
      .toSorted(([a], [b]) => a.localeCompare(b)),
  );
}
