// Renderer tests for tools/*.ts, importing the REAL production modules.
// The tool renderers import Pi packages, which are not resolvable from this
// folder under plain `node --test` (no node_modules here, and Pi's exports
// map is consumed by Pi's loader), so register a resolve hook redirecting
// the bare specifiers to the current installed Pi release's dist, then live-import.
// Run: node --test extensions/omp/tools/tools.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";

const release = readFileSync(new URL("../../../install/current-version", import.meta.url), "utf8").trim();
const dist = (pkg: string) => new URL(`../../../install/releases/${release}/node_modules/@earendil-works/${pkg}/dist/index.js`, import.meta.url).href;
const entries: Record<string, string> = {
	"@earendil-works/pi-coding-agent": dist("pi-coding-agent"),
	"@earendil-works/pi-tui": dist("pi-tui"),
};
registerHooks({
	resolve: (specifier, context, next) => (entries[specifier] ? { url: entries[specifier], shortCircuit: true } : next(specifier, context)),
});

const { registerToolRenderers } = await import("./index.ts");
const { Text, stripTerminalSequences } = await import("@earendil-works/pi-tui");
// read's expanded view runs Pi's highlightCode, which reads the global
// theme; initialize a real one (no watcher) so it works under node --test.
const { initTheme } = await import("@earendil-works/pi-coding-agent");
initTheme(undefined, false);

// Identity theme: fg/bg/bold are no-ops, so rendered text is plain/plain.
// (Pi's own theme needs TTY/capability init; the renderers under test only
// call theme.fg/theme.bold, which this covers faithfully.)
const theme: any = { fg: (_token: string, s: string) => s, bold: (s: string) => s, bg: (_token: string, s: string) => s };

const plain = (s: string) => stripTerminalSequences(s);

function boot(next?: () => any) {
	const resolvers: Array<(name: string, nxt: () => any) => any> = [];
	const pi: any = { registerToolRenderer: (fn: any) => resolvers.push(fn) };
	registerToolRenderers(pi);
	const resolve = (name: string) => {
		for (const fn of resolvers) {
			const r = fn(name, next ?? (() => undefined));
			if (r) return r;
		}
		return undefined;
	};
	return { resolve };
}

function ctx(over: Record<string, unknown> = {}): any {
	return {
		args: {},
		state: {},
		lastComponent: undefined,
		durationMs: 300,
		isError: false,
		isPartial: false,
		expanded: false,
		outputPad: 1,
		cwd: "/tmp",
		toolCallId: "t1",
		executionStarted: true,
		argsComplete: true,
		showImages: true,
		invalidate() {},
		keyText: (k: string) => k,
		keyHint: (_k: string, d: string) => d,
		...over,
	};
}

const result = (text: string, extra: Record<string, unknown> = {}): any => ({ content: [{ type: "text", text }], isError: false, ...extra });
const linesOf = (comp: any, width = 80): string[] => (comp?.render ? comp.render(width).map((l: string) => plain(l).trimEnd()) : []);

// ── resolver wiring ───────────────────────────────────────────────────
describe("registerToolRenderers resolver (real tools/index.ts)", () => {
	test("known tools get self-shell renderers; unknown tools fall through to next()", () => {
		const { resolve } = boot();
		for (const name of ["read", "bash", "ls", "find", "grep"]) {
			const r = resolve(name);
			assert.equal(r.renderShell, "self", name);
			assert.equal(typeof r.renderCall, "function", name);
			assert.equal(typeof r.renderResult, "function", name);
		}
		for (const name of ["edit", "write"]) {
			const r = resolve(name);
			assert.equal(typeof r.renderCall, "function", name);
			assert.equal(typeof r.renderResult, "function", name);
		}
		let nextCalled = false;
		const r = boot(() => { nextCalled = true; return { marker: true }; }).resolve("web_search");
		assert.equal(nextCalled, true);
		assert.deepEqual(r, { marker: true });
	});
});

