// Re-applies the local pi-lens guard fix after a plugin update overwrites it.
// The fix stops the commit guard from treating quoted text (e.g. rg -g '!a/**'
// or arguments mentioning "git commit") as a hidden git commit. A plugin
// update replaces its package folder, so this runs on session_start and
// rewrites the one function in dist/index.js when the marker is missing.
// Run once by hand with: node index.js
import { readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const find =
  'function hidesGuardedVerb(words, depth, matcher) {\n  if (!matcher.indirectAlwaysMatches)\n    return false;\n  const firstHidden = words.findIndex((word) => word.hidden);\n  return firstHidden >= 0 && words.slice(firstHidden + 1).some((word) => firstHidden === 0 && word.hidden || matcher.matchesVerb(word.text, []) || commandStringHasGuardedVerb([word], depth, matcher, "text"));\n}';
const replace =
  'function hidesGuardedVerb(words, depth, matcher) {\n  if (!matcher.indirectAlwaysMatches)\n    return false;\n  /*pi-lens-guard-fix*/\n  const canHideVerb = (word) => word.hidden && /[$`]/.test(word.text);\n  const firstHidden = words.findIndex(canHideVerb);\n  return firstHidden >= 0 && words.slice(firstHidden + 1).some((word) => firstHidden === 0 && canHideVerb(word) || matcher.matchesVerb(word.text, []) || commandStringHasGuardedVerb([word], depth, matcher, "text"));\n}';
const MARKER = "pi-lens-guard-fix";

export function targetPath() {
  const agentDir = process.env.PI_CODING_AGENT_DIR || join(homedir(), ".pi", "agent");
  return join(agentDir, "npm", "node_modules", "pi-lens", "dist", "index.js");
}

export function applyPatch(file = targetPath()) {
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return "not-installed";
  }
  if (text.includes(MARKER)) return "ok";
  if (!text.includes(find)) return "needs-review";
  const temp = `${file}.pi-lens-guard-fix.${process.pid}.tmp`;
  try {
    writeFileSync(temp, text.replace(find, replace), { mode: statSync(file).mode });
    renameSync(temp, file);
  } catch (error) {
    rmSync(temp, { force: true });
    throw error;
  }
  return "applied";
}

export default function (pi) {
  pi.on("session_start", (_event, ctx) => {
    let status;
    try {
      status = applyPatch();
    } catch (error) {
      ctx.ui.notify(`pi-lens-guard-fix failed: ${error instanceof Error ? error.message : String(error)}`, "error");
      return;
    }
    if (status === "applied") {
      ctx.ui.notify("Re-applied the pi-lens guard fix after an update. Restart pi (pi -c) to load it.", "warning");
    } else if (status === "needs-review") {
      ctx.ui.notify("pi-lens guard code changed and the local fix no longer fits. Run: node ~/.pi/agent/extensions/pi-lens-guard-fix/index.js", "warning");
    }
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.stdout.write(`${applyPatch()}\n`);
}
