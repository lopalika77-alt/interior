import { DESIGNERS } from "../data/designers.js";
import { designerById, projectsByDesignerId, styleById } from "../data/indexes.js";
import { el, createImageWithFallback, mountFragment, pluralize } from "../core/dom.js";

export function initDesigners({ onOpenProject, onBookDesigner }) {
  const grid = document.getElementById("designer-grid");
  const shelf = document.getElementById("designer-shelf");
  if (!grid || !shelf) return;

  let selectedId = null;

  const renderShelf = () => {
    if (!selectedId) {
      shelf.hidden = true;
      shelf.replaceChildren();
      return;
    }

    const designer = designerById.get(selectedId);
    if (!designer) return;
    const works = projectsByDesignerId.get(selectedId) || [];

    const closeBtn = el("button", {
      type: "button",
      class: "btn btn--ghost btn--sm",
      text: "Скрыть",
    });
    closeBtn.addEventListener("click", () => {
      selectedId = null;
      renderGrid();
      renderShelf();
    });

    const bookBtn = el("button", {
      type: "button",
      class: "btn btn--primary btn--sm",
      text: `Записаться к: ${designer.name}`,
    });
    bookBtn.addEventListener("click", () => onBookDesigner(designer.id));

    shelf.hidden = false;
    mountFragment(shelf, [
      el("div", { class: "designer-shelf__head" }, [
        el("h3", { class: "designer-shelf__title", text: `Работы: ${designer.name}` }),
        el("div", { class: "header-tools" }, [bookBtn, closeBtn]),
      ]),
      works.length === 0
        ? el("p", { class: "section-lead", text: "Новые проекты этого специалиста сейчас в работе." })
        : el(
            "div",
            { class: "designer-shelf__grid" },
            works.map((project) => {
              const style = styleById.get(project.styleId);
              return el(
                "button",
                {
                  type: "button",
                  class: "mini-project-card",
                  dataset: { openProject: project.id },
                },
                [
                  el("div", { class: "mini-project-card__media" }, [
                    createImageWithFallback({
                      src: project.cover,
                      alt: project.coverAlt,
                      width: 800,
                      height: 500,
                      fallbackTitle: project.title,
                      fallbackMeta: `${project.area} м²`,
                    }),
                  ]),
                  el("p", { class: "mini-project-card__title", text: project.title }),
                  el("p", {
                    class: "mini-project-card__meta",
                    text: `${project.typeLabel}, ${project.area} м², ${style ? style.name : ""}`,
                  }),
                ]
              );
            })
          ),
    ]);
  };

  const renderGrid = () => {
    const cards = DESIGNERS.map((d) => {
      const works = projectsByDesignerId.get(d.id) || [];
      const expWord = pluralize(d.experienceYears, "год", "года", "лет");
      const projWord = pluralize(works.length, "проект", "проекта", "проектов");
      const isSelected = selectedId === d.id;

      return el("article", { class: `designer-card ${isSelected ? "is-selected" : ""}` }, [
        el("div", { class: "designer-card__photo" }, [
          createImageWithFallback({
            src: d.photo,
            alt: `Портрет дизайнера ${d.name}`,
            width: 800,
            height: 1067,
            fallbackTitle: d.name,
            fallbackMeta: d.role,
          }),
        ]),
        el("h3", { class: "designer-card__name", text: d.name }),
        el("p", {
          class: "designer-card__role",
          text: `${d.role}, опыт ${d.experienceYears} ${expWord}, ${d.location}`,
        }),
        el("p", { class: "designer-card__quote", text: `«${d.philosophy}»` }),
        el(
          "div",
          { class: "designer-card__tags" },
          d.specializations.map((spec) => el("span", { class: "chip chip--compact", text: spec }))
        ),
        el("div", { class: "designer-card__actions" }, [
          el("button", {
            type: "button",
            class: "text-link",
            dataset: { selectDesigner: d.id },
            "aria-expanded": String(isSelected),
            text: isSelected ? "Скрыть работы" : `Работы (${works.length} ${projWord})`,
          }),
          el("button", {
            type: "button",
            class: "btn btn--outline btn--sm",
            dataset: { bookDesigner: d.id },
            text: "Записаться",
          }),
        ]),
      ]);
    });

    mountFragment(grid, cards);
  };

  grid.addEventListener("click", (event) => {
    const selectBtn = event.target.closest("[data-select-designer]");
    if (selectBtn) {
      const id = selectBtn.dataset.selectDesigner;
      selectedId = selectedId === id ? null : id;
      renderGrid();
      renderShelf();
      if (selectedId) {
        shelf.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
      return;
    }

    const bookBtn = event.target.closest("[data-book-designer]");
    if (bookBtn) {
      onBookDesigner(bookBtn.dataset.bookDesigner);
    }
  });

  shelf.addEventListener("click", (event) => {
    const openBtn = event.target.closest("[data-open-project]");
    if (openBtn) onOpenProject(openBtn.dataset.openProject, openBtn);
  });

  renderGrid();
  renderShelf();

  return {
    refresh() {
      if (selectedId && !designerById.has(selectedId)) selectedId = null;
      renderGrid();
      renderShelf();
    },
  };
}
