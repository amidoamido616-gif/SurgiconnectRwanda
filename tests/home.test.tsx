// @vitest-environment jsdom
import { it, expect, vi } from "vitest";
import { act, screen, fireEvent, within } from "@testing-library/react";
it("opens and dismisses navigation and filters fictional hospitals without verification claims", async () => {
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  window.scrollTo = vi.fn();
  document.body.innerHTML = '<div id="root"></div>';
  vi.stubEnv("VITE_HOME_DIRECTORY", "sample");
  let root!: import("react-dom/client").Root;
  try {
    await act(async () => {
      root = (await import("../src/main")).root;
    });
  } finally {
    vi.unstubAllEnvs();
  }
  await screen.findByText("Demo Hillside");
  const menu = screen.getByLabelText("Menu");
  fireEvent.click(menu);
  expect(menu.getAttribute("aria-expanded")).toBe("true");
  fireEvent.keyDown(menu, { key: "Escape" });
  expect(menu.getAttribute("aria-expanded")).toBe("false");
  const form = within(document.querySelector<HTMLElement>("#search")!);
  expect(form.getByText("Synthetic demo data")).toBeTruthy();
  fireEvent.change(form.getByRole("searchbox"), {
    target: { value: "summit" },
  });
  fireEvent.click(form.getByText("Search Hospitals"));
  const results = document.querySelector("#hospitals")!;
  expect(results.querySelectorAll("article")).toHaveLength(1);
  expect(results.textContent).toContain("Demo Summit");
  expect(results.textContent).not.toContain("Verified");
  expect(results.querySelector("a[href*=google]")).toBeNull();
  act(() => root.unmount());
}, 20000);
