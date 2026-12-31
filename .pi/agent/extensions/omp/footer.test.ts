// Regression tests for footer.ts, importing the REAL production module.
// footer.ts imports Pi packages, which are not resolvable from this folder
// under plain `node --test` (no node_modules here, and Pi's exports map is
// consumed by Pi's loader), so register a resolve hook redirecting the bare
// specifiers to the current installed Pi release's dist, then live-import footer.ts.
// Run: node --test extensions/omp/footer.test.ts
import assert from "node:assert/strict";
import { describe, mock, test } from "node:test";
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

const footer = await import("./footer.ts");
const { forwardAutocompleteY } = footer;

// The real stripTerminalSequences from pi-tui (via the same dist the hook
// resolves), so ANSI handling is exercised against production code.
const { stripTerminalSequences } = await import(tuiEntry);
const strip = (s: string) => stripTerminalSequences(s);

// ── real extension wiring: lens factory guard, prompt suppression, mouse ──
function bootFooter(sessionManager: any = { getBranch: () => [], getEntries: () => [], getSessionId: () => "s", getLeafId: () => null }, contextUsage?: () => unknown) {
	const handlers: Record<string, (e: unknown, ctx: unknown) => void> = {};
	const pi = {
		on: (event: string, handler: (e: unknown, ctx: unknown) => void) => {
			handlers[event] = handler;
		},
		exec: async () => ({ code: 1, stdout: "" }),
		getThinkingLevel: () => "off",
		getSessionName: () => "",
	};
	(footer.default)(pi as never);
	const passCalls: Array<[string, unknown, unknown]> = [];
	let editorFactory: unknown;
	let footerFactory: unknown;
	const ui = {
		theme: {},
		setWidget: (key: string, content: unknown, options: unknown) => {
			passCalls.push([key, content, options]);
		},
		setEditorComponent: (factory: unknown) => {
			editorFactory = factory;
		},
		setFooter: (factory: unknown) => {
			footerFactory = factory;
		},
	};
	const ctx = {
		hasUI: true,
		mode: "tui",
		ui,
		cwd: "/tmp",
		model: { name: "Test" },
		getContextUsage: contextUsage ?? (() => null),
		sessionManager,
	};
	handlers.session_start!({}, ctx);
	return {
		ui,
		passCalls,
		handlers,
		editorFactory: editorFactory as (tui: unknown, theme: unknown, kb: unknown) => any,
		footerFactory: footerFactory as (tui: unknown, theme: unknown, data: unknown) => any,
	};
}

const fakeTui = () => ({ requestRender() {}, terminal: { rows: 24, columns: 80, write() {} } });
const fakeTheme = { borderColor: (s: string) => s };
const fakeKeybindings = { matches: () => false, getKeys: () => ["escape"] };

function doesNotMatchNoBar(row: string): void {
	// helper: the composer status row is present and holds no lens text
	assert.ok(row.length > 0);
	assert.ok(!/widget boom/.test(row));
}

function mouseEditor(text: string) {
	const { editorFactory } = bootFooter();
	const ed = editorFactory(fakeTui(), fakeTheme, fakeKeybindings);
	ed.setText(text);
	ed.render(40);
	return ed;
}

