import * as THREE from 'three';

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeSeededRandom(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = repeatX > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeatY > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(anisotropy, 16);
  tex.needsUpdate = true;
  return tex;
}

function drawPanelLinesAndRivets(
  colorCtx: CanvasRenderingContext2D,
  bumpCtx: CanvasRenderingContext2D,
  roughCtx: CanvasRenderingContext2D,
  size: number,
  cols: number,
  rows: number,
  seed: number,
  lineAlpha = 0.28,
  baseRough = 120,
  weathering = 0.14,
) {
  const rand = makeSeededRandom(seed);
  const cellW = size / cols;
  const cellH = size / rows;

  // Roughness base fill
  roughCtx.fillStyle = `rgb(${baseRough},${baseRough},${baseRough})`;
  roughCtx.fillRect(0, 0, size, size);

  bumpCtx.fillStyle = 'rgb(128,128,128)';
  bumpCtx.fillRect(0, 0, size, size);

  // Subtle per-panel tone & roughness variation
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const shade = (rand() - 0.5) * 14;
      colorCtx.fillStyle =
        shade > 0
          ? `rgba(255,255,255,${Math.abs(shade) / 255})`
          : `rgba(0,0,0,${Math.abs(shade) / 255})`;
      colorCtx.fillRect(c * cellW, r * cellH, cellW, cellH);

      const rv = Math.max(20, Math.min(245, Math.round(baseRough + (rand() - 0.5) * 34)));
      roughCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      roughCtx.fillRect(c * cellW, r * cellH, cellW, cellH);
    }
  }

  // Fine surface grain & weathering streaks
  for (let i = 0; i < 160; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 18 + rand() * 80;
    const w = 1 + rand() * 2.5;
    colorCtx.fillStyle = `rgba(18,22,28,${rand() * weathering * 0.35})`;
    colorCtx.fillRect(x, y, len, w);
    roughCtx.fillStyle = `rgba(215,215,215,${rand() * weathering * 0.7})`;
    roughCtx.fillRect(x, y, len, w);
  }

  // Panel seams
  colorCtx.strokeStyle = `rgba(12,16,22,${lineAlpha})`;
  colorCtx.lineWidth = 1.6;
  bumpCtx.strokeStyle = 'rgb(42,42,42)';
  bumpCtx.lineWidth = 2.2;
  roughCtx.strokeStyle = 'rgb(210,210,210)';
  roughCtx.lineWidth = 2.0;

  for (let c = 0; c <= cols; c++) {
    const x = c * cellW;
    colorCtx.beginPath();
    colorCtx.moveTo(x, 0);
    colorCtx.lineTo(x, size);
    colorCtx.stroke();

    bumpCtx.beginPath();
    bumpCtx.moveTo(x, 0);
    bumpCtx.lineTo(x, size);
    bumpCtx.stroke();

    roughCtx.beginPath();
    roughCtx.moveTo(x, 0);
    roughCtx.lineTo(x, size);
    roughCtx.stroke();
  }
  for (let r = 0; r <= rows; r++) {
    const y = r * cellH;
    colorCtx.beginPath();
    colorCtx.moveTo(0, y);
    colorCtx.lineTo(size, y);
    colorCtx.stroke();

    bumpCtx.beginPath();
    bumpCtx.moveTo(0, y);
    bumpCtx.lineTo(size, y);
    bumpCtx.stroke();

    roughCtx.beginPath();
    roughCtx.moveTo(0, y);
    roughCtx.lineTo(size, y);
    roughCtx.stroke();
  }

  // Rivets along seams
  const rivetStep = Math.max(10, Math.floor(size / 42));
  colorCtx.fillStyle = `rgba(20,24,30,${lineAlpha * 0.9})`;
  bumpCtx.fillStyle = 'rgb(205,205,205)';
  for (let c = 0; c < cols; c++) {
    const x = c * cellW + 5;
    const x2 = (c + 1) * cellW - 5;
    for (let y = 6; y < size; y += rivetStep) {
      colorCtx.fillRect(x, y, 2, 2);
      colorCtx.fillRect(x2, y, 2, 2);
      bumpCtx.fillRect(x, y, 2, 2);
      bumpCtx.fillRect(x2, y, 2, 2);
    }
  }
  for (let r = 0; r < rows; r++) {
    const y = r * cellH + 5;
    const y2 = (r + 1) * cellH - 5;
    for (let x = 6; x < size; x += rivetStep) {
      colorCtx.fillRect(x, y, 2, 2);
      colorCtx.fillRect(x, y2, 2, 2);
      bumpCtx.fillRect(x, y, 2, 2);
      bumpCtx.fillRect(x, y2, 2, 2);
    }
  }
}

function makeCanvasTriple(size: number) {
  const color = document.createElement('canvas');
  const bump = document.createElement('canvas');
  const rough = document.createElement('canvas');
  color.width = bump.width = rough.width = size;
  color.height = bump.height = rough.height = size;
  return {
    color,
    bump,
    rough,
    cCtx: color.getContext('2d')!,
    bCtx: bump.getContext('2d')!,
    rCtx: rough.getContext('2d')!,
  };
}

function finalizeSet(
  triple: ReturnType<typeof makeCanvasTriple>,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
): PbrTextureSet {
  const map = configureTexture(triple.color, true, anisotropy, repeatX, repeatY);
  const bumpMap = configureTexture(triple.bump, false, anisotropy, repeatX, repeatY);
  const roughnessMap = configureTexture(triple.rough, false, anisotropy, repeatX, repeatY);
  return {
    map,
    bumpMap,
    roughnessMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
      roughnessMap.dispose();
    },
  };
}

function buildDualSideSkin(
  anisotropy: number,
  drawSide: (
    cCtx: CanvasRenderingContext2D,
    bCtx: CanvasRenderingContext2D,
    rCtx: CanvasRenderingContext2D,
    w: number,
    halfH: number,
    offsetY: number,
    isPort: boolean,
  ) => void,
): PbrTextureSet {
  const width = 2048;
  const height = 1024;
  const color = document.createElement('canvas');
  const bump = document.createElement('canvas');
  const rough = document.createElement('canvas');
  color.width = bump.width = rough.width = width;
  color.height = bump.height = rough.height = height;
  const cCtx = color.getContext('2d')!;
  const bCtx = bump.getContext('2d')!;
  const rCtx = rough.getContext('2d')!;
  drawSide(cCtx, bCtx, rCtx, width, height / 2, 0, true);
  drawSide(cCtx, bCtx, rCtx, width, height / 2, height / 2, false);
  return finalizeSet({ color, bump, rough, cCtx, bCtx, rCtx }, anisotropy);
}

/** Helper to draw a horizontal rectangle in normalized longitudinal coords t0..t1 (0=nose .. 1=tail) */
function rectT(
  ctx: CanvasRenderingContext2D,
  px: (t: number) => number,
  t0: number,
  t1: number,
  y: number,
  h: number,
) {
  const x0 = px(t0);
  const x1 = px(t1);
  ctx.fillRect(Math.min(x0, x1), y, Math.abs(x1 - x0), h);
}

function drawHalfPanelGrid(
  cCtx: CanvasRenderingContext2D,
  bCtx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D,
  w: number,
  halfH: number,
  offsetY: number,
  px: (t: number) => number,
  cols: number,
  rows: number,
  seed: number,
  panelAlpha: number,
  baseRough: number,
  rivetAlpha: number,
) {
  const rand = makeSeededRandom(seed);
  rCtx.fillStyle = `rgb(${baseRough},${baseRough},${baseRough})`;
  rCtx.fillRect(0, offsetY, w, halfH);
  bCtx.fillStyle = 'rgb(128,128,128)';
  bCtx.fillRect(0, offsetY, w, halfH);

  // Per-panel subtle tonal & roughness variance
  for (let i = 0; i < cols; i++) {
    const t0 = i / cols;
    const t1 = (i + 1) / cols;
    for (let j = 0; j < rows; j++) {
      const ry = offsetY + (j / rows) * halfH;
      const rh = halfH / rows;
      const d = (rand() - 0.5) * 18;
      cCtx.fillStyle = d > 0 ? `rgba(255,255,255,${(d / 255).toFixed(3)})` : `rgba(10,16,24,${(-d / 255).toFixed(3)})`;
      rectT(cCtx, px, t0, t1, ry, rh);
      const rv = Math.max(24, Math.min(242, Math.round(baseRough + (rand() - 0.5) * 26)));
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rectT(rCtx, px, t0, t1, ry, rh);
    }
  }

  // Crisp longitudinal & radial seam lines + rivets
  cCtx.strokeStyle = `rgba(15,23,32,${panelAlpha})`;
  cCtx.lineWidth = 1.6;
  bCtx.strokeStyle = 'rgb(76,76,76)';
  bCtx.lineWidth = 2;
  rCtx.strokeStyle = `rgb(${Math.min(240, baseRough + 28)},${Math.min(240, baseRough + 28)},${Math.min(240, baseRough + 28)})`;
  rCtx.lineWidth = 2;

  for (let i = 1; i < cols; i++) {
    const x = px(i / cols);
    for (const ctx of [cCtx, bCtx, rCtx]) {
      ctx.beginPath();
      ctx.moveTo(x, offsetY);
      ctx.lineTo(x, offsetY + halfH);
      ctx.stroke();
    }
    if (rivetAlpha > 0) {
      cCtx.fillStyle = `rgba(15,23,32,${rivetAlpha})`;
      bCtx.fillStyle = 'rgb(165,165,165)';
      for (let ry = offsetY + 12; ry < offsetY + halfH - 8; ry += 22) {
        cCtx.fillRect(x + 3, ry, 2, 2);
        cCtx.fillRect(x - 5, ry, 2, 2);
        bCtx.fillRect(x + 3, ry, 2, 2);
        bCtx.fillRect(x - 5, ry, 2, 2);
      }
    }
  }

  for (let j = 1; j < rows; j++) {
    const y = offsetY + (j / rows) * halfH;
    for (const ctx of [cCtx, bCtx, rCtx]) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
  }
}

