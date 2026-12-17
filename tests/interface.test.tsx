// @vitest-environment jsdom
import { beforeEach, afterEach, vi, it, expect } from "vitest";
import {
  configure,
  render,
  fireEvent,
  screen,
  cleanup,
  waitFor,
  within,
} from "@testing-library/react";
import { DirectoryPage } from "../src/Public";
import { Portal } from "../src/portal";
import { Shell } from "../src/Shell";
import { Appearance, Dialog, Language, Utilities } from "../src/Shared";
import { request } from "../src/api";
vi.mock("../src/api", () => ({ request: vi.fn() }));
configure({ asyncUtilTimeout: 5000 });
const fake = vi.mocked(request);
const page = (results: any[] = []) => ({
  count: results.length,
  results,
  next: null,
  previous: null,
});
const session = {
  access: "training",
  refresh: "fictional",
  user: {
    id: 1,
    role: "patient",
    username: "sample",
    hospital: null,
    language: "en",
  },
};
const notification = {
  id: 42,
  event: "scheduled",
  created_at: "2026-06-05T12:00:00Z",
  read: false,
  message: "Never preview confidential text",
};
beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, "", "/");
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  window.scrollTo = vi.fn();
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  fake
    .mockReset()
    .mockImplementation(async (path) =>
      path === "public/"
        ? { demo: true, counts: {}, hospitals: [] }
        : path === "auth/demo/"
          ? session
          : path.startsWith("notifications/?")
            ? page([notification])
            : page(),
    );
});
afterEach(cleanup);
const shell = () =>
  render(
    <Shell
      allowed={["overview", "waiting", "appointments", "notifications"]}
      session={session}
      brand={<span>Brand</span>}
      titles={{}}
      role="Patient"
      module="overview"
      open={vi.fn()}
      logout={vi.fn()}
      language={vi.fn()}
      demo
    >
      <p>Content</p>
    </Shell>,
  );
it("opens only authorized search categories and dismisses the dialog", async () => {
  shell();
  fireEvent.keyDown(window, { key: "k", ctrlKey: true });
  const d = screen.getByRole("dialog");
  fireEvent.change(within(d).getByRole("searchbox"), {
    target: { value: "test" },
  });
  await waitFor(() =>
    expect(fake.mock.calls.some(([p]) => p.startsWith("waiting/?"))).toBe(true),
  );
  expect(
    fake.mock.calls.every(([p]) =>
      /^(waiting|appointments|notifications)\//.test(p),
    ),
  ).toBe(true);
  fireEvent.click(within(d).getByLabelText("Close"));
  expect(screen.queryByRole("dialog")).toBeNull();
});
it("uses generic notification previews and existing mark-read action", async () => {
  shell();
  fireEvent.click(await screen.findByLabelText("Notifications 1"));
  const d = screen.getByRole("dialog");
  expect(d.textContent).not.toContain(notification.message);
  fireEvent.click(within(d).getByText("Mark all as read"));
  await waitFor(() =>
    expect(fake).toHaveBeenCalledWith(
      "notifications/42/mark_read/",
      "training",
      "POST",
    ),
  );
});
it("persists theme and translates portal navigation", async () => {
  render(<Utilities />);
  shell();
  fireEvent.change(screen.getByLabelText("Appearance"), {
    target: { value: "dark" },
  });
  expect(document.documentElement.dataset.mode).toBe("dark");
  fireEvent.change(screen.getByLabelText("Language"), {
    target: { value: "fr" },
  });
  expect(await screen.findByText("Liste d’attente")).toBeTruthy();
});
it("restores directory choices after a profile visit", async () => {
  history.replaceState(null, "", "/hospitals");
  const hospitals = ["North", "South"].map((name, i) => ({
    id: i,
    name,
    slug: name,
    services: ["Example"],
    accessibility: [],
    insurance: [],
    verified: "2026-01-01",
  }));
  fake.mockResolvedValue({ hospitals, counts: {} });
  const listing = () => render(<DirectoryPage brand={<span>Brand</span>} />);
  const first = listing();
  await screen.findByText("South");
  fireEvent.change(screen.getByPlaceholderText("Search by name"), {
    target: { value: "North" },
  });
  expect(screen.queryByText("South")).toBeNull();
  first.unmount();
  listing();
  await screen.findByText("North", { selector: "h2" });
  expect(screen.queryByText("South")).toBeNull();
  expect(history.state.directory.q).toBe("North");
});
it("blocks submission until a patient reviews the confirmation", async () => {
  fake.mockImplementation(async (path) =>
    path === "public/"
      ? { demo: true, counts: {}, hospitals: [] }
      : path === "auth/demo/"
        ? session
        : path.startsWith("appointments/?")
          ? page([
              { id: 11, status: "scheduled", start: "2027-06-01T10:00:00Z" },
            ])
          : page(),
  );
  render(<Portal mode="#appointments" brand="SurgiConnect" />);
  fireEvent.click(await screen.findByRole("button", { name: "Patient" }));
  fireEvent.click(await screen.findByRole("button", { name: "Actions" }));
  fireEvent.click(screen.getByText("Confirm"));
  const sent = () =>
    fake.mock.calls.filter(([p]) => p.endsWith("transition/")).length;
  expect(sent()).toBe(0);
  fireEvent.click(screen.getByText("Review"));
  expect(sent()).toBe(0);
  fireEvent.click(screen.getByText("Confirm action"));
  await waitFor(() => expect(sent()).toBe(1));
});
for (const width of [375, 768, 1280, 1600])
  it(
    "keeps patient navigation operable in the component tree at " + width,
    async () => {
      Object.defineProperty(window, "innerWidth", {
        value: width,
        configurable: true,
      });
      shell();
      fireEvent.click(screen.getByLabelText("Open navigation"));
      expect(
        within(screen.getByRole("dialog")).getByLabelText("Waiting list"),
      ).toBeTruthy();
      fireEvent.click(screen.getByLabelText("Close"));
      fireEvent.click(screen.getByLabelText("Collapse navigation"));
      expect(localStorage.compact).toBe("1");
    },
  );

