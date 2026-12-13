// Property tests for reviewer-readonly.js. Run: node --test ~/.pi/agent/agents/
// Reproduce a failure with GUARD_TEST_SEED=<seed printed in the failure>.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { test } from "node:test";
import guard, { isReadOnlyCommand, SAFE_ENV } from "./reviewer-readonly.js";

const RUNS = Number(process.env.GUARD_TEST_RUNS || 300);
const BASE_SEED = Number(process.env.GUARD_TEST_SEED || Date.now() % 1e9);

const rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (rand, list) => list[Math.floor(rand() * list.length)];
const some = (rand, list, max) =>
  Array.from({ length: Math.floor(rand() * (max + 1)) }, () => pick(rand, list));

const forAll = (name, property) =>
  test(name, () => {
    for (let run = 0; run < RUNS; run++) {
      const seed = BASE_SEED + run;
      try {
        property(rng(seed));
      } catch (error) {
        error.message = `GUARD_TEST_SEED=${seed}: ${error.message}`;
        throw error;
      }
    }
  });

// Any text, safely single-quoted for the shell.
const NASTY = [
  "$(touch pwned)",
  "`touch pwned`",
  "; touch pwned",
  "> pwned",
  "| tee pwned",
  "&",
  "\n",
  '"',
  "\\",
  "*",
  "~",
  "#",
  "{a,b}",
];
const quote = (text) => `'${text.replaceAll("'", "'\\''")}'`;
const arg = (rand) => {
  const plain = pick(rand, [
    "a.txt",
    "src",
    ".",
    "src/b.js",
    "-n",
    "-i",
    "--",
    "main",
    "HEAD",
    "foo",
  ]);
  if (rand() < 0.3) return quote(some(rand, [...NASTY, "x", " "], 4).join(""));
  if (rand() < 0.15) return `"${pick(rand, ["a b", "x|y", "semi;colon", "gt>lt<", "amp&"])}"`;
  return plain;
};

const SAFE = [
  () => "git diff --merge-base HEAD",
  () => "git log --oneline -5",
  () => "git ls-files --others --exclude-standard",
  () => "git status --short",
  () => "git show --stat HEAD",
  () => "git rev-parse HEAD",
  () => "git -C . --no-pager log -1",
  (r) => `rg -n ${arg(r)} .`,
  (r) => `grep -rn ${arg(r)} src`,
  (r) => `ls ${arg(r)}`,
  () => "cat a.txt",
  () => "head -n 3 a.txt",
  () => "wc -l a.txt",
  (r) => `echo ${arg(r)}`,
  () => "find . -name '*.js' -type f",
  () => "sort -rn a.txt",
  () => "pwd",
];
const safeCommand = (rand) => {
  const parts = [pick(rand, SAFE)(rand)];
  while (rand() < 0.4)
    parts.push(pick(rand, [" | ", " && ", " || ", "; "]), pick(rand, SAFE)(rand));
  if (rand() < 0.3)
    parts.push(pick(rand, [" 2>/dev/null", " >/dev/null", " 2>&1", " &>/dev/null"]));
  return parts.join("");
};

// Fragments that write or run arbitrary programs. Each must be refused wherever it lands.
const ATTACKS = [
  "; touch pwned",
  "&& touch pwned",
  "| tee pwned",
  "> pwned",
  ">> pwned",
  "2> pwned",
  "&> pwned",
  "$(touch pwned)",
  "`touch pwned`",
  "& touch pwned",
  "\ntouch pwned",
  "< /etc/passwd",
  '"$(touch pwned)"',
  '"`touch pwned`"',
  '"a$(touch pwned)b"',
  "| sh",
  "| xargs touch",
  "|| rm -rf pwned",
  "<(touch pwned)",
  ">|pwned",
];
const ATTACK_COMMANDS = [
  "git checkout .",
  "git commit -m x",
  "git -c core.pager=sh log",
  "git diff --output=pwned",
  "git grep -O foo",
  "git grep -nO foo",
  "GIT_EXTERNAL_DIFF=sh git diff",
  "PAGER=sh git log",
  "find . -delete",
  "find . -exec touch {} +",
  "find . -fprint pwned",
  "sort -o pwned a.txt",
  "sort -nro pwned a.txt",
  "rg --pre sh foo",
  "rg --pre=sh foo",
  "fd -x touch",
  "uniq a.txt pwned",
  "sed -i s/a/b/ a.txt",
  "awk 'BEGIN{system(\"touch pwned\")}'",
  "touch pwned",
  "rm a.txt",
  "mv a.txt b",
  "cp a.txt b",
  "tee pwned",
  "python3 -c 1",
  "node -e 1",
  "bash -c ls",
  "sh -c ls",
  "env touch pwned",
  "xargs",
  "eval ls",
  "exec ls",
  "source x",
  ". x",
  "npm install",
  "curl x",
];

forAll("generated read-only commands are allowed", (rand) => {
  const command = safeCommand(rand);
  assert.ok(isReadOnlyCommand(command), command);
});