export function createCessnaSkin(anisotropy: number): PbrTextureSet {
  return buildDualSideSkin(anisotropy, (cCtx, bCtx, rCtx, w, halfH, offsetY, isPort) => {
    const px = (t: number) => (isPort ? t * w : (1 - t) * w);
    cCtx.save();
    bCtx.save();
    rCtx.save();
    cCtx.beginPath();
    cCtx.rect(0, offsetY, w, halfH);
    cCtx.clip();

    // Clean pearl-white aviation enamel with subtle lower belly shading
    const bg = cCtx.createLinearGradient(0, offsetY, 0, offsetY + halfH);
    bg.addColorStop(0, '#fbfcfb');
    bg.addColorStop(0.55, '#f2f4f2');
    bg.addColorStop(1, '#dce2e6');
    cCtx.fillStyle = bg;
    cCtx.fillRect(0, offsetY, w, halfH);

    drawHalfPanelGrid(cCtx, bCtx, rCtx, w, halfH, offsetY, px, 14, 5, 101, 0.14, 72, 0.08);

    // Classic Cessna crimson & charcoal cheatline running nose-to-tail
    const drawStripe = (yRel: number, hRel: number, col: string) => {
      cCtx.fillStyle = col;
      cCtx.beginPath();
      cCtx.moveTo(px(0.02), offsetY + halfH * (yRel + 0.06));
      cCtx.quadraticCurveTo(px(0.28), offsetY + halfH * (yRel + 0.01), px(0.99), offsetY + halfH * (yRel - 0.03));
      cCtx.lineTo(px(0.99), offsetY + halfH * (yRel - 0.03 + hRel));
      cCtx.quadraticCurveTo(px(0.28), offsetY + halfH * (yRel + 0.01 + hRel), px(0.02), offsetY + halfH * (yRel + 0.06 + hRel));
      cCtx.closePath();
      cCtx.fill();
    };
    drawStripe(0.50, 0.022, '#ef4444');
    drawStripe(0.535, 0.095, '#b91c1c');
    drawStripe(0.642, 0.026, '#1f2937');

    // Subtle red lower cowling chin accent
    cCtx.fillStyle = '#b91c1c';
    rectT(cCtx, px, 0.0, 0.18, offsetY + halfH * 0.72, halfH * 0.28);

    // Cowling cooling gills/louvers on forward flank
    cCtx.fillStyle = '#374151';
    bCtx.fillStyle = 'rgb(60,60,60)';
    for (let i = 0; i < 4; i++) {
      rectT(cCtx, px, 0.09 + i * 0.02, 0.10 + i * 0.02, offsetY + halfH * 0.62, halfH * 0.08);
      rectT(bCtx, px, 0.09 + i * 0.02, 0.10 + i * 0.02, offsetY + halfH * 0.62, halfH * 0.08);
    }

    // Cabin entry door outline & chrome handle
    cCtx.strokeStyle = 'rgba(31,41,55,0.45)';
    cCtx.lineWidth = 2.5;
    const dx0 = px(0.32);
    const dx1 = px(0.47);
    cCtx.strokeRect(Math.min(dx0, dx1), offsetY + halfH * 0.22, Math.abs(dx1 - dx0), halfH * 0.56);
    cCtx.fillStyle = '#374151';
    rectT(cCtx, px, 0.44, 0.456, offsetY + halfH * 0.54, halfH * 0.024);

    // Subtle baggage door outline
    cCtx.strokeStyle = 'rgba(31,41,55,0.35)';
    cCtx.lineWidth = 2;
    const bx0 = px(0.55);
    const bx1 = px(0.62);
    cCtx.strokeRect(Math.min(bx0, bx1), offsetY + halfH * 0.34, Math.abs(bx1 - bx0), halfH * 0.34);

    // Clean upright registration EC-SKY on aft tailboom
    cCtx.fillStyle = '#111827';
    cCtx.font = 'bold 62px "Chakra Petch", sans-serif';
    cCtx.textAlign = 'center';
    cCtx.textBaseline = 'middle';
    cCtx.fillText('EC-SKY', px(0.75), offsetY + halfH * 0.41);

    cCtx.restore();
    bCtx.restore();
    rCtx.restore();
  });
}