import postcss from "postcss";
import { readFileSync } from "node:fs";
const css = readFileSync("src/design.css", "utf8");
function viewport(width: number) {
  const tree = postcss.parse(css);
  tree.walkAtRules("media", (rule) => {
    const yes = rule.params.split(",").some((expr) => {
      if (!expr.includes("width")) return false;
      const bounds = Array.from(expr.matchAll(/(max|min)-width:\s*(\d+)px/g));
      return (
        bounds.length > 0 &&
        bounds.every(([, kind, n]) =>
          kind === "max" ? width <= Number(n) : width >= Number(n),
        )
      );
    });
    if (yes) rule.replaceWith(...rule.nodes);
    else rule.remove();
  });
  const style = document.createElement("style");
  style.textContent = tree.toString();
  document.head.appendChild(style);
  return style;
}
for (const width of [375, 768, 1280, 1600])
  it("applies intended navigation CSS at " + width, async () => {
    const style = viewport(width);
    try {
      const { container } = shell();
      const display = (selector: string) =>
        getComputedStyle(container.querySelector(selector)!).display;
      expect(display(".desk-body>.rail")).toBe(width > 960 ? "flex" : "none");
      expect(display(".mobile-bottom")).toBe(width <= 680 ? "grid" : "none");
      expect(display(".mobile-toggle")).toBe(width <= 960 ? "flex" : "none");
    } finally {
      style.remove();
    }
  });
for (const [id, mode, name, pageTitle] of [
  ["patient", "#patient", "Patient", "Your care journey"],
  ["doctor", "#login/doctor", "Surgeon", "Upcoming appointments"],
  [
    "coordinator",
    "#login/coordinator",
    "Surgery coordinator",
    "Upcoming appointments",
  ],
  [
    "hospital_admin",
    "#login/hospital",
    "Hospital administrator",
    "Apply filters",
  ],
  ["ministry", "#login/ministry", "Ministry administrator", "Apply filters"],
  ["center", "#login/center", "Health Center", "Refer for surgical assessment"],
  [
    "referral_officer",
    "#login/referral_officer",
    "Referral officer",
    "Refer for surgical assessment",
  ],
  ["super_admin", "#login/super_admin", "Super administrator", "Sort accounts"],
])
  it("opens the assigned workspace for " + id, async () => {
    fake.mockImplementation(async (path) =>
      path === "public/"
        ? { demo: true, counts: {}, hospitals: [] }
        : path === "auth/demo/"
          ? { ...session, user: { ...session.user, role: id } }
          : path.startsWith("reports/")
            ? {
                metrics: {},
                charts: {
                  "Waiting requests by district": [
                    { name: "Test district", value: 17 },
                  ],
                },
              }
            : path.startsWith("identity/")
              ? { ...page(), summary: {} }
              : page(),
    );
    render(<Portal mode={mode} brand="SurgiConnect" />);
    fireEvent.click(await screen.findByRole("button", { name }));
    expect(await screen.findByText(pageTitle)).toBeTruthy();
    if (id === "patient") {
      expect(screen.getByText("Upcoming appointments")).toBeTruthy();
      expect(screen.getByText("Recent updates")).toBeTruthy();
      expect(document.querySelectorAll(".patient-week time")).toHaveLength(7);
      expect(document.querySelectorAll(".patient-counts button")).toHaveLength(
        4,
      );
    }
    if (pageTitle === "Apply filters") {
      fireEvent.click(
        await screen.findByLabelText("Waiting requests by district · Table"),
      );
      expect(
        within(
          screen.getByRole("table", { name: "Waiting requests by district" }),
        ).getByText("17"),
      ).toBeTruthy();
      fireEvent.click(
        screen.getByLabelText("Waiting requests by district · Chart"),
      );
      expect(
        screen.queryByRole("table", { name: "Waiting requests by district" }),
      ).toBeNull();
    }
    expect(!!screen.queryByText("Facility verification")).toBe(
      id === "ministry",
    );
    fireEvent.click(screen.getByLabelText("Profile"));
    fireEvent.click(within(screen.getByRole("dialog")).getByText("Sign out"));
    await waitFor(() =>
      expect(screen.queryByText("Welcome, sample")).toBeNull(),
    );
    expect(
      fake.mock.calls.some(([url]) => url === "auth/logout/"),
    ).toBeTruthy();
  });