// ── outputPad ─────────────────────────────────────────────────────────
describe("outputPad honored by self-shell renderers (docs/extensions.md)", () => {
	test("call line is padded when outputPad=1, flush when 0, and updates on reuse", () => {
		const { resolve } = boot();
		const r = resolve("bash");
		const c1 = ctx({ args: { command: "ls" }, outputPad: 1 });
		const comp = r.renderCall({ command: "ls" }, theme, c1);
		assert.equal(comp.paddingX, 1);
		assert.ok(comp.render(40)[0]!.startsWith(" "));
		// reuse with a different pad
		const c0 = ctx({ args: { command: "ls" }, outputPad: 0, lastComponent: comp, state: c1.state });
		const comp0 = r.renderCall({ command: "ls" }, theme, c0);
		assert.equal(comp0, comp);
		assert.equal(comp0.paddingX, 0);
		assert.ok(!comp0.render(40)[0]!.startsWith(" "));
	});
	test("result body carries outputPad (bash expanded, read expanded)", () => {
		const { resolve } = boot();
		const rb = resolve("bash");
		const c = ctx({ args: { command: "echo hi" }, state: {}, outputPad: 1 });
		rb.renderCall({ command: "echo hi" }, theme, c);
		const body = rb.renderResult(result("hi\n"), { expanded: true, isPartial: false }, theme, { ...c, expanded: true });
		assert.equal(body.paddingX, 1);
		assert.ok(body.render(40)[2]!.startsWith(" ")); // rule line padded
	});
	test("edit/write fallback pads with outputPad when next() has no renderer", () => {
		const { resolve } = boot(() => undefined);
		const ew = resolve("write");
		const c = ctx({ args: { file_path: "/tmp/w.ts", content: "a\nb" }, outputPad: 1 });
		const comp = ew.renderCall({ file_path: "/tmp/w.ts", content: "a\nb" }, theme, c);
		assert.equal(comp.paddingX, 1);
		const body = ew.renderResult(result("ok"), { expanded: false, isPartial: false }, theme, { ...c, lastComponent: undefined });
		assert.equal(body.paddingX, 1);
	});
});

// ── file_path alias ───────────────────────────────────────────────────
describe("file_path alias alongside path (read, edit, write)", () => {
	test("read call + collapsed result use file_path", () => {
		const { resolve } = boot();
		const r = resolve("read");
		const c = ctx({ args: { file_path: "/tmp/alias.ts" } });
		const comp = r.renderCall({ file_path: "/tmp/alias.ts" }, theme, c);
		assert.match(plain(comp.text), /alias\.ts/);
		const body = r.renderResult(result("l1\nl2"), { expanded: false, isPartial: false }, theme, { ...c, state: c.state });
		assert.match(plain((c.state.callComponent as any).text), /✓ read .*alias\.ts/);
		assert.equal(plain(body.text), "");
	});
	test("read expanded header uses file_path", () => {
		const { resolve } = boot();
		const r = resolve("read");
		const c = ctx({ args: { file_path: "/tmp/alias.ts" }, expanded: true });
		r.renderCall({ file_path: "/tmp/alias.ts" }, theme, c);
		const body = r.renderResult(result("one\ntwo"), { expanded: true, isPartial: false }, theme, { ...c, expanded: true });
		const text = linesOf(body).join("\n");
		// expanded: header (with file_path) moved to the call component
		assert.match(plain(c.state.callComponent.text), /alias\.ts/);
		assert.match(plain(c.state.callComponent.text), /read/);
		assert.match(text, /one/);
	});
	test("path still wins and works", () => {
		const { resolve } = boot();
		const r = resolve("read");
		const c = ctx({ args: { path: "/tmp/plain.ts" } });
		const comp = r.renderCall({ path: "/tmp/plain.ts" }, theme, c);
		assert.match(plain(comp.text), /plain\.ts/);
	});
	test("edit/write fallback call lines use file_path", () => {
		const { resolve } = boot(() => undefined);
		for (const name of ["edit", "write"]) {
			const ew = resolve(name);
			const c = ctx({ args: { file_path: "/tmp/alias2.ts", content: "x\ny" } });
			const comp = ew.renderCall({ file_path: "/tmp/alias2.ts", content: "x\ny" }, theme, c);
			assert.match(plain(comp.text), new RegExp(`${name} .*alias2\\.ts`), name);
		}
	});
});

