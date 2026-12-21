import express from "express";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  initDb,
  flush,
  run,
  all,
  get,
  lastInsertId,
  transaction,
} from "./db.js";
import {
  registerUser,
  verifyPassword,
  createSession,
  getSessionUser,
  destroySession,
  hashPassword,
} from "./auth.js";
import {
  PROJECTS,
  PROJECT_TYPES,
  AREA_RANGES,
  BUDGET_RANGES,
} from "../js/data/projects.js";
import { STYLES } from "../js/data/styles.js";
import { DESIGNERS } from "../js/data/designers.js";
import { REVIEWS } from "../js/data/reviews.js";
import { ARTICLES, ARTICLE_CATEGORIES } from "../js/data/articles.js";
import { FAQ_ITEMS, FAQ_CATEGORIES } from "../js/data/faq.js";
import { PROCESS_STAGES } from "../js/data/process.js";
import { QUICK_PROMPTS, ASSISTANT_KB } from "../js/data/assistant-kb.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, "..");
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "0.0.0.0";

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));

// ---------- helpers ----------
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_DIGITS_RE = /\D/g;

function parseCookie(header = "") {
  const out = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    if (key) out[key] = val;
  }
  return out;
}

function agentDevice(req) {
  return String(req.headers["x-device-id"] || "").slice(0, 80);
}

function getToken(req) {
  const cookies = parseCookie(req.headers.cookie || "");
  return cookies.vs_session || null;
}

function authOptional(req, _res, next) {
  const token = getToken(req);
  req.user = token ? getSessionUser(token) : null;
  req.token = token;
  next();
}

function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: "Требуется вход" });
  next();
}

function publicUser(u) {
  return u ? { id: u.id, email: u.email, name: u.name, role: u.role } : null;
}

