import { describe, expect, it } from "vitest";
import { wwwRedirect } from "./www-redirect";

function locationFor(url: string) {
  return wwwRedirect(new Request(url))?.headers.get("location");
}

describe("wwwRedirect", () => {
  it("sends www to the apex for good, keeping the path and query", () => {
    const response = wwwRedirect(
      new Request("https://www.avalononline.app/room/ABCD?seat=2"),
    );

    expect(response?.status).toBe(301);
    expect(response?.headers.get("location")).toBe(
      "https://avalononline.app/room/ABCD?seat=2",
    );
  });
  it("sends a plain-http www request to the https apex", () => {
    expect(locationFor("http://www.avalononline.app/")).toBe(
      "https://avalononline.app/",
    );
  });
  it("redirects the room socket path too, so no socket opens on www", () => {
    expect(locationFor("https://www.avalononline.app/api/socket/ABCD")).toBe(
      "https://avalononline.app/api/socket/ABCD",
    );
  });
  it("www redirect always lands on the apex", () => {
    for (const path of [
      "//example.com/x?y=1",
      String.raw`/\example.com/x`,
      "///example.com/",
      "/%2F%2Fexample.com/x",
      "/room/ABCD?seat=2",
    ]) {
      const location = locationFor(`https://www.avalononline.app${path}`);

      expect(location).toBeDefined();
      expect(new URL(location ?? "").host).toBe("avalononline.app");
    }
  });
  it("keeps the port off the apex", () => {
    expect(locationFor("http://www.avalononline.app:8080/room/ABCD")).toBe(
      "https://avalononline.app/room/ABCD",
    );
  });
  it("leaves the apex, workers.dev, previews and local dev alone", () => {
    for (const url of [
      "https://avalononline.app/",
      "https://avalon.hong-ladder.workers.dev/",
      "https://pr-1-avalon.hong-ladder.workers.dev/",
      "http://localhost:3000/",
      "https://www.avalononline.app.evil.example/",
      "https://evil.example/?host=www.avalononline.app",
    ]) {
      expect(wwwRedirect(new Request(url))).toBeUndefined();
    }
  });
});