describe("lens widget factory (real footer.ts wiring)", () => {
	test("a throwing lens factory falls back cleanly instead of throwing through the caller", () => {
		const { ui, passCalls } = bootFooter();
		assert.doesNotThrow(() => {
			ui.setWidget("pi-lens", () => {
				throw new Error("lens boom");
			}, undefined);
		});
		// still passes through as "no widget" so Pi's own registry stays sane
		assert.deepEqual(passCalls.map((c) => c[0]), ["pi-lens"]);
		assert.equal(passCalls[0]![1], undefined);
	});
	test("a healthy lens factory is captured and the widget key is consumed", () => {
		const { ui, passCalls } = bootFooter();
		ui.setWidget("pi-lens", () => ({ render: () => ["lens-line"] }), undefined);
		assert.deepEqual(passCalls.map((c) => c[0]), ["pi-lens"]);
		assert.equal(passCalls[0]![1], undefined);
	});
	test("a throwing lens widget render is guarded: composer render survives", () => {
		const { ui, editorFactory } = bootFooter();
		ui.setWidget("pi-lens", () => ({ render: () => { throw new Error("widget boom"); } }), undefined);
		const ed = editorFactory(fakeTui(), fakeTheme, fakeKeybindings);
		ed.setText("hello");
		assert.doesNotThrow(() => ed.render(80));
		const row = strip(ed.render(80).at(-1) ?? "");
		doesNotMatchNoBar(row); // status row renders without the lens segment
	});
	test("footer extension statuses strip OSC/APC sequences, not just SGR", () => {
		const dirty = "\x1b]8;;https://evil\x07link\x1b]8;;\x07 \x1b]52;c;AAAA\x07done";
		const { footerFactory } = bootFooter();
		const data = {
			getExtensionStatuses: () => new Map([["other-ext", dirty]]),
			onBranchChange: () => () => {},
			getGitBranch: () => null,
		};
		const out = footerFactory(fakeTui(), fakeTheme, data).render(80).join("\n");
		assert.ok(!out.includes("\x1b]"), "no OSC sequence survives");
		assert.ok(!out.includes("\x07"), "no BEL survives");
		assert.equal(strip(out).trim(), "link done");
	});
});

describe("prompt-subagent-progress suppression (real footer.ts wiring)", () => {
	test("the progress widget factory is never invoked; the key passes through as undefined", () => {
		const { ui, passCalls } = bootFooter();
		let called = false;
		ui.setWidget("prompt-subagent-progress", () => {
			called = true;
			return { render: () => [] };
		}, undefined);
		assert.equal(called, false);
		assert.deepEqual(passCalls.map((c) => c[0]), ["prompt-subagent-progress"]);
		assert.equal(passCalls[0]![1], undefined);
	});
	test("unrelated widget keys pass their content through untouched", () => {
		const { ui, passCalls } = bootFooter();
		const content = { render: () => ["x"] };
		ui.setWidget("some-other-widget", content, undefined);
		assert.equal(passCalls[0]![0], "some-other-widget");
		assert.equal(passCalls[0]![1], content);
	});
});

describe("sessionCost counts the whole session (B1)", () => {
	const usage = (id: string, total: number) => ({ type: "message", id, message: { role: "assistant", usage: { cost: { total } } } });
	function costEditor(sessionManager: any) {
		const { editorFactory } = bootFooter(sessionManager);
		const ed = editorFactory(fakeTui(), fakeTheme, fakeKeybindings);
		ed.setText("hi");
		return ed;
	}
	const costOf = (ed: any) => {
		const row = strip(ed.render(120).at(-1) ?? "");
		return row.match(/\$[\d.]+/)?.[0];
	};
	test("abandoned-branch entries (in getEntries only) are counted", () => {
		const a = usage("a", 0.5);
		const ed = costEditor({ getBranch: () => [a], getEntries: () => [a, usage("abandoned", 9)], getSessionId: () => "s", getLeafId: () => "a" });
		assert.equal(costOf(ed), "$9.50");
	});
	test("switching sessions resets the cache", () => {
		let entries: any[] = [usage("a", 0.5)];
		let sessionId = "s1";
		const ed = costEditor({ getBranch: () => entries, getEntries: () => entries, getSessionId: () => sessionId, getLeafId: () => entries.at(-1)?.id ?? null });
		assert.equal(costOf(ed), "$0.500");
		entries = [usage("b", 1), usage("c", 2)];
		sessionId = "s2"; // new session: recount from scratch, not summed on top
		assert.equal(costOf(ed), "$3.00");
	});
	test("a shrinking entry count resets the cache", () => {
		let entries: any[] = [usage("a", 0.5), usage("b", 1)];
		const ed = costEditor({ getBranch: () => entries, getEntries: () => entries, getSessionId: () => "s", getLeafId: () => entries.at(-1)?.id ?? null });
		assert.equal(costOf(ed), "$1.50");
		entries = [usage("c", 2)];
		assert.equal(costOf(ed), "$2.00");
	});
	test("an unchanged leaf skips getEntries() on later frames", () => {
		const entries = [usage("a", 0.5)];
		let reads = 0;
		const ed = costEditor({ getBranch: () => entries, getEntries: () => (reads++, entries), getSessionId: () => "s", getLeafId: () => "a" });
		costOf(ed);
		const after = reads;
		costOf(ed);
		costOf(ed);
		assert.equal(reads, after);
		assert.equal(costOf(ed), "$0.500");
	});
});

