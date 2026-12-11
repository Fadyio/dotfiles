#!/usr/bin/env node
// Local fixes for Pi plugins running under PiG. A plugin update replaces its
// package folder and drops these edits; applyPatches() re-applies them and is
// safe to run any number of times.
//
//   node patches.mjs          apply missing patches and print a report
//   node patches.mjs --check  report only, change nothing
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const AGENT_DIR = process.env.PIG_CODING_AGENT_DIR || join(homedir(), ".pig", "agent");
const MODULES_DIR = join(AGENT_DIR, "npm", "node_modules");
const BACKUP_DIR = join(AGENT_DIR, "patch-backups");

// The config folder name PiG reports to its extensions (".pig"); ".pi" only outside PiG.
const CONFIG_DIR = `(() => { try { const n = JSON.parse(process.env.PIG_EXT_HOST_INFO || "{}").configDirName; if (typeof n === "string" && n.trim()) return n; } catch {} return process.env.PIG_CODING_AGENT_DIR || process.env.PIG_HARNESS_BINARY ? ".pig" : ".pi"; })()`;
// Same, but undefined outside PiG so the plugin keeps its own fallback.
const CONFIG_DIR_OR_UNDEFINED = `(() => { try { const n = JSON.parse(process.env.PIG_EXT_HOST_INFO || "{}").configDirName; if (typeof n === "string" && n.trim()) return n; } catch {} return process.env.PIG_CODING_AGENT_DIR || process.env.PIG_HARNESS_BINARY ? ".pig" : void 0; })()`;
// The agent folder PiG reports to its extensions.
const AGENT_DIR_EXPR = `(() => { try { return JSON.parse(process.env.PIG_EXT_HOST_INFO || "{}").agentDir || void 0; } catch { return void 0; } })()`;
const PIG_AGENT_DIR = `process.env.PIG_CODING_AGENT_DIR || ${AGENT_DIR_EXPR}`;

const tag = (id) => `/*pig-dir-patch:${id}*/`;

