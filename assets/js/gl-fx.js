/* gl-fx.js — camada WebGL global nos heros escuros (Three.js)
   Rede digital: pixels (pontos quadrados) conectados por linhas finas,
   profundidade suave e parallax do mouse. Discreta: opacidade baixa e
   véu escuro atrás do texto para preservar a leitura.
   Leve: pausa fora da tela/aba oculta, respeita reduced-motion.
   Se o CDN falhar ou WebGL não existir, os degradês CSS permanecem. */
(function () {
  "use strict";

  if (window.__kouraGl) return;
  window.__kouraGl = true;

  if (!window.THREE) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  var testCanvas = document.createElement("canvas");
  var glOk = false;
  try {
    glOk = !!(testCanvas.getContext("webgl") || testCanvas.getContext("experimental-webgl"));
  } catch (e) { glOk = false; }
  if (!glOk) return;

  function createFx(hero) {
    var wrap = document.createElement("div");
    wrap.className = "gl-fx";
    wrap.setAttribute("aria-hidden", "true");
    hero.insertBefore(wrap, hero.firstChild);

    var renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: "low-power" });
    } catch (e) {
      wrap.remove();
      return null;
    }
    var dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    renderer.setPixelRatio(dpr);
    renderer.setClearColor(0x000000, 0);
    wrap.appendChild(renderer.domElement);

    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(55, 1, 0.1, 100);
    camera.position.set(0, 0.4, 15);

    var small = window.matchMedia("(max-width: 700px)").matches;
    var COUNT = small ? 42 : 82;
    var BOUND = { x: 15, y: 7.5, z: 5 };
    var LINK = 4.4;

    // Nós (pixels) com deriva lenta e profundidade
    var positions = new Float32Array(COUNT * 3);
    var velocities = [];
    var seed = 7;
    function rnd() {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    }
    for (var i = 0; i < COUNT; i++) {
      positions[i * 3] = (rnd() * 2 - 1) * BOUND.x;
      positions[i * 3 + 1] = (rnd() * 2 - 1) * BOUND.y;
      positions[i * 3 + 2] = (rnd() * 2 - 1) * BOUND.z;
      velocities.push({
        x: (rnd() - 0.5) * 0.22,
        y: (rnd() - 0.5) * 0.16,
        z: (rnd() - 0.5) * 0.1
      });
    }

    var pointsGeo = new THREE.BufferGeometry();
    pointsGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));

    // Hero claro (home): rede em tons de verde sobre branco, sem brilho aditivo.
    var light = hero.classList.contains("hero--home") || hero.classList.contains("page-hero--how");
    // Hero com foto (Contato/Novidades/Indicações): rede clara discreta sobre a foto.
    var photo = hero.classList.contains("page-hero--contact") || hero.classList.contains("news-hero");

    // Pontos quadrados = pixels digitais
    var pointsMat = new THREE.PointsMaterial({
      color: light ? 0x1e6b5a : (photo ? 0xcff5e4 : 0x8fd8c3),
      size: small ? 0.11 : 0.09,
      sizeAttenuation: true,
      transparent: true,
      opacity: light ? 0.4 : (photo ? 0.5 : 0.55),
      depthWrite: false,
      blending: (light || photo) ? THREE.NormalBlending : THREE.AdditiveBlending
    });
    var points = new THREE.Points(pointsGeo, pointsMat);

    // Linhas finas entre nós próximos (buffer reutilizado)
    var MAX_SEG = COUNT * 10;
    var linePositions = new Float32Array(MAX_SEG * 2 * 3);
    var linesGeo = new THREE.BufferGeometry();
    linesGeo.setAttribute("position", new THREE.BufferAttribute(linePositions, 3));
    linesGeo.setDrawRange(0, 0);
    var linesMat = new THREE.LineBasicMaterial({
      color: light ? 0x2b8a72 : (photo ? 0x9fe8cf : 0x3fae90),
      transparent: true,
      opacity: light ? 0.12 : (photo ? 0.12 : 0.16),
      depthWrite: false,
      blending: (light || photo) ? THREE.NormalBlending : THREE.AdditiveBlending
    });
    var lines = new THREE.LineSegments(linesGeo, linesMat);

    var group = new THREE.Group();
    group.add(lines);
    group.add(points);
    scene.add(group);

    var pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    function onPointer(e) {
      var r = hero.getBoundingClientRect();
      if (!r.width || !r.height) return;
      pointer.tx = ((e.clientX - r.left) / r.width) * 2 - 1;
      pointer.ty = ((e.clientY - r.top) / r.height) * 2 - 1;
    }
    if (window.matchMedia("(pointer: fine)").matches) {
      hero.addEventListener("pointermove", onPointer, { passive: true });
    }

    function stepNodes(dt) {
      for (var i = 0; i < COUNT; i++) {
        var j = i * 3;
        positions[j] += velocities[i].x * dt;
        positions[j + 1] += velocities[i].y * dt;
        positions[j + 2] += velocities[i].z * dt;
        if (positions[j] > BOUND.x) positions[j] = -BOUND.x;
        if (positions[j] < -BOUND.x) positions[j] = BOUND.x;
        if (positions[j + 1] > BOUND.y) positions[j + 1] = -BOUND.y;
        if (positions[j + 1] < -BOUND.y) positions[j + 1] = BOUND.y;
        if (positions[j + 2] > BOUND.z) velocities[i].z *= -1;
        if (positions[j + 2] < -BOUND.z) velocities[i].z *= -1;
      }
      pointsGeo.attributes.position.needsUpdate = true;

      var seg = 0;
      for (var a = 0; a < COUNT; a++) {
        for (var b = a + 1; b < COUNT; b++) {
          if (seg >= MAX_SEG) break;
          var ax = positions[a * 3], ay = positions[a * 3 + 1], az = positions[a * 3 + 2];
          var bx = positions[b * 3], by = positions[b * 3 + 1], bz = positions[b * 3 + 2];
          var dx = ax - bx, dy = ay - by, dz = az - bz;
          if (dx * dx + dy * dy + dz * dz < LINK * LINK) {
            var o = seg * 6;
            linePositions[o] = ax; linePositions[o + 1] = ay; linePositions[o + 2] = az;
            linePositions[o + 3] = bx; linePositions[o + 4] = by; linePositions[o + 5] = bz;
            seg++;
          }
        }
      }
      linesGeo.setDrawRange(0, seg * 2);
      linesGeo.attributes.position.needsUpdate = true;
    }

    function resize() {
      var w = hero.clientWidth || wrap.clientWidth;
      var h = hero.clientHeight || wrap.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }

    var running = false;
    var raf = 0;
    var clock = new THREE.Clock();
    function frame() {
      raf = requestAnimationFrame(frame);
      var dt = Math.min(clock.getDelta(), 0.05);
      var t = clock.elapsedTime;
      stepNodes(dt);
      pointer.x += (pointer.tx - pointer.x) * 0.04;
      pointer.y += (pointer.ty - pointer.y) * 0.04;
      group.rotation.y = Math.sin(t * 0.05) * 0.1 + pointer.x * 0.14;
      group.rotation.x = pointer.y * 0.06;
      camera.position.x = pointer.x * 0.8;
      camera.lookAt(0, 0, 0);
      renderer.render(scene, camera);
    }
    function start() {
      if (running) return;
      running = true;
      resize();
      clock.getDelta();
      raf = requestAnimationFrame(frame);
    }
    function stop() {
      running = false;
      cancelAnimationFrame(raf);
    }

    resize();
    if ("ResizeObserver" in window) {
      new ResizeObserver(resize).observe(hero);
    } else {
      window.addEventListener("resize", resize);
    }

    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting && !document.hidden) start();
        else stop();
      });
    }, { rootMargin: "120px" });
    io.observe(hero);

    document.addEventListener("visibilitychange", function () {
      if (document.hidden) stop();
      else if (hero.getBoundingClientRect().bottom > 0) start();
    });

    return { start: start };
  }

  function init() {
    var heroes = document.querySelectorAll(".hero--home, .page-hero, .cat-hero, .news-hero");
    var started = 0;
    heroes.forEach(function (hero) {
      if (hero.querySelector(".gl-fx")) return;
      if (started >= 2) return;
      try {
        if (createFx(hero)) started++;
      } catch (e) { /* degradê CSS permanece */ }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
