import { projectById, styleById, designerById, articleById } from "../data/indexes.js";

export function parseHash(rawHash = window.location.hash) {
  const clean = (rawHash || "").replace(/^#/, "");
  if (!clean) return { kind: "empty" };

  if (clean.startsWith("project/")) {
    const id = clean.slice("project/".length);
    return projectById.has(id)
      ? { kind: "detail", type: "project", id }
      : { kind: "not-found", type: "project", id };
  }

  if (clean.startsWith("article/")) {
    const id = clean.slice("article/".length);
    return articleById.has(id)
      ? { kind: "detail", type: "article", id }
      : { kind: "not-found", type: "article", id };
  }

  if (clean.startsWith("drawer/")) {
    const tab = clean.slice("drawer/".length);
    if (tab === "favorites" || tab === "requests") {
      return { kind: "drawer", tab };
    }
  }

  if (clean === "assistant") {
    return { kind: "assistant" };
  }

  if (clean.includes("?") || clean.includes("=")) {
    const [base, queryPart] = clean.includes("?") ? clean.split("?", 2) : ["", clean];
    const params = new URLSearchParams(queryPart);

    const projectId = params.get("project");
    if (projectId) {
      return projectById.has(projectId)
        ? { kind: "detail", type: "project", id: projectId }
        : { kind: "not-found", type: "project", id: projectId };
    }

    const articleId = params.get("article");
    if (articleId) {
      return articleById.has(articleId)
        ? { kind: "detail", type: "article", id: articleId }
        : { kind: "not-found", type: "article", id: articleId };
    }

    if (base === "order" || params.has("designer") || params.has("service")) {
      return {
        kind: "order",
        designerId: designerById.has(params.get("designer")) ? params.get("designer") : "",
        styleId: styleById.has(params.get("style")) ? params.get("style") : "",
        service: params.get("service") || "",
        projectId: projectById.has(params.get("ref")) ? params.get("ref") : "",
      };
    }

    if (base === "projects" || params.has("style") || params.has("type") || params.has("q") || params.has("area") || params.has("budget") || params.has("city")) {
      return {
        kind: "filter",
        filters: {
          style: styleById.has(params.get("style")) ? params.get("style") : "all",
          type: params.get("type") || "all",
          area: params.get("area") || "all",
          budget: params.get("budget") || "all",
          city: params.get("city") || "Все города",
          query: (params.get("q") || "").slice(0, 80),
          sort: params.get("sort") || "default",
        },
      };
    }
  }

  return { kind: "section", section: clean };
}

export function buildFilterHash(filters) {
  const params = new URLSearchParams();
  if (filters.style && filters.style !== "all") params.set("style", filters.style);
  if (filters.type && filters.type !== "all") params.set("type", filters.type);
  if (filters.area && filters.area !== "all") params.set("area", filters.area);
  if (filters.budget && filters.budget !== "all") params.set("budget", filters.budget);
  if (filters.city && filters.city !== "Все города") params.set("city", filters.city);
  if (filters.query && filters.query.trim()) params.set("q", filters.query.trim());
  if (filters.sort && filters.sort !== "default") params.set("sort", filters.sort);
  const qs = params.toString();
  return qs ? `#projects?${qs}` : "#projects";
}

export function replaceHash(nextHash) {
  const target = nextHash || "#top";
  if (window.location.hash !== target) {
    window.history.replaceState(null, "", target);
  }
}

export function pushHash(nextHash) {
  if (window.location.hash !== nextHash) {
    window.history.pushState(null, "", nextHash);
  }
}

export function scrollToSection(id) {
  const cleanId = id.replace(/^#/, "");
  const node = document.getElementById(cleanId);
  if (!node) return;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  node.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
}
