// Regression tests for editor.ts, importing the REAL production module.
// editor.ts imports Pi packages, which are not resolvable from this folder
// under plain `node --test` (no node_modules here, and Pi's exports map is
// consumed by Pi's loader), so register a resolve hook redirecting the bare
// specifiers to the current installed Pi release's dist, then live-import editor.ts.
// Run: node --test extensions/omp/editor.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";

const release = readFileSync(new URL("../../install/current-version", import.meta.url), "utf8").trim();
const dist = (pkg: string) => new URL(`../../install/releases/${release}/node_modules/@earendil-works/${pkg}/dist/index.js`, import.meta.url).href;
const piEntry = dist("pi-coding-agent");
const tuiEntry = dist("pi-tui");
const entries: Record<string, string> = { "@earendil-works/pi-coding-agent": piEntry, "@earendil-works/pi-tui": tuiEntry };
registerHooks({
	resolve: (specifier, context, next) => (entries[specifier] ? { url: entries[specifier], shortCircuit: true } : next(specifier, context)),
});

const { VimEditor, vimInternalsMissing, pasteMarkerSpans, rawOffsetToExpanded, expandedRangeForEdit, cursorAfterExpandedEdit } =
	await import("./editor.ts");

// --- fakes for the real Editor constructor ---------------------------------
const fakeTui = () => ({ requestRender() {}, terminal: { rows: 24, columns: 80, write() {} } });
const fakeTheme = { borderColor: (s: string) => s };
const fakeKeybindings = { matches: () => false };

function makeEditor(): any {
	return new VimEditor(fakeTui() as never, fakeTheme as never, fakeKeybindings as never);
}

/** Seed a paste marker directly, as if a bracketed paste had happened. */
function seedPaste(ed: any, text: string, id: number, content: string): void {
	ed.state.lines = [text];
	ed.state.cursorLine = 0;
	ed.state.cursorCol = 0;
	ed.pastes.set(id, content);
	ed.pasteCounter = id;
	ed.undoStack.clear();
}

// "a[paste #1 10 chars]b": marker at [1,20), expanded "0123456789" (10 chars).
const RAW = "a[paste #1 10 chars]b";
const EXP = (id: number) => (id === 1 ? "0123456789" : "");
const spans = pasteMarkerSpans(RAW, new Set([1]));
const EXPANDED = "a0123456789b";

describe("pasteMarkerSpans (real editor.ts)", () => {
	test("finds a valid marker", () => {
		assert.deepEqual(spans, [{ start: 1, end: 20, id: 1 }]);
	});
	test("ignores markers with unknown ids (deleted pastes)", () => {
		assert.deepEqual(pasteMarkerSpans(RAW, new Set([2])), []);
		assert.deepEqual(pasteMarkerSpans(RAW, new Set<number>()), []);
	});
	test("ignores non-marker bracket text", () => {
		assert.deepEqual(pasteMarkerSpans("a[paste #x] [foo] b", new Set([1])), []);
	});
	test("finds multiple markers", () => {
		const s = pasteMarkerSpans("[paste #1 2 chars] [paste #2 3 chars]", new Set([1, 2]));
		assert.deepEqual(s.map((x) => x.id), [1, 2]);
	});
});

describe("rawOffsetToExpanded (real editor.ts)", () => {
	test("offsets before/after a marker", () => {
		assert.equal(rawOffsetToExpanded(0, spans, EXP), 0);
		assert.equal(rawOffsetToExpanded(1, spans, EXP), 1);
		assert.equal(rawOffsetToExpanded(20, spans, EXP), 11); // 'b' at raw 20 → expanded 11
		assert.equal(rawOffsetToExpanded(21, spans, EXP), 12);
	});
	test("interior clamps to expanded length", () => {
		assert.equal(rawOffsetToExpanded(5, spans, EXP), 5); // 1 + min(4, 10)
		assert.equal(rawOffsetToExpanded(20, spans, EXP), 11); // 1 + min(19, 10)
	});
});

