const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(",");

const backgroundIds = ["site-header", "main", "site-footer", "assistant-root"];
let activeOverlay = null;
let backdropEl = null;
let lastTrigger = null;

function getBackdrop() {
  if (!backdropEl) {
    backdropEl = document.getElementById("overlay-backdrop");
  }
  return backdropEl;
}

function setBackgroundInert(inert) {
  for (const id of backgroundIds) {
    const node = document.getElementById(id);
    if (!node) continue;
    if (inert) node.setAttribute("inert", "");
    else node.removeAttribute("inert");
  }
}

function getFocusable(container) {
  return Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hidden && el.offsetParent !== null
  );
}

function handleKeydown(event) {
  if (!activeOverlay) return;

  if (event.key === "Escape") {
    event.preventDefault();
    closeOverlay();
    return;
  }

  if (activeOverlay.onKeydown) {
    activeOverlay.onKeydown(event);
  }

  if (event.key !== "Tab") return;

  const focusable = getFocusable(activeOverlay.element);
  if (focusable.length === 0) {
    event.preventDefault();
    activeOverlay.element.focus();
    return;
  }

  const first = focusable[0];
  const last = focusable[focusable.length - 1];

  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

function handleBackdropClick() {
  if (activeOverlay) closeOverlay();
}

export function openOverlay(element, { trigger = null, onClose = null, onKeydown = null, initialFocus = null } = {}) {
  const sameOverlay = activeOverlay && activeOverlay.element === element;
  if (activeOverlay && !sameOverlay) {
    const prev = activeOverlay;
    activeOverlay = null;
    prev.element.classList.remove("is-open");
    prev.element.hidden = true;
    prev.onClose?.("replaced");
  }

  // Reset any stale background lock before opening (prevents "frozen" UI).
  document.body.classList.remove("is-locked");
  setBackgroundInert(false);

  if (!sameOverlay) {
    lastTrigger = trigger || document.activeElement;
  }

  const backdrop = getBackdrop();
  if (backdrop) {
    backdrop.hidden = false;
    backdrop.onclick = handleBackdropClick;
    requestAnimationFrame(() => backdrop.classList.add("is-open"));
  }

  element.hidden = false;
  requestAnimationFrame(() => element.classList.add("is-open"));

  document.body.classList.add("is-locked");
  setBackgroundInert(true);

  activeOverlay = { element, onClose, onKeydown };
  document.addEventListener("keydown", handleKeydown);

  window.setTimeout(() => {
    const target =
      (typeof initialFocus === "string" ? element.querySelector(initialFocus) : initialFocus) ||
      getFocusable(element)[0] ||
      element;
    target?.focus({ preventScroll: true });
  }, 20);
}

export function closeOverlay(reason = "dismiss") {
  if (!activeOverlay) {
    // Defensive cleanup: if nothing is active but the page was left locked, unlock it.
    document.body.classList.remove("is-locked");
    setBackgroundInert(false);
    return;
  }
  const current = activeOverlay;
  activeOverlay = null;

  document.removeEventListener("keydown", handleKeydown);
  current.element.classList.remove("is-open");

  const backdrop = getBackdrop();
  if (backdrop) {
    backdrop.classList.remove("is-open");
    backdrop.onclick = null;
  }

  document.body.classList.remove("is-locked");
  setBackgroundInert(false);

  window.setTimeout(() => {
    if (!activeOverlay) {
      current.element.hidden = true;
      if (backdrop) backdrop.hidden = true;
    }
  }, 260);

  current.onClose?.(reason);

  if (reason !== "replaced" && lastTrigger && typeof lastTrigger.focus === "function" && lastTrigger.isConnected) {
    lastTrigger.focus({ preventScroll: true });
  }
  if (reason !== "replaced") {
    lastTrigger = null;
  }
}

export function isOverlayOpen() {
  return activeOverlay !== null;
}

export function getActiveOverlayElement() {
  return activeOverlay?.element || null;
}