function drawBoeingFuselageSide(
  cCtx: CanvasRenderingContext2D,
  bCtx: CanvasRenderingContext2D,
  rCtx: CanvasRenderingContext2D,
  w: number,
  halfH: number,
  offsetY: number,
  isPort: boolean,
) {
  // Direction mapping:
  // Port (-X):     u=0 is nose (-Z, left),  u=1 is tail (+Z, right)
  // Starboard (+X): u=0 is tail (+Z, left), u=1 is nose (-Z, right)
  // So px(t) converts longitudinal fuselage t (0=nose .. 1=tail) to canvas X
  const px = (t: number) => (isPort ? t * w : (1 - t) * w);

  cCtx.save();
  bCtx.save();
  rCtx.save();
  cCtx.beginPath();
  cCtx.rect(0, offsetY, w, halfH);
  cCtx.clip();

  // Base glossy pearl-white upper fuselage
  cCtx.fillStyle = '#f8fafc';
  cCtx.fillRect(0, offsetY, w, halfH);

  // Subtle vertical cylinder shading boost (soft cool tint near crown/lower cheek)
  const bellyGrad = cCtx.createLinearGradient(0, offsetY, 0, offsetY + halfH);
  bellyGrad.addColorStop(0, '#ffffff');
  bellyGrad.addColorStop(0.52, '#f1f5f9');
  bellyGrad.addColorStop(1, '#dce3ec');
  cCtx.fillStyle = bellyGrad;
  cCtx.fillRect(0, offsetY, w, halfH);

  // Roughness & bump neutral base for this half
  bCtx.fillStyle = 'rgb(128,128,128)';
  bCtx.fillRect(0, offsetY, w, halfH);
  rCtx.fillStyle = 'rgb(64,64,64)'; // glossy clearcoat airliner paint
  rCtx.fillRect(0, offsetY, w, halfH);

  // Continuous cobalt-blue & sky-cyan airline belly sweeping gracefully up into the tail
  const cheatY = (t: number) => {
    if (t < 0.72) return offsetY + halfH * 0.62;
    const u = Math.min(1, (t - 0.72) / 0.28);
    return offsetY + halfH * (0.62 - u * u * 0.42);
  };

  // Lower cobalt blue fuselage belly
  cCtx.fillStyle = '#1844a8';
  cCtx.beginPath();
  cCtx.moveTo(px(0), offsetY + halfH);
  for (let i = 0; i <= 48; i++) {
    const t = i / 48;
    cCtx.lineTo(px(t), cheatY(t));
  }
  cCtx.lineTo(px(1), offsetY + halfH);
  cCtx.closePath();
  cCtx.fill();

  // Dark navy lower underbelly accent shadow band
  cCtx.fillStyle = '#102e7a';
  cCtx.fillRect(0, offsetY + halfH * 0.85, w, halfH * 0.15);

  // Sky-cyan upper cheatline ribbon (continuous nose to tail)
  cCtx.strokeStyle = '#38bdf8';
  cCtx.lineWidth = 11;
  cCtx.beginPath();
  for (let i = 0; i <= 48; i++) {
    const t = i / 48;
    const y = cheatY(t) - 10;
    if (i === 0) cCtx.moveTo(px(t), y);
    else cCtx.lineTo(px(t), y);
  }
  cCtx.stroke();

  // Thin crisp silver/gold pinstripe above the cyan ribbon
  cCtx.strokeStyle = '#0f255c';
  cCtx.lineWidth = 3.5;
  cCtx.beginPath();
  for (let i = 0; i <= 48; i++) {
    const t = i / 48;
    const y = cheatY(t) - 21;
    if (i === 0) cCtx.moveTo(px(t), y);
    else cCtx.lineTo(px(t), y);
  }
  cCtx.stroke();

  // Radome nose seam ring (t ~ 0.068)
  const radomeX = px(0.068);
  cCtx.strokeStyle = 'rgba(30,41,59,0.45)';
  cCtx.lineWidth = 3;
  cCtx.beginPath();
  cCtx.moveTo(radomeX, offsetY);
  cCtx.lineTo(radomeX, offsetY + halfH);
  cCtx.stroke();
  bCtx.strokeStyle = 'rgb(52,52,52)';
  bCtx.lineWidth = 3;
  bCtx.beginPath();
  bCtx.moveTo(radomeX, offsetY);
  bCtx.lineTo(radomeX, offsetY + halfH);
  bCtx.stroke();

  // Fuselage panel grid (subtle longitudinal stringers & circumferential frames)
  const rand = makeSeededRandom(isPort ? 202 : 203);
  cCtx.strokeStyle = 'rgba(30,41,59,0.09)';
  cCtx.lineWidth = 1.4;
  bCtx.strokeStyle = 'rgb(96,96,96)';
  bCtx.lineWidth = 1.6;
  rCtx.strokeStyle = 'rgb(112,112,112)';
  rCtx.lineWidth = 1.5;

  for (let i = 1; i < 20; i++) {
    const x = (i / 20) * w;
    cCtx.beginPath();
    cCtx.moveTo(x, offsetY);
    cCtx.lineTo(x, offsetY + halfH);
    cCtx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(x, offsetY);
    bCtx.lineTo(x, offsetY + halfH);
    bCtx.stroke();
  }
  for (let r = 1; r < 6; r++) {
    const y = offsetY + (r / 6) * halfH;
    cCtx.beginPath();
    cCtx.moveTo(0, y);
    cCtx.lineTo(w, y);
    cCtx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.lineTo(w, y);
    bCtx.stroke();
  }

  // Subtle metallic rivet rows along frame stations
  bCtx.fillStyle = 'rgb(168,168,168)';
  for (let i = 2; i < 19; i++) {
    const x = (i / 20) * w + 4;
    for (let y = offsetY + 12; y < offsetY + halfH - 12; y += 18) {
      bCtx.fillRect(x, y, 2, 2);
    }
  }

  // Subtle fuselage wear / grime streaks along lower belly & vents
  for (let i = 0; i < 42; i++) {
    const sx = rand() * w;
    const sy = offsetY + halfH * (0.64 + rand() * 0.34);
    cCtx.fillStyle = `rgba(10,18,34,${0.03 + rand() * 0.06})`;
    cCtx.fillRect(sx, sy, 22 + rand() * 70, 2 + rand() * 3);
    rCtx.fillStyle = 'rgb(138,138,138)';
    rCtx.fillRect(sx, sy, 22 + rand() * 70, 2 + rand() * 3);
  }

  // Cockpit windows painted flush onto nose brow curve (t = 0.095..0.155)
  const drawPane = (t0: number, t1: number, y0: number, y1: number, y2: number, y3: number) => {
    cCtx.fillStyle = '#0f1b2d';
    cCtx.beginPath();
    cCtx.moveTo(px(t0), offsetY + halfH * y0);
    cCtx.lineTo(px(t1), offsetY + halfH * y1);
    cCtx.lineTo(px(t1), offsetY + halfH * y2);
    cCtx.lineTo(px(t0), offsetY + halfH * y3);
    cCtx.closePath();
    cCtx.fill();

    // Sky reflection gradient inside windshield glass
    const g = cCtx.createLinearGradient(px(t0), offsetY + halfH * y0, px(t1), offsetY + halfH * y2);
    g.addColorStop(0, '#335c85');
    g.addColorStop(0.5, '#0f2238');
    g.addColorStop(1, '#1d4ed8');
    cCtx.fillStyle = g;
    cCtx.fill();

    cCtx.strokeStyle = '#64748b';
    cCtx.lineWidth = 2.5;
    cCtx.stroke();

    rCtx.fillStyle = 'rgb(18,18,18)';
    rCtx.beginPath();
    rCtx.moveTo(px(t0), offsetY + halfH * y0);
    rCtx.lineTo(px(t1), offsetY + halfH * y1);
    rCtx.lineTo(px(t1), offsetY + halfH * y2);
    rCtx.lineTo(px(t0), offsetY + halfH * y3);
    rCtx.closePath();
    rCtx.fill();
  };
  drawPane(0.088, 0.112, 0.28, 0.26, 0.40, 0.40);
  drawPane(0.115, 0.138, 0.26, 0.27, 0.40, 0.40);
  drawPane(0.141, 0.160, 0.28, 0.30, 0.39, 0.40);

  // Passenger doors (forward L1/R1 & aft L2/R2)
  const drawDoor = (tCenter: number, wFrac: number, yTopFrac: number, hFrac: number, hasWindow = true) => {
    const cx = px(tCenter);
    const dw = w * wFrac;
    const dh = halfH * hFrac;
    const dy = offsetY + halfH * yTopFrac;

    cCtx.strokeStyle = 'rgba(30,41,59,0.58)';
    cCtx.lineWidth = 2.4;
    cCtx.beginPath();
    cCtx.roundRect(cx - dw / 2, dy, dw, dh, 8);
    cCtx.stroke();

    bCtx.strokeStyle = 'rgb(44,44,44)';
    bCtx.lineWidth = 2.6;
    bCtx.beginPath();
    bCtx.roundRect(cx - dw / 2, dy, dw, dh, 8);
    bCtx.stroke();

    // Door handle recess
    cCtx.fillStyle = '#475569';
    cCtx.fillRect(cx + (isPort ? -dw * 0.28 : dw * 0.12), dy + dh * 0.48, 8, 5);

    if (hasWindow) {
      cCtx.fillStyle = '#0f172a';
      cCtx.beginPath();
      cCtx.roundRect(cx - 6, dy + 16, 12, 18, 5);
      cCtx.fill();
      cCtx.fillStyle = '#93c5fd';
      cCtx.beginPath();
      cCtx.roundRect(cx - 4, dy + 18, 8, 14, 4);
      cCtx.fill();
    }
  };
  drawDoor(0.195, 0.025, 0.34, 0.26, true);
  drawDoor(0.745, 0.024, 0.34, 0.25, true);
  // Overwing emergency exit hatches
  drawDoor(0.455, 0.017, 0.36, 0.18, false);
  drawDoor(0.495, 0.017, 0.36, 0.18, false);

  // Lower cargo bay doors + maintenance grilles
  const drawCargoHatch = (tCenter: number, wFrac: number) => {
    const x = px(tCenter) - (w * wFrac) / 2;
    const y = offsetY + halfH * 0.69;
    cCtx.strokeStyle = 'rgba(226,232,240,0.4)';
    cCtx.lineWidth = 2;
    cCtx.beginPath();
    cCtx.roundRect(x, y, w * wFrac, halfH * 0.14, 6);
    cCtx.stroke();
    bCtx.strokeStyle = 'rgb(48,48,48)';
    bCtx.strokeRect(x, y, w * wFrac, halfH * 0.14);
  };
  drawCargoHatch(0.28, 0.045);
  drawCargoHatch(0.64, 0.045);

  // Maintenance louver grilles near tail & belly
  for (const gt of [0.80, 0.855]) {
    const gx = px(gt);
    const gy = offsetY + halfH * 0.50;
    cCtx.fillStyle = 'rgba(30,41,59,0.55)';
    for (let k = 0; k < 4; k++) {
      cCtx.fillRect(gx - 8, gy + k * 5, 16, 2.5);
    }
  }

  // Crisp aligned passenger cabin window row (strictly along cabin cylinder)
  const winCount = 30;
  for (let i = 0; i < winCount; i++) {
    const t = 0.228 + (i / (winCount - 1)) * 0.492;
    // Leave tiny natural gap for overwing exits
    if (Math.abs(t - 0.455) < 0.013 || Math.abs(t - 0.495) < 0.013) continue;
    const wx = px(t);
    const wy = offsetY + halfH * 0.43;

    // Outer frame bezel
    cCtx.fillStyle = '#334155';
    cCtx.beginPath();
    cCtx.roundRect(wx - 7, wy - 10, 14, 21, 5);
    cCtx.fill();

    // Tinted glass with subtle cabin light reflection
    cCtx.fillStyle = i % 6 === 0 ? '#bae6fd' : i % 4 === 0 ? '#fef3c7' : '#1e293b';
    cCtx.beginPath();
    cCtx.roundRect(wx - 5, wy - 8, 10, 17, 4);
    cCtx.fill();

    // Recessed bump & mirror-smooth glass roughness
    bCtx.fillStyle = 'rgb(64,64,64)';
    bCtx.beginPath();
    bCtx.roundRect(wx - 6, wy - 9, 12, 19, 4);
    bCtx.fill();
    rCtx.fillStyle = 'rgb(18,18,18)';
    rCtx.fillRect(wx - 5, wy - 8, 10, 17);
  }

  // Airline title "AERO AZUL" (right-side up, un-mirrored on BOTH sides!)
  const titleX = isPort ? px(0.24) : px(0.45);
  cCtx.fillStyle = '#14378c';
  cCtx.font = 'bold 54px "Chakra Petch", sans-serif';
  cCtx.textAlign = 'left';
  cCtx.fillText('AERO AZUL', titleX, offsetY + halfH * 0.34);

  // Small crisp tail registration near rear fuselage (never vertical or cut!)
  const regX = isPort ? px(0.775) : px(0.845);
  cCtx.fillStyle = '#0f172a';
  cCtx.font = 'bold 28px "JetBrains Mono", monospace';
  cCtx.textAlign = 'left';
  cCtx.fillText('AV-804', regX, offsetY + halfH * 0.44);

  cCtx.restore();
  bCtx.restore();
  rCtx.restore();
}

