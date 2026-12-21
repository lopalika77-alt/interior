import { authApi } from "../core/api.js";
import { el, icon, mountFragment } from "../core/dom.js";
import { openOverlay, closeOverlay } from "../core/overlay.js";
import { showToast } from "../core/toast.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function initAccount({ onAuthChange } = {}) {
  const modal = document.getElementById("auth-modal");
  const headerBtn = document.getElementById("header-account-btn");
  const headerLabel = document.getElementById("header-account-label");

  let mode = "login";
  let user = null;
  let registrationEnabled = false;
  let error = "";
  let busy = false;

  let adminLink = null;
  const ensureAdminLink = () => {
    const tools = document.querySelector(".header-tools");
    if (!tools) return;
    if (user?.role === "admin") {
      if (!adminLink) {
        adminLink = el("a", {
          class: "header-saved-btn header-admin-link",
          href: "./admin",
          text: "Админка",
        });
        tools.insertBefore(adminLink, tools.firstChild);
      }
    } else if (adminLink) {
      adminLink.remove();
      adminLink = null;
    }
  };

  const notify = () => {
    document.documentElement.dataset.auth = user ? "in" : "out";
    ensureAdminLink();
    if (headerLabel) headerLabel.textContent = user ? user.name.split(" ")[0] : "Войти";
    if (headerBtn) {
      headerBtn.setAttribute(
        "aria-label",
        user ? `Личный кабинет: ${user.name}` : "Войти в личный кабинет"
      );
    }
    onAuthChange?.(user);
  };

  const setUser = (next) => {
    user = next;
    notify();
  };

  const renderSuccess = () => {
    const logoutBtn = el("button", {
      type: "button",
      class: "btn btn--outline",
      text: "Выйти",
    });
    logoutBtn.addEventListener("click", async () => {
      await authApi.logout();
      setUser(null);
      closeOverlay();
      showToast("Вы вышли из аккаунта");
    });

    const closeBtn = el("button", { type: "button", class: "icon-btn", "aria-label": "Закрыть окно" }, [icon("close")]);
    closeBtn.addEventListener("click", () => closeOverlay());

    mountFragment(modal, [
      el("header", { class: "auth-modal__head" }, [
        el("h2", { class: "auth-modal__title", id: "auth-modal-title", text: `Здравствуйте, ${user.name}` }),
        closeBtn,
      ]),
      el("p", { class: "section-lead", text: `Email: ${user.email}` }),
      el("p", {
        class: "section-lead",
        text: "Избранное, заявки и история диалога с консультантом синхронизируются с вашим аккаунтом.",
      }),
      el("div", { class: "auth-modal__actions" }, [logoutBtn]),
    ]);
  };

  const renderForm = () => {
    if (!registrationEnabled) mode = "login";
    const title = mode === "login" ? "Вход в личный кабинет" : "Регистрация";
    const submitLabel = mode === "login" ? "Войти" : "Создать аккаунт";
    const switchLabel =
      mode === "login" ? "Нет аккаунта? Зарегистрироваться" : "Уже есть аккаунт? Войти";

    const emailInput = el("input", {
      id: "auth-email",
      class: "input",
      type: "email",
      name: "email",
      autocomplete: "email",
      placeholder: "name@example.ru",
      required: true,
    });
    const nameInput = el("input", {
      id: "auth-name",
      class: "input",
      type: "text",
      name: "name",
      autocomplete: "name",
      placeholder: "Как к вам обращаться",
      required: true,
    });
    const passwordInput = el("input", {
      id: "auth-password",
      class: "input",
      type: "password",
      name: "password",
      autocomplete: mode === "login" ? "current-password" : "new-password",
      placeholder: "Минимум 6 символов",
      minlength: "6",
      required: true,
    });

    const errorNode = el("p", { class: "field-error", role: "alert", text: error });

    const submitBtn = el("button", {
      type: "submit",
      class: "btn btn--primary",
      text: busy ? "Подождите…" : submitLabel,
      disabled: busy ? true : undefined,
    });

    const switchBtn = registrationEnabled
      ? el("button", { type: "button", class: "text-link", text: switchLabel })
      : null;
    switchBtn?.addEventListener("click", () => {
      mode = mode === "login" ? "register" : "login";
      error = "";
      render();
    });

    const form = el("form", { class: "auth-form" }, [
      el("div", { class: "field" }, [
        el("label", { class: "field__label", for: "auth-email", text: "Email" }),
        emailInput,
      ]),
      mode === "register"
        ? el("div", { class: "field" }, [
            el("label", { class: "field__label", for: "auth-name", text: "Имя" }),
            nameInput,
          ])
        : null,
      el("div", { class: "field" }, [
        el("label", { class: "field__label", for: "auth-password", text: "Пароль" }),
        passwordInput,
      ]),
      errorNode,
      submitBtn,
      switchBtn,
    ]);

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (busy) return;
      error = "";
      const email = emailInput.value.trim().toLowerCase();
      const name = nameInput.value.trim();
      const password = passwordInput.value;

      if (!EMAIL_RE.test(email)) {
        error = "Укажите корректный email.";
      } else if (mode === "register" && name.length < 2) {
        error = "Укажите имя (минимум 2 символа).";
      } else if (password.length < 6) {
        error = "Пароль должен быть не короче 6 символов.";
      }

      if (error) {
        errorNode.textContent = error;
        return;
      }

      busy = true;
      render();
      const res =
        mode === "login"
          ? await authApi.login({ email, password })
          : await authApi.register({ email, name, password });
      busy = false;

      if (!res.ok) {
        error = res.offline
          ? "Сервер недоступен. Запустите портал через tools\\start-portal.ps1."
          : res.data?.error || "Не удалось выполнить действие.";
        render();
        return;
      }

      setUser(res.data.user);
      showToast(mode === "login" ? "Вы вошли в аккаунт" : "Аккаунт создан");
      renderSuccess();
    });

    const closeBtn = el("button", { type: "button", class: "icon-btn", "aria-label": "Закрыть окно" }, [icon("close")]);
    closeBtn.addEventListener("click", () => closeOverlay());

    mountFragment(modal, [
      el("header", { class: "auth-modal__head" }, [
        el("h2", { class: "auth-modal__title", id: "auth-modal-title", text: title }),
        closeBtn,
      ]),
      !registrationEnabled
        ? el("p", {
            class: "section-lead",
            text: "Создание аккаунтов временно отключено; восстановление пароля по email пока недоступно.",
          })
        : null,
      form,
    ]);
  };

  function render() {
    if (!modal) return;
    if (user) renderSuccess();
    else renderForm();
  }

  const open = (nextMode = "login") => {
    if (!modal) return;
    if (nextMode === "register" && !registrationEnabled) mode = "login";
    else if (nextMode === "login" || nextMode === "register") mode = nextMode;
    error = "";
    render();
    openOverlay(modal, { trigger: headerBtn });
  };

  document.addEventListener("click", (event) => {
    const trigger = event.target.closest("[data-open-auth]");
    if (!trigger) return;
    if (user) {
      open("login");
    } else {
      open(trigger.dataset.openAuth || "login");
    }
  });

  authApi.config().then((res) => {
    registrationEnabled = res.ok && res.data?.registrationEnabled === true;
    if (!registrationEnabled && mode === "register") {
      mode = "login";
      error = "";
    }
    render();
  });

  // Initial session check
  authApi.me().then((res) => {
    if (res.ok && res.data?.user) {
      setUser(res.data.user);
    } else {
      notify();
    }
  });

  return { open, getUser: () => user, setUser };
}
