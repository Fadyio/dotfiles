import {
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
  setAdvisorRef,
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
  setExecutorEffortRef,
  setExecutorRef,
  setPersistedModelRefs,
  setShowUsageDetailsRef,
  setShowUsageFooterRef,
  setSimpleModeRef,
} from "./state.ts";
import type { AdvisorConfig } from "./types.ts";
import {
  DEFAULT_ADVISOR_GIT_CONTEXT_MAX_CHARS,
  DEFAULT_ADVISOR_TOOL_RESULT_MAX_BYTES,
  DEFAULT_ADVISOR_TOOL_RESULT_MAX_LINES,
  DEFAULT_CONTEXT_MAX_CHARS,
  DEFAULT_SCOUT_TIMEOUT_MS,
} from "./types.ts";

const resetModelDefaults = () => {
  setExecutorRef("");
  setAdvisorRef("");
  setAdvisorFallbackModelRef(undefined);
  setPersistedModelRefs(undefined, undefined);
  setExecutorEffortRef(undefined);
  setAdvisorEffortRef(undefined);
};

const resetGateDefaults = () => {
  setAdvisorPlanGateRef(true);
  setAdvisorFailureGateRef(true);
  setAdvisorCompletionGateRef(true);
  setAdvisorCustomInvocationRef(undefined);
  setAdvisorDisableSameModelRef(true);
  setAdvisorCollapseResponsesRef(false);
  setAdvisorBlockOnBlockedRef(true);
  setAdvisorAutoLoopGateRef(true);
  setAdvisorLoopThresholdRef(3);
  setAdvisorFailureModeRef("block-session");
};

const resetDisclosureDefaults = () => {
  setAdvisorToolResultMaxLinesRef(DEFAULT_ADVISOR_TOOL_RESULT_MAX_LINES);
  setAdvisorToolResultMaxBytesRef(DEFAULT_ADVISOR_TOOL_RESULT_MAX_BYTES);
  setAdvisorRedactSecretsRef(false);
  setAdvisorGitContextRef("summary");
  setAdvisorGitContextMaxCharsRef(DEFAULT_ADVISOR_GIT_CONTEXT_MAX_CHARS);
  setAdvisorToolPoliciesRef({});
  setAdvisorOutcomeLoggingRef(false);
  setAdvisorUntrackedContentRef(false);
  setAdvisorTrackedFileContentRef(false);
  setAdvisorTrackedFileHandoffRef("advisor-named");
  setAdvisorScoutEnabledRef(false);
  setAdvisorScoutTimeoutMsRef(DEFAULT_SCOUT_TIMEOUT_MS);
};

const resetSessionDefaults = () => {
  setAdvisorMaxCallsPerSessionRef(undefined);
  setAdvisorModelWhitelistRef([]);
  setAdvisorSessionSummaryRef(false);
  setAdvisorLogFeedbackRef(false);
  setSimpleModeRef(false);
  setAdvisorActivationRef("persistent");
  setAdvisorToolsEnabledRef(true);
  setAlwaysOnRef(false);
  setAdvisorHerdrIntegrationRef(true);
  setShowUsageDetailsRef(true);
  setShowUsageFooterRef(false);
};

export const resetDefaults = () => {
  resetModelDefaults();
  setAdvisorAgentsMdContextRef(true);
  setContextMaxCharsRef(DEFAULT_CONTEXT_MAX_CHARS);
  resetGateDefaults();
  resetSessionDefaults();
  resetDisclosureDefaults();
};

const applyOptionalConfig = <Key extends keyof AdvisorConfig>(
  config: AdvisorConfig,
  key: Key,
  apply: (value: NonNullable<AdvisorConfig[Key]>) => void
) => {
  const value = config[key];

  if (value !== undefined) {
    apply(value);
  }
};

const applyNonEmptyStringConfig = (
  value: string | undefined,
  apply: (value: string) => void
) => {
  if (value) {
    apply(value);
  }
};

