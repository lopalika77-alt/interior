import { ASSISTANT_KB, QUICK_PROMPTS, SYNONYMS } from "../data/assistant-kb.js";
import { el, icon, mountFragment } from "../core/dom.js";
import { readStorage, writeStorage, removeStorage } from "../core/storage.js";
import { showToast } from "../core/toast.js";

const WELCOME_MSG = Object.freeze({
  role: "bot",
  text: "Привет! Я помощник ателье «Внутренний свет». Помогу с выбором стиля, подскажу по срокам, бюджету, этапам и команде — просто напишите, что вас интересует.",
  actions: [],
});

const SMALL_TALK = [
  {
    id: "greeting",
    re: /^(привет|здравствуй|здравствуйте|добрый день|добрый вечер|доброе утро|хай|hello|hi|ку)(?![а-яёa-z])/i,
    replies: [
      "Здравствуйте! Чем могу помочь: подобрать стиль, рассчитать бюджет или рассказать о сроках?",
      "Привет! Рад видеть. Хотите обсудить проект, стиль или записаться на консультацию?",
      "Здравствуйте! Подскажу по планировке, материалам, срокам и стоимости — с чего начнём?",
    ],
  },
  {
    id: "thanks",
    re: /(спасибо|благодар|отлично|супер|класс|понял|поняла)/i,
    replies: [
      "Пожалуйста! Если остались вопросы — я рядом.",
      "Рад был помочь! Могу подсказать ещё по стилям или записать вас на консультацию.",
      "На здоровье! Возвращайтесь, если появятся вопросы о проекте.",
    ],
  },
  {
    id: "bye",
    re: /(^|\s)(пока|до свидания|прощай|всего доброго)(?![а-яёa-z])/i,
    replies: [
      "До встречи! Хорошего дня.",
      "Всегда рады помочь — заходите ещё.",
    ],
  },
  {
    id: "capabilities",
    re: /(что ты умеешь|чем можешь помочь|что можешь|кто ты|ты бот|ты человек)/i,
    replies: [
      "Я консультант ателье: рассказываю о стилях и проектах, подбираю примеры, считаю ориентировочный бюджет и помогаю записаться на консультацию. Спросите, например: «Хочу тихий минимализм в двушке».",
    ],
  },
  {
    id: "price-intent",
    re: /(сколько будет стоить|во что обойдётся|посчитать|рассчитать|ориентир)/i,
    replies: [
      "Для ориентира: полный проект — 4 200–6 500 ₽/м², планировочное решение — от 1 600 ₽/м². Точную оценку дам, если назовёте площадь и тип объекта.",
    ],
  },
  {
    id: "style-help",
    re: /(не знаю какой|что выбрать|мечусь|не могу выбрать|какой стиль)/i,
    replies: [
      "Давайте сузим круг: опишите, какая вам ближе атмосфера — тихая и светлая, тёплый натуральный или выразительный индустриальный? Могу также показать подборку по вкусу.",
    ],
  },
];

function pickReply(list) {
  return list[Math.floor(Math.random() * list.length)];
}

const AREA_RE = /(\d{2,4})\s*(?:м2|м²|кв\.?\s*м|метр|квадрат)/i;

