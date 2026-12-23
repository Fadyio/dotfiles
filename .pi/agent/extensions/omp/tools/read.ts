// read rendering: collapsed = one line ("✓ read ~/path.ts · 42 lines");
// expanded = header, rule, then a numbered gutter with syntax highlighting.
// Images are delegated to next()'s renderer.
import type { AgentToolResult, Theme, ToolRenderers, ToolRenderResultOptions } from "@earendil-works/pi-coding-agent";
import { getLanguageFromPath, highlightCode } from "@earendil-works/pi-coding-agent";
import {
	capLines,
	linesText,
	durationText,
	hasImage,
	pathArg,
	resultText,
	rule,
	shortenHome,
} from "./shared.ts";
import { parseReadText } from "./parse.ts";
import { callLine, moveHeaderToCall, setCallText, setResultText, updateCallLine, type RenderContext } from "./call.ts";

const PREVIEW_CAP = 200;

function readLines(result: AgentToolResult<unknown>): { lines: string[]; notices: string[] } {
	return parseReadText(resultText(result), result.details);
}

/** Highlight only the lines that will be shown (first `cap`), not the whole file. */
function numberedCapped(lines: string[], offset: number, theme: Theme, lang: string | undefined, cap: number): string[] {
	const shown = lines.slice(0, cap);
	const w = gutterWidth(lines, offset);
	const highlighted = lang ? highlightCode(shown.join("\n"), lang) : undefined;
	return shown.map((line, i) => {
		const num = theme.fg("dim", String(offset + i).padStart(w));
		const body = highlighted ? highlighted[i] ?? "" : theme.fg("toolOutput", line);
		return ` ${num} │ ${body}`;
	});
}

function gutterWidth(lines: string[], offset: number): number {
	return String(offset + lines.length - 1).length;
}

export function renderReadCall(args: Record<string, unknown>, theme: Theme, context: RenderContext) {
	const p = pathArg(args);
	const key = p ? shortenHome(p) : "";
	const range = rangeText(args);
	const extra = range ? `:${range}` : "";
	return setCallText(context, callLine("read", key, extra, "", durationText(context.durationMs), theme, false, null));
}

function rangeText(args: Record<string, unknown>): string {
	const off = typeof args.offset === "number" ? args.offset : undefined;
	const lim = typeof args.limit === "number" ? args.limit : undefined;
	if (off === undefined && lim === undefined) return "";
	const start = off ?? 1;
	return lim === undefined ? `${start}` : `${start}-${start + lim - 1}`;
}

export function makeReadRenderResult(imageNext: (() => ToolRenderers | undefined) | undefined) {
	return (result: AgentToolResult<unknown>, options: ToolRenderResultOptions, theme: Theme, context: RenderContext) => {
		if (hasImage(result)) {
			const next = imageNext?.();
			if (next?.renderResult) return next.renderResult(result, options, theme, context);
		}
		const args = context.args ?? {};
		const rawPath = pathArg(args);
		const key = rawPath ? shortenHome(rawPath) : "";
		const { lines, notices: textNotices } = readLines(result);
		const n = lines.length;
		const dur = durationText(context.durationMs);
		const isErr = context.isError || !!result.isError;
		const summary = isErr ? `error · ${linesText(n)}` : linesText(n);

		if (!options.expanded && !context.expanded) {
			updateCallLine(context, "read", key, summary, dur, "", theme, isErr, !isErr);
			return setResultText(context, "");
		}

		const offset = typeof args.offset === "number" && args.offset > 0 ? args.offset : 1;
		const lang = rawPath ? getLanguageFromPath(rawPath) : undefined;
		const header = `${theme.fg("toolTitle", theme.bold("read"))} ${theme.fg("accent", key || "...")} ${theme.fg("muted", `(${linesText(n)})`)}`;
		const { more } = capLines(lines, PREVIEW_CAP);
		const out = [header, rule(theme), ...numberedCapped(lines, offset, theme, lang, PREVIEW_CAP)];
		if (more > 0) out.push(theme.fg("muted", `… ${more} more lines`));
		// Exactly one truncation notice (parseReadText already dedupes text vs details).
		for (const note of textNotices) out.push(theme.fg("warning", note));
		return setResultText(context, moveHeaderToCall(context, out));
	};
}
