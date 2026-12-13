import bcrypt from "bcryptjs";
import { z } from "zod";

const ROUNDS = 12;

export const hashPassword = (plain) => bcrypt.hash(plain, ROUNDS);
export const verifyPassword = (plain, hash) => bcrypt.compare(plain, hash);

// Used when a username does not exist, so a wrong username takes as long as a wrong password.
export const DUMMY_HASH = bcrypt.hashSync("not-a-real-password-foundix", ROUNDS);

export const passwordRule = z.string({ error: "Password is required" })
  .min(8, "Use at least 8 characters")
  .max(128, "Use at most 128 characters")
  .refine((p) => /[A-Za-z]/.test(p) && /\d/.test(p), "Use letters and at least one number");
