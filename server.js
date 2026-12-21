const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
let mongoose = null;
try {
  mongoose = require("mongoose");
} catch (_) {}

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, "state.json");
const MONGODB_URI = process.env.MONGODB_URI || process.env.MONGO_URI || process.env.MONGO_URL || process.env.DATABASE_URL || "";

app.use(cors());
app.use(express.json({ limit: "18mb" }));
app.use(express.urlencoded({ extended: true, limit: "18mb" }));

const DEFAULT_CONFIG = {
  shortcutUrl: "https://www.icloud.com/shortcuts/9e90e8b02c9e40e5b87a8e30ae849501",
  firstTapShortcut: true,
  linkOpenTarget: "safari", // "safari" | "aura"
  linkSafari: {
    shortcut: true,
    screenshotTap: true,
    screenshotBottom: true,
    lockCancel: true,
    lockEmergency: true,
    share: true,
    more: true,
    done: true,
    undo: true,
    checklist: true,
    paperclip: true,
    markup: true,
    compose: true,
    aa: true,
    table: true
  },
  buttonRedirects: {
    share: "",
    more: "",
    done: "",
    undo: "",
    checklist: "",
    paperclip: "",
    markup: "",
    compose: "",
    aa: "",
    table: ""
  },
  buttonRedirectEnabled: {},
  notesTheme: "auto",
  typoTriggerLine: 0,
  unlockOutcome: "quit", // "quit" | "notes" | "screenshot" | "safari" | "smartcalc"
  unlockSafariUrl: "",
  customScreenshotDataUrl: "",
  customScreenshotDarkDataUrl: "",
  screenshotTapUrl: "https://icontrol-magic.onrender.com/p/0299",
  screenshotBottomUrl: "",
  lockDigits: 6,
  lockAttemptsToUnlock: 1,
  lockGlassStyle: "liquid", // "liquid" | "crystal" | "backdrop"
  lockBlur: 0,
  lockBlurAmount: 55,
  falKey: "",
  ghostUnlockMode: "keys", // "keys" | "dots_only"
  ghostUnlockDelays: [1.4, 0.5, 0.5, 0.5, 0.5, 0.5],
  lockCancelUrl: "https://www.icloud.com/shortcuts/c76944441d834e95a4664fc9681182c1",
  lockEmergencyUrl: "",
  injectPushEnabled: true,
  injectApiUrl: "https://11z.co/_w/19470/selection",
  ntfyEnabled: false,
  ntfyTopic: "",
  lockApiPeekMode: "single",
  lockApiPeeks: [
    { label: "Inject", url: "https://11z.co/_w/19470/selection", field: "", maxValues: "1" }
  ],
  updatedAt: 0
};

const DEFAULT_STATE = {
  config: { ...DEFAULT_CONFIG },
  notesPeek: {
    title: "",
    text: "",
    drawingDataUrl: "",
    mode: "text",
    updatedAt: 0
  },
  passcodes: [],
  presets: [],
  userDefaults: null
};

let state = JSON.parse(JSON.stringify(DEFAULT_STATE));

let StateModel = null;
if (mongoose) {
  const NotesLockStateSchema = new mongoose.Schema({
    key: { type: String, default: "notes_lockscreen_state", unique: true },
    config: { type: Object, default: {} },
    notesPeek: { type: Object, default: {} },
    passcodes: { type: Array, default: [] }
  }, { timestamps: true, strict: false, minimize: false });
  try {
    StateModel = mongoose.model("NotesLockState", NotesLockStateSchema);
  } catch (_) {
    StateModel = mongoose.models.NotesLockState;
  }
}

