// DEMO DATA for trying every screen (development / training only - never run it on the live server).
//   npm run db:seed-demo      -> 4 trainers, 1 accounts staff, 7 students, 3 batches, last week's classes with attendance,
//                                topics, notes, a recording, assignments + submissions, test marks, fees + payments.
//   npm run db:remove-demo    -> deletes every demo record again.
// Every demo record is marked: staff/student emails end in @demo.foundixacademy.com, batch names start with "DEMO-".
// Demo logins use the password <firstname>@12345 (e.g. ravi@12345) - demo only; real logins are chosen by the people themselves.
import { query, queryOne, tx, closePool } from "../config/db.js";
import { nextCode } from "../utils/codes.js";
import { hashPassword } from "../utils/passwords.js";
import { todayLocal, addDays, weekdayOf, dateRange, utcNowSql } from "../utils/dates.js";
import { syncBatchSessions } from "../services/sessions.service.js";
import { gradeOf } from "../services/access.js";
import { env } from "../config/env.js";

const DOMAIN = "demo.foundixacademy.com";
const demoPassword = (fullName) => `${fullName.trim().split(/\s+/)[0].toLowerCase().replace(/[^a-z]/g, "")}@12345`;
const today = todayLocal();

// deterministic "random" so every run gives the same picture
let seed = 42;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

const TRAINERS = [
  ["Ravi Kumar", "Senior Trainer", "ravi"], ["Divya Menon", "Trainer", "divya"], ["Arjun Patel", "Trainer", "arjun"], ["Sneha Iyer", "Trainer", "sneha"],
];
const OFFICE = [["Meena Raj", "Accounts / Fees", "meena", "Accounts"]];
const STUDENTS = [
  ["Aarav Shah", "Chennai", "aarav"], ["Diya Krishnan", "Coimbatore", "diya"], ["Rahul Verma", "Chennai", "rahul"], ["Fathima Begum", "Madurai", "fathima"],
  ["Vikram Singh", "Bengaluru", "vikram"], ["Nisha Reddy", "Hyderabad", "nisha"], ["Karthik Raja", "Trichy", "karthik"],
];
// attendance habits (chance of being present): Rahul is the "at risk" example
const HABIT = { aarav: 0.95, diya: 0.9, rahul: 0.55, fathima: 0.85, vikram: 0.92, nisha: 0.8, karthik: 0.88 };

async function remove(conn) {
  const students = (await query("SELECT id FROM students WHERE email LIKE ?", [`%@${DOMAIN}`], conn)).map((r) => r.id);
  const staff = (await query("SELECT id FROM staff WHERE email LIKE ?", [`%@${DOMAIN}`], conn)).map((r) => r.id);
  if (students.length) {
    await query("DELETE p FROM payments p JOIN fees f ON f.id = p.fee_id WHERE f.student_id IN (?)", [students], conn);
    await query("DELETE FROM fees WHERE student_id IN (?)", [students], conn);
    await query("DELETE FROM certificates WHERE student_id IN (?)", [students], conn);
  }
  const b = await query("DELETE FROM batches WHERE name LIKE 'DEMO-%'", [], conn); // cascades classes, attendance, work, marks
  if (students.length) await query("DELETE FROM students WHERE id IN (?)", [students], conn); // cascades logins
  if (staff.length) await query("DELETE FROM staff WHERE id IN (?)", [staff], conn);
  return { students: students.length, staff: staff.length, batches: b.affectedRows };
}

async function addLogin(conn, roleKindOrName, username, fullName, link) {
  const role = await queryOne("SELECT id FROM roles WHERE kind = ? OR name = ? ORDER BY is_system DESC LIMIT 1", [roleKindOrName, roleKindOrName], conn);
  if (!role) return null;
  let name = username;
  for (let i = 2; await queryOne("SELECT 1 FROM users WHERE username = ?", [name], conn); i += 1) name = `${username}${i}`;
  await query(
    "INSERT INTO users (username, full_name, email, password_hash, role_id, student_id, staff_id, must_change_password, password_changed_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)",
    [name, fullName, `${username}@${DOMAIN}`, await hashPassword(demoPassword(fullName)), role.id, link.studentId ?? null, link.staffId ?? null, utcNowSql()], conn);
  return [name, demoPassword(fullName)];
}

