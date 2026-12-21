const SAFE_PROTOCOL = /^(https?:|mailto:|tel:)/i;
const SVG_NS = "http://www.w3.org/2000/svg";

const ICON_PATHS = Object.freeze({
  heart: [
    ["path", { d: "M12 20.4l-1.3-1.2C5.4 14.4 2 11.3 2 7.5 2 4.6 4.3 2.4 7.1 2.4c1.6 0 3.2.8 4.2 2 1-1.2 2.6-2 4.2-2 2.8 0 5.1 2.2 5.1 5.1 0 3.8-3.4 6.9-8.7 11.7L12 20.4z" }],
  ],
  "heart-filled": [
    ["path", { d: "M12 20.4l-1.3-1.2C5.4 14.4 2 11.3 2 7.5 2 4.6 4.3 2.4 7.1 2.4c1.6 0 3.2.8 4.2 2 1-1.2 2.6-2 4.2-2 2.8 0 5.1 2.2 5.1 5.1 0 3.8-3.4 6.9-8.7 11.7L12 20.4z", fill: "currentColor", stroke: "none" }],
  ],
  search: [
    ["circle", { cx: "11", cy: "11", r: "7" }],
    ["path", { d: "M20 20l-3.8-3.8" }],
  ],
  close: [
    ["path", { d: "M6 6l12 12M18 6L6 18" }],
  ],
  "chevron-left": [
    ["path", { d: "M15 6l-6 6 6 6" }],
  ],
  "chevron-right": [
    ["path", { d: "M9 6l6 6-6 6" }],
  ],
  bookmark: [
    ["path", { d: "M6 4h12v16l-6-4-6 4V4z" }],
  ],
  chat: [
    ["path", { d: "M4 5h16v11H9l-5 4V5z" }],
  ],
  send: [
    ["path", { d: "M3 12l17-8-6 17-3-7-8-2z" }],
  ],
  copy: [
    ["rect", { x: "9", y: "9", width: "11", height: "11", rx: "1" }],
    ["path", { d: "M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" }],
  ],
  trash: [
    ["path", { d: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" }],
  ],
  check: [
    ["path", { d: "M5 12l5 5 9-9" }],
  ],
  reset: [
    ["path", { d: "M4 12a8 8 0 1 1 2.3 5.7M4 17v-5h5" }],
  ],
});

export function safeUrl(url) {
  if (!url) return "#";
  const str = String(url);
  if (str.startsWith("#") || str.startsWith("/") || str.startsWith("./")) return str;
  return SAFE_PROTOCOL.test(str) ? str : "#";
}

export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (key === "text") {
      node.textContent = String(value);
    } else if (key === "class") {
      node.className = value;
    } else if (key === "href" || key === "src") {
      node.setAttribute(key, safeUrl(value));
    } else if (key === "dataset") {
      for (const [dk, dv] of Object.entries(value)) {
        if (dv != null) node.dataset[dk] = String(dv);
      }
    } else if (value === true) {
      node.setAttribute(key, "");
    } else {
      node.setAttribute(key, String(value));
    }
  }
  for (const child of children) {
    if (child == null || child === false) continue;
    node.append(typeof child === "string" || typeof child === "number" ? String(child) : child);
  }
  return node;
}

export function icon(name, extraClass = "") {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.setAttribute("class", extraClass ? `icon ${extraClass}` : "icon");

  const shapes = ICON_PATHS[name] || [];
  for (const [tag, attrs] of shapes) {
    const child = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      child.setAttribute(k, v);
    }
    svg.appendChild(child);
  }
  return svg;
}

export function createImageWithFallback({
  src,
  alt,
  className = "",
  width,
  height,
  loading = "lazy",
  decoding = "async",
  fetchPriority,
  fallbackTitle = "Изображение недоступно",
  fallbackMeta = "Внутренний свет",
}) {
  const img = el("img", {
    src,
    alt,
    class: className,
    width,
    height,
    loading,
    decoding,
    fetchpriority: fetchPriority,
  });

  img.addEventListener(
    "error",
    () => {
      const parent = img.parentElement;
      if (!parent) return;
      const fallback = el("div", { class: "media-fallback", role: "img", "aria-label": alt || fallbackTitle }, [
        el("div", { class: "media-fallback__inner" }, [
          el("span", { text: fallbackTitle }),
          el("span", { class: "media-fallback__meta", text: fallbackMeta }),
        ]),
      ]);
      img.replaceWith(fallback);
    },
    { once: true }
  );

  return img;
}

export function pluralize(count, one, few, many) {
  const mod10 = Math.abs(count) % 10;
  const mod100 = Math.abs(count) % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

export async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  try {
    const temp = document.createElement("textarea");
    temp.value = text;
    temp.setAttribute("readonly", "");
    temp.style.position = "fixed";
    temp.style.opacity = "0";
    document.body.appendChild(temp);
    temp.select();
    const ok = document.execCommand("copy");
    temp.remove();
    return ok;
  } catch {
    return false;
  }
}

export function mountFragment(container, nodes) {
  const fragment = document.createDocumentFragment();
  for (const node of nodes) {
    if (node) fragment.appendChild(node);
  }
  container.replaceChildren(fragment);
}
