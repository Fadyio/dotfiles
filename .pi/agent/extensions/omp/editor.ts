// Vim-style modal editing for the chat prompt. Starts in normal mode (insert mode in a placed
// pi-subagents child); `i` enters insert mode,
// `v`/`V` visual mode. Edits go straight to the base Editor's state so operators, counts and
// the undo stack behave like vim.
import { CustomEditor } from "@earendil-works/pi-coding-agent";
import { decodePrintableKey, matchesKey, sliceByColumn, visibleWidth } from "@earendil-works/pi-tui";

type VimMode = "normal" | "insert" | "visual" | "visual-line";

// ── private Editor surface (isolated) ───────────────────────────────
// pi-tui 1.12.0's Editor keeps its state/layout/undo helpers private; they
// exist at runtime but are not in the public .d.ts. Every such access in
// this file goes through this one cast so a Pi upgrade breaks in one place.
interface EditorPriv {
	state: { lines: string[]; cursorLine: number; cursorCol: number };
	paddingX: number;
	lastWidth: number;
	scrollOffset: number;
	renderedVisibleLineCount: number;
	pastes: Map<number, string>;
	getVisualLayout(width: number): { rows: { logicalLine: number; startCol: number; length: number }[] };
	setCursorCol(col: number): void;
	pushUndoSnapshot(): void;
	exitHistoryBrowsing(): void;
	undo(): void;
}
// SAFETY: pi-tui 1.12.0 Editor declares these members private, so they are
// absent from the public types; the runtime fields/methods verified in
// editor.js (state, paddingX, lastWidth, scrollOffset,
// renderedVisibleLineCount, pastes, getVisualLayout, setCursorCol,
// pushUndoSnapshot, exitHistoryBrowsing, undo) all exist with these shapes.
// vimInternalsMissing() checks them at runtime, so a Pi update that changes
// them turns vim mode off instead of breaking the editor.
const priv = (ed: VimEditor): EditorPriv => ed as unknown as EditorPriv;

const PRIVATE_METHODS = ["getVisualLayout", "setCursorCol", "pushUndoSnapshot", "exitHistoryBrowsing", "undo"] as const;
const PRIVATE_NUMBERS = ["paddingX", "scrollOffset", "renderedVisibleLineCount"] as const;

/** The private Editor members vim mode needs but this Pi's editor lacks; empty when all are there. */
export function vimInternalsMissing(editor: CustomEditor): string[] {
	// SAFETY: only reads properties and checks their runtime types; nothing is
	// trusted until checked below.
	const p = editor as unknown as Record<string, unknown>;
	const state = p.state as { lines?: unknown; cursorLine?: unknown; cursorCol?: unknown } | undefined;
	const missing: string[] = [];
	if (!state || !Array.isArray(state.lines) || typeof state.cursorLine !== "number" || typeof state.cursorCol !== "number") missing.push("state");
	if (!(p.pastes instanceof Map)) missing.push("pastes");
	for (const name of PRIVATE_METHODS) if (typeof p[name] !== "function") missing.push(name);
	for (const name of PRIVATE_NUMBERS) if (typeof p[name] !== "number") missing.push(name);
	return missing;
}

