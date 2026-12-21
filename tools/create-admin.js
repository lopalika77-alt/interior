import { get, initDb, run, flush } from "../server/db.js";
import { hashPassword } from "../server/auth.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

try {
  const email = String(process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  const name = String(process.env.ADMIN_NAME || "Администратор").trim();
  const password = String(process.env.ADMIN_PASSWORD || "");

  if (!EMAIL_RE.test(email)) throw new Error("Укажите корректный ADMIN_EMAIL");
  if (name.length < 2) throw new Error("ADMIN_NAME должен содержать минимум 2 символа");
  if (password.length < 12) throw new Error("ADMIN_PASSWORD должен содержать минимум 12 символов");

  await initDb();
  if (get("SELECT id FROM users WHERE role = 'admin' LIMIT 1")) {
    throw new Error("Администратор уже создан; команда предназначена только для первого администратора");
  }
  if (get("SELECT id FROM users WHERE email = ?", [email])) {
    throw new Error("Пользователь с таким email уже существует");
  }

  run("INSERT INTO users (email, name, password_hash, role) VALUES (?, ?, ?, 'admin')", [
    email,
    name,
    hashPassword(password),
  ]);
  flush();
  console.log(`Создан первый администратор: ${email}`);
} catch (error) {
  console.error(`[admin:create] ${error.message}`);
  process.exitCode = 1;
}