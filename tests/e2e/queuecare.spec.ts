/// <reference types="node" />
import { expect, request, test, type APIRequestContext, type Browser, type Page } from "@playwright/test";

/**
 * One end-to-end journey against the real queuecare-be API (no mocks):
 * a patient registers, books, checks in and watches the queue; front-desk staff,
 * in a separate browser session, call, start and complete the visit. The patient's
 * page updates without reloading, through the API's Server-Sent Events stream.
 *
 * The real clock is used, so the test builds its own clinic in UTC that is open
 * around the clock (00:00-23:45 every day): the next free slot is always inside
 * the check-in window, whatever time CI runs.
 */

const API = process.env.E2E_API_URL ?? "http://localhost:8080";
const SEED_PASSWORD = process.env.E2E_SEED_PASSWORD ?? "";
const SHOTS = process.env.E2E_SCREENSHOTS;
const PASSWORD = "E2e-patient-pass-1";
const run = Date.now().toString(36);

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
}

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

let api: APIRequestContext;
const fixture = { clinicId: "", clinicName: `E2E Clinic ${run}`, doctorName: `Dr. E2E ${run}`, staffEmail: `desk-${run}@e2e.test` };

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  expect(SEED_PASSWORD, "set E2E_SEED_PASSWORD to the backend's SEED_PASSWORD").not.toBe("");
  api = await request.newContext({ baseURL: `${API}/api/v1/` });
  const login = await api.post("auth/login", { data: { email: "admin@queuecare.test", password: SEED_PASSWORD } });
  expect(login.ok()).toBeTruthy();
  const auth = { authorization: `Bearer ${(await login.json()).token}` };

  const clinic = await api.post("admin/clinics", {
    headers: auth,
    data: { slug: `e2e-${run}`, name: fixture.clinicName, timezone: "UTC", queuePolicy: "appointment", address: "Test only" },
  });
  expect(clinic.status()).toBe(201);
  fixture.clinicId = (await clinic.json()).id;
  const doctor = await api.post(`admin/clinics/${fixture.clinicId}/doctors`, {
    headers: auth,
    data: { fullName: fixture.doctorName, specialty: "General practice", slotMinutes: 15, queuePrefix: "E" },
  });
  const doctorId = (await doctor.json()).id;
  const schedule = await api.put(`admin/doctors/${doctorId}/schedule`, {
    headers: auth,
    data: { blocks: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, startTime: "00:00", endTime: "23:45" })) },
  });
  expect(schedule.ok()).toBeTruthy();
  const staff = await api.post("admin/users", {
    headers: auth,
    data: { email: fixture.staffEmail, password: PASSWORD, fullName: "E2E Front Desk", role: "staff", clinicIds: [fixture.clinicId] },
  });
  expect(staff.status()).toBe(201);
});

test.afterAll(async () => api?.dispose());

async function pickFirstFreeSlot(page: Page) {
  for (let day = 0; day < 2; day++) {
    // Wait until the day has loaded: either the slot grid or an empty-day message.
    await expect(page.getByTestId("slots").or(page.getByText(/No free slots left|does not see patients/))).toBeVisible();
    const free = page.getByTestId("slots").locator("button:not([disabled])");
    if ((await free.count()) > 0) {
      const iso = await free.first().getAttribute("data-slot");
      await free.first().click();
      return iso!;
    }
    await page.getByRole("option").nth(day + 1).click();
  }
  throw new Error("no free slot today or tomorrow");
}