let isMongoConnected = false;
let lastMongoError = "";
async function initMongo() {
  if (!mongoose || !MONGODB_URI) {
    lastMongoError = !mongoose ? "mongoose not loaded" : "MONGODB_URI env var not set on Render";
    console.log("No MONGODB_URI provided. Using local state.json fallback.");
    return;
  }
  try {
    mongoose.connection.on("disconnected", () => { isMongoConnected = false; });
    mongoose.connection.on("reconnected", () => { isMongoConnected = true; lastMongoError = ""; });
    await mongoose.connect(MONGODB_URI, {
      serverSelectionTimeoutMS: 8000,
      socketTimeoutMS: 45000
    });
    isMongoConnected = true;
    lastMongoError = "";
    console.log("MongoDB connected.");

    const doc = await StateModel.findOne({ key: "notes_lockscreen_state" }).lean();
    if (doc) {
      if (doc.config && typeof doc.config === "object") {
        state.config = { ...DEFAULT_CONFIG, ...doc.config };
      }
      if (doc.notesPeek && typeof doc.notesPeek === "object") {
        state.notesPeek = { ...DEFAULT_STATE.notesPeek, ...doc.notesPeek };
      }
      if (Array.isArray(doc.passcodes)) {
        state.passcodes = doc.passcodes.slice(0, 60);
      }
      if (Array.isArray(doc.presets)) {
        state.presets = doc.presets.slice(0, 25);
      }
      if (doc.userDefaults && typeof doc.userDefaults === "object") {
        state.userDefaults = doc.userDefaults;
      }
      console.log("Loaded state from MongoDB.");
    } else {
      await StateModel.create({ key: "notes_lockscreen_state", ...state });
      console.log("Seeded initial state into MongoDB.");
    }
  } catch (err) {
    isMongoConnected = false;
    lastMongoError = err.message || "connection failed";
    console.error("MongoDB connection failed:", err.message);
  }
}

function loadLocalState() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
      if (raw && typeof raw === "object") {
        if (raw.config) state.config = { ...DEFAULT_CONFIG, ...raw.config };
        if (raw.notesPeek) state.notesPeek = { ...DEFAULT_STATE.notesPeek, ...raw.notesPeek };
        if (Array.isArray(raw.passcodes)) state.passcodes = raw.passcodes.slice(0, 60);
        if (Array.isArray(raw.presets)) state.presets = raw.presets.slice(0, 25);
        if (raw.userDefaults && typeof raw.userDefaults === "object") state.userDefaults = raw.userDefaults;
      }
    }
  } catch (_) {}
}

