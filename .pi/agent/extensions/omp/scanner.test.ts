// Plain node test (scanner.ts is Pi-free).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { SCANNER_FRAMES, scannerFrame } from "./scanner.ts";

const cells = (frame: number) => scannerFrame(frame, "#7699fe", "#2a2a3a").replace(/\x1b\[[0-9;]*m/g, "");

describe("scannerFrame (opencode Blocks scanner)", () => {
	test("one cycle is 54 frames, as opencode's options give", () => {
		assert.equal(SCANNER_FRAMES, 8 + 9 + 7 + 30);
	});
	test("the head sweeps right with a trail behind it", () => {
		assert.equal(cells(0), "■⬝⬝⬝⬝⬝⬝⬝");
		assert.equal(cells(3), "■■■■⬝⬝⬝⬝");
		assert.equal(cells(7), "⬝⬝■■■■■■");
	});
	test("then sweeps back left, and the trail drains while holding", () => {
		assert.equal(cells(16), "⬝⬝⬝⬝⬝⬝⬝⬝"); // end hold: trail fully drained
		assert.equal(cells(20), "⬝⬝⬝■■■■■");
		assert.equal(cells(23), "■■■■■■⬝⬝");
		assert.equal(cells(SCANNER_FRAMES - 1), "⬝⬝⬝⬝⬝⬝⬝⬝");
	});
	test("frames wrap around the cycle and are always 8 cells", () => {
		assert.equal(cells(SCANNER_FRAMES), cells(0));
		for (let f = 0; f < SCANNER_FRAMES; f++) assert.equal([...cells(f)].length, 8);
	});
});
