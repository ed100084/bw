const LAYOUT = {
  head: [0, -0.29],
  neck: [0, -0.21],
  chest: [0, -0.105],
  pelvis: [0, 0.105],
  leftShoulder: [-0.105, -0.15],
  rightShoulder: [0.105, -0.15],
  leftElbow: [-0.19, -0.005],
  rightElbow: [0.19, -0.005],
  leftHand: [-0.215, 0.145],
  rightHand: [0.215, 0.145],
  leftHip: [-0.07, 0.115],
  rightHip: [0.07, 0.115],
  leftKnee: [-0.09, 0.29],
  rightKnee: [0.09, 0.29],
  leftFoot: [-0.11, 0.425],
  rightFoot: [0.11, 0.425],
  leftToe: [-0.18, 0.44],
  rightToe: [0.18, 0.44],
};

const BONES = [
  ["head", "neck", 1],
  ["neck", "chest", 1],
  ["chest", "pelvis", 1],
  ["neck", "leftShoulder", 0.92],
  ["neck", "rightShoulder", 0.92],
  ["leftShoulder", "rightShoulder", 0.94],
  ["leftShoulder", "leftElbow", 1],
  ["leftElbow", "leftHand", 1],
  ["rightShoulder", "rightElbow", 1],
  ["rightElbow", "rightHand", 1],
  ["pelvis", "leftHip", 0.96],
  ["pelvis", "rightHip", 0.96],
  ["leftHip", "rightHip", 0.94],
  ["leftHip", "leftKnee", 1],
  ["leftKnee", "leftFoot", 1],
  ["leftFoot", "leftToe", 1],
  ["rightHip", "rightKnee", 1],
  ["rightKnee", "rightFoot", 1],
  ["rightFoot", "rightToe", 1],
  ["leftShoulder", "pelvis", 0.52],
  ["rightShoulder", "pelvis", 0.52],
];

const MINIMUM_RANGES = [
  ["leftShoulder", "leftHand", 0.13],
  ["rightShoulder", "rightHand", 0.13],
  ["leftElbow", "rightElbow", 0.1],
  ["leftHand", "rightHand", 0.075],
  ["leftKnee", "rightKnee", 0.075],
  ["leftFoot", "rightFoot", 0.12],
];

function bodyHeightFor(height) {
  return Math.min(height * 0.77, 570);
}

function targetOrigin(width, height, bodyHeight) {
  return {
    x: width * 0.5,
    y: height - 62 - bodyHeight * LAYOUT.leftToe[1],
  };
}

