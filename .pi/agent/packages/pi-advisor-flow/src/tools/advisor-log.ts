import { appendFileSync, mkdirSync, renameSync, statSync } from "node:fs";
import { join } from "node:path";

import { getAgentDir } from "@earendil-works/pi-coding-agent";

import { redactSecrets } from "../redaction.ts";

export interface AdvisorLogEntry {
  followUp?: boolean;
  markdown: string;
  model: string;
  trigger: string;
}

const MAX_LOG_ADVICE_CHARS = 6000;
const MAX_LOG_BYTES = 1_048_576;

const advisorLogPath = (): string => join(getAgentDir(), "advisor-log.md");

const formatEntry = (entry: AdvisorLogEntry, now: Date): string => {
  const advice =
    entry.markdown.length > MAX_LOG_ADVICE_CHARS
      ? `${entry.markdown.slice(0, MAX_LOG_ADVICE_CHARS)}\n[...truncated for log...]`
      : entry.markdown;

  return [
    `## ${now.toISOString()} — ${entry.trigger}${entry.followUp ? " (follow-up)" : ""} — ${entry.model}`,
    "",
    redactSecrets(advice),
    "",
  ].join("\n");
};

/** Rotates the log once past MAX_LOG_BYTES so the always-on global log
 * stays bounded. Returns the path to append to. */
const rotateIfNeeded = (path: string): string => {
  try {
    if (statSync(path).size > MAX_LOG_BYTES) {
      renameSync(path, `${path}.1`);
    }
  } catch {
    // Missing file: nothing to rotate.
  }

  return path;
};

/** Appends one completed consultation to `~/.pi/agent/advisor-log.md`.
 * Always stores the secret-redacted text; failures are swallowed so logging
 * can never break a consultation. */
export const appendAdvisorLog = (
  entry: AdvisorLogEntry,
  now: Date = new Date()
): void => {
  try {
    const path = rotateIfNeeded(advisorLogPath());

    mkdirSync(join(getAgentDir()), { recursive: true });
    appendFileSync(path, formatEntry(entry, now), "utf-8");
  } catch {
    // Logging is best-effort; a consultation must never fail because of it.
  }
};
