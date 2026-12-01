(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var script = $("script"), speed = $("speed"), size = $("size"), speedOut = $("speedOut"), sizeOut = $("sizeOut");
  var mirrorBtn = $("mirrorBtn"), camBtn = $("camBtn"), startBtn = $("startBtn"), statusEl = $("status");
  var prompter = $("prompter"), scroller = $("scroller"), ptext = $("ptext"), count = $("count"), cam = $("cam");
  var playBtn = $("playBtn"), stream = null, raf = 0, last = 0, pos = 0, playing = false, counting = 0;
  var micBtn = $("micBtn"), micLive = $("micLive");
  var KEY = "autocue.v1";
  var openedAt = 0, finished = false;

  /* GA4 events (no script text is ever sent) */
  function track(name, params) {
    try { if (typeof gtag === "function") gtag("event", name, params || {}); } catch (e) {}
  }
  function words(t) { var m = t.trim().match(/\S+/g); return m ? m.length : 0; }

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
    if (pos >= max) {
      pos = max; scroller.scrollTop = pos; pause(); playBtn.textContent = "Restart";
      if (!finished) { finished = true; track("prompter_complete", { seconds: Math.round((Date.now() - openedAt) / 1000), speed: +speed.value }); }
      return;
    }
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
    if (typeof stopListening === "function") stopListening();
    var text = script.value.trim();
    if (!text) { statusEl.textContent = "Add some script text first."; track("prompter_start_blocked", { reason: "empty_script" }); script.focus(); return; }
    statusEl.textContent = "";
    save(); sync();
    ptext.textContent = text;
    prompter.dataset.open = "true";
    document.body.style.overflow = "hidden";
    pos = 0; scroller.scrollTop = 0; playing = false; playBtn.textContent = "Pause";
    openedAt = Date.now(); finished = false;
    track("prompter_start", { word_count: words(text), speed: +speed.value, font_size: +size.value, mirror: isOn(mirrorBtn), camera: isOn(camBtn) });
    if (isOn(camBtn)) startCam();
    countdown(play);
    playBtn.focus();
  }
  function close() {
    track("prompter_close", { seconds: Math.round((Date.now() - openedAt) / 1000), completed: finished });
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
    }).catch(function () { track("camera_error"); statusEl.textContent = "Camera not available. The prompter still works."; });
  }
  function stopCam() {
    if (stream) { stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; }
    cam.srcObject = null; cam.classList.remove("on");
  }

  function bump(el, d) { el.value = clamp(+el.value + d, +el.min, +el.max); sync(); save(); }

  script.addEventListener("input", save);
  speed.addEventListener("input", function () { sync(); save(); });
  size.addEventListener("input", function () { sync(); save(); });
  mirrorBtn.addEventListener("click", function () { setPressed(mirrorBtn, !isOn(mirrorBtn)); sync(); save(); track("mirror_toggle", { enabled: isOn(mirrorBtn) }); });
  camBtn.addEventListener("click", function () { setPressed(camBtn, !isOn(camBtn)); track("camera_toggle", { enabled: isOn(camBtn) }); });
  startBtn.addEventListener("click", open);
  playBtn.addEventListener("click", toggle);
  $("closeBtn").addEventListener("click", close);
  $("slowBtn").addEventListener("click", function () { bump(speed, -1); track("speed_change", { direction: "slower", speed: +speed.value }); });
  $("fastBtn").addEventListener("click", function () { bump(speed, 1); track("speed_change", { direction: "faster", speed: +speed.value }); });
  $("smallBtn").addEventListener("click", function () { bump(size, -4); track("font_size_change", { direction: "smaller", font_size: +size.value }); });
  $("bigBtn").addEventListener("click", function () { bump(size, 4); track("font_size_change", { direction: "larger", font_size: +size.value }); });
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

  /* Voice to script: browser speech recognition, tidied into script text */
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var rec = null, wantListening = false, segments = [], baseText = "", interim = "", restarts = 0;

  function tidySegment(t) {
    t = " " + t.trim() + " ";
    t = t.replace(/\s+(new paragraph|next paragraph)\s+/gi, " \n\n ")
         .replace(/\s+(new line|next line)\s+/gi, " \n ")
         .replace(/\s+full stop\s+/gi, ". ").replace(/\s+period\s*$/i, ". ")
         .replace(/\s+comma\s+/gi, ", ")
         .replace(/\s+question mark\s*/gi, "? ")
         .replace(/\s+exclamation (mark|point)\s*/gi, "! ")
         .replace(/\s+(colon)\s+/gi, ": ").replace(/\s+(semicolon)\s+/gi, "; ");
    t = t.replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\s+([.,?!:;])/g, "$1").trim();
    if (!t) return "";
    t = t.replace(/(^|[.?!]\s+|\n)([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); });
    t = t.replace(/\bi\b/g, "I").replace(/\bi'(m|ll|ve|d)\b/g, "I'$1");
    if (!/[.?!:;,]$|\n$/.test(t)) t += ".";
    return t;
  }
  function join(a, b) {
    if (!a) return b;
    if (!b) return a;
    return /\s$/.test(a) ? a + b : a + (/\n$/.test(b) ? "" : " ") + b;
  }
  function render() {
    var spoken = segments.join(" ").replace(/ ?\n ?/g, "\n");
    var live = interim ? join(spoken, interim.trim()) : spoken;
    script.value = join(baseText, live);
    script.scrollTop = script.scrollHeight;
  }
  function micUi(on) {
    setPressed(micBtn, on);
    micBtn.textContent = on ? "Stop speaking" : "Speak your script";
    script.classList.toggle("listening", on);
    micLive.textContent = on ? "Listening. Say \u201cnew paragraph\u201d for a break." : "";
  }
  function stopListening() {
    wantListening = false;
    if (rec) { try { rec.stop(); } catch (e) {} }
  }
  function startListening() {
    if (!SR) return;
    statusEl.textContent = "";
    baseText = script.value.replace(/\s+$/, ""); segments = []; interim = ""; restarts = 0;
    wantListening = true;
    track("voice_start");
    rec = new SR();
    rec.continuous = true; rec.interimResults = true; rec.lang = navigator.language || "en-AU";
    rec.onresult = function (e) {
      interim = "";
      for (var i = e.resultIndex; i < e.results.length; i++) {
        var r = e.results[i];
        if (r.isFinal) { var seg = tidySegment(r[0].transcript); if (seg) segments.push(seg); }
        else interim += r[0].transcript;
      }
      restarts = 0; render();
    };
    rec.onerror = function (e) {
      track("voice_error", { error: e.error });
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        wantListening = false;
        statusEl.textContent = "Microphone blocked. Allow it in your browser settings and try again.";
      } else if (e.error === "audio-capture") {
        wantListening = false;
        statusEl.textContent = "No microphone found.";
      } else if (e.error === "network") {
        wantListening = false;
        statusEl.textContent = "Speech recognition needs an internet connection.";
      }
    };
    rec.onend = function () {
      if (interim.trim()) { var seg = tidySegment(interim); if (seg) segments.push(seg); interim = ""; }
      if (wantListening && restarts < 20) {
        restarts++;
        try { rec.start(); return; } catch (e) {}
      }
      wantListening = false; micUi(false); render(); save();
      if (segments.length) track("voice_script_added", { segments: segments.length, word_count: words(segments.join(" ")) });
      if (segments.length) statusEl.textContent = "Script added. Check it over and fix anything it misheard.";
    };
    try { rec.start(); micUi(true); } catch (e) { wantListening = false; micUi(false); }
  }
  if (!SR) {
    micBtn.hidden = true;
    micLive.textContent = "Voice input is not supported in this browser. Try Chrome, Edge or Safari.";
  } else {
    micBtn.addEventListener("click", function () { wantListening ? stopListening() : startListening(); });
    script.addEventListener("input", function () { if (wantListening) { baseText = script.value; segments = []; interim = ""; } });
  }

  load(); sync();
})();
