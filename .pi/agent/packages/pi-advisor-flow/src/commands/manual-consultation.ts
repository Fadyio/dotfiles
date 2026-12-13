import type { ExtensionContext } from "@earendil-works/pi-coding-agent";

import { advisorRef } from "../config/state.ts";
import { isString } from "../content-utils.ts";
import type { GitContextLevel } from "../git.ts";
import { notifyHerdrAdvisorFailure } from "../herdr.ts";
import { t } from "../i18n.ts";
import { appendAdvisorLog } from "../tools/advisor-log.ts";
import { normalizeScreeningQuestion } from "../tools/consult-dedup.ts";
import { appendScoutLifecycleEntry } from "../tools/scout-status.ts";
import type { ScoutToolDetails } from "../tools/types.ts";
import { uiAvailable } from "../ui-guard.ts";
import { advisorUsageCost, snapshotAdvisorUsage } from "../usage.ts";
import type { AdvisorUsageSnapshot } from "../usage.ts";
import { notify } from "./runtime.ts";
import type { CommandRuntime, ManualAdvisorProgressState } from "./types.ts";

interface ManualResultDetails {
  adviceId?: string;
  advisor: string;
  agentRulesBytes?: number;
  followUp?: boolean;
  preferenceBytes?: number;
  question?: string;
  text: string;
  usage?: AdvisorUsageSnapshot;
}

const startManualProgressTimer = (
  runtime: CommandRuntime,
  ctx: ExtensionContext,
  controller: AbortController,
  scoutStatusToken: symbol
) => {
  if (!uiAvailable(ctx)) {
    return;
  }

  const timer = setInterval(() => {
    if (
      controller.signal.aborted ||
      runtime.manualConsultations.get(controller) !== scoutStatusToken
    ) {
      clearInterval(timer);
      return;
    }
    runtime.requestManualRender(ctx);
  }, 80);

  runtime.manualProgressTimers.set(controller, timer);
};

const cleanupManualConsultation = (
  runtime: CommandRuntime,
  ctx: ExtensionContext,
  controller: AbortController,
  scoutStatusToken: symbol,
  finishHerdrActivity: () => void
) => {
  finishHerdrActivity();

  if (controller.signal.aborted) {
    // progress.phase is set by caller via closure over progress in startManualConsultation;
    // handled there. This helper only releases shared resources.
  }

  const timer = runtime.manualProgressTimers.get(controller);

  if (timer) {
    clearInterval(timer);
    runtime.manualProgressTimers.delete(controller);
  }

  runtime.requestManualRender(ctx);
  runtime.scoutStatus.release(ctx, scoutStatusToken);
  runtime.manualConsultations.delete(controller);
};


interface ManualConsultationOutcome {
  adviceId?: string;
  agentRulesBytes?: number;
  followUp?: boolean;
  markdown: string;
  model?: string;
  preferenceBytes?: number;
  usage?: unknown;
}

const completeManualConsultation = (
  runtime: CommandRuntime,
  ctx: ExtensionContext,
  question: string | undefined,
  isOneShot: boolean,
  progress: ManualAdvisorProgressState,
  outcome: ManualConsultationOutcome
) => {
  const { adviceId, agentRulesBytes, followUp, markdown, model, preferenceBytes, usage } = outcome;

  progress.phase = "complete";
  runtime.advisorSessionState.resetTurnsSinceConsultation();
  runtime.advisorSessionState.recordInvocation({
    cost: advisorUsageCost(usage),
    executionEffect: "continued",
    followUp,
    kind: "markdown",
    model: model ?? advisorRef,
    trigger: "manual",
    usage,
  });
  runtime.advisorSessionState.clearPendingEdits();
  appendAdvisorLog({
    followUp,
    markdown,
    model: model ?? advisorRef,
    trigger: "manual",
  });

  if (isString(adviceId)) {
    runtime.advisorSessionState.issueAdvice(
      adviceId,
      markdown,
      "manual",
      normalizeScreeningQuestion(question)
    );
  }

  runtime.updateAdvisorUsageStatus(ctx);

  const details: ManualResultDetails = {
    adviceId,
    advisor: model ?? advisorRef,
    agentRulesBytes,
    followUp,
    preferenceBytes,
    question,
    text: markdown,
  };

  const normalizedUsage = snapshotAdvisorUsage(usage);

  if (normalizedUsage) {
    details.usage = normalizedUsage;
  }

  runtime.pi.sendMessage(
    {
      content: `Manual Advisor consultation${question ? ` (${question})` : ""} — for your awareness; no action or follow-up consultation is needed unless the user asks:\n\n${markdown}`,
      customType: "advisor-manual-result",
      details,
      display: true,
    },
    { deliverAs: "steer", triggerTurn: !isOneShot }
  );
};

