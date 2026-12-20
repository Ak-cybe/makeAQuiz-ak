import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ThemeProvider } from "next-themes";
import { afterEach, expect, it, vi } from "vitest";
import { ThemeToggle } from "@/components/effects/ThemeToggle";

function showToggle() {
  render(
    <ThemeProvider attribute="class" defaultTheme="light">
      <ThemeToggle />
    </ThemeProvider>,
  );
  return screen.getByRole("switch", { name: "Toggle theme" });
}

function enableAnimation() {
  vi.useFakeTimers();
  vi.stubGlobal("CSS", { ...window.CSS, supports: () => true });
  vi.stubGlobal("Path2D", class {
    lineTo() {}
    closePath() {}
    rect() {}
  });
  vi.spyOn(document.documentElement, "clientWidth", "get").mockReturnValue(390);
  vi.spyOn(document.documentElement, "clientHeight", "get").mockReturnValue(800);
  const context = {
    save() {}, restore() {}, scale() {}, translate() {}, clearRect() {}, clip() {},
    fillRect() {}, fill: vi.fn(),
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as unknown as CanvasRenderingContext2D);
  return context;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  localStorage.removeItem("theme");
  document.documentElement.classList.remove("dark", "light");
});

it("respects the stored theme and switches instantly for reduced motion", () => {
  localStorage.setItem("theme", "dark");
  const media = window.matchMedia;
  vi.stubGlobal("matchMedia", (query: string) => ({
    ...media(query), matches: query.includes("prefers-reduced-motion"),
  }));
  const button = showToggle();
  expect(button).toBeChecked();
  fireEvent.click(button);
  expect(button).not.toBeChecked();
  expect(document.documentElement).toHaveClass("light");
  expect(localStorage.getItem("theme")).toBe("light");
  expect(document.querySelector("[data-symbiote]")).toBeNull();
});

it("draws the ink and reverses on a second click without adding layers", () => {
  const context = enableAnimation();
  const button = showToggle();
  fireEvent.click(button);
  expect(button).toBeChecked();
  const ink = document.querySelector("canvas[data-symbiote=ink]");
  expect(ink).toHaveStyle({ pointerEvents: "none" });
  act(() => vi.advanceTimersByTime(100));
  expect(context.fill).toHaveBeenCalled();
  fireEvent.click(button);
  expect(document.querySelector("canvas[data-symbiote=ink]")).toBe(ink);
  act(() => vi.advanceTimersByTime(150));
  expect(document.querySelector("[data-symbiote]")).toBeNull();
  expect(localStorage.getItem("theme")).toBe("light");
});

it("finishes on resize and removes both layers without changing the page", () => {
  enableAnimation();
  const button = showToggle();
  fireEvent.click(button);
  expect(document.querySelectorAll("[data-symbiote]")).toHaveLength(2);
  fireEvent(window, new Event("resize"));
  expect(document.querySelector("[data-symbiote]")).toBeNull();
  expect(document.documentElement).toHaveClass("dark");
  expect(localStorage.getItem("theme")).toBe("dark");
  expect(button).toBeInTheDocument();
});
