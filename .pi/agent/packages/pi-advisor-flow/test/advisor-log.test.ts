import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, test } from "bun:test";

const originalAgentDir = process.env.PI_CODING_AGENT_DIR;
const tempDirs: string[] = [];

const freshAgentDir = (): string => {
  const dir = mkdtempSync(join(tmpdir(), "pi-advisor-log-"));

  tempDirs.push(dir);
  process.env.PI_CODING_AGENT_DIR = dir;

  return dir;
};

afterEach(() => {
  if (originalAgentDir === undefined) {
    delete process.env.PI_CODING_AGENT_DIR;
  } else {
    process.env.PI_CODING_AGENT_DIR = originalAgentDir;
  }

  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { force: true, recursive: true });
  }
});

describe("appendAdvisorLog", () => {
  test("writes the verdict line once (regression: no duplicated header)", async () => {
    const agentDir = freshAgentDir();
    const { appendAdvisorLog } = await import("../src/tools/advisor-log.ts");

    appendAdvisorLog({
      markdown: "Verdict: proceed\n\nWhy: checked.",
      model: "magpie/group/frontier",
      trigger: "executor-requested",
    });

    const log = readFileSync(join(agentDir, "advisor-log.md"), "utf-8");

    expect(log.match(/Verdict: proceed/gu)).toHaveLength(1);
    expect(log).toContain("## ");
    expect(log).toContain("executor-requested");
    expect(log).toContain("magpie/group/frontier");
  });

  test("redacts secrets before writing", async () => {
    const agentDir = freshAgentDir();
    const { appendAdvisorLog } = await import("../src/tools/advisor-log.ts");

    appendAdvisorLog({
      markdown: "Verdict: proceed\n\napi_key=supersecretvalue123",
      model: "m",
      trigger: "manual",
    });

    const log = readFileSync(join(agentDir, "advisor-log.md"), "utf-8");

    expect(log).not.toContain("supersecretvalue123");
    expect(log).toContain("[REDACTED SECRET]");
  });

  test("survives a missing agent directory", async () => {
    const agentDir = freshAgentDir();
    const missingDir = join(agentDir, "does-not-exist");

    process.env.PI_CODING_AGENT_DIR = missingDir;
    expect(existsSync(missingDir)).toBe(false);

    const { appendAdvisorLog } = await import("../src/tools/advisor-log.ts");

    expect(() =>
      appendAdvisorLog({ markdown: "Verdict: sound", model: "m", trigger: "manual" })
    ).not.toThrow();
    // appendAdvisorLog mkdirs the agent dir recursively before appending.
    expect(existsSync(join(missingDir, "advisor-log.md"))).toBe(true);
  });
});
