export function initHeader(store) {
  const header = document.getElementById("site-header");
  const sentinel = document.getElementById("hero-sentinel");
  const menuToggle = document.getElementById("menu-toggle");
  const mainNav = document.getElementById("main-nav");
  const savedBadge = document.getElementById("header-saved-badge");
  const navLinks = Array.from(document.querySelectorAll(".main-nav__link[href^='#']"));

  // Solid header toggle via IntersectionObserver (no scroll listener thrashing)
  if (header && sentinel && "IntersectionObserver" in window) {
    const observer = new IntersectionObserver(
      ([entry]) => {
        header.classList.toggle("is-solid", !entry.isIntersecting);
      },
      { threshold: 0 }
    );
    observer.observe(sentinel);
  } else if (header) {
    header.classList.add("is-solid");
  }

  // Active nav section highlighting via IntersectionObserver
  if (navLinks.length > 0 && "IntersectionObserver" in window) {
    const linkById = new Map();
    const sections = [];
    for (const link of navLinks) {
      const id = link.getAttribute("href").slice(1);
      const sec = document.getElementById(id);
      if (sec) {
        linkById.set(id, link);
        sections.push(sec);
      }
    }

    const navObserver = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (!visible) return;
        const activeLink = linkById.get(visible.target.id);
        for (const link of navLinks) {
          link.classList.toggle("is-current", link === activeLink);
        }
      },
      { rootMargin: "-35% 0px -55% 0px", threshold: [0, 0.2, 0.5] }
    );
    for (const sec of sections) navObserver.observe(sec);
  }

  // Mobile menu using matchMedia instead of resize listener
  if (menuToggle && mainNav) {
    const desktopMedia = window.matchMedia("(min-width: 761px)");
    const setMenu = (open) => {
      menuToggle.setAttribute("aria-expanded", String(open));
      menuToggle.setAttribute("aria-label", open ? "Закрыть меню" : "Открыть меню");
      mainNav.classList.toggle("is-open", open);
      document.body.classList.toggle("is-locked", open);
    };

    menuToggle.addEventListener("click", () => {
      setMenu(menuToggle.getAttribute("aria-expanded") !== "true");
    });

    mainNav.addEventListener("click", (event) => {
      if (event.target.closest("a, button")) setMenu(false);
    });

    desktopMedia.addEventListener("change", (event) => {
      if (event.matches) setMenu(false);
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && mainNav.classList.contains("is-open")) {
        setMenu(false);
        menuToggle.focus();
      }
    });
  }

  // Sync saved counter badge (favorites + orders)
  const renderBadge = (state) => {
    if (!savedBadge) return;
    const total = state.favorites.size + state.orders.length;
    savedBadge.textContent = String(total);
    savedBadge.hidden = total === 0;
  };

  renderBadge(store.getState());
  store.subscribe(["favorites", "orders"], renderBadge);
}
