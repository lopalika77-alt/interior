import { PROJECTS, PROJECT_TYPES, AREA_RANGES, BUDGET_RANGES } from "../data/projects.js";
import { STYLES } from "../data/styles.js";
import { CITY_OPTIONS, styleById } from "../data/indexes.js";
import { el, icon, createImageWithFallback, mountFragment, pluralize } from "../core/dom.js";
import { buildFilterHash, replaceHash } from "../core/router.js";

export const DEFAULT_FILTERS = Object.freeze({
  style: "all",
  type: "all",
  area: "all",
  budget: "all",
  city: "Все города",
  query: "",
  sort: "default",
});

const SORT_LABELS = Object.freeze({
  default: "Редакционный порядок",
  "area-asc": "Площадь: по возрастанию",
  "area-desc": "Площадь: по убыванию",
  "budget-asc": "Бюджет: сначала ниже",
  "year-desc": "Сначала новые",
});

const areaRangeById = new Map(AREA_RANGES.map((r) => [r.id, r]));
const budgetRangeById = new Map(BUDGET_RANGES.map((r) => [r.id, r]));
const typeLabelById = new Map(PROJECT_TYPES.map((t) => [t.id, t.label]));

function isDefaultFilters(filters) {
  return (
    filters.style === "all" &&
    filters.type === "all" &&
    filters.area === "all" &&
    filters.budget === "all" &&
    filters.city === "Все города" &&
    !filters.query.trim() &&
    filters.sort === "default"
  );
}

function selectFilteredProjects(filters) {
  const q = filters.query.trim().toLowerCase();
  const areaRange = areaRangeById.get(filters.area);
  const budgetRange = budgetRangeById.get(filters.budget);

  const matched = [];
  for (const project of PROJECTS) {
    if (filters.style !== "all" && project.styleId !== filters.style) continue;
    if (filters.type !== "all" && project.type !== filters.type) continue;
    if (filters.city !== "Все города" && project.city !== filters.city) continue;
    if (areaRange && areaRange.id !== "all" && (project.area < areaRange.min || project.area > areaRange.max)) continue;
    if (budgetRange && budgetRange.id !== "all" && (project.budgetMin < budgetRange.min || project.budgetMin > budgetRange.max)) continue;

    if (q) {
      const styleName = styleById.get(project.styleId)?.name || "";
      const haystack = `${project.title} ${project.city} ${project.typeLabel} ${styleName} ${project.summary} ${project.materials.join(" ")}`.toLowerCase();
      if (!haystack.includes(q)) continue;
    }

    matched.push(project);
  }

  switch (filters.sort) {
    case "area-asc":
      return matched.sort((a, b) => a.area - b.area);
    case "area-desc":
      return matched.sort((a, b) => b.area - a.area);
    case "budget-asc":
      return matched.sort((a, b) => a.budgetMin - b.budgetMin);
    case "year-desc":
      return matched.sort((a, b) => b.year - a.year || b.area - a.area);
    default:
      return matched;
  }
}

