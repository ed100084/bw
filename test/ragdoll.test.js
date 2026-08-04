import test from "node:test";
import assert from "node:assert/strict";
import {
  applyImpulse,
  constraintError,
  createRagdoll,
  disableBalance,
  releaseGrab,
  setGrab,
  stepRagdoll,
} from "../src/ragdoll.js";

test("ragdoll remains finite and keeps bone lengths under gravity", () => {
  const ragdoll = createRagdoll(900, 700);
  for (let frame = 0; frame < 360; frame += 1) {
    stepRagdoll(ragdoll, 1 / 60, frame * (1000 / 60));
  }
  for (const node of Object.values(ragdoll.nodes)) {
    assert.equal(Number.isFinite(node.x), true);
    assert.equal(Number.isFinite(node.y), true);
    assert.ok(node.y <= ragdoll.floor + 0.001);
  }
  assert.ok(constraintError(ragdoll) < 2.5);
});

test("an impulse travels through the constrained skeleton", () => {
  const ragdoll = createRagdoll(900, 700);
  const initialHeadX = ragdoll.nodes.head.x;
  const initialChestX = ragdoll.nodes.chest.x;
  applyImpulse(ragdoll, ["head", "neck"], 1100, 0, 0.8);
  for (let frame = 0; frame < 12; frame += 1) stepRagdoll(ragdoll, 1 / 60, frame * 16.67);
  assert.ok(ragdoll.nodes.head.x > initialHeadX + 1);
  assert.ok(ragdoll.nodes.chest.x > initialChestX);
  assert.ok(constraintError(ragdoll) < 2.5);
});

test("balance can be disabled and a grabbed joint is pinned", () => {
  const ragdoll = createRagdoll(900, 700);
  disableBalance(ragdoll, 2000, 0);
  applyImpulse(ragdoll, "leftFoot", 1400, -100, 1);
  setGrab(ragdoll, "leftHand", { x: 230, y: 220 });
  stepRagdoll(ragdoll, 1 / 60, 100);
  assert.equal(ragdoll.nodes.leftHand.x, 230);
  assert.equal(ragdoll.nodes.leftHand.y, 220);
  assert.ok(ragdoll.balance < 1);
  releaseGrab(ragdoll, { vx: 300, vy: 0 });
  assert.equal(ragdoll.grab, null);
});

test("feet settle into a planted left-to-right stance", () => {
  const ragdoll = createRagdoll(900, 700);
  for (let frame = 0; frame < 360; frame += 1) {
    stepRagdoll(ragdoll, 1 / 60, frame * (1000 / 60));
  }
  const { leftToe, leftFoot, rightFoot, rightToe } = ragdoll.nodes;
  assert.ok(leftToe.x < leftFoot.x);
  assert.ok(leftFoot.x < rightFoot.x);
  assert.ok(rightFoot.x < rightToe.x);
  for (const node of [leftToe, leftFoot, rightFoot, rightToe]) {
    assert.ok(Math.abs(node.y - ragdoll.floor) < 1.5);
  }
});

test("arm guards prevent folding and left-right tangling", () => {
  const ragdoll = createRagdoll(900, 700);
  applyImpulse(ragdoll, "leftHand", 2600, 0, 1);
  applyImpulse(ragdoll, "rightHand", -2600, 0, 1);
  disableBalance(ragdoll, 700, 0);
  for (let frame = 0; frame < 50; frame += 1) {
    stepRagdoll(ragdoll, 1 / 60, frame * (1000 / 60));
  }
  const { chest, pelvis, leftElbow, leftHand, rightElbow, rightHand } = ragdoll.nodes;
  const axisX = pelvis.x - chest.x;
  const axisY = pelvis.y - chest.y;
  const axisLength = Math.hypot(axisX, axisY);
  const rightX = axisY / axisLength;
  const rightY = -axisX / axisLength;
  const side = (node) => (node.x - chest.x) * rightX + (node.y - chest.y) * rightY;
  assert.ok(side(leftElbow) < 0);
  assert.ok(side(leftHand) < 0);
  assert.ok(side(rightElbow) > 0);
  assert.ok(side(rightHand) > 0);
  assert.ok(Math.hypot(leftHand.x - leftElbow.x, leftHand.y - leftElbow.y) > 20);
});

test("head-to-neck proportion stays compact", () => {
  const ragdoll = createRagdoll(900, 700);
  const { head, neck } = ragdoll.nodes;
  const neckLength = Math.hypot(head.x - neck.x, head.y - neck.y);
  assert.ok(neckLength / ragdoll.bodyHeight < 0.085);
});