it("never shows unpublished hospitals", async () => {
  const { container } = render(<DirectoryPage brand="Brand" />);
  expect(
    await screen.findByText("No verified listings published yet"),
  ).toBeTruthy();
  expect(container.querySelectorAll("article")).toHaveLength(0);
});
it("renders the public entry point with language switching and verified-only results", async () => {
  document.body.innerHTML = '<div id="root"></div>';
  await import("../src/main");
  const heading = await screen.findByRole("heading", { level: 1 });
  expect(heading.textContent).toMatch(/Surgical.*Care For You/);
  expect(
    await screen.findByText("No verified hospitals have been published yet."),
  ).toBeTruthy();
  expect(document.querySelectorAll("#services button")).toHaveLength(15);
  expect(document.querySelectorAll("#faq details")).toHaveLength(8);
  const language = screen.getByLabelText("Language");
  for (const [i, lang] of ["en", "rw", "fr", "sw"].entries()) {
    fireEvent.change(language, { target: { value: String(i) } });
    await waitFor(() => expect(document.documentElement.lang).toBe(lang));
    expect(heading.textContent!.length).toBeGreaterThan(15);
  }
}, 20000);
import { Visit } from "../src/Visit";
it("keeps checklist selections while changing question languages", () => {
  const planner = within(render(<Visit lang={0} />).container);
  fireEvent.click(planner.getAllByRole("checkbox")[0]);
  fireEvent.click(planner.getByText("Question cards"));
  expect(planner.getByText("Nshobora kubona umusemuzi?")).toBeTruthy();
  fireEvent.change(planner.getByRole("combobox"), { target: { value: "2" } });
  expect(planner.getByText("Puis-je avoir un interprète ?")).toBeTruthy();
  fireEvent.click(planner.getByText("Checklist"));
  expect(planner.getByText("1 / 4")).toBeTruthy();
});
it("compares two published listings without assuming missing details", async () => {
  fake.mockResolvedValue({
    hospitals: [1, 2, 3].map((id) => ({
      id,
      name: "Facility " + id,
      slug: "fixture-" + id,
      services: [],
      district: "District " + id,
      insurance: [],
      accessibility: [],
      verified: "2025-03-01",
    })),
    counts: {},
  });
  render(<DirectoryPage brand="Brand" />);
  const boxes = await screen.findAllByRole("checkbox", {
    name: /Compare hospitals/,
  });
  fireEvent.click(boxes[0]);
  fireEvent.click(boxes[1]);
  expect((boxes[2] as HTMLInputElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Compare hospitals" }));
  const panel = within(screen.getByRole("dialog"));
  expect(panel.getByText("District 2")).toBeTruthy();
  expect(panel.getAllByText("Not published").length).toBeGreaterThan(0);
});

it("loads the server record and requires explicit confirmation before deletion", async () => {
  const item = { id: 31, name: "Training unit" };
  fake.mockImplementation(async (path) => {
    if (path === "public/") return { demo: true, hospitals: [], counts: {} };
    if (path === "auth/demo/")
      return { ...session, user: { ...session.user, role: "ministry" } };
    if (path.startsWith("equipment/?")) return page([item]);
    if (path === "equipment/31/") return { ...item, name: "Current name" };
    return page();
  });
  render(<Portal mode="#login/ministry" brand="SurgiConnect" />);
  fireEvent.click(
    await screen.findByRole("button", { name: "Ministry administrator" }),
  );
  fireEvent.click(await screen.findByText("Equipment"));
  const click = async (name: string) =>
    fireEvent.click(await screen.findByRole("button", { name }));
  await click("Edit Record");
  expect(await screen.findByDisplayValue("Current name")).toBeTruthy();
  await click("Cancel");
  await click("Delete Record");
  await click("Cancel");
  const deletes = () =>
    fake.mock.calls.filter(([, , method]) => method === "DELETE");
  expect(deletes()).toHaveLength(0);
  await click("Delete Record");
  await click("Confirm Delete");
  await waitFor(() => expect(deletes()).toHaveLength(1));
  expect(deletes()[0]).toEqual([
    "equipment/31/",
    "training",
    "DELETE",
    undefined,
  ]);
}, 15000);
