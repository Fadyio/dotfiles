// Pure parsing/formatting helpers for the omp tool renderers: no Pi imports,
// so omp/parse.test.ts can exercise them under plain node. The renderer files
// (shared.ts, bash.ts, grep.ts, find.ts, ls.ts, edit-write.ts, read.ts)
// import/re-export from here; nothing else changed.

// Display sanitisation mirroring Pi's built-in getTextOutput composition
// (render-utils.js: sanitizeBinaryOutput(stripAnsi(text)).replace(/\r/g, "")).
// sanitizeBinaryOutput/getTextOutput are not exported from the package root,
// so the OSC/CSI stripping and control-char removal are mirrored here to
// keep this module Pi-free and unit-testable; shared.ts additionally runs
// pi-tui's exported stripTerminalSequences for APC/DCS.
//
// formatSize/DEFAULT_MAX_BYTES/DEFAULT_MAX_LINES ARE exported from the
// package root, but local copies are kept below so this module stays Pi-free
// for plain `node --test` (values pinned to Pi 1.11.0).
const ANSI_RE = new RegExp(
	"(?:\\u001B\\][\\s\\S]*?(?:\\u0007|\\u001B\\\\|\\u009C))" +
		"|(?:\\u001B[_PX][\\s\\S]*?(?:\\u0007|\\u001B\\\\|\\u009C))" +
		"|(?:(?:(?:\\u001B\\[|\\u009B)[<=>]|[\\u001B\\u009B][[\\]()#;?]*)(?:\\d{1,4}(?:[;:]\\d{0,4})*)?[\\dA-PR-TZcf-nq-uy=><~])",
	"g",
);

/** Strip ANSI/OSC/APC sequences, binary control chars and CRs from raw tool text. */
export function sanitizeDisplayText(text: string): string {
	return text
		.replace(ANSI_RE, "")
		.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFF9-\uFFFB]/g, "")
		.replace(/\t/g, "   ")
		.replace(/\r/g, "");
}

/** Output lines with trailing blank lines dropped (tools pad their text). */
export function outputLines(text: string): string[] {
	const lines = text.split("\n");
	while (lines.length && lines[lines.length - 1] === "") lines.pop();
	return lines;
}

/**
 * Tool notices appended after a blank line ("[N matches limit reached…]").
 * Pi's and pi-fff's ls/find/grep append exactly one trailing line per tool,
 * and only after a "\n\n" separator — real content that merely starts with
 * "[" (a final "[1, 2, 3]", "[INFO] done") has no such separator and survives.
 */
export function stripNotices(lines: string[]): { lines: string[]; notices: string[] } {
	const notices: string[] = [];
	let end = lines.length;
	while (end > 0 && lines[end - 1]!.startsWith("[")) {
		notices.unshift(lines[end - 1]!);
		end--;
	}
	if (notices.length && end > 0 && lines[end - 1] === "") {
		end--; // the blank line that separated the notice block
	} else if (notices.length) {
		// No blank-line separator (e.g. a notice-only output): keep the lines.
		return { lines, notices: [] };
	}
	return { lines: lines.slice(0, end), notices };
}

/** "1 line" / "3 lines". */
export function linesText(n: number): string {
	return `${n} ${n === 1 ? "line" : "lines"}`;
}

/** "1 entry" / "3 entries". */
export function entriesText(n: number): string {
	return `${n} ${n === 1 ? "entry" : "entries"}`;
}

/** "1 file" / "3 files". */
export function filesText(n: number): string {
	return `${n} ${n === 1 ? "file" : "files"}`;
}

/** "1 match" / "3 matches". */
export function matchesText(n: number): string {
	return `${n} ${n === 1 ? "match" : "matches"}`;
}

// ── bash ────────────────────────────────────────────────────────────────

// Minimal structural views of what parseBash needs. AgentToolResult is a Pi
// type; the parse only reads content[].text, isError and details.exitCode.
interface BashResultLike {
	content?: readonly { type: string; text?: string }[] | null;
	isError?: boolean;
	details?: unknown;
}
export interface BashOutcome {
	exitCode: number | null;
	lines: string[];
	isError: boolean;
	/** Pi's generated truncation/full-output footer, stripped only when gated (see stripBashFooter). */
	notices: string[];
}