export function createBoeingSkin(anisotropy: number): PbrTextureSet {
  const width = 2048;
  const height = 1024;
  const color = document.createElement('canvas');
  const bump = document.createElement('canvas');
  const rough = document.createElement('canvas');
  color.width = bump.width = rough.width = width;
  color.height = bump.height = rough.height = height;

  const cCtx = color.getContext('2d')!;
  const bCtx = bump.getContext('2d')!;
  const rCtx = rough.getContext('2d')!;

  // Upper atlas half = Port (-X), Lower atlas half = Starboard (+X)
  drawBoeingFuselageSide(cCtx, bCtx, rCtx, width, height / 2, 0, true);
  drawBoeingFuselageSide(cCtx, bCtx, rCtx, width, height / 2, height / 2, false);

  return finalizeSet({ color, bump, rough, cCtx, bCtx, rCtx }, anisotropy);
}

export function createMustangMetalSkin(anisotropy: number): PbrTextureSet {
  return buildDualSideSkin(anisotropy, (cCtx, bCtx, rCtx, w, halfH, offsetY, isPort) => {
    const px = (t: number) => (isPort ? t * w : (1 - t) * w);
    cCtx.save();
    bCtx.save();
    rCtx.save();
    cCtx.beginPath();
    cCtx.rect(0, offsetY, w, halfH);
    cCtx.clip();

    // Bare polished aluminum gradient matching classic P-51D natural metal finish
    const bg = cCtx.createLinearGradient(0, offsetY, 0, offsetY + halfH);
    bg.addColorStop(0, '#e3e8ee');
    bg.addColorStop(0.45, '#d5dce4');
    bg.addColorStop(1, '#aeb8c4');
    cCtx.fillStyle = bg;
    cCtx.fillRect(0, offsetY, w, halfH);

    drawHalfPanelGrid(cCtx, bCtx, rCtx, w, halfH, offsetY, px, 18, 6, 303, 0.24, 52, 0.16);

    // Fine longitudinal brushed aluminum grain
    const rand = makeSeededRandom(309);
    for (let i = 0; i < 420; i++) {
      cCtx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(24,32,44,0.06)';
      cCtx.fillRect(0, offsetY + rand() * halfH, w, 1);
    }

    // Iconic red & yellow checkered nose band (mapped cleanly onto longitudinal nose coords)
    const noseCols = 8;
    const noseRows = 6;
    const tStart = 0.0;
    const tEnd = 0.21;
    for (let col = 0; col < noseCols; col++) {
      const ct0 = tStart + (col / noseCols) * (tEnd - tStart);
      const ct1 = tStart + ((col + 1) / noseCols) * (tEnd - tStart);
      for (let row = 0; row < noseRows; row++) {
        const cy = offsetY + (row / noseRows) * halfH;
        const ch = halfH / noseRows + 1;
        cCtx.fillStyle = (col + row) % 2 === 0 ? '#dc2626' : '#facc15';
        rectT(cCtx, px, ct0, ct1, cy, ch);
        rCtx.fillStyle = 'rgb(88,88,88)';
        rectT(rCtx, px, ct0, ct1, cy, ch);
      }
    }
    // Crisp dark pinstripe separating checkerboard from bare aluminum
    cCtx.fillStyle = '#111827';
    rectT(cCtx, px, 0.21, 0.218, offsetY, halfH);

    // Subtle olive-drab anti-glare panel along upper nose crown behind spinner
    cCtx.fillStyle = '#333b2e';
    rectT(cCtx, px, 0.218, 0.43, offsetY, halfH * 0.14);
    rCtx.fillStyle = 'rgb(175,175,175)';
    rectT(rCtx, px, 0.218, 0.43, offsetY, halfH * 0.14);

    // Engine exhaust stack row + subtle soot streak trailing aft
    for (let i = 0; i < 6; i++) {
      const et0 = 0.14 + i * 0.025;
      const grad = cCtx.createLinearGradient(px(et0), 0, px(et0 + 0.14), 0);
      grad.addColorStop(0, 'rgba(30,26,22,0.38)');
      grad.addColorStop(1, 'rgba(30,26,22,0)');
      cCtx.fillStyle = grad;
      rectT(cCtx, px, et0, et0 + 0.14, offsetY + halfH * 0.37, halfH * 0.12);
    }

    // D-Day invasion stripes cleanly wrapped vertically on aft fuselage
    const st0 = 0.64;
    const stW = 0.028;
    cCtx.fillStyle = '#f8fafc';
    rectT(cCtx, px, st0, st0 + stW * 5, offsetY, halfH);
    cCtx.fillStyle = '#111827';
    rectT(cCtx, px, st0, st0 + stW, offsetY, halfH);
    rectT(cCtx, px, st0 + stW * 2, st0 + stW * 3, offsetY, halfH);
    rectT(cCtx, px, st0 + stW * 4, st0 + stW * 5, offsetY, halfH);
    rCtx.fillStyle = 'rgb(120,120,120)';
    rectT(rCtx, px, st0, st0 + stW * 5, offsetY, halfH);

    // Upright red USAF stencil number
    cCtx.fillStyle = '#b91c1c';
    cCtx.font = 'bold 54px "Chakra Petch", sans-serif';
    cCtx.textAlign = 'center';
    cCtx.textBaseline = 'middle';
    cCtx.fillText('44-142', px(0.53), offsetY + halfH * 0.42);

    cCtx.restore();
    bCtx.restore();
    rCtx.restore();
  });
}

export function createMustangCheckerTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const cells = 8;
  const step = size / cells;
  for (let y = 0; y < cells; y++) {
    for (let x = 0; x < cells; x++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#dc2626' : '#facc15';
      ctx.fillRect(x * step, y * step, step, step);
    }
  }
  return configureTexture(c, true, anisotropy);
}

export function createF16Skin(anisotropy: number): PbrTextureSet {
  return buildDualSideSkin(anisotropy, (cCtx, bCtx, rCtx, w, halfH, offsetY, isPort) => {
    const px = (t: number) => (isPort ? t * w : (1 - t) * w);
    cCtx.save();
    bCtx.save();
    rCtx.save();
    cCtx.beginPath();
    cCtx.rect(0, offsetY, w, halfH);
    cCtx.clip();

    // Two-tone tactical air superiority / Have Glass grey
    const bg = cCtx.createLinearGradient(0, offsetY, 0, offsetY + halfH);
    bg.addColorStop(0, '#5f6c7b');
    bg.addColorStop(0.42, '#697787');
    bg.addColorStop(0.52, '#8b97a6');
    bg.addColorStop(1, '#98a4b2');
    cCtx.fillStyle = bg;
    cCtx.fillRect(0, offsetY, w, halfH);

    drawHalfPanelGrid(cCtx, bCtx, rCtx, w, halfH, offsetY, px, 20, 6, 405, 0.28, 128, 0.14);

    // Subtle weathering mottling aligned identically in t-coords
    const rand = makeSeededRandom(404);
    for (let i = 0; i < 36; i++) {
      const mt = rand();
      const my = offsetY + rand() * halfH;
      cCtx.fillStyle = rand() > 0.5 ? 'rgba(54,64,78,0.22)' : 'rgba(165,176,190,0.16)';
      cCtx.beginPath();
      cCtx.ellipse(px(mt), my, 40 + rand() * 85, 18 + rand() * 44, 0, 0, Math.PI * 2);
      cCtx.fill();
    }

    // Darker nose radome cone & collar band
    cCtx.fillStyle = '#47515f';
    rectT(cCtx, px, 0.0, 0.19, offsetY, halfH);
    cCtx.fillStyle = '#333b47';
    rectT(cCtx, px, 0.19, 0.205, offsetY, halfH);
    rCtx.fillStyle = 'rgb(154,154,154)';
    rectT(rCtx, px, 0.0, 0.205, offsetY, halfH);

    // Dark gun-gas blast strip & avionics cooling vents
    cCtx.fillStyle = 'rgba(30,41,59,0.48)';
    rectT(cCtx, px, 0.34, 0.44, offsetY + halfH * 0.26, halfH * 0.045);
    cCtx.fillStyle = '#2c3543';
    for (let i = 0; i < 4; i++) {
      rectT(cCtx, px, 0.50 + i * 0.015, 0.508 + i * 0.015, offsetY + halfH * 0.34, halfH * 0.09);
    }

    // Crisp low-vis tactical markings & upright AF-89 stencil
    cCtx.strokeStyle = 'rgba(30,41,59,0.52)';
    cCtx.lineWidth = 3;
    const bx0 = px(0.28);
    const bx1 = px(0.32);
    cCtx.strokeRect(Math.min(bx0, bx1), offsetY + halfH * 0.46, Math.abs(bx1 - bx0), halfH * 0.09);

    cCtx.fillStyle = 'rgba(226,232,240,0.72)';
    cCtx.font = 'bold 42px "JetBrains Mono", monospace';
    cCtx.textAlign = 'center';
    cCtx.textBaseline = 'middle';
    cCtx.fillText('AF-89', px(0.73), offsetY + halfH * 0.36);

    // Small intake danger triangle accent
    cCtx.fillStyle = 'rgba(185,28,28,0.65)';
    cCtx.beginPath();
    cCtx.moveTo(px(0.26), offsetY + halfH * 0.62);
    cCtx.lineTo(px(0.295), offsetY + halfH * 0.58);
    cCtx.lineTo(px(0.295), offsetY + halfH * 0.66);
    cCtx.closePath();
    cCtx.fill();

    cCtx.restore();
    bCtx.restore();
    rCtx.restore();
  });
}

