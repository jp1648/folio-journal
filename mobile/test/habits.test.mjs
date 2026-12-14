import test from "node:test";
import assert from "node:assert/strict";
import { reminderDates, preview } from "../src/habits.ts";
test("skip today after writing, keep local time across DST", () => {
  const now = new Date(2026, 2, 7, 14);
  const next = reminderDates(now, "20:30", true);
  assert.equal(next[0].getDate(), 8);
  assert.equal(next[0].getHours(), 20);
  assert.equal(next[0].getMinutes(), 30);
  assert.equal(reminderDates(now, "20:30", false)[0].getDate(), 7);
  assert.equal(reminderDates(now, "13:00", false)[0].getDate(), 8);
  assert.deepEqual(reminderDates(now, null, false), []);
});
test("short previews don't truncate; long entries stop before excessive lines", () => {
  assert.equal(preview("Short"), "Short");
  assert.equal(preview("a\nb\nc\nd\ne\nf\ng"), "a\nb\nc\nd\ne…");
  assert.equal(preview("x".repeat(450)).length, 321);
});