async function saveState() {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(state, null, 2), "utf8");
  } catch (_) {}
  if (isMongoConnected && StateModel) {
    try {
      await StateModel.findOneAndUpdate(
        { key: "notes_lockscreen_state" },
        {
          $set: {
            config: state.config,
            notesPeek: state.notesPeek,
            passcodes: state.passcodes,
            presets: state.presets,
            userDefaults: state.userDefaults
          }
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
    } catch (err) {
      console.error("MongoDB save error:", err.message);
    }
  }
}

loadLocalState();
initMongo();

/* ---------------- Health / Cronjob Keep-Warm ---------------- */
let spectatorLastSeen = 0;
let pendingCommand = null;

app.get("/healthz", (req, res) => {
  res.json({
    ok: true,
    status: "ok",
    mongo: isMongoConnected,
    mongoConfigured: !!MONGODB_URI,
    mongoError: isMongoConnected ? "" : lastMongoError,
    now: Date.now()
  });
});
app.get("/ping", (req, res) => res.send("pong"));

app.post("/api/heartbeat", (req, res) => {
  const b = req.body || {};
  if (b.spectator) spectatorLastSeen = Date.now();
  const ageMs = spectatorLastSeen ? (Date.now() - spectatorLastSeen) : -1;
  const activeCmd = (pendingCommand && pendingCommand.expiresAt > Date.now()) ? pendingCommand : null;
  res.json({
    ok: true,
    spectatorConnected: spectatorLastSeen > 0 && ageMs < 9000,
    lastSeenMs: spectatorLastSeen,
    ageMs,
    mongo: isMongoConnected,
    pendingCommand: activeCmd
  });
});

app.post("/api/command", (req, res) => {
  const b = req.body || {};
  const type = String(b.type || "").trim();
  if (type !== "quit") return res.status(400).json({ ok: false, error: "Unsupported command" });
  pendingCommand = { type: "quit", id: Date.now(), expiresAt: Date.now() + 15000 };
  res.json({ ok: true, pendingCommand });
});

app.get("/api/heartbeat", (req, res) => {
  const ageMs = spectatorLastSeen ? (Date.now() - spectatorLastSeen) : -1;
  res.json({
    ok: true,
    spectatorConnected: spectatorLastSeen > 0 && ageMs < 9000,
    lastSeenMs: spectatorLastSeen,
    ageMs,
    mongo: isMongoConnected
  });
});

/* ---------------- Config Sync ---------------- */
const _shortcutFileCache = new Map();
async function handleShortcutFileReq(req, res) {
  try {
    let id = String(req.params.file || req.query.id || "").replace(/\.shortcut$/i, "").replace(/[^a-f0-9]/gi, "");
    if (!id && req.query.url) {
      const m = String(req.query.url).match(/icloud\.com\/shortcuts\/([a-f0-9]{16,64})/i);
      if (m) id = m[1];
    }
    if (!id) return res.status(400).send("Invalid shortcut ID");
    let entry = _shortcutFileCache.get(id);
    if (!entry || (Date.now() - entry.ts) > 60 * 60 * 1000) {
      const r = await fetch(`https://www.icloud.com/shortcuts/api/records/${id}`, {
        headers: { "User-Agent": "Mozilla/5.0" }
      });
      if (!r.ok) return res.status(502).send("Upstream error");
      const data = await r.json();
      const rawDownloadURL = data?.fields?.signedShortcut?.value?.downloadURL || data?.fields?.shortcut?.value?.downloadURL;
      const name = String(data?.fields?.name?.value || "Shortcut").replace(/["\\/\r\n]+/g, "").trim() || "Shortcut";
      if (!rawDownloadURL) return res.status(404).send("Shortcut not found");
      const downloadURL = rawDownloadURL.replace(/\$\{f\}/g, encodeURIComponent(name + ".shortcut"));
      const fileRes = await fetch(downloadURL);
      if (!fileRes.ok) return res.status(502).send("Download failed");
      const buf = Buffer.from(await fileRes.arrayBuffer());
      entry = { buf, name, ts: Date.now() };
      _shortcutFileCache.set(id, entry);
    }
    res.setHeader("Content-Type", "application/octet-stream");
    res.setHeader("Content-Disposition", `attachment; filename="${entry.name}.shortcut"`);
    res.setHeader("X-Shortcut-Name", entry.name);
    res.setHeader("Access-Control-Expose-Headers", "X-Shortcut-Name, Content-Disposition");
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.send(entry.buf);
  } catch (err) {
    res.status(500).send(String(err.message || err));
  }
}
app.get("/api/shortcut/file", handleShortcutFileReq);
app.get("/api/shortcut/file/:file", handleShortcutFileReq);

app.get("/api/shortcut/resolve", async (req, res) => {
  try {
    const rawUrl = String(req.query.url || "").trim();
    const m = rawUrl.match(/icloud\.com\/shortcuts\/([a-f0-9]{16,64})/i);
    if (!m) return res.status(400).json({ ok: false, error: "Not an iCloud shortcut URL" });
    const id = m[1];
    const r = await fetch(`https://www.icloud.com/shortcuts/api/records/${id}`, {
      headers: { "User-Agent": "Mozilla/5.0" }
    });
    if (!r.ok) return res.status(502).json({ ok: false, error: "Apple API HTTP " + r.status });
    const data = await r.json();
    const rawDownloadURL = data?.fields?.signedShortcut?.value?.downloadURL || data?.fields?.shortcut?.value?.downloadURL;
    const name = data?.fields?.name?.value || "Shortcut";
    if (!rawDownloadURL) return res.status(404).json({ ok: false, error: "No downloadURL found" });
    const proto = req.headers["x-forwarded-proto"] || req.protocol || "https";
    const host = req.headers["x-forwarded-host"] || req.get("host");
    const proxyUrl = `${proto}://${host}/api/shortcut/file/${id}.shortcut`;
    const importUrl = `shortcuts://import-shortcut?url=${encodeURIComponent(proxyUrl)}&name=${encodeURIComponent(name)}`;
    res.json({ ok: true, id, name, downloadURL: proxyUrl, importUrl });
  } catch (err) {
    res.status(500).json({ ok: false, error: String(err.message || err) });
  }
});

let latestWallpaper = { dataUrl: "", cleaned: false, ts: 0 };

app.get("/api/config", (req, res) => {
  res.json({ ...state.config, latestWallpaperTs: latestWallpaper.ts || 0 });
});

app.get("/api/wallpaper/latest", (req, res) => {
  res.json({ ok: true, ...latestWallpaper });
});

app.post("/api/wallpaper/shortcut", async (req, res) => {
  try {
    const b = req.body || {};
    if (b.outUrl || (b.cleaned && b.url)) {
      const directUrl = String(b.outUrl || b.url).trim();
      const ts = Date.now();
      latestWallpaper = { dataUrl: directUrl, cleaned: true, ts };
      return res.json({ ok: true, ts, cleaned: true, url: directUrl });
    }
    const raw = (b.image || b.dataUrl || b.image_url) || "";
    if (!raw || typeof raw !== "string") {
      return res.status(400).json({ ok: false, error: "Missing image" });
    }
    let image_url = raw.trim();
    if (!image_url.startsWith("data:") && !image_url.startsWith("http")) {
      image_url = "data:image/jpeg;base64," + image_url;
    }
    const ts = Date.now();
    latestWallpaper = { dataUrl: image_url, cleaned: false, ts };
    res.json({ ok: true, ts });

    const falKey = getSanitizedFalKey((b.falKey || b.key) || state.config.falKey);
    if (!falKey) return;
    (async () => {
      try {
        const outUrl = await runFalWallpaperClean({
          falKey,
          image_url,
          model: b.model || FAL_FAST_MODEL,
          prompt: b.prompt || LOCK_UI_PROMPT,
          aspect_ratio: b.aspect_ratio || "9:16",
          mask_url: b.mask_url || "",
          maskMode: b.maskMode || "lock"
        });
        if (!outUrl) return;
        latestWallpaper = { dataUrl: outUrl, cleaned: true, ts: Date.now() };
      } catch (_) {}
    })();
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message || "shortcut upload failed" });
  }
});

app.post("/api/config", async (req, res) => {
  const b = req.body || {};
  const c = state.config;
  if (typeof b.shortcutUrl === "string") c.shortcutUrl = b.shortcutUrl.trim();
  if (typeof b.firstTapShortcut === "boolean") c.firstTapShortcut = b.firstTapShortcut;
  if (["safari", "aura"].includes(b.linkOpenTarget)) c.linkOpenTarget = b.linkOpenTarget;
  if (b.linkSafari && typeof b.linkSafari === "object") {
    const allowedLinkKeys = ["shortcut","screenshotTap","screenshotBottom","lockCancel","lockEmergency","share","more","done","undo","checklist","paperclip","markup","compose","aa","table"];
    const nextSafari = Object.assign({}, c.linkSafari || {});
    for (const k of allowedLinkKeys) {
      if (typeof b.linkSafari[k] === "boolean" || b.linkSafari[k] === "shortcuts" || b.linkSafari[k] === "share_file") nextSafari[k] = b.linkSafari[k];
    }
    c.linkSafari = nextSafari;
  }
  if (b.buttonRedirects && typeof b.buttonRedirects === "object") {
    const allowedBtnKeys = ["share", "more", "done", "undo", "checklist", "paperclip", "markup", "compose", "aa", "table"];
    const nextMap = Object.assign({}, c.buttonRedirects || {});
    for (const k of allowedBtnKeys) {
      if (typeof b.buttonRedirects[k] === "string") nextMap[k] = b.buttonRedirects[k].trim();
    }
    c.buttonRedirects = nextMap;
  }
  if (b.buttonRedirectEnabled && typeof b.buttonRedirectEnabled === "object") {
    const allowedBtnKeys = ["share", "more", "done", "undo", "checklist", "paperclip", "markup", "compose", "aa", "table"];
    const nextEn = Object.assign({}, c.buttonRedirectEnabled || {});
    for (const k of allowedBtnKeys) {
      if (typeof b.buttonRedirectEnabled[k] === "boolean") nextEn[k] = b.buttonRedirectEnabled[k];
    }
    c.buttonRedirectEnabled = nextEn;
  }
  if (["dark", "light", "auto"].includes(b.notesTheme)) c.notesTheme = b.notesTheme;
  if (isFinite(Number(b.typoTriggerLine)) && Number(b.typoTriggerLine) >= 0) c.typoTriggerLine = Math.max(0, Math.min(10, Math.round(Number(b.typoTriggerLine))));
  if (["quit", "notes", "screenshot", "safari", "smartcalc"].includes(b.unlockOutcome)) c.unlockOutcome = b.unlockOutcome;
  if (typeof b.unlockSafariUrl === "string") c.unlockSafariUrl = b.unlockSafariUrl.trim();
  if (typeof b.customScreenshotDataUrl === "string") c.customScreenshotDataUrl = b.customScreenshotDataUrl;
  if (typeof b.customScreenshotDarkDataUrl === "string") c.customScreenshotDarkDataUrl = b.customScreenshotDarkDataUrl;
  if (typeof b.screenshotTapUrl === "string") c.screenshotTapUrl = b.screenshotTapUrl.trim();
  if (typeof b.screenshotBottomUrl === "string") c.screenshotBottomUrl = b.screenshotBottomUrl.trim();
  if ([4, 6].includes(Number(b.lockDigits))) c.lockDigits = Number(b.lockDigits);
  if ([1, 2, 3].includes(Number(b.lockAttemptsToUnlock))) c.lockAttemptsToUnlock = Number(b.lockAttemptsToUnlock);
  if (["liquid", "crystal", "backdrop"].includes(b.lockGlassStyle)) c.lockGlassStyle = b.lockGlassStyle;
  if (["keys", "dots_only"].includes(b.ghostUnlockMode)) c.ghostUnlockMode = b.ghostUnlockMode;
  if (Array.isArray(b.ghostUnlockDelays)) {
    c.ghostUnlockDelays = [0, 1, 2, 3, 4, 5].map(i => {
      const v = Number(b.ghostUnlockDelays[i]);
      return Number.isFinite(v) && v >= 0 ? Math.min(30, v) : (i === 0 ? 1.4 : 0.5);
    });
  }
  if (isFinite(Number(b.lockBlur)) && Number(b.lockBlur) >= 0) c.lockBlur = Math.max(0, Math.min(80, Number(b.lockBlur)));
  if (isFinite(Number(b.lockBlurAmount)) && Number(b.lockBlurAmount) >= 8) c.lockBlurAmount = Math.max(8, Math.min(90, Number(b.lockBlurAmount)));
  if (typeof b.falKey === "string") c.falKey = b.falKey.trim();
  if (typeof b.lockCancelUrl === "string") c.lockCancelUrl = b.lockCancelUrl.trim();
  if (typeof b.lockEmergencyUrl === "string") c.lockEmergencyUrl = b.lockEmergencyUrl.trim();
  if (typeof b.injectPushEnabled === "boolean") c.injectPushEnabled = b.injectPushEnabled;
  if (typeof b.injectApiUrl === "string") c.injectApiUrl = b.injectApiUrl.trim();
  if (typeof b.ntfyEnabled === "boolean") c.ntfyEnabled = b.ntfyEnabled;
  if (typeof b.ntfyTopic === "string") c.ntfyTopic = b.ntfyTopic.trim();
  if (b.lockApiPeekMode === "single" || b.lockApiPeekMode === "all") c.lockApiPeekMode = b.lockApiPeekMode;
  if (Array.isArray(b.lockApiPeeks)) {
    c.lockApiPeeks = b.lockApiPeeks.slice(0, 12).map(it => ({
      label: String(it.label || "").trim(),
      url: String(it.url || "").trim(),
      field: String(it.field || "").trim(),
      maxValues: ["1", "3", "5", "all"].includes(String(it.maxValues || "1")) ? String(it.maxValues || "1") : "1"
    }));
  }
  c.updatedAt = Date.now();
  await saveState();
  res.json({ ok: true, config: c });
});

let _ntfyNotesTimer = null;
let _lastNtfyNotesMsg = "";
let _lastAuraOpenAt = 0;

function isAuraBrowserActive(reqBody) {
  if (reqBody && (reqBody.skipNtfy || reqBody.inAuraBrowser || reqBody.auraOpen)) return true;
  return Date.now() - _lastAuraOpenAt < 45000;
}

app.post("/api/aura-presence", (req, res) => {
  const b = req.body || {};
  if (b.auraOpen === false) _lastAuraOpenAt = 0;
  else _lastAuraOpenAt = Date.now();
  res.json({ ok: true, auraActive: Date.now() - _lastAuraOpenAt < 45000 });
});

async function sendNtfyNotification(title, message, opts = {}) {
  if (!opts.forceTest && isAuraBrowserActive(opts.reqBody)) {
    return { ok: false, suppressed: true, reason: "Aura Browser open on phone" };
  }
  let topic = String(state.config.ntfyTopic || process.env.NTFY_TOPIC || "").trim();
  topic = topic.replace(/^https?:\/\/ntfy\.sh\//i, "").replace(/^\/+|\/+$/g, "");
  const enabled = state.config.ntfyEnabled || (!!process.env.NTFY_TOPIC && state.config.ntfyEnabled !== false);
  if (!topic || !enabled || !message) return { ok: false, error: "ntfy not enabled or missing topic" };
  const url = "https://ntfy.sh/" + encodeURIComponent(topic);
  const cleanTitle = String(title || "Peek").replace(/[^\x20-\x7E]/g, "-");
  const fetchOpts = { method: "POST", headers: { "Title": cleanTitle, "Priority": "high" }, body: String(message) };
  try {
    const r = await fetch(url, fetchOpts);
    if (!r.ok) throw new Error("HTTP " + r.status);
    return { ok: true };
  } catch (err) {
    setTimeout(() => { fetch(url, fetchOpts).catch(() => {}); }, 500);
    return { ok: false, error: String(err.message || err) };
  }
}

app.post("/api/ntfy/test", async (req, res) => {
  const result = await sendNtfyNotification("NotesLockScreen Test", "ntfy push notifications are working!", { forceTest: true });
  res.status(result.ok ? 200 : 502).json(result);
});

/* ---------------- Live Notes Peek ---------------- */
app.get("/api/notes/peek", (req, res) => {
  res.json({ ok: true, notesPeek: state.notesPeek });
});

app.post("/api/notes/peek", async (req, res) => {
  const b = req.body || {};
  state.notesPeek = {
    title: typeof b.title === "string" ? b.title : state.notesPeek.title,
    text: typeof b.text === "string" ? b.text : state.notesPeek.text,
    typoRaw: typeof b.typoRaw === "string" ? b.typoRaw : "",
    typoGuess: typeof b.typoGuess === "string" ? b.typoGuess : "",
    screenText: typeof b.screenText === "string" ? b.screenText : "",
    drawingDataUrl: (typeof b.drawingDataUrl === "string" && b.drawingDataUrl.trim()) ? b.drawingDataUrl : state.notesPeek.drawingDataUrl,
    mode: ["text", "draw"].includes(b.mode) ? b.mode : (state.notesPeek.mode || "text"),
    updatedAt: Date.now()
  };
  await saveState();
  if (b.inAuraBrowser || b.auraOpen) _lastAuraOpenAt = Date.now();
  const noteMsg = (state.notesPeek.typoGuess || state.notesPeek.text || "").trim();
  if (noteMsg && noteMsg !== _lastNtfyNotesMsg) {
    clearTimeout(_ntfyNotesTimer);
    _ntfyNotesTimer = setTimeout(() => {
      _lastNtfyNotesMsg = noteMsg;
      sendNtfyNotification("Notes Peek", noteMsg, { reqBody: b });
    }, 1500);
  }
  res.json({ ok: true, updatedAt: state.notesPeek.updatedAt });
});

app.post("/api/notes/clear", async (req, res) => {
  state.notesPeek = { title: "", text: "", typoRaw: "", typoGuess: "", screenText: "", drawingDataUrl: "", mode: "text", updatedAt: Date.now() };
  await saveState();
  res.json({ ok: true });
});

/* ---------------- Passcode History ---------------- */
app.get("/api/passcodes", (req, res) => {
  res.json({ ok: true, passcodes: state.passcodes });
});

app.post("/api/passcodes", async (req, res) => {
  const b = req.body || {};
  const code = String(b.code || "").replace(/\D/g, "");
  if (!code) return res.status(400).json({ ok: false, error: "Missing code" });
  const entry = {
    code,
    digits: Number(b.digits) || code.length,
    tag: typeof b.tag === "string" ? b.tag.trim() : "",
    name: typeof b.name === "string" ? b.name.trim().slice(0, 60) : "",
    ts: Number(b.ts) || Date.now()
  };
  state.passcodes.unshift(entry);
  state.passcodes = state.passcodes.slice(0, 60);
  await saveState();

  if (state.config.injectPushEnabled && state.config.injectApiUrl) {
    fetch(state.config.injectApiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ value: code, selection: code })
    }).catch(() => {});
  }
  if (b.inAuraBrowser || b.auraOpen) _lastAuraOpenAt = Date.now();
  sendNtfyNotification("Passcode" + (entry.tag ? " · " + entry.tag : ""), code, { reqBody: b });
  res.json({ ok: true, entry });
});