const failManualConsultation = (
  runtime: CommandRuntime,
  ctx: ExtensionContext,
  isOneShot: boolean,
  progress: ManualAdvisorProgressState,
  error: unknown
) => {
  if (ctx.signal?.aborted) {
    return;
  }

  progress.phase = "error";
  const message = error instanceof Error ? error.message : String(error);
  runtime.advisorSessionState.resetTurnsSinceConsultation();
  runtime.advisorSessionState.recordInvocation({
    executionEffect: "continued",
    failure: "provider-error",
    kind: "markdown",
    model: advisorRef,
    trigger: "manual",
  });
  runtime.updateAdvisorUsageStatus(ctx);
  runtime.pi.sendMessage(
    {
      content: `Manual Advisor consultation failed: ${message}`,
      customType: "advisor-manual-result",
      details: {
        advisor: advisorRef,
        text: `**Advisor consultation failed:** ${message}`,
      },
      display: true,
    },
    { deliverAs: "steer", triggerTurn: !isOneShot }
  );
  notify(
    ctx,
    `${t("manualCmd.consultFailed.prefix", "Advisor consultation failed:")} ${message}`,
    "error"
  );
  notifyHerdrAdvisorFailure("Advisor consultation failed", message);
};

export const startManualConsultation = async (
  runtime: CommandRuntime,
  ctx: ExtensionContext,
  question: string | undefined,
  controller: AbortController,
  scoutStatusToken: symbol,
  progress: ManualAdvisorProgressState,
  gitContext?: GitContextLevel
) => {
  // One-shot runs (`pi -p`, `pi --mode json -p`) have no follow-up turn;
  // triggering one trips pi's turn_end entry resolution during teardown.
  const isOneShot = ctx.mode === "print" || ctx.mode === "json";
  progress.phase = "preparing";
  runtime.requestManualRender(ctx);

  startManualProgressTimer(runtime, ctx, controller, scoutStatusToken);

  const finishHerdrActivity = runtime.herdrActivity.start();
  let scoutDetails: ScoutToolDetails | undefined;

  try {
    const {
      adviceId,
      agentRulesBytes,
      followUp,
      markdown,
      model,
      preferenceBytes,
      usage,
    } = await runtime.requestAdvisor(
      ctx,
      question,
      controller.signal,
      (thinking, text) => {
        if (controller.signal.aborted) {
          return;
        }

        progress.phase = "active";
        progress.thinking = thinking;
        progress.text = text;
        runtime.requestManualRender(ctx);
      },
      (event) => {
        if (!controller.signal.aborted) {
          runtime.scoutStatus.update(ctx, scoutStatusToken, event);
          scoutDetails = appendScoutLifecycleEntry(
            runtime.pi,
            event,
            scoutDetails
          );
          progress.scout = scoutDetails;
          progress.phase = "active";
          runtime.requestManualRender(ctx);
        }
      },
      gitContext
    );

    if (controller.signal.aborted) {
      return;
    }

    completeManualConsultation(runtime, ctx, question, isOneShot, progress, {
      adviceId,
      agentRulesBytes,
      followUp,
      markdown,
      model,
      preferenceBytes,
      usage,
    });
  } catch (error) {
    failManualConsultation(runtime, ctx, isOneShot, progress, error);
  } finally {
    if (controller.signal.aborted) {
      progress.phase = "cancelled";
    }

    cleanupManualConsultation(
      runtime,
      ctx,
      controller,
      scoutStatusToken,
      finishHerdrActivity
    );
  }
};