// ── tabs ──────────────────────────────────────────────────────────────
describe("tabs expanded to 3 spaces in tool display text", () => {
	test("bash expanded body has no raw tab", () => {
		const { resolve } = boot();
		const r = resolve("bash");
		const c = ctx({ args: { command: "printf 'a\\tb'" } });
		r.renderCall({ command: "printf 'a\\tb'" }, theme, c);
		const body = r.renderResult(result("a\tb\nc\td"), { expanded: true, isPartial: false }, theme, { ...c, expanded: true });
		const text = plain(body.text);
		assert.ok(!text.includes("\t"), JSON.stringify(text));
		assert.match(text, /a {3}b/);
		assert.match(text, /c {3}d/);
	});
	test("read expanded gutter body has no raw tab", () => {
		const { resolve } = boot();
		const r = resolve("read");
		const c = ctx({ args: { path: "/tmp/t.ts" }, expanded: true });
		r.renderCall({ path: "/tmp/t.ts" }, theme, c);
		const body = r.renderResult(result("a\tb"), { expanded: true, isPartial: false }, theme, { ...c, expanded: true });
		const text = linesOf(body).join("\n");
		assert.ok(!text.includes("\t"), JSON.stringify(text));
		assert.match(text, /a {3}b/);
	});
	test("grep expanded match line has no raw tab", () => {
		const { resolve } = boot();
		const r = resolve("grep");
		const c = ctx({ args: { pattern: "needle" }, expanded: true });
		r.renderCall({ pattern: "needle" }, theme, c);
		const body = r.renderResult(result("a.ts:1: x\tneedle y"), { expanded: true, isPartial: false }, theme, { ...c, expanded: true });
		const text = linesOf(body).join("\n");
		assert.ok(!text.includes("\t"), JSON.stringify(text));
		assert.match(text, /x {3}needle/);
	});
});

