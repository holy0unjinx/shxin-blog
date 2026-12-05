import test from "node:test";
import assert from "node:assert/strict";
import { allocateColumnWidths } from "../table-priority.mjs";

test("the preferred column gets only the space its content needs", () => {
  assert.deepEqual(
    allocateColumnWidths([3, 6, 3], [100, 200, 100], 400),
    [100, 200, 100],
  );
});

test("lower-priority columns wrap before a preferred column", () => {
  assert.deepEqual(
    allocateColumnWidths([3, 6, 3], [250, 300, 250], 500),
    [100, 300, 100],
  );
});

test("a preferred column wraps too when it cannot fit the container", () => {
  assert.deepEqual(
    allocateColumnWidths([3, 6, 3], [250, 600, 250], 300),
    [48, 204, 48],
  );
});
