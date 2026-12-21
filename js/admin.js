import { el, mountFragment } from "./core/dom.js";
import { api } from "./core/api.js";

const root = document.getElementById("admin-root");
const userLabel = document.getElementById("admin-user");
const logoutBtn = document.getElementById("admin-logout");

const STATUS_LABELS = {
  new: "Новая",
  accepted: "Принята в работу",
  in_progress: "В работе",
  review: "На согласовании",
  done: "Завершена",
  archived: "В архиве",
};

const CONTENT_KEYS = [
  ["projects", "Проекты"],
  ["designers", "Дизайнеры"],
  ["styles", "Стили"],
  ["articles", "Журнал"],
  ["reviews", "Отзывы (базовые)"],
  ["faq", "FAQ"],
  ["process", "Этапы"],
];

let activeTab = "overview";
let overview = null;
let error = "";

function toast(text) {
  const region = document.getElementById("toast-region");
  if (!region) return;
  const node = el("div", { class: "toast", text });
  region.append(node);
  setTimeout(() => node.remove(), 3200);
}

function notifyContentUpdated() {
  try {
    if ("BroadcastChannel" in window) {
      const channel = new BroadcastChannel("vs-content");
      channel.postMessage({ type: "content-updated", at: Date.now() });
      channel.close();
    }
  } catch {
    // ignore
  }
  try {
    window.localStorage.setItem("vs:content-rev", String(Date.now()));
  } catch {
    // ignore
  }
}

function renderLogin() {
  const email = el("input", { class: "input", type: "email", id: "admin-email", autocomplete: "username", required: true });
  const password = el("input", { class: "input", type: "password", id: "admin-password", autocomplete: "current-password", required: true });
  const err = el("p", { class: "field-error", role: "alert", text: error });
  const submit = el("button", { class: "btn btn--primary", type: "submit", text: "Войти" });
  const form = el("form", { class: "admin-login" }, [
    el("h1", { text: "Вход в админ-панель" }),
    el("div", { class: "field" }, [el("label", { class: "field__label", for: "admin-email", text: "Email" }), email]),
    el("div", { class: "field" }, [el("label", { class: "field__label", for: "admin-password", text: "Пароль" }), password]),
    err,
    submit,
  ]);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    error = "";
    err.textContent = "";
    const res = await api.post("/api/auth/login", { email: email.value.trim().toLowerCase(), password: password.value });
    if (!res.ok) {
      error = res.data?.error || "Не удалось войти";
      err.textContent = error;
      return;
    }
    if (res.data.user.role !== "admin") {
      error = "Этот аккаунт не является администратором";
      err.textContent = error;
      await api.post("/api/auth/logout");
      return;
    }
    await load();
  });
  mountFragment(root, [form]);
}

function renderOverview() {
  const o = overview;
  const stats = el("div", { class: "admin-stats" }, [
    stat("Пользователи", o.users),
    stat("Заявки", o.recentOrders.length),
    stat("Отзывы на модерации", o.pendingReviews),
    stat("Отзывы (всего)", o.reviews.length),
  ]);

  const statusCounts = Object.fromEntries(o.ordersByStatus.map((r) => [r.status, r.c]));
  return [
    stats,
    el("section", { class: "admin-panel" }, [
      el("h2", { text: "Заявки по статусам" }),
      el(
        "div",
        { class: "admin-stats" },
        Object.entries(STATUS_LABELS).map(([key, label]) => stat(label, statusCounts[key] || 0))
      ),
    ]),
  ];
}

function stat(label, value) {
  return el("div", { class: "admin-stat" }, [
    el("div", { class: "admin-stat__value", text: String(value) }),
    el("div", { class: "admin-stat__label", text: label }),
  ]);
}

