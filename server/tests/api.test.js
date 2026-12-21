import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import { spawn, spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..", "..");
const PORT = 3123;
const BASE = `http://127.0.0.1:${PORT}`;
const TEST_ADMIN_EMAIL = "admin-test@example.invalid";
const TEST_ADMIN_PASSWORD = "test-admin-password-2026";

let child;
let testDir;

async function waitForServer(base = BASE) {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`${base}/api/health`);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("Server did not start");
}

function createClient() {
  let cookie = "";
  let cookieHeader = "";
  return {
    get cookie() {
      return cookie;
    },
    async request(pathname, options = {}) {
      const headers = { ...(options.headers || {}) };
      if (options.body && !headers["Content-Type"]) headers["Content-Type"] = "application/json";
      if (cookie) headers.Cookie = cookie;
      const res = await fetch(`${BASE}${pathname}`, {
        ...options,
        headers,
        body: options.body ? JSON.stringify(options.body) : undefined,
      });
      const setCookie = res.headers.get("set-cookie");
      if (setCookie) {
        cookie = setCookie.split(";")[0];
        cookieHeader = setCookie;
      }
      const text = await res.text();
      let json = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = text;
      }
      return { status: res.status, json, cookieHeader };
    },
  };
}

test.before(async () => {
  testDir = mkdtempSync(path.join(os.tmpdir(), "interior-api-test-"));
  const dbPath = path.join(testDir, "portal.sqlite");
  const adminSetup = spawnSync(process.execPath, ["tools/create-admin.js"], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORTAL_DB_PATH: dbPath,
      ADMIN_EMAIL: TEST_ADMIN_EMAIL,
      ADMIN_NAME: "Тестовый администратор",
      ADMIN_PASSWORD: TEST_ADMIN_PASSWORD,
    },
    encoding: "utf8",
  });
  assert.equal(adminSetup.status, 0, adminSetup.stderr || adminSetup.stdout);

  child = spawn(process.execPath, ["server/index.js"], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(PORT),
      HOST: "127.0.0.1",
      NODE_ENV: "production",
      ALLOW_PUBLIC_REGISTRATION: "true",
      PORTAL_DB_PATH: dbPath,
    },
    stdio: "ignore",
  });
  await waitForServer();
});

test.after(async () => {
  if (child && child.exitCode === null && child.signalCode === null) {
    await new Promise((resolve) => {
      child.once("exit", resolve);
      child.kill();
    });
  }
  if (testDir) rmSync(testDir, { recursive: true, force: true });
});

test("health и bootstrap отвечают 200", async () => {
  const health = await fetch(`${BASE}/api/health`);
  assert.equal(health.status, 200);
  const boot = await fetch(`${BASE}/api/content/bootstrap`);
  assert.equal(boot.status, 200);
  const data = await boot.json();
  assert.ok(Array.isArray(data.projects));
  assert.ok(data.projects.length >= 9);
  assert.ok(Array.isArray(data.styles));
});