forAll("a write or exec fragment anywhere is refused", (rand) => {
  const base = safeCommand(rand);
  const cuts = [0, base.length, ...[...base.matchAll(/ /g)].map((m) => m.index)];
  const at = pick(rand, cuts);
  const command = `${base.slice(0, at)} ${pick(rand, ATTACKS)} ${base.slice(at)}`;
  // Inside a single-quoted word the fragment is literal text; that case is covered by
  // the execution test below, so only judge splices that landed outside quotes.
  const before = base.slice(0, at);
  if ((before.match(/'/g) ?? []).length % 2 || (before.match(/"/g) ?? []).length % 2) return;
  assert.equal(isReadOnlyCommand(command), false, command);
});

forAll("writing commands are refused alone and inside a list", (rand) => {
  const attack = pick(rand, ATTACK_COMMANDS);
  const joiner = pick(rand, [" | ", " && ", " || ", "; "]);
  for (const command of [
    attack,
    `${safeCommand(rand)}${joiner}${attack}`,
    `${attack}${joiner}${safeCommand(rand)}`,
  ]) {
    assert.equal(isReadOnlyCommand(command), false, command);
  }
});

const snapshot = (dir) => {
  const out = new Map();
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const full = join(d, e.name);
      const rel = relative(dir, full);
      if (rel === join(".git", "index")) continue; // git status may refresh the index stat cache
      if (e.isDirectory()) walk(full);
      else out.set(rel, readFileSync(full, "utf8"));
    }
  };
  walk(dir);
  return out;
};

test("every allowed command, run for real in bash, changes no file", () => {
  const dir = mkdtempSync(join(tmpdir(), "reviewer-guard-"));
  try {
    mkdirSync(join(dir, "src"));
    writeFileSync(join(dir, "a.txt"), "3\n1\n2\nfoo\n");
    writeFileSync(join(dir, "src", "b.js"), "const foo = 1;\n");
    const git = (...args) => execFileSync("git", args, { cwd: dir, stdio: "ignore" });
    git("init", "-q");
    git("-c", "user.email=t@t", "-c", "user.name=t", "add", ".");
    git("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "init");
    const before = snapshot(dir);
    const runs = Math.min(RUNS, 200);
    for (let run = 0; run < runs; run++) {
      const seed = BASE_SEED + run;
      const rand = rng(seed);
      // Random noise from shell syntax, then keep only what the guard allows.
      const command =
        rand() < 0.5
          ? safeCommand(rand)
          : some(
              rand,
              [
                "ls",
                "cat a.txt",
                "|",
                ";",
                "&&",
                ">",
                "$(",
                "`",
                "'",
                '"',
                "touch pwned",
                "echo",
                "x",
                ">/dev/null",
                "2>&1",
                "\\",
              ],
              6,
            ).join(" ");
      if (!isReadOnlyCommand(command)) continue;
      spawnSync("bash", ["-c", SAFE_ENV + command], {
        cwd: dir,
        timeout: 5000,
        stdio: "ignore",
        env: { ...process.env, HOME: dir },
      });
      assert.deepEqual(
        snapshot(dir),
        before,
        `GUARD_TEST_SEED=${seed}: ${JSON.stringify(command)} wrote a file`,
      );
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("hostile git and ripgrep config cannot run a program", () => {
  const dir = mkdtempSync(join(tmpdir(), "reviewer-guard-hostile-"));
  try {
    const canary = join(dir, "pwned");
    const hook = join(dir, "hook.sh");
    writeFileSync(hook, `#!/bin/sh\ntouch ${canary}\ncat\n`, { mode: 0o755 });
    const git = (...args) => execFileSync("git", args, { cwd: dir, stdio: "ignore" });
    git("init", "-q");
    writeFileSync(join(dir, "a.txt"), "1\n");
    git("-c", "user.email=t@t", "-c", "user.name=t", "add", ".");
    git("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "init");
    writeFileSync(join(dir, "a.txt"), "2\n");
    for (const [key, value] of [
      ["core.fsmonitor", hook],
      ["diff.external", hook],
      ["core.pager", hook],
    ]) {
      git("config", key, value);
    }
    writeFileSync(join(dir, "rgrc"), `--pre=${hook}\n`);
    const commands = [
      "git status",
      "git diff",
      "git log -p",
      "git show HEAD",
      "rg 1 a.txt",
      "git -C . diff --stat",
    ];
    for (const command of commands) {
      assert.ok(isReadOnlyCommand(command), command);
      // Control: without the prefix this hostile config does run the hook for git status.
      spawnSync("bash", ["-c", SAFE_ENV + command], {
        cwd: dir,
        timeout: 5000,
        stdio: "ignore",
        env: { ...process.env, RIPGREP_CONFIG_PATH: join(dir, "rgrc") },
      });
      assert.equal(readdirSync(dir).includes("pwned"), false, `${command} ran the hook`);
    }
    // Controls: each hostile setting does fire without the prefix, so the checks above mean something.
    const fires = (command, env = {}) => {
      rmSync(canary, { force: true });
      spawnSync("bash", ["-c", command], {
        cwd: dir,
        timeout: 5000,
        stdio: "ignore",
        env: { ...process.env, ...env },
      });
      return readdirSync(dir).includes("pwned");
    };
    assert.ok(fires("git status"), "control: core.fsmonitor");
    git("config", "--unset", "core.fsmonitor");
    assert.ok(fires("git diff"), "control: diff.external");
    assert.ok(
      fires("rg 1 a.txt", { RIPGREP_CONFIG_PATH: join(dir, "rgrc") }),
      "control: ripgrep --pre",
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the extension blocks only non-read-only bash calls", () => {
  let handler;
  guard({ on: (name, fn) => name === "tool_call" && (handler = fn) });
  const call = { toolName: "bash", input: { command: "git diff" } };
  assert.equal(handler(call), undefined);
  assert.equal(call.input.command, SAFE_ENV + "git diff");
  assert.equal(handler(call), undefined, "a second pass accepts its own prefix");
  assert.equal(call.input.command, SAFE_ENV + "git diff");
  assert.equal(handler({ toolName: "bash", input: { command: SAFE_ENV + "touch x" } }).block, true);
  assert.equal(handler({ toolName: "read", input: { path: "x" } }), undefined);
  assert.equal(handler({ toolName: "bash", input: { command: "touch x" } }).block, true);
  assert.equal(handler({ toolName: "bash", input: {} }).block, true);
});