app.post("/api/passcodes/name", async (req, res) => {
  const b = req.body || {};
  const ts = Number(b.ts);
  const code = String(b.code || "");
  const name = String(b.name || "").trim().slice(0, 60);
  let target = state.passcodes.find(it => (ts && it.ts === ts && (!code || it.code === code)));
  if (!target && typeof b.index === "number" && state.passcodes[b.index]) {
    target = state.passcodes[b.index];
  }
  if (!target) return res.status(404).json({ ok: false, error: "Passcode not found" });
  target.name = name;
  await saveState();
  res.json({ ok: true, entry: target });
});

app.post("/api/passcodes/delete", async (req, res) => {
  const b = req.body || {};
  const ts = Number(b.ts);
  const code = String(b.code || "");
  let idx = state.passcodes.findIndex(it => (ts && it.ts === ts && (!code || it.code === code)));
  if (idx < 0 && Number.isInteger(b.index) && state.passcodes[b.index]) {
    idx = b.index;
  }
  if (idx < 0) return res.status(404).json({ ok: false, error: "Passcode not found" });
  state.passcodes.splice(idx, 1);
  await saveState();
  res.json({ ok: true });
});

app.post("/api/passcodes/clear", async (req, res) => {
  state.passcodes = [];
  await saveState();
  res.json({ ok: true });
});

