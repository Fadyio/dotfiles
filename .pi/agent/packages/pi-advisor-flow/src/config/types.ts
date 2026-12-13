import {
  DEFAULT_MAX_BYTES as PI_DEFAULT_MAX_BYTES,
  DEFAULT_MAX_LINES as PI_DEFAULT_MAX_LINES,
} from "@earendil-works/pi-coding-agent";

import type { GitContextLevel } from "../git.ts";

export const DEFAULT_CONTEXT_MAX_CHARS = 15_000;
export const MAX_CONTEXT_MAX_CHARS = Number.MAX_SAFE_INTEGER;
const DEFAULT_ADVISOR_TOOL_RESULT_MAX_LINES = PI_DEFAULT_MAX_LINES;
const DEFAULT_ADVISOR_TOOL_RESULT_MAX_BYTES = PI_DEFAULT_MAX_BYTES;

export {
  DEFAULT_ADVISOR_TOOL_RESULT_MAX_BYTES,
  DEFAULT_ADVISOR_TOOL_RESULT_MAX_LINES,
};

export const DEFAULT_ADVISOR_GIT_CONTEXT_MAX_CHARS = 20_000;
export const DEFAULT_SCOUT_TIMEOUT_MS = 30_000;
export const MAX_SCOUT_TIMEOUT_MS = 2_147_483_647;

export type AdvisorToolPolicy = "full" | "summary" | "exclude";

export type AdvisorToolPolicies = Record<string, AdvisorToolPolicy>;

export const ADVISOR_TOOL_POLICIES: AdvisorToolPolicy[] = [
  "full",
  "summary",
  "exclude",
];

export type GateFailureMode =
  "block-session" | "block-tool" | "warn-and-continue";

export const GATE_FAILURE_MODES: GateFailureMode[] = [
  "block-session",
  "block-tool",
  "warn-and-continue",
];

export type TrackedFileHandoffMode = "advisor-named" | "executor";

export const TRACKED_FILE_HANDOFF_MODES: TrackedFileHandoffMode[] = [
  "advisor-named",
  "executor",
];

export type AdvisorActivation = "persistent" | "session";

export interface AdvisorConfig {
  advisor?: string;
  advisorActivation?: AdvisorActivation;
  advisorFallbackModel?: string;
  advisorAgentsMdContext?: boolean;
  advisorAutoLoopGate?: boolean;
  advisorBlockOnBlocked?: boolean;
  advisorLogFeedback?: boolean;
  advisorCollapseResponses?: boolean;
  advisorCompletionGate?: boolean;
  advisorCustomInvocation?: string;
  advisorDisableSameModel?: boolean;
  advisorEffort?: string;
  advisorFailureGate?: boolean;
  advisorGitContext?: GitContextLevel;
  advisorGitContextMaxChars?: number;
  advisorHerdrIntegration?: boolean;
  advisorLoopThreshold?: number;
  advisorMaxCallsPerSession?: number;
  advisorModelWhitelist?: string[];
  advisorOutcomeLogging?: boolean;
  advisorPlanGate?: boolean;
  advisorRedactSecrets?: boolean;
  advisorScoutEnabled?: boolean;
  advisorScoutTimeoutMs?: number;
  advisorSessionSummary?: boolean;
  advisorToolPolicies?: AdvisorToolPolicies;
  advisorToolResultMaxBytes?: number;
  advisorToolResultMaxLines?: number;
  advisorTrackedFileContent?: boolean;
  advisorTrackedFileHandoff?: TrackedFileHandoffMode;
  advisorToolsEnabled?: boolean;
  advisorUntrackedContent?: boolean;
  alwaysOn?: boolean;
  contextMaxChars?: number;
  executor?: string;
  executorEffort?: string;
  gateFailureMode?: GateFailureMode;
  showUsageDetails?: boolean;
  showUsageFooter?: boolean;
  simpleMode?: boolean;
}

export type AdvisorConfigValue = AdvisorConfig[keyof AdvisorConfig];
