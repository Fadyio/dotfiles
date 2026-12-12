import { describe, expect, test } from "bun:test";

import { effectiveGitContextLevel } from "../src/git.ts";
import { AdvisorSessionState } from "../src/session-state.ts";
import { shouldFireCompletionNudge } from "../src/tools/completion-nudge.ts";
import { ADVISOR_SYSTEM } from "../src/tools/prompts.ts";

const eligible = {
  completionGateEnabled: true,
  endsWithQuestion: false,
  modelAllowed: true,
  nudgeFired: false,
  pendingEdits: true,
  remainingCalls: 2,
  toolsAllowed: true,
} as const;

describe("shouldFireCompletionNudge", () => {
  test("fires for unreviewed edits with budget remaining", () => {
    expect(shouldFireCompletionNudge({ ...eligible })).toBe(true);
  });

  test("stays quiet when the turn ended with a question for the user", () => {
    expect(
      shouldFireCompletionNudge({ ...eligible, endsWithQuestion: true })
    ).toBe(false);
  });

  test("stays quiet when no edits are pending or the batch was already nudged", () => {
    expect(
      shouldFireCompletionNudge({ ...eligible, pendingEdits: false })
    ).toBe(false);
    expect(shouldFireCompletionNudge({ ...eligible, nudgeFired: true })).toBe(
      false
    );
  });

  test("stays quiet when the completion gate is off", () => {
    expect(
      shouldFireCompletionNudge({ ...eligible, completionGateEnabled: false })
    ).toBe(false);
  });

  test("stays quiet when the advisor budget is exhausted", () => {
    expect(shouldFireCompletionNudge({ ...eligible, remainingCalls: 0 })).toBe(
      false
    );
    expect(
      shouldFireCompletionNudge({ ...eligible, remainingCalls: undefined })
    ).toBe(true);
  });

  test("stays quiet when advisor tools or the model are unavailable", () => {
    expect(shouldFireCompletionNudge({ ...eligible, toolsAllowed: false })).toBe(
      false
    );
    expect(shouldFireCompletionNudge({ ...eligible, modelAllowed: false })).toBe(
      false
    );
  });
});

describe("AdvisorSessionState pending edits", () => {
  test("a successful edit arms the nudge exactly once per batch", () => {
    const session = new AdvisorSessionState();

    expect(session.pendingEdits).toBe(false);
    expect(session.claimCompletionNudge()).toBe(false);

    session.recordFileEdit();

    expect(session.pendingEdits).toBe(true);
    expect(session.claimCompletionNudge()).toBe(true);
    expect(session.claimCompletionNudge()).toBe(false);
  });

  test("a new edit after the nudge re-arms it for the new batch", () => {
    const session = new AdvisorSessionState();

    session.recordFileEdit();
    expect(session.claimCompletionNudge()).toBe(true);

    session.recordFileEdit();

    expect(session.pendingEdits).toBe(true);
    expect(session.claimCompletionNudge()).toBe(true);
  });

  test("completing a consultation clears pending edits and the nudge flag", () => {
    const session = new AdvisorSessionState();

    session.recordFileEdit();
    expect(session.claimCompletionNudge()).toBe(true);

    session.clearPendingEdits();

    expect(session.pendingEdits).toBe(false);
    expect(session.completionNudgeFired).toBe(false);
    expect(session.claimCompletionNudge()).toBe(false);
  });

  test("session reset clears pending edits", () => {
    const session = new AdvisorSessionState();

    session.recordFileEdit();
    session.resetTask();

    expect(session.pendingEdits).toBe(false);
    expect(session.completionNudgeFired).toBe(false);
  });
});

describe("effectiveGitContextLevel", () => {
  test("an omitted request defaults to summary under a full ceiling", () => {
    expect(effectiveGitContextLevel(undefined, "full")).toBe("summary");
  });

  test("an omitted request with a summary ceiling stays summary", () => {
    expect(effectiveGitContextLevel(undefined, "summary")).toBe("summary");
  });

  test("an explicit full request passes under a full ceiling", () => {
    expect(effectiveGitContextLevel("full", "full")).toBe("full");
  });

  test("an explicit full request is narrowed by a summary ceiling", () => {
    expect(effectiveGitContextLevel("full", "summary")).toBe("summary");
  });

  test("an explicit off request passes under any ceiling", () => {
    expect(effectiveGitContextLevel("off", "full")).toBe("off");
    expect(effectiveGitContextLevel("off", "off")).toBe("off");
  });
});

describe("ADVISOR_SYSTEM verdict contract", () => {
  test("requires a Cursor-style verdict first line", () => {
    expect(ADVISOR_SYSTEM).toContain("Verdict: proceed");
    expect(ADVISOR_SYSTEM).toContain("Verdict: proceed with changes");
    expect(ADVISOR_SYSTEM).toContain("Verdict: stop");
    expect(ADVISOR_SYSTEM).toContain("Verdict: sound");
  });

  test("sections the reply and forbids fabricating citations", () => {
    expect(ADVISOR_SYSTEM).toContain("Why:");
    expect(ADVISOR_SYSTEM).toContain("Recommendations:");
    expect(ADVISOR_SYSTEM).toContain("Risks / verify before done:");
    expect(ADVISOR_SYSTEM).toContain("Answers:");
    expect(ADVISOR_SYSTEM).toContain("Confidence:");
    expect(ADVISOR_SYSTEM).toContain("mark the claim unverified");
  });
});
