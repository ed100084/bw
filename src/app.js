import {
  clamp,
  gestureVelocity,
  moodLabel,
  remap,
  zoneAlongSegment,
  zoneAtPoint,
} from "./interaction.js";
import {
  applyImpulse,
  createRagdoll,
  disableBalance,
  moveGrab,
  nearestNode,
  releaseGrab,
  resizeRagdoll,
  setGrab,
  stepRagdoll,
} from "./ragdoll.js";

const canvas = document.querySelector("#puppetCanvas");
const stageWrap = document.querySelector("#stageWrap");
const ctx = canvas.getContext("2d");
const photoInput = document.querySelector("#photoInput");
const uploadButton = document.querySelector("#uploadButton");
const fileStatus = document.querySelector("#fileStatus");
const moodText = document.querySelector("#moodText");
const actionToast = document.querySelector("#actionToast");
const soundToggle = document.querySelector("#soundToggle");
const clearMarks = document.querySelector("#clearMarks");
const resetCrop = document.querySelector("#resetCrop");
const zoomRange = document.querySelector("#zoomRange");
const xRange = document.querySelector("#xRange");
const yRange = document.querySelector("#yRange");
const zoomValue = document.querySelector("#zoomValue");
const xValue = document.querySelector("#xValue");
const yValue = document.querySelector("#yValue");

const state = {
  width: 0,
  height: 0,
  dpr: 1,
  image: null,
  imageUrl: null,
  crop: { zoom: 1, x: 0.5, y: 0.5 },
  intensity: 1,
  mood: 50,
  irritation: 0,
  physics: {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    rotation: 0,
    angularVelocity: 0,
    scaleX: 1,
    scaleY: 1,
    headX: 0,
    headVX: 0,
    headRotation: 0,
    headAngularVelocity: 0,
    limbSwing: 0,
    limbVelocity: 0,
    leftArmSwing: 0,
    leftArmVelocity: 0,
    rightArmSwing: 0,
    rightArmVelocity: 0,
    leftLegSwing: 0,
    leftLegVelocity: 0,
    rightLegSwing: 0,
    rightLegVelocity: 0,
    fallen: false,
    fallTarget: 0,
    fallOffsetY: 0,
    fallOffsetVelocity: 0,
    recoverAt: 0,
  },
  gesture: null,
  marks: [],
  bodyMarks: [],
  particles: [],
  ripples: [],
  lastTime: performance.now(),
  audio: null,
  toastTimer: null,
  lastPetAt: 0,
  expression: 0,
  spriteAtlas: null,
  ragdoll: null,
  wasDown: false,
};

const SPRITES = {
  head: { x: 393, y: 5, width: 475, height: 410 },
  torso: { x: 363, y: 419, width: 525, height: 347 },
  leftUpperArm: { x: 143, y: 312, width: 164, height: 240 },
  rightUpperArm: { x: 942, y: 312, width: 164, height: 240 },
  leftForearm: { x: 137, y: 563, width: 120, height: 187 },
  rightForearm: { x: 991, y: 563, width: 120, height: 187 },
  leftHand: { x: 133, y: 757, width: 127, height: 144 },
  rightHand: { x: 986, y: 757, width: 134, height: 144 },
  leftThigh: { x: 346, y: 766, width: 174, height: 211 },
  rightThigh: { x: 727, y: 766, width: 174, height: 211 },
  leftCalf: { x: 323, y: 975, width: 137, height: 167 },
  rightCalf: { x: 786, y: 975, width: 137, height: 167 },
  leftShoe: { x: 412, y: 1065, width: 200, height: 177 },
  rightShoe: { x: 632, y: 1065, width: 200, height: 177 },
};

function prepareSpriteAtlas(image) {
  const atlas = document.createElement("canvas");
  atlas.width = image.naturalWidth;
  atlas.height = image.naturalHeight;
  const atlasContext = atlas.getContext("2d", { willReadFrequently: true });
  atlasContext.drawImage(image, 0, 0);
  const imageData = atlasContext.getImageData(0, 0, atlas.width, atlas.height);
  const pixels = imageData.data;
  for (let index = 0; index < pixels.length; index += 4) {
    const red = pixels[index];
    const green = pixels[index + 1];
    const blue = pixels[index + 2];
    const pixelIndex = index / 4;
    const x = pixelIndex % atlas.width;
    const y = Math.floor(pixelIndex / atlas.width);
    const isGreenScreen = green > 135 && green - Math.max(red, blue) > 34;
    const insideFaceAperture =
      Math.pow((x - 629) / 126, 2) + Math.pow((y - 270) / 112, 2) < 1;
    if (isGreenScreen || insideFaceAperture) {
      pixels[index + 3] = 0;
    } else if (green > Math.max(red, blue) + 12) {
      pixels[index + 1] = Math.max(red, blue) + 12;
    }
  }
  atlasContext.putImageData(imageData, 0, 0);
  return atlas;
}

const spriteImage = new Image();
spriteImage.decoding = "async";
spriteImage.onload = () => {
  state.spriteAtlas = prepareSpriteAtlas(spriteImage);
};
spriteImage.src = "./assets/avatar-sprite-atlas-key.png";

function createDemoPortrait() {
  const demo = document.createElement("canvas");
  demo.width = 900;
  demo.height = 1100;
  const dc = demo.getContext("2d");

  const background = dc.createLinearGradient(0, 0, 900, 1100);
  background.addColorStop(0, "#ffb0a3");
  background.addColorStop(1, "#728dff");
  dc.fillStyle = background;
  dc.fillRect(0, 0, 900, 1100);

  dc.fillStyle = "rgba(255,255,255,.18)";
  for (let i = 0; i < 18; i += 1) {
    dc.beginPath();
    dc.arc((i * 173) % 900, (i * 227) % 1100, 28 + (i % 4) * 16, 0, Math.PI * 2);
    dc.fill();
  }

  dc.fillStyle = "#37352e";
  dc.beginPath();
  dc.ellipse(450, 1045, 390, 285, 0, 0, Math.PI * 2);
  dc.fill();

  dc.fillStyle = "#f3c6a5";
  dc.beginPath();
  dc.ellipse(450, 545, 280, 350, 0, 0, Math.PI * 2);
  dc.fill();

  dc.fillStyle = "#26251f";
  dc.beginPath();
  dc.moveTo(192, 495);
  dc.bezierCurveTo(145, 165, 380, 94, 526, 164);
  dc.bezierCurveTo(730, 168, 778, 368, 692, 486);
  dc.bezierCurveTo(620, 384, 576, 335, 471, 307);
  dc.bezierCurveTo(379, 401, 282, 387, 192, 495);
  dc.fill();

  dc.strokeStyle = "#34322c";
  dc.lineWidth = 25;
  dc.lineCap = "round";
  dc.beginPath();
  dc.moveTo(289, 535);
  dc.quadraticCurveTo(346, 499, 397, 530);
  dc.moveTo(505, 530);
  dc.quadraticCurveTo(565, 495, 617, 531);
  dc.stroke();

  dc.fillStyle = "#272621";
  dc.beginPath();
  dc.ellipse(352, 574, 22, 30, 0, 0, Math.PI * 2);
  dc.ellipse(557, 574, 22, 30, 0, 0, Math.PI * 2);
  dc.fill();

  dc.strokeStyle = "#9b5e56";
  dc.lineWidth = 14;
  dc.beginPath();
  dc.arc(453, 700, 82, 0.18, Math.PI - 0.18);
  dc.stroke();

  dc.fillStyle = "rgba(255,255,255,.82)";
  dc.font = "700 25px system-ui";
  dc.textAlign = "center";
  dc.fillText("DEMO FRIEND", 450, 1030);
  return demo;
}