app.get("/api/presets", (req, res) => {
  res.json({ ok: true, presets: state.presets || [], userDefaults: state.userDefaults || null });
});

app.post("/api/presets", async (req, res) => {
  const b = req.body || {};
  const name = String(b.name || "").trim().slice(0, 48);
  const config = (b.config && typeof b.config === "object") ? b.config : { ...state.config };
  if (!name) return res.status(400).json({ ok: false, error: "Missing preset name" });
  const id = "p_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6);
  const entry = { id, name, config, updatedAt: Date.now() };
  state.presets = [entry, ...(state.presets || []).filter(p => p.name.toLowerCase() !== name.toLowerCase())].slice(0, 25);
  await saveState();
  res.json({ ok: true, entry, presets: state.presets });
});

app.post("/api/presets/delete", async (req, res) => {
  const id = String((req.body && req.body.id) || "");
  state.presets = (state.presets || []).filter(p => p.id !== id);
  await saveState();
  res.json({ ok: true, presets: state.presets });
});

app.post("/api/presets/defaults", async (req, res) => {
  const b = req.body || {};
  state.userDefaults = (b.config && typeof b.config === "object") ? b.config : { ...state.config };
  await saveState();
  res.json({ ok: true, userDefaults: state.userDefaults });
});

/* ---------------- Wallpaper AI Clean (fal object-removal) ---------------- */
function getSanitizedFalKey(overrideKey) {
  const raw = (overrideKey || process.env.FAL_KEY || process.env.FAL_API_KEY || "").trim();
  if (!raw) return "";
  const match = raw.match(/fal_sk_[a-zA-Z0-9]+:[a-zA-Z0-9]+/);
  if (match) return match[0];
  return raw.replace(/[\r\n]+/g, "").replace(/^Key\s+/i, "").replace(/^fal\s+ai\s*/i, "").trim();
}

