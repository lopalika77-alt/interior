import { FAQ_ITEMS, FAQ_CATEGORIES } from "../data/faq.js";
import { el, mountFragment } from "../core/dom.js";

export function initFaq() {
  const catsEl = document.getElementById("faq-categories");
  const listEl = document.getElementById("faq-list");
  if (!catsEl || !listEl) return;

  let activeCategory = "Все";
  const openIds = new Set([FAQ_ITEMS[0].id]);

  const renderCats = () => {
    mountFragment(
      catsEl,
      FAQ_CATEGORIES.map((cat) =>
        el("button", {
          type: "button",
          class: `chip ${cat === activeCategory ? "is-active" : ""}`,
          dataset: { faqCat: cat },
          "aria-pressed": String(cat === activeCategory),
          text: cat,
        })
      )
    );
  };

  const renderList = () => {
    const filtered =
      activeCategory === "Все"
        ? FAQ_ITEMS
        : FAQ_ITEMS.filter((item) => item.category === activeCategory);

    mountFragment(
      listEl,
      filtered.map((item) => {
        const isOpen = openIds.has(item.id);
        const panelId = `panel-${item.id}`;
        const btnId = `btn-${item.id}`;
        return el("div", { class: "faq-item" }, [
          el("h3", { style: "margin:0;" }, [
            el(
              "button",
              {
                type: "button",
                class: "faq-trigger",
                id: btnId,
                dataset: { faqToggle: item.id },
                "aria-expanded": String(isOpen),
                "aria-controls": panelId,
              },
              [
                el("span", { text: item.question }),
                el("span", { class: "faq-plus", "aria-hidden": "true" }),
              ]
            ),
          ]),
          el(
            "div",
            {
              class: "faq-panel",
              id: panelId,
              role: "region",
              "aria-labelledby": btnId,
              hidden: !isOpen,
            },
            [el("p", { text: item.answer })]
          ),
        ]);
      })
    );
  };

  catsEl.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-faq-cat]");
    if (!btn) return;
    activeCategory = btn.dataset.faqCat;
    renderCats();
    renderList();
  });

  listEl.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-faq-toggle]");
    if (!btn) return;
    const id = btn.dataset.faqToggle;
    if (openIds.has(id)) openIds.delete(id);
    else openIds.add(id);
    const expanded = openIds.has(id);
    btn.setAttribute("aria-expanded", String(expanded));
    const panel = document.getElementById(`panel-${id}`);
    if (panel) panel.hidden = !expanded;
  });

  listEl.addEventListener("keydown", (event) => {
    const triggers = Array.from(listEl.querySelectorAll(".faq-trigger"));
    const index = triggers.indexOf(document.activeElement);
    if (index === -1) return;
    let next = -1;
    if (event.key === "ArrowDown") next = (index + 1) % triggers.length;
    else if (event.key === "ArrowUp") next = (index - 1 + triggers.length) % triggers.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = triggers.length - 1;
    if (next !== -1) {
      event.preventDefault();
      triggers[next].focus();
    }
  });

  renderCats();
  renderList();

  return {
    openCategory(category) {
      if (!FAQ_CATEGORIES.includes(category)) return;
      activeCategory = category;
      for (const item of FAQ_ITEMS) {
        if (item.category === category) openIds.add(item.id);
      }
      renderCats();
      renderList();
    },
    refresh() {
      renderCats();
      renderList();
    },
  };
}
