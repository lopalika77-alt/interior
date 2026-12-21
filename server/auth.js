import crypto from "node:crypto";
import { get, run, lastInsertId } from "./db.js";

const SESSION_DAYS = 30;

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  if (!stored || !stored.includes(":")) return false;
  const [salt, hash] = stored.split(":");
  const candidate = crypto.scryptSync(password, salt, 64).toString("hex");
  const a = Buffer.from(hash, "hex");
  const b = Buffer.from(candidate, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function createSession(userId) {
  const token = crypto.randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  run("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)", [token, userId, expires]);
  return { token, expires };
}

export function getSessionUser(token) {
  if (!token) return null;
  const row = get(
    `SELECT s.token, s.expires_at, u.id, u.email, u.name, u.role
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token = ?`,
    [token]
  );
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    run("DELETE FROM sessions WHERE token = ?", [token]);
    return null;
  }
  return { id: row.id, email: row.email, name: row.name, role: row.role, token: row.token };
}

export function destroySession(token) {
  if (token) run("DELETE FROM sessions WHERE token = ?", [token]);
}

export function registerUser({ email, name, password }) {
  const existing = get("SELECT id FROM users WHERE email = ?", [email]);
  if (existing) {
    const error = new Error("Пользователь с таким email уже существует");
    error.status = 409;
    throw error;
  }
  run("INSERT INTO users (email, name, password_hash) VALUES (?, ?, ?)", [
    email,
    name,
    hashPassword(password),
  ]);
  const id = lastInsertId();
  return { id, email, name, role: "client" };
}
