// Hooks for "review on finish" (off by default).
//
//   node hook.js prompt   UserPromptSubmit: remember the state of the code when a task starts.
//   node hook.js stop     Stop: if the task changed code, run ONE Codzee review of the
//                         uncommitted changes and report it, with the reviews left.
//
// Never reviews after each edit, never twice for the same changes, and never blocks
// Claude because of an error. Prints nothing unless it has something to report.
import { getSettings, getToken, getTurnStart, saveTurnStart } from "./store.js";
import { fingerprint, NOTHING } from "./changes.js";
import { runReview, sortFindings, countBySeverity, findingLine } from "./review.js";

const HOOK_WAIT_MS = 9 * 60_000; // hooks.json gives the Stop hook 10 minutes
const MAX_LISTED = 15;

async function readStdin() {
  let data = "";
  for await (const chunk of process.stdin) data += chunk;
  try {
    return JSON.parse(data);
  } catch {
    return {};
  }
}

// Wait for the write to flush: on macOS a pipe write can still be pending at exit.
const say = (obj) => new Promise((resolve) => process.stdout.write(JSON.stringify(obj), resolve));

async function main() {
  const event = process.argv[2];
  const input = await readStdin();
  if (!getSettings().reviewOnFinish || !getToken()) return;

  const cwd = input.cwd || process.cwd();
  let snap;
  try {
    snap = await fingerprint(cwd);
  } catch {
    return; // not a git repository, or git missing: nothing to do
  }

  if (event === "prompt") {
    saveTurnStart(input.session_id, snap.root, snap.fingerprint);
    return; // stdout must stay empty: it would be added to Claude's context
  }

  if (event !== "stop" || input.stop_hook_active) return;

  const start = getTurnStart(input.session_id);
  if (!start || start.root !== snap.root || start.fingerprint === snap.fingerprint) return; // task changed no code
  saveTurnStart(input.session_id, snap.root, snap.fingerprint); // don't trigger again for the same state

  let result;
  try {
    result = await runReview({ dir: cwd, scope: "uncommitted", maxWaitMs: HOOK_WAIT_MS });
  } catch (err) {
    const msg = String(err?.message ?? err);
    if (msg.startsWith(NOTHING) || msg === "No uncommitted changes") return;
    await say({ systemMessage: `Codzee review on finish skipped: ${msg}` });
    return;
  }

  const { review, usageText, cached } = result;
  const left = usageText ? ` · ${usageText}` : "";
  if (cached) return; // these exact changes were already reviewed and reported

  if (review.status === "running") {
    await say({ systemMessage: `Codzee is still reviewing this task's changes (review ${review.id}). Run /codzee:fix ${review.id} later to see and fix the findings${left}.` });
    return;
  }
  if (review.status === "failed") {
    await say({ systemMessage: `Codzee review failed: ${review.message ?? "unknown error"}. A failed review is not counted${left}.` });
    return;
  }

  const findings = sortFindings(review.findings);
  const c = countBySeverity(findings);
  const serious = c.critical + c.major;
  const countText = `${c.critical} critical, ${c.major} major, ${c.minor} minor`;

  if (serious === 0) {
    await say({
      systemMessage: findings.length
        ? `Codzee reviewed this task's changes: ${countText}. Run /codzee:fix ${review.id} minor to fix them${left}.`
        : `Codzee reviewed this task's changes: no issues found${left}.`,
    });
    return;
  }

  const listed = findings.slice(0, MAX_LISTED).map(findingLine).join("\n");
  const more = findings.length > MAX_LISTED ? `\n…and ${findings.length - MAX_LISTED} more.` : "";
  say({
    decision: "block",
    reason:
      `Codzee reviewed the changes from this task (review ${review.id}) and found ${countText}:\n${listed}${more}\n\n` +
      `Show these findings to the user, most severe first, with a one-line explanation each. ` +
      `Do not change any code yet: ask whether to fix them (they can run /codzee:fix ${review.id}). ` +
      `Mention: ${usageText ?? "the number of reviews left is unknown"}. Do not start another Codzee review.`,
    systemMessage: `Codzee: ${countText}${left}`,
  });
}

main()
  .catch(() => {})
  .finally(() => process.exit(0));