describe("context usage is cached per frame (keyed on session/leaf/entries/model)", () => {
	test("getContextUsage is not called again until a new entry appears", () => {
		let calls = 0;
		let entries: any[] = [];
		const sessionManager = {
			getBranch: () => entries,
			getEntries: () => entries,
			getSessionId: () => "s",
			getLeafId: () => entries.at(-1)?.id ?? null,
		};
		const { editorFactory } = bootFooter(sessionManager, () => {
			calls++;
			return { tokens: 10, contextWindow: 100, percent: 10 };
		});
		const ed = editorFactory(fakeTui(), fakeTheme, fakeKeybindings);
		ed.setText("hi");
		ed.render(120);
		const afterFirst = calls;
		assert.ok(afterFirst >= 1, "first render computes context usage");
		ed.render(120);
		ed.render(120);
		assert.equal(calls, afterFirst, "unchanged session: no recompute");
		entries = [{ type: "message", id: "e1", message: { role: "user", content: "x" } }];
		ed.render(120);
		assert.equal(calls, afterFirst + 1, "new entry: recompute once");
		ed.render(120);
		assert.equal(calls, afterFirst + 1, "cached again after recompute");
	});
});

describe("lens line cache (audit 3: no per-frame lens render)", () => {
	test("lensWidget.render runs at most once per second, and refreshes on invalidation", () => {
		mock.timers.enable({ apis: ["Date"] });
		try {
			const { ui, editorFactory, handlers } = bootFooter();
			let renders = 0;
			let line = "pi-lens  ts ●2E";
			ui.setWidget("pi-lens", (_tui: never, _theme: never) => ({
				render: () => { renders++; return [line]; },
		}), undefined);
			const ed = editorFactory(fakeTui(), fakeTheme, fakeKeybindings);
			ed.setText("hi");
			const row = () => strip(ed.render(160).at(-1) ?? "");
			assert.match(row(), /2E/);
			const afterFirst = renders;
			assert.ok(afterFirst >= 1);
			row(); row(); row();
			assert.equal(renders, afterFirst, "unchanged frames reuse the cached lens line");
			// pi-lens signals a change by calling the fake TUI requestRender; simulate via a handler that requestRenders.
			line = "pi-lens  ts ●5E";
			handlers.thinking_level_select!({}, {});
			assert.match(row(), /5E/, "invalidated cache shows the new lens line");
			assert.ok(renders > afterFirst, "exactly one re-render on invalidation");
			const afterRefresh = renders;
			row(); row();
			assert.equal(renders, afterRefresh, "cached again after refresh");
			mock.timers.tick(1100);
			row();
			assert.equal(renders, afterRefresh + 1, "1s TTL safety net re-renders once");
		} finally { mock.timers.reset(); }
	});
});

describe("leafId-undefined fallback throttles recompute (audit 7)", () => {
	const usage = (id: string, total: number) => ({ type: "message", id, message: { role: "assistant", usage: { cost: { total } } } });
	test("getEntries/getContextUsage run at most every 500ms when leafId is undefined", () => {
		mock.timers.enable({ apis: ["Date"] });
		try {
			let entryReads = 0;
			let ctxCalls = 0;
			const entries = [usage("a", 0.5)];
			const sessionManager = { getBranch: () => entries, getEntries: () => (entryReads++, entries), getSessionId: () => "s", getLeafId: () => undefined };
			const { editorFactory } = bootFooter(sessionManager, () => { ctxCalls++; return { tokens: 10, contextWindow: 100, percent: 10 }; });
			const ed = editorFactory(fakeTui(), fakeTheme, fakeKeybindings);
			ed.setText("hi");
			ed.render(160);
			const e1 = entryReads;
			const c1 = ctxCalls;
			assert.ok(e1 >= 1 && c1 >= 1, "first render computes");
			ed.render(160); ed.render(160); ed.render(160);
			assert.equal(entryReads, e1, "cost fallback: no re-walk within 500ms");
			assert.equal(ctxCalls, c1, "context fallback: no recompute within 500ms");
			mock.timers.tick(600);
			ed.render(160);
			assert.equal(entryReads, e1 + 1, "cost recomputes after 500ms");
			assert.equal(ctxCalls, c1 + 1, "context recomputes after 500ms");
		} finally { mock.timers.reset(); }
	});
});

