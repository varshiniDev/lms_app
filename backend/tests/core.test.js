// End-to-end API tests: auth, permissions, row-level scoping, CRUD rules, syllabus, class-day generation.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { api, as, auth, login, expectStatus, ADMIN } from "./helpers.js";
import { query, closePool } from "../src/config/db.js";
import { todayLocal, weekdayOf } from "../src/utils/dates.js";

afterAll(() => closePool());

const S = {}; // shared state across the ordered tests below

describe("health & auth basics", () => {
  it("health check reports ok", async () => {
    const b = expectStatus(await api().get("/api/health"), 200);
    expect(b.data.status).toBe("ok");
  });

  it("rejects wrong password and unknown user with the same message", async () => {
    const a = await api().post("/api/auth/login").send({ username: ADMIN.username, password: "wrong-pass-1" });
    const b = await api().post("/api/auth/login").send({ username: "nobody", password: "wrong-pass-1" });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.body.error.message).toBe(b.body.error.message);
  });

  it("requires a token for protected routes", async () => {
    expectStatus(await api().get("/api/students"), 401);
    expectStatus(await api().get("/api/students").set(auth("forged.token.value")), 401);
  });

  it("admin can sign in and gets full permissions", async () => {
    const s = await login(ADMIN.username, ADMIN.password);
    S.admin = s.accessToken;
    expect(s.user.isAdmin).toBe(true);
    expect(s.user.permissions.students).toEqual(["view", "add", "edit", "delete"]);
    expect(s.refreshToken).toBeUndefined(); // web clients get it only as an httpOnly cookie
    const me = expectStatus(await as(S.admin, "get", "/api/auth/me"), 200);
    expect(me.data.username).toBe(ADMIN.username);
  });

  it("unknown API routes return JSON 404", async () => {
    const b = expectStatus(await as(S.admin, "get", "/api/nope"), 404);
    expect(b.error.code).toBe("NOT_FOUND");
  });
});

