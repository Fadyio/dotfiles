// ls rendering: collapsed = one line ("✓ ls ~/path · 11 entries");
// expanded = "N entries" then a ├── / └── tree with a Nerd Font icon per
// entry (folders blue and bold).
import type { AgentToolResult, Theme, ToolRenderResultOptions } from "@earendil-works/pi-coding-agent";
import { fileIcon } from "../icons.ts";
import {
	capLines,
	countSummary,
	durationText,
	entriesText,
	isDirName,
	limitNotices,
	mergeNotices,
	resultText,
	shortenHome,
} from "./shared.ts";
import { parseLsText } from "./parse.ts";
import { callLine, moveHeaderToCall, setCallText, setResultText, updateCallLine, type RenderContext } from "./call.ts";

const PREVIEW_CAP = 120;

function parseLs(result: AgentToolResult<unknown>): { entries: string[]; empty: boolean; notices: string[] } {
	return parseLsText(resultText(result));
}

export function renderLsCall(args: Record<string, unknown>, theme: Theme, context: RenderContext) {
	const p = typeof args.path === "string" && args.path ? args.path : ".";
	const key = shortenHome(p);
	// ls's old private line() took (summary, extra) but was only ever called
	// with both empty, so there is no suffix to preserve.
	return setCallText(context, callLine("ls", key, "", "", durationText(context.durationMs), theme, false, null));
}

export function renderLsResult(result: AgentToolResult<unknown>, options: ToolRenderResultOptions, theme: Theme, context: RenderContext) {
	const { entries, empty, notices: textNotices } = parseLs(result);
	const n = entries.length;
	const details = result.details as never;
	const args = context.args ?? {};
	const p = typeof args.path === "string" && args.path ? args.path : ".";
	const key = shortenHome(p);
	const dur = durationText(context.durationMs);
	const isErr = context.isError || !!result.isError;
	const summary = empty ? "empty" : countSummary(n, details, entriesText);

	if (!options.expanded && !context.expanded) {
		updateCallLine(context, "ls", key, summary, dur, "", theme, isErr, !isErr);
		return setResultText(context, "");
	}

	const { shown, more } = capLines(entries, PREVIEW_CAP);
	const out: string[] = [theme.fg("toolTitle", theme.bold("ls")) + ` ${theme.fg("accent", key)}`];
	out.push(theme.fg(empty ? "dim" : "success", empty ? "empty" : summary));
	shown.forEach((entry, i) => {
		const last = i === shown.length - 1;
		const branch = last ? "└──" : "├──";
		const dir = isDirName(entry);
		const name = dir ? entry.slice(0, -1) : entry;
		const icon = fileIcon(name, dir);
		const glyph = theme.fg(icon.token, icon.icon);
		const label = dir ? theme.fg("accent", theme.bold(name)) : theme.fg("toolOutput", name);
		out.push(`${theme.fg("borderMuted", branch)} ${glyph} ${label}${dir ? theme.fg("dim", "/") : ""}`);
	});
	if (more > 0) out.push(theme.fg("muted", `… ${more} more lines`));
	const notices = mergeNotices(textNotices, limitNotices(details));
	for (const note of notices) out.push(theme.fg("warning", note));
	return setResultText(context, moveHeaderToCall(context, out));
}