describe("expandedRangeForEdit (real editor.ts)", () => {
	test("pure insertion outside a marker is untouched", () => {
		assert.equal(expandedRangeForEdit(0, 0, spans, EXP), undefined);
		assert.equal(expandedRangeForEdit(21, 21, spans, EXP), undefined);
	});
	test("pure insertion inside a marker maps to expanded position", () => {
		assert.deepEqual(expandedRangeForEdit(5, 5, spans, EXP), { expFrom: 5, expTo: 5 });
	});
	test("deletion overlapping a marker covers the whole expanded marker", () => {
		assert.deepEqual(expandedRangeForEdit(5, 20, spans, EXP), { expFrom: 1, expTo: 11 });
		assert.deepEqual(expandedRangeForEdit(1, 20, spans, EXP), { expFrom: 1, expTo: 11 });
	});
	test("deletion outside markers is untouched", () => {
		assert.equal(expandedRangeForEdit(0, 1, spans, EXP), undefined);
		assert.equal(expandedRangeForEdit(20, 21, spans, EXP), undefined);
	});
});

describe("cursorAfterExpandedEdit (real editor.ts)", () => {
	test("cursor before edit unchanged (expanded coords)", () => {
		assert.equal(cursorAfterExpandedEdit(0, 5, 21, 1, 11, 0, spans, EXP), 0);
	});
	test("cursor inside swallowed range lands at edit start + insert", () => {
		assert.equal(cursorAfterExpandedEdit(10, 5, 20, 1, 11, 0, spans, EXP), 1);
		assert.equal(cursorAfterExpandedEdit(10, 5, 20, 1, 11, 3, spans, EXP), 4);
	});
	test("cursor after edit shifts by the expansion delta", () => {
		// Deleting raw [5,20) swallows the marker; expanded range is [1,11).
		// Raw cursor 21 (past 'b') → expanded 12 → 12 - (11-1) = 2 (just past 'b' in "ab").
		const got = cursorAfterExpandedEdit(21, 5, 20, 1, 11, 0, spans, EXP);
		assert.equal(got, 2);
		const nextExpanded = EXPANDED.slice(0, 1) + EXPANDED.slice(11);
		assert.equal(nextExpanded.slice(0, got), "ab");
	});
	test("insertion-inside-marker cursor keeps relative position", () => {
		assert.equal(cursorAfterExpandedEdit(5, 5, 5, 5, 5, 3, spans, EXP), 5 + 3);
	});
});

describe("VimEditor expanded-paste edits (real editor, real undo stack)", () => {
	test("dw through a marker: one undo step, no dead no-op step", () => {
		const ed = makeEditor();
		seedPaste(ed, RAW, 1, "0123456789");
		ed.state.cursorCol = 4; // inside the marker
		ed.handleInput("d");
		ed.handleInput("w");
		// dw swallows the whole expanded marker but keeps the 'a' before it.
		assert.equal(ed.getText(), "ab");
		assert.equal(ed.undoStack.length, 1, "setText must push exactly one snapshot");
		ed.handleInput("u");
		assert.equal(ed.getText(), RAW, "one undo restores the pre-edit marker text");
		assert.equal(ed.pastes.get(1), "0123456789", "undo restores the paste map");
		assert.equal(ed.undoStack.length, 0);
		ed.handleInput("u"); // no-op: must not change anything
		assert.equal(ed.getText(), RAW);
		assert.equal(ed.pastes.get(1), "0123456789");
	});

	test("insertion inside a marker preserves the rest of the pasted content", () => {
		// Drive replace() directly (the normal/visual operator path): insert-
		// mode typing goes to the base Editor, which inserts literally and
		// would corrupt a marker — the expanded path exists for operators.
		const ed = makeEditor();
		seedPaste(ed, RAW, 1, "0123456789");
		ed.state.cursorCol = 4; // inside the marker; raw 4 maps to expanded 4
		(ed as any).replace(4, 4, "X", 4);
		assert.equal(ed.getText(), "a012X3456789b");
		assert.equal(ed.undoStack.length, 1);
		ed.handleInput("u");
		assert.equal(ed.getText(), RAW);
		assert.equal(ed.pastes.get(1), "0123456789");
	});

	test("unchanged expanded text still gets exactly one undo step (setText clears pastes)", () => {
		// Degenerate paste whose content is the marker literal itself: an edit
		// that only re-inserts that literal leaves the expanded text equal to
		// the raw text, so setText pushes no snapshot — but it still clears
		// the paste map, so the editor must push one itself.
		const MARKER = "[paste #1 10 chars]";
		const ed = makeEditor();
		seedPaste(ed, `a${MARKER}b`, 1, MARKER);
		(ed as any).replace(1, 5, MARKER, 1);
		assert.equal(ed.undoStack.length, 1, "exactly one meaningful undo step");
		ed.handleInput("u");
		assert.equal(ed.getText(), `a${MARKER}b`);
		assert.equal(ed.pastes.get(1), MARKER);
	});
});