export const PATCHES = [
  {
    id: "advisor-nested-model-ids",
    pkg: "pi-advisor-flow",
    roots: ["dist"],
    why: "PiG's streamSimple drops the middle of model IDs like auto/claude-opus-5-5",
    find: "    throw new Error(`${label} model not found: ${ref}`);\n  }\n  const { streamSimple } = ctx.modelRegistry;",
    replace:
      "    throw new Error(`${label} model not found: ${ref}`);\n  }\n  " +
      tag("advisor-nested-model-ids") +
      '\n  if (modelId.includes("/") && model.api !== "pi-virtual") {\n    const auth = await ctx.modelRegistry.getApiKeyAndHeaders(model);\n    if (!auth.ok) {\n      throw new Error(auth.error);\n    }\n    if (!hasUsableModelAuth(auth)) {\n      throw new Error(`No API key for ${ref}`);\n    }\n    return { apiKey: auth.apiKey, env: auth.env, headers: auth.headers, model, ref };\n  }\n  const { streamSimple } = ctx.modelRegistry;',
  },
  {
    id: "advisor-project-preferences",
    pkg: "pi-advisor-flow",
    roots: ["dist"],
    why: "project preferences under <project>/.pig",
    find: /(join\d*)\(ctx\.cwd, "\.pi", PREFERENCES_FILENAME\)/g,
    replace: `$1(ctx.cwd, ${tag("advisor-project-preferences")}${CONFIG_DIR}, PREFERENCES_FILENAME)`,
  },
  {
    id: "subagents-config-dir",
    pkg: "pi-subagents",
    roots: ["bundle", "src"],
    why: "project folders <project>/.pig",
    find: "?? resolveConfigDirNameFromPackageJson(entryPoint, packageRoot)",
    replace: `?? ${tag("subagents-config-dir")}${CONFIG_DIR_OR_UNDEFINED} ?? resolveConfigDirNameFromPackageJson(entryPoint, packageRoot)`,
  },
  {
    id: "subagents-agent-dir",
    pkg: "pi-subagents",
    roots: ["bundle", "src"],
    why: "global folder ~/.pig/agent",
    find: "const configured = process.env.PI_CODING_AGENT_DIR;",
    replace: `const configured = process.env.PI_CODING_AGENT_DIR || ${tag("subagents-agent-dir")}${PIG_AGENT_DIR};`,
  },
  {
    id: "subagents-artifacts",
    pkg: "pi-subagents",
    roots: ["bundle", "src"],
    why: "run artifacts in <project>/.pig/subagents",
    find: 'PROJECT_SUBAGENTS_RELATIVE_DIR = ".pi/subagents";',
    replace: `PROJECT_SUBAGENTS_RELATIVE_DIR = ${tag("subagents-artifacts")}\`\${${CONFIG_DIR}}/subagents\`;`,
  },
  {
    id: "subagents-project-mcp",
    pkg: "pi-subagents",
    roots: ["bundle", "src"],
    why: "project MCP config <project>/.pig/mcp.json",
    find: /(path\d*)\.join\(cwd, "\.pi", "mcp\.json"\)/g,
    replace: `$1.join(cwd, ${tag("subagents-project-mcp")}${CONFIG_DIR}, "mcp.json")`,
  },
  {
    id: "context-decisions-project-allowlist",
    pkg: "pi-context-decisions",
    roots: ["dist"],
    why: "project allowlist <project>/.pig/pi-context-decisions.json",
    find: 'join(cwd, ".pi", "pi-context-decisions.json")',
    replace: `join(cwd, ${tag("context-decisions-project-allowlist")}${CONFIG_DIR}, "pi-context-decisions.json")`,
  },
  {
    id: "settings-tui-agent-dir",
    pkg: "pi-extension-settings-tui",
    roots: ["dist"],
    why: "global folder ~/.pig/agent",
    find: "process.env.PI_CODING_AGENT_DIR?.trim()",
    replace: `(process.env.PI_CODING_AGENT_DIR || ${tag("settings-tui-agent-dir")}${PIG_AGENT_DIR})?.trim()`,
  },
  {
    id: "settings-tui-home-fallback",
    pkg: "pi-extension-settings-tui",
    roots: ["dist"],
    why: "fallback ~/.pig/agent instead of ~/.pi/agent",
    find: 'path.join(os.homedir(), ".pi", "agent")',
    replace: `path.join(os.homedir(), ${tag("settings-tui-home-fallback")}${CONFIG_DIR}, "agent")`,
  },
  {
    id: "settings-tui-project-dir",
    pkg: "pi-extension-settings-tui",
    roots: ["dist"],
    why: "project settings under <project>/.pig",
    find: /path\.join\(cwd, "\.pi", /g,
    replace: `path.join(cwd, ${tag("settings-tui-project-dir")}${CONFIG_DIR}, `,
  },
  {
    id: "web-access-agent-dir",
    pkg: "pi-web-access",
    roots: ["dist"],
    why: "web-search.json in ~/.pig/agent",
    find: "const explicitDir = process.env.PI_CODING_AGENT_DIR;",
    replace: `const explicitDir = process.env.PI_CODING_AGENT_DIR || ${tag("web-access-agent-dir")}${PIG_AGENT_DIR};`,
  },
  {
    id: "pi-lens-guard-glob-false-positive",
    pkg: "pi-lens",
    roots: ["dist"],
    why: "commit guard treats quoted glob args (e.g. rg -g '!a/**') as a hidden git commit",
    find: 'function hidesGuardedVerb(words, depth, matcher) {\n  if (!matcher.indirectAlwaysMatches)\n    return false;\n  const firstHidden = words.findIndex((word) => word.hidden);\n  return firstHidden >= 0 && words.slice(firstHidden + 1).some((word) => firstHidden === 0 && word.hidden || matcher.matchesVerb(word.text, []) || commandStringHasGuardedVerb([word], depth, matcher, "text"));\n}',
    replace: `function hidesGuardedVerb(words, depth, matcher) {\n  if (!matcher.indirectAlwaysMatches)\n    return false;\n  ${tag("pi-lens-guard-glob-false-positive")}const canHideVerb = (word) => word.hidden && /[$\`]/.test(word.text);\n  const firstHidden = words.findIndex(canHideVerb);\n  return firstHidden >= 0 && words.slice(firstHidden + 1).some((word) => firstHidden === 0 && canHideVerb(word) || matcher.matchesVerb(word.text, []) || commandStringHasGuardedVerb([word], depth, matcher, "text"));\n}`,
  },
  {
    id: "context-decisions-report-transcript",
    pkg: "pi-context-decisions",
    roots: ["dist"],
    why: "/decisions status output only reaches a transient toast; also put explicit reports in the transcript",
    find: '    const report = (ctx, message, level = "info", explicit = false) => {\n        if (deps.report)\n            deps.report(ctx, message, level);\n        else if (ctx.hasUI)\n            ctx.ui.notify(message, level);',
    replace:
      '    const report = (ctx, message, level = "info", explicit = false) => {\n        if (deps.report)\n            deps.report(ctx, message, level);\n        else if (ctx.hasUI) {\n            ctx.ui.notify(message, level);\n            if (explicit) {\n                try {\n                    ' +
      tag("context-decisions-report-transcript") +
      'pi.sendMessage({ content: message, customType: "context-decisions-report", display: true }, { deliverAs: "steer", triggerTurn: false });\n                }\n                catch {}\n            }\n        }',
  },
];

const sourceFiles = (dir) => {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sourceFiles(full));
    else if (/\.(c|m)?js$/.test(entry.name)) out.push(full);
  }
  return out;
};

