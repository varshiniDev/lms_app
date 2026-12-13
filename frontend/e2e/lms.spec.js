// Full browser walk-through of Foundix LMS against the test backend (see playwright.config.js).
// Runs in order: admin sets up the academy, then trainer, student and accounts logins use it.
import fs from "node:fs";
import path from "node:path";
import { test, expect } from "@playwright/test";

test.describe.configure({ mode: "serial" });

const envTest = fs.readFileSync(path.resolve("../backend/.env.test"), "utf8");
const envVal = (k) => (envTest.match(new RegExp(`^${k}=(.*)$`, "m"))?.[1] || "").trim().replace(/^"(.*)"$/, "$1");
const ADMIN = { username: envVal("ADMIN_USERNAME") || "testadmin", password: envVal("ADMIN_PASSWORD") };
const SHOTS = process.env.E2E_SHOTS || path.resolve("e2e/.shots");
fs.mkdirSync(SHOTS, { recursive: true });

const iso = (d) => d.toISOString().slice(0, 10);
const today = new Date();
const yesterday = iso(new Date(Date.now() - 86400000));
const inDays = (n) => iso(new Date(Date.now() + n * 86400000));
const S = { logins: {} };

/** Fail the test on any uncaught page error, console error or 5xx API response. */
function guard(page) {
  const problems = [];
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" && !/favicon|Download the React DevTools|ERR_ABORTED|status of 4\d\d/i.test(m.text())) problems.push(`console: ${m.text()}`); });
  page.on("response", (r) => { if (r.url().includes("/api/") && r.status() >= 500) problems.push(`HTTP ${r.status()} ${r.url()}`); });
  return problems;
}
async function shot(page, name) { await page.waitForTimeout(500); await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true }); }
async function login(page, username, password) {
  await page.goto("/login");
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: /^Sign in/ }).click();
}
async function signedInAsAdmin(page) {
  await login(page, ADMIN.username, ADMIN.password);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/Good (morning|afternoon|evening)/);
}
const toast = (page, text) => expect(page.locator(".toast").filter({ hasText: text }).first()).toBeVisible();
const drawer = (page) => page.getByRole("dialog");
async function setPassword(page, temp, next) {
  await expect(page.getByRole("heading", { name: "Set your own password" })).toBeVisible();
  await page.getByLabel("Current (temporary) password").fill(temp);
  await page.getByLabel("New password", { exact: true }).fill(next);
  await page.getByLabel("Confirm new password").fill(next);
  await page.getByRole("button", { name: "Save and continue" }).click();
}
async function createLogin(page, rowText, extra) {
  const row = page.locator("tr", { hasText: rowText }).first();
  await row.getByRole("button", { name: "Create login" }).click();
  if (extra) await extra();
  await page.getByRole("button", { name: "Create login" }).last().click();
  const box = page.getByRole("dialog").locator(".font-mono");
  await expect(box).toContainText("Username:");
  const t = await box.innerText();
  const out = { username: t.match(/Username:\s*(\S+)/)[1], password: t.match(/Password:\s*(\S+)/)[1] };
  await page.getByRole("button", { name: "Done" }).click();
  return out;
}

// ------------------------------------------------------------------ sign-in page
test("sign-in page: branding, quotes, programmes, wrong password", async ({ page }) => {
  const problems = guard(page);
  await page.goto("/login");
  await expect(page).toHaveTitle(/Foundix Academy LMS/);
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await expect(page.getByLabel("Quotes for learners").first()).toBeVisible();
  await expect(page.getByText("Our programmes")).toBeVisible();
  await expect(page.getByText("Full Stack Python Development")).toBeVisible();
  await expect(page.getByText("Generative AI Engineering")).toBeVisible();
  await page.getByRole("button", { name: "Next quote" }).first().click();
  await shot(page, "01-login");
  await page.getByLabel("Username").fill(ADMIN.username);
  await page.getByLabel("Password", { exact: true }).fill("wrong-password-1");
  await page.getByRole("button", { name: /^Sign in/ }).click();
  await expect(page.getByRole("alert")).toContainText("Wrong username or password.");
  expect(problems.filter((p) => !p.includes("401"))).toEqual([]);
});

