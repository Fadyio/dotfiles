// find rendering: collapsed = one line ("✓ find pattern · 3 files");
// expanded = "N files" grouped as a directory tree (dir header with a folder
// icon, files under it with └── / ├── and per-file icons).
import type { AgentToolResult, Theme, ToolRenderResultOptions } from "@earendil-works/pi-coding-agent";
import { fileIcon } from "../icons.ts";
import {
	countSummary,
	durationText,
	filesText,
	limitNotices,
	mergeNotices,
	oneLine,
	resultText,
	shortenHome,
} from "./shared.ts";
import { groupByDir, parseFindText } from "./parse.ts";
import { callLine, moveHeaderToCall, setCallText, setResultText, updateCallLine, type RenderContext } from "./call.ts";

const PREVIEW_CAP = 160;

function parseFind(result: AgentToolResult<unknown>): { files: string[]; none: boolean; notices: string[] } {
	return parseFindText(resultText(result));
}

export function renderFindCall(args: Record<string, unknown>, theme: Theme, context: RenderContext) {
	const pattern = typeof args.pattern === "string" ? args.pattern : "";
	const key = oneLine(pattern, 48);
	const path = typeof args.path === "string" && args.path ? ` in ${shortenHome(args.path)}` : "";
	const dur = durationText(context.durationMs);
	return setCallText(context, callLine("find", key, key ? path : "", "", dur, theme, false, null));
}

export function renderFindResult(result: AgentToolResult<unknown>, options: ToolRenderResultOptions, theme: Theme, context: RenderContext) {
	const { files, none, notices: textNotices } = parseFind(result);
	const n = files.length;
	const details = result.details as never;
	const summaryText = none ? "no files" : countSummary(n, details, filesText);
	const args = context.args ?? {};
	const pattern = typeof args.pattern === "string" ? args.pattern : "";
	const key = oneLine(pattern, 48);
	const pathSuffix = typeof args.path === "string" && args.path ? ` in ${shortenHome(args.path)}` : "";
	const dur = durationText(context.durationMs);
	const isErr = context.isError || !!result.isError;
	const summary = summaryText;

	if (!options.expanded && !context.expanded) {
		updateCallLine(context, "find", key, summary, dur, "", theme, isErr, !isErr);
		return setResultText(context, "");
	}

	const out: string[] = [
		`${theme.fg("toolTitle", theme.bold("find"))} ${theme.fg("accent", key)}${theme.fg("muted", pathSuffix)}`,
		theme.fg(none ? "dim" : "success", none ? "no files found" : summaryText),
	];
	const groups = groupByDir(files);
	let shownFiles = 0;
	for (const g of groups) {
		if (shownFiles >= PREVIEW_CAP) break;
		const dirIcon = fileIcon(g.dir === "." ? "" : g.dir.split("/").pop() ?? "", true);
		const dirGlyph = theme.fg(dirIcon.token, dirIcon.icon);
		const dirLabel = g.dir; // "." for relative root files, "/" for absolute ones
		out.push(`${dirGlyph} ${theme.fg("accent", theme.bold(dirLabel))}`);
		const remaining = PREVIEW_CAP - shownFiles;
		const groupShown = g.files.slice(0, remaining);
		groupShown.forEach((name, i) => {
			const last = i === groupShown.length - 1 && shownFiles + i === n - 1;
			const branch = last ? "└──" : "├──";
			const icon = fileIcon(name, false);
			out.push(`  ${theme.fg("borderMuted", branch)} ${theme.fg(icon.token, icon.icon)} ${theme.fg("toolOutput", name)}`);
		});
		shownFiles += groupShown.length;
	}
	if (n > shownFiles) out.push(theme.fg("muted", `… ${n - shownFiles} more lines`));
	const notices = mergeNotices(textNotices, limitNotices(details));
	for (const note of notices) out.push(theme.fg("warning", note));
	return setResultText(context, moveHeaderToCall(context, out));
}