export function createF4JungleCamoSkin(anisotropy: number): PbrTextureSet {
  return buildDualSideSkin(anisotropy, (cCtx, bCtx, rCtx, w, halfH, offsetY, isPort) => {
    const px = (t: number) => (isPort ? t * w : (1 - t) * w);
    cCtx.save();
    bCtx.save();
    rCtx.save();
    cCtx.beginPath();
    cCtx.rect(0, offsetY, w, halfH);
    cCtx.clip();

    // SEA Vietnam tan-olive base with subtle light-grey underside
    const bg = cCtx.createLinearGradient(0, offsetY, 0, offsetY + halfH);
    bg.addColorStop(0, '#5a5a42');
    bg.addColorStop(0.78, '#54533c');
    bg.addColorStop(0.84, '#9aa2a8');
    bg.addColorStop(1, '#8c959c');
    cCtx.fillStyle = bg;
    cCtx.fillRect(0, offsetY, w, halfH);

    // Mirror-consistent organic jungle camo blotches across fuselage/wings
    const blotches: [number, number, number, number, string][] = [
      [0.18, 0.22, 0.14, 0.28, '#2f3d29'],
      [0.32, 0.44, 0.16, 0.34, '#3e5032'],
      [0.44, 0.18, 0.18, 0.30, '#6c5439'],
      [0.54, 0.52, 0.15, 0.28, '#2a3625'],
      [0.66, 0.28, 0.18, 0.36, '#3b4b32'],
      [0.78, 0.46, 0.17, 0.30, '#6a5237'],
      [0.90, 0.22, 0.15, 0.32, '#2d3b27'],
      [0.24, 0.62, 0.14, 0.24, '#6d563a'],
      [0.46, 0.64, 0.16, 0.22, '#3a4931'],
      [0.70, 0.66, 0.13, 0.22, '#2f3d29'],
    ];
    for (const [bt, by, rx, ry, col] of blotches) {
      cCtx.fillStyle = col;
      cCtx.beginPath();
      cCtx.ellipse(px(bt), offsetY + by * halfH, rx * w * 0.72, ry * halfH, 0, 0, Math.PI * 2);
      cCtx.fill();
    }

    // Re-apply subtle clean light-grey belly edge so underside stays authentic SEA scheme
    cCtx.fillStyle = 'rgba(154,162,168,0.88)';
    cCtx.fillRect(0, offsetY + halfH * 0.83, w, halfH * 0.17);

    drawHalfPanelGrid(cCtx, bCtx, rCtx, w, halfH, offsetY, px, 20, 6, 506, 0.30, 178, 0.2);

    // Signature black F-4E drooped nose radome & metal collar
    cCtx.fillStyle = '#1d2228';
    rectT(cCtx, px, 0.0, 0.165, offsetY, halfH);
    cCtx.fillStyle = '#64748b';
    rectT(cCtx, px, 0.165, 0.175, offsetY, halfH);
    rCtx.fillStyle = 'rgb(142,142,142)';
    rectT(rCtx, px, 0.0, 0.175, offsetY, halfH);

    // Rear bare-titanium heat shield near twin J79 exhausts
    const hsGrad = cCtx.createLinearGradient(px(0.84), 0, px(1.0), 0);
    hsGrad.addColorStop(0, '#5f6873');
    hsGrad.addColorStop(1, '#394049');
    cCtx.fillStyle = hsGrad;
    rectT(cCtx, px, 0.84, 1.0, offsetY + halfH * 0.22, halfH * 0.78);
    rCtx.fillStyle = 'rgb(78,78,78)';
    rectT(rCtx, px, 0.84, 1.0, offsetY + halfH * 0.22, halfH * 0.78);

    // Upright tactical US-674 marking
    cCtx.fillStyle = 'rgba(241,245,249,0.86)';
    cCtx.font = 'bold 44px "JetBrains Mono", monospace';
    cCtx.textAlign = 'center';
    cCtx.textBaseline = 'middle';
    cCtx.fillText('US-674', px(0.68), offsetY + halfH * 0.38);

    cCtx.restore();
    bCtx.restore();
    rCtx.restore();
  });
}

export function createSr71Skin(anisotropy: number): PbrTextureSet {
  return buildDualSideSkin(anisotropy, (cCtx, bCtx, rCtx, w, halfH, offsetY, isPort) => {
    const px = (t: number) => (isPort ? t * w : (1 - t) * w);
    cCtx.save();
    bCtx.save();
    rCtx.save();
    cCtx.beginPath();
    cCtx.rect(0, offsetY, w, halfH);
    cCtx.clip();

    // Radar-absorbent matte black titanium with subtle deep slate-blue thermal sheen
    const bg = cCtx.createLinearGradient(0, offsetY, 0, offsetY + halfH);
    bg.addColorStop(0, '#1e242e');
    bg.addColorStop(0.45, '#161b23');
    bg.addColorStop(1, '#0e1117');
    cCtx.fillStyle = bg;
    cCtx.fillRect(0, offsetY, w, halfH);

    drawHalfPanelGrid(cCtx, bCtx, rCtx, w, halfH, offsetY, px, 26, 6, 607, 0.38, 174, 0.22);

    // Thermal-stressed titanium skin rectangles for high micro-detail
    const rand = makeSeededRandom(606);
    for (let i = 0; i < 64; i++) {
      const rt = rand();
      const ry = offsetY + rand() * halfH;
      cCtx.fillStyle = rand() > 0.5 ? 'rgba(42,52,68,0.28)' : 'rgba(8,10,14,0.34)';
      rectT(cCtx, px, rt, rt + 0.02 + rand() * 0.05, ry, 10 + rand() * 32);
    }

    // Fine corrugated panel relief along chines & engine zone
    bCtx.fillStyle = 'rgb(154,154,154)';
    for (let ct = 0.24; ct < 0.92; ct += 0.008) {
      rectT(bCtx, px, ct, ct + 0.003, offsetY + halfH * 0.48, halfH * 0.14);
    }

    // Subtle red Lockheed NO STEP line along forward fuselage shoulder
    cCtx.strokeStyle = 'rgba(220,38,38,0.82)';
    cCtx.lineWidth = 3;
    cCtx.beginPath();
    cCtx.moveTo(px(0.28), offsetY + halfH * 0.28);
    cCtx.lineTo(px(0.68), offsetY + halfH * 0.28);
    cCtx.stroke();

    cCtx.fillStyle = 'rgba(220,38,38,0.88)';
    cCtx.font = 'bold 26px "JetBrains Mono", monospace';
    cCtx.textAlign = 'center';
    cCtx.textBaseline = 'middle';
    cCtx.fillText('NO STEP', px(0.46), offsetY + halfH * 0.23);

    // Upright silver-grey USAF SR-71 tail/fuselage stencil
    cCtx.fillStyle = '#a3b1c2';
    cCtx.font = 'bold 46px "Chakra Petch", sans-serif';
    cCtx.fillText('972-BB', px(0.76), offsetY + halfH * 0.42);

    cCtx.restore();
    bCtx.restore();
    rCtx.restore();
  });
}

export function createFa18Skin(anisotropy: number): PbrTextureSet {
  return buildDualSideSkin(anisotropy, (cCtx, bCtx, rCtx, w, halfH, offsetY, isPort) => {
    const px = (t: number) => (isPort ? t * w : (1 - t) * w);
    cCtx.save();
    bCtx.save();
    rCtx.save();
    cCtx.beginPath();
    cCtx.rect(0, offsetY, w, halfH);
    cCtx.clip();

    // US Navy Light/Dark Ghost Gray tactical scheme
    const bg = cCtx.createLinearGradient(0, offsetY, 0, offsetY + halfH);
    bg.addColorStop(0, '#788594');
    bg.addColorStop(0.42, '#8694a3');
    bg.addColorStop(0.55, '#a8b4c2');
    bg.addColorStop(1, '#bcc7d3');
    cCtx.fillStyle = bg;
    cCtx.fillRect(0, offsetY, w, halfH);

    drawHalfPanelGrid(cCtx, bCtx, rCtx, w, halfH, offsetY, px, 22, 6, 712, 0.28, 138, 0.16);

    // Subtle salt-spray naval weathering
    const rand = makeSeededRandom(718);
    for (let i = 0; i < 42; i++) {
      const mt = rand();
      const my = offsetY + rand() * halfH;
      cCtx.fillStyle = rand() > 0.5 ? 'rgba(62,74,88,0.18)' : 'rgba(218,226,235,0.15)';
      cCtx.beginPath();
      cCtx.ellipse(px(mt), my, 36 + rand() * 72, 16 + rand() * 36, 0, 0, Math.PI * 2);
      cCtx.fill();
    }

    // Radome tip & anti-glare canopy collar
    cCtx.fillStyle = '#5a6674';
    rectT(cCtx, px, 0.0, 0.17, offsetY, halfH);
    rCtx.fillStyle = 'rgb(162,162,162)';
    rectT(rCtx, px, 0.0, 0.17, offsetY, halfH);

    // Subtle dark-blue squadron spine stripe
    cCtx.fillStyle = '#1e3a5f';
    rectT(cCtx, px, 0.28, 0.86, offsetY + halfH * 0.08, halfH * 0.06);

    // Intake warning chevron & NAVY low-vis stencil
    cCtx.fillStyle = 'rgba(185,28,28,0.72)';
    cCtx.beginPath();
    cCtx.moveTo(px(0.28), offsetY + halfH * 0.58);
    cCtx.lineTo(px(0.31), offsetY + halfH * 0.53);
    cCtx.lineTo(px(0.31), offsetY + halfH * 0.63);
    cCtx.closePath();
    cCtx.fill();

    cCtx.fillStyle = 'rgba(30,41,59,0.72)';
    cCtx.font = 'bold 42px "Chakra Petch", sans-serif';
    cCtx.textAlign = 'center';
    cCtx.textBaseline = 'middle';
    cCtx.fillText('NAVY 301', px(0.68), offsetY + halfH * 0.40);

    cCtx.restore();
    bCtx.restore();
    rCtx.restore();
  });
}

