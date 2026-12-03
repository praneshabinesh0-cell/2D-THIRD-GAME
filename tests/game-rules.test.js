"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const rules = require("../game-rules.js");

test("single-enemy slams do not earn a combo", () => {
  assert.equal(rules.comboFor(0), null);
  assert.equal(rules.comboFor(1), null);
});

test("combo rewards scale through the mega slam tier", () => {
  assert.deepEqual(rules.comboFor(2), { multiplier: 2, bonus: 100, label: "2x STUN!" });
  assert.deepEqual(rules.comboFor(3), { multiplier: 3, bonus: 200, label: "3x STUN!" });
  assert.deepEqual(rules.comboFor(4), { multiplier: 4, bonus: 300, label: "MEGA SLAM!" });
  assert.equal(rules.comboFor(7).multiplier, 4);
});

test("score multipliers are rounded and capped", () => {
  assert.equal(rules.scoreFor(100, 1), 100);
  assert.equal(rules.scoreFor(100, 2.5), 250);
  assert.equal(rules.scoreFor(100, 8), 400);
});

test("AABB overlap excludes edge-only contact", () => {
  const first = { x: 0, y: 0, width: 10, height: 10 };
  assert.equal(rules.overlapsAabb(first, { x: 9, y: 9, width: 5, height: 5 }), true);
  assert.equal(rules.overlapsAabb(first, { x: 10, y: 0, width: 5, height: 5 }), false);
  assert.equal(rules.overlapsAabb(first, { x: 0, y: 10, width: 5, height: 5 }), false);
});
