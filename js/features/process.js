import { PROCESS_STAGES } from "../data/process.js";
import { stageById } from "../data/indexes.js";
import { el, mountFragment } from "../core/dom.js";

export function initProcess() {
  const grid = document.getElementById("process-grid");
  const detail = document.getElementById("process-detail");
  if (!grid || !detail) return;

  let activeId = PROCESS_STAGES[0].id;

  const renderDetail = () => {
    const stage = stageById.get(activeId) || PROCESS_STAGES[0];
    mountFragment(detail, [
      el("div", {}, [
        el("p", { class: "process-detail__sub", text: `Этап ${stage.num} · ${stage.duration}` }),
        el("h3", { class: "process-detail__title", text: stage.title }),
        el("p", { class: "process-detail__text", text: stage.short }),
      ]),
      el("div", {}, [
        el("p", { class: "process-detail__sub", text: "Что вы получаете" }),
        el("ul", { class: "process-detail__list" }, stage.deliverables.map((d) => el("li", { text: d }))),
      ]),
      el("div", {}, [
        el("p", { class: "process-detail__sub", text: "Ваше участие" }),
        el("p", { class: "process-detail__text", text: stage.involvement }),
      ]),
    ]);
  };

  const renderGrid = () => {
    const nodes = PROCESS_STAGES.map((stage) => {
      const isActive = stage.id === activeId;
      return el(
        "button",
        {
          type: "button",
          class: `process-step ${isActive ? "is-active" : ""}`,
          dataset: { stageId: stage.id },
          "aria-pressed": String(isActive),
          "aria-controls": "process-detail",
        },
        [
          el("span", { class: "process-step__num", text: stage.num }),
          el("span", { class: "process-step__title", text: stage.title }),
          el("span", { class: "process-step__duration", text: stage.duration }),
          el("span", { class: "process-step__desc", text: stage.short }),
        ]
      );
    });
    mountFragment(grid, nodes);
  };

  grid.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-stage-id]");
    if (!btn) return;
    activeId = btn.dataset.stageId;
    renderGrid();
    renderDetail();
  });

  grid.addEventListener("keydown", (event) => {
    const buttons = Array.from(grid.querySelectorAll("[data-stage-id]"));
    const index = buttons.indexOf(document.activeElement);
    if (index === -1) return;
    let nextIndex = -1;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") nextIndex = (index + 1) % buttons.length;
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") nextIndex = (index - 1 + buttons.length) % buttons.length;
    if (nextIndex !== -1) {
      event.preventDefault();
      buttons[nextIndex].focus();
      activeId = buttons[nextIndex].dataset.stageId;
      renderGrid();
      renderDetail();
      grid.querySelector(`[data-stage-id="${activeId}"]`)?.focus();
    }
  });

  renderGrid();
  renderDetail();

  return {
    refresh() {
      if (!stageById.has(activeId)) activeId = PROCESS_STAGES[0]?.id;
      renderGrid();
      renderDetail();
    },
  };
}
