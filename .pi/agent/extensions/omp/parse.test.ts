// Pure-parser tests: omp/tools/parse.ts and omp/bar.ts carry no Pi imports,
// so these run under plain `node --test omp/parse.test.ts` (Node 26 runs .ts).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { contextBar, formatCost, formatTokens, gradientAt } from "./bar.ts";
import {
	bashDetailNotices,
	bashDisplayNotices,
	countSummary,
	diffCounts,
	entriesText,
	filesText,
	formatSize,
	groupByDir,
	limitNotices,
	linesText,
	matchesText,
	mergeNotices,
	outputLines,
	parseBash,
	parseFindText,
	parseGrepOutput,
	parseLsText,
	parseReadText,
	patternsFor,
	sanitizeDisplayText,
	stripBashFooter,
	stripNotices,
	truncationNotice,
} from "./tools/parse.ts";

// oxlint-disable-next-line no-control-regex -- stripping ANSI from contextBar output
const stripAnsi = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "");

describe("stripNotices", () => {
	test("strips a notice after a blank line", () => {
		assert.deepEqual(stripNotices(["a.ts", "b.ts", "", "[100 matches limit reached. Use limit=200 for more]"]), {
			lines: ["a.ts", "b.ts"],
			notices: ["[100 matches limit reached. Use limit=200 for more]"],
		});
	});
	test("keeps real content starting with [ when no blank-line separator", () => {
		assert.deepEqual(stripNotices(["x", "[1, 2, 3]"]), { lines: ["x", "[1, 2, 3]"], notices: [] });
		assert.deepEqual(stripNotices(["[INFO] done"]), { lines: ["[INFO] done"], notices: [] });
		assert.deepEqual(stripNotices(["out", "[INFO] done"]), { lines: ["out", "[INFO] done"], notices: [] });
	});
	test("multiple trailing bracket lines after one blank line are all stripped", () => {
		assert.deepEqual(stripNotices(["a", "", "[one]", "[two]"]), { lines: ["a"], notices: ["[one]", "[two]"] });
	});
	test("a blank line inside real content is not a notice separator", () => {
		assert.deepEqual(stripNotices(["a", "", "b"]), { lines: ["a", "", "b"], notices: [] });
	});
});

describe("plurals", () => {
	test("1 vs n", () => {
		assert.equal(linesText(1), "1 line");
		assert.equal(linesText(3), "3 lines");
		assert.equal(entriesText(1), "1 entry");
		assert.equal(entriesText(11), "11 entries");
		assert.equal(filesText(1), "1 file");
		assert.equal(filesText(2), "2 files");
		assert.equal(matchesText(1), "1 match");
		assert.equal(matchesText(3), "3 matches");
	});
});

describe("outputLines", () => {
	test("drops trailing blank lines only", () => {
		assert.deepEqual(outputLines("a\nb\n\n\n"), ["a", "b"]);
		assert.deepEqual(outputLines(""), []); // "".split("\n") is [""], a trailing blank that drops
		assert.deepEqual(outputLines("a\n\nb"), ["a", "", "b"]);
	});
});