const zlib = require("zlib");
const FAL_DEFAULT_MODEL = "fal-ai/image-editing/object-removal";
const FAL_FAST_MODEL = "fal-ai/bria/eraser";
const LOCK_UI_PROMPT =
  "clock digits, date text, status bar icons, battery icon, wifi icon, lock icon, notification banner, widgets, flashlight button, camera button, home indicator bar, keypad numbers, passcode dots, circular button outlines, translucent keypad circles, glass button borders";

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}
const _maskCache = {};
function buildLockscreenMaskDataUrl(mode = "lock") {
  if (_maskCache[mode]) return _maskCache[mode];
  const W = 270, H = 585;
  const raw = Buffer.alloc(H * (1 + W));
  const fillRect = (x0, y0, x1, y1) => {
    const rx0 = Math.max(0, Math.floor(x0 * W)), rx1 = Math.min(W, Math.ceil(x1 * W));
    const ry0 = Math.max(0, Math.floor(y0 * H)), ry1 = Math.min(H, Math.ceil(y1 * H));
    for (let y = ry0; y < ry1; y++) {
      const off = y * (1 + W) + 1;
      for (let x = rx0; x < rx1; x++) raw[off + x] = 255;
    }
  };
  fillRect(0, 0, 1, 0.065); // status bar + dynamic island
  if (mode === "passcode") {
    fillRect(0.15, 0.14, 0.85, 0.30); // Enter Passcode + dots
    fillRect(0.10, 0.32, 0.90, 0.82); // keypad circles
    fillRect(0.08, 0.87, 0.92, 0.95); // Emergency / Cancel
  } else {
    fillRect(0.10, 0.075, 0.90, 0.37); // date + clock + widgets
    fillRect(0.05, 0.84, 0.25, 0.955); // flashlight
    fillRect(0.75, 0.84, 0.95, 0.955); // camera
  }
  fillRect(0.26, 0.96, 0.74, 1.0); // home bar
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; ihdr[9] = 0; // 8-bit grayscale
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0))
  ]);
  _maskCache[mode] = "data:image/png;base64," + png.toString("base64");
  return _maskCache[mode];
}