// ------------------------------------------------------------------ admin: every screen opens
test("admin: dashboard and every screen open without errors", async ({ page }) => {
  const problems = guard(page);
  await signedInAsAdmin(page);
  await expect(page.getByText("Active students").first()).toBeVisible();
  await shot(page, "02-admin-dashboard-empty");
  const screens = [
    ["Students", "Students"], ["Trainers & staff", "Trainers & staff"], ["Courses & syllabus", "Courses"], ["Batches", "Batches"],
    ["Enrollments", "Enrollments"], ["Classes", "Classes"], ["Attendance", "Attendance"], ["Recordings", "Recordings"],
    ["Class notes", "Class notes"], ["Syllabus progress", "Syllabus progress"], ["Study materials", "Study materials"],
    ["Assignments", "Assignments"], ["Assessments", "Assessments"], ["Progress", "Student progress"], ["Fees & payments", "Fees & payments"],
    ["Certificates", "Certificates"], ["Announcements", "Announcements"], ["Reports", "Reports"], ["Users & logins", "Users & logins"],
    ["User levels", "User levels"], ["Settings", "Settings"], ["Dashboard", /Good/],
  ];
  for (const [link, heading] of screens) {
    await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: link, exact: true }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText(heading);
    await expect(page.locator(".skeleton")).toHaveCount(0, { timeout: 15000 });
  }
  expect(problems).toEqual([]);
});