export function createA10Skin(anisotropy: number): PbrTextureSet {
  return buildDualSideSkin(anisotropy, (cCtx, bCtx, rCtx, w, halfH, offsetY, isPort) => {
    const px = (t: number) => (isPort ? t * w : (1 - t) * w);
    cCtx.save();
    bCtx.save();
    rCtx.save();
    cCtx.beginPath();
    cCtx.rect(0, offsetY, w, halfH);
    cCtx.clip();

    // USAF Two-tone Ghost Charcoal / Gunship Gray matte finish
    const bg = cCtx.createLinearGradient(0, offsetY, 0, offsetY + halfH);
    bg.addColorStop(0, '#4f575f');
    bg.addColorStop(0.55, '#5b646c');
    bg.addColorStop(0.68, '#737d87');
    bg.addColorStop(1, '#828d96');
    cCtx.fillStyle = bg;
    cCtx.fillRect(0, offsetY, w, halfH);

    // Subtle olive-slate tactical patches
    const patches: [number, number, number, number][] = [
      [0.24, 0.30, 0.14, 0.25],
      [0.48, 0.26, 0.18, 0.28],
      [0.72, 0.40, 0.16, 0.26],
      [0.88, 0.32, 0.12, 0.24],
    ];
    for (const [pt, py, rx, ry] of patches) {
      cCtx.fillStyle = 'rgba(56,64,70,0.45)';
      cCtx.beginPath();
      cCtx.ellipse(px(pt), offsetY + py * halfH, rx * w * 0.7, ry * halfH, 0, 0, Math.PI * 2);
      cCtx.fill();
    }

    drawHalfPanelGrid(cCtx, bCtx, rCtx, w, halfH, offsetY, px, 20, 6, 822, 0.34, 192, 0.22);

    // Subtle Warthog tooth-inspired nose accent band (clean minimal geometric chevron)
    cCtx.fillStyle = '#e5e7eb';
    cCtx.beginPath();
    cCtx.moveTo(px(0.06), offsetY + halfH * 0.48);
    cCtx.lineTo(px(0.18), offsetY + halfH * 0.38);
    cCtx.lineTo(px(0.16), offsetY + halfH * 0.56);
    cCtx.closePath();
    cCtx.fill();
    cCtx.strokeStyle = '#991b1b';
    cCtx.lineWidth = 4;
    cCtx.stroke();

    // Gun soot streak along lower nose near GAU-8 muzzle
    const soot = cCtx.createLinearGradient(px(0.05), 0, px(0.32), 0);
    soot.addColorStop(0, 'rgba(17,24,39,0.55)');
    soot.addColorStop(1, 'rgba(17,24,39,0)');
    cCtx.fillStyle = soot;
    rectT(cCtx, px, 0.05, 0.32, offsetY + halfH * 0.64, halfH * 0.16);

    // Upright HOG-077 marking
    cCtx.fillStyle = 'rgba(226,232,240,0.78)';
    cCtx.font = 'bold 42px "JetBrains Mono", monospace';
    cCtx.textAlign = 'center';
    cCtx.textBaseline = 'middle';
    cCtx.fillText('HOG-077', px(0.58), offsetY + halfH * 0.40);

    cCtx.restore();
    bCtx.restore();
    rCtx.restore();
  });
}

export function createTyphoonSkin(anisotropy: number): PbrTextureSet {
  return buildDualSideSkin(anisotropy, (cCtx, bCtx, rCtx, w, halfH, offsetY, isPort) => {
    const px = (t: number) => (isPort ? t * w : (1 - t) * w);
    cCtx.save();
    bCtx.save();
    rCtx.save();
    cCtx.beginPath();
    cCtx.rect(0, offsetY, w, halfH);
    cCtx.clip();

    // Smooth European Barley / Camouflage Gray composite skin
    const bg = cCtx.createLinearGradient(0, offsetY, 0, offsetY + halfH);
    bg.addColorStop(0, '#8d99a6');
    bg.addColorStop(0.45, '#99a5b2');
    bg.addColorStop(0.65, '#aeb8c3');
    bg.addColorStop(1, '#bcc5ce');
    cCtx.fillStyle = bg;
    cCtx.fillRect(0, offsetY, w, halfH);

    drawHalfPanelGrid(cCtx, bCtx, rCtx, w, halfH, offsetY, px, 20, 6, 902, 0.22, 132, 0.12);

    // Subtle darker nose radome cone & metallic rim
    cCtx.fillStyle = '#68737f';
    rectT(cCtx, px, 0.0, 0.165, offsetY, halfH);
    rCtx.fillStyle = 'rgb(150,150,150)';
    rectT(rCtx, px, 0.0, 0.165, offsetY, halfH);

    // Subtle access hatch frames & dorsal warning strip
    cCtx.strokeStyle = 'rgba(30,41,59,0.45)';
    cCtx.lineWidth = 2.5;
    for (const ht of [0.32, 0.48, 0.62]) {
      const x0 = Math.min(px(ht), px(ht + 0.036));
      cCtx.strokeRect(x0, offsetY + halfH * 0.36, Math.abs(px(ht + 0.036) - px(ht)), halfH * 0.16);
    }

    // Clean low-vis EF-024 stencil + subtle European roundel accent
    cCtx.fillStyle = 'rgba(30,41,59,0.72)';
    cCtx.font = 'bold 40px "Chakra Petch", sans-serif';
    cCtx.textAlign = 'center';
    cCtx.textBaseline = 'middle';
    cCtx.fillText('EF-024', px(0.70), offsetY + halfH * 0.38);

    cCtx.restore();
    bCtx.restore();
    rCtx.restore();
  });
}

export function createB777Skin(anisotropy: number): PbrTextureSet {
  return buildDualSideSkin(anisotropy, (cCtx, bCtx, rCtx, w, halfH, offsetY, isPort) => {
    const px = (t: number) => (isPort ? t * w : (1 - t) * w);
    cCtx.save();
    bCtx.save();
    rCtx.save();
    cCtx.beginPath();
    cCtx.rect(0, offsetY, w, halfH);
    cCtx.clip();

    // Pearl white international widebody crown & dark slate-blue lower belly
    cCtx.fillStyle = '#f8fafc';
    cCtx.fillRect(0, offsetY, w, halfH);
    bCtx.fillStyle = 'rgb(128,128,128)';
    bCtx.fillRect(0, offsetY, w, halfH);
    rCtx.fillStyle = 'rgb(72,72,72)';
    rCtx.fillRect(0, offsetY, w, halfH);

    // Sweeping royal-blue lower belly + sleek gold cheatline stripe
    cCtx.fillStyle = '#0f2f6a';
    cCtx.fillRect(0, offsetY + halfH * 0.62, w, halfH * 0.38);
    cCtx.fillStyle = '#d4a11e';
    cCtx.fillRect(0, offsetY + halfH * 0.59, w, halfH * 0.032);
    cCtx.fillStyle = '#1e50a2';
    cCtx.fillRect(0, offsetY + halfH * 0.555, w, halfH * 0.035);

    drawHalfPanelGrid(cCtx, bCtx, rCtx, w, halfH, offsetY, px, 28, 6, 977, 0.14, 72, 0.10);

    // Passenger doors (4 per side)
    for (const dt of [0.17, 0.35, 0.58, 0.77]) {
      const dx = px(dt);
      const dw = w * 0.022;
      const dh = halfH * 0.25;
      const dy = offsetY + halfH * 0.32;
      cCtx.strokeStyle = 'rgba(30,41,59,0.58)';
      cCtx.lineWidth = 2.4;
      cCtx.beginPath();
      cCtx.roundRect(dx - dw / 2, dy, dw, dh, 7);
      cCtx.stroke();
      cCtx.fillStyle = '#0f172a';
      cCtx.fillRect(dx - 5, dy + 16, 10, 14);
    }

    // Dense aligned illuminated passenger window row along entire fuselage cylinder
    const winCount = 46;
    for (let i = 0; i < winCount; i++) {
      const t = 0.195 + (i / (winCount - 1)) * 0.55;
      if (Math.abs(t - 0.35) < 0.014 || Math.abs(t - 0.58) < 0.014) continue;
      const wx = px(t);
      const wy = offsetY + halfH * 0.41;
      cCtx.fillStyle = '#334155';
      cCtx.beginPath();
      cCtx.roundRect(wx - 5.5, wy - 9, 11, 18, 4);
      cCtx.fill();
      cCtx.fillStyle = i % 5 === 0 ? '#fef3c7' : i % 3 === 0 ? '#bae6fd' : '#1e293b';
      cCtx.beginPath();
      cCtx.roundRect(wx - 4, wy - 7.5, 8, 15, 3);
      cCtx.fill();
      rCtx.fillStyle = 'rgb(16,16,16)';
      rCtx.fillRect(wx - 4, wy - 7.5, 8, 15);
    }

    // Airline title & crisp upright tail registration AV-773
    cCtx.fillStyle = '#0f2f6a';
    cCtx.font = 'bold 54px "Chakra Petch", sans-serif';
    cCtx.textAlign = 'left';
    cCtx.fillText('AERO INTERCONTINENTAL', isPort ? px(0.20) : px(0.41), offsetY + halfH * 0.31);

    cCtx.fillStyle = '#0f172a';
    cCtx.font = 'bold 30px "JetBrains Mono", monospace';
    cCtx.fillText('AV-773', isPort ? px(0.79) : px(0.84), offsetY + halfH * 0.42);

    cCtx.restore();
    bCtx.restore();
    rCtx.restore();
  });
}

