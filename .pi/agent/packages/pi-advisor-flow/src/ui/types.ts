import type { Theme } from "@earendil-works/pi-coding-agent";
import type { KeybindingsManager } from "@earendil-works/pi-tui";

import type {
  AdvisorActivation,
  GateFailureMode,
  TrackedFileHandoffMode,
} from "../config/types.ts";
import type { GitContextLevel } from "../git.ts";

export interface RenderRequester {
  requestRender: () => void;
}

export interface SearchableModelSelectorOptions {
  allOptions: string[];
  currentOption?: string;
  keybindings: KeybindingsManager;
  multiSelect?: false;
  onCancel: () => void;
  onSelect: (value: string) => void;
  theme: Theme;
  title: string;
  tui: RenderRequester;
}

export interface SearchableModelMultiSelectorOptions extends Omit<
  SearchableModelSelectorOptions,
  "currentOption" | "multiSelect" | "onSelect"
> {
  currentOptions: string[];
  multiSelect: true;
  onSelect: (values: string[]) => void;
}

export interface ManualAdvisorRequest {
  gitContext: GitContextLevel;
  message?: string;
}

interface ManualAdvisorDialogUi extends RenderRequester {
  size?: () => { columns: number; rows: number };
  terminal?: { rows: number };
}

export interface ManualAdvisorDialogOptions {
  gitContext: GitContextLevel;
  initialMessage?: string;
  keybindings: KeybindingsManager;
  onCancel: () => void;
  onSubmit: (request: ManualAdvisorRequest) => void;
  theme: Theme;
  tui: ManualAdvisorDialogUi;
}

export type ManualAdvisorFocus = "editor" | "git" | "actions";

export interface ManualAdvisorDialogView {
  actionIndex: number;
  editorLines: string[];
  focusTarget: ManualAdvisorFocus;
  gitContext: GitContextLevel;
  gitIndex: number;
  gitLevels: GitContextLevel[];
  horizontalPadding: number;
  keyHints: {
    backTab: string;
    cancel: string;
    down: string;
    left: string;
    newline: string;
    right: string;
    submit: string;
    tab: string;
    up: string;
  };
  renderWidth: number;
  theme: Theme;
}

export interface ContextPreset {
  description: string;
  label: string;
  value: number;
}

export const FALLBACK_ADVISOR_MODEL_DISABLED = "Disabled (no fallback)";

export const EXECUTOR_FOLLOWS_SESSION_MODEL =
  "Current session model (no override)";

export interface AdvisorSettings {
  advisorActivation?: AdvisorActivation;
  advisorToolsEnabled?: boolean;
  agentsMdContext?: boolean;
  fallbackModel?: string;
  alwaysOn?: boolean;
  autoLoopGate?: boolean;
  blockOnBlocked?: boolean;
  logFeedback?: boolean;
  collapseResponses: boolean;
  completionGate: boolean;
  contextMaxChars: number;
  customRule?: string;
  disableSameModel?: boolean;
  effort?: string;
  failureGate: boolean;
  failureMode?: GateFailureMode;
  gitContext?: GitContextLevel;
  gitContextMaxChars?: number;
  herdrIntegration?: boolean;
  loopThreshold?: number;
  maxCallsPerSession?: number;
  modelWhitelist?: string[];
  outcomeLogging?: boolean;
  planGate: boolean;
  redactSecrets?: boolean;
  scoutEnabled?: boolean;
  scoutTimeoutMs?: number;
  sessionSummary?: boolean;
  showUsageDetails?: boolean;
  showUsageFooter?: boolean;
  simpleMode?: boolean;
  toolPolicies?: Record<string, "full" | "summary" | "exclude">;
  toolResultMaxBytes?: number;
  toolResultMaxLines?: number;
  trackedFileContent?: boolean;
  trackedFileHandoff?: TrackedFileHandoffMode;
  untrackedContent?: boolean;
}

export interface AdvisorSettingsSelectorOptions {
  effortLevels: string[];
  initial: AdvisorSettings;
  keybindings?: KeybindingsManager;
  modelRefs?: string[];
  onCancel: () => void;
  onChange?: (settings: AdvisorSettings) => void;
  /** @deprecated Use onChange; retained for extensions embedding this component. */
  onSave?: (settings: AdvisorSettings) => void;
  presets: ContextPreset[];
  theme: Theme;
  tui: RenderRequester;
}

export interface TextSettingSubmenuOptions {
  description: string;
  initial: string;
  onCancel: (value?: string) => void;
  onSubmit: (value: string) => { error?: string; value?: string };
  theme: Theme;
  title: string;
  tui: RenderRequester;
}
