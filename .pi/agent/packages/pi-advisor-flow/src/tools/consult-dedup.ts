import type { ExtensionContext } from "@earendil-works/pi-coding-agent";

import { capUtf8Bytes } from "../content-utils.ts";
import type { AdvisorSessionState } from "../session-state.ts";

export interface DedupOutcome {
  decision: "allow" | "skip";
  reattachedAdvice?: string;
}

const REATTACHED_ADVICE_CAP_BYTES = 4 * 1024;

const REPEAT_SKIP_TEXT =
  "Advisor consultation skipped (already answered): this question was answered earlier in this session; the earlier advice is reattached below. Consult again only if the situation has materially changed.\n\n";

export const normalizeScreeningQuestion = (question: string | undefined) =>
  question?.trim().toLowerCase().replaceAll(/\s+/gu, " ") || undefined;

/**
 * Local, network-free consultation dedup: an identical normalized question
 * reattaches the earlier advice instead of spending another consultation.
 * `force: true` bypasses it. No classifier is involved.
 */
export const checkConsultDedup = (
  _ctx: ExtensionContext,
  session: AdvisorSessionState,
  options: { force?: boolean; question?: string }
): DedupOutcome => {
  if (options.force) {
    return { decision: "allow" };
  }

  const normalizedQuestion = normalizeScreeningQuestion(options.question);
  const reattached = session.reattachedAdviceFor(normalizedQuestion);

  if (reattached) {
    session.recordRepeatSkipped(normalizedQuestion);

    return {
      decision: "skip",
      reattachedAdvice: capUtf8Bytes(reattached, REATTACHED_ADVICE_CAP_BYTES),
    };
  }

  return { decision: "allow" };
};

export const repeatSkipText = (reattachedAdvice: string) =>
  `${REPEAT_SKIP_TEXT}${reattachedAdvice}`;