describe("grapheme-aware vim motions (real editor: emoji, combining marks, CJK)", () => {
	function seed(text: string, col = 0): any {
		const ed = makeEditor();
		ed.setText(text);
		ed.state.cursorLine = 0;
		ed.state.cursorCol = col;
		return ed;
	}
	const keys = (ed: any, ks: string) => { for (const k of ks) ed.handleInput(k); return ed; };

	test("l/h step by grapheme, never by surrogate half", () => {
		const ed = seed("a😀b");
		keys(ed, "l"); assert.equal(ed.state.cursorCol, 1);
		keys(ed, "l"); assert.equal(ed.state.cursorCol, 3); // on 'b', past the pair
		keys(ed, "h"); assert.equal(ed.state.cursorCol, 1); // back onto the emoji
		keys(ed, "h"); assert.equal(ed.state.cursorCol, 0);
		keys(ed, "h"); assert.equal(ed.state.cursorCol, 0); // clamped at line start
	});
	test("x/X delete whole graphemes (emoji, combining, CJK)", () => {
		const ed = seed("a😀b", 1);
		keys(ed, "x"); assert.equal(ed.getText(), "ab");
		const ed2 = seed("e\u0301x");
		keys(ed2, "x"); assert.equal(ed2.getText(), "x"); // combining mark goes with 'e'
		const ed3 = seed("你好 world");
		keys(ed3, "x"); assert.equal(ed3.getText(), "好 world");
		const ed4 = seed("a😀b", 3);
		keys(ed4, "X"); assert.equal(ed4.getText(), "ab");
	});
	test("2x counts graphemes, not code units", () => {
		const ed = seed("a😀b");
		keys(ed, "2x"); assert.equal(ed.getText(), "b");
	});
	test("$ lands on the last grapheme of the line", () => {
		const ed = seed("ab😀");
		keys(ed, "$"); assert.equal(ed.state.cursorCol, 2); // start of the emoji, not its low surrogate
		keys(ed, "$"); assert.equal(ed.state.cursorCol, 2);
	});
	test("word motions are Unicode-aware (é, CJK, combining accents)", () => {
		const ed = seed("café tea");
		keys(ed, "w"); assert.equal(ed.state.cursorCol, 5);
		const ed2 = seed("e\u0301x y", 4);
		keys(ed2, "b"); assert.equal(ed2.state.cursorCol, 0); // b goes to start of éx, not mid-word
		const ed3 = seed("你好 world");
		keys(ed3, "w"); assert.equal(ed3.state.cursorCol, 3);
		const ed4 = seed("héllo monde");
		keys(ed4, "dw"); assert.equal(ed4.getText(), "monde");
		const ed5 = seed("éclair tea");
		keys(ed5, "de"); assert.equal(ed5.getText(), " tea");
	});
	test("f/t/F/T find whole graphemes, t/T step one grapheme", () => {
		const ed = seed("ab😀cd");
		keys(ed, "f"); keys(ed, "😀"); assert.equal(ed.state.cursorCol, 2);
		const ed2 = seed("ab😀cd");
		keys(ed2, "t"); keys(ed2, "😀"); assert.equal(ed2.state.cursorCol, 1);
		const ed3 = seed("ab😀cd", 5);
		keys(ed3, "T"); keys(ed3, "😀"); assert.equal(ed3.state.cursorCol, 4);
		const ed4 = seed("ab😀cd", 5);
		keys(ed4, "F"); keys(ed4, "😀"); assert.equal(ed4.state.cursorCol, 2);
	});
	test("~/r replace the whole grapheme under the cursor", () => {
		const ed = seed("aé b", 1);
		keys(ed, "~"); assert.equal(ed.getText(), "aÉ b"); assert.equal(ed.state.cursorCol, 2);
		const ed2 = seed("a😀b", 1);
		keys(ed2, "rX"); assert.equal(ed2.getText(), "aXb"); assert.equal(ed2.state.cursorCol, 1);
	});
	test("visual selection spans whole graphemes; v/x deletes them", () => {
		const ed = seed("ab😀cd");
		keys(ed, "vll"); assert.equal(ed.state.cursorCol, 2); assert.equal(ed.vimMode, "visual");
		keys(ed, "d"); assert.equal(ed.getText(), "cd");
		const ed2 = seed("héllo monde");
		keys(ed2, "viw"); assert.equal(ed2.state.cursorCol, 4); // end of 'héllo' grapheme-wise
	});
	test("paste after a grapheme inserts after the whole cluster", () => {
		const ed = seed("a😀 b");
		keys(ed, "yw"); // yank 'a😀 '
		keys(ed, "p"); assert.equal(ed.getText(), "aa😀 b");
	});
	test("j/k preserve the grapheme column across lines", () => {
		const ed = seed("ab\né😀x", 2);
		keys(ed, "j"); assert.equal(ed.state.cursorLine, 1); assert.equal(ed.state.cursorCol, 3); // on 'x'
		const ed2 = seed("ab\né😀x", 0);
		keys(ed2, "j"); assert.equal(ed2.state.cursorCol, 0); // on 'é'
	});
	test("a multi-code-unit grapheme keypress is a normal-mode key, not inserted text", () => {
		const ed = seed("ab");
		ed.handleInput("😀"); // one grapheme, 2 code units: consumed (noop), not pasted into insert
		assert.equal(ed.getText(), "ab");
		assert.equal(ed.vimMode, "normal");
		ed.handleInput("é");
		assert.equal(ed.getText(), "ab");
	});
	test("render() never writes the cursor shape; mode changes do", () => {
		const writes: string[] = [];
		const ed = new VimEditor({ requestRender() {}, terminal: { rows: 24, columns: 80, write: (s: string) => writes.push(s) } } as never, fakeTheme as never, fakeKeybindings as never);
		ed.setText("hi");
		const before = writes.length;
		ed.render(40); ed.render(40);
		assert.equal(writes.length, before, "render must be pure of terminal writes");
		ed.handleInput("i");
		assert.ok(writes.slice(before).includes("\x1b[5 q"), "insert mode applies the bar shape on the mode change");
	});
});

