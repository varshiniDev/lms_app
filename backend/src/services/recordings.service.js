// Class recordings attached to class days.
// Today: trainers attach a link (YouTube unlisted, Google Drive or another https video page) after the class.
// Planned: Google Workspace (Meet auto-recording) import + protected streaming (Bunny Stream / S3) - see docs.
// Students see only "ready" recordings of batches they are enrolled in; every play is logged in recording_views.
import { z } from "zod";
import { query, queryOne } from "../config/db.js";
import { createResource } from "./crud.js";
import { batchScope } from "./access.js";
import { classDays } from "./classdays.service.js";
import { badRequest, notFound } from "../utils/errors.js";
import { utcNowSql } from "../utils/dates.js";
import { id, optionalText, httpsUrl } from "../validators/common.js";

const LINK_PROVIDERS = ["youtube", "google_drive", "external"];

/** Turn a pasted video link into a player URL. Returns null if the link cannot be embedded. */
export function embedUrlOf(provider, url) {
  if (!url) return null;
  if (provider === "youtube") {
    const m = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|live\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
    return m ? `https://www.youtube-nocookie.com/embed/${m[1]}?rel=0&modestbranding=1` : null;
  }
  if (provider === "google_drive") {
    const m = url.match(/drive\.google\.com\/(?:file\/d\/|open\?id=)([A-Za-z0-9_-]{10,})/);
    return m ? `https://drive.google.com/file/d/${m[1]}/preview` : null;
  }
  return null;
}

export function detectProvider(url) {
  if (/(^https:\/\/)(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(url)) return "youtube";
  if (/^https:\/\/drive\.google\.com\//i.test(url)) return "google_drive";
  return "external";
}

const createSchema = z.object({
  sessionId: id,
  url: httpsUrl,
  title: optionalText(200),
  provider: z.enum(LINK_PROVIDERS).optional(),
  durationMinutes: z.coerce.number().int().min(1).max(1440).optional(),
});
const updateSchema = z.object({
  title: optionalText(200),
  url: httpsUrl.optional(),
  sessionId: id.optional(),
  status: z.enum(["ready", "hidden"]).optional(),
  durationMinutes: z.coerce.number().int().min(1).max(1440).optional(),
});

async function prepareLink(d, actor, conn) {
  const out = {};
  if (d.sessionId !== undefined) {
    const s = await classDays.fetchRow(d.sessionId, actor, conn);
    if (!s) throw notFound("Class");
    out.sessionId = s.id;
    out.batchId = s.batch_id;
  }
  if (d.url !== undefined) {
    const provider = d.provider || detectProvider(d.url);
    if (provider !== "external" && !embedUrlOf(provider, d.url)) {
      throw badRequest(provider === "youtube" ? "This does not look like a YouTube video link." : "Use the Google Drive file link (drive.google.com/file/d/...).");
    }
    out.provider = provider;
    out.videoRef = d.url;
  }
  if (d.title !== undefined) out.title = d.title;
  if (d.status !== undefined) out.status = d.status;
  if (d.durationMinutes !== undefined) out.durationSeconds = d.durationMinutes * 60;
  return out;
}

export const recordings = createResource({
  table: "session_recordings",
  label: "Recording",
  from: `session_recordings t LEFT JOIN class_sessions cs ON cs.id = t.session_id
         LEFT JOIN batches b ON b.id = t.batch_id LEFT JOIN courses c ON c.id = b.course_id`,
  columns: (actor) => ({
    sql: `t.id, t.session_id, t.batch_id, t.title, t.source, t.provider, t.status, t.duration_seconds, t.error_message,
      t.recorded_at, t.ready_at, t.created_at, cs.session_date, cs.start_time, cs.title AS session_title,
      b.name AS batch_name, c.name AS course_name,
      ${actor?.kind === "student"
        ? "(SELECT v.view_count FROM recording_views v WHERE v.recording_id = t.id AND v.student_id = ?) AS my_views"
        : "(SELECT COUNT(*) FROM recording_views v WHERE v.recording_id = t.id) AS viewer_count, t.video_ref"}`,
    params: actor?.kind === "student" ? [actor.studentId] : [],
  }),
  searchable: ["t.title", "b.name", "c.name", "cs.title"],
  sortable: { sessionDate: "cs.session_date", createdAt: "t.created_at", batchName: "b.name", status: "t.status" },
  defaultSort: "-sessionDate",
  filters: {
    batchId: { sql: "t.batch_id = ?", schema: id },
    sessionId: { sql: "t.session_id = ?", schema: id },
    status: { sql: "t.status = ?", schema: z.enum(["pending", "copying", "processing", "ready", "failed", "hidden"]) },
  },
  scope: (actor) => {
    const s = batchScope("t.batch_id")(actor);
    if (!s || actor.kind !== "student") return s;
    return { sql: `${s.sql} AND t.status = 'ready' AND t.session_id IS NOT NULL`, params: s.params };
  },
  createSchema,
  updateSchema,
  async prepareCreate(d, actor, conn) {
    return { ...(await prepareLink(d, actor, conn)), source: "link", status: "ready", readyAt: utcNowSql(), createdBy: actor.id };
  },
  prepareUpdate: (d, _existing, actor, conn) => prepareLink(d, actor, conn),
  map: (r) => ({
    ...r,
    viewerCount: r.viewerCount === undefined ? undefined : Number(r.viewerCount),
    myViews: r.myViews === undefined ? undefined : Number(r.myViews || 0),
  }),
});

/** Player details for one recording. Logs the view for students and returns watermark text. */
export async function playRecording(actor, recordingId) {
  const r = await recordings.fetchRow(recordingId, actor);
  if (!r) throw notFound("Recording");
  if (r.status !== "ready") throw badRequest("This recording is not ready to play yet.");
  const full = await queryOne("SELECT provider, video_ref FROM session_recordings WHERE id = ?", [recordingId]);
  let watermark = actor.fullName;
  if (actor.kind === "student") {
    const st = await queryOne("SELECT name, student_code FROM students WHERE id = ?", [actor.studentId]);
    watermark = `${st.name} · ${st.student_code}`;
    await query(
      `INSERT INTO recording_views (recording_id, student_id) VALUES (?, ?)
       ON DUPLICATE KEY UPDATE view_count = view_count + 1, last_viewed_at = CURRENT_TIMESTAMP`, [recordingId, actor.studentId]);
  }
  const embedUrl = embedUrlOf(full.provider, full.video_ref);
  return {
    id: r.id, title: r.title || r.session_title || "Class recording", provider: full.provider,
    embedUrl, openUrl: embedUrl ? null : full.video_ref, watermark,
    sessionDate: r.session_date, batchName: r.batch_name,
  };
}

/** Who watched a recording (staff only). */
export async function recordingViewers(actor, recordingId) {
  const r = await recordings.fetchRow(recordingId, actor);
  if (!r) throw notFound("Recording");
  return query(
    `SELECT s.id AS studentId, s.name, s.student_code AS studentCode, v.view_count AS viewCount, v.first_viewed_at AS firstViewedAt, v.last_viewed_at AS lastViewedAt
       FROM recording_views v JOIN students s ON s.id = v.student_id WHERE v.recording_id = ? ORDER BY v.last_viewed_at DESC`, [recordingId]);
}
