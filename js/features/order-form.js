import { STYLES } from "../data/styles.js";
import { DESIGNERS } from "../data/designers.js";
import { styleById, designerById, projectById } from "../data/indexes.js";
import { el, icon, mountFragment } from "../core/dom.js";
import { readStorage, writeStorage, removeStorage, isStorageAvailable } from "../core/storage.js";
import { ordersApi } from "../core/api.js";
import { showToast } from "../core/toast.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const SERVICES = Object.freeze([
  { id: "full", label: "Полный дизайн-проект", meta: "4 200–6 500 ₽/м², от 5 недель", rateMin: 4200, rateMax: 6500, weeks: "5–10 недель" },
  { id: "planning", label: "Планировочное решение", meta: "от 1 600 ₽/м², 1–2 недели", rateMin: 1600, rateMax: 2200, weeks: "1–2 недели" },
  { id: "supervision", label: "Авторский надзор", meta: "от 35 000 ₽/мес", fixed: "от 35 000 ₽/мес", weeks: "на срок ремонта" },
  { id: "consult", label: "Экспресс-консультация", meta: "12 000 ₽, онлайн или очно", fixed: "12 000 ₽", weeks: "90 минут" },
]);

const OBJECT_TYPES = Object.freeze([
  { id: "apartment", label: "Квартира" },
  { id: "house", label: "Частный дом" },
  { id: "apartments", label: "Апартаменты" },
  { id: "commercial", label: "Коммерческое" },
]);

const FORMATS = Object.freeze([
  { id: "online", label: "Онлайн-звонок" },
  { id: "moscow", label: "Студия в Москве" },
  { id: "spb", label: "Студия в СПб" },
]);

const TIME_SLOTS = Object.freeze(["10:00–11:00", "12:00–13:00", "15:00–16:00", "18:00–19:00"]);
const CONTACTS = Object.freeze(["Телефон", "Telegram", "WhatsApp", "Email"]);

const serviceById = new Map(SERVICES.map((s) => [s.id, s]));
const objectLabelById = new Map(OBJECT_TYPES.map((o) => [o.id, o.label]));
const formatLabelById = new Map(FORMATS.map((f) => [f.id, f.label]));

function todayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function defaultDraft() {
  return {
    service: "full",
    objectType: "apartment",
    area: "84",
    budget: "",
    styleId: "unsure",
    designerId: "",
    format: "online",
    date: "",
    slot: TIME_SLOTS[1],
    name: "",
    phone: "",
    email: "",
    contactMethod: "Телефон",
    comment: "",
    consent: false,
    refProjectId: "",
    prefillSource: "",
  };
}

function formatEstimate(draft) {
  const service = serviceById.get(draft.service) || SERVICES[0];
  if (service.fixed) {
    return { value: service.fixed, note: `Ориентир по сроку: ${service.weeks}` };
  }
  const areaNum = Number(draft.area);
  if (!Number.isFinite(areaNum) || areaNum < 15) {
    return { value: "Укажите площадь", note: "Введите от 15 до 2000 м² для ориентировочного расчёта" };
  }
  const min = Math.round((areaNum * service.rateMin) / 1000) * 1000;
  const max = Math.round((areaNum * service.rateMax) / 1000) * 1000;
  const fmt = new Intl.NumberFormat("ru-RU");
  return {
    value: `${fmt.format(min)}–${fmt.format(max)} ₽`,
    note: `Ориентир по сроку: ${service.weeks} (предварительный расчёт)`,
  };
}

