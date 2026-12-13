/* gl-fx.js — camada WebGL global nos heros escuros (Three.js)
   Grade de pontos animada (verde-esmeralda → dourado) com parallax do mouse.
   Leve: DPR limitado, pausa fora da tela/aba oculta, respeita reduced-motion.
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

  var VERT = [
    "uniform float uTime;",
    "uniform float uSize;",
    "uniform vec2 uPointer;",
    "varying float vElev;",
    "void main() {",
    "  vec3 p = position;",
    "  float wave = sin(p.x * 0.55 + uTime * 1.05) * 0.55 + cos(p.y * 0.72 + uTime * 0.8) * 0.45;",
    "  float d = length(p.xy - uPointer * vec2(13.0, 7.0));",
    "  float ripple = exp(-d * 0.32) * sin(uTime * 2.0 - d * 1.6) * 0.85;",
    "  p.z += wave + ripple;",
    "  vElev = p.z;",
    "  vec4 mv = modelViewMatrix * vec4(p, 1.0);",
    "  gl_PointSize = uSize * (60.0 / -mv.z);",
    "  gl_Position = projectionMatrix * mv;",
    "}"
  ].join("\n");

  var FRAG = [
    "varying float vElev;",
    "void main() {",
    "  float dist = length(gl_PointCoord - vec2(0.5));",
    "  if (dist > 0.5) discard;",
    "  float alpha = smoothstep(0.5, 0.05, dist);",
    "  vec3 deep = vec3(0.30, 0.88, 0.70);",
    "  vec3 gold = vec3(0.98, 0.80, 0.45);",
    "  float t = clamp((vElev + 1.3) / 2.6, 0.0, 1.0);",
    "  vec3 col = mix(deep, gold, pow(t, 1.6));",
    "  gl_FragColor = vec4(col, alpha * 0.8);",
    "}"
  ].join("\n");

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
    camera.position.set(0, 3.1, 11.5);

    var small = window.matchMedia("(max-width: 700px)").matches;
    var segX = small ? 60 : 110;
    var segY = small ? 34 : 58;
    var geo = new THREE.PlaneGeometry(30, 17, segX, segY);
    var mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uTime: { value: 0 },
        uSize: { value: small ? 1.35 : 1.7 },
        uPointer: { value: new THREE.Vector2(0, 0) }
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    var points = new THREE.Points(geo, mat);
    points.rotation.x = -1.02;
    points.position.set(0, -1.7, -1.2);

    var group = new THREE.Group();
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
      var t = clock.getElapsedTime();
      mat.uniforms.uTime.value = t;
      pointer.x += (pointer.tx - pointer.x) * 0.045;
      pointer.y += (pointer.ty - pointer.y) * 0.045;
      mat.uniforms.uPointer.value.set(pointer.x, pointer.y);
      group.rotation.y = Math.sin(t * 0.12) * 0.06 + pointer.x * 0.07;
      camera.position.x = pointer.x * 0.7;
      camera.position.y = 3.1 - pointer.y * 0.45;
      camera.lookAt(0, 0.3, 0);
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
    var heroes = document.querySelectorAll(".hero--home, .page-hero, .cat-hero");
    var started = 0;
    heroes.forEach(function (hero) {
      if (hero.classList.contains("page-hero--contact")) return;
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