describe("count cap + paste bound (audit 1: no OOM/hang)", () => {
	function seed(text: string, col = 0): any {
		const ed = makeEditor();
		ed.setText(text);
		ed.state.cursorLine = 0;
		ed.state.cursorCol = col;
		return ed;
	}
	const keys = (ed: any, ks: string) => { for (const k of ks) ed.handleInput(k); return ed; };
	test("9999999p after a yank cannot allocate unbounded output", () => {
		const ed = seed("hello world");
		keys(ed, "yw"); // register = "hello " (6 chars)
		keys(ed, "9999999p");
		// count capped at 9999: body = 6*9999 = 59994 chars, well under the 1M guard
		assert.equal(ed.getText().length, 11 + 6 * 9999);
	});
	test("999999999u does not spin billions of undos", () => {
		const ed = seed("ab");
		keys(ed, "x"); // one real undo step
		const t0 = performance.now();
		keys(ed, "999999999u");
		assert.ok(performance.now() - t0 < 1000, "undo loop must be bounded");
		// setText pushed a snapshot too; repeated undo walks to the empty floor, then no-ops.
		assert.equal(ed.getText(), "");
	});
	test("paste() skips when the repeated body would exceed 1,000,000 chars", () => {
		const ed = seed("x");
		ed.register = { text: "y".repeat(200_000), linewise: false };
		keys(ed, "9999p");
		assert.equal(ed.getText(), "x", "oversize paste is dropped, prompt untouched");
	});
	test("ordinary counts still work (2x, 12d3w multiplies)", () => {
		const ed = seed("abcdef");
		keys(ed, "2x");
		assert.equal(ed.getText(), "cdef");
		const ed2 = seed("one two three four five six seven");
		keys(ed2, "2d3w"); // 2*3 = 6 words deleted
		assert.equal(ed2.getText(), "seven");
	});
});