/** Pi details.view of bash truncation/full-output state. */
interface BashDetailsLike {
	truncation?: { truncated?: unknown } | null;
	fullOutputPath?: unknown;
	fullOutputError?: unknown;
}

function bashFooterMarker(details: unknown): string | null {
	if (!details || typeof details !== "object") return null;
	const d = details as BashDetailsLike;
	if (typeof d.fullOutputPath === "string" && d.fullOutputPath) return d.fullOutputPath;
	if (typeof d.fullOutputError === "string" && d.fullOutputError) return d.fullOutputError;
	return null;
}

function hasBashTruncation(details: unknown): boolean {
	if (!details || typeof details !== "object") return false;
	const d = details as BashDetailsLike;
	return d.truncation?.truncated === true || bashFooterMarker(details) !== null;
}

/** Pi 1.11.0 bash footer shapes (bash.js formatOutput): a single "[Showing … <fullOutput>]" line. */
const BASH_FOOTER_RE = /^\[Showing (?:lines \d+-\d+ of \d+|last \S+ of line \d+ \(line is [^)]+\))(?: \([^\]]*\))?\. (?:Full output: .+|Could not save the full output: .+)\]$/;

/**
 * Strip Pi's generated bash truncation footer from the trailing lines, but
 * only when details actually report truncation/full-output AND the trailing
 * bracket line matches Pi's exact footer shape (mirrors renderers/bash.js,
 * which requires truncation + a full-output marker and the "\n\n[" footer).
 * Genuine output ending in a bracket line ("[INFO] done") is preserved.
 */
export function stripBashFooter(lines: string[], details: unknown): { lines: string[]; notices: string[] } {
	if (!hasBashTruncation(details) || lines.length < 3) return { lines, notices: [] };
	// Brute-force last bracket line after a blank separator, ending the output.
	const last = lines[lines.length - 1]!;
	if (!last.startsWith("[") || !last.endsWith("]")) return { lines, notices: [] };
	if (lines[lines.length - 2] !== "") return { lines, notices: [] };
	const marker = bashFooterMarker(details);
	if (!BASH_FOOTER_RE.test(last)) return { lines, notices: [] };
	if (marker !== null && !last.includes(marker)) return { lines, notices: [] };
	return { lines: lines.slice(0, -2), notices: [last] };
}

/** Body lines + deduped notices for a read result (see parseReadText). */
interface ReadOutcome {
	lines: string[];
	notices: string[];
}

/**
 * Parse a read result body. Pi's read text carries its own trailing bracket
 * notice ("[Showing lines … Use offset=…]", or the first-line-too-large
 * instruction); the renderer surfaces exactly one truncation notice:
 * - firstLineExceedsLimit: the bracket instruction is the whole content
 *   (Pi truncateHead returns ""), so body is empty and the instruction is
 *   kept verbatim as the sole notice — never "showing 0 of N".
 * - otherwise the text notice wins over the detail-derived one (deduped);
 *   the detail notice (kind-aware) is only a fallback when text has none.
 */
export function parseReadText(text: string, details: unknown): ReadOutcome {
	const d = (details ?? undefined) as ToolDetailsLike | undefined;
	const t = d?.truncation;
	if (t?.truncated === true && t.firstLineExceedsLimit === true) {
		const raw = outputLines(text).filter((l) => l !== "");
		const instruction = raw.find((l) => l.startsWith("[")) ?? truncationNotice(d);
		return { lines: [], notices: instruction ? [instruction] : [] };
	}
	const { lines, notices } = stripNotices(outputLines(text));
	if (notices.length) return { lines, notices };
	const tn = truncationNotice(d);
	return { lines, notices: tn ? [tn] : [] };
}

/**
 * Built-in bash outcomes: exit 0 → plain output; non-zero → output plus
 * "\n\nCommand exited with code N"; timeouts/aborts are thrown errors whose
 * text ends with a status line (isError). Streamed partials have no status.
 */