export function createC130Skin(anisotropy: number): PbrTextureSet {
  return buildDualSideSkin(anisotropy, (cCtx, bCtx, rCtx, w, halfH, offsetY, isPort) => {
    const px = (t: number) => (isPort ? t * w : (1 - t) * w);
    cCtx.save();
    bCtx.save();
    rCtx.save();
    cCtx.beginPath();
    cCtx.rect(0, offsetY, w, halfH);
    cCtx.clip();

    // Matte tactical olive-slate Hercules transport finish
    const bg = cCtx.createLinearGradient(0, offsetY, 0, offsetY + halfH);
    bg.addColorStop(0, '#535e4f');
    bg.addColorStop(0.55, '#4c5749');
    bg.addColorStop(0.82, '#5c6659');
    bg.addColorStop(1, '#464e44');
    cCtx.fillStyle = bg;
    cCtx.fillRect(0, offsetY, w, halfH);

    drawHalfPanelGrid(cCtx, bCtx, rCtx, w, halfH, offsetY, px, 22, 6, 1301, 0.32, 206, 0.24);

    // Matte black radar nose radome
    cCtx.fillStyle = '#1b2024';
    rectT(cCtx, px, 0.0, 0.115, offsetY, halfH);

    // High-visibility tactical ID bands near aft cargo ramp
    cCtx.fillStyle = 'rgba(226,232,240,0.45)';
    rectT(cCtx, px, 0.72, 0.745, offsetY, halfH);

    // Small paratroop circular windows & rear door outline
    for (const wt of [0.28, 0.34, 0.42, 0.50, 0.58]) {
      cCtx.fillStyle = '#1e293b';
      cCtx.beginPath();
      cCtx.arc(px(wt), offsetY + halfH * 0.46, 9, 0, Math.PI * 2);
      cCtx.fill();
      cCtx.strokeStyle = '#94a3b8';
      cCtx.lineWidth = 2;
      cCtx.stroke();
    }

    // Upright Hercules stencil
    cCtx.fillStyle = 'rgba(241,245,249,0.78)';
    cCtx.font = 'bold 44px "Chakra Petch", sans-serif';
    cCtx.textAlign = 'center';
    cCtx.textBaseline = 'middle';
    cCtx.fillText('HERC-13', px(0.64), offsetY + halfH * 0.36);

    cCtx.restore();
    bCtx.restore();
    rCtx.restore();
  });
}

export function createF22Skin(anisotropy: number): PbrTextureSet {
  return buildDualSideSkin(anisotropy, (cCtx, bCtx, rCtx, w, halfH, offsetY, isPort) => {
    const px = (t: number) => (isPort ? t * w : (1 - t) * w);
    cCtx.save();
    bCtx.save();
    rCtx.save();
    cCtx.beginPath();
    cCtx.rect(0, offsetY, w, halfH);
    cCtx.clip();

    // Metallic-matte RAM stealth Raptor base with signature silver-slate sheen
    const bg = cCtx.createLinearGradient(0, offsetY, 0, offsetY + halfH);
    bg.addColorStop(0, '#5a626d');
    bg.addColorStop(0.45, '#68717e');
    bg.addColorStop(0.62, '#7b8492');
    bg.addColorStop(1, '#636c79');
    cCtx.fillStyle = bg;
    cCtx.fillRect(0, offsetY, w, halfH);

    // Sawtooth radar-absorbent stealth panel patches (distinctive F-22 diamond/zig-zag edges)
    const saws: [number, number, number, string][] = [
      [0.18, 0.28, 0.14, '#4c545f'],
      [0.34, 0.44, 0.16, '#87909d'],
      [0.50, 0.30, 0.15, '#4c545f'],
      [0.64, 0.50, 0.16, '#848d9b'],
      [0.80, 0.34, 0.14, '#48505a'],
    ];
    for (const [st, sy, span, col] of saws) {
      cCtx.fillStyle = col;
      cCtx.beginPath();
      const x0 = px(st);
      const x1 = px(st + span);
      const xm = (x0 + x1) * 0.5;
      const yc = offsetY + sy * halfH;
      cCtx.moveTo(x0, yc);
      cCtx.lineTo(xm, yc - halfH * 0.16);
      cCtx.lineTo(x1, yc);
      cCtx.lineTo(xm, yc + halfH * 0.16);
      cCtx.closePath();
      cCtx.fill();

      // Slight metallic specular variation on RAM tape vs coated panels
      rCtx.fillStyle = col === '#4c545f' ? 'rgb(148,148,148)' : 'rgb(88,88,88)';
      rCtx.beginPath();
      rCtx.moveTo(x0, yc);
      rCtx.lineTo(xm, yc - halfH * 0.16);
      rCtx.lineTo(x1, yc);
      rCtx.lineTo(xm, yc + halfH * 0.16);
      rCtx.closePath();
      rCtx.fill();
    }

    drawHalfPanelGrid(cCtx, bCtx, rCtx, w, halfH, offsetY, px, 18, 6, 1222, 0.18, 114, 0.12);

    // Subtle crisp low-vis FF-092 stencil
    cCtx.fillStyle = 'rgba(226,232,240,0.68)';
    cCtx.font = 'bold 40px "JetBrains Mono", monospace';
    cCtx.textAlign = 'center';
    cCtx.textBaseline = 'middle';
    cCtx.fillText('FF-092', px(0.73), offsetY + halfH * 0.36);

    cCtx.restore();
    bCtx.restore();
    rCtx.restore();
  });
}

export function createRunwayTexture(anisotropy: number, designator = '36'): PbrTextureSet {
  const width = 512;
  const height = 2048;
  const color = document.createElement('canvas');
  const bump = document.createElement('canvas');
  const rough = document.createElement('canvas');
  color.width = bump.width = rough.width = width;
  color.height = bump.height = rough.height = height;

  const cCtx = color.getContext('2d')!;
  const bCtx = bump.getContext('2d')!;
  const rCtx = rough.getContext('2d')!;

  // Asphalt base
  cCtx.fillStyle = '#252930';
  cCtx.fillRect(0, 0, width, height);
  bCtx.fillStyle = 'rgb(128,128,128)';
  bCtx.fillRect(0, 0, width, height);
  rCtx.fillStyle = 'rgb(205,205,205)';
  rCtx.fillRect(0, 0, width, height);

  // Granular asphalt noise
  const rand = makeSeededRandom(808);
  for (let i = 0; i < 6500; i++) {
    const x = rand() * width;
    const y = rand() * height;
    const v = 26 + Math.floor(rand() * 28);
    cCtx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
    cCtx.fillRect(x, y, 2 + rand() * 3, 2 + rand() * 3);
    const bv = 90 + Math.floor(rand() * 80);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, 2, 2);
  }

  // Rubber tire skid marks in touchdown zones
  for (const ty of [height * 0.16, height * 0.84]) {
    for (let i = 0; i < 6; i++) {
      const rx = width * 0.34 + i * 26 + (rand() - 0.5) * 14;
      const grad = cCtx.createLinearGradient(rx, ty - 160, rx, ty + 160);
      grad.addColorStop(0, 'rgba(12,12,14,0)');
      grad.addColorStop(0.5, 'rgba(12,12,14,0.52)');
      grad.addColorStop(1, 'rgba(12,12,14,0)');
      cCtx.fillStyle = grad;
      cCtx.fillRect(rx, ty - 160, 14, 320);

      rCtx.fillStyle = 'rgba(120,120,120,0.4)';
      rCtx.fillRect(rx, ty - 110, 14, 220);
    }
  }

  // Outer edge white lines
  cCtx.fillStyle = '#e5e7eb';
  cCtx.fillRect(20, 16, 10, height - 32);
  cCtx.fillRect(width - 30, 16, 10, height - 32);

  // Threshold piano keys (both ends)
  for (const startY of [38, height - 158]) {
    for (let i = 0; i < 4; i++) {
      cCtx.fillRect(58 + i * 36, startY, 20, 120);
      cCtx.fillRect(width - 78 - i * 36, startY, 20, 120);
    }
  }

  // Centerline dashes
  for (let y = 240; y < height - 260; y += 112) {
    cCtx.fillRect(width / 2 - 5, y, 10, 64);
  }

  // Aiming point blocks
  for (const ay of [380, height - 490]) {
    cCtx.fillRect(width * 0.24, ay, 48, 110);
    cCtx.fillRect(width * 0.76 - 48, ay, 48, 110);
  }

  // Runway numbers
  cCtx.save();
  cCtx.fillStyle = '#f1f5f9';
  cCtx.font = 'bold 92px "Chakra Petch", sans-serif';
  cCtx.textAlign = 'center';
  cCtx.fillText(designator, width / 2, height - 220);
  cCtx.translate(width / 2, 240);
  cCtx.rotate(Math.PI);
  cCtx.fillText(designator === '36' ? '18' : '09', 0, 0);
  cCtx.restore();

  return finalizeSet({ color, bump, rough, cCtx, bCtx, rCtx }, anisotropy);
}

