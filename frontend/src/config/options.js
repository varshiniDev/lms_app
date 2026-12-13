// Fixed option lists (must match the backend's allowed values).
const opts = (arr) => arr.map((v) => (typeof v === "string" ? { value: v, label: v } : v));

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const STUDENT_STATUS = opts(["Active", "Completed", "Dropped"]);
export const STAFF_STATUS = opts(["Active", "Inactive"]);
export const COURSE_LEVELS = opts(["Beginner", "Intermediate", "Advanced"]);
export const COURSE_STATUS = opts(["Active", "Inactive"]);
export const BATCH_STATUS = opts(["Upcoming", "Active", "Completed"]);
export const MODES = opts(["Online", "Offline"]);
export const ENROLL_STATUS = opts(["Active", "Completed", "Dropped"]);
export const CLASS_STATUS = opts(["Scheduled", "Completed", "Cancelled"]);
export const MATERIAL_KINDS = opts(["Video", "PDF", "Slides", "Link", "Code", "Document"]);
export const ASSIGNMENT_STATUS = opts(["Open", "Closed"]);
export const ASSESSMENT_KINDS = opts(["Test", "Quiz", "Exam", "Project", "Viva"]);
export const FEE_STATUS = opts(["Pending", "Partial", "Paid"]);
export const PAY_MODES = opts(["UPI", "Card", "Cash", "Bank Transfer", "Cheque"]);
export const AUDIENCE = opts(["Everyone", "Students", "Staff"]);
export const ANNOUNCE_STATUS = opts(["Active", "Closed"]);
export const YES_NO = [{ value: "true", label: "Yes" }, { value: "false", label: "No" }];

export const toOptions = (rows = [], label = (r) => r.name) => rows.map((r) => ({ value: String(r.id), label: label(r) }));