describe("master data and validation", () => {
  it("returns field-level validation errors", async () => {
    const b = expectStatus(await as(S.admin, "post", "/api/students", {}), 400);
    expect(b.error.code).toBe("VALIDATION_ERROR");
    const fields = b.error.details.map((d) => d.field);
    expect(fields).toEqual(expect.arrayContaining(["name", "phone"]));
  });

  it("creates a course (code upper-cased) and rejects a duplicate code", async () => {
    const c = expectStatus(await as(S.admin, "post", "/api/courses", { name: "Full Stack Python", code: "fspr", fee: 25000.5, level: "Intermediate" }), 201).data;
    expect(c.code).toBe("FSPR");
    expect(c.fee).toBe(25000.5);
    S.course = c;
    const dup = expectStatus(await as(S.admin, "post", "/api/courses", { name: "Copy", code: "FSPR" }), 409);
    expect(dup.error.details[0].field).toBe("code");
  });

  it("creates staff and students with automatic codes", async () => {
    S.trainer = expectStatus(await as(S.admin, "post", "/api/staff", { name: "Trainer One", email: "t1@example.com" }), 201).data;
    S.otherTrainer = expectStatus(await as(S.admin, "post", "/api/staff", { name: "Trainer Two" }), 201).data;
    S.counsellor = expectStatus(await as(S.admin, "post", "/api/staff", { name: "Front Desk", designation: "Counsellor", isTrainer: false }), 201).data;
    expect(S.trainer.staffCode).toBe("INS-001");
    S.s1 = expectStatus(await as(S.admin, "post", "/api/students", { name: "Student One", phone: "9000000001", email: "" }), 201).data;
    S.s2 = expectStatus(await as(S.admin, "post", "/api/students", { name: "Student Two", phone: "9000000002" }), 201).data;
    expect(S.s1.studentCode).toBe("STU-0001");
    expect(S.s1.email).toBeNull(); // "" from a form becomes null
    expect(S.s1.joinedOn).toBe(todayLocal());
  });

  it("never hands out the same code twice under concurrent requests", async () => {
    const res = await Promise.all(Array.from({ length: 8 }, (_, i) => as(S.admin, "post", "/api/students", { name: `Bulk ${i}`, phone: `90000001${i}0` })));
    const codes = res.map((r) => expectStatus(r, 201).data.studentCode);
    expect(new Set(codes).size).toBe(8);
  });

  it("validates batches: Meet link required, times and trainer checked", async () => {
    const base = { name: "FS-A", courseId: S.course.id, startDate: todayLocal(), classDays: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], startTime: "10:00", endTime: "11:00" };
    let b = expectStatus(await as(S.admin, "post", "/api/batches", base), 400);
    expect(b.error.details.map((d) => d.field)).toContain("meetLink");
    b = expectStatus(await as(S.admin, "post", "/api/batches", { ...base, meetLink: "https://meet.google.com/abc-defg-hij", endTime: "09:00" }), 400);
    expect(b.error.details.map((d) => d.field)).toContain("endTime");
    b = expectStatus(await as(S.admin, "post", "/api/batches", { ...base, meetLink: "https://meet.google.com/abc-defg-hij", trainerId: S.counsellor.id }), 400);
    expect(b.error.details[0].field).toBe("trainerId");
  });

  it("creates a batch and generates its class days", async () => {
    S.batch = expectStatus(await as(S.admin, "post", "/api/batches", {
      name: "FS-A", courseId: S.course.id, trainerId: S.trainer.id, mode: "Online", meetLink: "https://meet.google.com/abc-defg-hij?authuser=0",
      startDate: todayLocal(), classDays: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], startTime: "10:00", endTime: "11:00", status: "Active",
    }), 201).data;
    expect(S.batch.meetCode).toBe("abc-defg-hij");
    expect(S.batch.classDays).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]);
    const sessions = await query("SELECT session_date FROM class_sessions WHERE batch_id = ?", [S.batch.id]);
    expect(sessions.length).toBeGreaterThanOrEqual(24); // ~30 days x 6/7
    expect(sessions.every((s) => s.session_date >= todayLocal() && weekdayOf(s.session_date) !== "Sun")).toBe(true);
    S.otherBatch = expectStatus(await as(S.admin, "post", "/api/batches", {
      name: "FS-B", courseId: S.course.id, trainerId: S.otherTrainer.id, meetLink: "https://meet.google.com/xyz-abcd-efg", mode: "Offline", room: "Lab 1", startDate: todayLocal(),
    }), 201).data;
  });

  it("re-plans future class days when the timetable changes", async () => {
    expectStatus(await as(S.admin, "patch", `/api/batches/${S.batch.id}`, { classDays: ["Mon", "Wed"] }), 200);
    const sessions = await query("SELECT session_date FROM class_sessions WHERE batch_id = ?", [S.batch.id]);
    expect(sessions.length).toBeGreaterThan(0);
    expect(sessions.every((s) => ["Mon", "Wed"].includes(weekdayOf(s.session_date)))).toBe(true);
    expectStatus(await as(S.admin, "patch", `/api/batches/${S.batch.id}`, { classDays: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] }), 200);
  });

  it("enrolls students and rejects a duplicate enrollment", async () => {
    expectStatus(await as(S.admin, "post", "/api/enrollments", { studentId: S.s1.id, batchId: S.batch.id }), 201);
    expectStatus(await as(S.admin, "post", "/api/enrollments", { studentId: S.s2.id, batchId: S.otherBatch.id }), 201);
    const dup = expectStatus(await as(S.admin, "post", "/api/enrollments", { studentId: S.s1.id, batchId: S.batch.id }), 409);
    expect(dup.error.code).toBe("DUPLICATE");
  });

  it("blocks deleting a course that has batches", async () => {
    const b = expectStatus(await as(S.admin, "delete", `/api/courses/${S.course.id}`), 409);
    expect(b.error.code).toBe("IN_USE");
  });

  it("supports search, filters, sorting and pagination", async () => {
    let b = expectStatus(await as(S.admin, "get", "/api/students?search=Student%20Two"), 200);
    expect(b.meta.total).toBe(1);
    b = expectStatus(await as(S.admin, "get", "/api/students?pageSize=3&page=2&sort=name&order=asc"), 200);
    expect(b.meta).toMatchObject({ page: 2, pageSize: 3, total: 10, totalPages: 4 });
    b = expectStatus(await as(S.admin, "get", `/api/students?batchId=${S.batch.id}`), 200);
    expect(b.data.map((s) => s.id)).toEqual([S.s1.id]);
    b = expectStatus(await as(S.admin, "get", "/api/students?search=%25"), 200); // a literal % must not match everything
    expect(b.meta.total).toBe(0);
  });
});