function normalizeOrderRow(row) {
  if (!row) return null;
  let payload = {};
  try {
    payload = row.payload ? JSON.parse(row.payload) : {};
  } catch {
    payload = {};
  }
  return {
    id: row.id,
    userId: row.user_id,
    status: row.status,
    service: row.service,
    objectType: row.object_type,
    area: row.area,
    budget: row.budget,
    styleId: row.style_id,
    designerId: row.designer_id,
    format: row.format,
    date: row.date,
    slot: row.slot,
    name: row.name,
    phone: row.phone,
    email: row.email,
    contactMethod: row.contact_method,
    comment: row.comment,
    payload,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function orderStatusLabel(status) {
  const map = {
    new: "Новая",
    accepted: "Принята в работу",
    in_progress: "В работе",
    review: "На согласовании",
    done: "Завершена",
    archived: "В архиве",
  };
  return map[status] || status;
}

function sanitizeOrderPayload(body = {}) {
  const pick = (v, max = 2000) => (v == null ? "" : String(v).trim().slice(0, max));
  return {
    service: pick(body.service, 40) || "full",
    objectType: pick(body.objectType, 40) || "apartment",
    area: pick(body.area, 12),
    budget: pick(body.budget, 40),
    styleId: pick(body.styleId, 40) || "unsure",
    designerId: pick(body.designerId, 60),
    format: pick(body.format, 40) || "online",
    date: pick(body.date, 20),
    slot: pick(body.slot, 40),
    name: pick(body.name, 120),
    phone: pick(body.phone, 40),
    email: pick(body.email, 160),
    contactMethod: pick(body.contactMethod, 40) || "Телефон",
    comment: pick(body.comment, 4000),
    refProjectId: pick(body.refProjectId, 60),
    prefillSource: pick(body.prefillSource, 200),
  };
}

// ---------- static ----------
app.use(express.static(ROOT, { index: false, maxAge: 0 }));

// ---------- content seed (DB is the editable source; JS modules are defaults) ----------
const SEED_CONTENT = {
  projects: PROJECTS,
  styles: STYLES,
  designers: DESIGNERS,
  reviews: REVIEWS,
  articles: ARTICLES,
  faq: FAQ_ITEMS,
  process: PROCESS_STAGES,
  assistant: { quickPrompts: QUICK_PROMPTS, kb: ASSISTANT_KB },
};

function seedContentIfEmpty() {
  for (const [key, value] of Object.entries(SEED_CONTENT)) {
    const existing = get("SELECT key FROM site_content WHERE key = ?", [key]);
    if (!existing) {
      run("INSERT INTO site_content (key, value) VALUES (?, ?)", [key, JSON.stringify(value)]);
    }
  }
}

function getContent(key, fallback) {
  const row = get("SELECT value FROM site_content WHERE key = ?", [key]);
  if (!row) return fallback;
  try {
    return JSON.parse(row.value);
  } catch {
    return fallback;
  }
}

// ---------- public content API ----------
app.get("/api/health", (_req, res) => {
  res.json({ ok: true, time: new Date().toISOString() });
});

app.get("/api/content/bootstrap", (_req, res) => {
  const userReviews = all(
    "SELECT id, project_id, author, rating, text, status, created_at FROM reviews ORDER BY created_at DESC LIMIT 50"
  ).map((r) => ({
    id: `user-${r.id}`,
    projectId: r.project_id || "",
    author: r.author,
    rating: r.rating,
    text: r.text,
    status: r.status,
    createdAt: r.created_at,
  }));

  res.json({
    projects: getContent("projects", PROJECTS),
    projectTypes: PROJECT_TYPES,
    areaRanges: AREA_RANGES,
    budgetRanges: BUDGET_RANGES,
    styles: getContent("styles", STYLES),
    designers: getContent("designers", DESIGNERS),
    reviews: getContent("reviews", REVIEWS),
    userReviews,
    articles: getContent("articles", ARTICLES),
    articleCategories: ARTICLE_CATEGORIES,
    faq: getContent("faq", FAQ_ITEMS),
    faqCategories: FAQ_CATEGORIES,
    process: getContent("process", PROCESS_STAGES),
    assistant: getContent("assistant", SEED_CONTENT.assistant),
  });
});

app.get("/api/content/:key", (req, res) => {
  const key = String(req.params.key || "");
  if (!Object.prototype.hasOwnProperty.call(SEED_CONTENT, key)) {
    return res.status(404).json({ error: "Неизвестный раздел контента" });
  }
  res.json({ key, value: getContent(key, SEED_CONTENT[key]) });
});

// ---------- auth ----------
app.post("/api/auth/register", (req, res, next) => {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const name = String(req.body?.name || "").trim();
    const password = String(req.body?.password || "");
    if (!EMAIL_RE.test(email)) return res.status(422).json({ error: "Укажите корректный email" });
    if (name.length < 2) return res.status(422).json({ error: "Укажите имя (минимум 2 символа)" });
    if (password.length < 6) return res.status(422).json({ error: "Пароль должен быть не короче 6 символов" });

    const user = registerUser({ email, name, password });
    const { token } = createSession(user.id);
    res.cookie("vs_session", token, {
      httpOnly: true,
      sameSite: "lax",
      maxAge: 30 * 24 * 60 * 60 * 1000,
      path: "/",
    });
    res.status(201).json({ user: publicUser(user) });
  } catch (error) {
    next(error);
  }
});

app.post("/api/auth/login", (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");
  const row = get("SELECT id, email, name, role, password_hash FROM users WHERE email = ?", [email]);
  if (!row || !verifyPassword(password, row.password_hash)) {
    return res.status(401).json({ error: "Неверный email или пароль" });
  }
  const { token } = createSession(row.id);
  res.cookie("vs_session", token, {
    httpOnly: true,
    sameSite: "lax",
    maxAge: 30 * 24 * 60 * 60 * 1000,
    path: "/",
  });
  res.json({ user: publicUser(row) });
});

app.post("/api/auth/logout", (req, res) => {
  const token = getToken(req);
  destroySession(token);
  res.clearCookie("vs_session", { path: "/" });
  res.json({ ok: true });
});

app.get("/api/auth/me", authOptional, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

// ---------- favorites ----------
app.get("/api/favorites", authOptional, (req, res) => {
  if (req.user) {
    const rows = all("SELECT project_id FROM favorites WHERE user_id = ? ORDER BY created_at DESC", [req.user.id]);
    return res.json({ favorites: rows.map((r) => r.project_id) });
  }
  res.json({ favorites: [] });
});

app.post("/api/favorites/toggle", authOptional, (req, res) => {
  const projectId = String(req.body?.projectId || "").trim();
  if (!projectId) return res.status(422).json({ error: "Не указан проект" });
  if (!req.user) return res.status(401).json({ error: "Войдите, чтобы сохранять избранное" });

  const existing = get("SELECT 1 AS ok FROM favorites WHERE user_id = ? AND project_id = ?", [req.user.id, projectId]);
  if (existing) {
    run("DELETE FROM favorites WHERE user_id = ? AND project_id = ?", [req.user.id, projectId]);
    return res.json({ favorited: false });
  }
  run("INSERT INTO favorites (user_id, project_id) VALUES (?, ?)", [req.user.id, projectId]);
  res.json({ favorited: true });
});

app.delete("/api/favorites", authOptional, (req, res) => {
  if (!req.user) return res.status(401).json({ error: "Войдите, чтобы управлять избранным" });
  run("DELETE FROM favorites WHERE user_id = ?", [req.user.id]);
  res.json({ ok: true });
});

// ---------- orders ----------
app.get("/api/orders", authOptional, (req, res) => {
  if (req.user) {
    const rows = req.user.role === "admin"
      ? all("SELECT * FROM orders ORDER BY created_at DESC LIMIT 200")
      : all("SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 100", [req.user.id]);
    return res.json({ orders: rows.map(normalizeOrderRow) });
  }
  const device = agentDevice(req);
  if (!device) return res.json({ orders: [] });
  const rows = all("SELECT * FROM orders WHERE user_id IS NULL AND json_extract(payload, '$.deviceId') = ? ORDER BY created_at DESC LIMIT 100", [device]);
  res.json({ orders: rows.map(normalizeOrderRow) });
});

app.post("/api/orders", authOptional, (req, res) => {
  const payload = sanitizeOrderPayload(req.body);
  if (!payload.name || payload.name.length < 2) {
    return res.status(422).json({ error: "Укажите имя (минимум 2 символа)" });
  }
  const digits = payload.phone.replace(PHONE_DIGITS_RE, "");
  if (digits.length < 10) {
    return res.status(422).json({ error: "Укажите телефон: минимум 10 цифр" });
  }
  if (payload.email && !EMAIL_RE.test(payload.email)) {
    return res.status(422).json({ error: "Проверьте email" });
  }

  const orderId = `VS-${new Date().getFullYear()}-${crypto.randomInt(1000, 9999)}`;
  const storedPayload = { ...payload, deviceId: agentDevice(req) || undefined };

  run(
    `INSERT INTO orders (id, user_id, status, service, object_type, area, budget, style_id, designer_id, format, date, slot, name, phone, email, contact_method, comment, payload)
     VALUES (?, ?, 'new', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      orderId,
      req.user ? req.user.id : null,
      payload.service,
      payload.objectType,
      payload.area,
      payload.budget,
      payload.styleId,
      payload.designerId,
      payload.format,
      payload.date,
      payload.slot,
      payload.name,
      payload.phone,
      payload.email,
      payload.contactMethod,
      payload.comment,
      JSON.stringify(storedPayload),
    ]
  );

  const row = get("SELECT * FROM orders WHERE id = ?", [orderId]);
  res.status(201).json({ order: normalizeOrderRow(row), statusLabel: orderStatusLabel(row.status) });
});

app.patch("/api/orders/:id", authOptional, (req, res) => {
  const id = req.params.id;
  const row = get("SELECT * FROM orders WHERE id = ?", [id]);
  if (!row) return res.status(404).json({ error: "Заявка не найдена" });
  if (!req.user || (req.user.role !== "admin" && row.user_id !== req.user.id)) {
    return res.status(403).json({ error: "Нет доступа к заявке" });
  }

  const patch = sanitizeOrderPayload({ ...normalizeOrderRow(row), ...req.body });
  const status = req.user.role === "admin" ? String(req.body?.status || row.status) : row.status;

  run(
    `UPDATE orders SET status = ?, service = ?, object_type = ?, area = ?, budget = ?, style_id = ?, designer_id = ?, format = ?, date = ?, slot = ?, name = ?, phone = ?, email = ?, contact_method = ?, comment = ?, payload = ?, updated_at = datetime('now') WHERE id = ?`,
    [
      status,
      patch.service,
      patch.objectType,
      patch.area,
      patch.budget,
      patch.styleId,
      patch.designerId,
      patch.format,
      patch.date,
      patch.slot,
      patch.name,
      patch.phone,
      patch.email,
      patch.contactMethod,
      patch.comment,
      JSON.stringify({ ...patch, deviceId: agentDevice(req) || undefined }),
      id,
    ]
  );

  const updated = get("SELECT * FROM orders WHERE id = ?", [id]);
  res.json({ order: normalizeOrderRow(updated), statusLabel: orderStatusLabel(updated.status) });
});

app.delete("/api/orders/:id", authOptional, (req, res) => {
  const id = req.params.id;
  const row = get("SELECT * FROM orders WHERE id = ?", [id]);
  if (!row) return res.status(404).json({ error: "Заявка не найдена" });
  const isOwner = req.user && row.user_id === req.user.id;
  const isAdmin = req.user && req.user.role === "admin";
  const isGuestOwner = !row.user_id && agentDevice(req) && row.payload?.includes(agentDevice(req));
  if (!isOwner && !isAdmin && !isGuestOwner) {
    return res.status(403).json({ error: "Нет доступа к заявке" });
  }
  run("DELETE FROM orders WHERE id = ?", [id]);
  res.json({ ok: true });
});

// ---------- chat ----------
app.get("/api/chat", authOptional, (req, res) => {
  if (!req.user) return res.json({ messages: [] });
  const rows = all(
    "SELECT id, role, text, meta, created_at FROM chat_messages WHERE user_id = ? ORDER BY id ASC LIMIT 100",
    [req.user.id]
  ).map((r) => ({
    id: r.id,
    role: r.role,
    text: r.text,
    meta: (() => {
      try {
        return r.meta ? JSON.parse(r.meta) : null;
      } catch {
        return null;
      }
    })(),
    createdAt: r.created_at,
  }));
  res.json({ messages: rows });
});

app.post("/api/chat", authOptional, (req, res) => {
  const role = String(req.body?.role || "").trim();
  const text = String(req.body?.text || "").trim().slice(0, 4000);
  if (!["user", "bot"].includes(role) || !text) {
    return res.status(422).json({ error: "Некорректное сообщение" });
  }
  run("INSERT INTO chat_messages (user_id, role, text, meta) VALUES (?, ?, ?, ?)", [
    req.user ? req.user.id : null,
    role,
    text,
    req.body?.meta ? JSON.stringify(req.body.meta) : null,
  ]);
  res.status(201).json({ ok: true });
});

app.delete("/api/chat", authOptional, (req, res) => {
  if (!req.user) return res.json({ ok: true });
  run("DELETE FROM chat_messages WHERE user_id = ?", [req.user.id]);
  res.json({ ok: true });
});

// ---------- reviews ----------
app.get("/api/reviews", (_req, res) => {
  const rows = all(
    "SELECT id, project_id, author, rating, text, status, created_at FROM reviews ORDER BY created_at DESC LIMIT 100"
  );
  res.json({ reviews: rows });
});

app.post("/api/reviews", authOptional, (req, res) => {
  const projectId = String(req.body?.projectId || "").trim();
  const author = String(req.body?.author || req.user?.name || "").trim().slice(0, 120);
  const text = String(req.body?.text || "").trim().slice(0, 2000);
  const rating = Math.min(5, Math.max(1, Number(req.body?.rating) || 5));
  if (!author || author.length < 2) return res.status(422).json({ error: "Укажите имя" });
  if (!text || text.length < 10) return res.status(422).json({ error: "Отзыв слишком короткий" });
  run("INSERT INTO reviews (user_id, project_id, author, rating, text) VALUES (?, ?, ?, ?, ?)", [
    req.user ? req.user.id : null,
    projectId,
    author,
    rating,
    text,
  ]);
  const id = lastInsertId();
  const row = get("SELECT id, project_id, author, rating, text, status, created_at FROM reviews WHERE id = ?", [id]);
  res.status(201).json({ review: row });
});

// ---------- profile stats ----------
app.get("/api/profile/stats", authOptional, (req, res) => {
  if (!req.user) {
    return res.json({ authenticated: false, favorites: 0, orders: 0, reviews: 0, chat: 0 });
  }
  const favs = get("SELECT COUNT(*) AS c FROM favorites WHERE user_id = ?", [req.user.id])?.c || 0;
  const orders = get("SELECT COUNT(*) AS c FROM orders WHERE user_id = ?", [req.user.id])?.c || 0;
  const reviews = get("SELECT COUNT(*) AS c FROM reviews WHERE user_id = ?", [req.user.id])?.c || 0;
  const chat = get("SELECT COUNT(*) AS c FROM chat_messages WHERE user_id = ?", [req.user.id])?.c || 0;
  res.json({ authenticated: true, favorites: favs, orders, reviews, chat });
});

// ---------- assistant search (server-side, shared logic) ----------
function normalizeRu(raw) {
  return String(raw)
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

app.post("/api/assistant/search", (req, res) => {
  const query = String(req.body?.query || "").trim();
  const norm = normalizeRu(query);
  if (!norm) return res.json({ match: null });
  const tokens = norm.split(" ").filter((t) => t.length >= 2);

  const hasDuration = /(время|времен|срок|долго|быстр|когда|недел|месяц|длит)/.test(norm);
  const hasPrice = /(стоимост|цена|стоит|бюджет|прайс|руб|дорог|расцен)/.test(norm);
  let best = null;
  let bestScore = 0;
  for (const entry of ASSISTANT_KB) {
    let score = 0;
    const titleNorm = normalizeRu(entry.title);
    const bodyNorm = normalizeRu(`${entry.answer} ${(entry.bullets || []).join(" ")}`);
    for (const tag of entry.tags) {
      if (norm.includes(tag)) score += 8;
      else if (tokens.includes(tag)) score += 5;
    }
    for (const token of tokens) {
      if (token.length < 3) continue;
      if (titleNorm.includes(token)) score += 3;
      if (bodyNorm.includes(token)) score += 1;
    }
    // « Сколько» — общий вопросительный маркер: не должен перевешивать
    // тему вопроса (сроки/стоимость/стиль).
    if (entry.id === "kb-price" && !hasPrice) score -= 12;
    if (entry.id === "kb-timeline" && hasDuration && !hasPrice) score += 14;
    if (entry.id === "kb-price" && hasPrice && !hasDuration) score += 14;
    if (entry.id === "kb-timeline" && hasDuration && hasPrice) score += 6;
    if (score > bestScore) {
      bestScore = score;
      best = entry;
    }
  }
  res.json({ match: bestScore >= 4 ? best : null });
});

// ---------- admin API ----------
function requireAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: "Требуется вход" });
  if (req.user.role !== "admin") return res.status(403).json({ error: "Нет прав администратора" });
  next();
}

app.get("/api/admin/overview", authOptional, requireAdmin, (_req, res) => {
  const users = get("SELECT COUNT(*) AS c FROM users")?.c || 0;
  const orders = all("SELECT status, COUNT(*) AS c FROM orders GROUP BY status");
  const pendingReviews = get("SELECT COUNT(*) AS c FROM reviews WHERE status = 'pending'")?.c || 0;
  const userReviews = all("SELECT id, project_id, author, rating, text, status, created_at FROM reviews ORDER BY created_at DESC LIMIT 100");
  const recentOrders = all("SELECT * FROM orders ORDER BY created_at DESC LIMIT 50").map(normalizeOrderRow);
  const usersList = all("SELECT id, email, name, role, created_at FROM users ORDER BY created_at DESC LIMIT 100");
  res.json({ users, ordersByStatus: orders, pendingReviews, reviews: userReviews, recentOrders, usersList });
});

app.patch("/api/admin/orders/:id/status", authOptional, requireAdmin, (req, res) => {
  const id = req.params.id;
  const allowed = ["new", "accepted", "in_progress", "review", "done", "archived"];
  const status = String(req.body?.status || "");
  if (!allowed.includes(status)) return res.status(422).json({ error: "Недопустимый статус" });
  const row = get("SELECT id FROM orders WHERE id = ?", [id]);
  if (!row) return res.status(404).json({ error: "Заявка не найдена" });
  run("UPDATE orders SET status = ?, updated_at = datetime('now') WHERE id = ?", [status, id]);
  const updated = get("SELECT * FROM orders WHERE id = ?", [id]);
  res.json({ order: normalizeOrderRow(updated), statusLabel: orderStatusLabel(status) });
});

app.patch("/api/admin/reviews/:id", authOptional, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const allowed = ["published", "pending", "hidden"];
  const status = String(req.body?.status || "");
  if (!allowed.includes(status)) return res.status(422).json({ error: "Недопустимый статус отзыва" });
  const row = get("SELECT id FROM reviews WHERE id = ?", [id]);
  if (!row) return res.status(404).json({ error: "Отзыв не найден" });
  run("UPDATE reviews SET status = ? WHERE id = ?", [status, id]);
  res.json({ ok: true });
});

app.delete("/api/admin/reviews/:id", authOptional, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  run("DELETE FROM reviews WHERE id = ?", [id]);
  res.json({ ok: true });
});

app.put("/api/admin/content/:key", authOptional, requireAdmin, (req, res) => {
  const key = String(req.params.key || "");
  if (!Object.prototype.hasOwnProperty.call(SEED_CONTENT, key)) {
    return res.status(404).json({ error: "Неизвестный раздел контента" });
  }
  const value = req.body?.value;
  if (value == null) return res.status(422).json({ error: "Нет данных контента" });
  run(
    "INSERT INTO site_content (key, value, updated_at) VALUES (?, ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')",
    [key, JSON.stringify(value)]
  );
  res.json({ ok: true, key });
});

app.post("/api/admin/content/reset", authOptional, requireAdmin, (_req, res) => {
  for (const [key, value] of Object.entries(SEED_CONTENT)) {
    run(
      "INSERT INTO site_content (key, value, updated_at) VALUES (?, ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')",
      [key, JSON.stringify(value)]
    );
  }
  res.json({ ok: true });
});

// ---------- admin seed (local convenience) ----------
app.post("/api/admin/seed", (req, res) => {
  const secret = String(req.body?.secret || "");
  if (secret !== (process.env.ADMIN_SEED_SECRET || "local-seed")) {
    return res.status(403).json({ error: "Неверный секрет" });
  }
  const email = String(req.body?.email || "admin@vnutrenniy-svet.ru").toLowerCase();
  const existing = get("SELECT id FROM users WHERE email = ?", [email]);
  if (existing) {
    run("UPDATE users SET role = 'admin' WHERE id = ?", [existing.id]);
    return res.json({ ok: true, email, updated: true });
  }
  run("INSERT INTO users (email, name, password_hash, role) VALUES (?, ?, ?, 'admin')", [
    email,
    String(req.body?.name || "Администратор"),
    hashPassword(String(req.body?.password || "admin12345")),
  ]);
  res.status(201).json({ ok: true, email });
});

// ---------- SPA fallback ----------
app.get("/admin", (_req, res) => {
  res.sendFile(path.join(ROOT, "admin.html"));
});

app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api/")) return next();
  res.sendFile(path.join(ROOT, "index.html"));
});

// ---------- error handler ----------
app.use((error, _req, res, _next) => {
  const status = error.status || 500;
  if (status >= 500) console.error("[api]", error);
  res.status(status).json({ error: error.message || "Внутренняя ошибка сервера" });
});

// ---------- start ----------
await initDb();
seedContentIfEmpty();

const server = app.listen(PORT, HOST, () => {
  console.log(`Portal server: http://localhost:${PORT}`);
});

process.on("SIGINT", () => {
  flush();
  server.close(() => process.exit(0));
});
process.on("SIGTERM", () => {
  flush();
  server.close(() => process.exit(0));
});