function validateStep(step, draft) {
  const errors = {};
  if (step === 1) {
    if (!draft.service) errors.service = "Выберите формат услуги.";
    if (!draft.objectType) errors.objectType = "Выберите тип объекта.";
    const areaNum = Number(draft.area);
    if (!draft.area || !Number.isFinite(areaNum) || areaNum < 15 || areaNum > 2000) {
      errors.area = "Введите площадь числом от 15 до 2000 м².";
    }
  } else if (step === 2) {
    if (!draft.styleId) errors.styleId = "Выберите стиль или вариант «Пока не определился».";
    if (!draft.format) errors.format = "Выберите удобный формат встречи.";
    if (!draft.date) {
      errors.date = "Выберите желаемую дату консультации.";
    } else if (draft.date < todayIso()) {
      errors.date = "Дата не может быть в прошлом — выберите сегодняшний или будущий день.";
    }
    if (!draft.slot) errors.slot = "Выберите удобный временной слот.";
  } else if (step === 3) {
    if (draft.name.trim().length < 2) {
      errors.name = "Укажите имя — минимум два символа, чтобы мы знали, как к вам обращаться.";
    }
    const digits = draft.phone.replace(/\D/g, "");
    if (digits.length < 10) {
      errors.phone = "Проверьте номер: нужно минимум 10 цифр, например +7 999 123-45-67.";
    }
    if (draft.email.trim() && !EMAIL_RE.test(draft.email.trim())) {
      errors.email = "Похоже на опечатку в адресе. Проверьте наличие @ и домена.";
    }
    if (!draft.consent) {
      errors.consent = "Подтвердите согласие на обработку данных для связи по заявке.";
    }
  }
  return errors;
}

