figma.showUI(__html__, { width: 320, height: 520 });

let previewNode: VectorNode | null = null;

interface BurstParams {
  numPoints: number;
  outerRadius: number;
  innerRadius: number;
  softness: number;
  rotation: number;
  alternating: boolean;
  alternateDepth: number;
  flare: boolean;
  flareRadius: number;
  flareWidth: number;
  color: string;
  randomOffsets: number[];
}

interface Vertex {
  x: number;
  y: number;
  angle: number;
  radius: number;
  isTip: boolean;
}

function generateBurst(params: BurstParams): { path: string; width: number; height: number } {
  const {
    numPoints, outerRadius, innerRadius, softness,
    rotation, alternating, alternateDepth,
    flare, flareRadius, flareWidth, randomOffsets
  } = params;

  const rotationRad = (rotation * Math.PI) / 180;
  const rayAngle = (2 * Math.PI) / numPoints; // angular spacing between tips

  const flareDist = flareRadius;

  // Build vertices in angular order around the circle.
  // For each ray i: tip vertex(es), then valley vertex.
  // Non-flared tip = 1 vertex. Flared tip = 2 vertices (left + right shoulder).
  const vertices: Vertex[] = [];
  let randomIdx = 0;

  for (let i = 0; i < numPoints; i++) {
    const tipAngle = i * rayAngle + rotationRad;

    // Determine tip radius
    const isAltTip = alternating && i % 2 === 1;
    let tipR = isAltTip ? outerRadius * alternateDepth : outerRadius;

    // Apply random offset to tip
    if (randomOffsets.length > 0 && randomIdx < randomOffsets.length) {
      tipR *= (1 + randomOffsets[randomIdx]);
    }
    randomIdx++;

    // Flare only applies to alternate tips (when both alternating and flare are on)
    const shouldFlare = isAltTip && flare;

    if (shouldFlare) {
      const fr = tipR * flareDist;
      // Spread at the end — flareWidth controls how wide the tip gets
      const endHalfWidth = flareWidth * rayAngle * 0.12;

      // Just two end points, spread apart. The curves from the valleys
      // naturally taper toward these, creating a widening tip.
      vertices.push({
        x: fr * Math.cos(tipAngle - endHalfWidth),
        y: fr * Math.sin(tipAngle - endHalfWidth),
        angle: tipAngle - endHalfWidth,
        radius: fr,
        isTip: true      });
      vertices.push({
        x: fr * Math.cos(tipAngle + endHalfWidth),
        y: fr * Math.sin(tipAngle + endHalfWidth),
        angle: tipAngle + endHalfWidth,
        radius: fr,
        isTip: true      });
    } else {
      vertices.push({
        x: tipR * Math.cos(tipAngle),
        y: tipR * Math.sin(tipAngle),
        angle: tipAngle,
        radius: tipR,
        isTip: true      });
    }

    const valleyAngle = tipAngle + rayAngle / 2;
    let valleyR = innerRadius;

    if (randomOffsets.length > 0 && randomIdx < randomOffsets.length) {
      valleyR *= (1 + randomOffsets[randomIdx]);
    }
    randomIdx++;

    vertices.push({
      x: valleyR * Math.cos(valleyAngle),
      y: valleyR * Math.sin(valleyAngle),
      angle: valleyAngle,
      radius: valleyR,
      isTip: false    });
  }

  const totalVertices = vertices.length;

  // Compute bezier handles
  // Normal vertices: Catmull-Rom (direction from prev→next neighbor)
  // Flare vertices: radial direction for straight beams, Catmull-Rom for smooth sides
  const outHandles: { x: number; y: number }[] = [];
  const inHandles: { x: number; y: number }[] = [];

  for (let i = 0; i < totalVertices; i++) {
    const v = vertices[i];
    const prevIdx = (i - 1 + totalVertices) % totalVertices;
    const nextIdx = (i + 1) % totalVertices;
    const vPrev = vertices[prevIdx];
    const vNext = vertices[nextIdx];

    const distToPrev = Math.sqrt(
      (v.x - vPrev.x) * (v.x - vPrev.x) + (v.y - vPrev.y) * (v.y - vPrev.y)
    );
    const distToNext = Math.sqrt(
      (v.x - vNext.x) * (v.x - vNext.x) + (v.y - vNext.y) * (v.y - vNext.y)
    );

    // Catmull-Rom: handle direction follows prev→next
    let dx = vNext.x - vPrev.x;
    let dy = vNext.y - vPrev.y;
    const dirLen = Math.sqrt(dx * dx + dy * dy);
    if (dirLen > 0.001) { dx /= dirLen; dy /= dirLen; }
    else { dx = -Math.sin(v.angle); dy = Math.cos(v.angle); }

    const inLen = softness * distToPrev * 0.35;
    const outLen = softness * distToNext * 0.35;

    outHandles.push({
      x: v.x + dx * outLen,
      y: v.y + dy * outLen
    });
    inHandles.push({
      x: v.x - dx * inLen,
      y: v.y - dy * inLen
    });
  }

  // Bounding box
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < totalVertices; i++) {
    for (const c of [vertices[i], outHandles[i], inHandles[i]]) {
      if (c.x < minX) minX = c.x;
      if (c.y < minY) minY = c.y;
      if (c.x > maxX) maxX = c.x;
      if (c.y > maxY) maxY = c.y;
    }
  }

  // Build SVG path
  const ox = -minX;
  const oy = -minY;
  const f = (n: number) => n.toFixed(2);

  let path = `M ${f(vertices[0].x + ox)} ${f(vertices[0].y + oy)}`;

  for (let i = 0; i < totalVertices; i++) {
    const next = (i + 1) % totalVertices;
    path += ` C ${f(outHandles[i].x + ox)} ${f(outHandles[i].y + oy)} ${f(inHandles[next].x + ox)} ${f(inHandles[next].y + oy)} ${f(vertices[next].x + ox)} ${f(vertices[next].y + oy)}`;
  }
  path += " Z";

  return {
    path: path,
    width: maxX - minX,
    height: maxY - minY
  };
}

