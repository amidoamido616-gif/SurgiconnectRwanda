// @vitest-environment jsdom
import { it, expect, vi, afterEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  waitFor,
} from "@testing-library/react";
import { PatientSignup } from "../src/PatientSignup";
import Care from "../src/Care";
import { request } from "../src/api";
vi.mock("../src/api", () => ({ request: vi.fn() }));
const fake = vi.mocked(request);
afterEach(() => {
  cleanup();
  fake.mockReset();
});

it("walks five steps with dependent addresses, rejects password mismatch and signs in only after verification", async () => {
  const logged = vi.fn();
  const levels = [
    "Kigali",
    "Gasabo",
    "Test sector",
    "Test cell",
    "Test village",
  ];
  fake.mockImplementation(async (path) => {
    if (path.startsWith("locations/"))
      return [levels[new URLSearchParams(path.split("?")[1]).size]];
    if (path === "auth/facilities/")
      return [{ id: 1, name: "Example hospital" }];
    if (path === "auth/register/") return { challenge: "key" };
    if (path === "auth/verify/") return { patient_code: "verified-id" };
    if (path === "auth/login/") return { user: { role: "patient" } };
  });
  const { container } = render(<PatientSignup brand="Brand" logged={logged} />);
  function field(name: string) {
    return container.querySelector<HTMLInputElement>('[name="' + name + '"]')!;
  }
  function fill(data: Record<string, string>) {
    for (const [k, value] of Object.entries(data))
      fireEvent.change(field(k), { target: { value } });
  }
  const next = () => fireEvent.click(screen.getByText("Continue"));
  fill({
    first_name: "Fictional",
    last_name: "Test",
    birth: "1990-01-01",
    gender: "Other",
    id_type: "Passport",
    identification: "TEST",
  });
  next();
  for (const [i, key] of [
    "province",
    "district",
    "sector",
    "cell",
    "village",
  ].entries()) {
    await waitFor(() => expect(field(key).disabled).toBe(false));
    fill({ [key]: levels[i] });
  }
  fill({ email: "test@example.org", phone: "0781234567", hospital: "1" });
  next();
  fill({
    insurance: "Uninsured",
    emergency_name: "Test",
    emergency_phone: "0781234567",
    relationship: "Family",
  });
  next();
  fill({
    username: "training",
    password: "Training-Care-01",
    confirm: "Training-Care-02",
  });
  fireEvent.click(field("terms"));
  fireEvent.click(field("privacy"));
  fireEvent.click(screen.getByText("Send verification code"));
  expect(screen.getByRole("alert").textContent).toContain("match");
  fill({ confirm: "Training-Care-01" });
  fireEvent.click(screen.getByText("Send verification code"));
  await screen.findByText("Verify and sign in");
  const details = fake.mock.calls.find(([url]) => url === "auth/register/")![3];
  expect(details).toMatchObject({
    role: "patient",
    village: "Test village",
    hospital: "1",
  });
  expect(details).not.toHaveProperty("password");
  expect(logged).not.toHaveBeenCalled();
  fill({ code: "123456" });
  fireEvent.click(screen.getByText("Verify and sign in"));
  expect(await screen.findByText("verified-id")).toBeTruthy();
  await waitFor(() => expect(logged).toHaveBeenCalledOnce(), { timeout: 3500 });
}, 10000);

it("shows recorded journey events without marking unrecorded stages complete", async () => {
  fake.mockImplementation(async (path) =>
    path === "care/"
      ? {
          cases: [{ id: 1, procedure__name: "Example" }],
          linked: true,
          fields: 9,
          completed: 3,
          grants: [],
          support: [],
          registered: "2026-01-01",
        }
      : {
          id: 1,
          hospital: "Test hospital",
          name: "Example",
          status: "waiting",
          priority: "Routine",
          activity: [],
          appointments: [],
          stages: [
            { stage: "registration", status: "completed", at: "2026-01-01" },
            { stage: "assessment", status: "postponed", at: "2026-01-02" },
          ],
        },
  );
  render(
    <Care
      compact
      session={{
        user: {
          id: 1,
          username: "example",
          role: "patient",
          hospital: 1,
          language: "en",
        },
        access: "test",
        refresh: "test",
      }}
    />,
  );
  expect(
    await screen.findByText("1 / 2 stages documented as complete"),
  ).toBeTruthy();
  expect(screen.getByText(/postponed/)).toBeTruthy();
});