export function initOrderForm(store, { onOpenRequests }) {
  const root = document.getElementById("order-card");
  const favNoteEl = document.getElementById("order-favorites-note");
  if (!root) return;

  const savedDraft = readStorage("order-draft", 1, null);
  let draft = { ...defaultDraft(), ...(savedDraft && typeof savedDraft === "object" ? savedDraft : {}) };
  let step = 1; // 1, 2, 3, 4 (review), 5 (success)
  let errors = {};
  let lastOrderId = "";

  const persistDraft = () => {
    writeStorage("order-draft", 1, draft);
  };

  const renderFavNote = (state) => {
    if (!favNoteEl) return;
    if (state.favorites.size === 0) {
      favNoteEl.hidden = true;
      return;
    }
    favNoteEl.hidden = false;
    const names = Array.from(state.favorites)
      .map((id) => projectById.get(id)?.title)
      .filter(Boolean);
    const btn = el("button", {
      type: "button",
      class: "text-link text-link--on-dark",
      text: "Добавить избранные в комментарий",
    });
    btn.addEventListener("click", () => {
      const note = `Нравятся проекты: ${names.join(", ")}.`;
      if (!draft.comment.includes(note)) {
        draft.comment = draft.comment ? `${draft.comment.trim()}\n${note}` : note;
      }
      draft.prefillSource = `избранные проекты (${names.length})`;
      persistDraft();
      render();
      showToast("Избранные проекты добавлены в заявку");
    });

    mountFragment(favNoteEl, [
      el("span", { text: `В вашем избранном: ${names.join(", ")}.` }),
      btn,
    ]);
  };

  const renderErrorSummary = () => {
    const entries = Object.entries(errors);
    if (entries.length === 0) return null;
    return el(
      "div",
      { class: "error-summary", role: "alert", tabindex: "-1", id: "order-error-summary" },
      [
        el("h3", { text: errors.storage ? "Не удалось завершить заявку" : "Проверьте заполнение полей" }),
        el(
          "ul",
          {},
          entries.map(([field, msg]) =>
            el("li", {}, [
              el("a", {
                href: field.startsWith("ord-") ? `#${field}` : "#order-card",
                text: msg,
                dataset: { focusField: field.startsWith("ord-") ? field : "order-card" },
              }),
            ])
          )
        ),
      ]
    );
  };

  const makeErrorSpan = (key) =>
    el("span", {
      class: "field-error",
      id: `err-${key}`,
      text: errors[key] || "",
    });

  const renderStepper = () => {
    if (step === 5) return null;
    const labels = [
      [1, "1. О пространстве"],
      [2, "2. Стиль и время"],
      [3, "3. Контакты"],
      [4, "Проверка"],
    ];
    const widthPct = `${(step / 4) * 100}%`;
    return el("div", { class: "order-stepper" }, [
      el(
        "div",
        { class: "order-stepper__labels" },
        labels.map(([num, text]) =>
          el("span", {
            class: num === step ? "is-current" : "",
            "aria-current": num === step ? "step" : undefined,
            text,
          })
        )
      ),
      el("div", { class: "order-progress", "aria-hidden": "true" }, [
        el("div", { class: "order-progress__bar", style: `width: ${widthPct};` }),
      ]),
    ]);
  };

  const renderPrefillBanner = () => {
    if (!draft.prefillSource || step === 5) return null;
    const clearBtn = el("button", {
      type: "button",
      class: "btn btn--ghost btn--sm",
      text: "Сбросить черновик",
    });
    clearBtn.addEventListener("click", () => {
      draft = defaultDraft();
      errors = {};
      step = 1;
      removeStorage("order-draft", 1);
      render();
      showToast("Черновик заявки очищен");
    });

    return el("div", { class: "prefill-banner" }, [
      el("span", { text: `Подставлены ориентиры из: ${draft.prefillSource}` }),
      clearBtn,
    ]);
  };

  const renderStep1 = () => {
    const est = formatEstimate(draft);
    const estValue = el("span", { class: "estimate-box__value", id: "ord-est-value", text: est.value });
    const estNote = el("span", { class: "estimate-box__note", id: "ord-est-note", text: est.note });

    const areaInput = el("input", {
      id: "ord-area",
      name: "area",
      type: "number",
      class: "input tabular",
      min: "15",
      max: "2000",
      step: "1",
      value: draft.area,
      "aria-invalid": errors.area ? "true" : undefined,
      "aria-describedby": errors.area ? "err-area" : undefined,
    });
    areaInput.addEventListener("input", () => {
      draft.area = areaInput.value;
      if (errors.area) {
        delete errors.area;
        areaInput.removeAttribute("aria-invalid");
        const errNode = document.getElementById("err-area");
        if (errNode) errNode.textContent = "";
      }
      const nextEst = formatEstimate(draft);
      estValue.textContent = nextEst.value;
      estNote.textContent = nextEst.note;
      persistDraft();
    });

    const budgetSelect = el(
      "select",
      { id: "ord-budget", class: "select" },
      [
        ["", "Пока не определился"],
        ["до 3 млн ₽", "До 3 млн ₽"],
        ["3–6 млн ₽", "3–6 млн ₽"],
        ["6–10 млн ₽", "6–10 млн ₽"],
        ["от 10 млн ₽", "От 10 млн ₽"],
      ].map(([v, label]) => el("option", { value: v, selected: draft.budget === v, text: label }))
    );
    budgetSelect.addEventListener("change", () => {
      draft.budget = budgetSelect.value;
      persistDraft();
    });

    return el("div", { class: "order-step-panel" }, [
      el("fieldset", { class: "order-fieldset", id: "ord-service" }, [
        el("legend", { class: "field__legend", text: "Какая услуга нужна" }),
        el(
          "div",
          { class: "choice-grid" },
          SERVICES.map((srv) => {
            const input = el("input", {
              type: "radio",
              name: "service",
              value: srv.id,
              checked: draft.service === srv.id,
            });
            input.addEventListener("change", () => {
              draft.service = srv.id;
              persistDraft();
              const nextEst = formatEstimate(draft);
              estValue.textContent = nextEst.value;
              estNote.textContent = nextEst.note;
              render();
            });
            return el("label", { class: `choice-card ${draft.service === srv.id ? "is-checked" : ""}` }, [
              input,
              el("span", { class: "choice-card__title", text: srv.label }),
              el("span", { class: "choice-card__meta", text: srv.meta }),
            ]);
          })
        ),
        makeErrorSpan("service"),
      ]),
      el("fieldset", { class: "order-fieldset", id: "ord-objectType" }, [
        el("legend", { class: "field__legend", text: "Тип объекта" }),
        el(
          "div",
          { class: "choice-grid" },
          OBJECT_TYPES.map((obj) => {
            const input = el("input", {
              type: "radio",
              name: "objectType",
              value: obj.id,
              checked: draft.objectType === obj.id,
            });
            input.addEventListener("change", () => {
              draft.objectType = obj.id;
              persistDraft();
              render();
            });
            return el("label", { class: `choice-card ${draft.objectType === obj.id ? "is-checked" : ""}` }, [
              input,
              el("span", { class: "choice-card__title", text: obj.label }),
            ]);
          })
        ),
        makeErrorSpan("objectType"),
      ]),
      el("div", { class: "field-row" }, [
        el("div", { class: "field" }, [
          el("label", { for: "ord-area", text: "Примерная площадь, м²" }),
          areaInput,
          makeErrorSpan("area"),
        ]),
        el("div", { class: "field" }, [
          el("label", { for: "ord-budget", text: "Ориентир бюджета ремонта" }),
          budgetSelect,
        ]),
      ]),
      el("div", { class: "estimate-box" }, [
        el("div", {}, [
          el("div", { class: "estimate-box__note", text: "Предварительная оценка" }),
          estValue,
        ]),
        estNote,
      ]),
    ]);
  };

  const renderStep2 = () => {
    const styleSelect = el(
      "select",
      {
        id: "ord-styleId",
        class: "select",
        "aria-invalid": errors.styleId ? "true" : undefined,
        "aria-describedby": errors.styleId ? "err-styleId" : undefined,
      },
      [
        el("option", { value: "unsure", selected: draft.styleId === "unsure", text: "Пока не определился" }),
        ...STYLES.map((s) => el("option", { value: s.id, selected: draft.styleId === s.id, text: s.name })),
      ]
    );
    styleSelect.addEventListener("change", () => {
      draft.styleId = styleSelect.value;
      persistDraft();
    });

    const designerSelect = el(
      "select",
      { id: "ord-designerId", class: "select" },
      [
        el("option", { value: "", selected: !draft.designerId, text: "Подобрать в ателье" }),
        ...DESIGNERS.map((d) =>
          el("option", { value: d.id, selected: draft.designerId === d.id, text: `${d.name} (${d.role})` })
        ),
      ]
    );
    designerSelect.addEventListener("change", () => {
      draft.designerId = designerSelect.value;
      persistDraft();
    });

    const dateInput = el("input", {
      id: "ord-date",
      type: "date",
      class: "input tabular",
      min: todayIso(),
      value: draft.date,
      "aria-invalid": errors.date ? "true" : undefined,
      "aria-describedby": errors.date ? "err-date" : undefined,
    });
    dateInput.addEventListener("change", () => {
      draft.date = dateInput.value;
      if (errors.date) {
        delete errors.date;
        dateInput.removeAttribute("aria-invalid");
        const e = document.getElementById("err-date");
        if (e) e.textContent = "";
      }
      persistDraft();
    });

    const slotSelect = el(
      "select",
      {
        id: "ord-slot",
        class: "select tabular",
        "aria-invalid": errors.slot ? "true" : undefined,
      },
      TIME_SLOTS.map((slot) => el("option", { value: slot, selected: draft.slot === slot, text: slot }))
    );
    slotSelect.addEventListener("change", () => {
      draft.slot = slotSelect.value;
      persistDraft();
    });

    return el("div", { class: "order-step-panel" }, [
      el("div", { class: "field-row" }, [
        el("div", { class: "field" }, [
          el("label", { for: "ord-styleId", text: "Близкий стиль" }),
          styleSelect,
          makeErrorSpan("styleId"),
        ]),
        el("div", { class: "field" }, [
          el("label", { for: "ord-designerId", text: "Дизайнер" }),
          designerSelect,
        ]),
      ]),
      el("fieldset", { class: "order-fieldset", id: "ord-format" }, [
        el("legend", { class: "field__legend", text: "Формат первой встречи" }),
        el(
          "div",
          { class: "filter-group" },
          FORMATS.map((fmt) =>
            el("button", {
              type: "button",
              class: `chip ${draft.format === fmt.id ? "is-active" : ""}`,
              "aria-pressed": String(draft.format === fmt.id),
              text: fmt.label,
              dataset: { setFormat: fmt.id },
            })
          )
        ),
        makeErrorSpan("format"),
      ]),
      el("div", { class: "field-row" }, [
        el("div", { class: "field" }, [
          el("label", { for: "ord-date", text: "Желаемая дата" }),
          dateInput,
          makeErrorSpan("date"),
        ]),
        el("div", { class: "field" }, [
          el("label", { for: "ord-slot", text: "Удобное время" }),
          slotSelect,
          makeErrorSpan("slot"),
        ]),
      ]),
    ]);
  };

  const renderStep3 = () => {
    const bindInput = (key, attrs) => {
      const node = el(attrs.tag || "input", {
        ...attrs,
        tag: undefined,
        id: `ord-${key}`,
        value: draft[key],
        "aria-invalid": errors[key] ? "true" : undefined,
        "aria-describedby": errors[key] ? `err-${key}` : undefined,
      });
      if (attrs.tag === "textarea") node.value = draft[key];
      node.addEventListener("input", () => {
        draft[key] = node.value;
        if (errors[key]) {
          delete errors[key];
          node.removeAttribute("aria-invalid");
          const e = document.getElementById(`err-${key}`);
          if (e) e.textContent = "";
        }
        persistDraft();
      });
      node.addEventListener("blur", () => {
        if (!node.value.trim()) return;
        const stepErrors = validateStep(3, draft);
        if (stepErrors[key]) {
          errors[key] = stepErrors[key];
          node.setAttribute("aria-invalid", "true");
          const e = document.getElementById(`err-${key}`);
          if (e) e.textContent = stepErrors[key];
        }
      });
      return node;
    };

    const contactSelect = el(
      "select",
      { id: "ord-contactMethod", class: "select" },
      CONTACTS.map((c) => el("option", { value: c, selected: draft.contactMethod === c, text: c }))
    );
    contactSelect.addEventListener("change", () => {
      draft.contactMethod = contactSelect.value;
      persistDraft();
    });

    const consent = el("input", {
      type: "checkbox",
      id: "ord-consent",
      checked: draft.consent,
      "aria-invalid": errors.consent ? "true" : undefined,
      "aria-describedby": errors.consent ? "err-consent" : undefined,
    });
    consent.addEventListener("change", () => {
      draft.consent = consent.checked;
      if (errors.consent && draft.consent) {
        delete errors.consent;
        const e = document.getElementById("err-consent");
        if (e) e.textContent = "";
      }
      persistDraft();
    });

    return el("div", { class: "order-step-panel" }, [
      el("div", { class: "field-row" }, [
        el("div", { class: "field" }, [
          el("label", { for: "ord-name", text: "Как вас зовут" }),
          bindInput("name", { type: "text", class: "input", autocomplete: "name", placeholder: "Марина" }),
          makeErrorSpan("name"),
        ]),
        el("div", { class: "field" }, [
          el("label", { for: "ord-phone", text: "Телефон" }),
          bindInput("phone", { type: "tel", class: "input tabular", autocomplete: "tel", placeholder: "+7 999 123-45-67" }),
          makeErrorSpan("phone"),
        ]),
      ]),
      el("div", { class: "field-row" }, [
        el("div", { class: "field" }, [
          el("label", { for: "ord-email", text: "Email (необязательно)" }),
          bindInput("email", { type: "email", class: "input", autocomplete: "email", placeholder: "name@example.ru" }),
          makeErrorSpan("email"),
        ]),
        el("div", { class: "field" }, [
          el("label", { for: "ord-contactMethod", text: "Удобный способ связи" }),
          contactSelect,
        ]),
      ]),
      el("div", { class: "field" }, [
        el("label", { for: "ord-comment", text: "Коротко о задаче (необязательно)" }),
        bindInput("comment", {
          tag: "textarea",
          class: "textarea",
          rows: "4",
          placeholder: "Например: новостройка без отделки, нужна удобная кухня-гостиная и рабочее место.",
        }),
      ]),
      el("div", {}, [
        el("label", { class: "checkbox-field", for: "ord-consent" }, [
          consent,
          el("span", {
            text: "Согласен на обработку указанных данных для связи по заявке и подбору решения.",
          }),
        ]),
        makeErrorSpan("consent"),
      ]),
    ]);
  };

  const renderReview = () => {
    const srv = serviceById.get(draft.service);
    const styleName = draft.styleId === "unsure" ? "Пока не определился" : styleById.get(draft.styleId)?.name || draft.styleId;
    const designerName = draft.designerId ? designerById.get(draft.designerId)?.name || draft.designerId : "Подобрать в ателье";
    const est = formatEstimate(draft);

    const makeBlock = (title, editStep, pairs) =>
      el("div", { class: "review-block" }, [
        el("div", { class: "review-block__head" }, [
          el("h3", { class: "review-block__title", text: title }),
          el("button", {
            type: "button",
            class: "text-link",
            dataset: { gotoStep: String(editStep) },
            text: "Изменить",
          }),
        ]),
        el(
          "dl",
          {},
          pairs.flatMap(([k, v]) => [el("dt", { text: k }), el("dd", { text: v || "—" })])
        ),
      ]);

    return el("div", { class: "order-review" }, [
      makeBlock("О пространстве", 1, [
        ["Услуга", srv ? srv.label : draft.service],
        ["Тип объекта", objectLabelById.get(draft.objectType) || draft.objectType],
        ["Площадь", `${draft.area} м²`],
        ["Бюджет ремонта", draft.budget || "Пока не указан"],
        ["Оценка", est.value],
      ]),
      makeBlock("Стиль и время", 2, [
        ["Стиль", styleName],
        ["Дизайнер", designerName],
        ["Формат встречи", formatLabelById.get(draft.format) || draft.format],
        ["Дата и время", `${draft.date}, ${draft.slot}`],
      ]),
      makeBlock("Контакты", 3, [
        ["Имя", draft.name],
        ["Телефон", draft.phone],
        ["Email", draft.email || "Не указан"],
        ["Способ связи", draft.contactMethod],
        ["Комментарий", draft.comment || "Без комментария"],
      ]),
    ]);
  };

  const renderSuccess = () => {
    const openBtn = el("button", {
      type: "button",
      class: "btn btn--primary",
      text: "Открыть «Мои заявки»",
    });
    openBtn.addEventListener("click", () => onOpenRequests());

    const newBtn = el("button", {
      type: "button",
      class: "btn btn--outline",
      text: "Создать новую заявку",
    });
    newBtn.addEventListener("click", () => {
      draft = defaultDraft();
      errors = {};
      step = 1;
      render();
    });

    return el("div", { class: "order-success", role: "status", "aria-live": "polite" }, [
      el("span", { class: "status-tag status-tag--success" }, [
        icon("check", "icon--sm"),
        "Заявка отправлена",
      ]),
      el("h3", { class: "order-success__title", text: `Заявка ${lastOrderId} создана` }),
      el("p", {
        class: "section-lead",
        text: "Заявка отправлена в ателье. Менеджер свяжется с вами по указанному способу связи; статус также доступен в разделе «Мои заявки».",
      }),
      el("div", { class: "filter-group" }, [openBtn, newBtn]),
    ]);
  };

  const renderActions = () => {
    if (step === 5) return null;
    const backBtn =
      step > 1
        ? el("button", {
            type: "button",
            class: "btn btn--outline",
            dataset: { gotoStep: String(step - 1) },
            text: "Назад",
          })
        : el("span", {});

    const nextLabel =
      step === 1
        ? "Далее: стиль и время"
        : step === 2
        ? "Далее: контакты"
        : step === 3
        ? "Проверить заявку"
        : "Отправить заявку";

    const nextBtn = el("button", {
      type: "button",
      class: "btn btn--primary",
      dataset: { stepNext: "true" },
      text: nextLabel,
    });

    return el("div", { class: "order-actions" }, [backBtn, nextBtn]);
  };

  const handleNext = async () => {
    if (step <= 3) {
      const stepErrors = validateStep(step, draft);
      if (Object.keys(stepErrors).length > 0) {
        errors = stepErrors;
        render();
        document.getElementById("order-error-summary")?.focus();
        return;
      }
      errors = {};
      step += 1;
      render();
      return;
    }

    if (step === 4 && errors.storage) {
      const nextOrders = [
        {
          id: lastOrderId,
          status: "Ожидает сохранения",
          rawDraft: { ...draft },
        },
        ...store.getState().orders,
      ].slice(0, 20);
      const retried = writeStorage("orders", 1, nextOrders);
      if (!retried) {
        errors = { storage: "Не удалось сохранить заявку в браузере. Проверьте доступ к хранилищу или освободите место и повторите." };
        render();
        document.getElementById("order-error-summary")?.focus();
        return;
      }
      store.setState({ orders: nextOrders });
      removeStorage("order-draft", 1);
      errors = {};
      step = 5;
      render();
      showToast(`Заявка ${lastOrderId} сохранена локально`);
      return;
    }

    if (step === 4) {
      const allErrors = {
        ...validateStep(1, draft),
        ...validateStep(2, draft),
        ...validateStep(3, draft),
      };
      if (Object.keys(allErrors).length > 0) {
        errors = { ...allErrors };
        step = Object.keys(validateStep(1, draft)).length ? 1 : Object.keys(validateStep(2, draft)).length ? 2 : 3;
        render();
        document.getElementById("order-error-summary")?.focus();
        return;
      }

      const id = lastOrderId || `VS-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;
      lastOrderId = id;
      const record = {
        id,
        createdAt: new Date().toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" }),
        status: "Новая",
        service: serviceById.get(draft.service)?.label || draft.service,
        objectType: objectLabelById.get(draft.objectType) || draft.objectType,
        area: draft.area,
        budget: draft.budget,
        styleId: draft.styleId,
        styleName: draft.styleId === "unsure" ? "Пока не определился" : styleById.get(draft.styleId)?.name || draft.styleId,
        designerId: draft.designerId,
        designerName: draft.designerId ? designerById.get(draft.designerId)?.name || draft.designerId : "Подобрать в ателье",
        format: formatLabelById.get(draft.format) || draft.format,
        date: draft.date,
        slot: draft.slot,
        name: draft.name.trim(),
        phone: draft.phone.trim(),
        email: draft.email.trim(),
        contactMethod: draft.contactMethod,
        comment: draft.comment.trim(),
        rawDraft: { ...draft },
      };

      // Server is the source of truth; fall back to local storage when offline.
      const serverRes = await ordersApi.create({ ...draft, refProjectId: draft.refProjectId });
      let savedOnline = false;
      if (serverRes.ok && serverRes.data?.order) {
        savedOnline = true;
        const order = serverRes.data.order;
        record.id = order.id || id;
        record.status = serverRes.data.statusLabel || "Новая";
      }
      const nextOrders = [record, ...store.getState().orders].slice(0, 20);
      if (!savedOnline) {
        const saved = writeStorage("orders", 1, nextOrders);
        if (!saved) {
          errors = {
            storage: "Не удалось сохранить заявку. Проверьте подключение к серверу или доступ к браузерному хранилищу.",
          };
          step = 4;
          render();
          document.getElementById("order-error-summary")?.focus();
          showToast("Не удалось сохранить заявку — данные остаются в черновике");
          return;
        }
      }
      store.setState({ orders: nextOrders });
      removeStorage("order-draft", 1);
      errors = {};
      step = 5;
      render();
      showToast(savedOnline ? `Заявка ${record.id} отправлена` : `Заявка ${id} сохранена локально`);
    }
  };

  function render() {
    const content =
      step === 1
        ? renderStep1()
        : step === 2
        ? renderStep2()
        : step === 3
        ? renderStep3()
        : step === 4
        ? renderReview()
        : renderSuccess();

    mountFragment(root, [
      renderStepper(),
      renderPrefillBanner(),
      renderErrorSummary(),
      content,
      renderActions(),
    ]);
  }

  root.addEventListener("click", (event) => {
    const focusLink = event.target.closest("[data-focus-field]");
    if (focusLink) {
      event.preventDefault();
      document.getElementById(focusLink.dataset.focusField)?.focus();
      return;
    }

    const fmtBtn = event.target.closest("[data-set-format]");
    if (fmtBtn) {
      draft.format = fmtBtn.dataset.setFormat;
      persistDraft();
      render();
      return;
    }

    const gotoBtn = event.target.closest("[data-goto-step]");
    if (gotoBtn) {
      errors = {};
      step = Number(gotoBtn.dataset.gotoStep) || 1;
      render();
      return;
    }

    const nextBtn = event.target.closest("[data-step-next]");
    if (nextBtn) {
      handleNext();
    }
  });

  renderFavNote(store.getState());
  store.subscribe("favorites", renderFavNote);
  render();

  return {
    prefill(payload = {}) {
      const next = { ...draft };
      if (payload.service && serviceById.has(payload.service)) next.service = payload.service;
      if (payload.objectType && objectLabelById.has(payload.objectType)) next.objectType = payload.objectType;
      if (payload.area) next.area = String(payload.area);
      if (payload.budget != null) next.budget = payload.budget;
      if (payload.styleId && (payload.styleId === "unsure" || styleById.has(payload.styleId))) {
        next.styleId = payload.styleId;
      }
      if (payload.designerId !== undefined) next.designerId = payload.designerId;
      if (payload.refProjectId) next.refProjectId = payload.refProjectId;
      if (payload.comment) next.comment = payload.comment;
      if (payload.source) next.prefillSource = payload.source;

      draft = next;
      errors = {};
      step = payload.targetStep || 1;
      persistDraft();
      render();
    },
  };
}