function hexToRgb(hex: string): RGB {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  return { r, g, b };
}

function applyBurst(node: VectorNode, params: BurstParams) {
  const { path, width, height } = generateBurst(params);

  node.vectorPaths = [{
    windingRule: "EVENODD",
    data: path
  }];

  node.resize(width, height);

  node.fills = [{
    type: 'SOLID',
    color: hexToRgb(params.color)
  }];
}

figma.ui.onmessage = (msg: { type: string; params: BurstParams }) => {
  if (msg.type === 'update-preview') {
    const isNew = !previewNode || previewNode.removed;
    if (isNew) {
      previewNode = figma.createVector();
      previewNode.name = "Starburst Preview";
      figma.currentPage.appendChild(previewNode);
    }
    const node = previewNode!;

    // Save the node's full transform and dimensions before updating
    const oldTransform = node.absoluteTransform;
    const oldW = node.width;
    const oldH = node.height;
    const savedRotation = node.rotation;

    applyBurst(node, msg.params);

    if (isNew) {
      // Center on viewport only for first creation
      const center = figma.viewport.center;
      node.x = center.x - node.width / 2;
      node.y = center.y - node.height / 2;
    } else {
      // Restore rotation first
      node.rotation = savedRotation;

      // Compute where the old center was in absolute coords
      // absoluteTransform is [[a, b, tx], [c, d, ty]]
      const oldAbsCenterX = oldTransform[0][2] + (oldTransform[0][0] * oldW / 2) + (oldTransform[0][1] * oldH / 2);
      const oldAbsCenterY = oldTransform[1][2] + (oldTransform[1][0] * oldW / 2) + (oldTransform[1][1] * oldH / 2);

      // Now compute where the new center is
      const newTransform = node.absoluteTransform;
      const newW = node.width;
      const newH = node.height;
      const newAbsCenterX = newTransform[0][2] + (newTransform[0][0] * newW / 2) + (newTransform[0][1] * newH / 2);
      const newAbsCenterY = newTransform[1][2] + (newTransform[1][0] * newW / 2) + (newTransform[1][1] * newH / 2);

      // Shift to keep old center
      node.x += oldAbsCenterX - newAbsCenterX;
      node.y += oldAbsCenterY - newAbsCenterY;
    }
  }

  if (msg.type === 'create-shape') {
    if (previewNode && !previewNode.removed) {
      previewNode.name = "Starburst";
      figma.currentPage.selection = [previewNode];
      figma.viewport.scrollAndZoomIntoView([previewNode]);
    } else {
      // No preview exists, create fresh
      const node = figma.createVector();
      node.name = "Starburst";
      applyBurst(node, msg.params);
      const center = figma.viewport.center;
      node.x = center.x - node.width / 2;
      node.y = center.y - node.height / 2;
      figma.currentPage.appendChild(node);
      figma.currentPage.selection = [node];
      figma.viewport.scrollAndZoomIntoView([node]);
    }
    previewNode = null;
    figma.closePlugin();
  }
};

figma.on("close", () => {
  if (previewNode && !previewNode.removed) {
    previewNode.remove();
  }
});
