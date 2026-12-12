import { describe, expect, test } from "bun:test";

import type { GitContextResult } from "../src/git.ts";
import { gitContextNote } from "../src/tools/prompts.ts";

const collected = (
  level: GitContextResult["level"]
): GitContextResult => ({
  detail: "test",
  level,
  status: "collected",
  text: "diff --git a/x b/x",
});

describe("gitContextNote withheld-context wording", () => {
  test("omitted request (fork default summary) under a full ceiling stays quiet", () => {
    // assembleConsultationContext passes `options.gitContext ?? level`, so an
    // omitted request arrives here as requested === collected level.
    expect(gitContextNote(collected("summary"), "summary", "summary")).toBeUndefined();
  });

  test("explicit full request clamped by a summary ceiling still reports withheld", () => {
    const note = gitContextNote(collected("summary"), "full", "summary");

    expect(note).toContain("fuller view was requested but withheld");
    expect(note).toContain("\"summary\"");
  });

  test("explicit full request under a full ceiling stays quiet", () => {
    expect(gitContextNote(collected("full"), "full", "full")).toBeUndefined();
  });

  test("no-changes status never claims withheld context", () => {
    const result: GitContextResult = {
      detail: "test",
      level: "summary",
      status: "no-changes",
      text: "",
    };

    expect(gitContextNote(result, "full", "summary")).toBe(
      "The working tree has no uncommitted changes."
    );
  });
});