export function createCarrierDeckTexture(anisotropy: number): PbrTextureSet {
  const width = 512;
  const height = 2048;
  const color = document.createElement('canvas');
  const bump = document.createElement('canvas');
  const rough = document.createElement('canvas');
  color.width = bump.width = rough.width = width;
  color.height = bump.height = rough.height = height;

  const cCtx = color.getContext('2d')!;
  const bCtx = bump.getContext('2d')!;
  const rCtx = rough.getContext('2d')!;

  // Dark non-skid naval deck
  cCtx.fillStyle = '#2d333b';
  cCtx.fillRect(0, 0, width, height);
  bCtx.fillStyle = 'rgb(128,128,128)';
  bCtx.fillRect(0, 0, width, height);
  rCtx.fillStyle = 'rgb(218,218,218)';
  rCtx.fillRect(0, 0, width, height);

  const rand = makeSeededRandom(909);
  for (let i = 0; i < 8000; i++) {
    const x = rand() * width;
    const y = rand() * height;
    const v = 32 + Math.floor(rand() * 26);
    cCtx.fillStyle = `rgb(${v},${v + 4},${v + 8})`;
    cCtx.fillRect(x, y, 3, 3);
    const bv = 80 + Math.floor(rand() * 100);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, 2, 2);
  }

  // Steel plate grid
  cCtx.strokeStyle = 'rgba(15,19,24,0.38)';
  cCtx.lineWidth = 2;
  for (let y = 0; y < height; y += 128) {
    cCtx.beginPath();
    cCtx.moveTo(0, y);
    cCtx.lineTo(width, y);
    cCtx.stroke();
  }

  // Landing corridor white & yellow foul lines
  cCtx.fillStyle = '#facc15';
  cCtx.fillRect(28, 80, 12, height - 160);
  cCtx.fillRect(width - 40, 80, 12, height - 160);

  // Centerline red/white dashed stripe
  for (let y = 140; y < height - 140; y += 90) {
    cCtx.fillStyle = '#f8fafc';
    cCtx.fillRect(width * 0.44 - 6, y, 12, 52);
    cCtx.fillStyle = '#dc2626';
    cCtx.fillRect(width * 0.44 - 2, y + 8, 4, 36);
  }

  // Arresting cables (4 transverse dark steel wires)
  for (let i = 0; i < 4; i++) {
    const cy = height - 420 - i * 85;
    cCtx.fillStyle = '#0f172a';
    cCtx.fillRect(36, cy, width - 72, 6);
    bCtx.fillStyle = 'rgb(245,245,245)';
    bCtx.fillRect(36, cy, width - 72, 6);
  }

  // Catapult tracks
  cCtx.fillStyle = '#111827';
  cCtx.fillRect(width * 0.31, 140, 10, 760);
  cCtx.fillRect(width * 0.62, 140, 10, 760);

  // Hull number 77
  cCtx.fillStyle = '#f1f5f9';
  cCtx.font = 'bold 124px "Chakra Petch", sans-serif';
  cCtx.textAlign = 'center';
  cCtx.fillText('77', width * 0.45, 290);

  // Yellow & red blast deflector / edge hazard stripes
  cCtx.fillStyle = '#ef4444';
  cCtx.fillRect(width * 0.25, height - 140, width * 0.38, 12);
  cCtx.fillStyle = '#eab308';
  cCtx.fillRect(width * 0.25, height - 128, width * 0.38, 10);

  return finalizeSet({ color, bump, rough, cCtx, bCtx, rCtx }, anisotropy);
}

export function createTerrainTexture(anisotropy: number, style: 'grass' | 'rock'): PbrTextureSet {
  const size = 512;
  const t = makeCanvasTriple(size);
  const rand = makeSeededRandom(style === 'grass' ? 701 : 702);

  t.cCtx.fillStyle = style === 'grass' ? '#3f5a36' : '#5e5a54';
  t.cCtx.fillRect(0, 0, size, size);
  t.bCtx.fillStyle = 'rgb(128,128,128)';
  t.bCtx.fillRect(0, 0, size, size);
  t.rCtx.fillStyle = style === 'grass' ? 'rgb(225,225,225)' : 'rgb(210,210,210)';
  t.rCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 10 + rand() * 38;
    if (style === 'grass') {
      const palette = ['rgba(76,104,54,0.34)', 'rgba(48,72,40,0.32)', 'rgba(104,116,62,0.22)', 'rgba(84,78,56,0.18)'];
      t.cCtx.fillStyle = palette[Math.floor(rand() * palette.length)];
    } else {
      const palette = ['rgba(122,116,108,0.3)', 'rgba(72,68,64,0.34)', 'rgba(155,148,136,0.24)', 'rgba(88,96,74,0.18)'];
      t.cCtx.fillStyle = palette[Math.floor(rand() * palette.length)];
    }
    t.cCtx.beginPath();
    t.cCtx.arc(x, y, rad, 0, Math.PI * 2);
    t.cCtx.fill();

    const bv = 80 + Math.floor(rand() * 100);
    t.bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.35)`;
    t.bCtx.beginPath();
    t.bCtx.arc(x, y, rad * 0.7, 0, Math.PI * 2);
    t.bCtx.fill();
  }

  return finalizeSet(t, anisotropy, style === 'grass' ? 8 : 4, style === 'grass' ? 8 : 4);
}

export function createOceanBumpTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgb(128,128,128)';
  ctx.fillRect(0, 0, size, size);

  const rand = makeSeededRandom(1234);
  for (let i = 0; i < 900; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 18 + rand() * 54;
    const h = 4 + rand() * 10;
    const v = 90 + Math.floor(rand() * 90);
    ctx.fillStyle = `rgba(${v},${v},${v},0.38)`;
    ctx.beginPath();
    ctx.ellipse(x, y, w, h, (rand() - 0.5) * 0.35, 0, Math.PI * 2);
    ctx.fill();
  }
  return configureTexture(c, false, anisotropy, 64, 64);
}

export function createHangarFloorTexture(anisotropy: number): PbrTextureSet {
  const size = 1024;
  const t = makeCanvasTriple(size);
  t.cCtx.fillStyle = '#47505c';
  t.cCtx.fillRect(0, 0, size, size);
  drawPanelLinesAndRivets(t.cCtx, t.bCtx, t.rCtx, size, 8, 8, 888, 0.16, 92, 0.12);

  // Clean epoxy-coated hangar bay perimeter & subtle alignment markings
  t.cCtx.strokeStyle = 'rgba(234,179,8,0.82)';
  t.cCtx.lineWidth = 8;
  t.cCtx.strokeRect(72, 72, size - 144, size - 144);

  t.cCtx.strokeStyle = 'rgba(255,255,255,0.22)';
  t.cCtx.lineWidth = 4;
  t.cCtx.beginPath();
  t.cCtx.arc(size / 2, size / 2, 260, 0, Math.PI * 2);
  t.cCtx.stroke();

  t.cCtx.strokeStyle = 'rgba(234,179,8,0.65)';
  t.cCtx.setLineDash([28, 22]);
  t.cCtx.lineWidth = 5;
  t.cCtx.beginPath();
  t.cCtx.moveTo(size / 2, 74);
  t.cCtx.lineTo(size / 2, size - 74);
  t.cCtx.stroke();
  t.cCtx.setLineDash([]);

  // Slight reflection shine along the central epoxy bay pad
  const shine = t.rCtx.createRadialGradient(size / 2, size / 2, 40, size / 2, size / 2, 440);
  shine.addColorStop(0, 'rgba(65,65,65,0.55)');
  shine.addColorStop(1, 'rgba(135,135,135,0.1)');
  t.rCtx.fillStyle = shine;
  t.rCtx.fillRect(0, 0, size, size);

  return finalizeSet(t, anisotropy);
}

export function createSoftRadialTexture(innerColor: string, outerColor: string): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, innerColor);
  grad.addColorStop(1, outerColor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