// ── bash ──────────────────────────────────────────────────────────────
describe("bash rendering (real renderer)", () => {
	function setup(args = { command: "echo hi" }) {
		const { resolve } = boot();
		const r = resolve("bash");
		const c = ctx({ args });
		r.renderCall(args, theme, c);
		return { r, c };
	}
	test("collapsed success rewrites call line, hides body", () => {
		const { r, c } = setup();
		const body = r.renderResult(result("hi\n"), { expanded: false, isPartial: false }, theme, { ...c });
		assert.match(plain(c.state.callComponent.text), /✓ bash echo hi/);
		assert.match(plain(c.state.callComponent.text), /exit 0/);
		assert.equal(plain(body.text), "");
	});
	test("expanded shows exit line, rule, body, rule", () => {
		const { r, c } = setup();
		const body = r.renderResult(result("hello"), { expanded: true, isPartial: false }, theme, { ...c, expanded: true });
		const text = linesOf(body).join("\n");
		// expanded: header moved to the call component, body starts at exit line
		assert.match(plain(c.state.callComponent.text), /bash echo hi/);
		assert.match(text, /exit 0/);
		assert.match(text, /hello/);
		assert.ok((text.match(/─/g) ?? []).length >= 2);
	});
	test("nonzero exit is an error", () => {
		const { r, c } = setup();
		const body = r.renderResult(result("boom\n\nCommand exited with code 3", { isError: true }), { expanded: false, isPartial: false }, theme, { ...c, isError: true });
		assert.match(plain(c.state.callComponent.text), /✗ bash/);
		assert.match(plain(c.state.callComponent.text), /exit 3/);
		assert.equal(plain(body.text), "");
	});
	test("partial (running) collapsed result keeps the neutral mark, not red ✗", () => {
		const { r, c } = setup();
		const body = r.renderResult(result("still going"), { expanded: false, isPartial: true }, theme, { ...c, isPartial: true });
		const line = plain(c.state.callComponent.text);
		assert.match(line, /· bash echo hi/);
		assert.ok(!line.includes("✗"), line);
		assert.equal(plain(body.text), "");
	});
	test("expanded body never carries raw escapes/control chars (single sanitize still strips)", () => {
		// parse.ts sanitizeDisplayText strips CSI (any final), OSC, DCS/APC and
		// control chars; the dropped second pass (bash.ts) was pure duplication.
		// Expanded renders must still be escape-free even for hostile output.
		const { r, c } = setup();
		const dirty = "\x1b[31mred\x1b[0m \x1b]8;;https://evil\x07link\x1b]8;;\x07 \x1bPz$qd\x1b\\dcs \x00ctl";
		const body = r.renderResult(result(dirty), { expanded: true, isPartial: false }, theme, { ...c, expanded: true });
		const text = linesOf(body).join("\n");
		assert.ok(!text.includes("\x1b"), "no ESC reaches the expanded body");
		assert.ok(!text.includes("\x00"), "no control chars reach the expanded body");
		assert.match(text, /red link dcs ctl/);
	});
	test("collapsed dirty output still summarises exit + count without rendering it", () => {
		const { r, c } = setup();
		const dirty = "\x1b[31mred\x1b[0m\nsecond\n\nCommand exited with code 3";
		const body = r.renderResult(result(dirty, { isError: true }), { expanded: false, isPartial: false }, theme, { ...c, isError: true });
		assert.equal(plain(body.text), "", "collapsed body stays empty (raw text never rendered)");
		const line = plain(c.state.callComponent.text);
		assert.match(line, /exit 3/);
		assert.match(line, /2 lines/);
		assert.ok(!line.includes("\x1b[31m"), "no raw escape in the call line either");
	});
	test("partial result renders running body when expanded", () => {
		const { r, c } = setup();
		const body = r.renderResult(result("still going"), { expanded: true, isPartial: true }, theme, { ...c, expanded: true, isPartial: true });
		assert.match(linesOf(body).join("\n"), /running/);
		assert.match(plain(body.text), /still going/);
	});
});

// ── read ──────────────────────────────────────────────────────────────
describe("read rendering (real renderer)", () => {
	test("collapsed shows line count; expanded shows numbered gutter", () => {
		const { resolve } = boot();
		const r = resolve("read");
		const c = ctx({ args: { path: "/tmp/x.ts" } });
		r.renderCall({ path: "/tmp/x.ts" }, theme, c);
		const body = r.renderResult(result("alpha\nbeta\ngamma"), { expanded: false, isPartial: false }, theme, { ...c });
		assert.match(plain(c.state.callComponent.text), /✓ read .*x\.ts/);
		assert.match(plain(c.state.callComponent.text), /3 lines/);
		assert.equal(plain(body.text), "");
		const c2 = ctx({ args: { path: "/tmp/x.ts" }, expanded: true, state: {} });
		r.renderCall({ path: "/tmp/x.ts" }, theme, c2);
		const body2 = r.renderResult(result("alpha\nbeta"), { expanded: true, isPartial: false }, theme, { ...c2, expanded: true });
		const text = linesOf(body2).join("\n");
		assert.match(text, /alpha/);
		assert.match(text, /beta/);
		assert.match(text, /│/);
	});
	test("error result marks the call line ✗", () => {
		const { resolve } = boot();
		const r = resolve("read");
		const c = ctx({ args: { path: "/tmp/nope.ts" } });
		r.renderCall({ path: "/tmp/nope.ts" }, theme, c);
		r.renderResult(result("ENOENT", { isError: true }), { expanded: false, isPartial: false }, theme, { ...c, isError: true });
		assert.match(plain(c.state.callComponent.text), /✗ read/);
		assert.match(plain(c.state.callComponent.text), /error/);
	});
	test("image result delegates to next() renderer", () => {
		const sentinel = new Text("from-next", 0, 0);
		const { resolve } = boot(() => ({ renderResult: () => sentinel }));
		const r = resolve("read");
		const c = ctx({ args: { path: "/tmp/pic.png" } });
		r.renderCall({ path: "/tmp/pic.png" }, theme, c);
		const imgResult: any = { content: [{ type: "image", data: "AAAA", mimeType: "image/png" }], isError: false };
		const body = r.renderResult(imgResult, { expanded: false, isPartial: false }, theme, { ...c });
		assert.equal(body, sentinel);
	});
	test("image result without a next renderer falls back to text path (no throw)", () => {
		const { resolve } = boot(() => undefined);
		const r = resolve("read");
		const c = ctx({ args: { path: "/tmp/pic.png" } });
		r.renderCall({ path: "/tmp/pic.png" }, theme, c);
		const imgResult: any = { content: [{ type: "image", data: "AAAA", mimeType: "image/png" }], isError: false };
		assert.doesNotThrow(() => r.renderResult(imgResult, { expanded: false, isPartial: false }, theme, { ...c }));
	});
});