describe("logins, levels and scoping", () => {
  it("creates portal logins linked to records (and validates the link)", async () => {
    const roles = expectStatus(await as(S.admin, "get", "/api/lookups?include=roles"), 200).data.roles;
    S.roleTrainer = roles.find((r) => r.kind === "trainer").id;
    S.roleStudent = roles.find((r) => r.kind === "student").id;
    const bad = expectStatus(await as(S.admin, "post", "/api/users", { username: "trainer1", fullName: "T", roleId: S.roleTrainer, password: "Trainer#123" }), 400);
    expect(bad.error.details[0].field).toBe("staffId");
    const weak = expectStatus(await as(S.admin, "post", "/api/users", { username: "trainer1", fullName: "T", roleId: S.roleTrainer, staffId: S.trainer.id, password: "short" }), 400);
    expect(weak.error.details[0].field).toBe("password");
    S.trainerUser = expectStatus(await as(S.admin, "post", "/api/users", { username: "trainer1", fullName: "Trainer One", roleId: S.roleTrainer, staffId: S.trainer.id, password: "Trainer#123" }), 201).data;
    S.studentUser = expectStatus(await as(S.admin, "post", "/api/users", { username: "student1", fullName: "Student One", roleId: S.roleStudent, studentId: S.s1.id, password: "Student#123" }), 201).data;
    expect(S.studentUser.mustChangePassword).toBe(true);
    const dup = expectStatus(await as(S.admin, "post", "/api/users", { username: "student1b", fullName: "x", roleId: S.roleStudent, studentId: S.s1.id, password: "Student#123" }), 409);
    expect(dup.error.details[0].field).toBe("studentId");
    S.trainerTok = (await login("trainer1", "Trainer#123")).accessToken;
    S.studentTok = (await login("student1", "Student#123")).accessToken;
  });

  it("a student sees only their own data", async () => {
    let b = expectStatus(await as(S.studentTok, "get", "/api/students"), 403); // no Students screen for the student level
    b = expectStatus(await as(S.studentTok, "get", "/api/batches"), 200);
    expect(b.data.map((x) => x.id)).toEqual([S.batch.id]);
    expect(b.data[0].meetLink).toBeUndefined(); // link only during the join window
    expectStatus(await as(S.studentTok, "get", `/api/batches/${S.otherBatch.id}`), 404);
    b = expectStatus(await as(S.studentTok, "get", "/api/enrollments"), 403);
    b = expectStatus(await as(S.studentTok, "get", "/api/lookups?include=students,batches,roles"), 200);
    expect(b.data.students).toEqual([expect.objectContaining({ id: S.s1.id, name: "Student One" })]);
    expect(b.data.students[0].phone).toBeUndefined();
    expect(b.data.roles).toEqual([]);
    expectStatus(await as(S.studentTok, "post", "/api/batches", { name: "x" }), 403);
  });

  it("a trainer sees only their own batches and students", async () => {
    let b = expectStatus(await as(S.trainerTok, "get", "/api/students"), 200);
    expect(b.data.map((s) => s.id)).toEqual([S.s1.id]);
    expect(b.data[0].feeStatus).toBeUndefined(); // trainers do not see fees
    expectStatus(await as(S.trainerTok, "get", `/api/students/${S.s2.id}`), 404);
    b = expectStatus(await as(S.trainerTok, "get", "/api/batches"), 200);
    expect(b.data.map((x) => x.id)).toEqual([S.batch.id]);
    expect(b.data[0].meetLink).toContain("meet.google.com");
    expectStatus(await as(S.trainerTok, "post", "/api/students", { name: "X", phone: "9000000099" }), 403);
    expectStatus(await as(S.trainerTok, "get", "/api/staff"), 403);
    expectStatus(await as(S.trainerTok, "get", "/api/users"), 403);
  });

  it("custom levels get exactly what the matrix grants", async () => {
    const role = expectStatus(await as(S.admin, "post", "/api/roles", { name: "Front desk", permissions: { students: ["add"], bogus: ["view"], fees: ["fly"] } }), 201).data;
    expect(role.permissions).toEqual({ students: ["view", "add"] }); // add implies view; unknown screens/actions dropped
    expectStatus(await as(S.admin, "post", "/api/users", { username: "desk", fullName: "Desk", roleId: role.id, password: "FrontDesk#1" }), 201);
    const tok = (await login("desk", "FrontDesk#1")).accessToken;
    expect(expectStatus(await as(tok, "get", "/api/students"), 200).meta.total).toBe(10);
    expectStatus(await as(tok, "post", "/api/students", { name: "Walk In", phone: "9111111111" }), 201);
    expectStatus(await as(tok, "delete", `/api/students/${S.s2.id}`), 403);
    expectStatus(await as(tok, "get", "/api/batches"), 403);
    expectStatus(await as(S.admin, "delete", `/api/roles/${role.id}`), 409); // still used by a login
  });

  it("built-in levels cannot be edited or deleted", async () => {
    expectStatus(await as(S.admin, "patch", `/api/roles/${S.roleTrainer}`, { name: "Coach" }), 403);
    expectStatus(await as(S.admin, "delete", `/api/roles/${S.roleStudent}`), 403);
  });

  it("protects the admin's own account", async () => {
    const me = expectStatus(await as(S.admin, "get", "/api/auth/me"), 200).data;
    expectStatus(await as(S.admin, "delete", `/api/users/${me.id}`), 403);
    expectStatus(await as(S.admin, "patch", `/api/users/${me.id}`, { isActive: false }), 403);
  });

  it("deleting a student with fee records is blocked; without, it also deletes the login", async () => {
    const tmp = expectStatus(await as(S.admin, "post", "/api/students", { name: "Temp", phone: "9222222222" }), 201).data;
    const u = expectStatus(await as(S.admin, "post", "/api/users", { username: "temp1", fullName: "Temp", roleId: S.roleStudent, studentId: tmp.id, password: "TempUser#1" }), 201).data;
    await query("INSERT INTO fees (student_id, course_id, total_amount) VALUES (?, ?, 1000)", [tmp.id, S.course.id]);
    const b = expectStatus(await as(S.admin, "delete", `/api/students/${tmp.id}`), 409);
    expect(b.error.message).toMatch(/Dropped/);
    await query("DELETE FROM fees WHERE student_id = ?", [tmp.id]);
    expectStatus(await as(S.admin, "delete", `/api/students/${tmp.id}`), 200);
    expect(await query("SELECT id FROM users WHERE id = ?", [u.id])).toHaveLength(0);
  });

  it("disabling a login locks it out immediately", async () => {
    expectStatus(await as(S.admin, "patch", `/api/users/${S.trainerUser.id}`, { isActive: false }), 200);
    expectStatus(await as(S.trainerTok, "get", "/api/batches"), 401);
    expectStatus(await api().post("/api/auth/login").send({ username: "trainer1", password: "Trainer#123" }), 401);
    expectStatus(await as(S.admin, "patch", `/api/users/${S.trainerUser.id}`, { isActive: true }), 200);
    S.trainerTok = (await login("trainer1", "Trainer#123")).accessToken;
  });
});

