// Screens a user level can grant (view / add / edit / delete). "users", "levels" and system settings are admin-only.
export const SCREENS = [
  "dashboard", "students", "staff", "courses", "batches", "enrollment", "schedule", "attendance", "syllabus", "notes",
  "recordings", "assignments", "assessments", "monitoring", "materials", "fees", "certificates", "announcements", "reports",
];
export const ACTIONS = ["view", "add", "edit", "delete"];
const FULL = [...ACTIONS];

// Built-in levels. Created / refreshed by `npm run db:bootstrap`. Row-level limits (own batches / own records)
// are enforced separately by the scope rules in each service.
export const SYSTEM_ROLES = [
  { name: "Administrator", kind: "admin", description: "Full access to every screen, users and settings", permissions: {} },
  {
    name: "Trainer", kind: "trainer",
    description: "Trainer portal: own batches and students, class days (attendance, topics, notes, recordings), assignments, results, materials",
    permissions: {
      dashboard: ["view"], students: ["view"], courses: ["view"], batches: ["view"], schedule: FULL, attendance: ["view", "add", "edit"],
      syllabus: ["view", "add", "delete"], notes: FULL, recordings: ["view", "add", "edit"], monitoring: ["view"], assignments: FULL,
      assessments: FULL, materials: FULL, announcements: ["view"],
    },
  },
  {
    name: "Student", kind: "student",
    description: "Student portal: own classes, recordings, attendance, syllabus, notes, assignments, results, fees and certificates",
    permissions: {
      dashboard: ["view"], courses: ["view"], batches: ["view"], schedule: ["view"], attendance: ["view"], syllabus: ["view"], notes: ["view"],
      recordings: ["view"], monitoring: ["view"], assignments: ["view"], assessments: ["view"], materials: ["view"], fees: ["view"],
      certificates: ["view"], announcements: ["view"],
    },
  },
];

// Ready-made levels for office staff. Created once if missing (custom: the administrator may change or delete them).
export const STARTER_ROLES = [
  {
    name: "Accounts", description: "Fees, payments and receipts; reads students, batches and reports",
    permissions: { dashboard: ["view"], students: ["view"], courses: ["view"], batches: ["view"], enrollment: ["view"], fees: FULL, certificates: ["view"], announcements: ["view"], reports: ["view"] },
  },
  {
    name: "Front office", description: "Admissions: students, enrollments, fee collection and announcements",
    permissions: { dashboard: ["view"], students: ["view", "add", "edit"], courses: ["view"], batches: ["view"], enrollment: ["view", "add", "edit"], schedule: ["view"], fees: ["view", "add"], certificates: ["view"], announcements: FULL, reports: ["view"] },
  },
];

/** Clean a permissions object from the client: known screens/actions only; add/edit/delete imply view. */
export function normalizePermissions(input) {
  const out = {};
  for (const screen of SCREENS) {
    const acts = Array.isArray(input?.[screen]) ? ACTIONS.filter((a) => input[screen].includes(a)) : [];
    if (acts.length) out[screen] = acts.includes("view") ? acts : ["view", ...acts];
  }
  return out;
}