function renderOrders() {
  if (!overview.recentOrders.length) return [el("p", { class: "admin-muted", text: "Заявок пока нет." })];
  const rows = overview.recentOrders.map((order) => {
    const select = el(
      "select",
      { class: "select", "aria-label": `Статус заявки ${order.id}` },
      Object.entries(STATUS_LABELS).map(([key, label]) =>
        el("option", { value: key, selected: key === order.status, text: label })
      )
    );
    select.addEventListener("change", async () => {
      const res = await api.patch(`/api/admin/orders/${encodeURIComponent(order.id)}/status`, { status: select.value });
      if (res.ok) {
        toast(`Статус ${order.id}: ${STATUS_LABELS[select.value]}`);
        await load();
      } else {
        toast(res.data?.error || "Ошибка обновления");
      }
    });
    return el("tr", {}, [
      el("td", {}, [el("strong", { text: order.id }), el("br"), el("small", { text: order.createdAt || "" })]),
      el("td", { text: `${order.name || "—"}\n${order.phone || ""}\n${order.email || ""}` }),
      el("td", { text: `${order.service || ""}\n${order.area || ""} м²` }),
      el("td", { text: order.comment || "—" }),
      el("td", {}, [select]),
    ]);
  });
  return [
    el("div", { class: "admin-toolbar" }, [el("h2", { text: "Заявки" })]),
    el(
      "table",
      { class: "admin-table" },
      [
        el("thead", {}, [el("tr", {}, ["ID / дата", "Клиент", "Услуга / площадь", "Комментарий", "Статус"].map((h) => el("th", { text: h })))]),
        el("tbody", {}, rows),
      ]
    ),
  ];
}

function renderReviews() {
  if (!overview.reviews.length) return [el("p", { class: "admin-muted", text: "Отзывов пока нет." })];
  const rows = overview.reviews.map((r) => {
    const statusSelect = el(
      "select",
      { class: "select", "aria-label": `Статус отзыва ${r.id}` },
      ["published", "pending", "hidden"].map((s) => el("option", { value: s, selected: r.status === s, text: s }))
    );
    statusSelect.addEventListener("change", async () => {
      const res = await api.patch(`/api/admin/reviews/${r.id}`, { status: statusSelect.value });
      if (res.ok) {
        toast(`Отзыв #${r.id}: ${statusSelect.value}`);
        await load();
      }
    });
    const delBtn = el("button", { type: "button", class: "btn btn--ghost btn--sm", text: "Удалить" });
    delBtn.addEventListener("click", async () => {
      const res = await api.del(`/api/admin/reviews/${r.id}`);
      if (res.ok) {
        toast(`Отзыв #${r.id} удалён`);
        await load();
      }
    });
    return el("tr", {}, [
      el("td", { text: `#${r.id}` }),
      el("td", { text: r.author }),
      el("td", { text: r.text }),
      el("td", { text: r.status }),
      el("td", {}, [el("div", { class: "admin-actions" }, [statusSelect, delBtn])]),
    ]);
  });
  return [
    el("div", { class: "admin-toolbar" }, [el("h2", { text: "Отзывы" })]),
    el(
      "table",
      { class: "admin-table" },
      [
        el("thead", {}, [el("tr", {}, ["ID", "Автор", "Текст", "Статус", "Действия"].map((h) => el("th", { text: h })))]),
        el("tbody", {}, rows),
      ]
    ),
  ];
}

function renderUsers() {
  if (!overview.usersList.length) return [el("p", { class: "admin-muted", text: "Пользователей пока нет." })];
  const rows = overview.usersList.map((u) =>
    el("tr", {}, [
      el("td", { text: String(u.id) }),
      el("td", { text: u.name }),
      el("td", { text: u.email }),
      el("td", { text: u.role }),
      el("td", { text: u.created_at }),
    ])
  );
  return [
    el("div", { class: "admin-toolbar" }, [el("h2", { text: "Пользователи" })]),
    el(
      "table",
      { class: "admin-table" },
      [
        el("thead", {}, [el("tr", {}, ["ID", "Имя", "Email", "Роль", "Создан"].map((h) => el("th", { text: h })))]),
        el("tbody", {}, rows),
      ]
    ),
  ];
}