// ------------------------------------------------------------------ admin: master data through the forms
test("admin: staff, students, batch, enrollments and logins via the forms", async ({ page }) => {
  const problems = guard(page);
  await signedInAsAdmin(page);

  // staff: a trainer and an accounts person (designation dropdown)
  await page.goto("/staff");
  for (const [name, designation] of [["Ravi Kumar", "Trainer"], ["Priya Nair", "Accounts / Fees"]]) {
    await page.getByRole("button", { name: "Add staff member" }).first().click();
    await drawer(page).getByLabel("Full name").fill(name);
    await drawer(page).getByLabel("Designation").selectOption(designation);
    await drawer(page).getByLabel("Phone").fill("9840011111");
    await drawer(page).getByLabel(/Also create a login/).uncheck();
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await toast(page, `${name} added.`);
  }
  await expect(page.locator("tr", { hasText: "Ravi Kumar" })).toContainText("Trainer");
  await expect(page.locator("tr", { hasText: "Priya Nair" })).toContainText("Office");
  await shot(page, "03-staff");

  // students (one with a validation error first)
  await page.goto("/students");
  await page.getByRole("button", { name: "Add student" }).first().click();
  await drawer(page).getByLabel("Full name").fill("Anu Sharma");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(drawer(page).getByText(/valid phone|Phone is required/)).toBeVisible();
  await drawer(page).getByLabel(/^Phone/).fill("9876500001");
  await drawer(page).getByLabel("City").fill("Chennai");
  await expect(drawer(page).getByLabel(/Also create a login/)).toBeChecked();
  await drawer(page).getByLabel("Username", { exact: true }).fill("anu.student");
  await drawer(page).getByLabel("Password", { exact: true }).fill("Welcome#2026");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await toast(page, "Anu Sharma added.");
  const created = page.getByRole("dialog", { name: "Login created for Anu Sharma" });
  await expect(created).toContainText("Username: anu.student");
  await expect(created).toContainText("Password: Welcome#2026");
  S.logins.student = { username: "anu.student", password: "Welcome#2026" };
  await created.getByRole("button", { name: "Done" }).click();
  for (const [n, ph] of [["Karthik Raja", "9876500002"], ["Temp Delete", "9876500009"]]) {
    await page.getByRole("button", { name: "Add student" }).first().click();
    await drawer(page).getByLabel("Full name").fill(n);
    await drawer(page).getByLabel(/^Phone/).fill(ph);
    await drawer(page).getByLabel(/Also create a login/).uncheck();
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await toast(page, `${n} added.`);
  }
  // search, edit, delete with confirmation
  await page.getByRole("searchbox", { name: "Search" }).fill("Karthik");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.locator("tr", { hasText: "Karthik Raja" }).getByRole("button", { name: "Edit" }).click();
  await drawer(page).getByLabel("City").fill("Madurai");
  await page.getByRole("button", { name: "Save changes" }).click();
  await toast(page, "Changes saved.");
  await expect(page.locator("tr", { hasText: "Karthik Raja" })).toBeVisible();
  await page.getByRole("searchbox", { name: "Search" }).fill("Temp");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await page.locator("tr", { hasText: "Temp Delete" }).getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("Delete Temp Delete?");
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await toast(page, "Deleted.");
  await page.getByRole("button", { name: "Clear" }).click();
  await expect(page.locator("tbody tr")).toHaveCount(2);
  await shot(page, "04-students");

  // batch
  await page.goto("/batches");
  await page.getByRole("button", { name: "Add batch" }).first().click();
  const d = drawer(page);
  await d.getByLabel("Batch name").fill("FSPY-E2E Morning");
  await d.getByLabel("Course").selectOption({ label: "Full Stack Python Development (FSPY)" });
  await d.getByLabel("Trainer").selectOption({ label: "Ravi Kumar" });
  await d.getByLabel("Google Meet link").fill("https://meet.google.com/abc-defg-hij");
  await d.getByLabel("Class starts").fill("10:00");
  await d.getByLabel("Class ends").fill("11:00");
  await d.getByLabel("Start date").fill(inDays(-7));
  await d.getByLabel("Status").selectOption("Active");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await toast(page, "FSPY-E2E Morning added.");
  await shot(page, "05-batches");

  // enrollments
  await page.goto("/enrollments");
  for (const s of ["Anu Sharma", "Karthik Raja"]) {
    await page.getByRole("button", { name: "Enroll student" }).first().click();
    await drawer(page).getByLabel("Student").selectOption({ label: new RegExp(s).source ? (await drawer(page).getByLabel("Student").locator("option", { hasText: s }).innerText()) : s });
    await drawer(page).getByLabel("Batch").selectOption({ label: "FSPY-E2E Morning" });
    await drawer(page).getByLabel("Attends").selectOption("Online");
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await toast(page, `${s} in FSPY-E2E Morning added.`);
  }

  // logins: student, trainer, accounts
  await page.goto("/students");
  await expect(page.locator("tr", { hasText: "Anu Sharma" }).getByRole("button", { name: "Create login" })).toHaveCount(0); // already has one
  await page.goto("/staff");
  S.logins.trainer = await createLogin(page, "Ravi Kumar");
  S.logins.accounts = await createLogin(page, "Priya Nair", async () => {
    await expect(page.getByLabel("User level")).toHaveValue(/\d+/);
    await page.getByLabel("User level").selectOption({ label: "Accounts" });
  });
  await page.goto("/users");
  for (const n of ["Anu Sharma", "Ravi Kumar", "Priya Nair"]) await expect(page.locator("tr", { hasText: n })).toBeVisible();
  await expect(page.locator("tr", { hasText: "Priya Nair" })).toContainText("Accounts");
  await shot(page, "06-users");
  expect(problems).toEqual([]);
});

// ------------------------------------------------------------------ syllabus editor
test("admin: course syllabus tree editor", async ({ page }) => {
  const problems = guard(page);
  await signedInAsAdmin(page);
  await page.goto("/courses");
  await page.getByText("Full Stack Python Development").first().click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Full Stack Python Development");
  await expect(page.getByText("Week 1 - Python Foundations")).toBeVisible();
  await page.getByRole("button", { name: "Expand all" }).click();
  await expect(page.getByText("Installing Python 3.13, VS Code and Git")).toBeVisible();
  await shot(page, "07-syllabus-tree");
  await page.getByRole("button", { name: "Add module" }).click();
  await page.getByLabel("Title").fill("Week 13 - Bonus projects");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await toast(page, "Saved.");
  const row = page.locator("li", { hasText: "Week 13 - Bonus projects" }).first();
  await row.hover();
  await row.getByRole("button", { name: "Delete" }).first().click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("Week 13 - Bonus projects")).toHaveCount(0);
  expect(problems).toEqual([]);
});

