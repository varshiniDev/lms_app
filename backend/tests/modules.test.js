// End-to-end tests for class days, recordings, materials, assignments, assessments, fees, certificates,
// announcements, dashboards, monitoring and reports. Self-contained: creates its own course/batches/logins.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { api, as, auth, login, expectStatus, ADMIN } from "./helpers.js";
import { closePool } from "../src/config/db.js";
import { todayLocal, addDays, nowLocalTime, minutesOf } from "../src/utils/dates.js";

afterAll(() => closePool());

const S = {};
const today = todayLocal();
const yesterday = addDays(today, -1);
const hhmm = (mins) => `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;

beforeAll(async () => {
  S.admin = (await login(ADMIN.username, ADMIN.password)).accessToken;
  const A = (m, u, b) => as(S.admin, m, u, b);
  S.course = expectStatus(await A("post", "/api/courses", { name: "Modules Course", code: "MODT", fee: 10000 }), 201).data;
  S.otherCourse = expectStatus(await A("post", "/api/courses", { name: "Other Course", code: "OTHR" }), 201).data;
  expectStatus(await A("post", `/api/courses/${S.course.id}/syllabus-import`, { text: "1. Basics\n1.1 Intro\n1.2 Variables\n2. Flow\n2.1 Loops\n2.2 Functions", mode: "replace" }), 200);
  S.topics = expectStatus(await A("get", `/api/courses/${S.course.id}/syllabus`), 200).data;
  S.trainer = expectStatus(await A("post", "/api/staff", { name: "Mod Trainer" }), 201).data;
  S.trainer2 = expectStatus(await A("post", "/api/staff", { name: "Mod Trainer Two" }), 201).data;
  S.batch = expectStatus(await A("post", "/api/batches", {
    name: "MOD-A", courseId: S.course.id, trainerId: S.trainer.id, mode: "Online", meetLink: "https://meet.google.com/mod-abcd-efg",
    startDate: addDays(today, -10), status: "Active",
  }), 201).data;
  S.batchB = expectStatus(await A("post", "/api/batches", {
    name: "MOD-B", courseId: S.course.id, trainerId: S.trainer2.id, mode: "Offline", meetLink: "https://meet.google.com/mod-bbbb-ccc",
    startDate: addDays(today, -10), status: "Active",
  }), 201).data;
  S.s1 = expectStatus(await A("post", "/api/students", { name: "Mod Student One", phone: "9100000001" }), 201).data;
  S.s2 = expectStatus(await A("post", "/api/students", { name: "Mod Student Two", phone: "9100000002" }), 201).data;
  S.s3 = expectStatus(await A("post", "/api/students", { name: "Mod Student Three", phone: "9100000003" }), 201).data; // in batch B only
  for (const [s, b] of [[S.s1, S.batch], [S.s2, S.batch], [S.s3, S.batchB]]) {
    expectStatus(await A("post", "/api/enrollments", { studentId: s.id, batchId: b.id, mode: "Online", enrolledOn: addDays(today, -10) }), 201);
  }
  const roles = expectStatus(await A("get", "/api/lookups?include=roles"), 200).data.roles;
  const rt = roles.find((r) => r.kind === "trainer").id;
  const rs = roles.find((r) => r.kind === "student").id;
  expectStatus(await A("post", "/api/users", { username: "m_trainer", fullName: "Mod Trainer", roleId: rt, staffId: S.trainer.id, password: "Trainer#123" }), 201);
  expectStatus(await A("post", "/api/users", { username: "m_trainer2", fullName: "Mod Trainer Two", roleId: rt, staffId: S.trainer2.id, password: "Trainer#123" }), 201);
  expectStatus(await A("post", "/api/users", { username: "m_student", fullName: "Mod Student One", roleId: rs, studentId: S.s1.id, password: "Student#123" }), 201);
  expectStatus(await A("post", "/api/users", { username: "m_student3", fullName: "Mod Student Three", roleId: rs, studentId: S.s3.id, password: "Student#123" }), 201);
  S.tr = (await login("m_trainer", "Trainer#123")).accessToken;
  S.tr2 = (await login("m_trainer2", "Trainer#123")).accessToken;
  S.st = (await login("m_student", "Student#123")).accessToken;
  S.st3 = (await login("m_student3", "Student#123")).accessToken;
});

describe("class days", () => {
  it("a trainer adds extra classes only to their own batch", async () => {
    S.past = expectStatus(await as(S.tr, "post", "/api/class-days", { batchId: S.batch.id, sessionDate: yesterday, startTime: "10:00", endTime: "11:00", title: "Kick-off" }), 201).data;
    expect(S.past.kind).toBe("Extra");
    expectStatus(await as(S.tr, "post", "/api/class-days", { batchId: S.batchB.id, sessionDate: yesterday, startTime: "10:00" }), 404);
    expectStatus(await as(S.st, "post", "/api/class-days", { batchId: S.batch.id, sessionDate: yesterday, startTime: "12:00" }), 403);
    const dup = expectStatus(await as(S.tr, "post", "/api/class-days", { batchId: S.batch.id, sessionDate: yesterday, startTime: "10:00" }), 409);
    expect(dup.error.details[0].field).toBe("sessionDate");
    S.future = expectStatus(await as(S.tr, "post", "/api/class-days", { batchId: S.batch.id, sessionDate: addDays(today, 3), startTime: "10:00", endTime: "11:00" }), 201).data;
    const now = minutesOf(nowLocalTime());
    S.live = expectStatus(await as(S.tr, "post", "/api/class-days", { batchId: S.batch.id, sessionDate: today, startTime: hhmm(Math.max(0, now - 5)), endTime: hhmm(Math.min(1439, now + 30)) }), 201).data;
  });

  it("saves attendance only for enrolled students and not for future classes", async () => {
    let b = expectStatus(await as(S.tr, "put", `/api/class-days/${S.past.id}/attendance`, { records: [{ studentId: S.s3.id, status: "Present" }] }), 400);
    expect(b.error.code).toBe("VALIDATION_ERROR");
    expectStatus(await as(S.tr, "put", `/api/class-days/${S.future.id}/attendance`, { records: [{ studentId: S.s1.id, status: "Present" }] }), 400);
    b = expectStatus(await as(S.tr, "put", `/api/class-days/${S.past.id}/attendance`, { records: [{ studentId: S.s1.id, status: "Present" }, { studentId: S.s2.id, status: "Absent" }] }), 200);
    expect(b.data.status).toBe("Completed");
    expect(b.data.roster.map((r) => [r.name, r.status])).toEqual([["Mod Student One", "Present"], ["Mod Student Two", "Absent"]]);
    expect(b.data.attendanceMarkedByName).toBe("Mod Trainer");
    // other trainers cannot touch it
    expectStatus(await as(S.tr2, "put", `/api/class-days/${S.past.id}/attendance`, { records: [] }), 404);
  });

  it("closes syllabus topics once per batch and reports progress", async () => {
    const leaf = S.topics.filter((t) => t.parentId);
    let b = expectStatus(await as(S.tr, "put", `/api/class-days/${S.past.id}/topics`, { topics: [{ topicId: leaf[0].id }, { topicId: leaf[1].id }] }), 200);
    expect(b.data.closures).toHaveLength(2);
    b = expectStatus(await as(S.tr, "put", `/api/class-days/${S.live.id}/topics`, { topics: [{ topicId: leaf[0].id }] }), 409);
    expect(b.error.details[0].message).toContain(yesterday);
    const foreign = expectStatus(await as(S.admin, "post", `/api/courses/${S.otherCourse.id}/syllabus`, { title: "Foreign" }), 201).data;
    expectStatus(await as(S.tr, "put", `/api/class-days/${S.live.id}/topics`, { topics: [{ topicId: foreign.id }] }), 400);
    const p = expectStatus(await as(S.st, "get", `/api/batches/${S.batch.id}/progress`), 200).data;
    expect([p.closedTopics, p.totalTopics, p.percent]).toEqual([2, 4, 50]);
    // students cannot change topics; the trainer level may re-open and close again
    expectStatus(await as(S.st, "put", `/api/class-days/${S.past.id}/topics`, { topics: [] }), 403);
    expectStatus(await as(S.tr, "put", `/api/class-days/${S.past.id}/topics`, { topics: [{ topicId: leaf[0].id }] }), 200);
    expectStatus(await as(S.tr, "put", `/api/class-days/${S.past.id}/topics`, { topics: [{ topicId: leaf[0].id }, { topicId: leaf[1].id }] }), 200);
  });

  it("notes are visible to students; the roster is not", async () => {
    expectStatus(await as(S.tr, "put", `/api/class-days/${S.past.id}/notes`, { notes: "Covered intro and variables.", homework: "Exercise 1" }), 200);
    const d = expectStatus(await as(S.st, "get", `/api/class-days/${S.past.id}/detail`), 200).data;
    expect(d.notes).toContain("intro");
    expect(d.homework).toBe("Exercise 1");
    expect(d.roster).toEqual([]);
    expect(d.myAttendance.status).toBe("Present");
    expect(d.meetLink).toBeUndefined();
    expectStatus(await as(S.st3, "get", `/api/class-days/${S.past.id}/detail`), 404);
    const list = expectStatus(await as(S.st, "get", `/api/class-days?batchId=${S.batch.id}&from=${yesterday}&to=${yesterday}`), 200).data;
    expect(list.find((x) => x.id === S.past.id).myAttendance).toBe("Present");
  });

  it("protects class days that have a record, deletes empty ones", async () => {
    expectStatus(await as(S.tr, "delete", `/api/class-days/${S.past.id}`), 409);
    expectStatus(await as(S.tr, "delete", `/api/class-days/${S.future.id}`), 200);
  });

  it("today's classes give the Meet link to online students only while live", async () => {
    const t = expectStatus(await as(S.st, "get", "/api/live/today"), 200).data;
    const c = t.classes.find((x) => x.id === S.live.id);
    expect(c.joinState).toBe("live");
    expect(c.canJoin).toBe(true);
    expect(c.meetLink).toContain("mod-abcd-efg");
    const tr = expectStatus(await as(S.tr, "get", "/api/live/today"), 200).data;
    expect(tr.classes.find((x) => x.id === S.live.id).meetLink).toContain("meet.google.com");
    const other = expectStatus(await as(S.st3, "get", "/api/live/today"), 200).data;
    expect(other.classes.find((x) => x.id === S.live.id)).toBeUndefined();
  });
});

describe("recordings", () => {
  it("attaches a YouTube link to a class and plays it with a watermark", async () => {
    expectStatus(await as(S.tr, "post", "/api/recordings", { sessionId: S.past.id, url: "https://www.youtube.com/watch?v=nope" }), 400);
    expectStatus(await as(S.st, "post", "/api/recordings", { sessionId: S.past.id, url: "https://youtu.be/dQw4w9WgXcQ" }), 403);
    S.rec = expectStatus(await as(S.tr, "post", "/api/recordings", { sessionId: S.past.id, url: "https://youtu.be/dQw4w9WgXcQ", title: "Day 1" }), 201).data;
    expect(S.rec.provider).toBe("youtube");
    const p = expectStatus(await as(S.st, "get", `/api/recordings/${S.rec.id}/play`), 200).data;
    expect(p.embedUrl).toBe("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&modestbranding=1");
    expect(p.watermark).toContain(S.s1.studentCode);
    await as(S.st, "get", `/api/recordings/${S.rec.id}/play`);
    const v = expectStatus(await as(S.tr, "get", `/api/recordings/${S.rec.id}/viewers`), 200).data;
    expect(v).toEqual([expect.objectContaining({ studentId: S.s1.id, viewCount: 2 })]);
    const mine = expectStatus(await as(S.st, "get", "/api/recordings"), 200).data;
    expect(mine[0].videoRef).toBeUndefined(); // students never get the raw link from the list
    expect(mine[0].myViews).toBe(2);
    expectStatus(await as(S.st3, "get", `/api/recordings/${S.rec.id}/play`), 404);
  });

  it("hidden recordings disappear for students", async () => {
    expectStatus(await as(S.tr, "patch", `/api/recordings/${S.rec.id}`, { status: "hidden" }), 200);
    expectStatus(await as(S.st, "get", `/api/recordings/${S.rec.id}/play`), 404);
    expectStatus(await as(S.tr, "patch", `/api/recordings/${S.rec.id}`, { status: "ready" }), 200);
  });
});

describe("materials (uploads)", () => {
  it("uploads a file for a batch and lets only that batch download it", async () => {
    const r = await api().post("/api/materials").set(auth(S.tr))
      .field("courseId", String(S.course.id)).field("batchId", String(S.batch.id)).field("title", "Week 1 slides")
      .attach("file", Buffer.from("%PDF-1.4 test"), "week1.pdf");
    S.mat = expectStatus(r, 201).data;
    expect(S.mat).toMatchObject({ source: "Upload", kind: "PDF", originalName: "week1.pdf", hasFile: true });
    expect(S.mat.filePath).toBeUndefined();
    const dl = await api().get(`/api/materials/${S.mat.id}/file`).set(auth(S.st)).buffer(true).parse((res, cb) => { const c = []; res.on("data", (d) => c.push(d)); res.on("end", () => cb(null, Buffer.concat(c))); });
    expect(dl.status).toBe(200);
    expect(dl.headers["content-disposition"]).toContain("week1.pdf");
    expect(dl.body.toString()).toBe("%PDF-1.4 test");
    expectStatus(await api().get(`/api/materials/${S.mat.id}/file`).set(auth(S.st3)), 404);
  });

  it("rejects disallowed file types and requires a link or a file", async () => {
    const r = await api().post("/api/materials").set(auth(S.tr))
      .field("courseId", String(S.course.id)).field("batchId", String(S.batch.id)).field("title", "Bad")
      .attach("file", Buffer.from("MZ"), "virus.exe");
    expectStatus(r, 400);
    expectStatus(await as(S.tr, "post", "/api/materials", { courseId: S.course.id, batchId: S.batch.id, title: "Nothing" }), 400);
    const link = expectStatus(await as(S.tr, "post", "/api/materials", { courseId: S.course.id, batchId: S.batch.id, title: "Docs", url: "https://docs.python.org" }), 201).data;
    expect(link.source).toBe("Link");
    expectStatus(await as(S.tr, "post", "/api/materials", { courseId: S.course.id, batchId: S.batchB.id, title: "x", url: "https://a.b" }), 400);
    expectStatus(await as(S.tr, "delete", `/api/materials/${S.mat.id}`), 200);
  });
});

describe("assignments", () => {
  it("students submit files; trainers grade within max marks", async () => {
    S.asg = expectStatus(await as(S.tr, "post", "/api/assignments", { batchId: S.batch.id, title: "Loops practice", dueDate: addDays(today, 2), maxMarks: 20 }), 201).data;
    expectStatus(await as(S.tr2, "get", `/api/assignments/${S.asg.id}`), 404);
    const r = await api().post(`/api/assignments/${S.asg.id}/submit`).set(auth(S.st)).field("answerText", "See file").attach("file", Buffer.from("print('hi')"), "loops.py");
    const sub = expectStatus(r, 200).data.submissions[0];
    expect(sub).toMatchObject({ status: "Submitted", isLate: false, originalName: "loops.py", hasFile: true });
    expectStatus(await as(S.st3, "post", `/api/assignments/${S.asg.id}/submit`, { answerText: "x" }), 404);
    expectStatus(await as(S.tr, "post", `/api/assignments/${S.asg.id}/submit`, { answerText: "x" }), 403);
    const list = expectStatus(await as(S.tr, "get", `/api/assignments/${S.asg.id}/submissions`), 200).data;
    expect(list.submissions.map((s) => [s.studentName, s.status ?? null])).toEqual([["Mod Student One", "Submitted"], ["Mod Student Two", null]]);
    const fileRes = await api().get(`/api/submissions/${sub.id}/file`).set(auth(S.tr));
    expect(fileRes.status).toBe(200);
    expectStatus(await api().get(`/api/submissions/${sub.id}/file`).set(auth(S.tr2)), 404);
    expectStatus(await as(S.tr, "put", `/api/assignments/${S.asg.id}/submissions/${S.s1.id}`, { marks: 25 }), 400);
    const g = expectStatus(await as(S.tr, "put", `/api/assignments/${S.asg.id}/submissions/${S.s1.id}`, { marks: 18, feedback: "Good" }), 200).data;
    expect(g.submissions[0]).toMatchObject({ status: "Graded", marks: 18 });
    // offline submission recorded by the trainer
    expectStatus(await as(S.tr, "put", `/api/assignments/${S.asg.id}/submissions/${S.s2.id}`, { answerText: "Paper copy" }), 200);
    expectStatus(await as(S.st, "post", `/api/assignments/${S.asg.id}/submit`, { answerText: "again" }), 400); // already graded
    const mine = expectStatus(await as(S.st, "get", "/api/assignments"), 200).data.find((a) => a.id === S.asg.id);
    expect(mine).toMatchObject({ myStatus: "Graded", myMarks: 18 });
    expectStatus(await as(S.tr, "patch", `/api/assignments/${S.asg.id}`, { maxMarks: 10 }), 400);
  });
});

describe("assessments", () => {
  it("bulk-enters results with grades", async () => {
    S.test = expectStatus(await as(S.tr, "post", "/api/assessments", { batchId: S.batch.id, title: "Unit test 1", assessedOn: yesterday, maxMarks: 50 }), 201).data;
    expectStatus(await as(S.tr, "put", `/api/assessments/${S.test.id}/results`, { results: [{ studentId: S.s1.id, marks: 60 }] }), 400);
    expectStatus(await as(S.tr, "put", `/api/assessments/${S.test.id}/results`, { results: [{ studentId: S.s3.id, marks: 10 }] }), 400);
    const r = expectStatus(await as(S.tr, "put", `/api/assessments/${S.test.id}/results`, { results: [{ studentId: S.s1.id, marks: 46 }, { studentId: S.s2.id, marks: 20 }] }), 200).data;
    expect(r.results.map((x) => [x.studentName, x.grade])).toEqual([["Mod Student One", "A+"], ["Mod Student Two", "F"]]);
    const mine = expectStatus(await as(S.st, "get", `/api/assessments/${S.test.id}/results`), 200).data;
    expect(mine.results).toEqual([expect.objectContaining({ marks: 46, grade: "A+" })]);
    const listed = expectStatus(await as(S.tr, "get", `/api/assessments?batchId=${S.batch.id}`), 200).data[0];
    expect(listed).toMatchObject({ resultCount: 2, avgPct: 66 });
    // changing max marks re-grades
    expectStatus(await as(S.tr, "patch", `/api/assessments/${S.test.id}`, { maxMarks: 100 }), 200);
    const again = expectStatus(await as(S.tr, "get", `/api/assessments/${S.test.id}/results`), 200).data;
    expect(again.results[0].grade).toBe("F"); // 46 / 100
  });
});

describe("fees, payments and certificates", () => {
  it("tracks payments with receipts and keeps the fee balance right", async () => {
    S.fee = expectStatus(await as(S.admin, "post", "/api/fees", { studentId: S.s1.id, courseId: S.course.id, batchId: S.batch.id, totalAmount: 10000, dueDate: yesterday }), 201).data;
    expectStatus(await as(S.admin, "post", "/api/fees", { studentId: S.s1.id, courseId: S.otherCourse.id, batchId: S.batch.id, totalAmount: 1 }), 400);
    const p1 = expectStatus(await as(S.admin, "post", `/api/fees/${S.fee.id}/payments`, { amount: 4000, mode: "UPI", referenceNo: "UTR1" }), 201).data;
    expect(p1.receiptNo).toMatch(/^RCPT-\d{5}$/);
    expect(p1.fee).toMatchObject({ paidAmount: 4000, balance: 6000, status: "Partial" });
    expect(p1.academy.name).toBe("Foundix Academy");
    expectStatus(await as(S.admin, "post", `/api/fees/${S.fee.id}/payments`, { amount: 7000 }), 400);
    expectStatus(await as(S.admin, "post", `/api/fees/${S.fee.id}/payments`, { amount: 100, paidOn: addDays(today, 5) }), 400);
    const p2 = expectStatus(await as(S.admin, "post", `/api/fees/${S.fee.id}/payments`, { amount: 6000, mode: "Cash" }), 201).data;
    expect(p2.fee.status).toBe("Paid");
    expectStatus(await as(S.admin, "patch", `/api/fees/${S.fee.id}`, { totalAmount: 9000 }), 400);
    expectStatus(await as(S.admin, "delete", `/api/fees/${S.fee.id}`), 409);
    expectStatus(await as(S.admin, "delete", `/api/payments/${p2.id}`), 200);
    const f = expectStatus(await as(S.admin, "get", `/api/fees/${S.fee.id}`), 200).data;
    expect(f).toMatchObject({ paidAmount: 4000, status: "Partial", balance: 6000 });
    // student sees own fee + receipt; trainer has no access; other student sees nothing
    expect(expectStatus(await as(S.st, "get", "/api/fees"), 200).data.map((x) => x.id)).toEqual([S.fee.id]);
    expectStatus(await as(S.st, "get", `/api/payments/${p1.id}/receipt`), 200);
    expectStatus(await as(S.st3, "get", `/api/payments/${p1.id}/receipt`), 404);
    expectStatus(await as(S.tr, "get", "/api/fees"), 403);
    expectStatus(await as(S.st, "post", `/api/fees/${S.fee.id}/payments`, { amount: 1 }), 403);
  });

  it("issues certificates with a public verification code", async () => {
    expectStatus(await as(S.admin, "post", "/api/certificates", { studentId: S.s1.id, courseId: S.otherCourse.id }), 400);
    const c = expectStatus(await as(S.admin, "post", "/api/certificates", { studentId: S.s1.id, courseId: S.course.id, grade: "A" }), 201).data;
    expect(c.certificateNo).toMatch(/^CERT-\d{5}$/);
    expect(c.batchId).toBe(S.batch.id);
    expect(c.verificationCode).toMatch(/^[A-Z2-9]{12}$/);
    expectStatus(await as(S.admin, "post", "/api/certificates", { studentId: S.s1.id, courseId: S.course.id }), 409);
    const v = expectStatus(await api().get(`/api/public/certificates/${c.verificationCode.toLowerCase()}`), 200).data;
    expect(v).toMatchObject({ valid: true, studentName: "Mod Student One", courseName: "Modules Course" });
    expect(expectStatus(await api().get("/api/public/certificates/AAAAAAAAAAAA"), 200).data.valid).toBe(false);
    expectStatus(await as(S.st, "get", `/api/certificates/${c.id}/document`), 200);
    expectStatus(await as(S.st3, "get", `/api/certificates/${c.id}`), 404);
  });
});

describe("announcements", () => {
  it("shows students only live announcements for them", async () => {
    const A = (b) => as(S.admin, "post", "/api/announcements", b);
    expectStatus(await A({ title: "Batch A only", message: "Lab moved", audience: "Students", batchId: S.batch.id }), 201);
    expectStatus(await A({ title: "Staff meeting", message: "Friday", audience: "Staff" }), 201);
    expectStatus(await A({ title: "Future", message: "Later", publishOn: addDays(today, 3) }), 201);
    expectStatus(await A({ title: "Bad dates", message: "x", publishOn: today, expiresOn: yesterday }), 400);
    const s1 = expectStatus(await as(S.st, "get", "/api/announcements"), 200).data.map((a) => a.title);
    expect(s1).toContain("Batch A only");
    expect(s1).not.toContain("Staff meeting");
    expect(s1).not.toContain("Future");
    const s3 = expectStatus(await as(S.st3, "get", "/api/announcements"), 200).data.map((a) => a.title);
    expect(s3).not.toContain("Batch A only");
    const t2 = expectStatus(await as(S.tr2, "get", "/api/announcements"), 200).data.map((a) => a.title);
    expect(t2).toContain("Staff meeting");
    expect(t2).not.toContain("Batch A only");
  });
});

describe("dashboards, monitoring, reports", () => {
  it("each kind of login gets its own dashboard from real data", async () => {
    const a = expectStatus(await as(S.admin, "get", "/api/dashboard"), 200).data;
    expect(a.kind).toBe("admin");
    expect(a.counts.activeStudents).toBeGreaterThanOrEqual(3);
    expect(a.fees.collectedAllTime).toBeGreaterThanOrEqual(4000);
    expect(a.collectionsByMonth).toHaveLength(6);
    expect(a.batches.find((b) => b.id === S.batch.id)).toMatchObject({ enrolled: 2, syllabusPct: 50, attendancePct: 50 });
    expect(a.activity.length).toBeGreaterThan(0);

    const t = expectStatus(await as(S.tr, "get", "/api/dashboard"), 200).data;
    expect(t.kind).toBe("trainer");
    expect(t.batches.map((b) => b.id)).toEqual([S.batch.id]);
    expect(t.counts.students).toBe(2);
    expect(t.counts.toGrade).toBe(1); // the trainer-recorded paper submission
    expect(t.fees).toBeUndefined();

    const s = expectStatus(await as(S.st, "get", "/api/dashboard"), 200).data;
    expect(s.kind).toBe("student");
    expect(s.attendance).toEqual({ total: 1, present: 1, pct: 100 });
    expect(s.fees).toMatchObject({ total: 10000, paid: 4000, balance: 6000 });
    expect(s.results[0]).toMatchObject({ grade: "F", pct: 46 });
    expect(s.recordings.length).toBe(1);
    expect(s.certificates).toHaveLength(1);
  });

  it("monitoring flags students and a student sees only themself", async () => {
    const m = expectStatus(await as(S.tr, "get", `/api/monitoring?batchId=${S.batch.id}`), 200).data;
    const two = m.rows.find((r) => r.studentId === S.s2.id);
    expect(two).toMatchObject({ classesHeld: 1, attended: 0, attendancePct: 0, status: "At risk" });
    const mine = expectStatus(await as(S.st, "get", "/api/monitoring"), 200).data;
    expect(mine.rows.map((r) => r.studentId)).toEqual([S.s1.id]);
    expectStatus(await as(S.tr2, "get", `/api/monitoring?batchId=${S.batch.id}`), 404);
    const tl = expectStatus(await as(S.st, "get", `/api/batches/${S.batch.id}/timeline`), 200).data;
    const day = tl.days.find((d) => d.id === S.past.id);
    expect(day).toMatchObject({ attendance: "Present", hasNotes: true, recordingCount: 1 });
    expect(day.topics).toHaveLength(2);
  });

  it("reports return real rows and respect permissions", async () => {
    const list = expectStatus(await as(S.admin, "get", "/api/reports"), 200).data.map((r) => r.id);
    expect(list).toEqual(expect.arrayContaining(["attendance", "fee-collection", "fee-outstanding", "class-log"]));
    const att = expectStatus(await as(S.admin, "get", `/api/reports/attendance?batchId=${S.batch.id}&from=${yesterday}&to=${today}`), 200).data;
    expect(att.rows.find((r) => r.student === "Mod Student One")).toMatchObject({ present: 1, pct: 100 });
    expect(att.columns[0]).toEqual({ key: "batch", label: "Batch", type: "text" });
    const fc = expectStatus(await as(S.admin, "get", `/api/reports/fee-collection?from=${today}&to=${today}`), 200).data;
    expect(fc.summary.total).toBeGreaterThanOrEqual(4000);
    expectStatus(await as(S.tr, "get", "/api/reports/attendance"), 403);
    expectStatus(await as(S.admin, "get", "/api/reports/nope"), 404);
  });

  it("academy settings: admin edits, others read", async () => {
    expectStatus(await as(S.tr, "put", "/api/settings/academy", { name: "X" }), 403);
    const s = expectStatus(await as(S.admin, "put", "/api/settings/academy", { phone: "+91 90000 00000", address: "Chennai" }), 200).data;
    expect(s).toMatchObject({ name: "Foundix Academy", address: "Chennai" });
    expect(expectStatus(await api().get("/api/public/academy"), 200).data.name).toBe("Foundix Academy");
  });
});
