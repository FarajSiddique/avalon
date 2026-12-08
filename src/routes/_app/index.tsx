import { Link, createFileRoute } from "@tanstack/react-router";
import { LandingScreen } from "@/components/landing/landing-screen";
import { StartForm } from "@/components/landing/start-form";

export const Route = createFileRoute("/_app/")({ component: HomePage });

function HomePage() {
  return (
    <LandingScreen
      form={<StartForm />}
      footer={
        <Link to="/design" className="sl-plain">
          Design reference
        </Link>
      }
    />
  );
}
