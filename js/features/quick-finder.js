import { PROJECT_TYPES } from "../data/projects.js";
import { STYLES } from "../data/styles.js";
import { el, mountFragment } from "../core/dom.js";

export function initQuickFinder({ onFind }) {
  const form = document.getElementById("quick-finder");
  const typeSelect = document.getElementById("finder-type");
  const styleSelect = document.getElementById("finder-style");
  if (!form || !typeSelect || !styleSelect) return;

  const render = () => {
    const prevType = typeSelect.value;
    const prevStyle = styleSelect.value;
    mountFragment(typeSelect, [
      el("option", { value: "all", text: "Любой тип" }),
      ...PROJECT_TYPES.filter((type) => type.id !== "all").map((type) =>
        el("option", { value: type.id, text: type.label })
      ),
    ]);
    mountFragment(styleSelect, [
      el("option", { value: "all", text: "Пока присматриваюсь" }),
      ...STYLES.map((style) => el("option", { value: style.id, text: style.name })),
    ]);
    if (panelsHas(typeSelect, prevType)) typeSelect.value = prevType;
    if (panelsHas(styleSelect, prevStyle)) styleSelect.value = prevStyle;
  };

  render();

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    onFind({ type: typeSelect.value, style: styleSelect.value });
  });

  return { refresh: render };
}

function panelsHas(select, value) {
  return Array.from(select.options).some((opt) => opt.value === value);
}