async function runFalWallpaperClean({ falKey, image_url, model, prompt, aspect_ratio, mask_url, maskMode }) {
  const chosenModel = model || FAL_FAST_MODEL;
  const targetUrl = chosenModel.startsWith("http")
    ? chosenModel
    : "https://fal.run/" + chosenModel.replace(/^\/+/, "");
  const isBria = chosenModel.includes("bria/eraser");
  const resolvedMask = isBria ? (mask_url || buildLockscreenMaskDataUrl(maskMode || "lock")) : "";
  const payload = isBria
    ? { image_url, mask_url: resolvedMask, mask_type: "manual" }
    : { image_url, prompt: prompt || LOCK_UI_PROMPT, object_to_remove: prompt || LOCK_UI_PROMPT, aspect_ratio: aspect_ratio || "9:16" };
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), isBria ? 15000 : 45000);
  let falRes;
  let text = "";
  try {
    falRes = await fetch(targetUrl, {
      method: "POST",
      headers: { Authorization: "Key " + falKey, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: ac.signal
    });
    text = await falRes.text();
  } catch (err) {
    clearTimeout(timer);
    if (chosenModel !== FAL_DEFAULT_MODEL) {
      return runFalWallpaperClean({ falKey, image_url, model: FAL_DEFAULT_MODEL, prompt, aspect_ratio });
    }
    throw err;
  }
  clearTimeout(timer);
  let data;
  try { data = JSON.parse(text); } catch (_) { data = { raw: text }; }
  if (!falRes.ok) {
    if (chosenModel !== FAL_DEFAULT_MODEL) {
      return runFalWallpaperClean({ falKey, image_url, model: FAL_DEFAULT_MODEL, prompt, aspect_ratio });
    }
    throw new Error((data && (data.detail || data.error || data.message)) || ("fal error " + falRes.status));
  }
  const outUrl = (data.images && data.images[0] && data.images[0].url) || (data.image && data.image.url) || data.url || null;
  if (!outUrl && chosenModel !== FAL_DEFAULT_MODEL) {
    return runFalWallpaperClean({ falKey, image_url, model: FAL_DEFAULT_MODEL, prompt, aspect_ratio });
  }
  return outUrl;
}

