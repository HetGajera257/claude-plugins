// Client for the Codzee editor API (the same endpoints the VS Code extension uses).
import { API_URL, VERSION } from "./config.js";

export const NOT_SIGNED_IN = "Not signed in to Codzee. Run /codzee:login to sign in.";
const UNREACHABLE = "Could not reach Codzee. Check your connection and try again.";
const UNEXPECTED =
  "Codzee sent an answer this version of the plugin does not understand. Update the plugin and try again.";

const SEVERITIES = new Set(["critical", "major", "minor"]);
const isStr = (v) => typeof v === "string";
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const isLine = (v) => typeof v === "number" && Number.isInteger(v) && v >= 1;

// The editor API's messages are written for the VS Code extension
// ("Sign in again from VS Code"); point Claude Code users at /codzee:login instead.
function forClaudeCode(msg) {
  return msg
    .replace(/\bSign in (?:again )?(?:from|in) VS Code\b\.?/gi, "Run /codzee:login to sign in again.")
    .replace(/\b(?:from|in) VS Code\b/gi, "in Claude Code");
}

function errorMessage(status, body) {
  if (status === 401) return NOT_SIGNED_IN;
  const msg = body && typeof body === "object" ? body.message : undefined;
  if (isStr(msg) && msg.trim()) return forClaudeCode(msg.trim()).slice(0, 500);
  if (status === 0) return UNREACHABLE;
  if (status === 413) return "These changes are too large to send for review. Review fewer files at a time.";
  if (status === 429) return "Too many requests. Wait a minute and try again.";
  if (status >= 500) return "Codzee is not available right now. Try again in a few minutes.";
  return `Codzee answered with an error (${status}). Try again, or update the plugin.`;
}

async function call(path, { method = "GET", body, token } = {}, parse) {
  const headers = { Accept: "application/json", "User-Agent": `codzee-claude-plugin/${VERSION}` };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  let res;
  try {
    res = await fetch(API_URL + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    return { ok: false, status: 0, message: UNREACHABLE };
  }
  let data = null;
  try {
    data = JSON.parse(await res.text());
  } catch {
    data = null;
  }
  if (!res.ok) return { ok: false, status: res.status, message: errorMessage(res.status, data) };
  const value = parse(data);
  return value === null ? { ok: false, status: res.status, message: UNEXPECTED } : { ok: true, value };
}

function parseMe(d) {
  if (!d || typeof d !== "object") return null;
  const { workspace, login, limit, used, left, resetsAt } = d;
  if (!isStr(workspace) || !isStr(login) || !isStr(resetsAt) || !isNum(limit) || !isNum(used) || !isNum(left))
    return null;
  return { workspace, login, limit, used, left, resetsAt };
}

function parseFinding(f) {
  if (!f || typeof f !== "object") return null;
  if (!isStr(f.file) || f.file === "" || !isLine(f.line)) return null;
  if (!(f.startLine === null || isLine(f.startLine))) return null;
  if (!isStr(f.severity) || !SEVERITIES.has(f.severity) || !isStr(f.category) || !isStr(f.body)) return null;
  if (!(f.suggestion === null || isStr(f.suggestion))) return null;
  return {
    file: f.file,
    line: f.line,
    startLine: f.startLine,
    severity: f.severity,
    category: f.category,
    body: f.body,
    suggestion: f.suggestion,
  };
}

function parseReview(d) {
  if (!d || typeof d !== "object") return null;
  if (d.status !== "running" && d.status !== "done" && d.status !== "failed") return null;
  const findings = Array.isArray(d.findings) ? d.findings.map(parseFinding).filter(Boolean) : [];
  return {
    status: d.status,
    summary: isStr(d.summary) ? d.summary : null,
    message: isStr(d.message) ? d.message.slice(0, 500) : null,
    findings,
  };
}

export const api = {
  exchange: (code, deviceName) =>
    call("/api/editor/exchange", { method: "POST", body: { code, deviceName } }, (d) =>
      isStr(d?.token) && /^czed_[A-Za-z0-9_-]{40,60}$/.test(d.token) ? { token: d.token } : null
    ),
  me: (token) => call("/api/editor/me", { token }, parseMe),
  revoke: (token) => call("/api/editor/token", { method: "DELETE", token }, (d) => (d?.ok === true ? true : null)),
  startReview: (token, input) =>
    call("/api/editor/reviews", { method: "POST", body: input, token }, (d) =>
      isStr(d?.id) && d.id !== "" ? { id: d.id } : null
    ),
  getReview: (token, id) => call(`/api/editor/reviews/${encodeURIComponent(id)}`, { token }, parseReview),
};

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// "14 of 20 editor reviews left this month, resets 1 January"
export function usageLine(me) {
  if (!me) return null;
  const d = new Date(me.resetsAt);
  const resets = Number.isNaN(d.getTime()) ? "" : `, resets ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  return `${me.left} of ${me.limit} editor reviews left this month${resets}`;
}