state.image = createDemoPortrait();

function resizeCanvas() {
  const rect = stageWrap.getBoundingClientRect();
  state.dpr = Math.min(window.devicePixelRatio || 1, 2);
  state.width = rect.width;
  state.height = rect.height;
  canvas.width = Math.round(rect.width * state.dpr);
  canvas.height = Math.round(rect.height * state.dpr);
  canvas.style.width = `${rect.width}px`;
  canvas.style.height = `${rect.height}px`;
  if (!state.ragdoll) state.ragdoll = createRagdoll(rect.width, rect.height);
  else resizeRagdoll(state.ragdoll, rect.width, rect.height);
}

function avatarMetrics() {
  const bodyHeight = Math.min(state.height * 0.77, 570);
  const headRadius = clamp(bodyHeight * 0.115, 43, 66);
  const cx = state.width * 0.5 + state.physics.x;
  const cy = state.height * 0.5 + state.physics.y + state.physics.fallOffsetY;
  return {
    bodyHeight,
    headRadius,
    cx,
    cy,
    headY: -bodyHeight * 0.32,
    footY: bodyHeight * 0.44,
  };
}

function rotatedPoint(originX, originY, localX, localY, angle) {
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  return {
    x: originX + localX * cosine - localY * sine,
    y: originY + localX * sine + localY * cosine,
  };
}

function headEllipse() {
  const head = state.ragdoll.nodes.head;
  const radius = clamp(state.ragdoll.bodyHeight * 0.115, 43, 66);
  return {
    name: "head",
    cx: head.x,
    cy: head.y,
    rx: radius * 1.08,
    ry: radius * 1.08,
    priority: 5,
    nodeNames: ["head", "neck"],
  };
}

function avatarPose() {
  const metrics = avatarMetrics();
  const h = metrics.bodyHeight;
  const p = state.physics;
  const shoulderY = -h * 0.16;
  const hipY = h * 0.105;
  const kneeY = h * 0.29;
  const footY = metrics.footY;
  const torsoTopWidth = h * 0.205;
  const globalArm = p.limbSwing * h * 0.048;
  const leftArmMotion = globalArm + p.leftArmSwing * h * 0.075;
  const rightArmMotion = globalArm + p.rightArmSwing * h * 0.075;
  const momentum = clamp(p.vx / 330, -1, 1) * h * 0.028;
  const leftLegMotion = momentum + p.leftLegSwing * h * 0.065;
  const rightLegMotion = momentum + p.rightLegSwing * h * 0.065;
  return {
    ...metrics,
    h,
    shoulderY,
    hipY,
    kneeY,
    footY,
    torsoTopWidth,
    leftElbow: {
      x: -h * 0.18 - leftArmMotion,
      y: -h * 0.005 + Math.abs(leftArmMotion) * 0.22,
    },
    rightElbow: {
      x: h * 0.18 - rightArmMotion,
      y: -h * 0.005 - Math.abs(rightArmMotion) * 0.18,
    },
    leftHand: {
      x: -h * 0.205 - leftArmMotion * 1.45,
      y: h * 0.15 - leftArmMotion * 0.24,
    },
    rightHand: {
      x: h * 0.205 - rightArmMotion * 1.45,
      y: h * 0.15 + rightArmMotion * 0.24,
    },
    leftKnee: { x: -h * 0.088 - leftLegMotion, y: kneeY },
    rightKnee: { x: h * 0.088 - rightLegMotion, y: kneeY },
    leftFoot: { x: -h * 0.105 + leftLegMotion, y: footY },
    rightFoot: { x: h * 0.105 + rightLegMotion, y: footY },
  };
}

function worldFromLocal(x, y) {
  const metrics = avatarMetrics();
  return rotatedPoint(metrics.cx, metrics.cy, x, y, state.physics.rotation);
}

function zoneBetween(name, from, to, width, priority = 1) {
  const localCenter = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  const center = worldFromLocal(localCenter.x, localCenter.y);
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  return {
    name,
    cx: center.x,
    cy: center.y,
    rx: length * 0.52 + width,
    ry: width,
    angle: Math.atan2(to.y - from.y, to.x - from.x) + state.physics.rotation,
    priority,
  };
}

function avatarZones() {
  const ragdoll = state.ragdoll;
  const nodes = ragdoll.nodes;
  const h = ragdoll.bodyHeight;
  const between = (name, aName, bName, width, priority) => {
    const a = nodes[aName];
    const b = nodes[bName];
    return {
      name,
      cx: (a.x + b.x) / 2,
      cy: (a.y + b.y) / 2,
      rx: Math.hypot(b.x - a.x, b.y - a.y) * 0.52 + width,
      ry: width,
      angle: Math.atan2(b.y - a.y, b.x - a.x),
      priority,
      nodeNames: [aName, bName],
    };
  };
  return [
    between("leftFoot", "leftFoot", "leftToe", h * 0.05, 6),
    between("rightFoot", "rightFoot", "rightToe", h * 0.05, 6),
    between("leftCalf", "leftKnee", "leftFoot", h * 0.052, 5),
    between("rightCalf", "rightKnee", "rightFoot", h * 0.052, 5),
    between("leftThigh", "leftHip", "leftKnee", h * 0.06, 4),
    between("rightThigh", "rightHip", "rightKnee", h * 0.06, 4),
    between("leftForearm", "leftElbow", "leftHand", h * 0.05, 4),
    between("rightForearm", "rightElbow", "rightHand", h * 0.05, 4),
    between("leftUpperArm", "leftShoulder", "leftElbow", h * 0.055, 3),
    between("rightUpperArm", "rightShoulder", "rightElbow", h * 0.055, 3),
    headEllipse(),
    between("torso", "chest", "pelvis", h * 0.13, 2),
  ];
}

function drawImageCover(context, image, x, y, width, height) {
  const zoom = state.crop.zoom;
  const baseScale = Math.max(width / image.width, height / image.height) * zoom;
  const sourceWidth = Math.min(image.width, width / baseScale);
  const sourceHeight = Math.min(image.height, height / baseScale);
  const maxX = Math.max(0, image.width - sourceWidth);
  const maxY = Math.max(0, image.height - sourceHeight);
  const sourceX = maxX * state.crop.x;
  const sourceY = maxY * state.crop.y;
  context.drawImage(
    image,
    sourceX,
    sourceY,
    sourceWidth,
    sourceHeight,
    x,
    y,
    width,
    height,
  );
}

function roundedRect(context, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + width, y, x + width, y + height, r);
  context.arcTo(x + width, y + height, x, y + height, r);
  context.arcTo(x, y + height, x, y, r);
  context.arcTo(x, y, x + width, y, r);
  context.closePath();
}

