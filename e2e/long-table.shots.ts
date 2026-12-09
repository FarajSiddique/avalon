import { test } from "@playwright/test";
import { capturer, VIEWPORTS } from "./game-capture";
import { walkLongTable } from "./long-table";
import { closePlayers } from "./room-helpers";

test.afterEach(closePlayers);

for (const viewport of VIEWPORTS) {
  test.describe(
    `long names on the table ${viewport.width}`,
    { tag: "@3e-long-names" },
    () => {
      test("every table screen", async ({ browser }) => {
        test.setTimeout(600_000);
        const capture = capturer(viewport.width, true);

        await walkLongTable(
          browser,
          {
            viewport,
            deviceScaleFactor: viewport.width < 600 ? 2 : 1,
            reducedMotion: "reduce",
          },
          (page, name) => capture(page, `long-table-${name}`),
        );
      });
    },
  );
}
