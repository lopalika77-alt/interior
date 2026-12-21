import { projectById, styleById, designerById, articleById, projectsByStyleId } from "../data/indexes.js";
import { el, icon, createImageWithFallback, copyText, mountFragment } from "../core/dom.js";
import { openOverlay, closeOverlay } from "../core/overlay.js";
import { showToast } from "../core/toast.js";

function ensureModalEl() {
  return document.getElementById("detail-modal");
}

export function openProjectModal(projectId, store, { trigger = null, onToggleFavorite, onDiscussProject, onSwitchProject, onClose } = {}) {
  const modal = ensureModalEl();
  const project = projectById.get(projectId);
  if (!modal || !project) return;

  modal.classList.remove("modal--narrow");
  const style = styleById.get(project.styleId);
  const team = project.designerIds.map((id) => designerById.get(id)).filter(Boolean);
  const related = (projectsByStyleId.get(project.styleId) || [])
    .filter((p) => p.id !== project.id)
    .slice(0, 3);

  let frameIndex = 0;

  const renderGallery = (stage, caption, counter, thumbs) => {
    const frame = project.gallery[frameIndex] || { src: project.cover, caption: project.title };
    mountFragment(stage, [
      createImageWithFallback({
        src: frame.src,
        alt: frame.caption,
        className: "gallery__img",
        width: 1400,
        height: 1050,
        loading: "eager",
        fallbackTitle: project.title,
        fallbackMeta: frame.caption,
      }),
      project.gallery.length > 1
        ? el(
            "button",
            {
              type: "button",
              class: "icon-btn icon-btn--on-dark gallery__nav gallery__nav--prev",
              "aria-label": "Предыдущий кадр",
              dataset: { galleryDir: "-1" },
            },
            [icon("chevron-left")]
          )
        : null,
      project.gallery.length > 1
        ? el(
            "button",
            {
              type: "button",
              class: "icon-btn icon-btn--on-dark gallery__nav gallery__nav--next",
              "aria-label": "Следующий кадр",
              dataset: { galleryDir: "1" },
            },
            [icon("chevron-right")]
          )
        : null,
    ]);
    caption.textContent = frame.caption;
    counter.textContent = `${frameIndex + 1} / ${project.gallery.length}`;

    if (thumbs) {
      for (const btn of thumbs.querySelectorAll(".gallery__thumb")) {
        const active = Number(btn.dataset.frameIndex) === frameIndex;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-pressed", String(active));
      }
    }
  };

  const stage = el("div", { class: "gallery__stage" });
  const caption = el("span");
  const counter = el("span", { class: "tabular" });
  const thumbs =
    project.gallery.length > 1
      ? el(
          "div",
          { class: "gallery__thumbs" },
          project.gallery.map((frame, i) =>
            el(
              "button",
              {
                type: "button",
                class: `gallery__thumb ${i === 0 ? "is-active" : ""}`,
                dataset: { frameIndex: String(i) },
                "aria-label": `Показать кадр ${i + 1}: ${frame.caption}`,
                "aria-pressed": String(i === 0),
              },
              [
                createImageWithFallback({
                  src: frame.src,
                  alt: "",
                  width: 240,
                  height: 180,
                  fallbackTitle: `${i + 1}`,
                  fallbackMeta: "",
                }),
              ]
            )
          )
        )
      : null;

  renderGallery(stage, caption, counter, thumbs);

  const favStateBtn = el("button", { type: "button", class: "btn btn--outline btn--sm" });
  const syncFavBtn = () => {
    const isFav = store.getState().favorites.has(project.id);
    favStateBtn.className = `btn btn--sm ${isFav ? "btn--primary" : "btn--outline"}`;
    favStateBtn.setAttribute("aria-pressed", String(isFav));
    mountFragment(favStateBtn, [
      icon(isFav ? "heart-filled" : "heart", "icon--sm"),
      el("span", { class: "btn__label", text: isFav ? "В избранном" : "В избранное" }),
    ]);
  };
  syncFavBtn();
  favStateBtn.addEventListener("click", () => {
    onToggleFavorite?.(project.id);
    syncFavBtn();
  });

  const copyLinkBtn = el(
    "button",
    {
      type: "button",
      class: "icon-btn",
      "aria-label": "Скопировать ссылку на проект",
      title: "Скопировать ссылку",
    },
    [icon("copy")]
  );
  copyLinkBtn.addEventListener("click", async () => {
    const ok = await copyText(window.location.href);
    showToast(ok ? "Ссылка на проект скопирована" : window.location.href);
  });

  const closeBtn = el("button", { type: "button", class: "icon-btn", "aria-label": "Закрыть окно" }, [icon("close")]);
  closeBtn.addEventListener("click", () => closeOverlay());

  const discussBtn = el("button", {
    type: "button",
    class: "btn btn--primary btn--block",
    text: "Обсудить похожий проект",
  });
  discussBtn.addEventListener("click", () => {
    closeOverlay("navigate");
    onDiscussProject?.(project);
  });

  const body = el("div", { class: "modal__body" }, [
    el("div", { class: "project-detail" }, [
      el("div", { class: "gallery" }, [
        stage,
        el("div", { class: "gallery__caption-row" }, [caption, counter]),
        thumbs,
        el("div", { class: "detail-section", style: "margin-top: 8px;" }, [
          el("h3", { text: "Палитра и материалы" }),
          el(
            "div",
            { class: "detail-palette", style: "margin-bottom: 12px;" },
            project.palette.map((c) =>
              el("button", {
                type: "button",
                class: "detail-swatch",
                dataset: { copyHex: c.hex },
                title: `Скопировать ${c.hex}`,
              }, [
                el("span", { style: `background-color:${c.hex};` }),
                `${c.name} ${c.hex}`,
              ])
            )
          ),
          el(
            "div",
            { class: "filter-group" },
            project.materials.map((m) => el("span", { class: "chip chip--compact", text: m }))
          ),
        ]),
      ]),
      el("aside", { class: "detail-sidebar" }, [
        el("p", { class: "section-lead", text: project.summary }),
        el("dl", { class: "detail-facts" }, [
          el("dt", { text: "Стиль" }),
          el("dd", { text: style ? style.name : "" }),
          el("dt", { text: "Площадь" }),
          el("dd", { text: `${project.area} м²` }),
          el("dt", { text: "Город" }),
          el("dd", { text: project.city }),
          el("dt", { text: "Год" }),
          el("dd", { text: String(project.year) }),
          el("dt", { text: "Срок проекта" }),
          el("dd", { text: project.designTimeline }),
          el("dt", { text: "Реализация" }),
          el("dd", { text: project.buildTimeline }),
          el("dt", { text: "Бюджет (ориентир)" }),
          el("dd", { text: project.budgetLabel }),
          el("dt", { text: "Для кого" }),
          el("dd", { text: project.family }),
        ]),
        el("div", { class: "detail-section" }, [
          el("h3", { text: "Задача" }),
          el("p", { text: project.task }),
        ]),
        el("div", { class: "detail-section" }, [
          el("h3", { text: "Ключевые решения" }),
          el("ul", { class: "detail-list" }, project.solutions.map((s) => el("li", { text: s }))),
        ]),
        team.length
          ? el("div", { class: "detail-section" }, [
              el("h3", { text: "Команда проекта" }),
              el(
                "div",
                { class: "filter-group" },
                team.map((d) =>
                  el("button", {
                    type: "button",
                    class: "chip chip--compact chip--tag-link",
                    dataset: { bookDesigner: d.id },
                    text: `${d.name} (${d.role})`,
                  })
                )
              ),
            ])
          : null,
        discussBtn,
      ]),
    ]),
    related.length
      ? el("div", { class: "related-block" }, [
          el("h3", { text: "Похожие проекты" }),
          el(
            "div",
            { class: "related-grid" },
            related.map((rel) =>
              el(
                "button",
                {
                  type: "button",
                  class: "mini-project-card",
                  dataset: { switchProject: rel.id },
                },
                [
                  el("div", { class: "mini-project-card__media" }, [
                    createImageWithFallback({
                      src: rel.cover,
                      alt: rel.coverAlt,
                      width: 640,
                      height: 400,
                      fallbackTitle: rel.title,
                      fallbackMeta: `${rel.area} м²`,
                    }),
                  ]),
                  el("p", { class: "mini-project-card__title", text: rel.title }),
                  el("p", { class: "mini-project-card__meta", text: `${rel.typeLabel}, ${rel.area} м², ${rel.city}` }),
                ]
              )
            )
          ),
        ])
      : null,
  ]);

  body.addEventListener("click", async (event) => {
    const dirBtn = event.target.closest("[data-gallery-dir]");
    if (dirBtn) {
      const delta = Number(dirBtn.dataset.galleryDir);
      frameIndex = (frameIndex + delta + project.gallery.length) % project.gallery.length;
      renderGallery(stage, caption, counter, thumbs);
      return;
    }

    const thumbBtn = event.target.closest("[data-frame-index]");
    if (thumbBtn) {
      frameIndex = Number(thumbBtn.dataset.frameIndex);
      renderGallery(stage, caption, counter, thumbs);
      return;
    }

    const hexBtn = event.target.closest("[data-copy-hex]");
    if (hexBtn) {
      const hex = hexBtn.dataset.copyHex;
      const ok = await copyText(hex);
      showToast(ok ? `Скопировано: ${hex}` : hex);
      return;
    }

    const switchBtn = event.target.closest("[data-switch-project]");
    if (switchBtn) {
      onSwitchProject?.(switchBtn.dataset.switchProject);
      return;
    }

    const designerBtn = event.target.closest("[data-book-designer]");
    if (designerBtn) {
      const d = designerById.get(designerBtn.dataset.bookDesigner);
      closeOverlay("navigate");
      if (d) {
        onDiscussProject?.({
          ...project,
          __designerId: d.id,
          __source: `дизайнер ${d.name} из проекта «${project.title}»`,
        });
      }
    }
  });

  mountFragment(modal, [
    el("div", { class: "modal__header" }, [
      el("div", { class: "modal__title-group" }, [
        el("h2", { class: "modal__title", id: "detail-modal-title", text: project.title }),
        el("p", {
          class: "modal__subtitle",
          text: `${project.typeLabel}, ${project.area} м², ${project.city}, ${style ? style.name : ""}`,
        }),
      ]),
      el("div", { class: "modal__actions" }, [favStateBtn, copyLinkBtn, closeBtn]),
    ]),
    body,
  ]);

  openOverlay(modal, {
    trigger,
    onClose,
    initialFocus: closeBtn,
    onKeydown(event) {
      if (project.gallery.length <= 1) return;
      if (event.key === "ArrowRight") {
        frameIndex = (frameIndex + 1) % project.gallery.length;
        renderGallery(stage, caption, counter, thumbs);
      } else if (event.key === "ArrowLeft") {
        frameIndex = (frameIndex - 1 + project.gallery.length) % project.gallery.length;
        renderGallery(stage, caption, counter, thumbs);
      }
    },
  });
}