app.post("/api/wallpaper/clean", async (req, res) => {
  try {
    const falKey = getSanitizedFalKey(req.body && (req.body.falKey || req.body.key));
    if (!falKey) {
      return res.status(500).json({
        ok: false,
        error: "FAL_KEY not set on server. Add FAL_KEY in Render env vars."
      });
    }
    const imageData = (req.body && (req.body.image || req.body.dataUrl || req.body.image_url)) || "";
    if (!imageData || typeof imageData !== "string") {
      return res.status(400).json({ ok: false, error: "Missing image (base64 data URL)" });
    }
    let image_url = imageData.trim();
    if (!image_url.startsWith("data:") && !image_url.startsWith("http")) {
      image_url = "data:image/jpeg;base64," + image_url;
    }
    const b = req.body || {};
    const requestedModel = b.model || FAL_FAST_MODEL;
    const outUrl = await runFalWallpaperClean({
      falKey,
      image_url,
      model: requestedModel,
      prompt: (typeof b.prompt === "string" && b.prompt.trim()) || LOCK_UI_PROMPT,
      aspect_ratio: b.aspect_ratio || "9:16",
      mask_url: b.mask_url || "",
      maskMode: b.maskMode || "lock"
    });
    if (!outUrl) return res.status(502).json({ ok: false, error: "No image in fal response" });
    return res.json({ ok: true, url: outUrl, dataUrl: outUrl, model: requestedModel });
  } catch (err) {
    console.error("wallpaper clean failed", err);
    return res.status(500).json({ ok: false, error: err.message || "clean failed" });
  }
});

app.get("/", (req, res) => {
  res.json({
    ok: true,
    service: "notes-lockscreen-backend",
    health: "/healthz",
    ping: "/ping",
    mongo: isMongoConnected
  });
});

app.listen(PORT, () => {
  console.log("Notes + LockScreen backend listening on port " + PORT);
});
