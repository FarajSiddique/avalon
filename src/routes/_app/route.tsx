import { Outlet, createFileRoute } from "@tanstack/react-router";
import { isAppNextInFlow } from "@/client/app-flow";
import { AppShell } from "@/components/ui/app-shell";

export const Route = createFileRoute("/_app")({ component: AppLayout });

function AppLayout() {
  return (
    <AppShell isNextInFlow={isAppNextInFlow}>
      <Outlet />
    </AppShell>
  );
}
