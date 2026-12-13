import type { ExtensionContext } from "@earendil-works/pi-coding-agent";

import { clearSessionActivationOverrides } from "../config/session-overrides.ts";
import type { SessionActivationValues } from "../config/session-overrides.ts";
import {
  getAdvisorSettings,
  getPersistedModelRefs,
  setAdvisorActivationRef,
  setAdvisorAgentsMdContextRef,
  setAdvisorAutoLoopGateRef,
  setAdvisorBlockOnBlockedRef,
  setAdvisorCollapseResponsesRef,
  setAdvisorCompletionGateRef,
  setAdvisorCustomInvocationRef,
  setAdvisorDisableSameModelRef,
  setAdvisorEffortRef,
  setAdvisorFailureGateRef,
  setAdvisorFailureModeRef,
  setAdvisorFallbackModelRef,
  setAdvisorGitContextMaxCharsRef,
  setAdvisorGitContextRef,
  setAdvisorHerdrIntegrationRef,
  setAdvisorLogFeedbackRef,
  setAdvisorLoopThresholdRef,
  setAdvisorMaxCallsPerSessionRef,
  setAdvisorModelWhitelistRef,
  setAdvisorOutcomeLoggingRef,
  setAdvisorPlanGateRef,
  setAdvisorRedactSecretsRef,
  setAdvisorScoutEnabledRef,
  setAdvisorScoutTimeoutMsRef,
  setAdvisorSessionSummaryRef,
  setAdvisorToolPoliciesRef,
  setAdvisorToolResultMaxBytesRef,
  setAdvisorToolResultMaxLinesRef,
  setAdvisorToolsEnabledRef,
  setAdvisorTrackedFileContentRef,
  setAdvisorTrackedFileHandoffRef,
  setAdvisorUntrackedContentRef,
  setAlwaysOnRef,
  setContextMaxCharsRef,
  setShowUsageDetailsRef,
  setShowUsageFooterRef,
  setSimpleModeRef,
} from "../config/state.ts";
import {
  loadConfig,
  saveConfig,
  saveGlobalOutcomeLogging,
} from "../config/storage.ts";
import {
  DEFAULT_SCOUT_TIMEOUT_MS,
} from "../config/types.ts";
import type { AdvisorSettings } from "../ui/types.ts";

const applyGateSessionSettings = (settings: AdvisorSettings) => {
  setAdvisorPlanGateRef(settings.planGate);
  setAdvisorFailureGateRef(settings.failureGate);
  setAdvisorCompletionGateRef(settings.completionGate);
  setAdvisorDisableSameModelRef(settings.disableSameModel ?? true);
  setAdvisorCollapseResponsesRef(settings.collapseResponses);
  setAdvisorCustomInvocationRef(settings.customRule);
  setAdvisorBlockOnBlockedRef(settings.blockOnBlocked ?? true);
  setAdvisorAutoLoopGateRef(settings.autoLoopGate ?? true);
  setAdvisorLoopThresholdRef(settings.loopThreshold ?? 3);
  setAdvisorFailureModeRef(settings.failureMode ?? "block-session");
};

const applyBudgetSessionSettings = (settings: AdvisorSettings) => {
  setAdvisorMaxCallsPerSessionRef(settings.maxCallsPerSession);
  setAdvisorModelWhitelistRef(settings.modelWhitelist ?? []);
  setAdvisorSessionSummaryRef(settings.sessionSummary ?? false);
  setAdvisorLogFeedbackRef(settings.logFeedback ?? false);
  setAdvisorScoutEnabledRef(settings.scoutEnabled ?? false);
  setAdvisorScoutTimeoutMsRef(
    settings.scoutTimeoutMs ?? DEFAULT_SCOUT_TIMEOUT_MS
  );
  setShowUsageDetailsRef(settings.showUsageDetails ?? true);
  setShowUsageFooterRef(settings.showUsageFooter ?? false);
};

const applySessionSettings = (settings: AdvisorSettings) => {
  setAdvisorEffortRef(
    settings.effort === "Default (Model Default)" ? undefined : settings.effort
  );
  setContextMaxCharsRef(settings.contextMaxChars);
  setAdvisorFallbackModelRef(settings.fallbackModel);
  applyGateSessionSettings(settings);
  applyBudgetSessionSettings(settings);
  setSimpleModeRef(settings.simpleMode ?? false);
  setAdvisorActivationRef(settings.advisorActivation ?? "persistent");
  setAdvisorToolsEnabledRef(settings.advisorToolsEnabled ?? true);
  setAlwaysOnRef(settings.alwaysOn ?? false);
  setAdvisorHerdrIntegrationRef(settings.herdrIntegration ?? true);
};

const applyDisclosureSettings = (settings: AdvisorSettings) => {
  setAdvisorToolResultMaxLinesRef(settings.toolResultMaxLines ?? 2000);
  setAdvisorToolResultMaxBytesRef(settings.toolResultMaxBytes ?? 50 * 1024);
  setAdvisorRedactSecretsRef(settings.redactSecrets ?? false);
  setAdvisorGitContextRef(settings.gitContext ?? "summary");
  setAdvisorGitContextMaxCharsRef(settings.gitContextMaxChars ?? 20_000);
  setAdvisorToolPoliciesRef(settings.toolPolicies ?? {});
  setAdvisorAgentsMdContextRef(settings.agentsMdContext ?? true);
  setAdvisorTrackedFileContentRef(settings.trackedFileContent ?? false);
  setAdvisorTrackedFileHandoffRef(
    settings.trackedFileHandoff ?? "advisor-named"
  );
  setAdvisorUntrackedContentRef(settings.untrackedContent ?? false);
  setAdvisorOutcomeLoggingRef(settings.outcomeLogging ?? false);
};

const applyAdvisorSettings = (settings: AdvisorSettings) => {
  applySessionSettings(settings);
  applyDisclosureSettings(settings);
};

export interface SaveAdvisorSettingsOptions {
  skipOutcomeLogging?: boolean;
}

export const saveAdvisorSettings = (
  ctx: ExtensionContext,
  settings: AdvisorSettings,
  options: SaveAdvisorSettingsOptions = {}
) => {
  const previous = getAdvisorSettings();

  try {
    applyAdvisorSettings(settings);
    const persisted = getPersistedModelRefs();
    saveConfig(ctx, {
      persistAdvisor: Boolean(persisted.advisor),
      persistExecutor: Boolean(persisted.executor),
    });

    if (
      !options.skipOutcomeLogging &&
      (settings.outcomeLogging ?? false) !== previous.outcomeLogging
    ) {
      saveGlobalOutcomeLogging(settings.outcomeLogging ?? false);
    }

    if (previous.advisorActivation === "session") {
      const next = getAdvisorSettings();
      const changed: (keyof SessionActivationValues)[] = [];

      if (previous.contextMaxChars !== next.contextMaxChars) {
        changed.push("contextMaxChars");
      }

      if (previous.effort !== next.effort) {
        changed.push("advisorEffort");
      }

      if (previous.fallbackModel !== next.fallbackModel) {
        changed.push("advisorFallbackModel");
      }

      if (next.advisorActivation === "persistent") {
        clearSessionActivationOverrides(ctx);
        loadConfig(ctx);
      } else {
        clearSessionActivationOverrides(ctx, changed);
      }
    }
  } catch (error) {
    applyAdvisorSettings(previous);
    throw error;
  }
};