describe("forwardAutocompleteY (exported from real footer.ts)", () => {
	test("first autocomplete row maps to base rows+2", () => {
		// rows=2, filler=0, below=0 → padding=2; first Omp autocomplete row = 2+0+0+3 = 5
		assert.equal(forwardAutocompleteY(5, 0, 0), 4); // 5-2+1 = 4 = rows(2)+2 ✓
	});
	test("with filler and below-hint", () => {
		// rows=5, filler=2, below=1 → padding=5; first autocomplete Omp row = 5+2+1+3=11 → base 7 = rows+2
		assert.equal(forwardAutocompleteY(11, 2, 1), 7);
		assert.equal(7, 5 + 2);
	});
});

describe("OmpEditor.handleMouse through the real editor (autocomplete forwarding)", () => {
	test("first autocomplete row in Omp coords lands on the first item in base coords", () => {
		// Two content rows → filler 0, no below-hint. Omp autocomplete starts
		// at row 5 (hint, 2 content, cap, status); base expects it at rows+2 = 4.
		const ed = mouseEditor("hello\nworld");
		assert.equal(ed.renderedVisibleLineCount, 2);
		let captured: any;
		ed.autocompleteState = "regular";
		ed.autocompleteList = {
			handleMouse: (ev: unknown) => {
				captured = ev;
				return { handled: true };
			},
		};
		ed.renderedAutocompleteHeight = 3;
		const res = ed.handleMouse({ type: "click", button: "left", x: 12, y: 5, width: 40 });
		assert.deepEqual(res, { handled: true, focus: true });
		// base handleMouse subtracts autocompleteStartRow (= rows+2) itself
		assert.equal(captured.y, 0);
		assert.equal(captured.x, 9); // LEAD (bar + panel padding) stripped
	});
	test("second autocomplete row lands on the second item", () => {
		const ed = mouseEditor("hello\nworld");
		let captured: any;
		ed.autocompleteState = "regular";
		ed.autocompleteList = {
			handleMouse: (ev: unknown) => {
				captured = ev;
				return { handled: true };
			},
		};
		ed.renderedAutocompleteHeight = 3;
		ed.handleMouse({ type: "click", button: "left", x: 12, y: 6, width: 40 });
		assert.equal(captured.y, 1);
	});
	test("status-row clicks focus instead of opening autocomplete", () => {
		const ed = mouseEditor("hello\nworld");
		ed.autocompleteState = "regular";
		ed.autocompleteList = {
			handleMouse: () => {
				throw new Error("must not be called");
			},
		};
		ed.renderedAutocompleteHeight = 3;
		// rows=2, filler=0, below=0 → cap y=3, status row y=4
		assert.deepEqual(ed.handleMouse({ type: "click", button: "left", x: 12, y: 4, width: 40 }), { handled: true, focus: true });
	});
	test("one content row: filler pushes autocomplete down, clicks still map correctly", () => {
		const ed = mouseEditor("one");
		assert.equal(ed.renderedVisibleLineCount, 1);
		let captured: any;
		ed.autocompleteState = "regular";
		ed.autocompleteList = {
			handleMouse: (ev: unknown) => {
				captured = ev;
				return { handled: true };
			},
		};
		ed.renderedAutocompleteHeight = 3;
		// Omp layout: hint(0), content(1), filler(2), cap(3), status(4), autocomplete(5...)
		// First autocomplete Omp row = 5; base rows+2 = 3. Captured y is base-relative.
		const res = ed.handleMouse({ type: "click", button: "left", x: 12, y: 5, width: 40 });
		assert.deepEqual(res, { handled: true, focus: true });
		assert.equal(captured.y, 0);
	});
});

