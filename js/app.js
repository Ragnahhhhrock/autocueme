(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var script = $("script"), speed = $("speed"), size = $("size"), speedOut = $("speedOut"), sizeOut = $("sizeOut");
  var mirrorBtn = $("mirrorBtn"), camBtn = $("camBtn"), startBtn = $("startBtn"), statusEl = $("status");
  var prompter = $("prompter"), scroller = $("scroller"), ptext = $("ptext"), count = $("count"), cam = $("cam");
  var playBtn = $("playBtn"), stream = null, raf = 0, last = 0, pos = 0, playing = false, counting = 0;
  var micBtn = $("micBtn"), micLive = $("micLive");
  var camPreview = $("camPreview"), camBox = $("camBox"), camSelect = $("camSelect"), camSelWrap = $("camSelWrap");
  var recBtn = $("recBtn"), recChips = $("recChips"), recInd = $("recInd"), recTime = $("recTime"), camHint = $("camHint");
  var result = $("result"), resultVideo = $("resultVideo"), downloadA = $("download"), saveBtn = $("saveBtn"), resultFile = null;
  var recorder = null, chunks = [], recStart = 0, recTimer = 0, resultUrl = "";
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
    prompter.style.setProperty("--fs", size.value + "px");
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
    track("prompter_start", { word_count: words(text), speed: +speed.value, font_size: +size.value, mirror: isOn(mirrorBtn), camera: !!stream, recording: isOn(recBtn) });
    attachCam();
    if (isOn(recBtn) && stream) startRecording();
    countdown(play);
    playBtn.focus();
  }
  function close() {
    track("prompter_close", { seconds: Math.round((Date.now() - openedAt) / 1000), completed: finished });
    pause();
    if (counting) { clearInterval(counting); counting = 0; count.dataset.on = "false"; }
    prompter.dataset.open = "false";
    document.body.style.overflow = "";
    stopRecording();
    cam.srcObject = null; cam.classList.remove("on");
    startBtn.focus();
  }

  /* Camera: turned on from the page (step 3), reused inside the prompter */
  function camError(e) {
    var n = e && e.name, msg;
    if (n === "NotAllowedError" || n === "SecurityError") msg = "Camera blocked. Click the camera icon in your address bar, choose Allow, then try again.";
    else if (n === "NotFoundError" || n === "OverconstrainedError") msg = "No camera found. Plug one in and try again.";
    else if (n === "NotReadableError" || n === "AbortError") msg = "Your camera is in use by another app. Close it and try again.";
    else msg = "Camera not available. The prompter still works without it.";
    statusEl.textContent = msg; track("camera_error", { error: n || "unknown" });
  }
  function camUi(on) {
    setPressed(camBtn, on);
    camBtn.textContent = on ? "Turn off camera" : "Turn on camera";
    camBox.dataset.on = on ? "true" : "false";
    recChips.hidden = !on;
    if (!on) { setPressed(recBtn, false); camSelWrap.hidden = true; }
    camHint.textContent = on ? "Camera is on. Press Start prompter to read with it behind your script." : "Use your camera to see yourself while you read. Your browser will ask permission first.";
  }
  function fillDevices() {
    if (!navigator.mediaDevices.enumerateDevices) return;
    navigator.mediaDevices.enumerateDevices().then(function (list) {
      var cams = list.filter(function (d) { return d.kind === "videoinput"; });
      var cur = stream && stream.getVideoTracks()[0] && stream.getVideoTracks()[0].getSettings().deviceId;
      camSelect.innerHTML = "";
      cams.forEach(function (d, i) {
        var o = document.createElement("option");
        o.value = d.deviceId; o.textContent = d.label || ("Camera " + (i + 1));
        if (d.deviceId === cur) o.selected = true;
        camSelect.appendChild(o);
      });
      camSelWrap.hidden = cams.length < 2;
    }).catch(function () {});
  }
  function startCam(deviceId) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { statusEl.textContent = "Camera is not supported in this browser."; return; }
    var v = { width: { ideal: 1280 }, height: { ideal: 720 } };
    if (deviceId) v.deviceId = { exact: deviceId }; else v.facingMode = "user";
    statusEl.textContent = "Asking for camera access. Choose Allow in your browser.";
    navigator.mediaDevices.getUserMedia({ video: v, audio: false }).then(function (s) {
      if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
      stream = s; camPreview.srcObject = s; camUi(true); statusEl.textContent = ""; fillDevices();
      s.getVideoTracks()[0].addEventListener("ended", function () { if (stream === s) stopCam(); });
    }).catch(function (e) { camUi(false); camError(e); });
  }
  function stopCam() {
    stopRecording();
    if (stream) { stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; }
    camPreview.srcObject = null; cam.srcObject = null; cam.classList.remove("on");
    camUi(false);
  }
  function attachCam() {
    if (stream) { cam.srcObject = stream; cam.classList.add("on"); }
    else { cam.srcObject = null; cam.classList.remove("on"); }
  }

  /* Recording: camera plus microphone, saved on this device only */
  function pickType() {
    if (!window.MediaRecorder) return "";
    var t = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4;codecs=avc1,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
    for (var i = 0; i < t.length; i++) if (MediaRecorder.isTypeSupported(t[i])) return t[i];
    return "";
  }
  function fmt(sec) { return Math.floor(sec / 60) + ":" + ("0" + (sec % 60)).slice(-2); }
  function startRecording() {
    if (!stream || recorder) return;
    if (!window.MediaRecorder) { statusEl.textContent = "Recording is not supported in this browser. Try Chrome, Edge or Firefox."; return; }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (a) {
      var mixed = new MediaStream(stream.getVideoTracks().concat(a.getAudioTracks()));
      var type = pickType();
      chunks = [];
      try { recorder = new MediaRecorder(mixed, type ? { mimeType: type } : undefined); } catch (e) { a.getTracks().forEach(function (t) { t.stop(); }); statusEl.textContent = "Could not start recording."; return; }
      var mime = recorder.mimeType || type || "video/webm";
      recorder.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      recorder.onstop = function () {
        a.getTracks().forEach(function (t) { t.stop(); });
        clearInterval(recTimer); recInd.hidden = true;
        if (!chunks.length) return;
        if (resultUrl) URL.revokeObjectURL(resultUrl);
        resultUrl = URL.createObjectURL(new Blob(chunks, { type: mime }));
        resultVideo.src = resultUrl; downloadA.href = resultUrl;
        var ext = /mp4/.test(mime) ? "mp4" : "webm";
        downloadA.download = "autocue-recording." + ext;
        resultFile = null;
        try { resultFile = new File(chunks, "autocue-recording." + ext, { type: mime.split(";")[0] }); } catch (e) {}
        saveBtn.hidden = !(resultFile && navigator.canShare && navigator.canShare({ files: [resultFile] }));
        result.hidden = false;
        statusEl.textContent = "Recording saved. Tap Save to Photos or Download video below the camera.";
        track("recording_saved", { seconds: Math.round((Date.now() - recStart) / 1000) });
        recorder = null;
      };
      recorder.start(1000); recStart = Date.now();
      recInd.hidden = false; recTime.textContent = "REC 0:00";
      recTimer = setInterval(function () { recTime.textContent = "REC " + fmt(Math.round((Date.now() - recStart) / 1000)); }, 500);
      track("recording_start");
    }).catch(function () { statusEl.textContent = "Microphone blocked, so the video was not recorded. Allow it and try again."; });
  }
  saveBtn.addEventListener("click", function () {
    if (!resultFile) return;
    navigator.share({ files: [resultFile], title: "Autocue recording" }).then(function () { track("recording_shared"); })
      .catch(function (e) { if (e && e.name !== "AbortError") statusEl.textContent = "Could not open the share sheet. Use Download video instead."; });
  });
  function stopRecording() {
    if (recorder && recorder.state !== "inactive") { try { recorder.stop(); } catch (e) {} }
    else { clearInterval(recTimer); recInd.hidden = true; }
  }

  function bump(el, d) { el.value = clamp(+el.value + d, +el.min, +el.max); sync(); save(); }

  script.addEventListener("input", save);
  speed.addEventListener("input", function () { sync(); save(); });
  size.addEventListener("input", function () { sync(); save(); });
  mirrorBtn.addEventListener("click", function () { setPressed(mirrorBtn, !isOn(mirrorBtn)); sync(); save(); track("mirror_toggle", { enabled: isOn(mirrorBtn) }); });
  camBtn.addEventListener("click", function () { var on = !stream; track("camera_toggle", { enabled: on }); if (on) startCam(); else stopCam(); });
  camSelect.addEventListener("change", function () { startCam(camSelect.value); });
  recBtn.addEventListener("click", function () { setPressed(recBtn, !isOn(recBtn)); });
  window.addEventListener("pagehide", function () { if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); });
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
  var rec = null, wantListening = false, segments = [], sessionSegs = [], baseText = "", interim = "", restarts = 0;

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
    var spoken = segments.concat(sessionSegs).join(" ").replace(/ ?\n ?/g, "\n");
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
    baseText = script.value.replace(/\s+$/, ""); segments = []; sessionSegs = []; interim = ""; restarts = 0;
    wantListening = true;
    track("voice_start");
    rec = new SR();
    rec.continuous = true; rec.interimResults = true; rec.lang = navigator.language || "en-AU";
    rec.onresult = function (e) {
      /* Rebuild from every result each time: Android Chrome repeats and revises results */
      interim = ""; sessionSegs = [];
      for (var i = 0; i < e.results.length; i++) {
        var r = e.results[i];
        if (r.isFinal) { var seg = tidySegment(r[0].transcript); if (seg) sessionSegs.push(seg); }
        else interim += r[0].transcript;
      }
      restarts = 0; render();
    };
    rec.onerror = function (e) {
      track("voice_error", { error: e.error });
      var m = "";
      if (e.error === "not-allowed" || e.error === "service-not-allowed") m = "Microphone blocked. Allow it in your browser or phone settings, then try again.";
      else if (e.error === "audio-capture") m = "No microphone found.";
      else if (e.error === "network") m = "Speech recognition needs an internet connection.";
      else if (e.error === "language-not-supported") m = "Your language is not supported for voice. Use your keyboard microphone instead.";
      if (m) { wantListening = false; statusEl.textContent = m; micLive.textContent = m; }
    };
    rec.onend = function () {
      if (interim.trim()) { var seg = tidySegment(interim); if (seg) sessionSegs.push(seg); interim = ""; }
      segments = segments.concat(sessionSegs); sessionSegs = [];
      if (wantListening && restarts < 20) {
        restarts++;
        setTimeout(function () {
          if (!wantListening) return;
          try { rec.start(); } catch (e) { wantListening = false; micUi(false); render(); save(); }
        }, 250);
        return;
      }
      wantListening = false; micUi(false); render(); save();
      if (segments.length) {
        track("voice_script_added", { segments: segments.length, word_count: words(segments.join(" ")) });
        statusEl.textContent = "Script added. Check it over and fix anything it misheard.";
      }
    };
    try { rec.start(); micUi(true); } catch (e) { wantListening = false; micUi(false); }
  }
  var isMobile = /Android|iPhone|iPad|iPod|Mobile|Silk/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (isMobile) {
    /* Voice to script is for computers only */
    var voiceBox = micBtn.parentNode;
    voiceBox.hidden = true; voiceBox.style.display = "none";
  } else if (!SR) {
    micBtn.addEventListener("click", function () {
      micLive.textContent = "Voice input is not supported in this browser. Tap the text box and use the microphone key on your keyboard instead, or try Chrome (Android) or Safari (iPhone).";
    });
  } else {
    /* Ask for mic permission explicitly on tap, so mobile browsers show their Allow prompt */
    var UNBLOCK = "Microphone is blocked for this site. Tap the lock or settings icon in the address bar, set Microphone to Allow, then reload the page and tap again. On iPhone: Settings > Safari > Microphone > Allow.";
    function micDenied(msg) { micLive.textContent = msg; statusEl.textContent = msg; }
    function askMic() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { startListening(); return; }
      micLive.textContent = "Allow microphone access when your browser asks.";
      navigator.mediaDevices.getUserMedia({ audio: true }).then(function (m) {
        m.getTracks().forEach(function (t) { t.stop(); });
        micLive.textContent = "";
        startListening();
      }).catch(function (e) {
        track("voice_error", { error: (e && e.name) || "mic_permission" });
        micDenied((e && e.name === "NotFoundError") ? "No microphone found." : UNBLOCK);
      });
    }
    micBtn.addEventListener("click", function () {
      if (wantListening) { stopListening(); return; }
      if (navigator.permissions && navigator.permissions.query) {
        navigator.permissions.query({ name: "microphone" }).then(function (p) {
          if (p.state === "denied") { track("voice_error", { error: "blocked_by_default" }); micDenied(UNBLOCK); }
          else askMic();
        }).catch(askMic);
      } else askMic();
    });
    script.addEventListener("input", function () { if (wantListening) { baseText = script.value; segments = []; sessionSegs = []; interim = ""; } });
  }

  load(); sync();
})();