function drawLimb(x1, y1, x2, y2, width, color) {
  ctx.strokeStyle = "rgba(28, 28, 24, .32)";
  ctx.lineWidth = width + 7;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x1, y1 + 2);
  ctx.lineTo(x2, y2 + 2);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function drawJoint(x, y, radius, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

function drawSprite(name, x, y, width, height, rotation = 0) {
  if (!state.spriteAtlas) return;
  const source = SPRITES[name];
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.drawImage(
    state.spriteAtlas,
    source.x,
    source.y,
    source.width,
    source.height,
    -width / 2,
    -height / 2,
    width,
    height,
  );
  ctx.restore();
}

function drawSpriteSegment(name, from, to, width, lengthScale = 1.16) {
  const length = Math.hypot(to.x - from.x, to.y - from.y) * lengthScale;
  const centerX = (from.x + to.x) / 2;
  const centerY = (from.y + to.y) / 2;
  const rotation = Math.atan2(to.y - from.y, to.x - from.x) - Math.PI / 2;
  drawSprite(name, centerX, centerY, width, length, rotation);
}

function drawPhotoHead(pose) {
  const p = state.physics;
  const r = pose.headRadius;
  ctx.save();
  ctx.translate(p.headX, pose.headY);
  ctx.rotate(p.headRotation);
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.82, r * 0.75, 0, 0, Math.PI * 2);
  ctx.clip();
  ctx.filter = "saturate(.78) contrast(1.07) brightness(1.04)";
  drawImageCover(ctx, state.image, -r * 0.86, -r * 0.79, r * 1.72, r * 1.58);
  ctx.filter = "none";
  ctx.globalCompositeOperation = "soft-light";
  ctx.fillStyle = "rgba(93, 120, 236, .13)";
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.globalCompositeOperation = "source-over";

  for (const mark of state.marks) {
    const mx = -r * 0.8 + mark.x * r * 1.6;
    const my = -r * 0.72 + mark.y * r * 1.44;
    const alpha = clamp(mark.life / 11, 0, 1) * mark.strength;
    const markRadius = r * (0.2 + mark.strength * 0.14);
    const bruise = ctx.createRadialGradient(mx, my, 0, mx, my, markRadius);
    bruise.addColorStop(0, `rgba(151, 20, 35, ${0.5 * alpha})`);
    bruise.addColorStop(0.55, `rgba(239, 73, 70, ${0.26 * alpha})`);
    bruise.addColorStop(1, "rgba(239, 73, 70, 0)");
    ctx.fillStyle = bruise;
    ctx.fillRect(mx - markRadius, my - markRadius, markRadius * 2, markRadius * 2);
  }

  if (state.expression > 0.02) {
    ctx.fillStyle = `rgba(255,255,255,${state.expression * 0.16})`;
    ctx.fillRect(-r, -r, r * 2, r * 2);
  }
  ctx.restore();
}

function drawAtlasAvatar(pose) {
  const h = pose.h;
  const r = pose.headRadius;
  const leftHip = { x: -h * 0.072, y: pose.hipY };
  const rightHip = { x: h * 0.072, y: pose.hipY };
  const leftShoulder = { x: -pose.torsoTopWidth * 0.46, y: pose.shoulderY };
  const rightShoulder = { x: pose.torsoTopWidth * 0.46, y: pose.shoulderY };

  drawSpriteSegment("leftThigh", leftHip, pose.leftKnee, h * 0.135, 1.22);
  drawSpriteSegment("rightThigh", rightHip, pose.rightKnee, h * 0.135, 1.22);
  drawSpriteSegment("leftCalf", pose.leftKnee, pose.leftFoot, h * 0.115, 1.18);
  drawSpriteSegment("rightCalf", pose.rightKnee, pose.rightFoot, h * 0.115, 1.18);
  drawSprite("leftShoe", pose.leftFoot.x - h * 0.018, pose.leftFoot.y + h * 0.014, h * 0.175, h * 0.11);
  drawSprite("rightShoe", pose.rightFoot.x + h * 0.018, pose.rightFoot.y + h * 0.014, h * 0.175, h * 0.11);

  drawSpriteSegment("leftUpperArm", leftShoulder, pose.leftElbow, h * 0.115);
  drawSpriteSegment("rightUpperArm", rightShoulder, pose.rightElbow, h * 0.115);
  drawSpriteSegment("leftForearm", pose.leftElbow, pose.leftHand, h * 0.09);
  drawSpriteSegment("rightForearm", pose.rightElbow, pose.rightHand, h * 0.09);

  const torsoCenterY = (pose.shoulderY + pose.hipY) / 2 - h * 0.005;
  drawSprite("torso", 0, torsoCenterY, h * 0.34, h * 0.255);
  drawSprite("leftHand", pose.leftHand.x, pose.leftHand.y, h * 0.085, h * 0.1);
  drawSprite("rightHand", pose.rightHand.x, pose.rightHand.y, h * 0.085, h * 0.1);

  ctx.fillStyle = "#efb796";
  roundedRect(ctx, -r * 0.23, pose.headY + r * 0.68, r * 0.46, r * 0.72, r * 0.18);
  ctx.fill();
  drawPhotoHead(pose);
  const frameWidth = r * 2.9;
  const frameHeight = frameWidth * (SPRITES.head.height / SPRITES.head.width);
  drawSprite("head", state.physics.headX, pose.headY - frameHeight * 0.146, frameWidth, frameHeight, state.physics.headRotation);
}

function drawRagdollHead() {
  const nodes = state.ragdoll.nodes;
  const h = state.ragdoll.bodyHeight;
  const r = clamp(h * 0.115, 43, 66);
  const angle = Math.atan2(nodes.head.y - nodes.neck.y, nodes.head.x - nodes.neck.x) + Math.PI / 2;
  ctx.save();
  ctx.translate(nodes.head.x, nodes.head.y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.82, r * 0.75, 0, 0, Math.PI * 2);
  ctx.clip();
  ctx.filter = "saturate(.78) contrast(1.07) brightness(1.04)";
  drawImageCover(ctx, state.image, -r * 0.86, -r * 0.79, r * 1.72, r * 1.58);
  ctx.filter = "none";
  ctx.globalCompositeOperation = "soft-light";
  ctx.fillStyle = "rgba(93, 120, 236, .13)";
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.globalCompositeOperation = "source-over";
  for (const mark of state.marks) {
    const mx = -r * 0.8 + mark.x * r * 1.6;
    const my = -r * 0.72 + mark.y * r * 1.44;
    const alpha = clamp(mark.life / 11, 0, 1) * mark.strength;
    const markRadius = r * (0.2 + mark.strength * 0.14);
    const bruise = ctx.createRadialGradient(mx, my, 0, mx, my, markRadius);
    bruise.addColorStop(0, `rgba(151, 20, 35, ${0.5 * alpha})`);
    bruise.addColorStop(0.55, `rgba(239, 73, 70, ${0.26 * alpha})`);
    bruise.addColorStop(1, "rgba(239, 73, 70, 0)");
    ctx.fillStyle = bruise;
    ctx.fillRect(mx - markRadius, my - markRadius, markRadius * 2, markRadius * 2);
  }
  ctx.restore();

  const frameWidth = r * 2.9;
  const frameHeight = frameWidth * (SPRITES.head.height / SPRITES.head.width);
  const offset = frameHeight * 0.146;
  const frameX = nodes.head.x + Math.sin(angle) * offset;
  const frameY = nodes.head.y - Math.cos(angle) * offset;
  drawSprite("head", frameX, frameY, frameWidth, frameHeight, angle);
}