test("patient books, checks in and follows the queue live while staff serve them", async ({ browser }) => {
  // --- patient: register and book ---
  const patient = await (browser as Browser).newPage();
  const email = `patient-${run}@e2e.test`;
  await patient.goto("/register");
  await patient.getByLabel("Full name").fill("Rani E2E");
  await patient.getByLabel("E-mail").fill(email);
  await patient.getByLabel("Password").fill(PASSWORD);
  await patient.getByRole("button", { name: "Create account" }).click();
  await expect(patient).toHaveURL(/\/book$/);

  await patient.getByRole("button", { name: new RegExp(fixture.clinicName) }).click();
  await patient.getByRole("button", { name: new RegExp(fixture.doctorName) }).click();
  const slot = await pickFirstFreeSlot(patient);
  await expect(patient.getByTestId("summary-time")).not.toHaveText("—");
  await patient.getByLabel("Reason for visit").fill("Persistent cough");
  await shot(patient, "02-booking");
  await patient.getByRole("button", { name: "Confirm booking" }).click();

  await expect(patient).toHaveURL(/\/appointments\/[0-9a-f-]+\?booked=1$/);
  await expect(patient.getByText("Your appointment is booked")).toBeVisible();
  await expect(patient.locator("[data-status=booked]").first()).toBeVisible();
  await expect(patient.getByTestId("queue-card")).toContainText("You get a queue number when you check in");
  await expect(patient.getByTestId("live-indicator")).toHaveAttribute("data-mode", "live");
  const appointmentUrl = patient.url().replace(/\?.*$/, "");

  // The booked slot is no longer offered to anyone else.
  const slots = await api.get(`doctors/${(await (await api.get(`clinics/${fixture.clinicId}/doctors`, { headers: await patientAuth(email) })).json()).data[0].id}/slots?date=${slot.slice(0, 10)}`, {
    headers: await patientAuth(email),
  });
  const taken = (await slots.json()).data.find((s: { startsAt: string }) => s.startsAt === slot);
  expect(taken.available).toBe(false);

  // --- patient: check in ---
  await patient.getByRole("button", { name: "Check in" }).click();
  await expect(patient.getByText("You're checked in.")).toBeVisible();
  await expect(patient.getByTestId("ticket")).toHaveText("E-001");
  await expect(patient.getByTestId("people-ahead")).toHaveText("0");
  await expect(patient.getByText("You're next")).toBeVisible();

  // --- staff, in a separate session ---
  const staffContext = await (browser as Browser).newContext();
  const desk = await staffContext.newPage();
  await login(desk, fixture.staffEmail, PASSWORD);
  await expect(desk).toHaveURL(/\/desk$/);
  await expect(desk.getByTestId("live-indicator")).toHaveAttribute("data-mode", "live");
  const row = desk.getByTestId("queue-board").locator("[data-ticket='E-001']");
  await expect(row).toContainText("Rani E2E");
  await expect(desk.getByTestId("day-list")).toContainText("Persistent cough");
  await shot(desk, "05-desk-waiting");

  await desk.getByRole("button", { name: "Call next (E-001)" }).click();
  // The patient's page changes with no reload: pushed over SSE.
  await expect(patient.getByText("It's your turn")).toBeVisible();
  await expect(patient.locator("[data-status=called]")).toBeVisible();
  await shot(patient, "04-patient-called");

  await row.getByRole("button", { name: "Start" }).click();
  await expect(patient.locator("[data-status=in_service]")).toBeVisible();
  await expect(row.getByRole("button", { name: "Complete" })).toBeVisible();
  await row.getByRole("button", { name: "Complete" }).click();
  await expect(desk.getByText("The queue is empty.")).toBeVisible();

  // --- patient sees the outcome and history ---
  await expect(patient.locator("h1 + [data-status=completed]")).toBeVisible();
  await expect(patient.getByTestId("timeline")).toContainText("Visit completed");
  await expect(patient.getByTestId("timeline")).toContainText("Called in");
  await patient.goto("/notifications");
  await expect(patient.getByTestId("notifications")).toContainText("Now calling E-001");
  await expect(patient.getByTestId("notifications")).toContainText("Appointment confirmed");

  // --- dashboard reflects the completed visit ---
  await desk.getByRole("link", { name: "Dashboard" }).click();
  await expect(desk.getByTestId("dashboard")).toBeVisible();
  await expect(desk.getByTestId("dashboard")).toContainText("Completed visits");
  await expect(desk.getByTestId("dashboard").locator(".card").first()).toContainText("1");

  await patient.goto(appointmentUrl);
  await expect(patient.getByText("No actions available.")).toBeVisible();
  await staffContext.close();
});