describe("OmpEditor panel (opencode-style prompt)", () => {
	test("every panel row starts with the bar, then a cap row, then the status line", () => {
		const ed = mouseEditor("hello");
		const out = ed.render(40).map(strip);
		// hint row, 1 content row, 1 filler row, cap, status
		assert.ok(out.slice(0, 3).every((l: string) => l.startsWith("┃")), out.join("\n"));
		assert.ok(out[1]!.startsWith("┃  hello"));
		assert.match(out[3]!, /^╹▀+$/);
		assert.equal(out.length, 5);
	});
	test("embedded working status shows without the border's ─ runs", () => {
		const ed = mouseEditor("hi");
		ed.setWorkingStatusIndicator({ renderInBorder: () => "⋮ Working", renderSpinnerInBorder: () => "⋮" });
		const top = strip(ed.render(40)[0]!);
		// opencode's running line: the 8-cell scanner, then the interrupt hint
		assert.match(top.trimEnd(), /^┃  [■⬝]{8}  esc interrupt$/);
	});
	test("a non-default working message (retry, compaction) is kept after the scanner", () => {
		const ed = mouseEditor("hi");
		ed.setWorkingStatusIndicator({ renderInBorder: () => "⋮ Retrying (1/3) in 2s...", renderSpinnerInBorder: () => "⋮" });
		const top = strip(ed.render(60)[0]!);
		assert.match(top.trimEnd(), /^┃  [■⬝]{8}  Retrying \(1\/3\) in 2s\.\.\.$/);
	});
});

describe("tok/s times generation from the first streamed token", () => {
	function rateRig() {
		mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
		const { handlers, editorFactory } = bootFooter();
		const ed = editorFactory(fakeTui(), fakeTheme, fakeKeybindings);
		const rate = () => strip(ed.render(160).at(-1) ?? "").match(/([\d.]+) tok\/s/)?.[1];
		const delta = (type: string, delta: string) => handlers.message_update!({ assistantMessageEvent: { type, delta } }, {});
		const end = (usage: object) => handlers.message_end!({ message: { role: "assistant", usage } }, {});
		return { handlers, rate, delta, end, tick: (ms: number) => mock.timers.tick(ms) };
	}
	test("the wait before the first token is left out", (t) => {
		t.after(() => mock.timers.reset());
		const r = rateRig();
		r.handlers.turn_start!({}, {});
		r.tick(3000); // queueing and prompt processing
		r.delta("text_delta", "x");
		r.tick(2000);
		r.end({ output: 200 });
		assert.equal(r.rate(), "100.0");
	});
	test("reasoning that was not streamed is not counted", (t) => {
		t.after(() => mock.timers.reset());
		const r = rateRig();
		r.handlers.turn_start!({}, {});
		r.tick(4000);
		r.delta("text_delta", "x");
		r.tick(2000);
		r.end({ output: 300, reasoning: 100 });
		assert.equal(r.rate(), "100.0");
	});
	test("streamed reasoning is counted", (t) => {
		t.after(() => mock.timers.reset());
		const r = rateRig();
		r.handlers.turn_start!({}, {});
		r.delta("thinking_delta", "x");
		r.tick(2000);
		r.end({ output: 300, reasoning: 100 });
		assert.equal(r.rate(), "150.0");
	});
	test("a reply too short to time keeps the previous rate", (t) => {
		t.after(() => mock.timers.reset());
		const r = rateRig();
		r.handlers.turn_start!({}, {});
		r.delta("text_delta", "x");
		r.tick(1000);
		r.end({ output: 80 });
		r.handlers.turn_start!({}, {});
		r.tick(3000);
		r.delta("toolcall_delta", "x");
		r.tick(200);
		r.end({ output: 40 });
		assert.equal(r.rate(), "80.0");
	});
});