function renderContent() {
  const wrap = el("div", { class: "admin-panel" }, [
    el("h2", { text: "Контент" }),
    el("p", { class: "admin-muted", text: "Редактируйте JSON раздела и сохраняйте. «Сбросить к сиду» вернёт значения из исходных модулей." }),
  ]);

  for (const [key, label] of CONTENT_KEYS) {
    const textarea = el("textarea", { class: "textarea admin-json", "aria-label": `JSON раздела ${label}`, readonly: true, value: "" });
    const loadBtn = el("button", { type: "button", class: "btn btn--ghost btn--sm", text: "Загрузить" });
    const saveBtn = el("button", { type: "button", class: "btn btn--primary btn--sm", text: "Сохранить" });
    const resetBtn = el("button", { type: "button", class: "btn btn--outline btn--sm", text: "Сбросить к сиду" });

    loadBtn.addEventListener("click", async () => {
      const res = await api.get(`/api/content/${key}`);
      if (res.ok) {
        textarea.value = JSON.stringify(res.data.value, null, 2);
        textarea.readOnly = false;
      } else {
        toast("Не удалось загрузить раздел");
      }
    });
    saveBtn.addEventListener("click", async () => {
      let parsed;
      try {
        parsed = JSON.parse(textarea.value);
      } catch {
        toast(`Раздел «${label}»: некорректный JSON`);
        return;
      }
      const putRes = await fetch(`/api/admin/content/${key}`, {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ value: parsed }),
      });
      toast(putRes.ok ? `Раздел «${label}» сохранён` : `Не удалось сохранить «${label}»`);
      if (putRes.ok) notifyContentUpdated();
    });
    resetBtn.addEventListener("click", async () => {
      const res = await api.post("/api/admin/content/reset");
      if (res.ok) {
        toast("Контент сброшен к исходному сиду");
        textarea.value = "";
        textarea.readOnly = true;
        notifyContentUpdated();
      }
    });

    wrap.append(
      el("div", { class: "admin-panel" }, [
        el("strong", { text: label }),
        textarea,
        el("div", { class: "admin-actions" }, [loadBtn, saveBtn, resetBtn]),
      ])
    );
  }
  return [wrap];
}

function render() {
  if (!overview) return renderLogin();
  const tabs = [
    ["overview", "Обзор"],
    ["orders", "Заявки"],
    ["reviews", "Отзывы"],
    ["users", "Пользователи"],
    ["content", "Контент"],
  ];
  const tabBar = el(
    "div",
    { class: "admin-tabs", role: "tablist" },
    tabs.map(([key, label]) =>
      el("button", {
        type: "button",
        class: `admin-tab ${key === activeTab ? "is-active" : ""}`,
        role: "tab",
        "aria-selected": String(key === activeTab),
        dataset: { tab: key },
        text: label,
      })
    )
  );
  tabBar.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-tab]");
    if (!btn) return;
    activeTab = btn.dataset.tab;
    render();
  });

  const body =
    activeTab === "overview"
      ? renderOverview()
      : activeTab === "orders"
      ? renderOrders()
      : activeTab === "reviews"
      ? renderReviews()
      : activeTab === "users"
      ? renderUsers()
      : renderContent();

  mountFragment(root, [tabBar, ...body.flat()]);
}

async function load() {
  const me = await api.get("/api/auth/me");
  if (!me.ok || !me.data?.user || me.data.user.role !== "admin") {
    overview = null;
    if (userLabel) userLabel.textContent = "";
    if (logoutBtn) logoutBtn.hidden = true;
    render();
    return;
  }
  if (userLabel) userLabel.textContent = `${me.data.user.name} · ${me.data.user.email}`;
  if (logoutBtn) logoutBtn.hidden = false;

  const res = await api.get("/api/admin/overview");
  if (!res.ok) {
    error = res.data?.error || "Не удалось загрузить данные";
    overview = null;
    render();
    return;
  }
  overview = res.data;
  render();
}

logoutBtn?.addEventListener("click", async () => {
  await api.post("/api/auth/logout");
  overview = null;
  render();
});

load();