test("a patient cannot reach staff pages, and reschedule/cancel work", async ({ page }) => {
  const email = `patient2-${run}@e2e.test`;
  await page.goto("/register");
  await page.getByLabel("Full name").fill("Bayu E2E");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/book$/);

  await page.goto("/desk");
  await expect(page).toHaveURL(/\/appointments$/);

  await page.goto("/book");
  await page.getByRole("button", { name: new RegExp(fixture.clinicName) }).click();
  await page.getByRole("button", { name: new RegExp(fixture.doctorName) }).click();
  // Book tomorrow, so the cancellation cut-off cannot interfere.
  await page.getByRole("option").nth(1).click();
  await page.getByTestId("slots").locator("button:not([disabled])").nth(4).click();
  await page.getByRole("button", { name: "Confirm booking" }).click();
  await expect(page).toHaveURL(/\/appointments\/[0-9a-f-]+/);

  await page.getByRole("button", { name: "Reschedule" }).click();
  await page.getByRole("option").nth(1).click();
  const before = await page.locator("dd").first().textContent();
  await page.getByTestId("slots").locator("button:not([disabled])").nth(6).click();
  await page.getByRole("button", { name: "Move appointment" }).click();
  await expect(page.getByText("Appointment moved.")).toBeVisible();
  await expect(page.locator("dd").first()).not.toHaveText(before!);
  await expect(page.getByTestId("timeline")).toContainText("Rescheduled");

  page.once("dialog", (d) => void d.accept());
  await page.getByRole("button", { name: "Cancel appointment" }).click();
  await expect(page.locator("h1 + [data-status=cancelled]")).toBeVisible();

  await page.getByRole("navigation").getByRole("link", { name: "My appointments" }).click();
  await page.getByRole("tab", { name: "Past" }).click();
  await expect(page.getByTestId("appointment-list")).toContainText(fixture.doctorName);
});

test("documentation screenshots of the seeded demo", async ({ browser }) => {
  test.skip(!SHOTS, "screenshots only when E2E_SCREENSHOTS is set");
  const ctx = await (browser as Browser).newContext();
  const page = await ctx.newPage();
  await login(page, "frontdesk@harbor-family.test", SEED_PASSWORD);
  await expect(page.getByTestId("queue-board")).toBeVisible();
  await expect(page.getByTestId("live-indicator")).toHaveAttribute("data-mode", "live");
  await shot(page, "06-desk-seeded");
  await page.getByRole("link", { name: "Dashboard" }).click();
  await expect(page.getByTestId("dashboard")).toBeVisible();
  await shot(page, "07-dashboard");
  await ctx.close();

  const p = await (await (browser as Browser).newContext()).newPage();
  await login(p, "patient@queuecare.test", SEED_PASSWORD);
  await expect(p.getByRole("heading", { name: "My appointments" })).toBeVisible();
  await p.getByRole("tab", { name: "Past" }).click();
  await expect(p.getByTestId("appointment-list")).toBeVisible();
  await shot(p, "03-appointments");
  await p.getByTestId("appointment-list").locator("a").first().click();
  await expect(p.getByTestId("timeline")).toBeVisible();
  await shot(p, "08-appointment-history");
  await p.goto("/login");

  const a = await (await (browser as Browser).newContext()).newPage();
  await login(a, "admin@queuecare.test", SEED_PASSWORD);
  await a.getByRole("link", { name: "Admin" }).click();
  await a.getByRole("tab", { name: "Doctors & hours" }).click();
  await a.getByLabel("Clinic").selectOption({ label: "Harbor Family Clinic" });
  await a.getByRole("button", { name: /Dr\. Maya Santoso/ }).click();
  await expect(a.getByTestId("schedule-row").first()).toBeVisible();
  await shot(a, "09-admin-hours");

  const anon = await (await (browser as Browser).newContext()).newPage();
  await anon.goto("/login");
  await shot(anon, "01-login");
});

const tokens = new Map<string, string>();
async function patientAuth(email: string) {
  if (!tokens.has(email)) {
    const res = await api.post("auth/login", { data: { email, password: PASSWORD } });
    tokens.set(email, (await res.json()).token);
  }
  return { authorization: `Bearer ${tokens.get(email)}` };
}
