import { describe, expect, it } from "vitest";
import { healthResponse } from "./health";

describe("healthResponse", () => {
  it("names the Worker version that answered, so a deploy can wait for it", async () => {
    const response = healthResponse({
      id: "885b5de5-802b-4cfc-9082-256b01597f15",
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: "ok",
      version: "885b5de5-802b-4cfc-9082-256b01597f15",
    });
  });
  it("is never cached", () => {
    expect(healthResponse({ id: "x" }).headers.get("cache-control")).toBe(
      "no-store",
    );
  });
  it("sends nothing but the status and the version id", async () => {
    const body: unknown = await healthResponse({ id: "x" }).json();

    expect(body).toStrictEqual({ status: "ok", version: "x" });
  });
});