function drawRagdollPuppet() {
  if (!state.spriteAtlas || !state.ragdoll) {
    drawPuppet();
    return;
  }
  const nodes = state.ragdoll.nodes;
  const h = state.ragdoll.bodyHeight;
  const segmentAngle = (a, b) => Math.atan2(b.y - a.y, b.x - a.x) - Math.PI / 2;

  const feetCenterX = (nodes.leftToe.x + nodes.rightToe.x) / 2;
  ctx.save();
  ctx.fillStyle = `rgba(32, 31, 27, ${0.08 + state.ragdoll.balance * 0.08})`;
  ctx.beginPath();
  ctx.ellipse(feetCenterX, state.ragdoll.floor + 7, h * 0.18, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  drawSpriteSegment("leftThigh", nodes.leftHip, nodes.leftKnee, h * 0.135, 1.2);
  drawSpriteSegment("rightThigh", nodes.rightHip, nodes.rightKnee, h * 0.135, 1.2);
  const leftCalfEnd = {
    x: nodes.leftKnee.x + (nodes.leftFoot.x - nodes.leftKnee.x) * 0.68,
    y: nodes.leftKnee.y + (nodes.leftFoot.y - nodes.leftKnee.y) * 0.68,
  };
  const rightCalfEnd = {
    x: nodes.rightKnee.x + (nodes.rightFoot.x - nodes.rightKnee.x) * 0.68,
    y: nodes.rightKnee.y + (nodes.rightFoot.y - nodes.rightKnee.y) * 0.68,
  };
  drawSpriteSegment("leftCalf", nodes.leftKnee, leftCalfEnd, h * 0.115, 1);
  drawSpriteSegment("rightCalf", nodes.rightKnee, rightCalfEnd, h * 0.115, 1);
  const leftSoleAngle = Math.atan2(
    nodes.leftToe.y - nodes.leftFoot.y,
    nodes.leftToe.x - nodes.leftFoot.x,
  ) - Math.PI;
  const rightSoleAngle = Math.atan2(
    nodes.rightToe.y - nodes.rightFoot.y,
    nodes.rightToe.x - nodes.rightFoot.x,
  );
  const leftShoeX = (nodes.leftFoot.x + nodes.leftToe.x) / 2 + Math.sin(leftSoleAngle) * h * 0.038;
  const leftShoeY = (nodes.leftFoot.y + nodes.leftToe.y) / 2 - Math.cos(leftSoleAngle) * h * 0.038;
  const rightShoeX = (nodes.rightFoot.x + nodes.rightToe.x) / 2 + Math.sin(rightSoleAngle) * h * 0.038;
  const rightShoeY = (nodes.rightFoot.y + nodes.rightToe.y) / 2 - Math.cos(rightSoleAngle) * h * 0.038;
  drawSprite("leftShoe", leftShoeX, leftShoeY, h * 0.165, h * 0.095, leftSoleAngle);
  drawSprite("rightShoe", rightShoeX, rightShoeY, h * 0.165, h * 0.095, rightSoleAngle);

  drawSpriteSegment("leftUpperArm", nodes.leftShoulder, nodes.leftElbow, h * 0.115);
  drawSpriteSegment("rightUpperArm", nodes.rightShoulder, nodes.rightElbow, h * 0.115);
  drawSpriteSegment("leftForearm", nodes.leftElbow, nodes.leftHand, h * 0.09);
  drawSpriteSegment("rightForearm", nodes.rightElbow, nodes.rightHand, h * 0.09);

  const torsoAngle = segmentAngle(nodes.chest, nodes.pelvis);
  const torsoLength = Math.hypot(nodes.pelvis.x - nodes.chest.x, nodes.pelvis.y - nodes.chest.y);
  const torsoDownX = (nodes.pelvis.x - nodes.chest.x) / torsoLength;
  const torsoDownY = (nodes.pelvis.y - nodes.chest.y) / torsoLength;
  const torsoX = (nodes.chest.x + nodes.pelvis.x) / 2 - torsoDownX * h * 0.05;
  const torsoY = (nodes.chest.y + nodes.pelvis.y) / 2 - torsoDownY * h * 0.05;
  drawSprite("torso", torsoX, torsoY, h * 0.34, torsoLength * 1.28, torsoAngle);
  drawSprite("leftHand", nodes.leftHand.x, nodes.leftHand.y, h * 0.085, h * 0.1, segmentAngle(nodes.leftElbow, nodes.leftHand));
  drawSprite("rightHand", nodes.rightHand.x, nodes.rightHand.y, h * 0.085, h * 0.1, segmentAngle(nodes.rightElbow, nodes.rightHand));

  drawRagdollHead();
}

function drawPuppet() {
  const p = state.physics;
  const pose = avatarPose();
  const { h, headRadius: r, cx, cy, headY, footY, shoulderY, hipY, torsoTopWidth } = pose;
  const torsoBottomWidth = h * 0.145;
  const skin = "#efb796";
  const shirt = "#405ad5";
  const shirtLight = "#5f78ec";
  const trousers = "#292a32";

  ctx.save();
  ctx.translate(cx, cy);

  ctx.save();
  ctx.rotate(p.rotation * 0.35);
  ctx.scale(1 + Math.abs(p.rotation) * 0.08, 1);
  ctx.fillStyle = "rgba(32, 31, 27, .16)";
  ctx.beginPath();
  ctx.ellipse(0, footY + 11, h * 0.19, 16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.rotate(p.rotation);
  ctx.scale(p.scaleX, p.scaleY);

  if (state.spriteAtlas) {
    drawAtlasAvatar(pose);
    ctx.restore();
    return;
  }

  // Legs sit behind the torso and react in the opposite direction of momentum.
  drawLimb(-h * 0.072, hipY, pose.leftKnee.x, pose.leftKnee.y, h * 0.105, trousers);
  drawLimb(pose.leftKnee.x, pose.leftKnee.y, pose.leftFoot.x, pose.leftFoot.y, h * 0.085, trousers);
  drawLimb(h * 0.072, hipY, pose.rightKnee.x, pose.rightKnee.y, h * 0.105, trousers);
  drawLimb(pose.rightKnee.x, pose.rightKnee.y, pose.rightFoot.x, pose.rightFoot.y, h * 0.085, trousers);

  // Shoes retain a little direction, which makes a thrown avatar feel heavier.
  ctx.fillStyle = "#f2eee3";
  roundedRect(ctx, pose.leftFoot.x - h * 0.075, pose.leftFoot.y - h * 0.025, h * 0.14, h * 0.07, h * 0.028);
  ctx.fill();
  roundedRect(ctx, pose.rightFoot.x - h * 0.055, pose.rightFoot.y - h * 0.025, h * 0.14, h * 0.07, h * 0.028);
  ctx.fill();
  ctx.strokeStyle = "#25251f";
  ctx.lineWidth = h * 0.012;
  ctx.beginPath();
  ctx.moveTo(pose.leftFoot.x - h * 0.065, pose.leftFoot.y + h * 0.017);
  ctx.lineTo(pose.leftFoot.x + h * 0.055, pose.leftFoot.y + h * 0.017);
  ctx.moveTo(pose.rightFoot.x - h * 0.045, pose.rightFoot.y + h * 0.017);
  ctx.lineTo(pose.rightFoot.x + h * 0.075, pose.rightFoot.y + h * 0.017);
  ctx.stroke();

  // Arms are separate pieces so impact can travel from the head into the body.
  drawLimb(-torsoTopWidth * 0.48, shoulderY, pose.leftElbow.x, pose.leftElbow.y, h * 0.078, shirtLight);
  drawLimb(pose.leftElbow.x, pose.leftElbow.y, pose.leftHand.x, pose.leftHand.y, h * 0.064, shirtLight);
  drawLimb(torsoTopWidth * 0.48, shoulderY, pose.rightElbow.x, pose.rightElbow.y, h * 0.078, shirtLight);
  drawLimb(pose.rightElbow.x, pose.rightElbow.y, pose.rightHand.x, pose.rightHand.y, h * 0.064, shirtLight);
  drawJoint(pose.leftHand.x, pose.leftHand.y, h * 0.04, skin);
  drawJoint(pose.rightHand.x, pose.rightHand.y, h * 0.04, skin);

  // Torso.
  ctx.save();
  ctx.shadowColor = "rgba(27, 27, 23, .25)";
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 5;
  ctx.fillStyle = shirt;
  ctx.beginPath();
  ctx.moveTo(-torsoTopWidth / 2, shoulderY);
  ctx.quadraticCurveTo(-torsoTopWidth * 0.62, shoulderY + h * 0.07, -torsoBottomWidth / 2, hipY);
  ctx.quadraticCurveTo(0, hipY + h * 0.035, torsoBottomWidth / 2, hipY);
  ctx.quadraticCurveTo(torsoTopWidth * 0.62, shoulderY + h * 0.07, torsoTopWidth / 2, shoulderY);
  ctx.quadraticCurveTo(0, shoulderY - h * 0.055, -torsoTopWidth / 2, shoulderY);
  ctx.fill();
  ctx.restore();

  // Hoodie details visually connect the vector body to the sticker-like portrait.
  ctx.strokeStyle = "rgba(242, 238, 227, .78)";
  ctx.lineWidth = h * 0.009;
  ctx.beginPath();
  ctx.moveTo(-h * 0.025, shoulderY + h * 0.035);
  ctx.lineTo(-h * 0.018, shoulderY + h * 0.12);
  ctx.moveTo(h * 0.025, shoulderY + h * 0.035);
  ctx.lineTo(h * 0.018, shoulderY + h * 0.12);
  ctx.stroke();
  ctx.strokeStyle = "rgba(26, 26, 23, .22)";
  ctx.lineWidth = h * 0.011;
  ctx.beginPath();
  ctx.arc(0, hipY - h * 0.055, h * 0.06, 0.1, Math.PI - 0.1);
  ctx.stroke();

  ctx.fillStyle = "rgba(216, 255, 88, .9)";
  ctx.beginPath();
  ctx.arc(0, shoulderY + h * 0.095, h * 0.025, 0, Math.PI * 2);
  ctx.fill();

  // Neck connects the face to the articulated body.
  ctx.fillStyle = skin;
  roundedRect(ctx, -r * 0.27, headY + r * 0.64, r * 0.54, r * 0.82, r * 0.18);
  ctx.fill();

  // Uploaded image becomes the head while the rest remains a full-body puppet.
  ctx.save();
  ctx.translate(p.headX, headY);
  ctx.rotate(p.headRotation);
  // Ears and an off-white sticker edge make the photo read as one avatar head.
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.ellipse(-r * 0.92, 0, r * 0.21, r * 0.31, -0.08, 0, Math.PI * 2);
  ctx.ellipse(r * 0.92, 0, r * 0.21, r * 0.31, 0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.02, r * 1.09, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#f2eee3";
  ctx.fill();
  ctx.strokeStyle = "#25251f";
  ctx.lineWidth = 7;
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(0, 0, r * 0.91, r * 0.98, 0, 0, Math.PI * 2);
  ctx.clip();
  ctx.filter = "saturate(.74) contrast(1.08) brightness(1.04)";
  drawImageCover(ctx, state.image, -r, -r, r * 2, r * 2);
  ctx.filter = "none";
  ctx.globalCompositeOperation = "soft-light";
  ctx.fillStyle = "rgba(216, 255, 88, .12)";
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.globalCompositeOperation = "source-over";

  const vignette = ctx.createRadialGradient(0, 0, r * 0.18, 0, 0, r);
  vignette.addColorStop(0.55, "rgba(0,0,0,0)");
  vignette.addColorStop(1, "rgba(14,14,10,.22)");
  ctx.fillStyle = vignette;
  ctx.fillRect(-r, -r, r * 2, r * 2);

  for (const mark of state.marks) {
    const mx = -r + mark.x * r * 2;
    const my = -r + mark.y * r * 2;
    const alpha = clamp(mark.life / 11, 0, 1) * mark.strength;
    const markRadius = r * (0.22 + mark.strength * 0.16);
    const bruise = ctx.createRadialGradient(mx, my, 0, mx, my, markRadius);
    bruise.addColorStop(0, `rgba(184, 34, 38, ${0.38 * alpha})`);
    bruise.addColorStop(0.52, `rgba(224, 70, 57, ${0.22 * alpha})`);
    bruise.addColorStop(1, "rgba(224, 70, 57, 0)");
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(mark.angle);
    ctx.scale(1.45, 0.72);
    ctx.translate(-mx, -my);
    ctx.fillStyle = bruise;
    ctx.fillRect(mx - markRadius, my - markRadius, markRadius * 2, markRadius * 2);
    ctx.restore();
  }

  if (state.expression > 0.02) {
    ctx.fillStyle = `rgba(255,255,255,${state.expression * 0.18})`;
    ctx.fillRect(-r, -r, r * 2, r * 2);
  }
  ctx.restore();

  ctx.strokeStyle = "rgba(255,255,255,.28)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(p.headX, headY, r * 0.91, r * 0.98, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawBodyMarks() {
  const zones = avatarZones();
  for (const mark of state.bodyMarks) {
    const zone = zones.find((candidate) => candidate.name === mark.zoneName);
    if (!zone) continue;
    const zoneAngle = zone.angle || 0;
    const localX = mark.nx * zone.rx;
    const localY = mark.ny * zone.ry;
    const x = zone.cx + localX * Math.cos(zoneAngle) - localY * Math.sin(zoneAngle);
    const y = zone.cy + localX * Math.sin(zoneAngle) + localY * Math.cos(zoneAngle);
    const alpha = clamp(mark.life / 14, 0, 1) * mark.strength;
    const radius = clamp(Math.min(zone.rx, zone.ry) * 0.72, 9, 25);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(zoneAngle + mark.angle);

    const bruise = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
    if (mark.type === "scuff") {
      bruise.addColorStop(0, `rgba(35, 31, 35, ${0.5 * alpha})`);
      bruise.addColorStop(0.5, `rgba(94, 50, 58, ${0.3 * alpha})`);
      bruise.addColorStop(1, "rgba(94, 50, 58, 0)");
    } else {
      bruise.addColorStop(0, `rgba(164, 24, 43, ${0.52 * alpha})`);
      bruise.addColorStop(0.58, `rgba(244, 78, 72, ${0.28 * alpha})`);
      bruise.addColorStop(1, "rgba(244, 78, 72, 0)");
    }
    ctx.save();
    ctx.scale(1.45, 0.7);
    ctx.fillStyle = bruise;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = mark.type === "scuff"
      ? `rgba(34, 30, 31, ${0.52 * alpha})`
      : `rgba(116, 16, 30, ${0.45 * alpha})`;
    ctx.lineWidth = Math.max(1.2, radius * 0.09);
    ctx.lineCap = "round";
    for (let line = -1; line <= 1; line += 1) {
      ctx.beginPath();
      ctx.moveTo(-radius * 0.52, line * radius * 0.19);
      ctx.quadraticCurveTo(0, line * radius * 0.12 - radius * 0.08, radius * 0.48, line * radius * 0.15);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawEffects() {
  drawBodyMarks();
  for (const ripple of state.ripples) {
    ctx.beginPath();
    ctx.arc(ripple.x, ripple.y, ripple.radius, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(${ripple.color}, ${ripple.life * 0.62})`;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  for (const particle of state.particles) {
    ctx.save();
    ctx.translate(particle.x, particle.y);
    ctx.rotate(particle.rotation);
    ctx.globalAlpha = clamp(particle.life, 0, 1);
    if (particle.type === "heart") {
      ctx.fillStyle = "#ff705e";
      ctx.font = `${particle.size}px Georgia`;
      ctx.fillText("♥", 0, 0);
    } else {
      ctx.fillStyle = particle.color;
      ctx.fillRect(-particle.size / 2, -particle.size / 2, particle.size, particle.size * 0.35);
    }
    ctx.restore();
  }
}

function updatePhysics(dt) {
  const gesture = state.gesture;
  const now = performance.now();

  if (
    gesture &&
    !gesture.grabbed &&
    !gesture.slapped &&
    gesture.insideAtStart &&
    now - gesture.downAt > 360 &&
    gesture.distance < 18
  ) {
    gesture.grabbed = true;
    const grabNode = nearestNode(
      state.ragdoll,
      gesture.current,
      gesture.startZone.nodeNames,
    );
    gesture.grabNode = grabNode.name;
    setGrab(state.ragdoll, grabNode.name, gesture.current, gesture.velocity);
    disableBalance(state.ragdoll, 600, now);
    canvas.classList.add("is-grabbing");
    showToast(`抓住${zoneDisplayName(gesture.startZone.name)}了——其他關節會被拉動`);
    playGrabSound();
  }
  if (gesture?.grabbed) moveGrab(state.ragdoll, gesture.current, gesture.velocity);
  stepRagdoll(state.ragdoll, dt, now);

  if (state.ragdoll.balance < 0.12) state.wasDown = true;
  if (state.wasDown && state.ragdoll.balance > 0.88) {
    state.wasDown = false;
    showToast("重新找回重心，站起來了");
  }
  state.expression += (0 - state.expression) * 6 * dt;

  state.irritation = Math.max(0, state.irritation - dt * 0.75);
  state.mood += (50 - state.mood) * dt * 0.025;
  moodText.textContent = moodLabel(state.mood, state.irritation);

  for (const mark of state.marks) mark.life -= dt;
  state.marks = state.marks.filter((mark) => mark.life > 0);
  for (const mark of state.bodyMarks) mark.life -= dt;
  state.bodyMarks = state.bodyMarks.filter((mark) => mark.life > 0);

  for (const ripple of state.ripples) {
    ripple.radius += dt * 95;
    ripple.life -= dt * 1.8;
  }
  state.ripples = state.ripples.filter((ripple) => ripple.life > 0);

  for (const particle of state.particles) {
    particle.vy += particle.type === "heart" ? -7 * dt : 155 * dt;
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.rotation += particle.spin * dt;
    particle.life -= dt * (particle.type === "heart" ? 0.72 : 1.15);
  }
  state.particles = state.particles.filter((particle) => particle.life > 0);

}

function render(now) {
  const dt = Math.min((now - state.lastTime) / 1000, 0.035);
  state.lastTime = now;
  updatePhysics(dt);

  ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
  ctx.clearRect(0, 0, state.width, state.height);

  ctx.fillStyle = "rgba(38, 38, 32, .10)";
  ctx.font = "600 11px system-ui";
  ctx.textAlign = "center";
  ctx.letterSpacing = "2px";
  ctx.fillText("TOUCH / HOLD / SWIPE", state.width / 2, state.height - 58);

  drawRagdollPuppet();
  drawEffects();
  requestAnimationFrame(render);
}

function pointerPosition(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
    time: performance.now(),
  };
}

function showToast(message) {
  actionToast.textContent = message;
  actionToast.classList.add("show");
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => actionToast.classList.remove("show"), 1200);
}

function ensureAudio() {
  if (!soundToggle.checked) return null;
  if (!state.audio) {
    state.audio = new AudioContext();
  }
  if (state.audio.state === "suspended") state.audio.resume();
  return state.audio;
}

function playSlapSound(strength) {
  const audio = ensureAudio();
  if (!audio) return;
  const duration = 0.1 + strength * 0.07;
  const size = Math.floor(audio.sampleRate * duration);
  const buffer = audio.createBuffer(1, size, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < size; i += 1) {
    const envelope = Math.pow(1 - i / size, 3.4);
    data[i] = (Math.random() * 2 - 1) * envelope;
  }
  const source = audio.createBufferSource();
  const filter = audio.createBiquadFilter();
  const gain = audio.createGain();
  source.buffer = buffer;
  filter.type = "bandpass";
  filter.frequency.value = 520 + strength * 720;
  filter.Q.value = 0.8;
  gain.gain.value = 0.12 + strength * 0.24;
  source.connect(filter).connect(gain).connect(audio.destination);
  source.start();
}

function playTone(frequency, duration, volume = 0.06, type = "sine") {
  const audio = ensureAudio();
  if (!audio) return;
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, audio.currentTime);
  gain.gain.setValueAtTime(volume, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + duration);
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start();
  oscillator.stop(audio.currentTime + duration);
}

function playGrabSound() {
  playTone(155, 0.12, 0.045, "triangle");
}

function playTripSound(strength) {
  playTone(92 + strength * 22, 0.24, 0.08, "sawtooth");
  setTimeout(() => playTone(58, 0.3, 0.06, "triangle"), 70);
}

function spawnImpactParticles(x, y, direction, strength) {
  const count = Math.round(5 + strength * 8);
  for (let i = 0; i < count; i += 1) {
    state.particles.push({
      type: "impact",
      x,
      y,
      vx: direction * (55 + Math.random() * 150) + (Math.random() - 0.5) * 80,
      vy: -45 - Math.random() * 160,
      size: 4 + Math.random() * 9,
      color: i % 2 ? "#ff705e" : "#d8ff58",
      life: 0.65 + Math.random() * 0.35,
      rotation: Math.random() * Math.PI,
      spin: (Math.random() - 0.5) * 9,
    });
  }
}

function triggerSlap(point, velocity) {
  const strength = remap(velocity.speed, 720, 2400, 0.35, 1) * state.intensity;
  const direction = Math.sign(velocity.vx || 1);
  const face = headEllipse();
  applyImpulse(state.ragdoll, "head", velocity.vx, velocity.vy, strength * 0.92);
  applyImpulse(state.ragdoll, "neck", velocity.vx, velocity.vy, strength * 0.28);
  disableBalance(state.ragdoll, 180 + strength * 180, performance.now());
  state.expression = 1;
  state.irritation = clamp(state.irritation + 12 + strength * 14, 0, 100);
  state.mood = clamp(state.mood - 5 * strength, 0, 100);

  state.marks.push({
    x: clamp((point.x - (face.cx - face.rx)) / (face.rx * 2), 0.2, 0.8),
    y: clamp((point.y - (face.cy - face.ry)) / (face.ry * 2), 0.25, 0.75),
    angle: Math.atan2(velocity.vy, velocity.vx),
    strength: clamp(strength, 0.3, 1),
    life: 11,
  });
  state.ripples.push({ x: point.x, y: point.y, radius: 12, life: 1, color: "255, 91, 76" });
  spawnImpactParticles(point.x, point.y, direction, strength);
  playSlapSound(strength);

  const messages = strength > 0.9
    ? ["喂！很痛耶！", "整個被你打歪了", "這巴掌有認真喔"]
    : ["欸！幹嘛啦", "有感覺喔", "被你拍了一下"];
  showToast(messages[Math.floor(Math.random() * messages.length)]);
}

function zoneDisplayName(zoneName) {
  if (zoneName === "head") return "頭";
  if (zoneName === "torso") return "身體";
  const side = zoneName?.startsWith("left") ? "左" : zoneName?.startsWith("right") ? "右" : "";
  if (zoneName?.includes("Arm") || zoneName?.includes("Forearm")) return `${side}手`;
  if (zoneName?.includes("Thigh") || zoneName?.includes("Calf")) return `${side}腿`;
  if (zoneName?.includes("Foot")) return `${side}腳`;
  return "角色";
}

function addBodyMark(zoneName, point, velocity, strength) {
  const zone = avatarZones().find((candidate) => candidate.name === zoneName);
  if (!zone || zoneName === "head") return;
  const angle = zone.angle || 0;
  const dx = point.x - zone.cx;
  const dy = point.y - zone.cy;
  const localX = dx * Math.cos(-angle) - dy * Math.sin(-angle);
  const localY = dx * Math.sin(-angle) + dy * Math.cos(-angle);
  state.bodyMarks.push({
    zoneName,
    nx: clamp(localX / zone.rx, -0.72, 0.72),
    ny: clamp(localY / zone.ry, -0.72, 0.72),
    angle: Math.atan2(velocity.vy, velocity.vx) - angle,
    strength: clamp(strength, 0.35, 1),
    type: /Thigh|Calf|Foot/.test(zoneName) ? "scuff" : "welt",
    life: 14,
  });
  if (state.bodyMarks.length > 18) state.bodyMarks.shift();
}

function triggerTrip(point, velocity, zoneName) {
  const strength = remap(velocity.speed, 720, 2200, 0.45, 1) * state.intensity;
  const direction = Math.sign(velocity.vx || (zoneName.startsWith("left") ? -1 : 1));
  const zone = avatarZones().find((candidate) => candidate.name === zoneName);
  applyImpulse(state.ragdoll, zone.nodeNames, velocity.vx, velocity.vy - 80, strength);
  applyImpulse(state.ragdoll, ["chest", "head"], -velocity.vx, 30, strength * 0.1);
  disableBalance(state.ragdoll, 2200 + strength * 1100, performance.now());
  state.irritation = clamp(state.irritation + 8 + strength * 7, 0, 100);
  state.mood = clamp(state.mood - strength * 4, 0, 100);
  addBodyMark(zoneName, point, velocity, strength);
  state.ripples.push({ x: point.x, y: point.y, radius: 8, life: 1, color: "55, 54, 47" });
  spawnImpactParticles(point.x, point.y, direction, strength * 0.75);
  playTripSound(strength);
  showToast(strength > 0.85 ? "掃到腳！整個人失去平衡" : "腳被絆到，站不穩了");
}

function triggerArmSweep(point, velocity, zoneName) {
  const strength = remap(velocity.speed, 720, 2200, 0.4, 1) * state.intensity;
  const direction = Math.sign(velocity.vx || 1);
  const zone = avatarZones().find((candidate) => candidate.name === zoneName);
  applyImpulse(state.ragdoll, zone.nodeNames, velocity.vx, velocity.vy, strength * 0.92);
  disableBalance(state.ragdoll, 120 + strength * 100, performance.now());
  state.irritation = clamp(state.irritation + 4 + strength * 4, 0, 100);
  addBodyMark(zoneName, point, velocity, strength);
  state.ripples.push({ x: point.x, y: point.y, radius: 7, life: 1, color: "64, 90, 213" });
  spawnImpactParticles(point.x, point.y, direction, strength * 0.42);
  playTone(145 + strength * 35, 0.12, 0.045, "triangle");
  showToast(`${zoneDisplayName(zoneName)}被掃開了`);
}

function triggerTorsoSweep(point, velocity) {
  const strength = remap(velocity.speed, 720, 2200, 0.4, 1) * state.intensity;
  const direction = Math.sign(velocity.vx || 1);
  applyImpulse(state.ragdoll, ["chest", "pelvis"], velocity.vx, velocity.vy, strength * 0.7);
  disableBalance(state.ragdoll, 220 + strength * 220, performance.now());
  state.irritation = clamp(state.irritation + 6 + strength * 5, 0, 100);
  addBodyMark("torso", point, velocity, strength);
  state.ripples.push({ x: point.x, y: point.y, radius: 9, life: 1, color: "64, 90, 213" });
  spawnImpactParticles(point.x, point.y, direction, strength * 0.58);
  playSlapSound(strength * 0.62);
  showToast(strength > 0.85 ? "身體被撞得踉蹌了好幾步" : "被你推得晃了一下");
}

function triggerBodySweep(hit, velocity) {
  const zoneName = hit.zone.name;
  if (zoneName === "head") triggerSlap(hit.point, velocity);
  else if (/Foot|Calf|Thigh/.test(zoneName)) {
    triggerTrip(hit.point, velocity, zoneName);
  } else if (/Arm|Forearm/.test(zoneName)) triggerArmSweep(hit.point, velocity, zoneName);
  else triggerTorsoSweep(hit.point, velocity);
}

function triggerPet(point, zoneName) {
  const now = performance.now();
  if (now - state.lastPetAt < 170) return;
  state.lastPetAt = now;
  state.mood = clamp(state.mood + 2.8, 0, 100);
  state.irritation = clamp(state.irritation - 4.5, 0, 100);
  const zone = avatarZones().find((candidate) => candidate.name === zoneName);
  if (zone) {
    applyImpulse(
      state.ragdoll,
      zone.nodeNames[zone.nodeNames.length - 1],
      (Math.random() - 0.5) * 45,
      -28,
      0.22,
    );
  }
  state.particles.push({
    type: "heart",
    x: point.x + (Math.random() - 0.5) * 24,
    y: point.y,
    vx: (Math.random() - 0.5) * 24,
    vy: -34 - Math.random() * 28,
    size: 18 + Math.random() * 8,
    life: 1,
    rotation: (Math.random() - 0.5) * 0.35,
    spin: (Math.random() - 0.5) * 0.6,
  });
  const calmMessage = zoneName === "head" ? "嗯…摸頭很舒服" : `輕輕摸了摸${zoneDisplayName(zoneName)}`;
  showToast(state.irritation > 35 ? "還在生氣，但有好一點" : calmMessage);
  playTone(420 + Math.random() * 90, 0.18, 0.025, "sine");
}

function triggerPoke(point, zoneName) {
  const zone = avatarZones().find((candidate) => candidate.name === zoneName);
  const direction = Math.sign(point.x - state.ragdoll.origin.x || 1);
  applyImpulse(state.ragdoll, zone.nodeNames, direction * 130, 45, 0.32 * state.intensity);
  disableBalance(state.ragdoll, 90, performance.now());
  state.irritation = clamp(state.irritation + 3, 0, 100);
  state.ripples.push({ x: point.x, y: point.y, radius: 4, life: 1, color: "45, 45, 38" });
  showToast(`戳了一下${zoneDisplayName(zoneName)}`);
  playTone(180, 0.08, 0.045, "square");
}

canvas.addEventListener("pointerdown", (event) => {
  const point = pointerPosition(event);
  const startZone = zoneAtPoint(point, avatarZones());
  canvas.setPointerCapture(event.pointerId);
  state.gesture = {
    pointerId: event.pointerId,
    downAt: performance.now(),
    start: point,
    previous: point,
    current: point,
    velocity: { vx: 0, vy: 0, speed: 0 },
    distance: 0,
    petDistance: 0,
    slapped: false,
    grabbed: false,
    startZone,
    insideAtStart: Boolean(startZone),
  };
});

canvas.addEventListener("pointermove", (event) => {
  const gesture = state.gesture;
  if (!gesture || gesture.pointerId !== event.pointerId) return;
  const point = pointerPosition(event);
  const velocity = gestureVelocity(gesture.previous, point);
  const stepDistance = Math.hypot(point.x - gesture.previous.x, point.y - gesture.previous.y);
  gesture.distance += stepDistance;
  gesture.petDistance += stepDistance;
  gesture.velocity = velocity;
  gesture.current = point;

  const zoneHit = zoneAlongSegment(gesture.previous, point, avatarZones());
  if (!gesture.grabbed && !gesture.slapped && velocity.speed > 720 && zoneHit) {
    gesture.slapped = true;
    triggerBodySweep(zoneHit, velocity);
  } else if (
    !gesture.grabbed &&
    !gesture.slapped &&
    velocity.speed >= 35 &&
    velocity.speed < 560 &&
    zoneAtPoint(point, avatarZones()) &&
    gesture.petDistance > 44
  ) {
    gesture.petDistance = 0;
    triggerPet(point, zoneAtPoint(point, avatarZones()).name);
  }
  gesture.previous = point;
});

function endGesture(event) {
  const gesture = state.gesture;
  if (!gesture || gesture.pointerId !== event.pointerId) return;
  const duration = performance.now() - gesture.downAt;
  if (gesture.grabbed) {
    releaseGrab(state.ragdoll, {
      vx: clamp(gesture.velocity.vx, -1500, 1500),
      vy: clamp(gesture.velocity.vy, -1500, 1500),
    });
    disableBalance(state.ragdoll, 500, performance.now());
    showToast("放手——慣性會從這個關節傳遍全身");
  } else if (!gesture.slapped && duration < 280 && gesture.distance < 16 && gesture.insideAtStart) {
    triggerPoke(gesture.current, gesture.startZone.name);
  }
  canvas.classList.remove("is-grabbing");
  state.gesture = null;
}

canvas.addEventListener("pointerup", endGesture);
canvas.addEventListener("pointercancel", endGesture);

uploadButton.addEventListener("click", () => photoInput.click());

photoInput.addEventListener("change", async () => {
  const [file] = photoInput.files;
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    fileStatus.textContent = "這個檔案不是圖片";
    return;
  }
  if (file.size > 20 * 1024 * 1024) {
    fileStatus.textContent = "圖片請小於 20 MB";
    return;
  }

  const objectUrl = URL.createObjectURL(file);
  const image = new Image();
  image.decoding = "async";
  image.onload = () => {
    if (state.imageUrl) URL.revokeObjectURL(state.imageUrl);
    state.imageUrl = objectUrl;
    state.image = image;
    state.crop = { zoom: 1, x: 0.5, y: 0.5 };
    state.marks = [];
    state.bodyMarks = [];
    state.mood = 50;
    state.irritation = 0;
    state.ragdoll = createRagdoll(state.width, state.height);
    syncCropControls();
    fileStatus.textContent = file.name;
    showToast("角色換好了，摸摸看");
  };
  image.onerror = () => {
    URL.revokeObjectURL(objectUrl);
    fileStatus.textContent = "無法讀取這張圖片";
  };
  image.src = objectUrl;
});

function positionLabel(value, before, after) {
  if (value < 42) return before;
  if (value > 58) return after;
  return "置中";
}

function syncCropControls() {
  zoomRange.value = Math.round(state.crop.zoom * 100);
  xRange.value = Math.round(state.crop.x * 100);
  yRange.value = Math.round(state.crop.y * 100);
  zoomValue.textContent = `${zoomRange.value}%`;
  xValue.textContent = positionLabel(Number(xRange.value), "偏左", "偏右");
  yValue.textContent = positionLabel(Number(yRange.value), "偏上", "偏下");
}

zoomRange.addEventListener("input", () => {
  state.crop.zoom = Number(zoomRange.value) / 100;
  zoomValue.textContent = `${zoomRange.value}%`;
});

xRange.addEventListener("input", () => {
  state.crop.x = Number(xRange.value) / 100;
  xValue.textContent = positionLabel(Number(xRange.value), "偏左", "偏右");
});

yRange.addEventListener("input", () => {
  state.crop.y = Number(yRange.value) / 100;
  yValue.textContent = positionLabel(Number(yRange.value), "偏上", "偏下");
});

resetCrop.addEventListener("click", () => {
  state.crop = { zoom: 1, x: 0.5, y: 0.5 };
  syncCropControls();
  showToast("構圖已經重設");
});

document.querySelectorAll("[data-intensity]").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelectorAll("[data-intensity]").forEach((item) => item.classList.remove("active"));
    button.classList.add("active");
    state.intensity = Number(button.dataset.intensity);
    showToast(`反應切換為「${button.textContent}」`);
  });
});

clearMarks.addEventListener("click", () => {
  state.marks = [];
  state.bodyMarks = [];
  state.irritation = 0;
  state.mood = Math.max(50, state.mood);
  state.ragdoll = createRagdoll(state.width, state.height);
  state.wasDown = false;
  showToast("好多了，重新開始吧");
  playTone(330, 0.22, 0.035, "sine");
});

window.addEventListener("resize", resizeCanvas);
window.addEventListener("beforeunload", () => {
  if (state.imageUrl) URL.revokeObjectURL(state.imageUrl);
});

resizeCanvas();
syncCropControls();
showToast("慢慢摸，或快速掃過不同關節");
requestAnimationFrame(render);
