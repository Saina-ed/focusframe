import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { afterEach, expect, it, vi } from "vitest";
import { Canvas } from "@/features/focus/canvas";
import { biologyNotes } from "@/features/focus/model";
import { FocusProvider } from "@/features/focus/store";
import type { useEyeTracking } from "@/features/focus/use-eye-tracking";

let gazeAt: Parameters<typeof useEyeTracking>[0];
vi.mock("@/features/focus/use-eye-tracking", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/focus/use-eye-tracking")>()),
  useEyeTracking: (onTarget: typeof gazeAt) => {
    gazeAt = onTarget;
    return { status: "tracking", cue: "none", targetIndex: 0, stop: vi.fn() };
  },
}));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("counts down to collapse, cancels on return, and switches open notes on dwell", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 401 })));
  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: createRootRoute({
      component: () => (
        <FocusProvider>
          <Canvas />
        </FocusProvider>
      ),
    }),
  });
  await router.load();
  render(<RouterProvider router={router} />);
  const first = biologyNotes[0]!;
  const second = biologyNotes[1]!;
  const firstCard = await screen.findByRole("article", { name: first.title });
  const secondCard = screen.getByRole("article", { name: second.title });
  vi.useFakeTimers();

  act(() => gazeAt(first.id));
  act(() => vi.advanceTimersByTime(600));
  act(() => gazeAt(second.id));
  act(() => vi.advanceTimersByTime(999));
  expect(firstCard).toHaveAttribute("aria-expanded", "false");
  expect(secondCard).toHaveAttribute("aria-expanded", "false");

  act(() => vi.advanceTimersByTime(1));
  expect(firstCard).toHaveAttribute("aria-expanded", "false");
  expect(secondCard).toHaveAttribute("aria-expanded", "true");
  expect(within(secondCard).getByRole("heading", { name: second.title })).toBeVisible();
  expect(within(secondCard).getByText(second.text)).toBeVisible();

  act(() => gazeAt(first.id));
  expect(secondCard).toHaveAttribute("aria-expanded", "true");
  expect(within(secondCard).getByRole("timer")).toHaveTextContent("5s");
  act(() => vi.advanceTimersByTime(1000));
  expect(firstCard).toHaveAttribute("aria-expanded", "true");
  expect(secondCard).toHaveAttribute("aria-expanded", "false");
  expect(within(secondCard).queryByText(second.text)).not.toBeInTheDocument();
  expect(screen.queryByRole("timer")).not.toBeInTheDocument();

  act(() => gazeAt(null));
  expect(within(firstCard).getByRole("timer")).toHaveTextContent("5s");
  for (const remaining of [4, 3, 2, 1]) {
    act(() => vi.advanceTimersByTime(1_000));
    expect(within(firstCard).getByRole("timer")).toHaveTextContent(`${remaining}s`);
  }
  act(() => gazeAt(first.id));
  expect(screen.queryByRole("timer")).not.toBeInTheDocument();
  act(() => vi.advanceTimersByTime(1_500));
  expect(firstCard).toHaveAttribute("aria-expanded", "true");

  act(() => gazeAt(null));
  expect(within(firstCard).getByRole("timer")).toHaveTextContent("5s");
  act(() => vi.advanceTimersByTime(4_999));
  expect(firstCard).toHaveAttribute("aria-expanded", "true");
  expect(within(firstCard).getByRole("timer")).toHaveTextContent("1s");
  act(() => vi.advanceTimersByTime(1));
  expect(firstCard).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByRole("timer")).not.toBeInTheDocument();
  expect(within(firstCard).getByRole("heading", { name: first.title })).toBeVisible();

  act(() => gazeAt(second.id));
  act(() => vi.advanceTimersByTime(1000));
  expect(secondCard).toHaveAttribute("aria-expanded", "true");
  fireEvent.click(secondCard);
  act(() => gazeAt(second.id));
  act(() => vi.advanceTimersByTime(1000));
  expect(secondCard).toHaveAttribute("aria-expanded", "false");

  fireEvent.click(firstCard);
  expect(within(firstCard).getByText(first.text)).toBeVisible();
  act(() => gazeAt(second.id));
  act(() => vi.advanceTimersByTime(6_000));
  expect(firstCard).toHaveAttribute("aria-expanded", "true");
  expect(secondCard).toHaveAttribute("aria-expanded", "false");
  for (const layout of ["Step by step", "Question & answer"]) {
    fireEvent.click(screen.getByRole("button", { name: layout }));
    const card = screen.getByRole("article", { name: second.title });
    fireEvent.click(card);
    expect(within(card).getByText(second.text)).toBeVisible();
  }
});