// ── ls / find / grep ──────────────────────────────────────────────────
describe("ls rendering (real renderer)", () => {
	test("collapsed counts entries; expanded trees them", () => {
		const { resolve } = boot();
		const r = resolve("ls");
		const c = ctx({ args: { path: "/tmp" } });
		r.renderCall({ path: "/tmp" }, theme, c);
		r.renderResult(result("a/\nb.ts\n"), { expanded: false, isPartial: false }, theme, { ...c });
		assert.match(plain(c.state.callComponent.text), /✓ ls/);
		assert.match(plain(c.state.callComponent.text), /2 entries/);
		const c2 = ctx({ args: { path: "/tmp" }, expanded: true, state: {} });
		r.renderCall({ path: "/tmp" }, theme, c2);
		const body = r.renderResult(result("a/\nb.ts\n"), { expanded: true, isPartial: false }, theme, { ...c2, expanded: true });
		const text = linesOf(body).join("\n");
		assert.match(plain(c2.state.callComponent.text), /ls/);
		assert.match(text, /a/);
		assert.match(text, /├──|└──/);
	});
	test("empty directory", () => {
		const { resolve } = boot();
		const r = resolve("ls");
		const c = ctx({ args: { path: "/tmp/empty" } });
		r.renderCall({ path: "/tmp/empty" }, theme, c);
		r.renderResult(result("(empty directory)"), { expanded: false, isPartial: false }, theme, { ...c });
		assert.match(plain(c.state.callComponent.text), /empty/);
	});
});

describe("find rendering (real renderer)", () => {
	test("collapsed counts files; expanded groups by directory", () => {
		const { resolve } = boot();
		const r = resolve("find");
		const c = ctx({ args: { pattern: "*.ts" } });
		r.renderCall({ pattern: "*.ts" }, theme, c);
		r.renderResult(result("src/a.ts\nsrc/b.ts\nroot.ts\n"), { expanded: false, isPartial: false }, theme, { ...c });
		assert.match(plain(c.state.callComponent.text), /✓ find/);
		assert.match(plain(c.state.callComponent.text), /3 files/);
		const c2 = ctx({ args: { pattern: "*.ts" }, expanded: true, state: {} });
		r.renderCall({ pattern: "*.ts" }, theme, c2);
		const body = r.renderResult(result("src/a.ts\nsrc/b.ts\n"), { expanded: true, isPartial: false }, theme, { ...c2, expanded: true });
		const text = linesOf(body).join("\n");
		assert.match(text, /src/);
		assert.match(text, /a\.ts/);
	});
});