describe("parseBash", () => {
	const res = (text: string, extra: object = {}) => ({ content: [{ type: "text", text }], ...extra });
	test("exit 0", () => {
		const o = parseBash(res("hello\nworld", { details: { exitCode: 0 } }), false);
		assert.equal(o.exitCode, 0);
		assert.deepEqual(o.lines, ["hello", "world"]);
		assert.equal(o.isError, false);
	});
	test("nonzero exit strips the status line and its blank separator", () => {
		const o = parseBash(res("boom\n\nCommand exited with code 3"), false);
		assert.equal(o.exitCode, 3);
		assert.deepEqual(o.lines, ["boom"]);
		assert.equal(o.isError, true);
	});
	test("truncation notice stays last after a nonzero exit (only with matching details)", () => {
		const footer = "[Showing lines 1-2 of 9. Full output: /tmp/full.txt]";
		const text = `out\n\n${footer}\n\nCommand exited with code 2`;
		const details = { truncation: { truncated: true, truncatedBy: "lines", totalLines: 9, outputLines: 2 }, fullOutputPath: "/tmp/full.txt" };
		const o = parseBash(res(text, { details }), false);
		assert.equal(o.exitCode, 2);
		assert.deepEqual(o.lines, ["out"]);
		assert.deepEqual(o.notices, [footer]);
		// Without details the same text is genuine output and survives.
		const bare = parseBash(res(text), false);
		assert.deepEqual(bare.notices, []);
		assert.ok(bare.lines.includes(footer));
	});
	test("timeout and abort", () => {
		const t = parseBash(res("partial\n\nCommand timed out after 5 seconds"), false);
		assert.equal(t.exitCode, null);
		assert.equal(t.isError, true);
		assert.deepEqual(t.lines, ["partial"]);
		const a = parseBash(res("partial\n\nCommand aborted"), false);
		assert.equal(a.exitCode, null);
		assert.equal(a.isError, true);
		const term = parseBash(res("Command terminated without an exit code"), false);
		assert.equal(term.exitCode, null);
		assert.equal(term.isError, true);
		assert.deepEqual(term.lines, []);
	});
	test("partial keeps everything", () => {
		const o = parseBash(res("still running"), true);
		assert.equal(o.exitCode, null);
		assert.deepEqual(o.lines, ["still running"]);
	});
});