export function initProjects(store, { onToggleFavorite, onOpenProject }) {
  const styleBar = document.getElementById("project-style-filters");
  const searchInput = document.getElementById("project-search");
  const searchClear = document.getElementById("project-search-clear");
  const typeSelect = document.getElementById("project-type-filter");
  const areaSelect = document.getElementById("project-area-filter");
  const budgetSelect = document.getElementById("project-budget-filter");
  const citySelect = document.getElementById("project-city-filter");
  const sortSelect = document.getElementById("project-sort");
  const countEl = document.getElementById("project-count");
  const activeChipsEl = document.getElementById("active-filter-chips");
  const gridEl = document.getElementById("project-grid");
  const emptyEl = document.getElementById("project-empty");

  if (!gridEl || !styleBar) return;

  // Build style filter chips (rebuilt on refresh)
  const buildStyleChips = () => {
    mountFragment(styleBar, [
      el("button", {
        type: "button",
        class: "chip is-active",
        dataset: { filterStyle: "all" },
        "aria-pressed": "true",
        text: "Все стили",
      }),
      ...STYLES.map((style) =>
        el("button", {
          type: "button",
          class: "chip",
          dataset: { filterStyle: style.id },
          "aria-pressed": "false",
          text: style.name,
        })
      ),
    ]);
  };
  buildStyleChips();

  // Build select options
  const fillSelect = (select, options) => {
    if (!select) return;
    mountFragment(
      select,
      options.map((opt) => el("option", { value: opt.value, text: opt.label }))
    );
  };

  fillSelect(typeSelect, PROJECT_TYPES.map((t) => ({ value: t.id, label: t.label })));
  fillSelect(areaSelect, AREA_RANGES.map((a) => ({ value: a.id, label: a.label })));
  fillSelect(budgetSelect, BUDGET_RANGES.map((b) => ({ value: b.id, label: b.label })));
  fillSelect(citySelect, CITY_OPTIONS.map((c) => ({ value: c, label: c })));
  fillSelect(sortSelect, Object.entries(SORT_LABELS).map(([value, label]) => ({ value, label })));

  const updateFilters = (patch, syncHash = true) => {
    const next = { ...store.getState().filters, ...patch };
    store.setState({ filters: next });
    if (syncHash) {
      replaceHash(buildFilterHash(next));
    }
  };

  // Controls events
  styleBar.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-filter-style]");
    if (!btn) return;
    updateFilters({ style: btn.dataset.filterStyle });
  });

  let searchTimer = null;
  searchInput?.addEventListener("input", () => {
    const value = searchInput.value;
    if (searchClear) searchClear.hidden = value.length === 0;
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => {
      updateFilters({ query: value });
    }, 150);
  });

  searchClear?.addEventListener("click", () => {
    if (searchInput) {
      searchInput.value = "";
      searchInput.focus();
    }
    searchClear.hidden = true;
    updateFilters({ query: "" });
  });

  typeSelect?.addEventListener("change", () => updateFilters({ type: typeSelect.value }));
  areaSelect?.addEventListener("change", () => updateFilters({ area: areaSelect.value }));
  budgetSelect?.addEventListener("change", () => updateFilters({ budget: budgetSelect.value }));
  citySelect?.addEventListener("change", () => updateFilters({ city: citySelect.value }));
  sortSelect?.addEventListener("change", () => updateFilters({ sort: sortSelect.value }));

  // Active chips removal
  activeChipsEl?.addEventListener("click", (event) => {
    const resetAll = event.target.closest("[data-reset-all]");
    if (resetAll) {
      updateFilters({ ...DEFAULT_FILTERS });
      return;
    }
    const chip = event.target.closest("[data-clear-key]");
    if (!chip) return;
    const key = chip.dataset.clearKey;
    updateFilters({ [key]: DEFAULT_FILTERS[key] });
  });

  // Delegated card actions
  gridEl.addEventListener("click", (event) => {
    const favBtn = event.target.closest("[data-fav-project]");
    if (favBtn) {
      event.stopPropagation();
      onToggleFavorite(favBtn.dataset.favProject);
      return;
    }
    const openBtn = event.target.closest("[data-open-project]");
    if (openBtn) {
      onOpenProject(openBtn.dataset.openProject, openBtn);
    }
  });

  function renderChips(filters) {
    if (!activeChipsEl) return;
    const chips = [];
    if (filters.style !== "all") {
      chips.push(["style", `Стиль: ${styleById.get(filters.style)?.name || filters.style}`]);
    }
    if (filters.type !== "all") {
      chips.push(["type", `Тип: ${typeLabelById.get(filters.type) || filters.type}`]);
    }
    if (filters.area !== "all") {
      chips.push(["area", areaRangeById.get(filters.area)?.label || filters.area]);
    }
    if (filters.budget !== "all") {
      chips.push(["budget", budgetRangeById.get(filters.budget)?.label || filters.budget]);
    }
    if (filters.city !== "Все города") {
      chips.push(["city", filters.city]);
    }
    if (filters.query.trim()) {
      chips.push(["query", `Поиск: «${filters.query.trim()}»`]);
    }
    if (filters.sort !== "default") {
      chips.push(["sort", SORT_LABELS[filters.sort] || filters.sort]);
    }

    if (chips.length === 0) {
      activeChipsEl.replaceChildren();
      return;
    }

    const nodes = chips.map(([key, label]) =>
      el(
        "button",
        {
          type: "button",
          class: "chip chip--active-filter",
          dataset: { clearKey: key },
          "aria-label": `Убрать фильтр: ${label}`,
        },
        [label, icon("close", "icon--sm")]
      )
    );
    nodes.push(
      el("button", {
        type: "button",
        class: "btn btn--ghost btn--sm",
        dataset: { resetAll: "true" },
        text: "Сбросить всё",
      })
    );
    mountFragment(activeChipsEl, nodes);
  }

  function renderEmpty(filters) {
    if (!emptyEl) return;
    const queryNote = filters.query.trim() ? ` по запросу «${filters.query.trim()}»` : "";
    const resetBtn = el("button", {
      type: "button",
      class: "btn btn--outline",
      text: "Показать все проекты",
    });
    resetBtn.addEventListener("click", () => updateFilters({ ...DEFAULT_FILTERS }));

    mountFragment(emptyEl, [
      el("div", { class: "empty-state" }, [
        el("h3", { class: "empty-state__title", text: "Проекты не найдены" }),
        el("p", {
          class: "empty-state__text",
          text: `Подходящих проектов${queryNote} с текущими фильтрами пока нет. Уберите один из фильтров или откройте весь каталог.`,
        }),
        resetBtn,
      ]),
    ]);
  }

  function render(state) {
    const { filters, favorites } = state;

    // Keep controls in sync (for hash / style-section jumps)
    for (const btn of styleBar.querySelectorAll("[data-filter-style]")) {
      const active = btn.dataset.filterStyle === filters.style;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    }
    if (searchInput && document.activeElement !== searchInput) searchInput.value = filters.query;
    if (searchClear) searchClear.hidden = !filters.query;
    if (typeSelect) typeSelect.value = filters.type;
    if (areaSelect) areaSelect.value = filters.area;
    if (budgetSelect) budgetSelect.value = filters.budget;
    if (citySelect) citySelect.value = filters.city;
    if (sortSelect) sortSelect.value = filters.sort;

    const list = selectFilteredProjects(filters);
    const filteredMode = !isDefaultFilters(filters);
    gridEl.classList.toggle("is-filtered", filteredMode);

    if (countEl) {
      const word = pluralize(list.length, "проект", "проекта", "проектов");
      countEl.textContent = filteredMode
        ? `Найдено ${list.length} из ${PROJECTS.length} ${pluralize(PROJECTS.length, "проекта", "проектов", "проектов")}`
        : `В каталоге ${list.length} ${word}`;
    }

    renderChips(filters);

    if (list.length === 0) {
      gridEl.hidden = true;
      if (emptyEl) {
        emptyEl.hidden = false;
        renderEmpty(filters);
      }
      return;
    }

    gridEl.hidden = false;
    if (emptyEl) {
      emptyEl.hidden = true;
      emptyEl.replaceChildren();
    }

    const cards = list.map((project, index) => {
      const style = styleById.get(project.styleId);
      const isFav = favorites.has(project.id);
      let spanClass = "";
      if (!filteredMode) {
        if (project.layout === "wide") spanClass = "project-card--wide";
        else if (project.layout === "tall") spanClass = "project-card--tall";
        else if (index >= 4) spanClass = "";
      }

      const cardClasses = ["project-card", spanClass].filter(Boolean).join(" ");
      const img = createImageWithFallback({
        src: project.cover,
        alt: project.coverAlt,
        className: "project-card__img",
        width: project.layout === "wide" ? 1400 : 1200,
        height: project.layout === "tall" ? 1500 : 900,
        fallbackTitle: project.title,
        fallbackMeta: `${project.typeLabel}, ${project.area} м²`,
      });

      const favBtn = el(
        "button",
        {
          type: "button",
          class: `icon-btn icon-btn--on-dark project-card__fav ${isFav ? "icon-btn--active" : ""}`,
          dataset: { favProject: project.id },
          "aria-pressed": String(isFav),
          "aria-label": isFav
            ? `Убрать проект «${project.title}» из избранного`
            : `Сохранить проект «${project.title}» в избранное`,
        },
        [icon(isFav ? "heart-filled" : "heart")]
      );

      return el("article", { class: cardClasses }, [
        el("div", { class: "project-card__media" }, [
          el(
            "button",
            {
              type: "button",
              class: "project-card__open",
              dataset: { openProject: project.id },
              "aria-label": `Открыть разбор проекта «${project.title}»`,
            },
            [img]
          ),
          favBtn,
        ]),
        el("div", { class: "project-card__body" }, [
          el("div", { class: "project-card__head" }, [
            el("h3", { class: "project-card__title" }, [
              el("button", {
                type: "button",
                class: "project-card__title-btn",
                dataset: { openProject: project.id },
                text: project.title,
              }),
            ]),
            el("span", { class: "project-card__style", text: style ? style.name : "" }),
          ]),
          el("p", {
            class: "project-card__meta",
            text: `${project.typeLabel}, ${project.area} м², ${project.city}, ${project.year}`,
          }),
          el("p", {
            class: "project-card__extra",
            text: `Ориентир реализации: ${project.budgetLabel}, проект ${project.designTimeline}`,
          }),
        ]),
      ]);
    });

    mountFragment(gridEl, cards);
  }

  render(store.getState());
  store.subscribe(["filters", "favorites"], render);

  return {
    updateFilters,
    refresh() {
      buildStyleChips();
      // City list and other selects are rebuilt with the new content.
      if (citySelect && CITY_OPTIONS.length) fillSelect(citySelect, CITY_OPTIONS.map((c) => ({ value: c, label: c })));
      render(store.getState());
    },
  };
}
