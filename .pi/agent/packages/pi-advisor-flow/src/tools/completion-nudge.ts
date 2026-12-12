import type {
  AgentBeforeSettleEventResult,
  ExtensionAPI,
  ExtensionContext,
} from "@earendil-works/pi-coding-agent";

import {
  advisorCompletionGateRef,
  getAdvisorMaxCallsPerSession,
} from "../config/state.ts";
import { loadConfig } from "../config/storage.ts";
import { textFrom } from "../conversation.ts";
import type { AdvisorSessionState } from "../session-state.ts";
import { sessionContextEntries } from "../session-context.ts";
import { advisorModelAccess } from "./model-access.ts";
import { advisorToolsAllowed } from "./session-availability.ts";

/** Tools whose successful execution counts as a file change. Edits made
 * through `bash` are a known blind spot (accepted trade-off, as in Cursor's
 * plugin, which also only hooks file edits). */
const EDIT_TOOL_NAMES: ReadonlySet<string> = new Set([
  "edit",
  "write",
  "ast_grep_replace",
]);

export const COMPLETION_NUDGE_MESSAGE =
  "[Advisor] Files changed since the last advisor consult and the turn ended without one. If this work is done, or you were about to declare it done, run the pre-completion consult now: call ask_advisor with a concise draft naming changed work, validation, and remaining risks, act on the verdict, and report it in one line. If the change was trivial, or you are waiting on the user, say so in one line and stop.";

const lastAssistantTextEndsWithQuestion = (ctx: ExtensionContext): boolean => {
  let entries;

  try {
    entries = sessionContextEntries(ctx);
  } catch {
    return false;
  }

  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index];

    if (entry?.type !== "message" || entry.message.role !== "assistant") {
      continue;
    }

    return textFrom(entry.message.content).trim().endsWith("?");
  }

  return false;
};

/** Pure gate predicate for the completion nudge, kept separate from the Pi
 * wiring so the policy can be unit-tested without a live session. */
export const shouldFireCompletionNudge = (input: {
  completionGateEnabled: boolean;
  nudgeFired: boolean;
  pendingEdits: boolean;
  remainingCalls: number | undefined;
  endsWithQuestion: boolean;
  toolsAllowed: boolean;
  modelAllowed: boolean;
}): boolean =>
  input.completionGateEnabled &&
  input.toolsAllowed &&
  input.modelAllowed &&
  input.pendingEdits &&
  !input.nudgeFired &&
  !input.endsWithQuestion &&
  input.remainingCalls !== 0;

/** Wires the Cursor-style end-of-turn completion nudge: remember successful
 * file edits, and when a run is about to settle with unreviewed edits,
 * remind the Executor once per batch to run the pre-completion consult. */
export const registerCompletionNudge = (
  pi: ExtensionAPI,
  session: AdvisorSessionState
): void => {
  pi.on("tool_execution_end", (event) => {
    if (event.isError || !EDIT_TOOL_NAMES.has(event.toolName)) {
      return;
    }

    session.recordFileEdit();
  });

  pi.on("agent_before_settle", (_event, ctx): AgentBeforeSettleEventResult | undefined => {
    try {
      loadConfig(ctx);
    } catch {
      return undefined;
    }

    if (
      !advisorCompletionGateRef ||
      !advisorToolsAllowed(session) ||
      !pi.getActiveTools().includes("ask_advisor") ||
      !advisorModelAccess(ctx).allowed ||
      !session.pendingEdits ||
      session.completionNudgeFired ||
      lastAssistantTextEndsWithQuestion(ctx) ||
      session.remainingCalls(getAdvisorMaxCallsPerSession()) === 0
    ) {
      return undefined;
    }

    if (!session.claimCompletionNudge()) {
      return undefined;
    }

    return {
      continue: true,
      entries: [
        {
          content: COMPLETION_NUDGE_MESSAGE,
          customType: "advisor-completion-nudge",
          display: false,
          type: "custom_message",
        },
      ],
    };
  });
};
