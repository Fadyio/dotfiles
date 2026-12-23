// Shared helpers for the omp tool renderers (see index.ts for the resolver
// wiring). Every renderer follows the docs' rules: self-shell Text padded
// via context.outputPad (see call.ts setCallText), reuse
// context.lastComponent, handle isPartial, and never throw — a parse failure
// falls back to plain text or to next()'s renderer.
import os from "node:os";
import type { Theme, AgentToolResult } from "@earendil-works/pi-coding-agent";
import { stripTerminalSequences } from "@earendil-works/pi-tui";
import { sanitizeDisplayText } from "./parse.ts";

/** Replace the home directory with ~ ("~/path" display). */
export function shortenHome(p: string): string {
	const home = os.homedir();
	return p === home ? "~" : p.startsWith(`${home}/`) ? `~${p.slice(home.length)}` : p;
}

/** Collapse a possibly multi-line key argument into one truncated line. */
export function oneLine(value: string, max = 64): string {
	const flat = value.replace(/\s*\n\s*/g, " ").trim();
	return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

/**
 * Raw tool text sanitised like Pi's built-ins (getTextOutput): strip ANSI/OSC
 * via pi-tui's exported stripTerminalSequences, then control chars and CRs
 * via parse.ts's mirrored sanitizeBinaryOutput/stripAnsi, so malicious escapes
 * (OSC 8 links, OSC 52 clipboard, cursor moves) cannot reach the terminal.
 */
export function sanitizeToolText(text: string): string {
	// Tabs expand to 3 spaces, mirroring Pi's replaceTabs in every built-in
	// renderer (render-utils.js); pi-tui Text also does this at render time,
	// but expanding here keeps widths/gutters right for highlighted lines.
	return sanitizeDisplayText(stripTerminalSequences(text)).replace(/\t/g, "   ");
}

/** Pi's `path` arg with its `file_path` alias (read/edit/write built-ins accept both). */
export function pathArg(args: Record<string, unknown>): string {
	return typeof args.path === "string" ? args.path : typeof args.file_path === "string" ? args.file_path : "";
}

export function resultText(result: AgentToolResult<unknown>): string {
	const parts: string[] = [];
	for (const c of result.content ?? []) {
		if (c.type === "text") parts.push(sanitizeToolText(c.text ?? ""));
	}
	return parts.join("\n");
}

// Pure line/notice/plural helpers live in parse.ts (no Pi imports, so they
// are unit-testable under plain node); only the names renderers actually
// import via shared.ts are re-exported here — everything else is imported
// from parse.ts directly.
export {
	linesText,
	entriesText,
	filesText,
	matchesText,
	countSummary,
	limitNotices,
	mergeNotices,
	patternsFor,
} from "./parse.ts";

export function durationText(ms: number | undefined): string {
	if (ms === undefined || !Number.isFinite(ms)) return "";
	const s = ms / 1000;
	return s < 10 ? `${s.toFixed(1)}s` : `${Math.round(s)}s`;
}

/** Hit a hard line cap, appending a "… N more lines" dim line. */
export function capLines(lines: string[], cap: number): { shown: string[]; more: number } {
	return lines.length > cap ? { shown: lines.slice(0, cap), more: lines.length - cap } : { shown: lines, more: 0 };
}

export function rule(theme: Theme): string {
	return theme.fg("borderMuted", "─".repeat(48));
}

/**
 * Bold+yellow highlight for grep matches. `patterns` holds regexes compiled
 * from the grep pattern (already escaped when the search was literal); each
 * is case-insensitive and global, zero-length matches are skipped, and an
 * invalid pattern simply highlights nothing. ANSI is safe here: Text
 * components are rendered line-wise by Pi's TUI.
 */
export function highlightMatch(text: string, patterns: RegExp[], theme: Theme): string {
	// Assigning lastIndex never throws (even on frozen regexes it is accepted
	// or ignored), so no try/catch guard is needed here.
	for (const r of patterns) r.lastIndex = 0;
	if (!patterns.length) return text;
	const spans: [number, number][] = [];
	for (const re of patterns) {
		re.lastIndex = 0;
		let m: RegExpExecArray | null;
		while ((m = re.exec(text)) !== null) {
			if (m[0].length > 0) spans.push([m.index, m.index + m[0].length]);
			if (re.lastIndex <= m.index) re.lastIndex = m.index + 1;
		}
		re.lastIndex = 0;
	}
	if (!spans.length) return text;
	spans.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
	const hl = (s: string) => theme.fg("warning", theme.bold(s));
	let out = "";
	let pos = 0;
	for (const [s, e] of spans) {
		if (s < pos) continue;
		out += text.slice(pos, s) + hl(text.slice(s, e));
		pos = e;
	}
	return out + text.slice(pos);
}

/** Bold permission/executables hint used in ls/find trees. */
export function isDirName(name: string): boolean {
	return name.endsWith("/");
}

/** Any result block is an image? (read renders those with next()'s renderer) */
export function hasImage(result: AgentToolResult<unknown>): boolean {
	return (result.content ?? []).some((c) => c.type === "image");
}

