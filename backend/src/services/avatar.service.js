// Profile pictures: a user sets their own; an administrator can set anyone's.
import { query, queryOne } from "../config/db.js";
import { notFound } from "../utils/errors.js";
import { saveAvatar, removeAvatar } from "../utils/uploads.js";
import { avatarUrl } from "./actor.service.js";

export async function setAvatar(userId, file) {
  const u = await queryOne("SELECT avatar_path FROM users WHERE id = ?", [userId]);
  if (!u) throw notFound("User");
  const name = saveAvatar(file);
  await query("UPDATE users SET avatar_path = ? WHERE id = ?", [name, userId]);
  removeAvatar(u.avatar_path);
  return { avatarUrl: avatarUrl(name) };
}

export async function clearAvatar(userId) {
  const u = await queryOne("SELECT avatar_path FROM users WHERE id = ?", [userId]);
  if (!u) throw notFound("User");
  await query("UPDATE users SET avatar_path = NULL WHERE id = ?", [userId]);
  removeAvatar(u.avatar_path);
  return { avatarUrl: null };
}
