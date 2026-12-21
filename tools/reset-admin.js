import { all, flush, get, initDb, run, transaction } from "../server/db.js";
import { hashPassword } from "../server/auth.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

try {
  const email = String(process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  const name = String(process.env.ADMIN_NAME || "").trim();
  const password = String(process.env.ADMIN_PASSWORD || "");

  if (!EMAIL_RE.test(email)) throw new Error("Укажите корректный ADMIN_EMAIL");
  if (name.length < 2) throw new Error("ADMIN_NAME должен содержать минимум 2 символа");
  if (password.length < 12) throw new Error("ADMIN_PASSWORD должен содержать минимум 12 символов");

  await initDb();
  const admins = all("SELECT id FROM users WHERE role = 'admin' ORDER BY id");
  if (admins.length === 0) throw new Error("Администратор не найден; сначала используйте admin:create");
  if (admins.length !== 1) throw new Error("Найдено несколько администраторов; автоматический сброс отменён");

  const adminId = admins[0].id;
  if (get("SELECT id FROM users WHERE email = ? AND id <> ?", [email, adminId])) {
    throw new Error("Указанный email уже принадлежит другой учётной записи");
  }

  const passwordHash = hashPassword(password);
  transaction(() => {
    run("UPDATE users SET email = ?, name = ?, password_hash = ? WHERE id = ? AND role = 'admin'", [
      email,
      name,
      passwordHash,
      adminId,
    ]);
    run("DELETE FROM sessions WHERE user_id = ?", [adminId]);
  });
  flush();
  console.log("Данные существующего администратора обновлены; активные сеансы завершены.");
} catch (error) {
  console.error(`[admin:reset] ${error.message}`);
  process.exitCode = 1;
}