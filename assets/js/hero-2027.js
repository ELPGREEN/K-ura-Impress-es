(function () {
  "use strict";

  var HERO_SELECTOR = "body:not(.admin-body) .page-hero, body.page-category .cat-hero, body.page-news .news-hero";
  var finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function markStagger(hero) {
    var container = hero.querySelector(":scope > .container");
    if (!container) return;
    // Escalona o bloco de texto (primeiro grupo com vários filhos) e não o grid inteiro.
    var target = container;
    var firstBlock = container.firstElementChild;
    if (container.children.length <= 2 && firstBlock && firstBlock.children.length > 1) target = firstBlock;
    target.classList.add("hx-stagger");
    Array.prototype.forEach.call(target.children, function (child, i) {
      child.style.setProperty("--hx-i", String(i));
    });
  }

  function addLayer(hero) {
    if (hero.classList.contains("news-hero")) return;
    var layer = document.createElement("div");
    layer.className = "hx-layer";
    layer.setAttribute("aria-hidden", "true");
    var img = document.createElement("div");
    img.className = "hx-layer__img";
    layer.appendChild(img);
    hero.insertBefore(layer, hero.firstChild);
  }

  function bindPointer(hero) {
    var frame = 0;
    var last = null;
    function paint() {
      frame = 0;
      if (!last) return;
      var r = hero.getBoundingClientRect();
      var nx = (last.clientX - r.left) / r.width - 0.5;
      var ny = (last.clientY - r.top) / r.height - 0.5;
      hero.style.setProperty("--hx-px", (nx * -18).toFixed(1) + "px");
      hero.style.setProperty("--hx-py", (ny * -12).toFixed(1) + "px");
      hero.style.setProperty("--hx-sx", ((nx + 0.5) * 100).toFixed(1) + "%");
      hero.style.setProperty("--hx-sy", ((ny + 0.5) * 100).toFixed(1) + "%");
    }
    hero.addEventListener("pointermove", function (e) {
      last = e;
      if (!frame) frame = requestAnimationFrame(paint);
    }, { passive: true });
    hero.addEventListener("pointerleave", function () {
      last = null;
      hero.style.setProperty("--hx-px", "0px");
      hero.style.setProperty("--hx-py", "0px");
    });
  }

  function init() {
    var heroes = document.querySelectorAll(HERO_SELECTOR);
    if (!heroes.length) return;

    var io = "IntersectionObserver" in window
      ? new IntersectionObserver(function (entries) {
          entries.forEach(function (entry) {
            entry.target.classList.toggle("hx-paused", !entry.isIntersecting);
          });
        })
      : null;

    Array.prototype.forEach.call(heroes, function (hero) {
      if (hero.classList.contains("hx-ready")) return;
      addLayer(hero);
      if (!reduceMotion) markStagger(hero);
      hero.classList.add("hx-ready");
      if (io) io.observe(hero);
      if (finePointer && !reduceMotion) bindPointer(hero);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