export function openArticleModal(articleId, { trigger = null, onOpenProject, onDiscuss, onClose } = {}) {
  const modal = ensureModalEl();
  const article = articleById.get(articleId);
  if (!modal || !article) return;

  modal.classList.add("modal--narrow");

  const closeBtn = el("button", { type: "button", class: "icon-btn", "aria-label": "Закрыть статью" }, [icon("close")]);
  closeBtn.addEventListener("click", () => closeOverlay());

  const copyLinkBtn = el(
    "button",
    { type: "button", class: "icon-btn", "aria-label": "Скопировать ссылку на статью" },
    [icon("copy")]
  );
  copyLinkBtn.addEventListener("click", async () => {
    const ok = await copyText(window.location.href);
    showToast(ok ? "Ссылка на статью скопирована" : window.location.href);
  });

  const relatedProjects = (article.relatedProjectIds || [])
    .map((id) => projectById.get(id))
    .filter(Boolean);

  const discussBtn = el("button", {
    type: "button",
    class: "btn btn--primary",
    text: "Обсудить задачу с дизайнером",
  });
  discussBtn.addEventListener("click", () => {
    closeOverlay("navigate");
    onDiscuss?.(article);
  });

  const readerNodes = [
    createImageWithFallback({
      src: article.cover,
      alt: article.title,
      className: "article-reader__hero",
      width: 1200,
      height: 750,
      loading: "eager",
      fallbackTitle: article.title,
      fallbackMeta: article.category,
    }),
    el("p", { class: "section-lead", text: article.excerpt }),
    ...article.content.flatMap((section) => [
      el("h3", { text: section.heading }),
      ...section.paragraphs.map((p) => el("p", { text: p })),
      section.tip ? el("aside", { class: "article-reader__tip", text: section.tip }) : null,
    ]),
    relatedProjects.length
      ? el("div", { class: "related-block" }, [
          el("h3", { text: "Связанные проекты" }),
          el(
            "div",
            { class: "related-grid" },
            relatedProjects.map((proj) =>
              el(
                "button",
                {
                  type: "button",
                  class: "mini-project-card",
                  dataset: { openProject: proj.id },
                },
                [
                  el("div", { class: "mini-project-card__media" }, [
                    createImageWithFallback({
                      src: proj.cover,
                      alt: proj.coverAlt,
                      width: 600,
                      height: 375,
                      fallbackTitle: proj.title,
                      fallbackMeta: `${proj.area} м²`,
                    }),
                  ]),
                  el("p", { class: "mini-project-card__title", text: proj.title }),
                  el("p", { class: "mini-project-card__meta", text: `${proj.typeLabel}, ${proj.area} м²` }),
                ]
              )
            )
          ),
        ])
      : null,
    el("div", { style: "padding-top: 8px;" }, [discussBtn]),
  ];

  const body = el("div", { class: "modal__body" }, [el("article", { class: "article-reader" }, readerNodes)]);
  body.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-open-project]");
    if (btn) onOpenProject?.(btn.dataset.openProject);
  });

  mountFragment(modal, [
    el("div", { class: "modal__header" }, [
      el("div", { class: "modal__title-group" }, [
        el("h2", { class: "modal__title", id: "detail-modal-title", text: article.title }),
        el("p", {
          class: "modal__subtitle",
          text: `${article.category}, ${article.date}, ${article.readMinutes} мин чтения`,
        }),
      ]),
      el("div", { class: "modal__actions" }, [copyLinkBtn, closeBtn]),
    ]),
    body,
  ]);

  openOverlay(modal, { trigger, onClose, initialFocus: closeBtn });
}