// ------------------------------------------------------------------ class day
test("admin: extra class, attendance, topics, notes and recording", async ({ page }) => {
  const problems = guard(page);
  await signedInAsAdmin(page);
  await page.goto("/classes");
  await page.getByRole("button", { name: "Add extra class" }).click();
  const m = page.getByRole("dialog");
  await m.getByLabel("Batch").selectOption({ label: "FSPY-E2E Morning" });
  await m.getByLabel("Date").fill(yesterday);
  await m.getByLabel("Title").fill("Kick-off class");
  await m.getByLabel("Starts").fill("09:00");
  await m.getByLabel("Ends").fill("10:00");
  await m.getByRole("button", { name: "Add class" }).click();
  await toast(page, "Class added.");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("FSPY-E2E Morning");
  S.classUrl = page.url().replace(/\?.*$/, "");

  // attendance
  await page.getByRole("radio", { name: "Present" }).first().click();
  await page.getByRole("radiogroup", { name: "Attendance for Karthik Raja" }).getByRole("radio", { name: "Absent" }).click();
  await page.getByRole("button", { name: "Save attendance" }).click();
  await toast(page, "Attendance saved.");
  await expect(page.getByText(/Last saved/)).toBeVisible();
  await shot(page, "08-class-attendance");

  // topics
  await page.getByRole("tab", { name: /Topics covered/ }).click();
  await page.getByRole("button", { name: /Week 1 - Python Foundations/ }).click();
  await page.getByLabel(/Running scripts, the REPL/).check();
  await page.getByLabel(/Variables, data types and operators/).check();
  await page.getByRole("button", { name: "Save topics" }).click();
  await toast(page, "Topics saved.");
  await shot(page, "09-class-topics");

  // notes
  await page.getByRole("tab", { name: /Notes/ }).click();
  await page.getByLabel("Class notes").fill("Installed Python, wrote hello world, learned variables.");
  await page.getByLabel("Homework").fill("Write a program that prints your name 5 times.");
  await page.getByRole("button", { name: "Save notes" }).click();
  await toast(page, "Notes saved.");

  // recording
  await page.getByRole("tab", { name: /Recordings/ }).click();
  await page.getByRole("button", { name: "Add recording" }).click();
  await page.getByLabel("Video link").fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  await page.getByLabel("Title (optional)").fill("Day 1 - Kick-off");
  await page.getByRole("button", { name: "Add recording" }).last().click();
  await toast(page, "Recording added.");
  await page.getByRole("button", { name: "Play" }).click();
  await expect(page.locator("iframe")).toHaveAttribute("src", /youtube-nocookie\.com\/embed\/dQw4w9WgXcQ/);
  await page.keyboard.press("Escape");
  await shot(page, "10-class-recordings");
  expect(problems).toEqual([]);
});

// ------------------------------------------------------------------ learning
test("admin: material upload + download, assignment, assessment marks", async ({ page }) => {
  const problems = guard(page);
  await signedInAsAdmin(page);
  await page.goto("/materials");
  await page.getByRole("button", { name: "Add material" }).click();
  await drawer(page).getByLabel("Title").fill("Week 1 slides");
  await drawer(page).getByLabel("Course").selectOption({ label: "Full Stack Python Development" });
  await drawer(page).getByLabel("Batch").selectOption({ label: "FSPY-E2E Morning" });
  await page.locator("#m-f").setInputFiles({ name: "week1-slides.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 Foundix test") });
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await toast(page, "Material added.");
  const dl = page.waitForEvent("download");
  await page.locator("tr", { hasText: "Week 1 slides" }).getByRole("button", { name: "Download" }).click();
  expect((await dl).suggestedFilename()).toBe("week1-slides.pdf");
  await shot(page, "11-materials");

  await page.goto("/assignments");
  await page.getByRole("button", { name: "New assignment" }).first().click();
  await drawer(page).getByLabel("Title").fill("Python basics exercise");
  await drawer(page).getByLabel("Batch").selectOption({ label: "FSPY-E2E Morning" });
  await drawer(page).getByLabel("Due date").fill(inDays(3));
  await drawer(page).getByLabel("Maximum marks").fill("20");
  await drawer(page).getByLabel("Instructions").fill("Solve the 5 problems and upload your .py file.");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await toast(page, "Python basics exercise added.");

  await page.goto("/assessments");
  await page.getByRole("button", { name: "New assessment" }).first().click();
  await drawer(page).getByLabel("Title").fill("Unit test 1");
  await drawer(page).getByLabel("Batch").selectOption({ label: "FSPY-E2E Morning" });
  await drawer(page).getByLabel("Date").fill(yesterday);
  await drawer(page).getByLabel("Maximum marks").fill("50");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await toast(page, "Unit test 1 added.");
  await page.getByText("Unit test 1").first().click();
  await page.getByLabel("Marks for Anu Sharma").fill("46");
  await page.getByLabel("Marks for Karthik Raja").fill("60");
  await expect(page.getByText("Marks must be between 0 and 50.")).toBeVisible();
  await page.getByLabel("Marks for Karthik Raja").fill("22");
  await page.getByRole("button", { name: /Save marks/ }).click();
  await toast(page, "Marks saved.");
  await expect(page.locator("li", { hasText: "Anu Sharma" })).toContainText("A+");
  await expect(page.locator("li", { hasText: "Karthik Raja" })).toContainText("F");
  await shot(page, "12-assessment-marks");
  expect(problems).toEqual([]);
});