async function seedDemo(conn) {
  const admin = await queryOne("SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id WHERE r.kind = 'admin' ORDER BY u.id LIMIT 1", [], conn);
  const course = async (code) => queryOne("SELECT id, name FROM courses WHERE code = ?", [code], conn);
  const fspy = await course("FSPY"); const genai = await course("GENAI"); const da = await course("DA");
  if (!fspy || !genai || !da) throw new Error("Load the course catalogue first: npm run db:seed-courses");
  const logins = [];

  // ---- people
  const staffIds = {};
  for (const [name, designation, user] of [...TRAINERS, ...OFFICE]) {
    const trainer = designation.includes("Trainer");
    const r = await query("INSERT INTO staff (staff_code, name, email, phone, designation, is_trainer, joined_on) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [await nextCode(conn, "staff"), name, `${user}@${DOMAIN}`, `90000${String(10100 + Object.keys(staffIds).length).padStart(5, "0")}`, designation, trainer, addDays(today, -120)], conn);
    staffIds[user] = r.insertId;
    const level = trainer ? "trainer" : OFFICE.find((o) => o[2] === user)[3];
    logins.push([await addLogin(conn, level, user, name, { staffId: r.insertId }), name, trainer ? "Trainer" : level]);
  }
  const studentIds = {};
  for (const [i, [name, city, user]] of STUDENTS.entries()) {
    const r = await query("INSERT INTO students (student_code, name, email, phone, city, guardian_name, guardian_phone, joined_on) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      [await nextCode(conn, "student"), name, `${user}@${DOMAIN}`, `98765${String(43210 + i).padStart(5, "0")}`, city, `Parent of ${name.split(" ")[0]}`, `98400${String(10000 + i)}`, addDays(today, -20)], conn);
    studentIds[user] = r.insertId;
    logins.push([await addLogin(conn, "student", user, name, { studentId: r.insertId }), name, "Student"]);
  }

  // ---- batches (2 running + 1 upcoming)
  const mkBatch = async (name, c, trainer, mode, start, end, startDate, status, link) => (await query(
    `INSERT INTO batches (name, course_id, trainer_id, mode, meet_link, meet_code, room, class_days, start_time, end_time, start_date, capacity, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 20, ?)`,
    [name, c.id, staffIds[trainer], mode, `https://meet.google.com/${link}`, link, mode === "Offline" ? "Lab 1" : null, "Mon,Tue,Wed,Thu,Fri,Sat", start, end, startDate, status], conn)).insertId;
  const bPy = await mkBatch("DEMO-FSPY-MORNING", fspy, "ravi", "Online", "10:00", "11:00", addDays(today, -14), "Active", "fsp-demo-mrn");
  const bAi = await mkBatch("DEMO-GENAI-EVENING", genai, "divya", "Offline", "18:00", "19:00", addDays(today, -14), "Active", "gen-demo-evn");
  const bDa = await mkBatch("DEMO-DA-WEEKEND", da, "arjun", "Online", "09:30", "11:30", addDays(today, 7), "Upcoming", "dat-demo-wkd");
  await query("UPDATE batches SET class_days = 'Sat,Sun' WHERE id = ?", [bDa], conn);

  const groups = { [bPy]: ["aarav", "diya", "rahul", "fathima"], [bAi]: ["vikram", "nisha", "karthik"] };
  for (const [bid, users] of Object.entries(groups)) {
    for (const u of users) {
      await query("INSERT INTO enrollments (student_id, batch_id, mode, enrolled_on) VALUES (?, ?, ?, ?)", [studentIds[u], bid, Number(bid) === bPy ? "Online" : "Offline", addDays(today, -14)], conn);
    }
  }

  // ---- last week's classes (Mon-Sat), held and recorded
  const pastDays = dateRange(addDays(today, -7), addDays(today, -1)).filter((d) => weekdayOf(d) !== "Sun");
  // leaf topics of a course in syllabus order (module 1 -> topic 1.1 -> sub-topic 1.1.1 ...)
  const ordered = async (courseId) => {
    const rows = await query("SELECT id, parent_id, position, title FROM syllabus_topics WHERE course_id = ?", [courseId], conn);
    const kids = new Map();
    for (const r of rows) { const k = r.parent_id ?? 0; if (!kids.has(k)) kids.set(k, []); kids.get(k).push(r); }
    kids.forEach((l) => l.sort((a, b) => a.position - b.position || a.id - b.id));
    const out = [];
    const walk = (pid, depth) => (kids.get(pid) || []).forEach((n) => (kids.has(n.id) ? walk(n.id, depth + 1) : depth > 0 && out.push(n)));
    walk(0, 0);
    return out;
  };

  for (const [bid, c, trainerUser, startTime, endTime] of [[bPy, fspy, "ravi", "10:00", "11:00"], [bAi, genai, "divya", "18:00", "19:00"]]) {
    const topics = await ordered(c.id);
    const trainerUserId = (await queryOne("SELECT id FROM users WHERE staff_id = ?", [staffIds[trainerUser]], conn))?.id ?? admin.id;
    let ti = 0;
    for (const [k, day] of pastDays.entries()) {
      const covered = topics.slice(ti, ti + 2); ti += 2;
      const notes = `Covered today:\n${covered.map((t) => `- ${t.title}`).join("\n")}\n\nKey points were explained with live examples. Revise the class recording and try the examples on your own system.`;
      const homework = covered[0] ? `Practise: ${covered[0].title}. Write 3 small examples and bring your doubts to the next class.` : null;
      const s = await query(
        `INSERT INTO class_sessions (batch_id, session_date, start_time, end_time, kind, status, notes, homework, notes_updated_by, notes_updated_at, attendance_marked_by, attendance_marked_at)
         VALUES (?, ?, ?, ?, 'Regular', 'Completed', ?, ?, ?, ?, ?, ?)`,
        [bid, day, startTime, endTime, notes, homework, trainerUserId, utcNowSql(), trainerUserId, utcNowSql()], conn);
      for (const u of groups[bid]) {
        const r = rnd();
        const status = r < HABIT[u] - 0.08 ? "Present" : r < HABIT[u] ? "Late" : "Absent";
        await query("INSERT INTO attendance (session_id, student_id, status) VALUES (?, ?, ?)", [s.insertId, studentIds[u], status], conn);
      }
      for (const t of covered) await query("INSERT INTO topic_closures (batch_id, topic_id, session_id, closed_by) VALUES (?, ?, ?, ?)", [bid, t.id, s.insertId, trainerUserId], conn);
      if (bid === bPy && k >= pastDays.length - 3) {
        // a real public beginner Python lesson (freeCodeCamp) stands in for the class recording
        await query(
          `INSERT INTO session_recordings (session_id, batch_id, title, source, provider, video_ref, status, duration_seconds, ready_at, created_by)
           VALUES (?, ?, ?, 'link', 'youtube', 'https://www.youtube.com/watch?v=rfscVS0vtbw', 'ready', 3600, ?, ?)`,
          [s.insertId, bid, `Class recording - ${covered[0]?.title || day}`, utcNowSql(), trainerUserId], conn);
      }
    }
    await syncBatchSessions(bid, conn, today); // today + upcoming classes from the timetable
  }
  await syncBatchSessions(bDa, conn, today);

  // ---- study materials (links)
  for (const [bid, c, title, url] of [
    [bPy, fspy, "Official Python tutorial", "https://docs.python.org/3/tutorial/"],
    [bPy, fspy, "Git and GitHub guide", "https://docs.github.com/en/get-started"],
    [bAi, genai, "Prompt engineering overview", "https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/overview"],
  ]) await query("INSERT INTO materials (course_id, batch_id, title, kind, source, url, uploaded_by) VALUES (?, ?, ?, 'Link', 'Link', ?, ?)", [c.id, bid, title, url, admin.id], conn);

  // ---- assignments + submissions
  const asg = async (bid, title, due, status, max) => (await query("INSERT INTO assignments (batch_id, title, description, due_date, max_marks, status, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [bid, title, "Solve all the questions and upload your file (or paste a GitHub link).", due, max, status, admin.id], conn)).insertId;
  const a1 = await asg(bPy, "Strings and loops practice", addDays(today, -2), "Closed", 20);
  const a2 = await asg(bPy, "Python basics mini project", addDays(today, 3), "Open", 50);
  const a3 = await asg(bAi, "Write 5 effective prompts", addDays(today, 2), "Open", 20);
  for (const [i, u] of groups[bPy].entries()) {
    const marks = [18, 16, 9, 17][i];
    await query("INSERT INTO assignment_submissions (assignment_id, student_id, status, submitted_at, is_late, answer_text, marks, feedback, graded_by, graded_at) VALUES (?, ?, 'Graded', ?, ?, ?, ?, ?, ?, ?)",
      [a1, studentIds[u], utcNowSql(), u === "rahul", "Solutions: https://github.com/example/loops-practice", marks, marks >= 15 ? "Good work." : "Revise loops and resubmit next time.", admin.id, utcNowSql()], conn);
  }
  await query("INSERT INTO assignment_submissions (assignment_id, student_id, status, answer_text) VALUES (?, ?, 'Submitted', ?)", [a2, studentIds.aarav, "Project done - calculator app with history. Link: https://github.com/example/calc"], conn);
  await query("INSERT INTO assignment_submissions (assignment_id, student_id, status, answer_text) VALUES (?, ?, 'Submitted', ?)", [a3, studentIds.vikram, "1. Role prompt ... 2. Few-shot prompt ..."], conn);

  // ---- assessments + marks
  for (const [bid, title, max, marks] of [[bPy, "Unit test 1 - Python basics", 50, [46, 41, 22, 38]], [bAi, "Quiz 1 - LLM fundamentals", 20, [17, 14, 18]]]) {
    const r = await query("INSERT INTO assessments (batch_id, title, kind, assessed_on, max_marks, created_by) VALUES (?, ?, ?, ?, ?, ?)", [bid, title, bid === bPy ? "Test" : "Quiz", addDays(today, -3), max, admin.id], conn);
    for (const [i, u] of groups[bid].entries()) await query("INSERT INTO assessment_results (assessment_id, student_id, marks, grade) VALUES (?, ?, ?, ?)", [r.insertId, studentIds[u], marks[i], gradeOf(marks[i], max)], conn);
  }

  // ---- fees + payments (paid, partial, pending, overdue)
  const plans = { aarav: [25000, 25000], diya: [25000, 10000], rahul: [25000, 0, -5], fathima: [25000, 15000], vikram: [30000, 30000], nisha: [30000, 12000], karthik: [30000, 0, 10] };
  for (const [u, [total, paid, dueIn = 15]] of Object.entries(plans)) {
    const bid = groups[bPy].includes(u) ? bPy : bAi; const c = bid === bPy ? fspy : genai;
    const f = await query("INSERT INTO fees (student_id, course_id, batch_id, total_amount, paid_amount, due_date, status, last_payment_on, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [studentIds[u], c.id, bid, total, paid, addDays(today, dueIn), paid <= 0 ? "Pending" : paid >= total ? "Paid" : "Partial", paid ? addDays(today, -10) : null, admin.id], conn);
    if (paid) {
      await query("INSERT INTO payments (fee_id, receipt_no, amount, mode, reference_no, paid_on, received_by) VALUES (?, ?, ?, ?, ?, ?, ?)",
        [f.insertId, await nextCode(conn, "receipt"), paid, paid > 20000 ? "Bank Transfer" : "UPI", `DEMO${f.insertId}${paid}`, addDays(today, -10), admin.id], conn);
    }
  }

  // ---- announcements (linked to demo batches so they are removed with them)
  await query("INSERT INTO announcements (title, message, audience, batch_id, publish_on, created_by) VALUES (?, ?, 'Students', ?, ?, ?)",
    ["Mini project due this week", "Submit your Python mini project before the due date. Ask doubts in Friday's class.", bPy, addDays(today, -1), admin.id], conn);
  await query("INSERT INTO announcements (title, message, audience, batch_id, publish_on, created_by) VALUES (?, ?, 'Everyone', ?, ?, ?)",
    ["Guest session on AI agents", "Saturday 6 PM: a guest session on building AI agents with MCP. Attendance is compulsory.", bAi, today, admin.id], conn);
  return logins;
}

async function run() {
  if (env.isProd) throw new Error("Demo data is for development only. Refusing to run with NODE_ENV=production.");
  if (process.argv.includes("--remove")) {
    const r = await tx(remove);
    console.log(`Removed demo data: ${r.students} students, ${r.staff} staff, ${r.batches} batches (with their classes, marks, fees and logins).`);
    return;
  }
  if (await queryOne("SELECT 1 FROM batches WHERE name LIKE 'DEMO-%' LIMIT 1")) throw new Error("Demo data is already loaded. Run npm run db:remove-demo first to load it fresh.");
  const logins = await tx(seedDemo);
  console.log("Demo data loaded. Logins:");
  for (const [[u, pw], n, kind] of logins) console.log(`  ${kind.padEnd(9)} ${String(u).padEnd(10)} ${pw.padEnd(16)} ${n}`);
}

run().catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(() => closePool());
