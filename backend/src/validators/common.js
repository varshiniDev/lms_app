// Reusable Zod building blocks. Forms send "" for empty inputs: optional fields turn "" into null.
import { z } from "zod";

const emptyToNull = (v) => (typeof v === "string" && v.trim() === "" ? null : v);

export const id = z.coerce.number({ error: "Must be a number" }).int().positive();

export const requiredText = (max, label = "This field") =>
  z.string({ error: `${label} is required` }).trim().min(1, `${label} is required`).max(max, `${label} must be at most ${max} characters`);

export const optionalText = (max) => z.preprocess(emptyToNull, z.string().trim().max(max, `Must be at most ${max} characters`).nullable().optional());

export const optionalEmail = z.preprocess(emptyToNull, z.email("Enter a valid email address").max(254).nullable().optional());

export const phone = z.string({ error: "Phone is required" }).trim().regex(/^[0-9+()\-\s]{7,20}$/, "Enter a valid phone number");
export const optionalPhone = z.preprocess(emptyToNull, phone.nullable().optional());

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (s) => DATE_RE.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);
export const date = z.string({ error: "Date is required" }).refine(validDate, "Use a valid date (YYYY-MM-DD)");
export const optionalDate = z.preprocess(emptyToNull, date.nullable().optional());

export const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, "Use a valid time (HH:MM)").transform((t) => t.slice(0, 5));
export const optionalTime = z.preprocess(emptyToNull, time.nullable().optional());

export const optionalId = z.preprocess(emptyToNull, id.nullable().optional());

export const money = z.coerce.number({ error: "Must be an amount" }).min(0, "Cannot be negative").max(99999999, "Amount is too large")
  .refine((n) => Math.round(n * 100) === n * 100, "At most 2 decimal places");

export const bool = z.preprocess((v) => (v === "true" || v === "1" ? true : v === "false" || v === "0" ? false : v), z.boolean());

export const httpsUrl = z.string().trim().url("Enter a valid link").max(500).refine((u) => /^https:\/\//i.test(u), "The link must start with https://");
export const optionalUrl = z.preprocess(emptyToNull, httpsUrl.nullable().optional());

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const classDays = z.array(z.enum(WEEKDAYS)).max(7).transform((days) => WEEKDAYS.filter((d) => days.includes(d)));

/** Query-string list options shared by every list endpoint. */
export const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  sort: z.string().max(40).optional(),
  order: z.enum(["asc", "desc"]).optional(),
  all: bool.optional(), // export: up to 5,000 rows, no paging
});
