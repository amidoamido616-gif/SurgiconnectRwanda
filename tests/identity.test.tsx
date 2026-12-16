// @vitest-environment jsdom
import { it, expect, vi, afterEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  cleanup,
  waitFor,
} from "@testing-library/react";
import { Registration, Management } from "../src/Identity";
import { request } from "../src/api";
vi.mock("../src/api", () => ({ request: vi.fn() }));
const fake = vi.mocked(request);
afterEach(() => {
  cleanup();
  fake.mockReset();
});

it("verifies patient email before showing success", async () => {
  fake.mockResolvedValue({ detail: "Email verified.", state: "active" });
  render(<Registration brand="SurgiConnect" mode="#verify/example/patient" />);
  fireEvent.change(screen.getByLabelText("Verification code"), {
    target: { value: "123456" },
  });
  fireEvent.change(screen.getByLabelText("Choose a password"), {
    target: { value: "synthetic-test-password" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Verify email" }));
  expect(await screen.findByText("Account verified")).toBeTruthy();
  expect(fake).toHaveBeenCalledWith(
    "auth/verify/",
    undefined,
    "POST",
    expect.objectContaining({
      challenge: "example",
      code: "123456",
      resend: false,
    }),
  );
});

it("shows pending decision after professional contact verification", async () => {
  fake.mockResolvedValue({ state: "pending" });
  render(<Registration brand="SurgiConnect" mode="#verify/example/doctor" />);
  expect(screen.queryByLabelText("Choose a password")).toBeNull();
  fireEvent.change(screen.getByLabelText("Verification code"), {
    target: { value: "123456" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Verify email" }));
  expect(await screen.findByText("Pending approval")).toBeTruthy();
});

it("loads account counts and requires confirmation before suspension", async () => {
  const session = {
    user: {
      id: 1,
      username: "test",
      role: "super_admin",
      hospital: null,
      language: "en",
    },
    access: "test",
    refresh: "test",
  };
  fake.mockResolvedValue({
    count: 1,
    summary: { total: 1, active: 1 },
    results: [
      {
        id: 2,
        username: "example",
        role: "patient",
        is_active: true,
        state: "active",
      },
    ],
  });
  render(<Management session={session} />);
  fireEvent.click(await screen.findByRole("button", { name: "Suspend" }));
  expect(fake).toHaveBeenCalledTimes(1);
  fake.mockResolvedValueOnce({ detail: "Account updated." });
  fireEvent.click(screen.getByRole("button", { name: "Confirm suspend" }));
  await waitFor(() =>
    expect(fake).toHaveBeenCalledWith(
      "identity/",
      "test",
      "POST",
      expect.objectContaining({ id: 2, operation: "suspend" }),
    ),
  );
  expect(await screen.findByText("Account updated.")).toBeTruthy();
});
