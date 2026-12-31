// bash rendering: collapsed = one line ("✓ bash <cmd>  exit 0 · 12 lines  0.3s");
// expanded = header "bash <command>", "✓ exit 0  (6 lines)" (red ✗ on
// failure), a dim rule, the output preview capped at ~80 lines, and a rule.
import type { AgentToolResult, Theme, ToolRenderResultOptions } from "@earendil-works/pi-coding-agent";
import type { RenderContext } from "./call.ts";
import { callLine, moveHeaderToCall, setCallText, setResultText, updateCallLine } from "./call.ts";
import {
	capLines,
	linesText,
	durationText,
	oneLine,
	rule,
} from "./shared.ts";
import { bashDisplayNotices, parseBash, parseBashLite, type BashOutcome } from "./parse.ts";

const PREVIEW_CAP = 80;

/**
 * Notices to surface in the expanded view. parseBash only strips Pi's
 * generated footer when details report truncation/full-output, so genuine
 * bracket output stays in the body and is not shown as a warning.
 */
function bashNotices(outcome: BashOutcome, details?: unknown): string[] {
	return bashDisplayNotices(outcome.notices, outcome.lines, details);
}

function bashLineCount(outcome: BashOutcome): number {
	return outcome.lines.length;
}

type BashLite = ReturnType<typeof parseBashLite>;
function bashSummaryLite(outcome: BashLite): string {
	if (outcome.exitCode === 0) return `exit 0 · ${linesText(outcome.lineCount)}`;
	if (outcome.exitCode !== null) return `exit ${outcome.exitCode} · ${linesText(outcome.lineCount)}`;
	return outcome.isError ? "failed" : linesText(outcome.lineCount);
}
function bashSummary(outcome: BashOutcome): string {
	const count = bashLineCount(outcome);
	if (outcome.exitCode === 0) return `exit 0 · ${linesText(count)}`;
	if (outcome.exitCode !== null) return `exit ${outcome.exitCode} · ${linesText(count)}`;
	return outcome.isError ? "failed" : linesText(count);
}

function extraOf(args: Record<string, unknown>): string {
	return typeof args.timeout === "number" && args.timeout > 0 ? ` (timeout ${args.timeout}s)` : "";
}

export function renderBashCall(args: Record<string, unknown>, theme: Theme, context: RenderContext) {
	const command = typeof args.command === "string" ? args.command : "";
	const key = oneLine(command, 72);
	const dur = durationText(context.durationMs);
	return setCallText(context, callLine("bash", key, extraOf(args), "", dur, theme, false, null));
}

export function renderBashResult(result: AgentToolResult<unknown>, options: ToolRenderResultOptions, theme: Theme, context: RenderContext) {
	const partial = options.isPartial || context.isPartial;
	const expanded = options.expanded || context.expanded;
	// Collapsed renders need only exit code + line count: skip the sanitize
	// regex passes (raw text is never rendered). Expanded parses sanitize.
	const lite = expanded ? null : parseBashLite(result, partial);
	const outcome = expanded ? parseBash(result, partial) : null;
	const exitCode = (outcome ?? lite)!.exitCode;
	const dur = durationText(context.durationMs);
	const args = context.args ?? {};
	const command = typeof args.command === "string" ? args.command : "";
	const key = oneLine(command, 72);
	const isErr = context.isError || !!result.isError || (outcome ?? lite)!.isError;
	const summary = outcome ? bashSummary(outcome) : bashSummaryLite(lite!);
	const count = outcome ? bashLineCount(outcome) : lite!.lineCount;

	if (!expanded) {
		// exitCode null = still running (streaming partial): show the neutral mark, not red ✗.
		updateCallLine(context, "bash", key, summary, dur, extraOf(args), theme, isErr, exitCode === null ? null : exitCode === 0);
		return setResultText(context, "");
	}

	const exitText = outcome!.exitCode !== null ? `exit ${outcome!.exitCode}` : isErr ? "failed" : "running";
	const mark = outcome!.exitCode === 0 || (outcome!.exitCode === null && !isErr)
		? theme.fg("success", "✓")
		: theme.fg("error", "✗");
	const out: string[] = [
		`${theme.fg("toolTitle", theme.bold("bash"))} ${theme.fg("accent", oneLine(command, 120))}`,
		`${mark} ${theme.fg(isErr ? "error" : "success", exitText)}  (${linesText(count)})`,
		rule(theme),
	];
	// parseBash lines are already sanitized + tab-expanded by parse.ts's
	// Pi-mirrored sanitiser (sanitizeDisplayText), so render them as-is:
	// a second sanitizeToolText pass is pure duplication (and this branch
	// is only reached with the expanded parse, never raw text).
	const body = outcome!.lines.map((l: string) => theme.fg("toolOutput", l));
	const notices = bashNotices(outcome!, result.details);
	const { shown, more } = capLines(body, PREVIEW_CAP);
	out.push(...shown);
	if (more > 0) out.push(theme.fg("muted", `… ${more} more lines`));
	// Surface the truncation/full-output footer (like Pi's built-in warns).
	for (const n of notices) out.push(theme.fg("warning", n));
	out.push(rule(theme));
	return setResultText(context, moveHeaderToCall(context, out));
}
