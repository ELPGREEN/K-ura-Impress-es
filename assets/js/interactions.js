(function () {
  "use strict";

  var finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (reduceMotion.matches) return;

  var SPOTLIGHT_SELECTOR = [
    ".service-card",
    ".cat-card",
    ".news-card",
    ".problem-card",
    ".flag-card",
    ".store-category",
    ".step-card",
    ".fx-card"
  ].join(",");

  var MAGNETIC_SELECTOR = ".btn--primary, .btn--gold, .hero .btn, [data-magnetic]";

  function bindSpotlight(card) {
    if (card.__fxSpot) return;
    card.__fxSpot = true;
    card.classList.add("fx-spotlight");
  }

  function bindMagnetic(el) {
    if (el.__fxMag) return;
    el.__fxMag = true;
    el.classList.add("fx-magnetic");
    el.addEventListener("pointermove", function (e) {
      var r = el.getBoundingClientRect();
      var dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
      var dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
      el.style.setProperty("--fx-mx", (dx * 5).toFixed(2) + "px");
      el.style.setProperty("--fx-my", (dy * 4).toFixed(2) + "px");
    });
    el.addEventListener("pointerleave", function () {
      el.style.setProperty("--fx-mx", "0px");
      el.style.setProperty("--fx-my", "0px");
    });
  }

  // Um único listener delegado mantém o spotlight barato mesmo com muitos cards.
  var litCard = null;
  var frame = 0;
  var lastEvent = null;

  function paint() {
    frame = 0;
    var e = lastEvent;
    if (!e) return;
    var card = e.target && e.target.closest ? e.target.closest(".fx-spotlight") : null;
    if (litCard && litCard !== card) litCard.classList.remove("is-lit");
    litCard = card;
    if (!card) return;
    var r = card.getBoundingClientRect();
    card.style.setProperty("--fx-x", (e.clientX - r.left) + "px");
    card.style.setProperty("--fx-y", (e.clientY - r.top) + "px");
    card.classList.add("is-lit");
  }

  function scan(root) {
    if (!finePointer.matches) return;
    (root || document).querySelectorAll(SPOTLIGHT_SELECTOR).forEach(bindSpotlight);
    (root || document).querySelectorAll(MAGNETIC_SELECTOR).forEach(bindMagnetic);
  }

  function init() {
    if (document.body.classList.contains("admin-body")) return;
    scan(document);

    document.addEventListener("pointermove", function (e) {
      lastEvent = e;
      if (!frame) frame = requestAnimationFrame(paint);
    }, { passive: true });

    document.addEventListener("pointerleave", function () {
      if (litCard) litCard.classList.remove("is-lit");
      litCard = null;
    });

    // Cards de serviços e novidades são renderizados depois via JS.
    var pending = 0;
    new MutationObserver(function () {
      if (pending) return;
      pending = requestAnimationFrame(function () {
        pending = 0;
        scan(document);
      });
    }).observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
