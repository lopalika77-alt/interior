import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..", "..");
const ORIGINAL_EMAIL = "original-admin@example.invalid";
const ORIGINAL_PASSWORD = "original-admin-password-2026";
const RESET_EMAIL = "recovered-admin@example.invalid";
const RESET_PASSWORD = "recovered-admin-password-2026";

function createDatabase(t) {
  const directory = mkdtempSync(path.join(os.tmpdir(), "interior-admin-reset-test-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return path.join(directory, "portal.sqlite");
}

function environment(dbPath, overrides = {}) {
  return {
    ...process.env,
    PORTAL_DB_PATH: dbPath,
    ADMIN_EMAIL: RESET_EMAIL,
    ADMIN_NAME: "Recovered Admin",
    ADMIN_PASSWORD: RESET_PASSWORD,
    ...overrides,
  };
}

function runNode(args, dbPath, overrides = {}) {
  return spawnSync(process.execPath, args, {
    cwd: ROOT,
    env: environment(dbPath, overrides),
    encoding: "utf8",
  });
}

function createAdmin(dbPath) {
  return runNode(["tools/create-admin.js"], dbPath, {
    ADMIN_EMAIL: ORIGINAL_EMAIL,
    ADMIN_NAME: "Original Admin",
    ADMIN_PASSWORD: ORIGINAL_PASSWORD,
  });
}

function runDatabaseScript(dbPath, source) {
  return runNode(["--input-type=module", "-e", source], dbPath);
}

function inspectDatabase(dbPath) {
  const source = `
    import { all, get, initDb } from "./server/db.js";
    import { verifyPassword } from "./server/auth.js";
    await initDb();
    const admin = get("SELECT id, email, name, role, password_hash FROM users WHERE role = 'admin' LIMIT 1");
    console.log(JSON.stringify({
      admin: admin && {
        id: admin.id,
        email: admin.email,
        name: admin.name,
        role: admin.role,
        passwordMatches: verifyPassword(process.env.ADMIN_PASSWORD, admin.password_hash),
      },
      sessions: all("SELECT token FROM sessions").length,
      clients: all("SELECT id FROM users WHERE role = 'client'").length,
      orders: all("SELECT id FROM orders").length,
    }));
  `;
  const result = runDatabaseScript(dbPath, source);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return JSON.parse(result.stdout.trim());
}

test("admin:reset обновляет одного администратора и сохраняет остальные данные", (t) => {
  const dbPath = createDatabase(t);
  const created = createAdmin(dbPath);
  assert.equal(created.status, 0, created.stderr || created.stdout);

  const seeded = runDatabaseScript(dbPath, `
    import { get, initDb, run } from "./server/db.js";
    await initDb();
    const admin = get("SELECT id FROM users WHERE role = 'admin'");
    run("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)", ["test-session", admin.id, "2099-01-01T00:00:00.000Z"]);
    run("INSERT INTO users (email, name, password_hash, role) VALUES (?, ?, ?, 'client')", ["client@example.invalid", "Client", "salt:hash"]);
    run("INSERT INTO orders (id, name, email, comment) VALUES (?, ?, ?, ?)", ["test-order", "Client", "client@example.invalid", "Keep this order"]);
  `);
  assert.equal(seeded.status, 0, seeded.stderr || seeded.stdout);

  const reset = runNode(["tools/reset-admin.js"], dbPath);
  assert.equal(reset.status, 0, reset.stderr || reset.stdout);
  assert.match(reset.stdout, /Данные существующего администратора обновлены/);
  assert.ok(!reset.stdout.includes(RESET_PASSWORD));
  assert.ok(!reset.stderr.includes(RESET_PASSWORD));

  assert.deepEqual(inspectDatabase(dbPath), {
    admin: {
      id: 1,
      email: RESET_EMAIL,
      name: "Recovered Admin",
      role: "admin",
      passwordMatches: true,
    },
    sessions: 0,
    clients: 1,
    orders: 1,
  });
});

test("admin:reset отказывается менять базу, если администратора нет", (t) => {
  const dbPath = createDatabase(t);
  const reset = runNode(["tools/reset-admin.js"], dbPath);

  assert.notEqual(reset.status, 0);
  assert.match(reset.stderr, /Администратор не найден/);
});

test("admin:reset отменяется, если в базе несколько администраторов", (t) => {
  const dbPath = createDatabase(t);
  const created = createAdmin(dbPath);
  assert.equal(created.status, 0, created.stderr || created.stdout);
  const seeded = runDatabaseScript(dbPath, `
    import { initDb, run } from "./server/db.js";
    await initDb();
    run("INSERT INTO users (email, name, password_hash, role) VALUES (?, ?, ?, 'admin')", ["second-admin@example.invalid", "Second Admin", "salt:hash"]);
  `);
  assert.equal(seeded.status, 0, seeded.stderr || seeded.stdout);

  const reset = runNode(["tools/reset-admin.js"], dbPath);
  assert.notEqual(reset.status, 0);
  assert.match(reset.stderr, /несколько администраторов/);
  assert.equal(inspectDatabase(dbPath).admin.email, ORIGINAL_EMAIL);
});

test("admin:reset не присваивает email, занятый клиентской учётной записью", (t) => {
  const dbPath = createDatabase(t);
  const created = createAdmin(dbPath);
  assert.equal(created.status, 0, created.stderr || created.stdout);
  const seeded = runDatabaseScript(dbPath, `
    import { initDb, run } from "./server/db.js";
    await initDb();
    run("INSERT INTO users (email, name, password_hash, role) VALUES (?, ?, ?, 'client')", [process.env.ADMIN_EMAIL, "Client", "salt:hash"]);
  `);
  assert.equal(seeded.status, 0, seeded.stderr || seeded.stdout);

  const reset = runNode(["tools/reset-admin.js"], dbPath);
  assert.notEqual(reset.status, 0);
  assert.match(reset.stderr, /принадлежит другой учётной записи/);
  assert.equal(inspectDatabase(dbPath).admin.email, ORIGINAL_EMAIL);
});

test("admin:reset отклоняет пароль короче 12 символов", (t) => {
  const dbPath = createDatabase(t);
  const reset = runNode(["tools/reset-admin.js"], dbPath, { ADMIN_PASSWORD: "short" });

  assert.notEqual(reset.status, 0);
  assert.match(reset.stderr, /минимум 12 символов/);
});