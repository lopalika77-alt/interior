import { projectById, styleById } from "../data/indexes.js";
import { el, icon, createImageWithFallback, mountFragment } from "../core/dom.js";
import { openOverlay, closeOverlay } from "../core/overlay.js";
import { writeStorage } from "../core/storage.js";
import { showToast } from "../core/toast.js";

export function initDrawer(store, { onOpenProject, onTransferFavorites, onRepeatOrder, onJumpToProjects, onJumpToOrder, onClose }) {
  const drawer = document.getElementById("saved-drawer");
  if (!drawer) return { open() {} };

  let activeTab = "favorites";
  let confirmClearFavs = false;
  let confirmDeleteOrderId = null;
  const expandedOrders = new Set();

  const renderFavorites = () => {
    const ids = Array.from(store.getState().favorites);
    if (ids.length === 0) {
      const goBtn = el("button", { type: "button", class: "btn btn--outline", text: "Перейти к проектам" });
      goBtn.addEventListener("click", () => {
        closeOverlay("navigate");
        onJumpToProjects();
      });
      return [
        el("div", { class: "empty-state" }, [
          el("h3", { class: "empty-state__title", text: "Избранное пока пусто" }),
          el("p", {
            class: "empty-state__text",
            text: "Отметьте понравившиеся проекты в каталоге — они помогут точнее обсудить вкус и задачу на консультации.",
          }),
          goBtn,
        ]),
      ];
    }

    const items = ids
      .map((id) => projectById.get(id))
      .filter(Boolean)
      .map((project) => {
        const style = styleById.get(project.styleId);
        return el("div", { class: "saved-item" }, [
          createImageWithFallback({
            src: project.cover,
            alt: project.coverAlt,
            className: "saved-item__thumb",
            width: 152,
            height: 114,
            fallbackTitle: project.title,
            fallbackMeta: "",
          }),
          el("div", {}, [
            el("h3", { class: "saved-item__title", text: project.title }),
            el("p", {
              class: "saved-item__meta",
              text: `${project.typeLabel}, ${project.area} м², ${style ? style.name : ""}`,
            }),
          ]),
          el("div", { class: "saved-item__actions" }, [
            el("button", {
              type: "button",
              class: "text-link",
              dataset: { openProject: project.id },
              text: "Открыть",
            }),
            el("button", {
              type: "button",
              class: "btn btn--ghost btn--sm",
              dataset: { removeFav: project.id },
              text: "Убрать",
            }),
          ]),
        ]);
      });

    return [el("div", { class: "saved-list" }, items)];
  };

  const renderRequests = () => {
    const orders = store.getState().orders;
    if (orders.length === 0) {
      const goBtn = el("button", { type: "button", class: "btn btn--outline", text: "Заполнить заявку" });
      goBtn.addEventListener("click", () => {
        closeOverlay("navigate");
        onJumpToOrder();
      });
      return [
        el("div", { class: "empty-state" }, [
          el("h3", { class: "empty-state__title", text: "Заявок пока нет" }),
          el("p", {
            class: "empty-state__text",
            text: "Оставьте контакты через анкету из трёх шагов — здесь появится локальная карточка заявки.",
          }),
          goBtn,
        ]),
      ];
    }

    return [
      el(
        "div",
        {},
        orders.map((order) => {
          const isExpanded = expandedOrders.has(order.id);
          const isConfirming = confirmDeleteOrderId === order.id;

          return el("article", { class: "order-record" }, [
            el("div", { class: "order-record__top" }, [
              el("span", { class: "order-record__id", text: order.id }),
              el("span", { class: "status-tag status-tag--success", text: order.status }),
            ]),
            el("p", {
              class: "order-record__summary",
              text: `${order.service} · ${order.objectType}, ${order.area} м² · ${order.date}, ${order.slot}`,
            }),
            isExpanded
              ? el("div", { class: "order-record__details" }, [
                  el("div", { text: `Создана: ${order.createdAt}` }),
                  el("div", { text: `Стиль: ${order.styleName}` }),
                  el("div", { text: `Дизайнер: ${order.designerName}` }),
                  el("div", { text: `Формат: ${order.format}` }),
                  el("div", { text: `Контакт: ${order.name}, ${order.phone} (${order.contactMethod})` }),
                  order.comment ? el("div", { text: `Комментарий: ${order.comment}` }) : null,
                ])
              : null,
            isConfirming
              ? el("div", { class: "confirm-bar" }, [
                  el("span", { text: "Удалить эту заявку?" }),
                  el("div", { class: "filter-group" }, [
                    el("button", {
                      type: "button",
                      class: "btn btn--danger btn--sm",
                      dataset: { confirmDelOrder: order.id },
                      text: "Удалить",
                    }),
                    el("button", {
                      type: "button",
                      class: "btn btn--ghost btn--sm",
                      dataset: { cancelDelOrder: "true" },
                      text: "Отмена",
                    }),
                  ]),
                ])
              : el("div", { class: "order-record__actions" }, [
                  el("button", {
                    type: "button",
                    class: "text-link",
                    dataset: { toggleOrderDetails: order.id },
                    text: isExpanded ? "Скрыть детали" : "Подробнее",
                  }),
                  el("button", {
                    type: "button",
                    class: "btn btn--outline btn--sm",
                    dataset: { repeatOrder: order.id },
                    text: "Повторить",
                  }),
                  el("button", {
                    type: "button",
                    class: "btn btn--ghost btn--sm",
                    dataset: { askDelOrder: order.id },
                    "aria-label": `Удалить заявку ${order.id}`,
                    text: "Удалить",
                  }),
                ]),
          ]);
        })
      ),
    ];
  };

  const renderFooter = () => {
    const state = store.getState();
    if (activeTab === "favorites" && state.favorites.size > 0) {
      const transferBtn = el("button", {
        type: "button",
        class: "btn btn--primary btn--block",
        text: "Перенести в заявку",
      });
      transferBtn.addEventListener("click", () => {
        const titles = Array.from(state.favorites)
          .map((id) => projectById.get(id)?.title)
          .filter(Boolean);
        closeOverlay("navigate");
        onTransferFavorites(titles);
      });

      if (confirmClearFavs) {
        return el("div", { class: "drawer__footer" }, [
          el("div", { class: "confirm-bar" }, [
            el("span", { text: "Очистить весь список избранного?" }),
            el("div", { class: "filter-group" }, [
              el("button", {
                type: "button",
                class: "btn btn--danger btn--sm",
                dataset: { confirmClearFavs: "true" },
                text: "Очистить",
              }),
              el("button", {
                type: "button",
                class: "btn btn--ghost btn--sm",
                dataset: { cancelClearFavs: "true" },
                text: "Отмена",
              }),
            ]),
          ]),
        ]);
      }

      return el("div", { class: "drawer__footer" }, [
        transferBtn,
        el("button", {
          type: "button",
          class: "btn btn--ghost btn--block",
          dataset: { askClearFavs: "true" },
          text: "Очистить список",
        }),
      ]);
    }

    return el("div", { class: "drawer__footer" }, [
      el("p", {
        class: "drawer__note",
        text: "Избранное и заявки синхронизируются с личным кабинетом. Войдите в аккаунт, чтобы видеть их на любом устройстве.",
      }),
    ]);
  };

  const render = () => {
    const state = store.getState();
    const closeBtn = el("button", { type: "button", class: "icon-btn", "aria-label": "Закрыть панель" }, [icon("close")]);
    closeBtn.addEventListener("click", () => closeOverlay());

    const tabs = el("div", { class: "drawer__tabs", role: "tablist", "aria-label": "Сохранённые элементы" }, [
      el("button", {
        type: "button",
        role: "tab",
        id: "tab-favorites",
        class: "drawer__tab",
        dataset: { drawerTab: "favorites" },
        "aria-selected": String(activeTab === "favorites"),
        "aria-controls": "drawer-panel",
        tabindex: activeTab === "favorites" ? "0" : "-1",
        text: `Избранное (${state.favorites.size})`,
      }),
      el("button", {
        type: "button",
        role: "tab",
        id: "tab-requests",
        class: "drawer__tab",
        dataset: { drawerTab: "requests" },
        "aria-selected": String(activeTab === "requests"),
        "aria-controls": "drawer-panel",
        tabindex: activeTab === "requests" ? "0" : "-1",
        text: `Заявки (${state.orders.length})`,
      }),
    ]);

    const body = el(
      "div",
      {
        class: "drawer__body",
        id: "drawer-panel",
        role: "tabpanel",
        "aria-labelledby": activeTab === "favorites" ? "tab-favorites" : "tab-requests",
      },
      activeTab === "favorites" ? renderFavorites() : renderRequests()
    );

    mountFragment(drawer, [
      el("div", { class: "drawer__header" }, [tabs, closeBtn]),
      body,
      renderFooter(),
    ]);
  };

  drawer.addEventListener("click", (event) => {
    const tabBtn = event.target.closest("[data-drawer-tab]");
    if (tabBtn) {
      activeTab = tabBtn.dataset.drawerTab;
      confirmClearFavs = false;
      confirmDeleteOrderId = null;
      render();
      return;
    }

    const openBtn = event.target.closest("[data-open-project]");
    if (openBtn) {
      onOpenProject(openBtn.dataset.openProject);
      return;
    }

    const remFav = event.target.closest("[data-remove-fav]");
    if (remFav) {
      const next = new Set(store.getState().favorites);
      next.delete(remFav.dataset.removeFav);
      writeStorage("favorites", 1, Array.from(next));
      store.setState({ favorites: next });
      showToast("Удалено из избранного");
      return;
    }

    if (event.target.closest("[data-ask-clear-favs]")) {
      confirmClearFavs = true;
      render();
      return;
    }
    if (event.target.closest("[data-cancel-clear-favs]")) {
      confirmClearFavs = false;
      render();
      return;
    }
    if (event.target.closest("[data-confirm-clear-favs]")) {
      confirmClearFavs = false;
      writeStorage("favorites", 1, []);
      store.setState({ favorites: new Set() });
      showToast("Избранное очищено");
      return;
    }

    const toggleOrd = event.target.closest("[data-toggle-order-details]");
    if (toggleOrd) {
      const id = toggleOrd.dataset.toggleOrderDetails;
      if (expandedOrders.has(id)) expandedOrders.delete(id);
      else expandedOrders.add(id);
      render();
      return;
    }

    const repeatOrd = event.target.closest("[data-repeat-order]");
    if (repeatOrd) {
      const ord = store.getState().orders.find((o) => o.id === repeatOrd.dataset.repeatOrder);
      if (ord) {
        closeOverlay("navigate");
        onRepeatOrder(ord);
      }
      return;
    }

    const askDel = event.target.closest("[data-ask-del-order]");
    if (askDel) {
      confirmDeleteOrderId = askDel.dataset.askDelOrder;
      render();
      return;
    }
    if (event.target.closest("[data-cancel-del-order]")) {
      confirmDeleteOrderId = null;
      render();
      return;
    }
    const confDel = event.target.closest("[data-confirm-del-order]");
    if (confDel) {
      const id = confDel.dataset.confirmDelOrder;
      const next = store.getState().orders.filter((o) => o.id !== id);
      writeStorage("orders", 1, next);
      store.setState({ orders: next });
      confirmDeleteOrderId = null;
      showToast(`Заявка ${id} удалена`);
    }
  });

  drawer.addEventListener("keydown", (event) => {
    if (!event.target.classList.contains("drawer__tab")) return;
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      activeTab = activeTab === "favorites" ? "requests" : "favorites";
      render();
      drawer.querySelector(`#tab-${activeTab}`)?.focus();
    }
  });

  store.subscribe(["favorites", "orders"], () => {
    if (!drawer.hidden) render();
  });

  return {
    open(tab = "favorites", trigger = null) {
      activeTab = tab === "requests" ? "requests" : "favorites";
      confirmClearFavs = false;
      confirmDeleteOrderId = null;
      render();
      openOverlay(drawer, { trigger, onClose });
    },
  };
}