describe("parseGrepOutput", () => {
	test("built-in shape with context lines", () => {
		const text = [
			"Dockerfile:3: FROM node:20",
			"Dockerfile-2- FROM base",
			"src/a.ts:13: match here",
			"src/a.ts-12- prev context",
			"",
			"[100 matches limit reached. Use limit=200 for more, or refine pattern]",
		].join("\n");
		const p = parseGrepOutput(text);
		assert.ok(p);
		assert.equal(p.matchCount, 2);
		assert.equal(p.groups.length, 2);
		assert.deepEqual(p.groups[0]!.matches[0], { file: "Dockerfile", line: 3, text: "FROM node:20", isMatch: true });
		assert.equal(p.groups[0]!.matches[1]!.isMatch, false);
		assert.equal(p.groups[1]!.matches[0]!.line, 13);
		assert.equal(p.groups[1]!.matches[1]!.text, "prev context");
	});
	test("pi-fff shape with annotated header", () => {
		const text = [
			"src/a.ts  [modified in git]",
			" 12- prev context",
			" 13: match line",
			" 14- next context",
			"",
			"src/b.ts",
			" 1: another",
		].join("\n");
		const p = parseGrepOutput(text);
		assert.ok(p);
		assert.equal(p.matchCount, 2);
		assert.equal(p.groups[0]!.file, "src/a.ts");
		assert.deepEqual(p.groups[0]!.matches.map((m) => [m.line, m.isMatch]), [[12, false], [13, true], [14, false]]);
		assert.equal(p.groups[1]!.file, "src/b.ts");
	});
	test("pi-fff notes-2024-01-x.md header (digits/dashes are not line refs)", () => {
		const text = ["notes-2024-01-x.md", " 5: dated", "", "[More available. cursor=\"abc\" to continue]"].join("\n");
		const p = parseGrepOutput(text);
		assert.ok(p);
		assert.equal(p.matchCount, 1);
		assert.equal(p.groups[0]!.file, "notes-2024-01-x.md");
	});
	test("No matches", () => {
		assert.deepEqual(parseGrepOutput("No matches found"), { groups: [], matchCount: 0, notices: [] });
	});
	test("file named 'No match…' still parses as a match", () => {
		const p = parseGrepOutput("No matchmaker.ts:3: hit");
		assert.ok(p);
		assert.equal(p.matchCount, 1);
		assert.equal(p.groups[0]!.file, "No matchmaker.ts");
	});
	test("pi-fff 'No matching definitions… in the requested scope' suggestions are notices", () => {
		const text =
			"No matching definitions or other matches found in the requested scope. These filenames may be relevant; their contents are unverified:\nsrc/a.ts";
		assert.deepEqual(parseGrepOutput(text), { groups: [], matchCount: 0, notices: text.split("\n") });
	});
	test("header-only fff groups are dropped", () => {
		const p = parseGrepOutput(["some warning banner", "src/a.ts", " 1: hit"].join("\n"));
		assert.ok(p);
		assert.deepEqual(p.groups.map((g) => g.file), ["src/a.ts"]);
	});
	test("text notices are returned for the renderer to surface", () => {
		const p = parseGrepOutput(["a.ts:1: x", "", "[100 matches limit reached. Use limit=200 for more]"].join("\n"));
		assert.ok(p);
		assert.deepEqual(p.notices, ["[100 matches limit reached. Use limit=200 for more]"]);
	});
	test("notices-only output parses to null", () => {
		assert.equal(parseGrepOutput(""), null);
		assert.equal(parseGrepOutput("garbage line\nmore garbage"), null);
	});
	test("pi-fff untracked header annotation is stripped", () => {
		const p = parseGrepOutput("src/new.ts  [untracked in git]\n 1: hit");
		assert.equal(p?.groups[0]!.file, "src/new.ts");
	});
	test("pi-fff leading banner is surfaced as a notice", () => {
		const p = parseGrepOutput("[0 exact matches. Maybe you meant this?]\nsrc/a.ts\n 3: foo\n\n[Continue with cursor=\"x\"]");
		assert.ok(p);
		assert.equal(p.matchCount, 1);
		assert.deepEqual(p.notices, ["[0 exact matches. Maybe you meant this?]", '[Continue with cursor="x"]']);
	});
	test("pi-fff banner before No matches found", () => {
		assert.deepEqual(parseGrepOutput("[No matching definitions or other matches found.]\nNo matches found"), {
			groups: [],
			matchCount: 0,
			notices: ["[No matching definitions or other matches found.]"],
		});
	});
	test("pi-fff out-of-scope suggestions are not parsed as matches", () => {
		const text = "No matches in the requested scope. These files elsewhere in the indexed project contain the pattern:\nsrc/a.ts\nnotes-2024-01-x.md";
		const p = parseGrepOutput(text);
		assert.ok(p);
		assert.equal(p.matchCount, 0);
		assert.deepEqual(p.groups, []);
		assert.deepEqual(p.notices, text.split("\n"));
	});
	test("unknown first line, then matches (notice banner tolerated)", () => {
		const p = parseGrepOutput("[fuzzy notice]\nDockerfile:3: x");
		assert.ok(p);
		assert.equal(p.matchCount, 1);
	});
});

describe("groupByDir", () => {
	test("groups nested, relative-root and absolute-root files", () => {
		assert.deepEqual(groupByDir(["src/a.ts", "src/b.ts", "root.ts", "/abs.ts", "/d/e.ts"]), [
			{ dir: "src", files: ["a.ts", "b.ts"] },
			{ dir: ".", files: ["root.ts"] },
			{ dir: "/", files: ["abs.ts"] },
			{ dir: "/d", files: ["e.ts"] },
		]);
	});
	test("no empty-string dir", () => {
		for (const g of groupByDir(["/x.ts", "y.ts"])) assert.notEqual(g.dir, "");
	});
});

