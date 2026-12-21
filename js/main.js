import { createStore } from "./core/store.js";
import { readStorage, writeStorage } from "./core/storage.js";
import { favoritesApi, ordersApi, authApi, api } from "./core/api.js";
import { applyServerContent } from "./data/hydrate.js";
import { parseHash, buildFilterHash, replaceHash, pushHash, scrollToSection } from "./core/router.js";
import { showToast } from "./core/toast.js";
import { closeOverlay } from "./core/overlay.js";
import { projectById, styleById, designerById } from "./data/indexes.js";
import { initHeader } from "./features/header.js";
import { initProjects, DEFAULT_FILTERS } from "./features/projects.js";
import { initStyles } from "./features/styles.js";
import { initProcess } from "./features/process.js";
import { initDesigners } from "./features/designers.js";
import { initJournal } from "./features/journal.js";
import { initReviews } from "./features/reviews.js";
import { initFaq } from "./features/faq.js";
import { initOrderForm } from "./features/order-form.js";
import { initDrawer } from "./features/drawer.js";
import { initAssistant } from "./features/assistant.js";
import { initQuickFinder } from "./features/quick-finder.js";
import { initMotion } from "./features/motion.js";
import { initAccount } from "./features/account.js";

let initialized = false;
let detailModalModulePromise = null;

function loadDetailModal() {
  if (!detailModalModulePromise) {
    detailModalModulePromise = import("./features/detail-modal.js");
  }
  return detailModalModulePromise;
}

function loadInitialFavorites() {
  const saved = readStorage("favorites", 1, []);
  if (!Array.isArray(saved)) return new Set();
  return new Set(saved.filter((id) => typeof id === "string" && projectById.has(id)));
}

function loadInitialOrders() {
  const saved = readStorage("orders", 1, []);
  return Array.isArray(saved) ? saved : [];
}

function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((resolve) => setTimeout(() => resolve(null), ms)),
  ]);
}

async function fetchServerContent() {
  const res = await withTimeout(api.get("/api/content/bootstrap"), 2500);
  if (res && res.ok && res.data) return res.data;
  return null;
}