function normalizeText(raw) {
  return raw
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractContext(raw, prev = {}) {
  const norm = normalizeText(raw);
  const next = { ...prev };

  const areaMatch = raw.match(AREA_RE);
  if (areaMatch) {
    const num = Number(areaMatch[1]);
    if (num >= 15 && num <= 2000) next.area = String(num);
  }

  if (/(минимализ|спокойн|чист)/.test(norm)) next.styleId = "minimal";
  else if (/(классик|молдинг|латун)/.test(norm)) next.styleId = "classic";
  else if (/(лофт|кирпич|бетон)/.test(norm)) next.styleId = "loft";
  else if (/(эко|биофил|растени|природ)/.test(norm)) next.styleId = "eco";
  else if (/(джапанд|япон|керамик)/.test(norm)) next.styleId = "japandi";

  if (/(дом|коттедж|загород)/.test(norm)) next.objectType = "house";
  else if (/(апартамент)/.test(norm)) next.objectType = "apartments";
  else if (/(квартир|двушк|однушк|трешк|студи)/.test(norm)) next.objectType = "apartment";

  if (/анна/.test(norm)) next.designerId = "anna-vetrova";
  else if (/кирилл/.test(norm)) next.designerId = "kirill-kovalev";
  else if (/лили/.test(norm)) next.designerId = "liliya-safina";
  else if (/марк/.test(norm)) next.designerId = "mark-orlov";

  return next;
}

function expandTokens(norm) {
  const tokens = norm.split(" ").filter((t) => t.length >= 2);
  const expanded = new Set(tokens);
  for (const [canon, variants] of Object.entries(SYNONYMS)) {
    for (const token of tokens) {
      if (token.includes(canon) || variants.some((v) => token.includes(v) || norm.includes(v))) {
        expanded.add(canon);
      }
    }
  }
  return Array.from(expanded);
}

function searchKB(query) {
  const norm = normalizeText(query);
  if (!norm) return null;
  const tokens = expandTokens(norm);
  const hasDuration = /(время|времен|срок|долго|быстр|когда|недел|месяц|длит)/.test(norm);
  const hasPrice = /(стоимост|цена|стоит|бюджет|прайс|руб|дорог|расцен)/.test(norm);

  let best = null;
  let bestScore = 0;

  for (const entry of ASSISTANT_KB) {
    let score = 0;
    const titleNorm = normalizeText(entry.title);
    const bodyNorm = normalizeText(`${entry.answer} ${(entry.bullets || []).join(" ")}`);

    for (const tag of entry.tags) {
      if (norm.includes(tag)) score += 8;
      else if (tokens.some((t) => t === tag)) score += 5;
    }

    for (const token of tokens) {
      if (token.length < 3) continue;
      if (titleNorm.includes(token)) score += 3;
      if (bodyNorm.includes(token)) score += 1;
    }

    // «Сколько» — общий вопросительный маркер и не должен перевешивать тему.
    if (entry.id === "kb-price" && !hasPrice) score -= 12;
    if (entry.id === "kb-timeline" && hasDuration && !hasPrice) score += 14;
    if (entry.id === "kb-price" && hasPrice && !hasDuration) score += 14;
    if (entry.id === "kb-timeline" && hasDuration && hasPrice) score += 6;

    if (score > bestScore) {
      bestScore = score;
      best = entry;
    }
  }

  return bestScore >= 4 ? best : null;
}

export function initAssistant({ onAction, onTransferContext }) {
  const root = document.getElementById("assistant-root");
  if (!root) return { open() {}, close() {} };

  const stored = readStorage("chat", 1, null);
  let messages = Array.isArray(stored?.messages) && stored.messages.length ? stored.messages : [WELCOME_MSG];
  let context = stored?.context && typeof stored.context === "object" ? stored.context : {};
  let isOpen = false;
  let lastTrigger = null;

  const persist = () => {
    writeStorage("chat", 1, { messages: messages.slice(-24), context });
  };

  const launcher = el(
    "button",
    {
      type: "button",
      class: "assistant-launcher",
      id: "assistant-launcher",
      "aria-expanded": "false",
      "aria-controls": "assistant-panel",
    },
    [icon("chat"), el("span", { text: "Консультант" })]
  );

  const panel = el("section", {
    class: "assistant-panel",
    id: "assistant-panel",
    role: "dialog",
    "aria-label": "Консультант ателье",
    hidden: true,
  });

  const renderPanel = () => {
    const clearBtn = el(
      "button",
      {
        type: "button",
        class: "icon-btn icon-btn--on-dark",
        "aria-label": "Очистить историю чата",
        title: "Очистить чат",
      },
      [icon("trash", "icon--sm")]
    );
    clearBtn.addEventListener("click", () => {
      messages = [WELCOME_MSG];
      context = {};
      removeStorage("chat", 1);
      renderMessages();
      showToast("История чата очищена");
    });

    const closeBtn = el(
      "button",
      {
        type: "button",
        class: "icon-btn icon-btn--on-dark",
        "aria-label": "Закрыть консультанта",
      },
      [icon("close")]
    );
    closeBtn.addEventListener("click", () => close());

    const messagesEl = el("div", {
      class: "assistant-messages",
      id: "assistant-messages",
      role: "log",
      "aria-live": "polite",
      "aria-relevant": "additions text",
    });

    const promptsEl = el(
      "div",
      { class: "assistant-prompts" },
      QUICK_PROMPTS.map((q) =>
        el("button", {
          type: "button",
          class: "chip chip--compact chip--tag-link",
          dataset: { quickPrompt: q },
          text: q,
        })
      )
    );

    const contextBar = el("div", { class: "assistant-context-bar", id: "assistant-context-bar", hidden: true });

    const textarea = el("textarea", {
      id: "assistant-input",
      rows: "1",
      placeholder: "Спросите про стиль, сроки, бюджет...",
      "aria-label": "Сообщение консультанту",
    });

    const sendBtn = el(
      "button",
      { type: "submit", class: "icon-btn", "aria-label": "Отправить сообщение" },
      [icon("send")]
    );

    const form = el("form", { class: "assistant-form" }, [textarea, sendBtn]);

    // IME-safe Enter handling per ui-ux-pro-max
    textarea.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      if (event.isComposing || event.keyCode === 229) return;
      if (!event.repeat) form.requestSubmit();
    });

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const text = textarea.value.trim();
      if (!text) return;
      textarea.value = "";
      ask(text);
    });

    mountFragment(panel, [
      el("header", { class: "assistant-panel__header" }, [
        el("div", {}, [
          el("h2", { class: "assistant-panel__title", text: "Помощник ателье" }),
          el("p", { class: "assistant-panel__subtitle", text: "Онлайн-консультант ателье" }),
        ]),
        el("div", { class: "assistant-panel__tools" }, [clearBtn, closeBtn]),
      ]),
      messagesEl,
      promptsEl,
      contextBar,
      form,
    ]);

    renderMessages();
  };

  const renderMessages = () => {
    const messagesEl = panel.querySelector("#assistant-messages");
    const contextBar = panel.querySelector("#assistant-context-bar");
    if (!messagesEl) return;

    const nodes = messages.map((msg) => {
      if (msg.role === "user") {
        return el("div", { class: "chat-msg chat-msg--user", text: msg.text });
      }
      return el("div", { class: "chat-msg chat-msg--bot" }, [
        el("p", { text: msg.text }),
        Array.isArray(msg.bullets) && msg.bullets.length
          ? el("ul", {}, msg.bullets.map((b) => el("li", { text: b })))
          : null,
        Array.isArray(msg.actions) && msg.actions.length
          ? el(
              "div",
              { class: "chat-msg__actions" },
              msg.actions.map((act, idx) =>
                el("button", {
                  type: "button",
                  class: "chat-action-btn",
                  dataset: { actionJson: JSON.stringify(act), idx: String(idx) },
                  text: act.label,
                })
              )
            )
          : null,
      ]);
    });

    mountFragment(messagesEl, nodes);
    messagesEl.scrollTop = messagesEl.scrollHeight;

    if (contextBar) {
      const hasUserMsg = messages.some((m) => m.role === "user");
      contextBar.hidden = !hasUserMsg;
      if (hasUserMsg) {
        const parts = [];
        if (context.area) parts.push(`${context.area} м²`);
        if (context.objectType === "house") parts.push("дом");
        else if (context.objectType === "apartment") parts.push("квартира");
        else if (context.objectType === "apartments") parts.push("апартаменты");
        const transferBtn = el("button", {
          type: "button",
          class: "text-link",
          text: "Перенести в заявку",
        });
        transferBtn.addEventListener("click", () => {
          const userSummary = messages
            .filter((m) => m.role === "user")
            .slice(-3)
            .map((m) => m.text)
            .join("; ");
          close();
          onTransferContext({
            ...context,
            comment: userSummary ? `Из диалога с консультантом: ${userSummary}` : "",
            source: "консультант ателье",
          });
        });
        mountFragment(contextBar, [
          el("span", { text: parts.length ? `Контекст: ${parts.join(", ")}` : "Готово к переносу" }),
          transferBtn,
        ]);
      }
    }
  };

  const createBotReply = (question) => {
    const raw = question.trim();
    for (const item of SMALL_TALK) {
      if (item.re.test(raw)) {
        return { role: "bot", text: pickReply(item.replies), actions: [] };
      }
    }

    const match = searchKB(question);
    if (match) {
      const answer = match.answer;
      return {
        role: "bot",
        text: answer,
        bullets: match.bullets || [],
        actions: match.actions || [],
      };
    }

    // Fallback: try to infer the theme from loose keywords so the reply still feels personal.
    const norm = normalizeText(raw);
    const triggers = [];
    if (/семь|ребен|дет|кот|собак|питом/.test(norm)) triggers.push("рассказать, как мы учитываем состав семьи и домашних питомцев");
    if (/свет|люстр|лампа|подсветк/.test(norm)) triggers.push("подсказать по сценариям света");
    if (/материал|дерев|камен|плитк|пол/.test(norm)) triggers.push("помочь выбрать материалы");
    if (/ремонт|строит|бригад/.test(norm)) triggers.push("рассказать про авторский надзор");

    const hint = triggers.length ? ` Например, могу ${triggers.slice(0, 2).join(" или ")}.` : "";
    const reply = pickReply([
      `Интересный вопрос! Я лучше всего разбираюсь в темах ателье: стили, сроки, бюджет, этапы и запись на консультацию.${hint}`,
      `Точного ответа в базе не нашлось, но давайте разберёмся вместе. Спросите про стиль, стоимость, сроки или конкретный проект — и я помогу.${hint}`,
      `Хм, такого я пока не знаю. Но если речь о жизни в доме — подскажу, как устроить хранение, свет и материалы.${hint}`,
    ]);
    return {
      role: "bot",
      text: reply,
      actions: [
        { label: "Перейти к форме заявки", type: "jump-order" },
        { label: "Смотреть каталог проектов", type: "scroll", target: "#projects" },
      ],
    };
  };

  const ask = (question) => {
    messages.push({ role: "user", text: question });
    context = extractContext(question, context);

    // Show a brief typing indicator, then deliver the reply.
    const messagesEl = panel.querySelector("#assistant-messages");
    if (messagesEl) {
      const typing = el("div", { class: "chat-msg chat-msg--bot chat-msg--typing", id: "assistant-typing" }, [
        el("span", { class: "typing-dots", "aria-label": "Печатает…" }, [
          el("span", {}),
          el("span", {}),
          el("span", {}),
        ]),
      ]);
      messagesEl.append(typing);
      messagesEl.scrollTop = messagesEl.scrollHeight;
    }

    window.setTimeout(() => {
      const reply = createBotReply(question);
      messages.push(reply);
      persist();
      renderMessages();
    }, 420);
  };

  const open = (trigger = null) => {
    if (isOpen) return;
    isOpen = true;
    lastTrigger = trigger || document.activeElement;
    launcher.classList.add("is-hidden");
    launcher.setAttribute("aria-expanded", "true");
    panel.hidden = false;
    if (!panel.children.length) renderPanel();
    requestAnimationFrame(() => panel.classList.add("is-open"));
    window.setTimeout(() => panel.querySelector("#assistant-input")?.focus({ preventScroll: true }), 40);
  };

  const close = () => {
    if (!isOpen) return;
    isOpen = false;
    panel.classList.remove("is-open");
    launcher.classList.remove("is-hidden");
    launcher.setAttribute("aria-expanded", "false");
    window.setTimeout(() => {
      if (!isOpen) panel.hidden = true;
    }, 240);
    if (lastTrigger && typeof lastTrigger.focus === "function" && lastTrigger.isConnected) {
      lastTrigger.focus({ preventScroll: true });
    }
  };

  launcher.addEventListener("click", () => open(launcher));

  panel.addEventListener("click", (event) => {
    const quick = event.target.closest("[data-quick-prompt]");
    if (quick) {
      ask(quick.dataset.quickPrompt);
      return;
    }

    const actBtn = event.target.closest("[data-action-json]");
    if (actBtn) {
      try {
        const act = JSON.parse(actBtn.dataset.actionJson);
        close();
        onAction(act, context);
      } catch {
        // Ignore malformed action payload
      }
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && isOpen) {
      event.preventDefault();
      close();
    }
  });

  mountFragment(root, [launcher, panel]);

  return {
    open,
    close,
    refresh() {
      if (isOpen) renderPanel();
    },
  };
}
