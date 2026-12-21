import { REVIEWS } from "../data/reviews.js";
import { PROJECT_TYPES } from "../data/projects.js";
import { STYLES } from "../data/styles.js";
import { projectById, styleById } from "../data/indexes.js";
import { el, createImageWithFallback, mountFragment } from "../core/dom.js";
import { PROJECTS } from "../data/projects.js";
import { reviewsApi } from "../core/api.js";
import { showToast } from "../core/toast.js";

export function initReviews({ onOpenProject }) {
  const typeSelect = document.getElementById("review-type-filter");
  const styleSelect = document.getElementById("review-style-filter");
  const featuredEl = document.getElementById("review-featured");
  const stripEl = document.getElementById("review-strip");
  const emptyEl = document.getElementById("review-empty");
  if (!featuredEl || !stripEl) return;

  let activeType = "all";
  let activeStyle = "all";
  let activeReviewId = REVIEWS[0].id;

  if (typeSelect) {
    mountFragment(
      typeSelect,
      PROJECT_TYPES.map((t) => el("option", { value: t.id, text: t.label }))
    );
  }
  if (styleSelect) {
    mountFragment(
      styleSelect,
      [
        el("option", { value: "all", text: "Все стили" }),
        ...STYLES.map((s) => el("option", { value: s.id, text: s.name })),
      ]
    );
  }

  const serverReviews = [];
  const allReviews = () => [...serverReviews, ...REVIEWS];

  const render = () => {
    const filtered = allReviews().filter((r) => {
      if (activeType !== "all" && r.objectType !== activeType) return false;
      if (activeStyle !== "all" && r.styleId !== activeStyle) return false;
      return true;
    });

    if (filtered.length === 0) {
      featuredEl.hidden = true;
      stripEl.hidden = true;
      if (emptyEl) {
        emptyEl.hidden = false;
        const resetBtn = el("button", {
          type: "button",
          class: "btn btn--outline",
          text: "Показать все отзывы",
        });
        resetBtn.addEventListener("click", () => {
          activeType = "all";
          activeStyle = "all";
          if (typeSelect) typeSelect.value = "all";
          if (styleSelect) styleSelect.value = "all";
          render();
        });
        mountFragment(emptyEl, [
          el("div", { class: "empty-state" }, [
            el("h3", { class: "empty-state__title", text: "Отзывов по фильтру нет" }),
            el("p", {
              class: "empty-state__text",
              text: "Выберите другой тип объекта или стиль, чтобы прочитать истории владельцев.",
            }),
            resetBtn,
          ]),
        ]);
      }
      return;
    }

    featuredEl.hidden = false;
    stripEl.hidden = false;
    if (emptyEl) {
      emptyEl.hidden = true;
      emptyEl.replaceChildren();
    }

    const current = filtered.find((r) => r.id === activeReviewId) || filtered[0];
    activeReviewId = current.id;
    const project = projectById.get(current.projectId);
    const style = styleById.get(current.styleId);

    mountFragment(featuredEl, [
      el("div", { class: "review-featured__media" }, [
        createImageWithFallback({
          src: project ? project.cover : "",
          alt: project ? project.coverAlt : current.author,
          width: 1000,
          height: 750,
          fallbackTitle: project ? project.title : current.author,
          fallbackMeta: current.objectLabel,
        }),
      ]),
      el("div", {}, [
        el("blockquote", { class: "review-featured__quote", text: `«${current.quote}»` }),
        el("p", { class: "review-featured__author", text: current.author }),
        el("p", {
          class: "review-featured__meta",
          text: `${current.objectLabel}${style ? `, ${style.name}` : ""}`,
        }),
        project
          ? el("button", {
              type: "button",
              class: "text-link",
              dataset: { openProject: project.id },
              text: `Открыть проект «${project.title}»`,
            })
          : null,
      ]),
    ]);

    mountFragment(
      stripEl,
      filtered.map((rev) => {
        const revProj = projectById.get(rev.projectId);
        const isActive = rev.id === current.id;
        return el(
          "button",
          {
            type: "button",
            class: `review-selector ${isActive ? "is-active" : ""}`,
            dataset: { selectReview: rev.id },
            "aria-pressed": String(isActive),
          },
          [
            el("span", { class: "review-selector__name", text: rev.author }),
            el("span", {
              class: "review-selector__meta",
              text: revProj ? `«${revProj.title}»` : rev.objectLabel,
            }),
          ]
        );
      })
    );
  };

  typeSelect?.addEventListener("change", () => {
    activeType = typeSelect.value;
    render();
  });
  styleSelect?.addEventListener("change", () => {
    activeStyle = styleSelect.value;
    render();
  });

  featuredEl.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-open-project]");
    if (btn) onOpenProject(btn.dataset.openProject, btn);
  });

  stripEl.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-select-review]");
    if (!btn) return;
    activeReviewId = btn.dataset.selectReview;
    render();
  });

  // ---- User-submitted reviews (server-backed) ----
  const projectSelect = document.getElementById("review-project");
  if (projectSelect) {
    mountFragment(projectSelect, [
      el("option", { value: "", text: "Без привязки к проекту" }),
      ...PROJECTS.map((p) => el("option", { value: p.id, text: p.title })),
    ]);
  }

  const form = document.getElementById("review-form");
  const formError = document.getElementById("review-form-error");
  if (form) {
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (formError) formError.textContent = "";
      const author = form.querySelector("#review-author")?.value.trim() || "";
      const text = form.querySelector("#review-text")?.value.trim() || "";
      const projectId = form.querySelector("#review-project")?.value || "";
      if (author.length < 2 || text.length < 10) {
        if (formError) formError.textContent = "Укажите имя и напишите отзыв (минимум 10 символов).";
        return;
      }
      const res = await reviewsApi.create({ author, text, projectId, rating: 5 });
      if (!res.ok) {
        if (formError) formError.textContent = res.offline ? "Сервер недоступен, попробуйте позже." : res.data?.error || "Не удалось отправить отзыв.";
        return;
      }
      const saved = res.data.review || {};
      serverReviews.unshift({
        id: `user-${saved.id || Date.now()}`,
        projectId: saved.project_id || "",
        author: saved.author || author,
        rating: saved.rating || 5,
        text: saved.text || text,
        quote: saved.text || text,
        objectType: projectById.get(projectId)?.type || "",
        objectLabel: projectById.get(projectId)?.title || "Отзыв клиента",
        styleId: projectById.get(projectId)?.styleId || "",
        isUser: true,
      });
      form.reset();
      showToast("Спасибо! Отзыв опубликован");
      activeReviewId = serverReviews[0].id;
      render();
    });
  }

  // Initial render first (with seed reviews), then hydrate from server.
  render();
  reviewsApi.list().then((res) => {
    if (!res.ok || !Array.isArray(res.data?.reviews)) return;
    if (!res.data.reviews.length) return;
    serverReviews.length = 0;
    for (const r of res.data.reviews) {
      const proj = projectById.get(r.project_id);
      serverReviews.push({
        id: `user-${r.id}`,
        projectId: r.project_id || "",
        author: r.author,
        rating: r.rating,
        text: r.text,
        quote: r.text,
        objectType: proj?.type || "",
        objectLabel: proj?.title || "Отзыв клиента",
        styleId: proj?.styleId || "",
        isUser: true,
      });
    }
    if (serverReviews.length > 0) {
      activeReviewId = serverReviews[0].id;
      render();
    }
  }).catch(() => {});

  return {
    refresh() {
      // Drop user reviews if the underlying projects changed, then re-render.
      for (const r of serverReviews) {
        if (r.projectId && !projectById.has(r.projectId)) r.projectId = "";
      }
      render();
    },
  };
}