function distance(a, b) {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function createRagdoll(width, height) {
  const bodyHeight = bodyHeightFor(height);
  const origin = targetOrigin(width, height, bodyHeight);
  const nodes = {};
  for (const [name, [normalizedX, normalizedY]] of Object.entries(LAYOUT)) {
    const x = origin.x + normalizedX * bodyHeight;
    const y = origin.y + normalizedY * bodyHeight;
    nodes[name] = { name, x, y, px: x, py: y, invMass: name === "head" ? 0.72 : 1 };
  }
  const constraints = BONES.map(([a, b, stiffness]) => ({
    a,
    b,
    stiffness,
    length: distance(nodes[a], nodes[b]),
  }));
  return {
    width,
    height,
    bodyHeight,
    origin,
    floor: height - 62,
    nodes,
    constraints,
    balance: 1,
    balanceDisabledUntil: 0,
    grab: null,
  };
}

export function resizeRagdoll(ragdoll, width, height) {
  const previousOrigin = ragdoll.origin;
  ragdoll.width = width;
  ragdoll.height = height;
  ragdoll.floor = height - 62;
  const nextBodyHeight = bodyHeightFor(height);
  const nextOrigin = targetOrigin(width, height, nextBodyHeight);
  const scale = nextBodyHeight / ragdoll.bodyHeight;
  for (const node of Object.values(ragdoll.nodes)) {
    node.x = nextOrigin.x + (node.x - previousOrigin.x) * scale;
    node.y = nextOrigin.y + (node.y - previousOrigin.y) * scale;
    node.px = nextOrigin.x + (node.px - previousOrigin.x) * scale;
    node.py = nextOrigin.y + (node.py - previousOrigin.y) * scale;
  }
  ragdoll.bodyHeight = nextBodyHeight;
  ragdoll.origin = nextOrigin;
  for (const constraint of ragdoll.constraints) {
    constraint.length = distance(ragdoll.nodes[constraint.a], ragdoll.nodes[constraint.b]);
  }
}

function solveConstraint(ragdoll, constraint) {
  const a = ragdoll.nodes[constraint.a];
  const b = ragdoll.nodes[constraint.b];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const currentLength = Math.max(Math.hypot(dx, dy), 0.0001);
  const error = (currentLength - constraint.length) / currentLength;
  const inverseMassTotal = a.invMass + b.invMass;
  const correctionX = dx * error * constraint.stiffness;
  const correctionY = dy * error * constraint.stiffness;
  a.x += correctionX * (a.invMass / inverseMassTotal);
  a.y += correctionY * (a.invMass / inverseMassTotal);
  b.x -= correctionX * (b.invMass / inverseMassTotal);
  b.y -= correctionY * (b.invMass / inverseMassTotal);
}

function solveMinimumRange(ragdoll, [aName, bName, normalizedMinimum]) {
  const a = ragdoll.nodes[aName];
  const b = ragdoll.nodes[bName];
  let dx = b.x - a.x;
  let dy = b.y - a.y;
  let currentLength = Math.hypot(dx, dy);
  const minimum = normalizedMinimum * ragdoll.bodyHeight;
  if (currentLength >= minimum) return;
  if (currentLength < 0.0001) {
    dx = aName.startsWith("left") ? 1 : -1;
    dy = 0;
    currentLength = 1;
  }
  const correction = (minimum - currentLength) / currentLength;
  const inverseMassTotal = a.invMass + b.invMass;
  a.x -= dx * correction * (a.invMass / inverseMassTotal) * 0.62;
  a.y -= dy * correction * (a.invMass / inverseMassTotal) * 0.62;
  b.x += dx * correction * (b.invMass / inverseMassTotal) * 0.62;
  b.y += dy * correction * (b.invMass / inverseMassTotal) * 0.62;
}

function keepNodeOnBodySide(ragdoll, nodeName, side, normalizedMargin, stiffness) {
  const node = ragdoll.nodes[nodeName];
  const chest = ragdoll.nodes.chest;
  const pelvis = ragdoll.nodes.pelvis;
  const axisX = pelvis.x - chest.x;
  const axisY = pelvis.y - chest.y;
  const axisLength = Math.max(Math.hypot(axisX, axisY), 0.001);
  const rightX = axisY / axisLength;
  const rightY = -axisX / axisLength;
  const signedDistance = (node.x - chest.x) * rightX + (node.y - chest.y) * rightY;
  const requiredDistance = normalizedMargin * ragdoll.bodyHeight * side;
  const violates = side < 0 ? signedDistance > requiredDistance : signedDistance < requiredDistance;
  if (!violates) return;
  const correction = (requiredDistance - signedDistance) * stiffness;
  node.x += rightX * correction;
  node.y += rightY * correction;
}

function solveLimbSides(ragdoll) {
  const balanceStrength = 0.42 + ragdoll.balance * 0.38;
  keepNodeOnBodySide(ragdoll, "leftShoulder", -1, 0.07, 0.86);
  keepNodeOnBodySide(ragdoll, "rightShoulder", 1, 0.07, 0.86);
  keepNodeOnBodySide(ragdoll, "leftElbow", -1, 0.035, balanceStrength);
  keepNodeOnBodySide(ragdoll, "rightElbow", 1, 0.035, balanceStrength);
  keepNodeOnBodySide(ragdoll, "leftHand", -1, 0.012, balanceStrength * 0.72);
  keepNodeOnBodySide(ragdoll, "rightHand", 1, 0.012, balanceStrength * 0.72);
  keepNodeOnBodySide(ragdoll, "leftKnee", -1, 0.025, balanceStrength * 0.8);
  keepNodeOnBodySide(ragdoll, "rightKnee", 1, 0.025, balanceStrength * 0.8);
  keepNodeOnBodySide(ragdoll, "leftFoot", -1, 0.045, balanceStrength * 0.9);
  keepNodeOnBodySide(ragdoll, "rightFoot", 1, 0.045, balanceStrength * 0.9);
}

function collideWithBounds(ragdoll, node) {
  const margin = 14;
  if (node.y > ragdoll.floor) {
    const velocityY = node.y - node.py;
    const velocityX = node.x - node.px;
    node.y = ragdoll.floor;
    node.py = node.y + Math.max(0, velocityY) * 0.12;
    node.px = node.x - velocityX * 0.72;
  }
  if (node.x < margin) {
    node.x = margin;
    node.px = node.x;
  } else if (node.x > ragdoll.width - margin) {
    node.x = ragdoll.width - margin;
    node.px = node.x;
  }
}

function pinGrabbedNode(ragdoll) {
  if (!ragdoll.grab) return;
  const node = ragdoll.nodes[ragdoll.grab.nodeName];
  node.x = ragdoll.grab.x;
  node.y = ragdoll.grab.y;
  node.px = ragdoll.grab.x - ragdoll.grab.vx / 60;
  node.py = ragdoll.grab.y - ragdoll.grab.vy / 60;
}

export function stepRagdoll(ragdoll, dt, now = 0) {
  const safeDt = Math.min(Math.max(dt, 0.001), 0.035);
  if (now < ragdoll.balanceDisabledUntil) {
    ragdoll.balance = Math.max(0, ragdoll.balance - safeDt * 1.75);
  } else {
    ragdoll.balance = Math.min(1, ragdoll.balance + safeDt * 0.82);
  }
  const damping = Math.pow(0.986, safeDt * 60);
  const gravity = 1120;
  const poseStrength = 82 * ragdoll.balance;

  for (const [name, node] of Object.entries(ragdoll.nodes)) {
    if (ragdoll.grab?.nodeName === name) continue;
    const velocityX = (node.x - node.px) * damping;
    const velocityY = (node.y - node.py) * damping;
    node.px = node.x;
    node.py = node.y;
    const [normalizedX, normalizedY] = LAYOUT[name];
    const targetX = ragdoll.origin.x + normalizedX * ragdoll.bodyHeight;
    const targetY = ragdoll.origin.y + normalizedY * ragdoll.bodyHeight;
    const isLooseArm = name.includes("Hand") || name.includes("Elbow");
    const isSupportPoint = name.includes("Foot") || name.includes("Toe");
    const limbFactor = isLooseArm ? 0.52 : isSupportPoint ? 1.35 : 1;
    const accelerationX = (targetX - node.x) * poseStrength * limbFactor;
    const accelerationY = gravity + (targetY - node.y) * poseStrength * limbFactor;
    node.x += velocityX + accelerationX * safeDt * safeDt;
    node.y += velocityY + accelerationY * safeDt * safeDt;
  }

  pinGrabbedNode(ragdoll);
  for (let iteration = 0; iteration < 10; iteration += 1) {
    for (const constraint of ragdoll.constraints) solveConstraint(ragdoll, constraint);
    for (const range of MINIMUM_RANGES) solveMinimumRange(ragdoll, range);
    solveLimbSides(ragdoll);
    for (const node of Object.values(ragdoll.nodes)) collideWithBounds(ragdoll, node);
    pinGrabbedNode(ragdoll);
  }
}

export function applyImpulse(ragdoll, nodeNames, vx, vy, strength = 1) {
  const names = Array.isArray(nodeNames) ? nodeNames : [nodeNames];
  for (const name of names) {
    const node = ragdoll.nodes[name];
    if (!node) continue;
    const massScale = node.invMass;
    node.px -= vx * 0.012 * strength * massScale;
    node.py -= vy * 0.012 * strength * massScale;
  }
}

export function disableBalance(ragdoll, durationMs, now) {
  ragdoll.balanceDisabledUntil = Math.max(ragdoll.balanceDisabledUntil, now + durationMs);
}

export function setGrab(ragdoll, nodeName, point, velocity = { vx: 0, vy: 0 }) {
  ragdoll.grab = { nodeName, x: point.x, y: point.y, vx: velocity.vx, vy: velocity.vy };
}

export function moveGrab(ragdoll, point, velocity) {
  if (!ragdoll.grab) return;
  ragdoll.grab.x = point.x;
  ragdoll.grab.y = point.y;
  ragdoll.grab.vx = velocity.vx;
  ragdoll.grab.vy = velocity.vy;
}

export function releaseGrab(ragdoll, velocity) {
  if (!ragdoll.grab) return;
  const node = ragdoll.nodes[ragdoll.grab.nodeName];
  node.px = node.x - velocity.vx * 0.012;
  node.py = node.y - velocity.vy * 0.012;
  ragdoll.grab = null;
}

export function nearestNode(ragdoll, point, names = Object.keys(ragdoll.nodes)) {
  let nearest = null;
  let nearestDistance = Infinity;
  for (const name of names) {
    const node = ragdoll.nodes[name];
    const currentDistance = Math.hypot(point.x - node.x, point.y - node.y);
    if (currentDistance < nearestDistance) {
      nearest = node;
      nearestDistance = currentDistance;
    }
  }
  return nearest;
}

export function constraintError(ragdoll) {
  return Math.max(
    ...ragdoll.constraints.map((constraint) =>
      Math.abs(distance(ragdoll.nodes[constraint.a], ragdoll.nodes[constraint.b]) - constraint.length),
    ),
  );
}