export function parseBash(result: BashResultLike, isPartial: boolean): BashOutcome {
	const lines = outputLines(resultTextOf(result));
	if (isPartial) return { exitCode: null, lines, isError: !!result.isError, notices: [] };

	const status = lines.length ? lines[lines.length - 1]! : "";
	// Dropping the status line also drops the blank separator before it, so a
	// trailing truncation footer stays the last line for stripBashFooter.
	const dropStatus = (): string[] => {
		const body = lines.slice(0, -1);
		while (body.length && body[body.length - 1] === "") body.pop();
		return body;
	};
	const withFooter = (body: string[]): BashOutcome & { body: string[] } => {
		const stripped = stripBashFooter(body, result.details);
		return { body: stripped.lines, notices: stripped.notices } as BashOutcome & { body: string[] };
	};
	const exited = /^Command exited with code (-?\d+)$/.exec(status);
	if (exited) {
		const f = withFooter(dropStatus());
		return { exitCode: Number(exited[1]), lines: f.body, isError: true, notices: f.notices };
	}
	if (/^Command (timed out|aborted)/.test(status) || status.startsWith("Command terminated")) {
		const f = withFooter(dropStatus());
		return { exitCode: null, lines: f.body, isError: true, notices: f.notices };
	}
	const details = result.details as { exitCode?: unknown } | undefined;
	const code = typeof details?.exitCode === "number" ? details.exitCode : 0;
	const f = withFooter(lines);
	return { exitCode: code, lines: f.body, isError: !!result.isError, notices: f.notices };
}

function resultTextOf(result: BashResultLike): string {
	const parts: string[] = [];
	for (const c of result.content ?? []) {
		if (c.type === "text") parts.push(sanitizeDisplayText(c.text ?? ""));
	}
	return parts.join("\n");
}

// ── shared detail/limit helpers (built-in + pi-fff shapes) ─────────────

interface ToolDetailsLike {
	totalMatched?: unknown;
	matchLimitReached?: unknown;
	resultLimitReached?: unknown;
	entryLimitReached?: unknown;
	linesTruncated?: unknown;
	totalLines?: unknown;
	truncation?: {
		truncated?: unknown;
		truncatedBy?: unknown;
		firstLineExceedsLimit?: unknown;
		maxBytes?: unknown;
		maxLines?: unknown;
		totalLines?: unknown;
		outputLines?: unknown;
	} | null;
}

// Pi truncate.js defaults (DEFAULT_MAX_BYTES / DEFAULT_MAX_LINES).
const DEFAULT_MAX_BYTES = 50 * 1024;
const DEFAULT_MAX_LINES = 2000;