// ------------------------------------------------------------------ finance
test("admin: fee, payment with receipt PDF, certificate PDF and public verification", async ({ page }) => {
  const problems = guard(page);
  await signedInAsAdmin(page);
  await page.goto("/fees");
  await page.getByRole("button", { name: "Add fee record" }).first().click();
  await drawer(page).getByLabel("Student").selectOption({ label: (await drawer(page).getByLabel("Student").locator("option", { hasText: "Anu Sharma" }).innerText()) });
  await drawer(page).getByLabel("Course").selectOption({ label: "Full Stack Python Development" });
  await drawer(page).getByLabel("Total fee (₹)").fill("25000");
  await drawer(page).getByLabel("Due date").fill(inDays(10));
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await toast(page, "added.");
  await page.locator("tr", { hasText: "Anu Sharma" }).getByRole("button", { name: "Pay" }).click();
  await page.getByLabel("Amount (₹)").fill("10000");
  await page.getByLabel("Reference / UTR no.").fill("UTR123456");
  const receipt = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save payment" }).click();
  expect((await receipt).suggestedFilename()).toMatch(/^RCPT-\d{5}\.pdf$/);
  await toast(page, "Payment recorded.");
  await expect(page.locator("tr", { hasText: "Anu Sharma" })).toContainText("Partial");
  await page.locator("tr", { hasText: "Anu Sharma" }).click();
  await expect(drawer(page)).toContainText("UTR123456");
  await shot(page, "13-fee-detail");
  await page.keyboard.press("Escape");

  await page.goto("/certificates");
  await page.getByRole("button", { name: "Issue certificate" }).first().click();
  await drawer(page).getByLabel("Student").selectOption({ label: (await drawer(page).getByLabel("Student").locator("option", { hasText: "Anu Sharma" }).innerText()) });
  await drawer(page).getByLabel("Course").selectOption({ label: "Full Stack Python Development" });
  await drawer(page).getByLabel("Grade").fill("A");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await toast(page, "added.");
  const pdf = page.waitForEvent("download");
  await page.locator("tr", { hasText: "Anu Sharma" }).getByRole("button", { name: "PDF" }).click();
  expect((await pdf).suggestedFilename()).toMatch(/^CERT-\d{5}\.pdf$/);
  await page.locator("tr", { hasText: "Anu Sharma" }).getByRole("button", { name: "View details" }).click();
  const code = (await drawer(page).locator("dt", { hasText: "Verification code" }).locator("xpath=following-sibling::dd").innerText()).trim();
  await page.keyboard.press("Escape");
  await page.goto(`/verify/${code}`);
  await expect(page.getByText("Genuine certificate")).toBeVisible();
  await expect(page.getByText("Anu Sharma")).toBeVisible();
  await shot(page, "14-verify");
  expect(problems).toEqual([]);
});