describe("sessions: refresh, logout, lockout, password change", () => {
  it("rotates refresh tokens and detects reuse of an old one", async () => {
    const s = await login("student1", "Student#123", { "X-Client-Type": "native" });
    expect(s.refreshToken).toBeTruthy();
    const r1 = expectStatus(await api().post("/api/auth/refresh").set("X-Client-Type", "native").send({ refreshToken: s.refreshToken }), 200).data;
    expect(r1.refreshToken).not.toBe(s.refreshToken);
    expectStatus(await api().post("/api/auth/refresh").set("X-Client-Type", "native").send({ refreshToken: s.refreshToken }), 401); // reuse!
    expectStatus(await api().post("/api/auth/refresh").set("X-Client-Type", "native").send({ refreshToken: r1.refreshToken }), 401); // whole sign-in revoked
  });

  it("web sign-in uses an httpOnly cookie that refresh and logout honour", async () => {
    const agent = (await import("supertest")).default.agent((await import("./helpers.js")).app);
    const l = await agent.post("/api/auth/login").send({ username: "student1", password: "Student#123" });
    expect(l.status).toBe(200);
    const cookie = l.headers["set-cookie"].join(";");
    expect(cookie).toMatch(/foundix_rt=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    expectStatus(await agent.post("/api/auth/refresh"), 200);
    expectStatus(await agent.post("/api/auth/logout"), 200);
    expect(expectStatus(await agent.post("/api/auth/refresh"), 200).data).toBeNull(); // cookie cleared: no session
  });

  it("locks an account after repeated wrong passwords", async () => {
    for (let i = 0; i < 5; i++) expectStatus(await api().post("/api/auth/login").send({ username: "desk", password: "Wrong#0000" }), 401);
    const b = expectStatus(await api().post("/api/auth/login").send({ username: "desk", password: "FrontDesk#1" }), 423);
    expect(b.error.message).toMatch(/locked/);
    const u = (await query("SELECT id FROM users WHERE username = 'desk'"))[0];
    expectStatus(await as(S.admin, "post", `/api/users/${u.id}/unlock`), 200);
    await login("desk", "FrontDesk#1");
  });

  it("changes a password and rejects the old one afterwards", async () => {
    const tok = (await login("student1", "Student#123")).accessToken;
    let b = expectStatus(await as(tok, "post", "/api/auth/change-password", { currentPassword: "nope", newPassword: "NewPass#2026" }), 400);
    expect(b.error.details[0].field).toBe("currentPassword");
    b = expectStatus(await as(tok, "post", "/api/auth/change-password", { currentPassword: "Student#123", newPassword: "weak" }), 400);
    expectStatus(await as(tok, "post", "/api/auth/change-password", { currentPassword: "Student#123", newPassword: "NewPass#2026" }), 200);
    expectStatus(await api().post("/api/auth/login").send({ username: "student1", password: "Student#123" }), 401);
    const me = (await login("student1", "NewPass#2026")).user;
    expect(me.mustChangePassword).toBe(false);
  });
});

describe("syllabus tree", () => {
  const outline = ["1. Python Basics", "12 topics", "1.1 Variables", "1.2 Loops", "1.2.1 For loops", "2. OOP", "2.1 Classes", "Some stray line"].join("\n");

  it("imports a pasted outline", async () => {
    const r = expectStatus(await as(S.admin, "post", `/api/courses/${S.course.id}/syllabus-import`, { text: outline }), 200).data;
    expect(r).toEqual({ modules: 2, topics: 4, skipped: 1 });
    const topics = expectStatus(await as(S.admin, "get", `/api/courses/${S.course.id}/syllabus`), 200).data;
    expect(topics).toHaveLength(6);
    const course = expectStatus(await as(S.admin, "get", `/api/courses/${S.course.id}`), 200).data;
    expect(course).toMatchObject({ moduleCount: 2, topicCount: 3 }); // leaves: 1.1, 1.2.1, 2.1
    S.topics = topics;
  });

  it("lets students read their course syllabus but not edit it", async () => {
    const tok = (await login("student1", "NewPass#2026")).accessToken;
    expectStatus(await as(tok, "get", `/api/courses/${S.course.id}/syllabus`), 200);
    expectStatus(await as(tok, "post", `/api/courses/${S.course.id}/syllabus`, { title: "Hack" }), 403);
  });

  it("adds, reorders and deletes (with sub-items) ", async () => {
    const mods = S.topics.filter((t) => t.parentId === null).sort((a, b) => a.position - b.position);
    const added = expectStatus(await as(S.admin, "post", `/api/courses/${S.course.id}/syllabus`, { title: "Projects" }), 201).data;
    expect(added.position).toBe(2);
    expectStatus(await as(S.admin, "post", `/api/courses/${S.course.id}/syllabus-reorder`, { parentId: null, orderedIds: [added.id, mods[1].id, mods[0].id] }), 200);
    const bad = expectStatus(await as(S.admin, "post", `/api/courses/${S.course.id}/syllabus-reorder`, { parentId: null, orderedIds: [added.id] }), 400);
    expect(bad.error.code).toBe("BAD_REQUEST");
    expectStatus(await as(S.admin, "delete", `/api/courses/${S.course.id}/syllabus/${mods[0].id}`), 200);
    const left = expectStatus(await as(S.admin, "get", `/api/courses/${S.course.id}/syllabus`), 200).data;
    expect(left.map((t) => t.title).sort()).toEqual(["Classes", "OOP", "Projects"]);
  });
});