describe("grep rendering (real renderer)", () => {
	test("collapsed counts matches; expanded shows groups", () => {
		const { resolve } = boot();
		const r = resolve("grep");
		const c = ctx({ args: { pattern: "needle" } });
		r.renderCall({ pattern: "needle" }, theme, c);
		r.renderResult(result("a.ts:1: needle here\nb.ts:2: needle too\n"), { expanded: false, isPartial: false }, theme, { ...c });
		assert.match(plain(c.state.callComponent.text), /✓ grep/);
		assert.match(plain(c.state.callComponent.text), /2 matches/);
		const c2 = ctx({ args: { pattern: "needle" }, expanded: true, state: {} });
		r.renderCall({ pattern: "needle" }, theme, c2);
		const body = r.renderResult(result("a.ts:1: needle here\n"), { expanded: true, isPartial: false }, theme, { ...c2, expanded: true });
		const text = linesOf(body).join("\n");
		assert.match(text, /a\.ts/);
		assert.match(text, /needle/);
	});
	test("no matches", () => {
		const { resolve } = boot();
		const r = resolve("grep");
		const c = ctx({ args: { pattern: "zzz" } });
		r.renderCall({ pattern: "zzz" }, theme, c);
		r.renderResult(result("No matches found"), { expanded: false, isPartial: false }, theme, { ...c });
		assert.match(plain(c.state.callComponent.text), /no matches/);
	});
	test("error shape falls back without throwing", () => {
		const { resolve } = boot();
		const r = resolve("grep");
		const c = ctx({ args: { pattern: "x" }, isError: true });
		r.renderCall({ pattern: "x" }, theme, c);
		assert.doesNotThrow(() => r.renderResult(result("ripgrep failed", { isError: true }), { expanded: true, isPartial: false }, theme, { ...c, isError: true, expanded: true }));
	});
});

// ── edit / write ──────────────────────────────────────────────────────
describe("edit/write rendering (real renderer, next() fallback)", () => {
	test("write fallback call shows +N lines from content", () => {
		const { resolve } = boot(() => undefined);
		const ew = resolve("write");
		const c = ctx({ args: { path: "/tmp/w.ts", content: "l1\nl2\nl3\n" } });
		const comp = ew.renderCall({ path: "/tmp/w.ts", content: "l1\nl2\nl3\n" }, theme, c);
		assert.match(plain(comp.text), /write .*w\.ts/);
		assert.match(plain(comp.text), /\+3/);
		const body = ew.renderResult(result("ok"), { expanded: false, isPartial: false }, theme, { ...c });
		assert.equal(body.paddingX, 1);
	});
	test("edit fallback collapsed result updates call line with diff counts", () => {
		const { resolve } = boot(() => undefined);
		const ew = resolve("edit");
		const c = ctx({ args: { path: "/tmp/e.ts" } });
		ew.renderCall({ path: "/tmp/e.ts" }, theme, c);
		const res = result("patched", { details: { diff: "--- a\n+++ b\n-old\n+new\n+new2\n" } });
		const body = ew.renderResult(res, { expanded: false, isPartial: false }, theme, { ...c });
		assert.match(plain(c.state.callComponent.text), /✓ edit .*e\.ts/);
		assert.match(plain(c.state.callComponent.text), /\+2 -1/);
		// fallback body shows the diff text itself
		assert.match(plain(body.text), /\+new/);
	});
	test("edit result is sanitised (tabs expanded in fallback body)", () => {
		const { resolve } = boot(() => undefined);
		const ew = resolve("edit");
		const c = ctx({ args: { path: "/tmp/e.ts" } });
		ew.renderCall({ path: "/tmp/e.ts" }, theme, c);
		const res = result("patched", { details: { diff: "--- a\n+++ b\n-a\tb\n+c\td\n" } });
		const body = ew.renderResult(res, { expanded: false, isPartial: false }, theme, { ...c });
		assert.ok(!plain(body.text).includes("\t"));
	});
});
