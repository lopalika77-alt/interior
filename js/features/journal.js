import { ARTICLES, ARTICLE_CATEGORIES } from "../data/articles.js";
import { el, icon, createImageWithFallback, mountFragment } from "../core/dom.js";

export function initJournal({ onOpenArticle }) {
  const tabsEl = document.getElementById("journal-categories");
  const searchInput = document.getElementById("journal-search");
  const searchClear = document.getElementById("journal-search-clear");
  const layoutEl = document.getElementById("journal-layout");
  const emptyEl = document.getElementById("journal-empty");
  if (!tabsEl || !layoutEl) return;

  let activeCategory = "Все";
  let query = "";

  const renderTabs = () => {
    mountFragment(
      tabsEl,
      ARTICLE_CATEGORIES.map((cat) =>
        el("button", {
          type: "button",
          class: `chip ${cat === activeCategory ? "is-active" : ""}`,
          dataset: { journalCat: cat },
          "aria-pressed": String(cat === activeCategory),
          text: cat,
        })
      )
    );
  };

  const renderArticles = () => {
    const q = query.trim().toLowerCase();
    const list = ARTICLES.filter((a) => {
      if (activeCategory !== "Все" && a.category !== activeCategory) return false;
      if (q) {
        const hay = `${a.title} ${a.excerpt} ${a.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (list.length === 0) {
      layoutEl.hidden = true;
      if (emptyEl) {
        emptyEl.hidden = false;
        const btn = el("button", { type: "button", class: "btn btn--outline", text: "Все статьи" });
        btn.addEventListener("click", () => {
          activeCategory = "Все";
          query = "";
          if (searchInput) searchInput.value = "";
          if (searchClear) searchClear.hidden = true;
          renderTabs();
          renderArticles();
        });
        mountFragment(emptyEl, [
          el("div", { class: "empty-state" }, [
            el("h3", { class: "empty-state__title", text: "Статьи не найдены" }),
            el("p", {
              class: "empty-state__text",
              text: "Попробуйте другую рубрику или очистите поисковый запрос.",
            }),
            btn,
          ]),
        ]);
      }
      return;
    }

    layoutEl.hidden = false;
    if (emptyEl) {
      emptyEl.hidden = true;
      emptyEl.replaceChildren();
    }

    const [lead, ...rest] = list;

    const leadCard = el("article", { class: "article-lead" }, [
      el(
        "button",
        {
          type: "button",
          class: "project-card__open article-lead__btn",
          dataset: { openArticle: lead.id },
          "aria-label": `Читать статью «${lead.title}»`,
        },
        [
          el("div", { class: "article-lead__media" }, [
            createImageWithFallback({
              src: lead.cover,
              alt: lead.title,
              width: 1200,
              height: 900,
              fallbackTitle: lead.title,
              fallbackMeta: lead.category,
            }),
          ]),
        ]
      ),
      el("div", { class: "article-meta" }, [
        el("span", { text: lead.category }),
        el("span", { text: lead.date }),
        el("span", { text: `${lead.readMinutes} мин чтения` }),
      ]),
      el("h3", { class: "article-lead__title" }, [
        el("button", {
          type: "button",
          class: "article-row__btn",
          dataset: { openArticle: lead.id },
          text: lead.title,
        }),
      ]),
      el("p", { class: "article-lead__excerpt", text: lead.excerpt }),
      el("div", {}, [
        el("button", {
          type: "button",
          class: "text-link",
          dataset: { openArticle: lead.id },
          text: "Читать статью",
        }),
      ]),
    ]);

    const sideNodes =
      rest.length > 0
        ? el(
            "div",
            { class: "article-list" },
            rest.map((article) =>
              el("article", { class: "article-row" }, [
                el("div", { class: "article-meta" }, [
                  el("span", { text: article.category }),
                  el("span", { text: `${article.readMinutes} мин` }),
                ]),
                el("h3", { class: "article-row__title" }, [
                  el("button", {
                    type: "button",
                    class: "article-row__btn",
                    dataset: { openArticle: article.id },
                    text: article.title,
                  }),
                ]),
                el("p", { class: "article-row__excerpt", text: article.excerpt }),
              ])
            )
          )
        : el("p", {
            class: "section-lead",
            text: "Показана единственная статья по вашему фильтру.",
          });

    mountFragment(layoutEl, [leadCard, sideNodes]);
  };

  tabsEl.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-journal-cat]");
    if (!btn) return;
    activeCategory = btn.dataset.journalCat;
    renderTabs();
    renderArticles();
  });

  let timer = null;
  searchInput?.addEventListener("input", () => {
    query = searchInput.value;
    if (searchClear) searchClear.hidden = !query;
    window.clearTimeout(timer);
    timer = window.setTimeout(renderArticles, 150);
  });

  searchClear?.addEventListener("click", () => {
    query = "";
    if (searchInput) {
      searchInput.value = "";
      searchInput.focus();
    }
    searchClear.hidden = true;
    renderArticles();
  });

  layoutEl.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-open-article]");
    if (btn) onOpenArticle(btn.dataset.openArticle, btn);
  });

  renderTabs();
  renderArticles();

  return {
    refresh() {
      if (!ARTICLE_CATEGORIES.includes(activeCategory)) activeCategory = "Все";
      renderTabs();
      renderArticles();
    },
  };
}
