import request from "supertest";
import { expect } from "vitest";
import { createApp } from "../src/app.js";

export const app = createApp();
export const api = () => request(app);
export const auth = (token) => ({ Authorization: `Bearer ${token}` });
export const ADMIN = { username: process.env.ADMIN_USERNAME || "testadmin", password: process.env.ADMIN_PASSWORD };

export async function login(username, password, headers = {}) {
  const r = await api().post("/api/auth/login").set(headers).send({ username, password });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
  return r.body.data;
}

export async function as(token, method, url, body) {
  const req = api()[method](url).set(auth(token));
  return body === undefined ? req : req.send(body);
}

/** Fail with the response body visible, so a broken test says why. */
export function expectStatus(res, status) {
  expect(res.status, `${res.req?.method} ${res.req?.path} -> ${JSON.stringify(res.body)}`).toBe(status);
  return res.body;
}
