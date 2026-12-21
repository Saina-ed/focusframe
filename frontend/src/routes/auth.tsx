import { createFileRoute } from "@tanstack/react-router";
import { Auth } from "@/features/focus/auth";
import { pageHead } from "@/features/focus/metadata";
export const Route = createFileRoute("/auth")({
  validateSearch: (search: Record<string, unknown>): { mode?: "reset" } =>
    search["mode"] === "reset" ? { mode: "reset" } : {},
  head: () =>
    pageHead("Welcome", "Stay focused. Learn your way. Explore your own calm learning space."),
  component: AuthPage,
});

function AuthPage() {
  const { mode } = Route.useSearch();
  return <Auth initialMode={mode ?? "signin"} />;
}
