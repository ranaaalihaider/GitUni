import { test } from "node:test";
import assert from "node:assert/strict";
import { scoreLowerIsBetter, scoreHigherIsBetter } from "../quality/evaluate.ts";

test("B06: debt scores round half points up without changing adjacent scores", () => {
  assert.deepEqual([5.09, 5.1, 5.11].map(x => scoreLowerIsBetter(x, 5, 25)), [100, 100, 99]);
  assert.deepEqual([24.89, 24.9, 24.91].map(x => scoreLowerIsBetter(x, 5, 25)), [1, 1, 0]);
});

test("Higher-is-better interpolation uses the same rounding convention", () => {
  assert.deepEqual([19.89, 19.9, 19.91].map(x => scoreHigherIsBetter(x, 20, 0)), [99, 100, 100]);
});