const contains = (text, find) => {
  if (typeof find === "string") return text.includes(find);
  find.lastIndex = 0;
  const hit = find.test(text);
  find.lastIndex = 0;
  return hit;
};

const writeAtomically = (file, text) => {
  const temp = `${file}.pig-dir-patch.${process.pid}.tmp`;
  try {
    writeFileSync(temp, text, { mode: statSync(file).mode });
    renameSync(temp, file);
  } catch (error) {
    rmSync(temp, { force: true });
    throw error;
  }
};

const applyReplacement = (text, patch) => {
  if (typeof patch.find === "string") return text.split(patch.find).join(patch.replace);
  return text.replace(patch.find, patch.replace);
};

const backup = (pkgDir, pkg, version, file) => {
  const target = join(BACKUP_DIR, `${pkg}@${version}`, relative(pkgDir, file));
  if (existsSync(target)) return;
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(file, target);
};

export function applyPatches({ check = false } = {}) {
  const report = [];
  for (const patch of PATCHES) {
    const pkgDir = join(MODULES_DIR, patch.pkg);
    if (!existsSync(join(pkgDir, "package.json"))) {
      report.push({ id: patch.id, status: "not-installed" });
      continue;
    }
    let version = "unknown";
    try {
      version = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8")).version ?? version;
    } catch {
      // Keep going with "unknown" so backups land in one unversioned folder.
    }
    const marker = tag(patch.id);
    let applied = 0;
    let already = 0;
    for (const root of patch.roots) {
      const rootDir = join(pkgDir, root);
      if (!existsSync(rootDir)) continue;
      for (const file of sourceFiles(rootDir)) {
        const text = readFileSync(file, "utf8");
        if (text.includes(marker)) {
          already++;
          continue;
        }
        if (!contains(text, patch.find)) continue;
        if (!check) {
          backup(pkgDir, patch.pkg, version, file);
          writeAtomically(file, applyReplacement(text, patch));
        }
        applied++;
      }
    }
    let status;
    if (applied) status = check ? "missing" : "applied";
    else if (already) status = "ok";
    else status = "needs-review";
    report.push({
      id: patch.id,
      pkg: `${patch.pkg}@${version}`,
      status,
      files: applied + already,
      why: patch.why,
    });
  }
  return report;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const check = process.argv.includes("--check");
  for (const r of applyPatches({ check })) {
    let line = `${r.status.padEnd(14)} ${r.id.padEnd(38)} ${r.pkg ?? ""}`;
    if (r.files) line += ` (${r.files} file${r.files > 1 ? "s" : ""})`;
    process.stdout.write(`${line}\n`);
  }
}
