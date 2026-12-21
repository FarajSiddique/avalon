import { must, openSeat, viewWhere } from "./play-to-reset.mjs";

const isWatchView = (view) => view.stage === "watch" && !("you" in view);

export async function attachScreen(base, code, host) {
  const screen = await openSeat(base, code);
  const grant = await must(screen, "room:watch", {});

  if (grant.admitted) {
    throw new Error("a new big screen was let in without the host");
  }

  await viewWhere(host, (v) => v.you.screenRequests.includes(grant.screenId));
  await must(host, "screen:admit", { screenId: grant.screenId, allow: true });
  await viewWhere(host, (v) => v.bigScreen);

  return {
    screen,
    screenId: grant.screenId,
    token: grant.token,
    view: await viewWhere(screen, isWatchView),
  };
}

export async function resumeScreen(base, code, token) {
  const screen = await openSeat(base, code);
  const grant = await must(screen, "room:watch", { token });

  if (!grant.admitted) {
    throw new Error(
      `the big screen's token did not resume it: ${JSON.stringify(grant)}`,
    );
  }

  return { screen, grant, view: await viewWhere(screen, isWatchView) };
}
