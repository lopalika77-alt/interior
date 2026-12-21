import { STYLES } from "../data/styles.js";
import { projectsByStyleId } from "../data/indexes.js";
import { el, copyText, mountFragment, pluralize } from "../core/dom.js";
import { showToast } from "../core/toast.js";

export function initStyles({ onShowStyleProjects, onOrderWithStyle }) {
  const container = document.getElementById("styles-table");
  if (!container) return;

  const buildRows = () => STYLES.map((style) => {
    const count = (projectsByStyleId.get(style.id) || []).length;
    const countWord = pluralize(count, "проект", "проекта", "проектов");

    const swatches = style.palette.map((color) =>
      el(
        "button",
        {
          type: "button",
          class: "swatch-btn",
          dataset: { copyHex: color.hex, swatchName: color.name },
          "aria-label": `Скопировать цвет ${color.name} ${color.hex}`,
          title: `${color.name} — нажмите, чтобы скопировать ${color.hex}`,
        },
        [
          el("span", { class: "swatch-btn__chip", style: `background-color: ${color.hex};` }),
          el("span", { class: "swatch-btn__hex", text: color.hex }),
        ]
      )
    );

    const materials = style.materials.map((m) =>
      el("span", { class: "chip chip--compact chip--compact-dark", text: m })
    );

    const traits = style.traits.map((t) => el("li", { text: t }));

    return el("article", { class: "style-row", id: `style-${style.id}` }, [
      el("div", {}, [
        el("h3", { class: "style-row__name", text: style.name }),
        el("p", { class: "style-row__desc", text: style.summary }),
      ]),
      el("div", {}, [
        el("p", { class: "style-row__label", text: "Палитра (нажмите, чтобы скопировать HEX)" }),
        el("div", { class: "swatch-grid" }, swatches),
      ]),
      el("div", {}, [
        el("p", { class: "style-row__label", text: "Материалы и черты" }),
        el("div", { class: "style-row__materials" }, materials),
        el("ul", { class: "style-row__traits" }, traits),
      ]),
      el("div", { class: "style-row__actions" }, [
        el("p", { class: "style-row__count", text: `${count} ${countWord} в каталоге` }),
        el("button", {
          type: "button",
          class: "text-link text-link--on-dark",
          dataset: { styleFilterJump: style.id },
          text: "Показать в каталоге",
        }),
        el("button", {
          type: "button",
          class: "text-link text-link--on-dark",
          dataset: { styleOrderJump: style.id },
          text: "Обсудить такой стиль",
        }),
      ]),
    ]);
  });

  const render = () => mountFragment(container, buildRows());
  render();

  container.addEventListener("click", async (event) => {
    const swatch = event.target.closest("[data-copy-hex]");
    if (swatch) {
      const hex = swatch.dataset.copyHex;
      const ok = await copyText(hex);
      showToast(ok ? `Скопировано: ${hex} (${swatch.dataset.swatchName})` : `Цвет: ${hex}`);
      return;
    }

    const filterBtn = event.target.closest("[data-style-filter-jump]");
    if (filterBtn) {
      onShowStyleProjects(filterBtn.dataset.styleFilterJump);
      return;
    }

    const orderBtn = event.target.closest("[data-style-order-jump]");
    if (orderBtn) {
      onOrderWithStyle(orderBtn.dataset.styleOrderJump);
    }
  });

  return { refresh: render };
}
