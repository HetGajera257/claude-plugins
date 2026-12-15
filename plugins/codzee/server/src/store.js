// Local state: the sign-in token, settings, last review per repository,
// and the change snapshot taken when each task starts.
// Everything lives in ~/.codzee/claude-code (or $CODZEE_HOME), readable only by the user.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";

export const HOME = process.env.CODZEE_HOME || path.join(os.homedir(), ".codzee", "claude-code");

const TOKEN_RE = /^czed_[A-Za-z0-9_-]{40,60}$/;
const DEFAULT_SETTINGS = { autoReview: false, reviewOnFinish: false };

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
}

function readJSON(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

function writeFile(file, text) {
  ensureDir(path.dirname(file));
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, text, { mode: 0o600 });
  fs.renameSync(tmp, file);
}

const writeJSON = (file, data) => writeFile(file, JSON.stringify(data, null, 2));
const key = (text) => crypto.createHash("sha256").update(text).digest("hex").slice(0, 24);

// Token -------------------------------------------------------------------
const tokenFile = () => path.join(HOME, "token");

export function getToken() {
  try {
    const t = fs.readFileSync(tokenFile(), "utf8").trim();
    return TOKEN_RE.test(t) ? t : null;
  } catch {
    return null;
  }
}

export function setToken(token) {
  if (!TOKEN_RE.test(token)) throw new Error("Codzee sent a sign-in token in an unexpected format.");
  writeFile(tokenFile(), token);
}

export function clearToken() {
  fs.rmSync(tokenFile(), { force: true });
}

// Settings ----------------------------------------------------------------
const settingsFile = () => path.join(HOME, "settings.json");

export function getSettings() {
  const s = readJSON(settingsFile(), {});
  return {
    autoReview: s.autoReview === true,
    reviewOnFinish: s.reviewOnFinish === true,
  };
}

export function updateSettings(patch) {
  const next = { ...DEFAULT_SETTINGS, ...getSettings() };
  if (typeof patch.autoReview === "boolean") next.autoReview = patch.autoReview;
  if (typeof patch.reviewOnFinish === "boolean") next.reviewOnFinish = patch.reviewOnFinish;
  writeJSON(settingsFile(), next);
  return next;
}

// Last review per repository ----------------------------------------------
const reviewFile = (root) => path.join(HOME, "reviews", `${key(root)}.json`);

export function getLastReview(root) {
  return readJSON(reviewFile(root), null);
}

export function saveLastReview(root, record) {
  writeJSON(reviewFile(root), { ...record, root, savedAt: new Date().toISOString() });
}

// Change snapshot at the start of each task (per Claude session) ----------
const turnFile = (sessionId) =>
  path.join(HOME, "sessions", `${key(String(sessionId || "default"))}.json`);

export function getTurnStart(sessionId) {
  return readJSON(turnFile(sessionId), null);
}

export function saveTurnStart(sessionId, root, fingerprint) {
  writeJSON(turnFile(sessionId), { root, fingerprint, at: Date.now() });
}
