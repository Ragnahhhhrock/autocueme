(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var script = $("script"), speed = $("speed"), size = $("size"), speedOut = $("speedOut"), sizeOut = $("sizeOut");
  var mirrorBtn = $("mirrorBtn"), camBtn = $("camBtn"), startBtn = $("startBtn"), statusEl = $("status");
  var prompter = $("prompter"), scroller = $("scroller"), ptext = $("ptext"), count = $("count"), cam = $("cam");
  var playBtn = $("playBtn"), stream = null, raf = 0, last = 0, pos = 0, playing = false, counting = 0;
  var KEY = "autocue.v1";

  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY) || "{}");
      if (typeof s.text === "string") script.value = s.text;
      if (s.speed) speed.value = s.speed;
      if (s.size) size.value = s.size;
      if (s.mirror) setPressed(mirrorBtn, true);
    } catch (e) {}
  }
  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ text: script.value, speed: +speed.value, size: +size.value, mirror: isOn(mirrorBtn) }));
    } catch (e) {}
  }
  function isOn(b) { return b.getAttribute("aria-pressed") === "true"; }
  function setPressed(b, v) { b.setAttribute("aria-pressed", v ? "true" : "false"); }
  function sync() {
    speedOut.textContent = speed.value;
    sizeOut.textContent = size.value + " px";
    ptext.style.fontSize = size.value + "px";
    ptext.classList.toggle("mirror", isOn(mirrorBtn));
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  function frame(t) {
    if (!playing) return;
    var dt = Math.min((t - last) / 1000, 0.1);
    last = t;
    pos += (+speed.value) * 15 * dt * (size.value / 40);
    var max = scroller.scrollHeight - scroller.clientHeight;
    if (pos >= max) { pos = max; scroller.scrollTop = pos; pause(); playBtn.textContent = "Restart"; return; }
    scroller.scrollTop = pos;
    raf = requestAnimationFrame(frame);
  }
  function play() {
    if (playing) return;
    playing = true; last = performance.now(); playBtn.textContent = "Pause";
    raf = requestAnimationFrame(frame);
  }
  function pause() { playing = false; cancelAnimationFrame(raf); playBtn.textContent = "Resume"; }
  function toggle() {
    if (counting) return;
    if (playBtn.textContent === "Restart") { pos = 0; scroller.scrollTop = 0; }
    playing ? pause() : play();
  }

  function countdown(done) {
    var n = 3; count.dataset.on = "true"; count.textContent = n; counting = 1;
    var id = setInterval(function () {
      n--;
      if (n <= 0) { clearInterval(id); count.dataset.on = "false"; counting = 0; done(); }
      else count.textContent = n;
    }, 800);
    counting = id;
  }

  function open() {
    var text = script.value.trim();
    if (!text) { statusEl.textContent = "Add some script text first."; script.focus(); return; }
    statusEl.textContent = "";
    save(); sync();
    ptext.textContent = text;
    prompter.dataset.open = "true";
    document.body.style.overflow = "hidden";
    pos = 0; scroller.scrollTop = 0; playing = false; playBtn.textContent = "Pause";
    if (isOn(camBtn)) startCam();
    countdown(play);
    playBtn.focus();
  }
  function close() {
    pause();
    if (counting) { clearInterval(counting); counting = 0; count.dataset.on = "false"; }
    prompter.dataset.open = "false";
    document.body.style.overflow = "";
    stopCam();
    startBtn.focus();
  }

  function startCam() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { statusEl.textContent = "Camera preview is not supported here."; return; }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false }).then(function (s) {
      stream = s; cam.srcObject = s; cam.classList.add("on");
    }).catch(function () { statusEl.textContent = "Camera not available. The prompter still works."; });
  }
  function stopCam() {
    if (stream) { stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; }
    cam.srcObject = null; cam.classList.remove("on");
  }

  function bump(el, d) { el.value = clamp(+el.value + d, +el.min, +el.max); sync(); save(); }

  script.addEventListener("input", save);
  speed.addEventListener("input", function () { sync(); save(); });
  size.addEventListener("input", function () { sync(); save(); });
  mirrorBtn.addEventListener("click", function () { setPressed(mirrorBtn, !isOn(mirrorBtn)); sync(); save(); });
  camBtn.addEventListener("click", function () { setPressed(camBtn, !isOn(camBtn)); });
  startBtn.addEventListener("click", open);
  playBtn.addEventListener("click", toggle);
  $("closeBtn").addEventListener("click", close);
  $("slowBtn").addEventListener("click", function () { bump(speed, -1); });
  $("fastBtn").addEventListener("click", function () { bump(speed, 1); });
  $("smallBtn").addEventListener("click", function () { bump(size, -4); });
  $("bigBtn").addEventListener("click", function () { bump(size, 4); });
  scroller.addEventListener("click", toggle);
  scroller.addEventListener("wheel", function () { pos = scroller.scrollTop; }, { passive: true });
  scroller.addEventListener("touchend", function () { pos = scroller.scrollTop; }, { passive: true });
  document.addEventListener("keydown", function (e) {
    if (prompter.dataset.open !== "true") return;
    if (e.key === "Escape") close();
    else if (e.key === " " && e.target === document.body) { e.preventDefault(); toggle(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); bump(speed, 1); }
    else if (e.key === "ArrowDown") { e.preventDefault(); bump(speed, -1); }
  });
  document.addEventListener("visibilitychange", function () { if (document.hidden && playing) pause(); });

  load(); sync();
})();
