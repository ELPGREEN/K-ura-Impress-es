(function () {
  "use strict";

  function initSlider(root) {
    var slides = Array.prototype.slice.call(root.querySelectorAll(".hero-slider__slide"));
    if (slides.length < 2) return;

    var dotsWrap = root.querySelector(".hero-slider__dots");
    var prevBtn = root.querySelector("[data-slider-prev]");
    var nextBtn = root.querySelector("[data-slider-next]");
    var toggleBtn = root.querySelector("[data-slider-toggle]");
    var viewport = root.querySelector(".hero-slider__viewport");
    var reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var duration = parseInt(getComputedStyle(root).getPropertyValue("--slider-duration"), 10) || 6500;

    var current = 0;
    var timer = null;
    var userPaused = reducedMotion;
    var hoverPaused = false;

    var dots = slides.map(function (slide, i) {
      var dot = document.createElement("button");
      dot.type = "button";
      dot.className = "hero-slider__dot";
      dot.setAttribute("role", "tab");
      dot.setAttribute("aria-label", "Ir para o slide " + (i + 1));
      dot.appendChild(document.createElement("span"));
      dot.addEventListener("click", function () { goTo(i); });
      dotsWrap.appendChild(dot);
      return dot;
    });

    function render() {
      slides.forEach(function (slide, i) {
        var active = i === current;
        slide.classList.toggle("is-active", active);
        slide.setAttribute("aria-hidden", active ? "false" : "true");
        slide.querySelectorAll("a, button").forEach(function (el) {
          el.tabIndex = active ? 0 : -1;
        });
        if (active) {
          var img = slide.querySelector("img");
          if (img && img.loading === "lazy") img.loading = "eager";
        }
      });
      dots.forEach(function (dot, i) {
        dot.classList.remove("is-active");
        dot.classList.toggle("is-done", i < current);
        dot.setAttribute("aria-selected", i === current ? "true" : "false");
      });
      void dots[current].offsetWidth;
      dots[current].classList.add("is-active");
    }

    function isPaused() { return userPaused || hoverPaused || document.hidden; }

    function schedule() {
      clearTimeout(timer);
      root.classList.toggle("is-paused", isPaused());
      if (!isPaused()) timer = setTimeout(next, duration);
    }

    function goTo(index) {
      current = (index + slides.length) % slides.length;
      render();
      schedule();
    }
    function next() { goTo(current + 1); }
    function prev() { goTo(current - 1); }

    prevBtn.addEventListener("click", prev);
    nextBtn.addEventListener("click", next);
    toggleBtn.addEventListener("click", function () {
      userPaused = !userPaused;
      toggleBtn.setAttribute("aria-label", userPaused ? "Retomar apresentação" : "Pausar apresentação");
      if (!userPaused) render();
      schedule();
    });

    root.addEventListener("mouseenter", function () { hoverPaused = true; schedule(); });
    root.addEventListener("mouseleave", function () { hoverPaused = false; render(); schedule(); });
    root.addEventListener("focusin", function () { hoverPaused = true; schedule(); });
    root.addEventListener("focusout", function (e) {
      if (!root.contains(e.relatedTarget)) { hoverPaused = false; schedule(); }
    });
    document.addEventListener("visibilitychange", schedule);

    root.addEventListener("keydown", function (e) {
      if (e.key === "ArrowRight") { e.preventDefault(); next(); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); prev(); }
    });

    var startX = null;
    viewport.addEventListener("pointerdown", function (e) { startX = e.clientX; });
    viewport.addEventListener("pointerup", function (e) {
      if (startX === null) return;
      var delta = e.clientX - startX;
      startX = null;
      if (Math.abs(delta) > 40) { delta < 0 ? next() : prev(); }
    });

    if (reducedMotion) toggleBtn.setAttribute("aria-label", "Retomar apresentação");
    render();
    schedule();
  }

  function boot() {
    document.querySelectorAll("[data-hero-slider]").forEach(initSlider);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