// ------------------------------------------------------------------ office
test("admin: announcement, report with Excel export, levels, academy settings", async ({ page }) => {
  const problems = guard(page);
  await signedInAsAdmin(page);
  await page.goto("/announcements");
  await page.getByRole("button", { name: "New announcement" }).first().click();
  await drawer(page).getByLabel("Title").fill("Holiday on Monday");
  await drawer(page).getByLabel("Message").fill("The academy is closed on Monday for Pongal. Classes resume Tuesday.");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await toast(page, "Holiday on Monday added.");

  await page.goto("/reports");
  await page.getByRole("button", { name: "Attendance summary" }).click();
  await page.getByLabel("From").fill(inDays(-7));
  await page.getByRole("button", { name: "Run report" }).click();
  await expect(page.locator("tr", { hasText: "Anu Sharma" })).toContainText("100%");
  const x = page.waitForEvent("download");
  await page.getByRole("button", { name: "Excel" }).click();
  expect((await x).suggestedFilename()).toMatch(/^attendance-.*\.xlsx$/);
  await shot(page, "15-reports");

  await page.goto("/levels");
  await expect(page.getByText("Accounts", { exact: true })).toBeVisible();
  await expect(page.getByText("Front office", { exact: true })).toBeVisible();

  // profile picture (resized in the browser, stored by the API, shown in the top bar)
  await page.goto("/settings");
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  await page.getByLabel("Profile picture file").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: png });
  await toast(page, "Picture updated.");
  await expect(page.locator("header img[src*=\"/avatars/\"]").first()).toHaveAttribute("src", /\/api\/public\/avatars\/[a-f0-9]{32}\.jpg/);
  const img = await page.request.get(await page.locator("header img[src*=\"/avatars/\"]").first().getAttribute("src"));
  expect(img.status()).toBe(200);

  await page.goto("/settings?tab=academy");
  await page.getByLabel("Phone").fill("+91 90000 12345");
  await page.getByLabel("Address").fill("Chennai, Tamil Nadu");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await toast(page, "Academy details saved.");

  await page.goto("/");
  await expect(page.getByText("Fee collections")).toBeVisible();
  await expect(page.getByText("Recent activity")).toBeVisible();
  await shot(page, "16-admin-dashboard");
  expect(problems).toEqual([]);
});

// ------------------------------------------------------------------ trainer
test("trainer: first sign-in, own batch only, grading screen", async ({ page }) => {
  const problems = guard(page);
  await login(page, S.logins.trainer.username, S.logins.trainer.password);
  await setPassword(page, S.logins.trainer.password, "TrainerNew#2026");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/Good/);
  await expect(page.getByText("My batches").first()).toBeVisible();
  await shot(page, "17-trainer-dashboard");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await expect(nav.getByRole("link", { name: "Fees & payments" })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "Users & logins" })).toHaveCount(0);
  await nav.getByRole("link", { name: "My students" }).click();
  await expect(page.locator("tbody tr")).toHaveCount(2);
  await page.goto(S.classUrl);
  await expect(page.getByRole("radiogroup", { name: "Attendance for Anu Sharma" })).toBeVisible();
  await page.goto("/fees");
  await expect(page).not.toHaveURL(/\/fees$/);
  expect(problems).toEqual([]);
});