/** A collapsed paste marker (`[paste #1 +12 lines]`) in the raw editor text. */
interface PasteMarkerSpan {
	start: number;
	end: number;
	id: number;
}
// Mirrors pi-tui 1.12.0's PASTE_MARKER_REGEX (editor.js).
const PASTE_MARKER_REGEX = /\[paste #(\d+)( (\+\d+ lines|\d+ chars))?\]/g;

/** Spans of paste markers whose id is still valid (present in the Editor's paste map). */
export function pasteMarkerSpans(text: string, validIds: ReadonlySet<number>): PasteMarkerSpan[] {
	const spans: PasteMarkerSpan[] = [];
	for (const m of text.matchAll(PASTE_MARKER_REGEX)) {
		const id = Number(m[1]);
		if (validIds.has(id)) spans.push({ start: m.index, end: m.index + m[0].length, id });
	}
	return spans;
}

/** Map a raw-text offset to expanded-text coordinates; interior points keep their relative offset. */
export function rawOffsetToExpanded(
	off: number,
	spans: readonly PasteMarkerSpan[],
	expanded: (id: number) => string,
): number {
	let delta = 0;
	for (const s of spans) {
		const expLen = expanded(s.id).length;
		if (off <= s.start) return off + delta;
		if (off < s.end) return s.start + delta + Math.min(off - s.start, expLen);
		delta += expLen - (s.end - s.start);
	}
	return off + delta;
}

/**
 * The expanded-text range an edit must replace to stay safe around collapsed
 * paste markers, or undefined when the edit does not touch any marker.
 * A non-empty edit overlapping a marker expands to cover the whole marker(s);
 * a pure insertion inside a marker stays a point insertion at the matching
 * expanded position, preserving the rest of the pasted content.
 */
export function expandedRangeForEdit(
	from: number,
	to: number,
	spans: readonly PasteMarkerSpan[],
	expanded: (id: number) => string,
): { expFrom: number; expTo: number } | undefined {
	if (from === to) {
		if (!spans.some((s) => from > s.start && from < s.end)) return undefined;
		const p = rawOffsetToExpanded(from, spans, expanded);
		return { expFrom: p, expTo: p };
	}
	const touched = spans.filter((s) => from < s.end && to > s.start);
	if (touched.length === 0) return undefined;
	return {
		expFrom: rawOffsetToExpanded(touched[0]!.start, spans, expanded),
		expTo: rawOffsetToExpanded(touched[touched.length - 1]!.end, spans, expanded),
	};
}

/** Cursor position in the new expanded text after an edit that replaced [expFrom, expTo). */
export function cursorAfterExpandedEdit(
	cursor: number,
	from: number,
	to: number,
	expFrom: number,
	expTo: number,
	insertLength: number,
	spans: readonly PasteMarkerSpan[],
	expanded: (id: number) => string,
): number {
	// A cursor at the start of a range that swallows a marker lands at the
	// (expanded) start of the edit, not at its old interior offset.
	const swallowedInterior =
		to > from && spans.some((s) => cursor > s.start && cursor < s.end && from < s.end && to > s.start && cursor <= from);
	if (cursor <= from) {
		if (swallowedInterior) return expFrom;
		// Pure insertion at the cursor: land after the inserted text.
		if (from === to && cursor === from) return expFrom + insertLength;
		return rawOffsetToExpanded(cursor, spans, expanded);
	}
	if (cursor < to) return expFrom + insertLength;
	return rawOffsetToExpanded(cursor, spans, expanded) - (expTo - expFrom) + insertLength;
}

type Kind = "word" | "punct" | "space";

// ── grapheme helpers ────────────────────────────────────────────────
// The base Editor's cursorCol is a UTF-16 offset (Pi-compatible), but every
// vim motion/operator here must step by grapheme cluster so emoji,
// combining marks and CJK are never split. Word kind is Unicode-aware:
// a grapheme is a word char when its first code point is a letter, number
// or underscore (so `e\u0301`, `é` and CJK characters are word chars).
const graphemeSegmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
interface GraphemeSpan { segment: string; index: number; end: number }
// Single-entry memo keyed on the text: motions within one keystroke (and
// repeated motions over an unchanged prompt) re-segment the whole buffer
// otherwise. Callers must not mutate the returned array or its spans;
// every caller only reads them (findChar copies spans before annotating).
let graphemeCache: { text: string; spans: GraphemeSpan[] } | undefined;
function graphemeSpans(text: string): GraphemeSpan[] {
	if (graphemeCache?.text === text) return graphemeCache.spans;
	const spans = [...graphemeSegmenter.segment(text)].map((s) => ({ segment: s.segment, index: s.index, end: s.index + s.segment.length }));
	graphemeCache = { text, spans };
	return spans;
}
/** Index of the grapheme containing `off` (or the next one when `off` is a boundary). */
function graphemeIndexAt(spans: readonly GraphemeSpan[], off: number): number {
	const i = spans.findIndex((s) => s.end > off);
	return i === -1 ? spans.length : i;
}
function nextGraphemeEnd(text: string, off: number): number {
	if (off >= text.length) return text.length;
	for (const s of graphemeSegmenter.segment(text)) if (s.index + s.segment.length > off) return s.index + s.segment.length;
	return text.length;
}
function prevGraphemeStart(text: string, off: number): number {
	if (off <= 0) return 0;
	let start = 0;
	for (const s of graphemeSegmenter.segment(text)) {
		if (s.index >= off) break;
		start = s.index;
	}
	return start;
}
function advanceGraphemes(text: string, off: number, count: number, limit: number): number {
	let o = off;
	for (let n = 0; n < count && o < limit; n++) {
		const next = nextGraphemeEnd(text, o);
		if (next <= o) break;
		o = Math.min(next, limit);
	}
	return o;
}
function retreatGraphemes(text: string, off: number, count: number, limit: number): number {
	let o = off;
	for (let n = 0; n < count && o > limit; n++) {
		const prev = prevGraphemeStart(text, o);
		if (prev >= o) break;
		o = Math.max(prev, limit);
	}
	return o;
}
function isSingleGrapheme(data: string): boolean {
	const spans = graphemeSpans(data);
	return spans.length === 1 && spans[0]!.segment === data;
}
const kindOf = (segment: string | undefined, big: boolean): Kind => {
	if (segment === undefined || /^\s+$/u.test(segment)) return "space";
	if (big || /^[\p{L}\p{N}_]/u.test(segment)) return "word";
	return "punct";
};

const SELECT_ON = "\x1b[48;2;69;69;90m"; // #45455a, above the terminal background
const SELECT_OFF = "\x1b[49m";
const CURSOR_BLOCK = "\x1b[2 q";
const CURSOR_BAR = "\x1b[5 q";

export class VimEditor extends CustomEditor {
	// A pi-subagents child placed in a pane gets its task typed in as "/pi-subagents-bridge <id>";
	// normal mode would eat those keys, so placed children start in insert mode.
	private mode: VimMode = process.env.PI_SUBAGENTS_HERDR_BRIDGE === "1" ? "insert" : "normal";
	/** Keys of the command being typed, e.g. "2d" or "dt". */
	private pending = "";
	private register = { text: "", linewise: false };
	/** Visual mode anchor, as a text offset. */
	private anchor = 0;
	private appliedShape = "";
	/** Why vim mode is off, once it is: the editor then behaves like Pi's own. */
	vimDisabledReason: string | undefined;
	/** Called when vim mode turns itself off while running. */
	onVimDisabled: ((reason: string) => void) | undefined;

	constructor(...args: ConstructorParameters<typeof CustomEditor>) {
		super(...args);
		const missing = vimInternalsMissing(this);
		if (missing.length) this.disableVim(`this Pi's editor lacks ${missing.join(", ")}`);
		else this.applyCursorShape();
	}

	private disableVim(reason: string): void {
		if (this.vimDisabledReason) return;
		this.vimDisabledReason = reason;
		this.mode = "insert";
		this.pending = "";
		this.applyCursorShape();
		this.onVimDisabled?.(reason);
	}

	get vimMode(): VimMode {
		return this.mode;
	}

	// ── state access ────────────────────────────────────────────────
	private get st(): EditorPriv["state"] {
		return priv(this).state;
	}
	private text(): string {
		return this.st.lines.join("\n");
	}
	private offset(): number {
		let off = 0;
		for (let i = 0; i < this.st.cursorLine; i++) off += this.st.lines[i]!.length + 1;
		return off + this.st.cursorCol;
	}
	private posOf(off: number): { line: number; col: number } {
		const lines = this.st.lines;
		let line = 0;
		while (line < lines.length - 1 && off > lines[line]!.length) {
			off -= lines[line]!.length + 1;
			line++;
		}
		return { line, col: Math.max(0, Math.min(off, lines[line]!.length)) };
	}
	private moveTo(off: number): void {
		const { line, col } = this.posOf(Math.max(0, Math.min(off, this.text().length)));
		this.st.cursorLine = line;
		priv(this).setCursorCol(col);
	}
	private lineStart(off: number): number {
		return this.text().lastIndexOf("\n", off - 1) + 1;
	}
	private lineEnd(off: number): number {
		const i = this.text().indexOf("\n", off);
		return i === -1 ? this.text().length : i;
	}
	/** Replace [from, to) of the text and put the cursor at `cursor`. */
	private replace(from: number, to: number, insert: string, cursor = from): void {
		const t = this.text();
		const nextRaw = t.slice(0, from) + insert + t.slice(to);
		if (nextRaw === t) return; // no-op edit: no undo snapshot, no onChange churn
		const pastes = priv(this).pastes;
		const spans = pasteMarkerSpans(t, new Set(pastes.keys()));
		const expandedRange = spans.length ? expandedRangeForEdit(from, to, spans, (id) => pastes.get(id) ?? "") : undefined;
		if (!expandedRange) {
			priv(this).pushUndoSnapshot();
			priv(this).exitHistoryBrowsing?.();
			this.st.lines = nextRaw.split("\n");
			this.moveTo(cursor);
			this.onChange?.(this.getText());
			return;
		}
		// Edit overlaps a collapsed paste marker: work on expanded text via the
		// public API so partial marker edits cannot corrupt the marker.
		const expanded = this.getExpandedText();
		const { expFrom, expTo } = expandedRange;
		const insertNorm = insert.replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/\t/g, "    ");
		const nextExpanded = expanded.slice(0, expFrom) + insertNorm + expanded.slice(expTo);
		// Compute the cursor before setText(): setText clears the paste map,
		// which cursorAfterExpandedEdit still needs for its mapping.
		const nextCursor = cursorAfterExpandedEdit(cursor, from, to, expFrom, expTo, insertNorm.length, spans, (id) => pastes.get(id) ?? "");
		// setText() pushes its own undo snapshot when the text changes (and
		// exits history browsing), so pushing here too would leave a dead
		// no-op undo step. Only push when setText will not: the text is
		// unchanged, but setText still clears the paste map, so one snapshot
		// keeps that undoable — exactly one meaningful step either way.
		const normalizedNext = nextExpanded.replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/\t/g, "    ");
		if (normalizedNext === t) priv(this).pushUndoSnapshot();
		this.setText(nextExpanded);
		this.moveTo(nextCursor);
	}
	/** In normal mode the cursor sits on a character, never past the end of the line. */
	private clamp(): void {
		const line = this.st.lines[this.st.cursorLine]!;
		const len = line.length;
		if (this.st.cursorCol > 0 && this.st.cursorCol >= len) priv(this).setCursorCol(prevGraphemeStart(line, len));
	}

	private setMode(mode: VimMode): void {
		if (mode === "normal") this.clamp();
		this.mode = mode;
		this.pending = "";
		this.applyCursorShape();
		this.tui.requestRender();
	}

	// ── motions: return the target offset ─────────────────────────────
	private wordForward(off: number, big: boolean, count: number): number {
		const t = this.text();
		const spans = graphemeSpans(t);
		let i = graphemeIndexAt(spans, off);
		for (let n = 0; n < count && i < spans.length; n++) {
			const k = kindOf(spans[i]!.segment, big);
			if (k !== "space") while (i < spans.length && kindOf(spans[i]!.segment, big) === k) i++;
			while (i < spans.length && kindOf(spans[i]!.segment, big) === "space") i++;
		}
		return i >= spans.length ? t.length : spans[i]!.index;
	}
	private wordEnd(off: number, big: boolean, count: number): number {
		const t = this.text();
		const spans = graphemeSpans(t);
		let i = graphemeIndexAt(spans, off);
		for (let n = 0; n < count && i < spans.length; n++) {
			i++;
			while (i < spans.length && kindOf(spans[i]!.segment, big) === "space") i++;
			if (i >= spans.length) break;
			const k = kindOf(spans[i]!.segment, big);
			while (i + 1 < spans.length && kindOf(spans[i + 1]!.segment, big) === k) i++;
		}
		if (!spans.length) return 0;
		return spans[Math.min(i, spans.length - 1)]!.index;
	}
	private wordBack(off: number, big: boolean, count: number): number {
		const t = this.text();
		const spans = graphemeSpans(t);
		let i = graphemeIndexAt(spans, off);
		if (i >= spans.length) i = spans.length - 1;
		// If off sits inside a grapheme, b starts at that grapheme minus one step.
		if (i >= 0 && spans[i] && off > spans[i]!.index) i--;
		for (let n = 0; n < count && i >= 0; n++) {
			if (n > 0 || off !== spans[i + 1]?.index) i--;
			while (i >= 0 && kindOf(spans[i]!.segment, big) === "space") i--;
			if (i < 0) break;
			const k = kindOf(spans[i]!.segment, big);
			while (i > 0 && kindOf(spans[i - 1]!.segment, big) === k) i--;
		}
		return i < 0 ? 0 : spans[i]!.index;
	}
	private findChar(off: number, cmd: string, ch: string, count: number): number | undefined {
		const t = this.text();
		const start = this.lineStart(off);
		const end = this.lineEnd(off);
		const spans = graphemeSpans(t);
		const hits = spans.map((s, i) => ({ ...s, i })).filter((s) => s.segment === ch && s.index >= start && s.end <= end);
		let ci = graphemeIndexAt(spans, off);
		let hit: (typeof hits)[number] | undefined;
		for (let n = 0; n < count; n++) {
			if (cmd === "f" || cmd === "t") {
				const skip = cmd === "t" && n === 0 ? ci + 1 : ci;
				hit = hits.find((h) => h.i > skip);
				if (!hit) return undefined;
				ci = hit.i;
			} else {
				const skip = cmd === "T" && n === 0 ? ci - 1 : ci;
				hit = [...hits].reverse().find((h) => h.i < skip);
				if (!hit) return undefined;
				ci = hit.i;
			}
		}
		if (!hit) return undefined;
		if (cmd === "t") return prevGraphemeStart(t, hit.index);
		if (cmd === "T") return Math.min(nextGraphemeEnd(t, hit.index), end);
		return hit.index;
	}
	private verticalMove(off: number, delta: number): number {
		const { line, col } = this.posOf(off);
		const target = Math.max(0, Math.min(this.st.lines.length - 1, line + delta));
		// Column is a grapheme index, not a UTF-16 offset, so j/k land on
		// the same grapheme even when lines mix emoji/CJK/combining marks.
		const srcIdx = graphemeIndexAt(graphemeSpans(this.st.lines[line]!), col);
		const dst = graphemeSpans(this.st.lines[target]!);
		let o = 0;
		for (let i = 0; i < target; i++) o += this.st.lines[i]!.length + 1;
		if (!dst.length) return o;
		return o + dst[Math.min(srcIdx, dst.length - 1)]!.index;
	}

	/**
	 * Resolve a motion. Returns the target offset and whether an operator
	 * over it includes the target character (inclusive) or whole lines.
	 * `undefined`: the keys are a motion still being typed; `null`: not a motion.
	 */
	private motion(keys: string, count: number, off: number):
		| { to: number; inclusive?: boolean; linewise?: boolean }
		| undefined
		| null {
		const t = this.text();
		const first = this.firstNonBlank(off);
		switch (keys) {
			case "h": return { to: retreatGraphemes(t, off, count, this.lineStart(off)) };
			case "l": return { to: advanceGraphemes(t, off, count, this.lineEnd(off)) };
			case "j": return { to: this.verticalMove(off, count), linewise: true };
			case "k": return { to: this.verticalMove(off, -count), linewise: true };
			case "0": return { to: this.lineStart(off) };
			case "^": return { to: first };
			case "$": { const e = this.lineEnd(off); return { to: e > this.lineStart(off) ? prevGraphemeStart(t, e) : e, inclusive: true }; }
			case "w": return { to: this.wordForward(off, false, count) };
			case "W": return { to: this.wordForward(off, true, count) };
			case "b": return { to: this.wordBack(off, false, count) };
			case "B": return { to: this.wordBack(off, true, count) };
			case "e": return { to: this.wordEnd(off, false, count), inclusive: true };
			case "E": return { to: this.wordEnd(off, true, count), inclusive: true };
			case "G": return { to: this.lineStart(t.length), linewise: true };
			case "g": return undefined;
			case "gg": return { to: 0, linewise: true };
			case "f": case "F": case "t": case "T": return undefined;
		}
		if (keys.length > 1 && "fFtT".includes(keys[0]!) && isSingleGrapheme(keys.slice(1))) {
			const to = this.findChar(off, keys[0]!, keys.slice(1), count);
			return to === undefined ? { to: off } : { to, inclusive: keys[0] === "f" || keys[0] === "t" };
		}
		return null;
	}
	private firstNonBlank(off: number): number {
		const t = this.text();
		const start = this.lineStart(off);
		const end = this.lineEnd(off);
		for (const s of graphemeSpans(t.slice(start, end))) {
			if (s.segment !== " " && s.segment !== "\t") return start + s.index;
		}
		return end;
	}
	/** iw / aw text objects. */
	private wordObject(off: number, around: boolean): [number, number] {
		const t = this.text();
		const start = this.lineStart(off);
		const end = this.lineEnd(off);
		const spans = graphemeSpans(t.slice(start, end));
		if (!spans.length) return [start, start];
		let i = graphemeIndexAt(spans, off - start);
		if (i >= spans.length) i = spans.length - 1;
		const k = kindOf(spans[i]!.segment, false);
		let s = i;
		let e = i;
		while (s > 0 && kindOf(spans[s - 1]!.segment, false) === k) s--;
		while (e < spans.length && kindOf(spans[e]!.segment, false) === k) e++;
		if (around) while (e < spans.length && kindOf(spans[e]!.segment, false) === "space") e++;
		return [start + spans[s]!.index, e >= spans.length ? end : start + spans[e]!.index];
	}

	// ── operators ─────────────────────────────────────────────────────
	private yankToRegister(from: number, to: number, linewise: boolean): void {
		this.register = { text: this.text().slice(from, to), linewise };
	}
	private operate(op: string, from: number, to: number, linewise: boolean): void {
		const t = this.text();
		if (linewise) {
			from = this.lineStart(from);
			to = this.lineEnd(to);
			this.yankToRegister(from, to, true);
			this.register.text += "\n";
			if (op === "y") return this.moveTo(from);
			if (op === "c") return this.replace(from, to, ""), this.setMode("insert");
			// delete the lines with one of their newlines
			if (to < t.length) to++;
			else if (from > 0) from--;
			this.replace(from, to, "");
			return this.moveTo(this.firstNonBlank(this.offset()));
		}
		this.yankToRegister(from, to, false);
		if (op === "y") return this.moveTo(from);
		this.replace(from, to, "");
		if (op === "c") this.setMode("insert");
	}
	private paste(after: boolean, count: number): void {
		const { text, linewise } = this.register;
		if (!text) return;
		if (text.length * count > 1_000_000) return; // cap: repeat + segmentation would OOM/hang
		const body = text.repeat(count);
		const off = this.offset();
		if (linewise) {
			if (after) {
				const end = this.lineEnd(off);
				const atEof = end === this.text().length;
				const ins = atEof ? `\n${body.slice(0, -1)}` : body;
				this.replace(end + (atEof ? 0 : 1), end + (atEof ? 0 : 1), ins, end + 1);
			} else {
				const start = this.lineStart(off);
				this.replace(start, start, body, start);
			}
			return this.moveTo(this.firstNonBlank(this.offset()));
		}
		const at = after && this.lineEnd(off) > off ? nextGraphemeEnd(this.text(), off) : off;
		const lastLen = graphemeSpans(body).at(-1)?.segment.length ?? 0;
		this.replace(at, at, body, Math.max(at, at + body.length - lastLen));
	}

	// ── input ─────────────────────────────────────────────────────────
	handleInput(data: string): void {
		if (this.vimDisabledReason) {
			super.handleInput(data);
			return;
		}
		try {
			this.vimInput(data);
		} catch (error) {
			// Drop the key that failed rather than guess what it meant.
			this.disableVim(error instanceof Error ? error.message : String(error));
			this.tui.requestRender();
		}
	}

	private vimInput(data: string): void {
		if (this.mode === "insert") {
			if (matchesKey(data, "escape") && !this.isShowingAutocomplete()) {
				if (this.st.cursorCol > 0) priv(this).setCursorCol(prevGraphemeStart(this.st.lines[this.st.cursorLine]!, this.st.cursorCol));
				this.setMode("normal");
				return;
			}
			super.handleInput(data);
			return;
		}

		if (matchesKey(data, "escape")) {
			if (this.pending || this.mode !== "normal") return this.setMode("normal");
			super.handleInput(data); // app: abort, cancel
			return;
		}
		if (matchesKey(data, "ctrl+r") || matchesKey(data, "ctrl+c")) {
			this.pending = "";
			if (this.mode !== "normal") this.setMode("normal");
			super.handleInput(data);
			return;
		}

		// Kitty / modifyOtherKeys send letters as escape sequences: decode to the character.
		// A single grapheme may span several UTF-16 code units (emoji, combining
		// marks, CJK), so accept one grapheme rather than data.length === 1.
		const decoded = decodePrintableKey(data);
		const cp = data.codePointAt(0);
		const key = decoded ?? (cp !== undefined && cp >= 32 && cp !== 127 && isSingleGrapheme(data) ? data : undefined);
		if (key === undefined) {
			// Enter with a pending r/f/t/operator cancels it; never submit (base Editor treats \r as submit).
			if (this.pending && matchesKey(data, "enter")) {
				this.pending = "";
				this.tui.requestRender();
				return;
			}
			// Arrows, Ctrl keys, paste: the app and the base editor handle them.
			this.pending = "";
			super.handleInput(data);
			if (this.mode === "normal") this.clamp();
			return;
		}

		this.pending += key;
		const done = this.mode === "normal" ? this.normal(this.pending) : this.visual(this.pending);
		if (done) this.pending = "";
		if (this.mode === "normal") this.clamp();
		this.tui.requestRender();
	}

	/** Split "12d3w" into count 36 and the command "dw". */
	private parseCount(keys: string): { count: number; rest: string } {
		let count = 1;
		let rest = "";
		let num = "";
		const flush = () => {
			if (num) count = Math.min(count * Number(num), 9999); // cap: sinks like paste()/undo loops must stay bounded
			num = "";
		};
		for (const ch of keys) {
			if (/[1-9]/.test(ch) || (ch === "0" && num)) num += ch;
			else {
				flush();
				rest += ch;
			}
		}
		if (num && !rest) return { count: -1, rest: "" }; // only a count so far
		flush();
		return { count, rest };
	}

	/** Run a normal-mode command. Returns false while it is still incomplete. */
	private normal(keys: string): boolean {
		const { count, rest } = this.parseCount(keys);
		if (!rest) return count !== -1;
		const off = this.offset();
		const line = this.st.lines[this.st.cursorLine]!;

		const op = rest[0]!;
		if ("dcy".includes(op)) {
			const sub = rest.slice(1);
			if (!sub) return false;
			if (sub === op) {
				const end = this.verticalMove(off, count - 1);
				this.operate(op, off, end, true);
				return true;
			}
			if (sub === "i" || sub === "a") return false;
			if ((sub === "iw" || sub === "aw")) {
				const [s, e] = this.wordObject(off, sub === "aw");
				this.operate(op, s, e, false);
				return true;
			}
			// cw on a word acts like ce
			const m = this.motion(op === "c" && sub === "w" ? "e" : op === "c" && sub === "W" ? "E" : sub, count, off);
			if (m === undefined) return false;
			if (m === null) return true;
			if (m.linewise) this.operate(op, Math.min(off, m.to), Math.max(off, m.to), true);
			else {
				const toEnd = m.to < off ? off : m.inclusive ? nextGraphemeEnd(this.text(), m.to) : m.to;
				const [s, e] = m.to < off ? [m.to, toEnd] : [off, toEnd];
				this.operate(op, s, Math.min(e, this.text().length), false);
			}
			return true;
		}

		switch (rest) {
			case "i": this.setMode("insert"); return true;
			case "a": if (line.length) this.moveTo(nextGraphemeEnd(this.text(), off)); this.setMode("insert"); return true;
			case "I": this.moveTo(this.firstNonBlank(off)); this.setMode("insert"); return true;
			case "A": this.moveTo(this.lineEnd(off)); this.setMode("insert"); return true;
			case "o": {
				const end = this.lineEnd(off);
				this.replace(end, end, "\n", end + 1);
				this.setMode("insert");
				return true;
			}
			case "O": {
				const start = this.lineStart(off);
				this.replace(start, start, "\n", start);
				this.setMode("insert");
				return true;
			}
			case "v": this.anchor = off; this.setMode("visual"); return true;
			case "V": this.anchor = off; this.setMode("visual-line"); return true;
			case "x": if (line.length) this.operate("d", off, advanceGraphemes(this.text(), off, count, this.lineEnd(off)), false); return true;
			case "X": {
				const s = retreatGraphemes(this.text(), off, count, this.lineStart(off));
				if (s < off) this.operate("d", s, off, false);
				return true;
			}
			case "D": this.operate("d", off, this.lineEnd(off), false); return true;
			case "C": this.operate("c", off, this.lineEnd(off), false); return true;
			case "s": this.operate("c", off, advanceGraphemes(this.text(), off, count, this.lineEnd(off)), false); return true;
			case "S": this.operate("c", off, this.verticalMove(off, count - 1), true); return true;
			case "Y": this.operate("y", off, this.verticalMove(off, count - 1), true); return true;
			case "p": this.paste(true, count); return true;
			case "P": this.paste(false, count); return true;
			case "u": for (let n = 0; n < count; n++) priv(this).undo(); return true;
			case "J": {
				const end = this.lineEnd(off);
				if (end < this.text().length) {
					const t = this.text();
					let next = end + 1;
					while (next < t.length && t[next] === " ") next++;
					this.replace(end, next, " ", end);
				}
				return true;
			}
			case "~": {
				if (line.length) {
					const end = nextGraphemeEnd(this.text(), off);
					const ch = this.text().slice(off, end);
					const flip = ch === ch.toUpperCase() ? ch.toLowerCase() : ch.toUpperCase();
					const cursor = end >= this.lineEnd(off) ? off : off + flip.length;
					this.replace(off, end, flip, cursor);
				}
				return true;
			}
			case "r": return false;
		}
		{
			const gs = graphemeSpans(rest);
			if (gs.length === 2 && gs[0]!.segment === "r") {
				if (line.length) this.replace(off, nextGraphemeEnd(this.text(), off), gs[1]!.segment, off);
				return true;
			}
		}

		const m = this.motion(rest, count, off);
		if (m === undefined) return false;
		if (m) this.moveTo(m.to);
		return true;
	}

	/** Run a visual-mode command. Returns false while it is still incomplete. */
	private visual(keys: string): boolean {
		const { count, rest } = this.parseCount(keys);
		if (!rest) return count !== -1;
		const off = this.offset();
		const [s, e] = this.anchor <= off ? [this.anchor, off] : [off, this.anchor];
		const linewise = this.mode === "visual-line";
		const end = Math.min(nextGraphemeEnd(this.text(), e), this.text().length);

		switch (rest) {
			case "v": this.setMode(this.mode === "visual" ? "normal" : "visual"); return true;
			case "V": this.setMode(this.mode === "visual-line" ? "normal" : "visual-line"); return true;
			case "o": {
				const other = this.anchor;
				this.anchor = off;
				this.moveTo(other);
				return true;
			}
			case "d": case "x": this.setMode("normal"); this.operate("d", s, linewise ? e : end, linewise); return true;
			case "y": this.setMode("normal"); this.operate("y", s, linewise ? e : end, linewise); return true;
			case "c": case "s": this.setMode("normal"); this.operate("c", s, linewise ? e : end, linewise); return true;
			case "p": {
				const reg = { ...this.register };
				this.setMode("normal");
				this.operate("d", s, linewise ? e : end, linewise);
				const kept = this.register;
				this.register = reg;
				this.paste(false, 1);
				this.register = kept;
				return true;
			}
			case "~": case "u": case "U": {
				const t = this.text().slice(s, end);
				const out = rest === "u" ? t.toLowerCase() : rest === "U" ? t.toUpperCase()
					: graphemeSpans(t).map((g) => (g.segment === g.segment.toUpperCase() ? g.segment.toLowerCase() : g.segment.toUpperCase())).join("");
				this.setMode("normal");
				this.replace(s, end, out, s);
				return true;
			}
			case "iw": case "aw": {
				const [ws, we] = this.wordObject(off, rest === "aw");
				this.anchor = ws;
				this.moveTo(Math.max(ws, prevGraphemeStart(this.text(), we)));
				return true;
			}
			case "i": case "a": return false;
		}
		const m = this.motion(rest, count, off);
		if (m === undefined) return false;
		if (m) this.moveTo(m.to);
		return true;
	}

	// ── rendering ─────────────────────────────────────────────────────
	/** DECSCUSR: blinking bar in insert mode, steady block otherwise (needs showHardwareCursor). */
	private applyCursorShape(): void {
		const shape = this.mode === "insert" ? CURSOR_BAR : CURSOR_BLOCK;
		if (shape === this.appliedShape) return;
		this.appliedShape = shape;
		this.tui.terminal.write(shape);
	}

	/** The selected [start, end) range in visual modes. */
	private selection(): [number, number] | undefined {
		if (this.mode !== "visual" && this.mode !== "visual-line") return undefined;
		const off = this.offset();
		const full = this.text();
		let [s, e] = this.anchor <= off ? [this.anchor, nextGraphemeEnd(full, off)] : [off, nextGraphemeEnd(full, this.anchor)];
		if (this.mode === "visual-line") {
			s = this.lineStart(s);
			e = this.lineEnd(e - 1) + 1;
		}
		return [s, e];
	}

	render(width: number): string[] {
		// super.render() output is read-only (docs/tui.md): copy before editing,
		// since built-in components return a cached array that may be reused.
		const lines = [...super.render(width)];
		if (this.vimDisabledReason) return lines;
		try {
			return this.highlightSelection(lines, width);
		} catch (error) {
			this.disableVim(error instanceof Error ? error.message : String(error));
			return lines;
		}
	}

	private highlightSelection(lines: string[], width: number): string[] {
		const sel = this.selection();
		if (!sel) return lines;
		const p = priv(this);
		// pi-tui 1.12.0 has no buildVisualLineMap; the layout rows come from
		// the private getVisualLayout(lastWidth).rows (editor.js).
		const map = p.getVisualLayout(p.lastWidth ?? width).rows;
		const pad = Math.min(p.paddingX, Math.max(0, Math.floor((width - 1) / 2)));
		let lineOff = 0;
		const lineStarts = this.st.lines.map((l) => {
			const o = lineOff;
			lineOff += l.length + 1;
			return o;
		});
		for (let row = 1; row <= p.renderedVisibleLineCount; row++) {
			const vl = map[p.scrollOffset + row - 1];
			if (!vl) continue;
			const text = this.st.lines[vl.logicalLine]!;
			const base = lineStarts[vl.logicalLine]!;
			const a = Math.max(sel[0] - base, vl.startCol);
			// the line's newline counts as one selected cell, so empty lines show selected
			const isLast = vl.startCol + vl.length >= text.length;
			const b = Math.min(sel[1] - base, vl.startCol + vl.length + (isLast ? 1 : 0));
			if (a >= b) continue;
			const x0 = pad + visibleWidth(text.slice(vl.startCol, a));
			const x1 = pad + visibleWidth(text.slice(vl.startCol, Math.min(b, text.length))) + (b > text.length ? 1 : 0);
			const line = lines[row];
			if (line === undefined) continue;
			const total = visibleWidth(line);
			lines[row] = sliceByColumn(line, 0, x0) + SELECT_ON + sliceByColumn(line, x0, x1 - x0) + SELECT_OFF + sliceByColumn(line, x1, total - x1);
		}
		return lines;
	}
}