export const applyConfig = (config: AdvisorConfig) => {
  applyNonEmptyStringConfig(config.executor, setExecutorRef);
  applyNonEmptyStringConfig(config.advisor, setAdvisorRef);
  applyNonEmptyStringConfig(
    config.advisorFallbackModel,
    setAdvisorFallbackModelRef
  );
  applyNonEmptyStringConfig(config.executorEffort, setExecutorEffortRef);
  applyNonEmptyStringConfig(config.advisorEffort, setAdvisorEffortRef);
  applyOptionalConfig(
    config,
    "advisorAgentsMdContext",
    setAdvisorAgentsMdContextRef
  );
  applyOptionalConfig(config, "contextMaxChars", setContextMaxCharsRef);
  applyOptionalConfig(config, "advisorPlanGate", setAdvisorPlanGateRef);
  applyOptionalConfig(config, "advisorFailureGate", setAdvisorFailureGateRef);
  applyOptionalConfig(
    config,
    "advisorCompletionGate",
    setAdvisorCompletionGateRef
  );
  applyOptionalConfig(
    config,
    "advisorCustomInvocation",
    setAdvisorCustomInvocationRef
  );
  applyOptionalConfig(
    config,
    "advisorDisableSameModel",
    setAdvisorDisableSameModelRef
  );
  applyOptionalConfig(
    config,
    "advisorCollapseResponses",
    setAdvisorCollapseResponsesRef
  );
  applyOptionalConfig(
    config,
    "advisorBlockOnBlocked",
    setAdvisorBlockOnBlockedRef
  );
  applyOptionalConfig(config, "advisorAutoLoopGate", setAdvisorAutoLoopGateRef);
  applyOptionalConfig(
    config,
    "advisorLoopThreshold",
    setAdvisorLoopThresholdRef
  );
  applyOptionalConfig(
    config,
    "advisorMaxCallsPerSession",
    setAdvisorMaxCallsPerSessionRef
  );
  applyOptionalConfig(
    config,
    "advisorModelWhitelist",
    setAdvisorModelWhitelistRef
  );
  applyOptionalConfig(
    config,
    "advisorSessionSummary",
    setAdvisorSessionSummaryRef
  );
  applyOptionalConfig(config, "advisorLogFeedback", setAdvisorLogFeedbackRef);
  applyOptionalConfig(config, "advisorScoutEnabled", setAdvisorScoutEnabledRef);
  applyOptionalConfig(
    config,
    "advisorScoutTimeoutMs",
    setAdvisorScoutTimeoutMsRef
  );
  applyOptionalConfig(config, "showUsageDetails", setShowUsageDetailsRef);
  applyOptionalConfig(config, "showUsageFooter", setShowUsageFooterRef);
  applyOptionalConfig(config, "simpleMode", setSimpleModeRef);
  applyOptionalConfig(config, "advisorActivation", setAdvisorActivationRef);
  applyOptionalConfig(config, "advisorToolsEnabled", setAdvisorToolsEnabledRef);
  applyOptionalConfig(config, "alwaysOn", setAlwaysOnRef);
  applyOptionalConfig(config, "gateFailureMode", setAdvisorFailureModeRef);
  applyOptionalConfig(
    config,
    "advisorHerdrIntegration",
    setAdvisorHerdrIntegrationRef
  );
  applyOptionalConfig(
    config,
    "advisorToolResultMaxLines",
    setAdvisorToolResultMaxLinesRef
  );
  applyOptionalConfig(
    config,
    "advisorToolResultMaxBytes",
    setAdvisorToolResultMaxBytesRef
  );
  applyOptionalConfig(
    config,
    "advisorRedactSecrets",
    setAdvisorRedactSecretsRef
  );
  applyOptionalConfig(config, "advisorGitContext", setAdvisorGitContextRef);
  applyOptionalConfig(
    config,
    "advisorGitContextMaxChars",
    setAdvisorGitContextMaxCharsRef
  );
  applyOptionalConfig(config, "advisorToolPolicies", setAdvisorToolPoliciesRef);
  applyOptionalConfig(
    config,
    "advisorUntrackedContent",
    setAdvisorUntrackedContentRef
  );
  applyOptionalConfig(
    config,
    "advisorTrackedFileContent",
    setAdvisorTrackedFileContentRef
  );
  applyOptionalConfig(
    config,
    "advisorTrackedFileHandoff",
    setAdvisorTrackedFileHandoffRef
  );
  applyOptionalConfig(
    config,
    "advisorOutcomeLogging",
    setAdvisorOutcomeLoggingRef
  );
};