/** Pi truncate.js formatSize: "512B" / "50.0KB" / "1.5MB". */
export function formatSize(bytes: number): string {
	if (bytes < 1024) return `${bytes}B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
	return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

function numVal(v: unknown): number | undefined {
	return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

function numDetail(details: ToolDetailsLike | undefined, key: keyof ToolDetailsLike): number | undefined {
	return numVal(details?.[key]);
}

/**
 * Count label honouring pi-fff's exact totalMatched first, then the built-in
 * limit fields (which only say "at least the limit"): "100+ matches".
 */
export function countSummary(
	parsedCount: number,
	details: ToolDetailsLike | undefined,
	format: (n: number) => string,
): string {
	const total = numDetail(details, "totalMatched");
	if (total !== undefined) return format(total);
	const limit =
		numDetail(details, "matchLimitReached") ??
		numDetail(details, "resultLimitReached") ??
		numDetail(details, "entryLimitReached");
	return limit !== undefined ? `${format(limit)}+` : format(parsedCount);
}

/**
 * Detail truncation notice mirroring Pi 1.11.0's renderer shape. Returns null
 * when there is no truncation, so callers never synthesise a wrong notice.
 * - first line too large: `[First line exceeds <size> limit]`
 * - truncatedBy "lines": `[Truncated: showing X of Y lines (Z line limit)]`
 * - otherwise (bytes): `[Truncated: X lines shown (<size> limit)]`
 */
export function truncationNotice(details: ToolDetailsLike | undefined): string | null {
	const t = details?.truncation;
	if (!t || t.truncated !== true) return null;
	if (t.firstLineExceedsLimit === true) {
		return `[First line exceeds ${formatSize(numVal(t.maxBytes) ?? DEFAULT_MAX_BYTES)} limit]`;
	}
	const outputLines = numVal(t.outputLines);
	if (outputLines === undefined) return null;
	if (t.truncatedBy === "lines") {
		const total = numVal(t.totalLines) ?? numDetail(details, "totalLines");
		if (total === undefined) return null;
		return `[Truncated: showing ${outputLines} of ${total} lines (${numVal(t.maxLines) ?? DEFAULT_MAX_LINES} line limit)]`;
	}
	return `[Truncated: ${outputLines} lines shown (${formatSize(numVal(t.maxBytes) ?? DEFAULT_MAX_BYTES)} limit)]`;
}

/**
 * Notice lines synthesised from details when the result text carries none
 * (built-in texts embed the same facts in a trailing "[...]" notice, which
 * renderers de-duplicate against these). The generic `truncation` field is
 * kind-aware via truncationNotice; first-line-too-large never becomes
 * "showing 0 of N". For grep/find/ls a truncated truncation carries the
 * "<size> limit reached" fact in its text notice, so the detail notice only
 * surfaces when no text notice already says it (see mergeNotices).
 */
export function limitNotices(details: ToolDetailsLike | undefined): string[] {
	const out: string[] = [];
	const m = numDetail(details, "matchLimitReached");
	if (m !== undefined) out.push(`${m} matches limit reached. Use limit=${m * 2} for more, or refine pattern`);
	const r = numDetail(details, "resultLimitReached");
	if (r !== undefined) out.push(`${r} results limit reached. Use limit=${r * 2} for more, or refine pattern`);
	const e = numDetail(details, "entryLimitReached");
	if (e !== undefined) out.push(`${e} entries limit reached. Use limit=${e * 2} for more`);
	if (details?.linesTruncated === true) out.push("Some lines truncated. Use read tool to see full lines");
	const tn = truncationNotice(details);
	if (tn !== null) out.push(tn);
	return out;
}

/**
 * Merge text-bracket notices with detail-derived ones, dropping duplicates.
 * A detail notice that merely restates the same facts as a bracket notice is
 * dropped even when the wording differs (e.g. grep's combined
 * "[100 matches limit reached... 50.0KB limit reached]" already covers a
 * detail "[Truncated: N lines shown (50.0KB limit)]").
 */
export function mergeNotices(textNotices: string[], detailNotices: string[]): string[] {
	const core = (s: string) => s.trim().replace(/^\[/, "").replace(/\]$/, "").trim();
	const out = [...textNotices];
	const textBlob = textNotices.map(core).join(" ");
	for (const note of detailNotices) {
		const c = core(note);
		if (!c) continue;
		if (out.some((t) => c.includes(core(t)) || core(t).includes(c))) continue;
		// Both describe truncation/limits in different words: keep only the
		// more informative text-bracket version (it carries the actionable
		// "Use limit=…" / "Use offset=…" guidance).
		if (/truncated|limit reached/i.test(c) && /truncated|limit reached/i.test(textBlob)) continue;
		out.push(note);
	}
	return out;
}


/**
 * Bash warnings synthesised from details, mirroring Pi 1.11.0's bash
 * renderer: full-output fact first, then the truncation fact (kind-aware:
 * "showing X of Y lines" for line truncation, "X lines shown (<size> limit)"
 * for byte truncation). Used when the generated text footer was stripped.
 */
export function bashDetailNotices(details: unknown): string[] {
	if (!details || typeof details !== "object") return [];
	const d = details as {
		fullOutputPath?: unknown;
		fullOutputError?: unknown;
		truncation?: { truncated?: unknown; truncatedBy?: unknown; maxBytes?: unknown; totalLines?: unknown; outputLines?: unknown } | null;
	};
	const out: string[] = [];
	if (typeof d.fullOutputPath === "string" && d.fullOutputPath) out.push(`Full output: ${d.fullOutputPath}`);
	else if (typeof d.fullOutputError === "string" && d.fullOutputError)
		out.push(`Could not save the full output: ${d.fullOutputError}`);
	const t = d.truncation;
	if (t?.truncated === true) {
		const outputLines = numVal(t.outputLines);
		const totalLines = numVal(t.totalLines);
		if (outputLines !== undefined && totalLines !== undefined && t.truncatedBy === "lines") {
			out.push(`Truncated: showing ${outputLines} of ${totalLines} lines`);
		} else if (outputLines !== undefined) {
			out.push(`Truncated: ${outputLines} lines shown (${formatSize(numVal(t.maxBytes) ?? DEFAULT_MAX_BYTES)} limit)`);
		} else {
			out.push("Truncated");
		}
	}
	return out;
}

/**
 * Notices to display for a bash outcome: Pi-style detail warnings when
 * details report truncation/full-output, otherwise the stripped footer
 * (if any). When the footer was NOT stripped (shape/marker mismatch) it
 * stays in the body, so no duplicate warning is added for it.
 */
export function bashDisplayNotices(outcomeNotices: string[], bodyLines: string[], details: unknown): string[] {
	const warnings = bashDetailNotices(details);
	if (!warnings.length) return outcomeNotices;
	const marker = bashFooterMarker(details);
	if (!outcomeNotices.length && marker) {
		const last = bodyLines.length ? bodyLines[bodyLines.length - 1]! : "";
		if (last.startsWith("[") && last.includes(marker)) return [];
	}
	return warnings;
}

/** Escape a literal pattern for use in a RegExp. */
function escapeRegExp(s: string): string {
	return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Compile a case-insensitive global regex, or null when it does not compile. */
function compilePattern(pattern: string, literal: boolean): RegExp | null {
	try {
		return new RegExp(literal ? escapeRegExp(pattern) : pattern, "gi");
	} catch {
		return null;
	}
}

/**
 * Build the highlight regexes for a grep pattern argument. Literal only when
 * args.literal === true (the built-in schema defaults literal to false =
 * regex); an explicit literal search also highlights regex matches.
 */
export function patternsFor(args: Record<string, unknown>): RegExp[] {
	if (typeof args.pattern !== "string" || !args.pattern) return [];
	const literal = args.literal === true;
	const primary = compilePattern(args.pattern, literal);
	const regexes = primary ? [primary] : [];
	if (literal) {
		const asRegex = compilePattern(args.pattern, false);
		if (asRegex && (!primary || asRegex.source !== primary.source)) regexes.push(asRegex);
	}
	return regexes;
}

// ── grep ────────────────────────────────────────────────────────────────

export interface GrepMatch {
	file: string;
	line: number;
	text: string;
	isMatch: boolean;
}

export interface GrepGroup {
	file: string;
	matches: GrepMatch[];
}

/**
 * pi-fff annotation suffixes: "  [<git status> in git]" (modified, untracked,
 * staged_new, …) or "  [often touched file]" / "  [VERY often touched file]".
 */
const ANNOTATION = /^(.*?)\s{2}\[(?:[^\]]+ in git|(?:VERY )?often touched file)\]$/;

/** A whole-line pi-fff banner ("[0 exact matches. Maybe you meant this?]"). */
const BANNER = /^\[[^\]]*\]$/;

/**
 * Exact no-results first lines: builtin/pi-fff `No matches found` and pi-fff's
 * two out-of-scope suggestion headers. Exact, so a file named
 * `No matchmaker.ts` still parses as a match.
 */
const NO_MATCH =
	/^(?:No matches found$|No matches in the requested scope\. |No matching definitions or other matches found in the requested scope\. )/;

function stripAnnotation(file: string): string {
	const m = ANNOTATION.exec(file.trim());
	return m ? m[1]!.trim() : file.trim();
}

/**
 * Parse a grep result text into file groups. Returns null when the text
 * looks like neither known shape (caller falls back to plain text).
 */
export function parseGrepOutput(
	text: string,
): { groups: GrepGroup[]; matchCount: number; notices: string[] } | null {
	const { lines: raw, notices } = stripNotices(outputLines(text));
	const lines = raw.filter((l) => l.trim() !== "");
	// pi-fff prepends banners (fuzzy fallback, definition-stage notices).
	const banners: string[] = [];
	while (lines.length && BANNER.test(lines[0]!)) banners.push(lines.shift()!);
	notices.unshift(...banners);
	if (!lines.length) return banners.length ? { groups: [], matchCount: 0, notices } : null;
	if (NO_MATCH.test(lines[0]!)) {
		// No matches, or a pi-fff out-of-scope header followed by suggested paths.
		return { groups: [], matchCount: 0, notices: lines.length > 1 ? [...notices, ...lines] : notices };
	}

	const groups: GrepGroup[] = [];
	let current: GrepGroup | undefined;
	const push = (file: string, line: number, body: string, isMatch: boolean) => {
		if (!current || current.file !== file) {
			current = { file, matches: [] };
			groups.push(current);
		}
		current.matches.push({ file, line, text: body, isMatch });
	};

	let matched = 0;
	let anyParsed = false;

	// Built-in ripgrep shape: "path:line: text" / "path-line- text".
	const builtin = /^(.+?)([:-])(\d+)([:-]) ?(.*)$/;

	// pi-fff shape: a bare file header line, then " N: text" / " N- text".
	const fffLine = /^ (\d+)([:-]) ?(.*)$/;

	// Detect the shape once per output: any indented fff line means pi-fff,
	// so non-indented lines are headers; otherwise the built-in shape applies.
	const isFff = lines.some((l) => fffLine.test(l));

	let currentFile = "";
	for (const line of lines) {
		if (isFff) {
			const fm = fffLine.exec(line);
			if (fm && currentFile) {
				anyParsed = true;
				const isMatch = fm[2] === ":";
				push(currentFile, Number(fm[1]), fm[3]!, isMatch);
				if (isMatch) matched++;
				continue;
			}
			if (!fm && /^\S/.test(line)) {
				currentFile = stripAnnotation(line);
				current = { file: currentFile, matches: [] };
				groups.push(current);
				anyParsed = true;
				continue;
			}
			// Indented line before any header, or unrecognised: keep parsing.
			continue;
		}
		const bm = builtin.exec(line);
		if (bm && bm[2] === bm[4]) {
			anyParsed = true;
			const isMatch = bm[2] === ":";
			push(bm[1]!, Number(bm[3]), bm[5]!, isMatch);
			if (isMatch) matched++;
			continue;
		}
		// Unrecognised line (e.g. a "[notice]" banner): keep parsing the rest.
	}
	// Drop header-only groups (e.g. a pi-fff warning banner parsed as a
	// header) so they never render as empty file groups.
	const nonEmpty = groups.filter((g) => g.matches.length > 0);
	return anyParsed ? { groups: nonEmpty, matchCount: matched, notices } : null;
}

// ── find ────────────────────────────────────────────────────────────────

/** Group "a/b/c.ts" paths by their directory, preserving first-seen order. */
export function groupByDir(files: string[]): { dir: string; files: string[] }[] {
	const groups = new Map<string, string[]>();
	for (const f of files) {
		const slash = f.lastIndexOf("/");
		// Root files: "/file" → "/", "file" → "." (never an empty header).
		const dir = slash === -1 ? "." : slash === 0 ? "/" : f.slice(0, slash);
		const name = slash === -1 ? f : f.slice(slash + 1);
		const list = groups.get(dir) ?? [];
		list.push(name);
		groups.set(dir, list);
	}
	return [...groups.entries()].map(([dir, fs]) => ({ dir, files: fs }));
}

// ── ls / find result bodies ─────────────────────────────────────────────

export function parseLsText(text: string): { entries: string[]; empty: boolean; notices: string[] } {
	const { lines, notices } = stripNotices(outputLines(text));
	if (lines.length === 1 && lines[0] === "(empty directory)") return { entries: [], empty: true, notices };
	return { entries: lines.filter((l) => l !== ""), empty: false, notices };
}

export function parseFindText(text: string): { files: string[]; none: boolean; notices: string[] } {
	const { lines, notices } = stripNotices(outputLines(text));
	if (lines.length === 1 && lines[0] === "No files found matching pattern") {
		return { files: [], none: true, notices };
	}
	return { files: lines.filter((l) => l !== "").map(stripAnnotation), none: false, notices };
}

// ── edit/write ──────────────────────────────────────────────────────────

export function diffCounts(diff: string | undefined): { add: number; del: number } | null {
	if (!diff) return null;
	let add = 0;
	let del = 0;
	for (const line of diff.split("\n")) {
		if (line.startsWith("+") && !line.startsWith("+++")) add++;
		else if (line.startsWith("-") && !line.startsWith("---")) del++;
	}
	return { add, del };
}
