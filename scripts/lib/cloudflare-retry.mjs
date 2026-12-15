const ansiPattern = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "g");
const apiFailurePattern =
  /A request to the Cloudflare API(?: \([^)]*\))? failed\.(?:[\s\S]*?\[code: (\d+)\])?/;

export function cloudflareApiFailure(output) {
  const match = apiFailurePattern.exec(output.replaceAll(ansiPattern, ""));

  if (match === null) {
    return null;
  }

  return { code: match[1] === undefined ? null : Number(match[1]) };
}

export async function runWithRetry({ run, attempts, pauseMs, sleep, log }) {
  let last = { code: 1, output: "" };

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    last = await run();

    if (last.code === 0) {
      return { code: 0, attempts: attempt, retried: attempt > 1 };
    }

    const failure = cloudflareApiFailure(last.output);

    if (failure === null) {
      return {
        code: last.code,
        attempts: attempt,
        reason:
          "The command failed, not a request to the Cloudflare API: not retried.",
      };
    }

    const which = failure.code === null ? "" : ` (code ${failure.code})`;

    if (attempt < attempts) {
      log(
        `Attempt ${attempt} of ${attempts}: a request to the Cloudflare API failed${which}. Trying again in ${pauseMs / 1000} s.`,
      );
      await sleep(pauseMs);
    } else {
      return {
        code: last.code,
        attempts: attempt,
        reason: `A request to the Cloudflare API failed${which} on every one of ${attempts} attempts.`,
      };
    }
  }

  return { code: last.code, attempts, reason: "No attempt was made." };
}