describe("parseLsText / parseFindText", () => {
	test("empty dir / no files", () => {
		assert.deepEqual(parseLsText("(empty directory)"), { entries: [], empty: true, notices: [] });
		assert.deepEqual(parseFindText("No files found matching pattern"), { files: [], none: true, notices: [] });
	});
	test("notices stripped, blank lines dropped, notices returned", () => {
		assert.deepEqual(parseLsText("a/\nb.ts\n\n[10 entries limit reached. Use limit=20 for more]"), {
			entries: ["a/", "b.ts"],
			empty: false,
			notices: ["[10 entries limit reached. Use limit=20 for more]"],
		});
		assert.deepEqual(parseFindText("x.ts\n\n[3 results limit reached. 50.0KB limit reached]"), {
			files: ["x.ts"],
			none: false,
			notices: ["[3 results limit reached. 50.0KB limit reached]"],
		});
	});
	test("pi-fff find annotations are stripped", () => {
		assert.deepEqual(parseFindText("src/a.ts  [modified in git]\nb.ts  [VERY often touched file]\nc.ts  [staged_new in git]\nd.ts").files, [
			"src/a.ts",
			"b.ts",
			"c.ts",
			"d.ts",
		]);
	});
	test("a final [1, 2, 3] entry line survives", () => {
		assert.deepEqual(parseLsText("a\n[1, 2, 3]"), { entries: ["a", "[1, 2, 3]"], empty: false, notices: [] });
	});
});

describe("sanitizeDisplayText / resultTextOf (via parseBash)", () => {
	test("strips OSC hyperlinks, CSI, control chars and CRs", () => {
		const dirty = "\x1b]8;;https://evil\x07click\x1b]8;;\x07 \x1b[31mred\x1b[0m\x00hi\rthere";
		assert.equal(sanitizeDisplayText(dirty), "click redhithere");
	});
	test("parseBash sanitises each text block", () => {
		const o = parseBash({ content: [{ type: "text", text: "\x1b[2Kclean" }] }, true);
		assert.deepEqual(o.lines, ["clean"]);
	});
});

describe("patternsFor literal default", () => {
	test("regex pattern does not add a literal matcher", () => {
		const pats = patternsFor({ pattern: "a.b" });
		assert.equal(pats.length, 1);
		assert.equal(pats[0]!.source, "a.b");
	});
	test("literal:true adds the escaped primary plus the regex fallback", () => {
		const pats = patternsFor({ pattern: "a.b", literal: true });
		assert.equal(pats.length, 2);
		assert.equal(pats[0]!.source, "a\\.b");
	});
	test("missing pattern yields none", () => {
		assert.deepEqual(patternsFor({}), []);
	});
});

describe("detail helpers (built-in + pi-fff)", () => {
	test("countSummary prefers totalMatched, then limit+, then parsed", () => {
		assert.equal(countSummary(3, { totalMatched: 42 }, matchesText), "42 matches");
		assert.equal(countSummary(3, { matchLimitReached: 100 }, matchesText), "100 matches+");
		assert.equal(countSummary(3, { resultLimitReached: 5 }, filesText), "5 files+");
		assert.equal(countSummary(3, {}, filesText), "3 files");
	});
	test("limitNotices covers match/result/entry/lines/truncation", () => {
		assert.deepEqual(limitNotices({ matchLimitReached: 100 }), [
			"100 matches limit reached. Use limit=200 for more, or refine pattern",
		]);
		assert.deepEqual(limitNotices({ entryLimitReached: 10 }), ["10 entries limit reached. Use limit=20 for more"]);
		assert.deepEqual(limitNotices({ linesTruncated: true }), ["Some lines truncated. Use read tool to see full lines"]);
		assert.deepEqual(limitNotices({ truncation: { truncated: true, truncatedBy: "lines", maxLines: 2000, totalLines: 9, outputLines: 2 } }), [
			"[Truncated: showing 2 of 9 lines (2000 line limit)]",
		]);
		assert.deepEqual(limitNotices({ truncation: { truncated: true, truncatedBy: "bytes", maxBytes: 51200, totalLines: 9, outputLines: 2 } }), [
			"[Truncated: 2 lines shown (50.0KB limit)]",
		]);
		assert.deepEqual(limitNotices(undefined), []);
	});
	test("bashDetailNotices", () => {
		assert.deepEqual(bashDetailNotices({ fullOutputPath: "/tmp/x" }), ["Full output: /tmp/x"]);
		assert.deepEqual(bashDetailNotices({ fullOutputError: "disk full" }), ["Could not save the full output: disk full"]);
	});
});

