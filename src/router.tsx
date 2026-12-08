import { createRouter as createTanStackRouter } from "@tanstack/react-router";
import { setYourName } from "./design/your-name";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  const router = createTanStackRouter({
    routeTree,
    scrollRestoration: true,
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
  });

  if (typeof window !== "undefined") {
    router.subscribe("onRendered", () => {
      for (const match of router.state.matches) {
        if (match.routeId === "/design/starlit/lobby") {
          setYourName(match.search.name);
        }
      }
    });
  }

  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
