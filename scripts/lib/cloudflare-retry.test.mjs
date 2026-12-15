import { describe, expect, it } from "vitest";
import { cloudflareApiFailure, runWithRetry } from "./cloudflare-retry.mjs";

const esc = String.fromCharCode(27);

const deploymentsFailure = [
  `${esc}[31m✘ ${esc}[41;31m[${esc}[41;97mERROR${esc}[41;31m]${esc}[0m ${esc}[1mA request to the Cloudflare API (/accounts/***/workers/scripts/avalon/deployments) failed.${esc}[0m`,
  "",
  `  An unknown error has occurred. If this error persists, please file a report in workers-sdk (${esc}[4mhttps://github.com/cloudflare/workers-sdk/issues${esc}[0m) or reach out to your account team. [code: 10013]`,
].join("\n");

const buildFailure =
  '✘ [ERROR] Could not resolve "./missing"\n\n    src/server.ts:3:7:';

describe("cloudflareApiFailure", () => {
  it("reads the 15 Dec deployments error, colour codes and all", () => {
    expect(cloudflareApiFailure(deploymentsFailure)).toEqual({ code: 10_013 });
  });
  it("matches an API failure without a code", () => {
    expect(
      cloudflareApiFailure(
        "A request to the Cloudflare API (/accounts/x/workers/scripts/avalon/versions) failed.",
      ),
    ).toEqual({ code: null });
  });
  it("matches the line wrangler prints for a failed request from its API client, which names no path", () => {
    expect(
      cloudflareApiFailure(
        `${esc}[31m✘ ${esc}[41;31m[${esc}[41;97mERROR${esc}[41;31m]${esc}[0m ${esc}[1mA request to the Cloudflare API failed.${esc}[0m`,
      ),
    ).toEqual({ code: null });
    expect(
      cloudflareApiFailure("A request to the Cloudflare API failed."),
    ).toEqual({ code: null });
  });
  it("does not match a build or config error", () => {
    expect(cloudflareApiFailure(buildFailure)).toBeNull();
  });
});

function scripted(results) {
  const calls = { run: 0, sleeps: [], logs: [] };

  const run = async () => {
    const result = results[Math.min(calls.run, results.length - 1)];

    calls.run += 1;

    return result;
  };

  return {
    calls,
    options: {
      run,
      attempts: 3,
      pauseMs: 20_000,
      sleep: async (ms) => {
        calls.sleeps.push(ms);
      },
      log: (line) => {
        calls.logs.push(line);
      },
    },
  };
}

const apiFailed = { code: 1, output: deploymentsFailure };
const deployed = { code: 0, output: "Current Version ID: 885b5de5" };

describe("runWithRetry", () => {
  it("runs once and does not wait when the first attempt works", async () => {
    const { calls, options } = scripted([deployed]);

    expect(await runWithRetry(options)).toEqual({
      code: 0,
      attempts: 1,
      retried: false,
    });
    expect(calls.sleeps).toEqual([]);
  });
  it("tries again after a pause when the Cloudflare API fails, and stops on success", async () => {
    const { calls, options } = scripted([apiFailed, deployed]);

    expect(await runWithRetry(options)).toEqual({
      code: 0,
      attempts: 2,
      retried: true,
    });
    expect(calls.sleeps).toEqual([20_000]);
    expect(calls.logs).toEqual([
      "Attempt 1 of 3: a request to the Cloudflare API failed (code 10013). Trying again in 20 s.",
    ]);
  });
  it("fails loudly with the command's exit code when Cloudflare keeps refusing", async () => {
    const { calls, options } = scripted([apiFailed]);

    expect(await runWithRetry(options)).toEqual({
      code: 1,
      attempts: 3,
      reason:
        "A request to the Cloudflare API failed (code 10013) on every one of 3 attempts.",
    });
    expect(calls.run).toBe(3);
    expect(calls.sleeps).toEqual([20_000, 20_000]);
  });
  it("never retries a failure that is not the Cloudflare API", async () => {
    const { calls, options } = scripted([{ code: 2, output: buildFailure }]);

    expect(await runWithRetry(options)).toEqual({
      code: 2,
      attempts: 1,
      reason:
        "The command failed, not a request to the Cloudflare API: not retried.",
    });
    expect(calls.run).toBe(1);
  });
});