test("в production регистрация выключена по умолчанию", async () => {
  const disabledTestDir = mkdtempSync(path.join(os.tmpdir(), "interior-registration-test-"));
  const port = PORT + 1;
  const base = `http://127.0.0.1:${port}`;
  const env = {
    ...process.env,
    PORT: String(port),
    HOST: "127.0.0.1",
    NODE_ENV: "production",
    PORTAL_DB_PATH: path.join(disabledTestDir, "portal.sqlite"),
  };
  delete env.ALLOW_PUBLIC_REGISTRATION;
  const server = spawn(process.execPath, ["server/index.js"], {
    cwd: ROOT,
    env,
    stdio: "ignore",
  });

  try {
    await waitForServer(base);
    const config = await fetch(`${base}/api/auth/config`);
    assert.equal(config.status, 200);
    assert.deepEqual(await config.json(), { registrationEnabled: false });

    const registration = await fetch(`${base}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "blocked@example.test", name: "Blocked", password: "secret123" }),
    });
    assert.equal(registration.status, 503);
  } finally {
    if (server.exitCode === null && server.signalCode === null) {
      await new Promise((resolve) => {
        server.once("exit", resolve);
        server.kill();
      });
    }
    rmSync(disabledTestDir, { recursive: true, force: true });
  }
});

test("публичный endpoint создания администратора отсутствует", async () => {
  const response = await fetch(`${BASE}/api/admin/seed`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ secret: "local-seed", email: "seed-test@example.test", password: "admin12345" }),
  });
  assert.equal(response.status, 404);
});

test("регистрация, вход и профиль", async () => {
  const client = createClient();
  const email = `user-${Date.now()}@example.ru`;
  const reg = await client.request("/api/auth/register", {
    method: "POST",
    body: { email, name: "Тестовый Пользователь", password: "secret123" },
  });
  assert.equal(reg.status, 201);
  assert.match(reg.cookieHeader, /;\s*Secure(?:;|$)/i);
  assert.equal(reg.json.user.email, email);

  const me = await client.request("/api/auth/me");
  assert.equal(me.status, 200);
  assert.equal(me.json.user.name, "Тестовый Пользователь");

  const stats = await client.request("/api/profile/stats");
  assert.equal(stats.status, 200);
  assert.equal(stats.json.authenticated, true);

  const logout = await client.request("/api/auth/logout", { method: "POST" });
  assert.equal(logout.status, 200);

  const login = await client.request("/api/auth/login", {
    method: "POST",
    body: { email, password: "secret123" },
  });
  assert.equal(login.status, 200);
  assert.equal(login.json.user.email, email);
});

test("заявка: создание, чтение владельцем и удаление", async () => {
  const client = createClient();
  const email = `order-${Date.now()}@example.ru`;
  const reg = await client.request("/api/auth/register", {
    method: "POST",
    body: { email, name: "Тест Заявки", password: "secret123" },
  });
  assert.equal(reg.status, 201);

  const created = await client.request("/api/orders", {
    method: "POST",
    body: {
      service: "full",
      objectType: "apartment",
      area: "84",
      styleId: "minimal",
      name: "Тест Заявки",
      phone: "+7 999 123-45-67",
      email,
      date: "2026-12-25",
      slot: "12:00–13:00",
    },
  });
  assert.equal(created.status, 201);
  assert.match(created.json.order.id, /^VS-\d{4}-\d{4}$/);

  const list = await client.request("/api/orders");
  assert.equal(list.status, 200);
  assert.ok(list.json.orders.some((o) => o.id === created.json.order.id));

  const del = await client.request(`/api/orders/${created.json.order.id}`, { method: "DELETE" });
  assert.equal(del.status, 200);
});

test("заявка не создаётся с некорректными данными", async () => {
  const client = createClient();
  const bad = await client.request("/api/orders", {
    method: "POST",
    body: { name: "А", phone: "123" },
  });
  assert.equal(bad.status, 422);
});

test("избранное: toggle и очистка", async () => {
  const client = createClient();
  const email = `fav-${Date.now()}@example.ru`;
  await client.request("/api/auth/register", {
    method: "POST",
    body: { email, name: "Тест Избранного", password: "secret123" },
  });

  const add = await client.request("/api/favorites/toggle", {
    method: "POST",
    body: { projectId: "quiet-line" },
  });
  assert.equal(add.status, 200);
  assert.equal(add.json.favorited, true);

  const list = await client.request("/api/favorites");
  assert.deepEqual(list.json.favorites, ["quiet-line"]);

  const remove = await client.request("/api/favorites/toggle", {
    method: "POST",
    body: { projectId: "quiet-line" },
  });
  assert.equal(remove.json.favorited, false);
});

test("чат: запись и чтение сообщений", async () => {
  const client = createClient();
  const email = `chat-${Date.now()}@example.ru`;
  await client.request("/api/auth/register", {
    method: "POST",
    body: { email, name: "Тест Чата", password: "secret123" },
  });

  const post = await client.request("/api/chat", {
    method: "POST",
    body: { role: "user", text: "Сколько стоит проект?" },
  });
  assert.equal(post.status, 201);

  const list = await client.request("/api/chat");
  assert.equal(list.status, 200);
  assert.ok(list.json.messages.some((m) => m.text === "Сколько стоит проект?"));
});

test("отзыв: создание и чтение", async () => {
  const client = createClient();
  const email = `review-${Date.now()}@example.ru`;
  await client.request("/api/auth/register", {
    method: "POST",
    body: { email, name: "Тест Отзыва", password: "secret123" },
  });

  const created = await client.request("/api/reviews", {
    method: "POST",
    body: { projectId: "quiet-line", author: "Тест Отзыва", rating: 5, text: "Очень понравился свет и планировка." },
  });
  assert.equal(created.status, 201);
  assert.equal(created.json.review.author, "Тест Отзыва");

  const list = await client.request("/api/reviews");
  assert.equal(list.status, 200);
  assert.ok(list.json.reviews.some((r) => r.author === "Тест Отзыва"));
});

test("поиск демо-консультанта: сроки не перебиваются ценой", async () => {
  const res = await fetch(`${BASE}/api/assistant/search`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query: "Сколько времени занимает разработка проекта?" }),
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(data.match);
  assert.equal(data.match.id, "kb-timeline");
});


test("контент: bootstrap содержит расширенный контент и раздел приходит из БД", async () => {
  const boot = await fetch(`${BASE}/api/content/bootstrap`);
  const data = await boot.json();
  assert.ok(data.projects.length >= 14, `expected >=14 projects, got ${data.projects.length}`);
  assert.ok(data.articles.length >= 10, `expected >=10 articles, got ${data.articles.length}`);
  assert.ok(data.reviews.length >= 10, `expected >=10 reviews, got ${data.reviews.length}`);
  assert.ok(data.designers.length >= 6, `expected >=6 designers, got ${data.designers.length}`);
  assert.ok(data.faq.length >= 12, `expected >=12 faq, got ${data.faq.length}`);

  const section = await fetch(`${BASE}/api/content/projects`);
  assert.equal(section.status, 200);
  const sectionData = await section.json();
  assert.ok(Array.isArray(sectionData.value));
  assert.equal(sectionData.value.length, data.projects.length);

  const bad = await fetch(`${BASE}/api/content/unknown`);
  assert.equal(bad.status, 404);
});

test("админка: гостю и клиенту запрещено", async () => {
  const guest = await fetch(`${BASE}/api/admin/overview`);
  assert.equal(guest.status, 401);

  const client = createClient();
  const email = `notadmin-${Date.now()}@example.ru`;
  await client.request("/api/auth/register", {
    method: "POST",
    body: { email, name: "Не Админ", password: "secret123" },
  });
  const res = await client.request("/api/admin/overview");
  assert.equal(res.status, 403);
});

test("админка: overview, смена статуса заявки, модерация отзыва, правка контента", async () => {
  const admin = createClient();
  const login = await admin.request("/api/auth/login", {
    method: "POST",
    body: { email: TEST_ADMIN_EMAIL, password: TEST_ADMIN_PASSWORD },
  });
  assert.equal(login.status, 200);
  assert.equal(login.json.user.role, "admin");

  const overview = await admin.request("/api/admin/overview");
  assert.equal(overview.status, 200);
  assert.ok(Array.isArray(overview.json.recentOrders));
  assert.ok(Array.isArray(overview.json.reviews));
  assert.ok(Array.isArray(overview.json.usersList));

  // Create an order as a separate client, then change its status as admin
  const client = createClient();
  const custEmail = `cust-${Date.now()}@example.ru`;
  await client.request("/api/auth/register", {
    method: "POST",
    body: { email: custEmail, name: "Клиент Заявки", password: "secret123" },
  });
  const orderRes = await client.request("/api/orders", {
    method: "POST",
    body: { name: "Клиент Заявки", phone: "+7 999 000-11-22", area: "60" },
  });
  assert.equal(orderRes.status, 201);
  const orderId = orderRes.json.order.id;

  const statusRes = await admin.request(`/api/admin/orders/${orderId}/status`, {
    method: "PATCH",
    body: { status: "in_progress" },
  });
  assert.equal(statusRes.status, 200);
  assert.equal(statusRes.json.order.status, "in_progress");

  const badStatus = await admin.request(`/api/admin/orders/${orderId}/status`, {
    method: "PATCH",
    body: { status: "nonsense" },
  });
  assert.equal(badStatus.status, 422);

  // Moderation of a review
  const reviewRes = await client.request("/api/reviews", {
    method: "POST",
    body: { author: "Клиент Заявки", text: "Отзыв для модерации администратором.", rating: 4 },
  });
  assert.equal(reviewRes.status, 201);
  const reviewId = reviewRes.json.review.id;

  const hide = await admin.request(`/api/admin/reviews/${reviewId}`, {
    method: "PATCH",
    body: { status: "hidden" },
  });
  assert.equal(hide.status, 200);

  const del = await admin.request(`/api/admin/reviews/${reviewId}`, { method: "DELETE" });
  assert.equal(del.status, 200);

  // Content editing round-trip
  const section = await admin.request("/api/content/faq");
  assert.equal(section.status, 200);
  const original = section.json.value;
  const edited = [...original, { id: "faq-admin-test", category: "Тест", question: "Тестовый вопрос?", answer: "Тестовый ответ." }];
  const put = await admin.request("/api/admin/content/faq", { method: "PUT", body: { value: edited } });
  assert.equal(put.status, 200);
  const after = await admin.request("/api/content/faq");
  assert.ok(after.json.value.some((f) => f.id === "faq-admin-test"));

  // restore seed
  const reset = await admin.request("/api/admin/content/reset", { method: "POST" });
  assert.equal(reset.status, 200);
  const restored = await admin.request("/api/content/faq");
  assert.ok(!restored.json.value.some((f) => f.id === "faq-admin-test"));
});
