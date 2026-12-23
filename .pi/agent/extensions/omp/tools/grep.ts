// grep rendering. Parses both output shapes:
//   pi-fff (grouped):
//     src/a.ts  [modified in git]
//      12- prev context
//      13: match line
//      14- next context
//   built-in (ripgrep):
//     src/a.ts:13: match line
//     src/a.ts-12- prev context
// Expanded: "N matches", grouped by file (icon + blue bold name), a gutter
// ("  1 │ ") and the matched pattern bold yellow.
import type { AgentToolResult, Theme, ToolRenderResultOptions } from "@earendil-works/pi-coding-agent";
import { fileIcon } from "../icons.ts";
import {
	countSummary,
	durationText,
	highlightMatch,
	limitNotices,
	mergeNotices,
	matchesText,
	oneLine,
	patternsFor,
	resultText,
	shortenHome,
} from "./shared.ts";
import { parseGrepOutput } from "./parse.ts";
import { callLine, moveHeaderToCall, setCallText, setResultText, updateCallLine, type RenderContext } from "./call.ts";

const PREVIEW_CAP = 200;

function callKey(args: Record<string, unknown>): { key: string; suffix: string } {
	const pattern = typeof args.pattern === "string" ? args.pattern : "";
	const path = typeof args.path === "string" && args.path ? ` in ${shortenHome(args.path)}` : "";
	const glob = typeof args.glob === "string" && args.glob ? ` (${args.glob})` : "";
	return { key: oneLine(pattern ? `/${pattern}/` : "", 48), suffix: `${path}${glob}` };
}

export function renderGrepCall(args: Record<string, unknown>, theme: Theme, context: RenderContext) {
	const { key, suffix } = callKey(args);
	const dur = durationText(context.durationMs);
	return setCallText(context, callLine("grep", key, suffix, "", dur, theme, false, null));
}

export function renderGrepResult(result: AgentToolResult<unknown>, options: ToolRenderResultOptions, theme: Theme, context: RenderContext) {
	const args = context.args ?? {};
	const { key, suffix } = callKey(args);
	const text = resultText(result);
	const parsed = parseGrepOutput(text);
	const dur = durationText(context.durationMs);
	const isErr = context.isError || !!result.isError;

	if (!parsed) {
		// Unknown shape: plain text (expanded shows it all, collapsed one line only).
		const fallback = text.trim() ? theme.fg("toolOutput", text.trim()) : "";
		if (!options.expanded && !context.expanded) {
			updateCallLine(context, "grep", key, isErr ? "error" : "—", dur, "", theme, isErr, !isErr);
			return setResultText(context, "");
		}
		return setResultText(context, fallback);
	}

	const details = result.details as never;
	const summary = parsed.matchCount === 0 && countSummary(parsed.matchCount, details, matchesText) === matchesText(0)
		? "no matches"
		: countSummary(parsed.matchCount, details, matchesText);

	if (!options.expanded && !context.expanded) {
		updateCallLine(context, "grep", key, summary, dur, "", theme, isErr, !isErr);
		return setResultText(context, "");
	}

	const patterns = patternsFor(args);
	const out: string[] = [
		`${theme.fg("toolTitle", theme.bold("grep"))} ${theme.fg("accent", key)}${theme.fg("muted", suffix)}`,
		theme.fg(summary === "no matches" ? "dim" : "success", summary),
	];
	let rendered = 0;
	for (const group of parsed.groups) {
		if (!group.matches.length) continue; // never render an empty group header
		const icon = fileIcon(group.file.split("/").pop() ?? group.file, false);
		out.push(`${theme.fg(icon.token, icon.icon)} ${theme.fg("accent", theme.bold(group.file))}`);
		const width = String(Math.max(...group.matches.map((m) => m.line), 1)).length;
		for (const m of group.matches) {
			const num = theme.fg("dim", String(m.line).padStart(width));
			const body = m.isMatch ? highlightMatch(m.text, patterns, theme) : theme.fg("toolOutput", m.text);
			out.push(`  ${num} │ ${body}`);
			rendered++;
			if (rendered >= PREVIEW_CAP) break;
		}
		if (rendered >= PREVIEW_CAP) break;
	}
	const totalLines = parsed.groups.reduce((a, g) => a + g.matches.length, 0);
	if (parsed.matchCount > 0 && totalLines > PREVIEW_CAP) {
		out.push(theme.fg("muted", `… ${totalLines - PREVIEW_CAP} more lines`));
	}
	// Surface stripped text notices + detail limit/truncation notices.
	const notices = mergeNotices(parsed.notices, limitNotices(details));
	for (const note of notices) out.push(theme.fg("warning", note));
	return setResultText(context, moveHeaderToCall(context, out));
}