async function initApp() {
  if (initialized) return;
  initialized = true;

  // Pull editable content from the server before rendering; static modules are the fallback.
  try {
    const bootstrap = await fetchServerContent();
    if (bootstrap) applyServerContent(bootstrap);
  } catch {
    // ignore: keep static content
  }

  const store = createStore({
    filters: { ...DEFAULT_FILTERS },
    favorites: loadInitialFavorites(),
    orders: loadInitialOrders(),
  });

  const toggleFavorite = async (projectId) => {
    const project = projectById.get(projectId);
    if (!project) return;
    const next = new Set(store.getState().favorites);
    const wasFav = next.has(projectId);
    let message = "";
    if (wasFav) {
      next.delete(projectId);
      message = `«${project.title}» убран из избранного`;
    } else {
      next.add(projectId);
      message = `«${project.title}» добавлен в избранное`;
    }
    writeStorage("favorites", 1, Array.from(next));
    store.setState({ favorites: next });

    const res = await favoritesApi.toggle(projectId);
    if (res.status === 401) {
      showToast("Войдите в аккаунт, чтобы избранное сохранялось на сервере");
    } else if (res.offline) {
      showToast(`${message} (локально)`);
    } else {
      showToast(message);
    }
  };

  // Hydrate state from the server when available.
  const hydrateFromServer = async () => {
    const [favRes, ordersRes] = await Promise.all([favoritesApi.list(), ordersApi.list()]);
    if (favRes.ok && Array.isArray(favRes.data?.favorites)) {
      const serverFavs = new Set(
        favRes.data.favorites.filter((id) => typeof id === "string" && projectById.has(id))
      );
      const localFavs = store.getState().favorites;
      // Merge local favorites into the account on first sign-in.
      for (const id of localFavs) {
        if (!serverFavs.has(id)) {
          await favoritesApi.toggle(id);
          serverFavs.add(id);
        }
      }
      writeStorage("favorites", 1, Array.from(serverFavs));
      store.setState({ favorites: serverFavs });
    }
    if (ordersRes.ok && Array.isArray(ordersRes.data?.orders)) {
      const localOrders = store.getState().orders || [];
      const serverOrders = ordersRes.data.orders.map((o) => ({
        ...o,
        status: o.status === "new" ? "Новая" : o.status,
        styleName: o.styleId,
        designerName: o.designerId,
        createdAt: o.createdAt ? new Date(o.createdAt).toLocaleDateString("ru-RU") : "",
      }));
      if (serverOrders.length > 0 || localOrders.length === 0) {
        store.setState({ orders: serverOrders });
      }
    }
    authApi.me().then((me) => {
      if (me.ok && me.data?.user) {
        document.documentElement.dataset.auth = "in";
        document.dispatchEvent(new CustomEvent("vs:auth", { detail: { user: me.data.user } }));
      } else {
        document.documentElement.dataset.auth = "out";
      }
    });
  };

  let lastRouteBeforeOverlay = "#top";

  const openProject = async (projectId, trigger = null, fromHash = false) => {
    if (!projectById.has(projectId)) {
      showToast("Проект не найден");
      replaceHash("#projects");
      return;
    }
    if (!fromHash) {
      if (!window.location.hash.startsWith("#project/") && !window.location.hash.startsWith("#article/")) {
        lastRouteBeforeOverlay = window.location.hash || "#projects";
      }
      pushHash(`#project/${projectId}`);
    }
    const { openProjectModal } = await loadDetailModal();
    openProjectModal(projectId, store, {
      trigger,
      onToggleFavorite: toggleFavorite,
      onSwitchProject: (nextId) => openProject(nextId, null, false),
      onDiscussProject: (project) => {
        const styleName = styleById.get(project.styleId)?.name || "";
        orderApi.prefill({
          service: "full",
          objectType: project.type,
          area: project.area,
          styleId: project.styleId,
          designerId: project.__designerId || project.designerIds?.[0] || "",
          refProjectId: project.id,
          comment: `Понравился проект «${project.title}» (${project.area} м²${styleName ? `, ${styleName}` : ""}). Хочется обсудить похожую задачу.`,
          source: project.__source || `проект «${project.title}»`,
          targetStep: 1,
        });
        replaceHash("#order");
        scrollToSection("order");
      },
      onClose: (reason) => {
        if (reason === "dismiss") {
          replaceHash(lastRouteBeforeOverlay);
        }
      },
    });
  };

  const openArticle = async (articleId, trigger = null, fromHash = false) => {
    if (!fromHash) {
      if (!window.location.hash.startsWith("#project/") && !window.location.hash.startsWith("#article/")) {
        lastRouteBeforeOverlay = window.location.hash || "#journal";
      }
      pushHash(`#article/${articleId}`);
    }
    const { openArticleModal } = await loadDetailModal();
    openArticleModal(articleId, {
      trigger,
      onOpenProject: (projectId) => openProject(projectId, null, false),
      onDiscuss: (article) => {
        orderApi.prefill({
          comment: `Прочитал статью «${article.title}» — хочу обсудить мой объект.`,
          source: `журнал «${article.title}»`,
          targetStep: 1,
        });
        replaceHash("#order");
        scrollToSection("order");
      },
      onClose: (reason) => {
        if (reason === "dismiss") {
          replaceHash(lastRouteBeforeOverlay);
        }
      },
    });
  };

  // Init modules
  initHeader(store);

  initAccount({
    onAuthChange: (user) => {
      if (user) hydrateFromServer().catch(() => {});
    },
  });

  const projectsApi = initProjects(store, {
    onToggleFavorite: toggleFavorite,
    onOpenProject: (id, trigger) => openProject(id, trigger, false),
  });

  const quickFinderApi = initQuickFinder({
    onFind: ({ type, style }) => {
      const nextFilters = { ...DEFAULT_FILTERS, type, style };
      projectsApi?.updateFilters(nextFilters);
      scrollToSection("projects");
    },
  });

  const faqApi = initFaq();

  const orderApi = initOrderForm(store, {
    onOpenRequests: () => drawerApi.open("requests"),
  });

  const drawerApi = initDrawer(store, {
    onOpenProject: (id) => openProject(id, null, false),
    onTransferFavorites: (titles) => {
      orderApi.prefill({
        comment: `Выбраны ориентиры из избранного: ${titles.join(", ")}.`,
        source: `избранное (${titles.length})`,
        targetStep: 1,
      });
      replaceHash("#order");
      scrollToSection("order");
      showToast("Избранные проекты перенесены в заявку");
    },
    onRepeatOrder: (order) => {
      if (order.rawDraft) {
        orderApi.prefill({
          ...order.rawDraft,
          source: `повтор заявки ${order.id}`,
          targetStep: 1,
        });
      }
      replaceHash("#order");
      scrollToSection("order");
      showToast(`Данные заявки ${order.id} подставлены в форму`);
    },
    onJumpToProjects: () => {
      replaceHash("#projects");
      scrollToSection("projects");
    },
    onJumpToOrder: () => {
      replaceHash("#order");
      scrollToSection("order");
    },
    onClose: (reason) => {
      if (reason === "dismiss" && window.location.hash.startsWith("#drawer/")) {
        replaceHash(lastRouteBeforeOverlay);
      }
    },
  });

  const stylesApi = initStyles({
    onShowStyleProjects: (styleId) => {
      const nextFilters = { ...DEFAULT_FILTERS, style: styleId };
      store.setState({ filters: nextFilters });
      replaceHash(buildFilterHash(nextFilters));
      scrollToSection("projects");
    },
    onOrderWithStyle: (styleId) => {
      const style = styleById.get(styleId);
      orderApi.prefill({
        styleId,
        source: style ? `стиль «${style.name}»` : "каталог стилей",
        targetStep: 2,
      });
      replaceHash("#order");
      scrollToSection("order");
    },
  });

  const processApi = initProcess();

  const designersApi = initDesigners({
    onOpenProject: (id, trigger) => openProject(id, trigger, false),
    onBookDesigner: (designerId) => {
      const designer = designerById.get(designerId);
      orderApi.prefill({
        designerId,
        styleId: designer?.defaultStyle || "unsure",
        source: designer ? `дизайнер ${designer.name}` : "команда ателье",
        targetStep: 2,
      });
      replaceHash("#order");
      scrollToSection("order");
      if (designer) showToast(`Выбран дизайнер: ${designer.name}`);
    },
  });

  const journalApi = initJournal({
    onOpenArticle: (id, trigger) => openArticle(id, trigger, false),
  });

  const reviewsApi = initReviews({
    onOpenProject: (id, trigger) => openProject(id, trigger, false),
  });

  initMotion();

  const assistantApi = initAssistant({
    onAction: (act, ctx) => {
      if (act.type === "scroll" && act.target) {
        scrollToSection(act.target);
      } else if (act.type === "filter-style") {
        const nextFilters = { ...DEFAULT_FILTERS, style: act.styleId || "all" };
        store.setState({ filters: nextFilters });
        replaceHash(buildFilterHash(nextFilters));
        scrollToSection("projects");
      } else if (act.type === "filter-type") {
        const nextFilters = { ...DEFAULT_FILTERS, type: act.projectType || "all" };
        store.setState({ filters: nextFilters });
        replaceHash(buildFilterHash(nextFilters));
        scrollToSection("projects");
      } else if (act.type === "filter-area") {
        const nextFilters = { ...DEFAULT_FILTERS, area: act.area || "all" };
        store.setState({ filters: nextFilters });
        replaceHash(buildFilterHash(nextFilters));
        scrollToSection("projects");
      } else if (act.type === "open-project" && act.projectId) {
        openProject(act.projectId, null, false);
      } else if (act.type === "open-faq" && act.category) {
        faqApi?.openCategory(act.category);
        scrollToSection("faq");
      } else if (act.type === "jump-order") {
        orderApi.prefill({
          ...ctx,
          service: act.service || undefined,
          designerId: act.designerId !== undefined ? act.designerId : ctx.designerId,
          objectType: act.objectType || ctx.objectType,
          source: "консультант ателье",
          targetStep: act.designerId ? 2 : 1,
        });
        replaceHash("#order");
        scrollToSection("order");
      }
    },
    onTransferContext: (payload) => {
      orderApi.prefill({ ...payload, targetStep: 1 });
      replaceHash("#order");
      scrollToSection("order");
      showToast("Контекст диалога перенесён в заявку");
    },
  });

  // Delegated global triggers (header drawer button, hero caption, assistant link)
  document.addEventListener("click", (event) => {
    const drawerBtn = event.target.closest("[data-open-drawer]");
    if (drawerBtn) {
      lastRouteBeforeOverlay = window.location.hash || "#top";
      const tab = drawerBtn.dataset.openDrawer || "favorites";
      pushHash(`#drawer/${tab}`);
      drawerApi.open(tab, drawerBtn);
      return;
    }

    const heroProjectBtn = event.target.closest("[data-hero-open-project]");
    if (heroProjectBtn) {
      openProject(heroProjectBtn.dataset.heroOpenProject, heroProjectBtn, false);
      return;
    }

    const openAssistantBtn = event.target.closest("[data-open-assistant]");
    if (openAssistantBtn) {
      assistantApi.open(openAssistantBtn);
    }
  });

  // Hero image error fallback
  const heroImg = document.getElementById("hero-image");
  if (heroImg) {
    heroImg.addEventListener(
      "error",
      () => {
        heroImg.style.display = "none";
      },
      { once: true }
    );
  }

  // Handle initial & subsequent hash routes
  const applyRoute = () => {
    const route = parseHash(window.location.hash);
    if (route.kind === "detail" && route.type === "project") {
      openProject(route.id, null, true);
    } else if (route.kind === "detail" && route.type === "article") {
      openArticle(route.id, null, true);
    } else if (route.kind === "drawer") {
      drawerApi.open(route.tab);
    } else if (route.kind === "assistant") {
      assistantApi.open();
    } else if (route.kind === "filter") {
      closeOverlay("replaced");
      projectsApi?.updateFilters(route.filters, false);
      scrollToSection("projects");
    } else if (route.kind === "order") {
      closeOverlay("replaced");
      orderApi.prefill({
        designerId: route.designerId || undefined,
        styleId: route.styleId || undefined,
        service: route.service || undefined,
        source: "ссылка с параметрами",
        targetStep: route.designerId ? 2 : 1,
      });
      scrollToSection("order");
    } else if (route.kind === "not-found") {
      showToast(route.type === "project" ? "Проект не найден" : "Статья не найдена");
      replaceHash(route.type === "project" ? "#projects" : "#journal");
    }
  };

  // ---- Live content refresh ----
  const refreshers = [
    projectsApi,
    quickFinderApi,
    stylesApi,
    processApi,
    designersApi,
    journalApi,
    reviewsApi,
    faqApi,
    assistantApi,
  ].filter((api) => api && typeof api.refresh === "function");

  const refreshAll = async () => {
    try {
      const bootstrap = await fetchServerContent();
      if (bootstrap) applyServerContent(bootstrap);
      for (const r of refreshers) r.refresh();
      if (window.location.hash) applyRoute();
      showToast("Контент обновлён");
    } catch {
      // ignore
    }
  };

  window.addEventListener("vs:content-updated", refreshAll);
  if ("BroadcastChannel" in window) {
    try {
      const channel = new BroadcastChannel("vs-content");
      channel.onmessage = () => refreshAll();
    } catch {
      // ignore
    }
  }
  window.addEventListener("storage", (event) => {
    if (event.key === "vs:content-rev") refreshAll();
  });

  window.addEventListener("hashchange", applyRoute);
  if (window.location.hash) applyRoute();

  hydrateFromServer().catch(() => {});

  // Subtle idle prefetch of modal module
  const idle = window.requestIdleCallback || ((cb) => window.setTimeout(cb, 1500));
  idle(() => {
    loadDetailModal().catch(() => {});
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => { initApp(); }, { once: true });
} else {
  initApp();
}