// ------------------------------------------------------------------ student
test("student: dashboard, timeline, recording, submit assignment, fees, certificate", async ({ page }) => {
  const problems = guard(page);
  await login(page, S.logins.student.username, S.logins.student.password);
  await setPassword(page, S.logins.student.password, "StudentNew#2026");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/Anu/);
  await expect(page.getByRole("link", { name: "Continue learning" })).toBeVisible();
  await shot(page, "18-student-dashboard");
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await expect(nav.getByRole("link", { name: "Students" })).toHaveCount(0);

  await nav.getByRole("link", { name: "My attendance" }).click();
  await expect(page.getByText("100%").first()).toBeVisible();
  await expect(page.getByText("Running scripts, the REPL and Jupyter notebooks", { exact: false }).first()).toBeVisible();
  await shot(page, "19-student-attendance");

  await nav.getByRole("link", { name: "Class recordings" }).click();
  await page.getByRole("button", { name: "Play" }).first().click();
  await expect(page.locator("iframe")).toHaveAttribute("src", /youtube-nocookie/);
  await expect(page.getByRole("dialog")).toContainText("Anu Sharma");
  await page.keyboard.press("Escape");

  await nav.getByRole("link", { name: "My assignments" }).click();
  await page.getByText("Python basics exercise").first().click();
  await page.getByLabel("Answer / notes").fill("My solutions are attached.");
  await page.locator("#s-f").setInputFiles({ name: "solutions.py", mimeType: "text/x-python", buffer: Buffer.from("print('hello')\n") });
  await page.getByRole("button", { name: "Submit" }).click();
  await toast(page, "Submitted.");
  await expect(page.getByText("Submitted").first()).toBeVisible();
  await shot(page, "20-student-assignment");

  await nav.getByRole("link", { name: "My fees" }).click();
  await expect(page.locator("tr", { hasText: "Full Stack Python Development" }).or(page.getByText("Full Stack Python Development")).first()).toBeVisible();
  await nav.getByRole("link", { name: "My certificates" }).click();
  await expect(page.getByText(/CERT-\d{5}/).first()).toBeVisible();
  await page.goto("/students");
  await expect(page).not.toHaveURL(/\/students$/);
  expect(problems).toEqual([]);
});

test("trainer: grades the student's submission", async ({ page }) => {
  const problems = guard(page);
  await login(page, S.logins.trainer.username, "TrainerNew#2026");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/Good/);
  await page.goto("/assignments");
  await page.getByText("Python basics exercise").first().click();
  await page.locator("li", { hasText: "Anu Sharma" }).getByRole("button", { name: "Grade" }).click();
  await page.getByLabel(/Marks \(out of 20\)/).fill("18");
  await page.getByLabel("Feedback").fill("Well done!");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await toast(page, "Saved.");
  await expect(page.locator("li", { hasText: "Anu Sharma" })).toContainText("18/20");
  expect(problems).toEqual([]);
});

// ------------------------------------------------------------------ accounts (office login)
test("accounts login: fees only", async ({ page }) => {
  const problems = guard(page);
  await login(page, S.logins.accounts.username, S.logins.accounts.password);
  await setPassword(page, S.logins.accounts.password, "AccountsNew#2026");
  await expect(page.getByText("Collected this month")).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await expect(nav.getByRole("link", { name: "Fees & payments" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Classes" })).toHaveCount(0);
  await shot(page, "21-accounts-dashboard");
  expect(problems).toEqual([]);
});

// ------------------------------------------------------------------ phones and tablets
for (const [name, vp] of [["phone", { width: 390, height: 844 }], ["tablet", { width: 820, height: 1180 }]]) {
  test(`responsive ${name}: no sideways scrolling, menu drawer works`, async ({ page }) => {
    const problems = guard(page);
    await page.setViewportSize(vp);
    await page.goto("/login");
    await shot(page, `22-${name}-login`);
    await signedInAsAdmin(page);
    for (const url of ["/", "/students", "/fees", "/classes", S.classUrl.replace(/^https?:\/\/[^/]+/, ""), "/courses"]) {
      await page.goto(url);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.locator(".skeleton")).toHaveCount(0, { timeout: 15000 });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `horizontal overflow on ${url}`).toBeLessThanOrEqual(1);
    }
    await page.goto("/");
    await expect(page.getByRole("navigation", { name: "Quick navigation" })).toBeVisible(); // app-style tab bar
    await shot(page, `25-${name}-dashboard`);
    await page.goto("/students");
    await shot(page, `23-${name}-students`);
    // floating + opens the form, and its Create button is on screen even with the login fields
    await page.locator(".fab").click();
    await expect(page.getByRole("button", { name: "Create", exact: true })).toBeInViewport();
    await shot(page, `26-${name}-add-form`);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Open menu" }).click();
    await expect(page.getByRole("navigation", { name: "Main navigation" })).toBeInViewport();
    await shot(page, `24-${name}-menu`);
    await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Batches" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Batches");
    expect(problems).toEqual([]);
  });
}

test("sign out returns to the sign-in page and protects screens", async ({ page }) => {
  await signedInAsAdmin(page);
  await page.getByRole("button", { name: /Foundix|Admin/ }).last().click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await page.goto("/students");
  await expect(page).toHaveURL(/\/login/);
});
