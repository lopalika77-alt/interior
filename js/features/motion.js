export function initMotion() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const revealTargets = document.querySelectorAll(
    ".quick-start__layout, .section-heading, .styles-table, .process-grid, .designer-grid, .journal-layout, .review-featured, .faq-layout, .order-grid"
  );

  if (!("IntersectionObserver" in window)) return;

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("is-revealed");
        observer.unobserve(entry.target);
      }
    },
    { threshold: 0.12, rootMargin: "0px 0px -4% 0px" }
  );

  revealTargets.forEach((target) => {
    target.classList.add("motion-reveal");
    observer.observe(target);
  });

  const projectGrid = document.getElementById("project-grid");
  if (!projectGrid) return;

  const animateProjectCards = () => {
    Array.from(projectGrid.children).forEach((card, index) => {
      if (!card.classList.contains("project-card")) return;
      card.classList.remove("motion-card");
      card.style.setProperty("--motion-delay", `${Math.min(index, 6) * 45}ms`);
      requestAnimationFrame(() => card.classList.add("motion-card"));
    });
  };

  animateProjectCards();
  new MutationObserver(animateProjectCards).observe(projectGrid, { childList: true });
}