describe("formatSize / truncationNotice kinds (Pi 1.11.0 truncate.js)", () => {
	test("formatSize matches Pi", () => {
		assert.equal(formatSize(512), "512B");
		assert.equal(formatSize(50 * 1024), "50.0KB");
		assert.equal(formatSize(1536 * 1024), "1.5MB");
	});
	test("first-line-exceeds never synthesizes showing 0 of N", () => {
		const d = { truncation: { truncated: true, truncatedBy: "bytes", firstLineExceedsLimit: true, maxBytes: 51200, totalLines: 42, outputLines: 0 } };
		assert.equal(truncationNotice(d), "[First line exceeds 50.0KB limit]");
		assert.deepEqual(limitNotices(d), ["[First line exceeds 50.0KB limit]"]);
	});
	test("lines vs bytes kinds", () => {
		assert.equal(
			truncationNotice({ truncation: { truncated: true, truncatedBy: "lines", maxLines: 2000, totalLines: 3000, outputLines: 2000 } }),
			"[Truncated: showing 2000 of 3000 lines (2000 line limit)]",
		);
		assert.equal(
			truncationNotice({ truncation: { truncated: true, truncatedBy: "bytes", maxBytes: 51200, totalLines: 3000, outputLines: 120 } }),
			"[Truncated: 120 lines shown (50.0KB limit)]",
		);
		assert.equal(truncationNotice({ truncation: { truncated: false } }), null);
		assert.equal(truncationNotice(undefined), null);
	});
});

describe("parseReadText dedupe + first-line handling", () => {
	const firstLineText = "[Line 1 is 80.0KB, exceeds 50.0KB limit. Use bash: sed -n '1p' big.txt | head -c 51200]";
	test("first-line-too-large: instruction is sole notice, body empty, no showing 0", () => {
		const d = { truncation: { truncated: true, truncatedBy: "bytes", firstLineExceedsLimit: true, maxBytes: 51200, totalLines: 42, outputLines: 0 } };
		const o = parseReadText(firstLineText, d);
		assert.deepEqual(o.lines, []);
		assert.deepEqual(o.notices, [firstLineText]);
		assert.ok(!o.notices.some((n) => n.includes("showing 0")));
	});
	test("first-line-too-large with detail fallback when text empty", () => {
		const d = { truncation: { truncated: true, truncatedBy: "bytes", firstLineExceedsLimit: true, maxBytes: 51200, totalLines: 42, outputLines: 0 } };
		assert.deepEqual(parseReadText("", d), { lines: [], notices: ["[First line exceeds 50.0KB limit]"] });
	});
	test("text notice wins, detail notice not duplicated", () => {
		const text = "l1\nl2\n\n[Showing lines 1-2 of 9. Use offset=3 to continue.]";
		const d = { truncation: { truncated: true, truncatedBy: "lines", maxLines: 2000, totalLines: 9, outputLines: 2 } };
		const o = parseReadText(text, d);
		assert.deepEqual(o.lines, ["l1", "l2"]);
		assert.deepEqual(o.notices, ["[Showing lines 1-2 of 9. Use offset=3 to continue.]"]);
	});
	test("detail notice used only when text has none (bytes kind, not showing X of Y)", () => {
		const d = { truncation: { truncated: true, truncatedBy: "bytes", maxBytes: 51200, totalLines: 9, outputLines: 2 } };
		assert.deepEqual(parseReadText("l1\nl2", d).notices, ["[Truncated: 2 lines shown (50.0KB limit)]"]);
	});
	test("no truncation: no notices, body intact", () => {
		assert.deepEqual(parseReadText("a\nb", undefined), { lines: ["a", "b"], notices: [] });
	});
});

