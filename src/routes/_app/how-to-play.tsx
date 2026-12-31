import { createFileRoute } from "@tanstack/react-router";
import { GuideScreen } from "@/components/guide/guide-screen";

export const Route = createFileRoute("/_app/how-to-play")({
  head: () => ({
    meta: [
      { title: "How to play · Avalon" },
      {
        name: "description",
        content:
          "Learn The Resistance: Avalon in about two minutes: the vote, the quests, the roles and the last twist.",
      },
    ],
  }),
  component: GuideScreen,
});
