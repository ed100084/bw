import test from "node:test";
import assert from "node:assert/strict";
import {
  gestureVelocity,
  hitEllipse,
  moodLabel,
  remap,
  segmentHitsEllipse,
  zoneAlongSegment,
  zoneAtPoint,
} from "../src/interaction.js";

test("remap clamps values to the requested range", () => {
  assert.equal(remap(0, 10, 20, 0, 1), 0);
  assert.equal(remap(15, 10, 20, 0, 1), 0.5);
  assert.equal(remap(30, 10, 20, 0, 1), 1);
});

test("ellipse hit testing handles points and crossing segments", () => {
  const ellipse = { cx: 100, cy: 100, rx: 50, ry: 80 };
  assert.equal(hitEllipse({ x: 100, y: 100 }, ellipse), true);
  assert.equal(hitEllipse({ x: 151, y: 100 }, ellipse), false);
  assert.equal(
    segmentHitsEllipse({ x: 0, y: 100 }, { x: 200, y: 100 }, ellipse),
    true,
  );
  assert.equal(
    segmentHitsEllipse({ x: 0, y: 0 }, { x: 200, y: 0 }, ellipse),
    false,
  );
});

test("ellipse hit testing respects rotation for body-part capsules", () => {
  const rotated = { cx: 100, cy: 100, rx: 70, ry: 12, angle: Math.PI / 2 };
  assert.equal(hitEllipse({ x: 100, y: 155 }, rotated), true);
  assert.equal(hitEllipse({ x: 145, y: 100 }, rotated), false);
});

test("gesture velocity derives speed from pointer samples", () => {
  const velocity = gestureVelocity(
    { x: 0, y: 0, time: 1000 },
    { x: 100, y: 0, time: 1100 },
  );
  assert.equal(velocity.vx, 1000);
  assert.equal(velocity.vy, 0);
  assert.equal(velocity.speed, 1000);
});

test("mood labels prioritize irritation", () => {
  assert.equal(moodLabel(90, 80), "氣到不想理你");
  assert.equal(moodLabel(90, 0), "非常享受");
  assert.equal(moodLabel(20, 0), "有點委屈");
});

test("body zones classify direct hits and fast sweeps", () => {
  const zones = [
    { name: "foot", cx: 100, cy: 200, rx: 35, ry: 18, priority: 3 },
    { name: "torso", cx: 100, cy: 100, rx: 45, ry: 65, priority: 1 },
  ];
  assert.equal(zoneAtPoint({ x: 100, y: 200 }, zones)?.name, "foot");
  assert.equal(zoneAtPoint({ x: 100, y: 100 }, zones)?.name, "torso");
  assert.equal(
    zoneAlongSegment({ x: 20, y: 200 }, { x: 180, y: 200 }, zones)?.zone.name,
    "foot",
  );
  assert.equal(zoneAlongSegment({ x: 20, y: 20 }, { x: 180, y: 20 }, zones), null);
});
