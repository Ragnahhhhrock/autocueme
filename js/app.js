(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var script = $("script"), speed = $("speed"), size = $("size"), speedOut = $("speedOut"), sizeOut = $("sizeOut");
  var mirrorBtn = $("mirrorBtn"), statusEl = $("status"), recordGo = $("recordGo"), readGo = $("readGo");
  var prompter = $("prompter"), scroller = $("scroller"), ptext = $("ptext"), count = $("count"), cam = $("cam");
  var micBtn = $("micBtn"), micLive = $("micLive"), flipBtn = $("flipBtn");
  var recInd = $("recInd"), recTime = $("recTime");
  var review = $("review"), resultVideo = $("resultVideo"), saveBtn = $("saveBtn"), saveTip = $("saveTip"), folderBtn = $("folderBtn");
  var stream = null, raf = 0, last = 0, pos = 0, playing = false, counting = 0, ended = false;
  var recorder = null, chunks = [], recStart = 0, recTimer = 0, resultUrl = "", resultFile = null, resultExt = "mp4";
  var recordMode = false, facing = "user", openedAt = 0, finished = false;
  var KEY = "autocue.v1";
  var ua = navigator.userAgent;
  var isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  var isAndroid = /Android/i.test(ua);
  var isMobile = isIOS || isAndroid || /Mobile|Silk/i.test(ua);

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

  /* Scrolling */
  function frame(t) {
    if (!playing) return;
    var dt = Math.min((t - last) / 1000, 0.1);
    last = t;
    pos += (+speed.value) * 15 * dt * (size.value / 40);
    var max = scroller.scrollHeight - scroller.clientHeight;
    if (pos >= max) {
      pos = max; scroller.scrollTop = pos; pause(); ended = true;
      if (!finished) { finished = true; track("prompter_complete", { seconds: Math.round((Date.now() - openedAt) / 1000), speed: +speed.value }); }
      return;
    }
    scroller.scrollTop = pos;
    raf = requestAnimationFrame(frame);
  }
  function play() {
    if (playing) return;
    playing = true; ended = false; last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function pause() { playing = false; cancelAnimationFrame(raf); }
  function toggle() {
    if (counting || !review.hidden) return;
    if (ended) { pos = 0; scroller.scrollTop = 0; ended = false; }
    playing ? pause() : play();
  }
  function countdown(done) {
    var n = 3; count.dataset.on = "true"; count.textContent = n;
    counting = setInterval(function () {
      n--;
      if (n <= 0) { clearInterval(counting); counting = 0; count.dataset.on = "false"; done(); }
      else count.textContent = n;
    }, 800);
  }

  /* Camera + mic in one permission prompt */
  function camError(e) {
    var n = e && e.name, msg;
    if (n === "NotAllowedError" || n === "SecurityError") msg = isIOS ? "Camera or microphone blocked. Go to Settings > Safari > Camera and Microphone, set to Allow, then tap Record again." : "Camera or microphone blocked. Tap the lock or camera icon in the address bar, choose Allow, then tap Record again.";
    else if (n === "NotFoundError" || n === "OverconstrainedError") msg = "No camera found. You can still use Just read.";
    else if (n === "NotReadableError" || n === "AbortError") msg = "Your camera is in use by another app. Close it and try again.";
    else msg = "Camera not available in this browser. You can still use Just read.";
    statusEl.textContent = msg; track("camera_error", { error: n || "unknown" });
  }
  function getStream() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.reject({ name: "Unsupported" });
    var v = { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } };
    return navigator.mediaDevices.getUserMedia({ video: v, audio: { echoCancellation: true, noiseSuppression: true } }).then(function (s) {
      if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
      stream = s;
      cam.srcObject = s; cam.classList.add("on");
      cam.classList.toggle("selfie", facing === "user");
      showFlip();
      return s;
    });
  }
  function stopStream() {
    if (stream) { stream.getTracks().forEach(function (t) { t.stop(); }); stream = null; }
    cam.srcObject = null; cam.classList.remove("on");
  }
  function showFlip() {
    if (!navigator.mediaDevices.enumerateDevices) return;
    navigator.mediaDevices.enumerateDevices().then(function (l) {
      flipBtn.hidden = l.filter(function (d) { return d.kind === "videoinput"; }).length < 2;
    }).catch(function () {});
  }

  /* Recording */
  function pickType() {
    if (!window.MediaRecorder) return "";
    var t = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4;codecs=avc1,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
    for (var i = 0; i < t.length; i++) if (MediaRecorder.isTypeSupported(t[i])) return t[i];
    return "";
  }
  function fmt(sec) { return Math.floor(sec / 60) + ":" + ("0" + (sec % 60)).slice(-2); }
  function startRecording() {
    if (!stream || recorder) return;
    if (!window.MediaRecorder) { statusEl.textContent = "Recording is not supported in this browser."; return; }
    var type = pickType();
    chunks = [];
    try { recorder = new MediaRecorder(stream, type ? { mimeType: type, videoBitsPerSecond: 6000000 } : undefined); }
    catch (e) { try { recorder = new MediaRecorder(stream); } catch (e2) { recorder = null; return; } }
    var mime = recorder.mimeType || type || "video/webm";
    recorder.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
    recorder.onstop = function () {
      clearInterval(recTimer); recInd.hidden = true; prompter.dataset.rec = "false";
      var r = recorder; recorder = null;
      if (!chunks.length || !r) return;
      resultExt = /mp4/.test(mime) ? "mp4" : "webm";
      var blob = new Blob(chunks, { type: mime.split(";")[0] });
      if (resultUrl) URL.revokeObjectURL(resultUrl);
      resultUrl = URL.createObjectURL(blob);
      var stamp = new Date().toISOString().slice(0, 16).replace(/[-T:]/g, "");
      try { resultFile = new File([blob], "autocue-" + stamp + "." + resultExt, { type: blob.type }); } catch (e) { resultFile = null; }
      showReview();
      track("recording_saved", { seconds: Math.round((Date.now() - recStart) / 1000) });
    };
    recorder.start(1000); recStart = Date.now();
    prompter.dataset.rec = "true";
    recInd.hidden = false; recTime.textContent = "0:00";
    recTimer = setInterval(function () { recTime.textContent = fmt(Math.round((Date.now() - recStart) / 1000)); }, 500);
    track("recording_start");
  }
  /* Desktop: let the user pick a folder to save videos to (File System Access API, Chrome/Edge) */
  var canPickFolder = !isMobile && typeof window.showDirectoryPicker === "function";
  var folderHandle = null;
  function idb(mode, fn) {
    return new Promise(function (res, rej) {
      var o = indexedDB.open("autocue", 1);
      o.onupgradeneeded = function () { o.result.createObjectStore("kv"); };
      o.onerror = function () { rej(o.error); };
      o.onsuccess = function () {
        var tx = o.result.transaction("kv", mode), r = fn(tx.objectStore("kv"));
        tx.oncomplete = function () { res(r && r.result); }; tx.onerror = function () { rej(tx.error); };
      };
    });
  }
  function folderLabel() { folderBtn.textContent = folderHandle ? "Save folder: " + folderHandle.name + " (change)" : "Choose save folder"; }
  function pickFolder() {
    return window.showDirectoryPicker({ id: "autocue", mode: "readwrite", startIn: "videos" }).then(function (h) {
      folderHandle = h; folderLabel();
      idb("readwrite", function (st) { return st.put(h, "dir"); }).catch(function () {});
      track("save_folder_chosen");
      return h;
    });
  }
  function writeToFolder() {
    var name = resultFile ? resultFile.name : "autocue-recording." + resultExt;
    return folderHandle.requestPermission({ mode: "readwrite" }).then(function (p) {
      if (p !== "granted") throw new Error("denied");
      return folderHandle.getFileHandle(name, { create: true });
    }).then(function (fh) { return fh.createWritable(); })
      .then(function (w) { return fetch(resultUrl).then(function (r) { return r.blob(); }).then(function (b) { return w.write(b); }).then(function () { return w.close(); }); })
      .then(function () { track("recording_saved_to_folder"); saveTip.textContent = "Saved to " + folderHandle.name + "/" + name; });
  }
  if (canPickFolder) {
    folderBtn.hidden = false; folderLabel();
    idb("readonly", function (st) { return st.get("dir"); }).then(function (h) { if (h) { folderHandle = h; folderLabel(); } }).catch(function () {});
    folderBtn.addEventListener("click", function () { pickFolder().catch(function () {}); });
  }
  function canShareFile() { return !!(resultFile && navigator.canShare && navigator.canShare({ files: [resultFile] })); }
  function showReview() {
    resultVideo.src = resultUrl;
    var share = canShareFile();
    if (isIOS && share) { saveBtn.textContent = "Save to camera roll"; saveTip.textContent = "Then tap Save Video."; }
    else if (isAndroid) { saveBtn.textContent = "Save to gallery"; saveTip.textContent = "It goes to Downloads and shows in your Photos or Gallery app."; }
    else if (share) { saveBtn.textContent = "Save video"; saveTip.textContent = "Choose Save Video or Save to Files."; }
    else { saveBtn.textContent = "Download video"; saveTip.textContent = ""; }
    review.hidden = false;
    saveBtn.focus();
  }
  function download() {
    var a = document.createElement("a");
    a.href = resultUrl; a.download = resultFile ? resultFile.name : "autocue-recording." + resultExt;
    document.body.appendChild(a); a.click(); a.remove();
    track("recording_downloaded");
  }
  saveBtn.addEventListener("click", function () {
    if (!resultUrl) return;
    if (canPickFolder) {
      (folderHandle ? Promise.resolve(folderHandle) : pickFolder()).then(writeToFolder)
        .catch(function (e) { if (e && e.name === "AbortError") return; download(); });
      return;
    }
    if (isAndroid || !canShareFile()) { download(); return; }
    navigator.share({ files: [resultFile] }).then(function () { track("recording_shared"); saveTip.textContent = "Saved. Retake or edit your script."; })
      .catch(function (e) { if (e && e.name !== "AbortError") download(); });
  });
  function stopRecording() {
    if (recorder && recorder.state !== "inactive") { try { recorder.stop(); } catch (e) {} }
    else { clearInterval(recTimer); recInd.hidden = true; prompter.dataset.rec = "false"; }
  }

  /* Open / stop / retake */
  function show(text) {
    statusEl.textContent = "";
    save(); sync();
    ptext.textContent = text;
    prompter.dataset.open = "true";
    document.body.style.overflow = "hidden";
    review.hidden = true;
    pos = 0; scroller.scrollTop = 0; playing = false; ended = false;
    openedAt = Date.now(); finished = false;
  }
  function begin() {
    pos = 0; scroller.scrollTop = 0; ended = false; review.hidden = true;
    countdown(function () { if (recordMode) startRecording(); play(); });
  }
  function open(withRec) {
    if (typeof stopListening === "function") stopListening();
    var text = script.value.trim();
    if (!text) { statusEl.textContent = "Add your script first."; track("prompter_start_blocked", { reason: "empty_script" }); script.focus(); return; }
    recordMode = withRec;
    track("prompter_start", { word_count: words(text), speed: +speed.value, font_size: +size.value, mirror: isOn(mirrorBtn), camera: withRec, recording: withRec });
    if (!withRec) { stopStream(); flipBtn.hidden = true; show(text); begin(); return; }
    statusEl.textContent = "Allow camera and microphone when asked.";
    recordGo.disabled = true;
    (stream ? Promise.resolve(stream) : getStream()).then(function () {
      recordGo.disabled = false; show(text); begin();
    }).catch(function (e) { recordGo.disabled = false; camError(e); });
  }
  function stop() {
    pause();
    if (counting) { clearInterval(counting); counting = 0; count.dataset.on = "false"; }
    track("prompter_close", { seconds: Math.round((Date.now() - openedAt) / 1000), completed: finished });
    if (recorder) { stopRecording(); return; } /* review screen appears when the file is ready */
    exit();
  }
  function exit() {
    pause();
    if (counting) { clearInterval(counting); counting = 0; count.dataset.on = "false"; }
    stopRecording();
    review.hidden = true; resultVideo.removeAttribute("src");
    prompter.dataset.open = "false";
    document.body.style.overflow = "";
    stopStream(); flipBtn.hidden = true;
    recordGo.focus();
  }

  function bump(el, d) { el.value = clamp(+el.value + d, +el.min, +el.max); sync(); save(); }

  script.addEventListener("input", save);
  speed.addEventListener("input", function () { sync(); save(); });
  size.addEventListener("input", function () { sync(); save(); });
  mirrorBtn.addEventListener("click", function () { setPressed(mirrorBtn, !isOn(mirrorBtn)); sync(); save(); track("mirror_toggle", { enabled: isOn(mirrorBtn) }); });
  recordGo.addEventListener("click", function () { open(true); });
  readGo.addEventListener("click", function () { open(false); });
  $("closeBtn").addEventListener("click", stop);
  $("retakeBtn").addEventListener("click", function () { track("retake"); resultVideo.pause(); begin(); });
  $("doneBtn").addEventListener("click", exit);
  flipBtn.addEventListener("click", function () {
    if (recorder) return;
    facing = facing === "user" ? "environment" : "user";
    getStream().catch(camError);
  });
  $("slowBtn").addEventListener("click", function () { bump(speed, -1); track("speed_change", { direction: "slower", speed: +speed.value }); });
  $("fastBtn").addEventListener("click", function () { bump(speed, 1); track("speed_change", { direction: "faster", speed: +speed.value }); });
  $("smallBtn").addEventListener("click", function () { bump(size, -4); track("font_size_change", { direction: "smaller", font_size: +size.value }); });
  $("bigBtn").addEventListener("click", function () { bump(size, 4); track("font_size_change", { direction: "larger", font_size: +size.value }); });
  scroller.addEventListener("click", toggle);
  scroller.addEventListener("wheel", function () { pos = scroller.scrollTop; }, { passive: true });
  scroller.addEventListener("touchend", function () { pos = scroller.scrollTop; }, { passive: true });
  document.addEventListener("keydown", function (e) {
    if (prompter.dataset.open !== "true") return;
    if (e.key === "Escape") { if (!review.hidden) exit(); else stop(); }
    else if (e.key === " " && e.target === document.body) { e.preventDefault(); toggle(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); bump(speed, 1); }
    else if (e.key === "ArrowDown") { e.preventDefault(); bump(speed, -1); }
  });
  document.addEventListener("visibilitychange", function () { if (document.hidden && playing) pause(); });
  window.addEventListener("pagehide", function () { if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); });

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
