(() => {
  "use strict";

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  function setupCarousel(track) {
    const label = track.getAttribute("data-carousel-label") || "Itens";
    track.setAttribute("role", "region");
    track.setAttribute("aria-label", label);
    track.setAttribute("tabindex", "0");

    const controls = document.createElement("div");
    controls.className = "card-carousel__controls";
    controls.innerHTML =
      '<div class="card-carousel__progress" aria-hidden="true"><span class="card-carousel__bar"></span></div>' +
      '<div class="card-carousel__buttons">' +
      '<button type="button" class="card-carousel__btn" data-dir="-1" aria-label="Ver anteriores"><span aria-hidden="true">&#8249;</span></button>' +
      '<button type="button" class="card-carousel__btn" data-dir="1" aria-label="Ver próximos"><span aria-hidden="true">&#8250;</span></button>' +
      "</div>";
    track.insertAdjacentElement("afterend", controls);

    const bar = controls.querySelector(".card-carousel__bar");
    const [prevBtn, nextBtn] = controls.querySelectorAll(".card-carousel__btn");

    function step() {
      const card = track.firstElementChild;
      if (!card) return track.clientWidth;
      const gap = parseFloat(getComputedStyle(track).columnGap) || 0;
      return card.getBoundingClientRect().width + gap;
    }

    function update() {
      const max = track.scrollWidth - track.clientWidth;
      const scrollable = max > 4;
      controls.hidden = !scrollable;
      track.classList.toggle("is-scrollable", scrollable);
      if (!scrollable) return;
      const ratio = track.clientWidth / track.scrollWidth;
      const pos = track.scrollLeft / max;
      bar.style.width = `${Math.max(ratio * 100, 12)}%`;
      bar.style.transform = `translateX(${pos * (100 / Math.max(ratio, 0.12) - 100)}%)`;
      prevBtn.disabled = track.scrollLeft <= 4;
      nextBtn.disabled = track.scrollLeft >= max - 4;
    }

    controls.addEventListener("click", (event) => {
      const btn = event.target.closest(".card-carousel__btn");
      if (!btn) return;
      track.scrollBy({
        left: step() * Number(btn.dataset.dir),
        behavior: reduceMotion.matches ? "auto" : "smooth",
      });
    });

    track.addEventListener("keydown", (event) => {
      if (event.target !== track) return;
      if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        event.preventDefault();
        track.scrollBy({
          left: step() * (event.key === "ArrowRight" ? 1 : -1),
          behavior: reduceMotion.matches ? "auto" : "smooth",
        });
      }
    });

    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    track.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    new MutationObserver(schedule).observe(track, { childList: true });
    if ("ResizeObserver" in window) new ResizeObserver(schedule).observe(track);
    schedule();
  }

  function init() {
    document.querySelectorAll("[data-carousel]").forEach(setupCarousel);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