describe("Enter with a pending command cancels it (audit 2)", () => {
	function seed(text: string): any {
		const ed = makeEditor();
		ed.setText(text);
		ed.state.cursorLine = 0;
		ed.state.cursorCol = 0;
		return ed;
	}
	test("r<Enter> keeps the text and stays in normal mode (no submit)", () => {
		const ed = seed("ab");
		ed.handleInput("r");
		ed.handleInput("\r");
		assert.equal(ed.getText(), "ab");
		assert.equal(ed.vimMode, "normal");
	});
	test("f<Enter> / operator+Enter cancel instead of submitting", () => {
		for (const pending of ["f", "t", "d"]) {
			const ed = seed("ab cd");
			ed.handleInput(pending);
			ed.handleInput("\r");
			assert.equal(ed.getText(), "ab cd", `pending ${pending}`);
			assert.equal(ed.vimMode, "normal");
		}
	});
	test("Enter with no pending command still submits via the base Editor", () => {
		const ed = seed("ab");
		let submitted: string | undefined;
		ed.onSubmit = (v: string) => { submitted = v; };
		ed.handleInput("\r");
		assert.equal(submitted, "ab");
	});
});

describe("graphemeSpans memoization (audit 4)", () => {
	test("repeated motions over unchanged text stay correct (cache is read-only)", () => {
		const ed = makeEditor();
		ed.setText("héllo monde");
		ed.state.cursorLine = 0;
		ed.state.cursorCol = 0;
		for (const k of "wwbb") ed.handleInput(k);
		assert.equal(ed.state.cursorCol, 0);
		ed.handleInput("w");
		ed.handleInput("b");
		assert.equal(ed.state.cursorCol, 0);
		// findChar copies spans before annotating: cache must not be corrupted
		ed.handleInput("f"); ed.handleInput("o");
		assert.equal(ed.state.cursorCol, 4);
		ed.handleInput("w"); // still correct after a findChar on the same text
		assert.equal(ed.state.cursorCol, 6);
	});
});

describe("vim mode fail-safe (real editor)", () => {
	test("this Pi's editor has every private member vim mode needs", () => {
		const ed = makeEditor();
		assert.equal(ed.vimDisabledReason, undefined);
		assert.equal(ed.vimMode, "normal");
	});

	test("a Pi whose editor lacks a member is detected, and a disabled editor types like Pi's own", () => {
		assert.deepEqual(
			vimInternalsMissing({} as never).sort(),
			["exitHistoryBrowsing", "getVisualLayout", "paddingX", "pastes", "pushUndoSnapshot", "renderedVisibleLineCount", "scrollOffset", "setCursorCol", "state", "undo"],
		);
		const ed = makeEditor();
		ed.disableVim("test");
		assert.equal(ed.vimMode, "insert");
		ed.handleInput("x");
		assert.equal(ed.getText(), "x");
	});

	test("an error inside a vim command turns vim mode off instead of escaping", () => {
		const ed = makeEditor();
		const reasons: string[] = [];
		ed.onVimDisabled = (reason: string) => reasons.push(reason);
		ed.normal = () => {
			throw new Error("boom");
		};
		assert.doesNotThrow(() => ed.handleInput("w"));
		assert.deepEqual(reasons, ["boom"]);
		ed.handleInput("a");
		assert.equal(ed.getText(), "a");
	});
});
