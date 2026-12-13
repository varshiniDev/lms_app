// Academy profile (printed on receipts and certificates, shown in the app). Stored in app_settings.
import { z } from "zod";
import { query, queryOne } from "../config/db.js";
import { optionalText, optionalEmail, optionalPhone, optionalUrl, requiredText } from "../validators/common.js";

const KEY = "academy.profile";

export const ACADEMY_DEFAULTS = Object.freeze({
  name: "Foundix Academy",
  tagline: "Learn. Build. Get hired.",
  address: null,
  phone: null,
  email: null,
  website: "https://foundixacademy.com",
  gstin: null,
  receiptFooter: "This is a computer-generated receipt.",
  certificateSignatory: "Director",
});

const schema = z.object({
  name: requiredText(120, "Academy name"),
  tagline: optionalText(160),
  address: optionalText(400),
  phone: optionalPhone,
  email: optionalEmail,
  website: optionalUrl,
  gstin: optionalText(20),
  receiptFooter: optionalText(300),
  certificateSignatory: optionalText(80),
});

export async function getAcademy() {
  const row = await queryOne("SELECT setting_value FROM app_settings WHERE setting_key = ?", [KEY]);
  let saved = {};
  try { saved = row ? JSON.parse(row.setting_value) : {}; } catch { saved = {}; }
  return { ...ACADEMY_DEFAULTS, ...saved };
}

export async function saveAcademy(actor, body) {
  const d = schema.parse({ ...(await getAcademy()), ...(body ?? {}) });
  await query(
    `INSERT INTO app_settings (setting_key, setting_value, is_secret, updated_by) VALUES (?, ?, 0, ?)
     ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_by = VALUES(updated_by)`,
    [KEY, JSON.stringify(d), actor.id]);
  return getAcademy();
}