describe("mergeNotices de-duplication", () => {
	test("grep combined bracket covers detail truncation", () => {
		const merged = mergeNotices(
			["[100 matches limit reached. Use limit=200 for more, or refine pattern. 50.0KB limit reached]"],
			limitNotices({ matchLimitReached: 100, truncation: { truncated: true, truncatedBy: "bytes", maxBytes: 51200, outputLines: 5 } }),
		);
		assert.equal(merged.length, 1);
		assert.match(merged[0]!, /matches limit reached/);
	});
	test("distinct detail notice kept when text has none", () => {
		assert.deepEqual(mergeNotices([], limitNotices({ matchLimitReached: 5 })), [
			"5 matches limit reached. Use limit=10 for more, or refine pattern",
		]);
	});
});

describe("bash bracket preservation vs Pi footer stripping", () => {
	const res = (text: string, extra: object = {}) => ({ content: [{ type: "text", text }], ...extra });
	test("genuine [INFO] after blank line preserved without truncation details", () => {
		const o = parseBash(res("starting\n\n[INFO] done"), false);
		assert.deepEqual(o.lines, ["starting", "", "[INFO] done"]);
		assert.deepEqual(o.notices, []);
		assert.deepEqual(bashDisplayNotices(o.notices, o.lines, undefined), []);
	});
	test("genuine bracket preserved even with unrelated details", () => {
		const o = parseBash(res("starting\n\n[INFO] done", { details: { exitCode: 0 } }), false);
		assert.deepEqual(o.lines, ["starting", "", "[INFO] done"]);
		assert.deepEqual(o.notices, []);
	});
	test("Pi footer stripped only with matching details + marker", () => {
		const footer = "[Showing lines 8-9 of 9. Full output: /tmp/full.txt]";
		const details = { truncation: { truncated: true, truncatedBy: "lines", totalLines: 9, outputLines: 2 }, fullOutputPath: "/tmp/full.txt" };
		const o = parseBash(res(`l8\nl9\n\n${footer}`, { details }), false);
		assert.deepEqual(o.lines, ["l8", "l9"]);
		assert.deepEqual(o.notices, [footer]);
		assert.deepEqual(bashDetailNotices(details), ["Full output: /tmp/full.txt", "Truncated: showing 2 of 9 lines"]);
		assert.deepEqual(bashDisplayNotices(o.notices, o.lines, details), ["Full output: /tmp/full.txt", "Truncated: showing 2 of 9 lines"]);
	});
	test("footer-shaped line without details is preserved", () => {
		const footer = "[Showing lines 8-9 of 9. Full output: /tmp/full.txt]";
		const o = parseBash(res(`l8\nl9\n\n${footer}`), false);
		assert.deepEqual(o.lines, ["l8", "l9", "", footer]);
		assert.deepEqual(o.notices, []);
	});
	test("footer with wrong marker is preserved", () => {
		const footer = "[Showing lines 8-9 of 9. Full output: /tmp/other.txt]";
		const details = { truncation: { truncated: true }, fullOutputPath: "/tmp/full.txt" };
		assert.deepEqual(stripBashFooter(["l8", "", footer], details), { lines: ["l8", "", footer], notices: [] });
	});
	test("bytes-kind footer stripped, nonzero exit still parsed", () => {
		const footer = "[Showing lines 1-2 of 9 (50.0KB limit). Full output: /tmp/full.txt]";
		const details = { truncation: { truncated: true, truncatedBy: "bytes", maxBytes: 51200, totalLines: 9, outputLines: 2 }, fullOutputPath: "/tmp/full.txt" };
		const o = parseBash(res(`out\n\n${footer}\n\nCommand exited with code 2`, { details }), false);
		assert.equal(o.exitCode, 2);
		assert.deepEqual(o.lines, ["out"]);
		assert.deepEqual(o.notices, [footer]);
		assert.deepEqual(bashDetailNotices(details), ["Full output: /tmp/full.txt", "Truncated: 2 lines shown (50.0KB limit)"]);
	});
});

