export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function remap(value, inMin, inMax, outMin, outMax) {
  if (inMax === inMin) return outMin;
  const t = clamp((value - inMin) / (inMax - inMin), 0, 1);
  return outMin + (outMax - outMin) * t;
}

export function hitEllipse(point, ellipse) {
  if (!ellipse.rx || !ellipse.ry) return false;
  const dx = point.x - ellipse.cx;
  const dy = point.y - ellipse.cy;
  const angle = -(ellipse.angle || 0);
  const localX = dx * Math.cos(angle) - dy * Math.sin(angle);
  const localY = dx * Math.sin(angle) + dy * Math.cos(angle);
  const nx = localX / ellipse.rx;
  const ny = localY / ellipse.ry;
  return nx * nx + ny * ny <= 1;
}

export function segmentHitsEllipse(from, to, ellipse) {
  const steps = Math.max(2, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 16));
  for (let index = 0; index <= steps; index += 1) {
    const t = index / steps;
    if (
      hitEllipse(
        {
          x: from.x + (to.x - from.x) * t,
          y: from.y + (to.y - from.y) * t,
        },
        ellipse,
      )
    ) {
      return true;
    }
  }
  return false;
}

export function zoneAtPoint(point, zones) {
  return zones.find((zone) => hitEllipse(point, zone)) || null;
}

export function zoneAlongSegment(from, to, zones) {
  const steps = Math.max(3, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 10));
  const hits = new Map();
  for (let index = 0; index <= steps; index += 1) {
    const t = index / steps;
    const point = {
      x: from.x + (to.x - from.x) * t,
      y: from.y + (to.y - from.y) * t,
    };
    const zone = zoneAtPoint(point, zones);
    if (zone) {
      const current = hits.get(zone.name) || { zone, count: 0, point };
      current.count += 1;
      current.point = point;
      hits.set(zone.name, current);
    }
  }
  return [...hits.values()].sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return (b.zone.priority || 0) - (a.zone.priority || 0);
  })[0] || null;
}

export function gestureVelocity(previous, current) {
  const elapsedSeconds = Math.max((current.time - previous.time) / 1000, 0.008);
  const vx = (current.x - previous.x) / elapsedSeconds;
  const vy = (current.y - previous.y) / elapsedSeconds;
  return { vx, vy, speed: Math.hypot(vx, vy) };
}

export function moodLabel(mood, irritation) {
  if (irritation >= 76) return "氣到不想理你";
  if (irritation >= 52) return "很不爽";
  if (irritation >= 28) return "開始警戒";
  if (mood >= 82) return "非常享受";
  if (mood >= 64) return "心情不錯";
  if (mood <= 30) return "有點委屈";
  return "有點好奇";
}
