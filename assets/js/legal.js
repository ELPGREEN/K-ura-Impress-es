(function () {
  "use strict";

  var doc = document.querySelector(".lg-doc");
  var main = document.querySelector("main");
  if (!doc || !main) return;

  var progressBar = document.getElementById("lgProgressBar");
  var topBtn = document.getElementById("lgTop");
  var sections = Array.prototype.slice.call(doc.querySelectorAll(".lg-section[id]"));
  var tocLinks = Array.prototype.slice.call(document.querySelectorAll("[data-toc-link]"));
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  function scrollTopNow() {
    return window.scrollY || document.documentElement.scrollTop || 0;
  }

  function paintProgress() {
    if (progressBar) {
      var start = main.offsetTop;
      var end = main.offsetTop + main.offsetHeight - window.innerHeight;
      var ratio = (scrollTopNow() - start) / Math.max(1, end - start);
      ratio = Math.max(0, Math.min(1, ratio));
      progressBar.style.setProperty("--lg-progress", (ratio * 100).toFixed(1) + "%");
    }
    if (topBtn) topBtn.classList.toggle("is-visible", scrollTopNow() > 640);
  }

  function activeSectionId() {
    if (!sections.length) return "";
    var line = 150;
    var current = sections[0];
    for (var i = 0; i < sections.length; i += 1) {
      if (sections[i].getBoundingClientRect().top <= line) current = sections[i];
    }
    return current.id;
  }

  function paintToc() {
    if (!tocLinks.length) return;
    var active = "#" + activeSectionId();
    tocLinks.forEach(function (link) {
      var isActive = link.getAttribute("data-toc-link") === active;
      link.classList.toggle("is-active", isActive);
      if (isActive) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    });
  }

  var frame = 0;
  function onScroll() {
    if (frame) return;
    frame = requestAnimationFrame(function () {
      frame = 0;
      paintProgress();
      paintToc();
    });
  }

  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);
  paintProgress();
  paintToc();

  if (topBtn) {
    topBtn.addEventListener("click", function () {
      window.scrollTo({ top: 0, behavior: reduceMotion.matches ? "auto" : "smooth" });
      var hero = main.querySelector("h1");
      if (hero) {
        hero.setAttribute("tabindex", "-1");
        hero.focus({ preventScroll: true });
      }
    });
  }

  function markCopied(btn) {
    btn.classList.add("is-copied");
    var original = btn.getAttribute("aria-label") || "";
    btn.setAttribute("aria-label", "Link desta seção copiado");
    window.setTimeout(function () {
      btn.classList.remove("is-copied");
      btn.setAttribute("aria-label", original);
    }, 1800);
  }

  document.addEventListener("click", function (e) {
    var btn = e.target.closest ? e.target.closest("[data-copy-anchor]") : null;
    if (!btn) return;
    var hash = btn.getAttribute("data-copy-anchor");
    if (!hash) return;
    var url = window.location.origin + window.location.pathname + hash;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard.writeText(url).then(
        function () { markCopied(btn); },
        function () { window.prompt("Copie o link da seção:", url); }
      );
    } else {
      window.prompt("Copie o link da seção:", url);
    }
  });
})();