describe("diffCounts", () => {
	test("counts + and - lines, ignores file headers", () => {
		assert.deepEqual(diffCounts("--- a/x\n+++ b/x\n-old\n+new\n+new2\n ctx"), { add: 2, del: 1 });
		assert.deepEqual(diffCounts(""), null);
		assert.deepEqual(diffCounts(undefined), null);
	});
});

describe("gradientAt", () => {
	test("endpoints and clamping", () => {
		assert.equal(gradientAt(0), "#9ee77a");
		assert.equal(gradientAt(1), "#ef6c6c");
		assert.equal(gradientAt(0.5), "#e5c07b");
		assert.equal(gradientAt(-1), "#9ee77a");
		assert.equal(gradientAt(2), "#ef6c6c");
	});
});

describe("contextBar", () => {
	test("0% is all empty cells", () => {
		const s = stripAnsi(contextBar(0));
		assert.equal(s, "─".repeat(8));
	});
	test("0.4% shows a sliver", () => {
		const s = stripAnsi(contextBar(0.4));
		assert.match(s, /^[▏▎▍▌▋▊▉█]─{7}$/);
		assert.equal(s.length, 8);
	});
	test("35% is part filled", () => {
		const s = stripAnsi(contextBar(35));
		assert.equal(s.length, 8);
		assert.match(s, /^█/); // 35% of 64 eighths = 22 → 2 full cells + remainder
		assert.ok((s.match(/█/g) ?? []).length >= 2);
		assert.ok(!s.endsWith("█")); // not full
	});
	test("100% is full", () => {
		assert.equal(stripAnsi(contextBar(100)), "█".repeat(8));
	});
});

describe("formatCost", () => {
	test("sub-cent totals keep two significant digits, so cheap replies move it", () => {
		assert.equal(formatCost(0.000029136), "$0.000029");
		assert.equal(formatCost(0.000134), "$0.00013");
		assert.equal(formatCost(0.0042), "$0.0042");
	});
	test("a cent to a dollar keeps 3 decimals, a dollar and up keeps 2", () => {
		assert.equal(formatCost(0), "$0.000");
		assert.equal(formatCost(0.042), "$0.042");
		assert.equal(formatCost(1.4812), "$1.48");
	});
});

describe("formatTokens", () => {
	test("matches Pi's footer, without a trailing .0", () => {
		assert.equal(formatTokens(950), "950");
		assert.equal(formatTokens(1000), "1k");
		assert.equal(formatTokens(1234), "1.2k");
		assert.equal(formatTokens(35_400), "35k");
		assert.equal(formatTokens(1_000_000), "1M");
		assert.equal(formatTokens(1_048_576), "1M");
		assert.equal(formatTokens(4_194_304), "4.2M");
	});
});

// tsconfig.json is static JSON, so its Pi paths can't follow install/current-version
// on their own. Fail loudly after a Pi upgrade instead of type-checking against a stale release.
describe("tsconfig.json Pi release paths", () => {
	test("match install/current-version", async () => {
		const { readFileSync } = await import("node:fs");
		const current = readFileSync(new URL("../../install/current-version", import.meta.url), "utf8").trim();
		const tsconfig = readFileSync(new URL("./tsconfig.json", import.meta.url), "utf8");
		const pinned = [...tsconfig.matchAll(/install\/releases\/([^/]+)\//g)].map((m) => m[1]);
		assert.ok(pinned.length > 0);
		assert.deepEqual([...new Set(pinned)], [current], `bump extensions/omp/tsconfig.json to Pi ${current}`);
	});
});
