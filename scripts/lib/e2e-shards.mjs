export function listedTests(report) {
  const tests = [];

  function walk(suite, file) {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests) {
        tests.push({ id: `${test.projectName}:${spec.id}`, file });
      }
    }

    for (const child of suite.suites ?? []) {
      walk(child, file);
    }
  }

  for (const fileSuite of report.suites) {
    walk(fileSuite, fileSuite.file);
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

  return (file) => durations[file] ?? fallback;
}

function filesInOrder(tests) {
  return [...new Set(tests.map((test) => test.file))];
}

export const keptApart = [["scene-cost.e2e.ts", "vote.e2e.ts"]];

function clashes(shard, file, apart) {
  return apart.some(
    (pair) =>
      pair.includes(file) &&
      pair.some((other) => other !== file && shard.names.has(other)),
  );
}

export function planShards(tests, durations, total, apart = keptApart) {
  const estimate = estimateFor(durations);
  const files = filesInOrder(tests);
  const shards = Array.from({ length: total }, () => ({
    seconds: 0,
    files: [],
    names: new Set(),
  }));
  const heaviestFirst = files
    .map((file, index) => ({ file, index, seconds: estimate(file) }))
    .toSorted((a, b) => b.seconds - a.seconds || a.index - b.index);

  for (const entry of heaviestFirst) {
    const allowed = shards.filter(
      (shard) => !clashes(shard, entry.file, apart),
    );
    const lightest = (allowed.length ? allowed : shards).reduce(
      (best, shard) => (shard.seconds < best.seconds ? shard : best),
    );

    lightest.seconds += entry.seconds;
    lightest.files.push(entry);
    lightest.names.add(entry.file);
  }

  return shards.map((shard) => {
    const shardFiles = shard.files
      .toSorted((a, b) => a.index - b.index)
      .map((entry) => entry.file);
    const inShard = new Set(shardFiles);

    return {
      seconds: shard.seconds,
      files: shardFiles,
      tests: tests.filter((test) => inShard.has(test.file)),
    };
  });
}

function countIds(tests) {
  const counts = new Map();

  for (const { id } of tests) {
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }

  return counts;
}

export function selectionProblems(expected, selected) {
  const want = countIds(expected);
  const got = countIds(selected);
  const problems = [];

  for (const [id, count] of want) {
    if (!got.has(id)) {
      problems.push(`missing ${id}`);
    } else if (count !== 1) {
      problems.push(`planned ${count} times: ${id}`);
    }
  }

  for (const [id, count] of got) {
    if (!want.has(id)) {
      problems.push(`not planned for this shard: ${id}`);
    } else if (count !== 1) {
      problems.push(`selected ${count} times: ${id}`);
    }
  }

  return problems;
}

export function planProblems(tests, shards) {
  return selectionProblems(
    tests,
    shards.flatMap((shard) => shard.tests),
  );
}

function escapeRegExp(text) {
  return text.replaceAll(/[.*+?^${}()|[\]\\/]/g, String.raw`\$&`);
}

export function fileFilter(rootDir, file) {
  return `/^${escapeRegExp(`${rootDir}/${file}`)}$/`;
}

const ownFlags = new Set(["--list", "--allow-empty"]);

const valueOptions = new Set([
  "--output",
  "--reporter",
  "--trace",
  "--workers",
]);

const switchOptions = new Set([
  "--fail-on-flaky-tests",
  "--forbid-only",
  "--headed",
  "--quiet",
]);

export const forwardable = [...valueOptions, ...switchOptions].sort();

export function parseArgs(args) {
  const forwarded = [];

  for (const arg of args) {
    if (ownFlags.has(arg)) {
      continue;
    }

    if (!arg.startsWith("-")) {
      throw new Error(
        `${arg}: the shard picks its own files; pass options as --name=value`,
      );
    }

    const separator = arg.indexOf("=");
    const name = separator === -1 ? arg : arg.slice(0, separator);

    if (valueOptions.has(name)) {
      if (separator === -1 || separator === arg.length - 1) {
        throw new Error(`${name} takes its value as ${name}=value`);
      }

      forwarded.push(arg);
      continue;
    }

    if (switchOptions.has(arg)) {
      forwarded.push(arg);
      continue;
    }

    throw new Error(
      `${arg}: the shard forwards only ${forwardable.join(", ")} (values as --name=value)`,
    );
  }

  return {
    list: args.includes("--list"),
    allowEmpty: args.includes("--allow-empty"),
    forwarded,
  };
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
  /[✓✘]\s+\d+ \[e2e\] › e2e\/([\w.-]+):\d+:\d+ › .+ \((\d+(?:\.\d+)?)(ms|s|m)\)\s*$/;

const ansi = new RegExp(`${String.fromCharCode(27)}\\[[\\d;]*m`, "g");

const unitSeconds = { ms: 0.001, s: 1, m: 60 };

function fileSecondsInRun(logs) {
  const seconds = new Map();

  for (const log of logs) {
    for (const line of log.replaceAll(ansi, "").split("\n")) {
      const match = resultLine.exec(line);

      if (match) {
        const [, file, amount, unit] = match;

        seconds.set(
          file,
          (seconds.get(file) ?? 0) + Number(amount) * unitSeconds[unit],
        );
      }
    }
  }

  return seconds;
}

export function durationsFromRuns(runs) {
  const samples = new Map();

  for (const logs of runs) {
    for (const [file, seconds] of fileSecondsInRun(logs)) {
      samples.set(file, [...(samples.get(file) ?? []), seconds]);
    }
  }

  return Object.fromEntries(
    [...samples]
      .map(([file, values]) => [file, Math.round(median(values))])
      .toSorted(([a], [b]) => a.localeCompare(b)),
  );
}

export function currentDurations(measured, files) {
  const current = new Set(files);
  const kept = Object.fromEntries(
    Object.entries(measured).filter(([file]) => current.has(file)),
  );

  if (Object.keys(kept).length === 0) {
    throw new Error("no e2e file was measured in those runs");
  }

  return kept;
}
