import { el } from "./dom.js";

let regionEl = null;

function getRegion() {
  if (!regionEl) {
    regionEl = document.getElementById("toast-region");
  }
  return regionEl;
}

export function showToast(message, durationMs = 2800) {
  const region = getRegion();
  if (!region || !message) return;

  const toast = el("div", { class: "toast", text: message });
  region.appendChild(toast);

  // Limit stacked toasts to 2
  while (region.children.length > 2) {
    region.firstElementChild.remove();
  }

  requestAnimationFrame(() => {
    toast.classList.add("is-visible");
  });

  window.setTimeout(() => {
    toast.classList.remove("is-visible");
    window.setTimeout(() => toast.remove(), 220);
  }, durationMs);
}
