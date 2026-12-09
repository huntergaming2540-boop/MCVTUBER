import * as THREE from 'three';
import {
  DEFAULT_PUPIL_SCALE,
  computeAdaptivePupilScale,
  createNeutralBlendshapes,
  evaluatePupilOffset,
  extractFaceRigRegions,
  parseHexRgb,
  sanitizePupilScale,
  type ColoredFacePixel,
  type FaceBlendshapes,
  type FaceRigRegions,
  type PixelRectBounds,
} from './faceRigMath';
import type { CinematicAvatarMaterial } from './materials';
import type { FaceFeatureMap } from './types';
import { PIXEL_SIZE, srgbByteToLinear } from './voxelExtruder';

/**
 * Helper to build a single merged vertex-colored 3D voxel-prism BufferGeometry
 * from a list of colored 8x8 face pixels centered around a local pivot (pivotX, pivotY).
 */
function buildPixelClusterGeometry(
  pixels: ColoredFacePixel[],
  pivotX: number,
  pivotY: number,
  zStartPx: number,
  zEndPx: number,
  scaleX = 1.0,
  scaleY = 1.0,
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  if (pixels.length === 0) return geo;

  const pos: number[] = [];
  const norm: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];

  const z0 = zStartPx * PIXEL_SIZE;
  const z1 = zEndPx * PIXEL_SIZE;

  const pushQuad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    n: [number, number, number],
    r: number,
    g: number,
    b: number,
    shade: number,
  ) => {
    const base = pos.length / 3;
    pos.push(...p0, ...p1, ...p2, ...p3);
    norm.push(...n, ...n, ...n, ...n);
    col.push(
      r * shade,
      g * shade,
      b * shade,
      r * shade,
      g * shade,
      b * shade,
      r * shade,
      g * shade,
      b * shade,
      r * shade,
      g * shade,
      b * shade,
    );
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  for (const px of pixels) {
    const r = srgbByteToLinear(px.r);
    const g = srgbByteToLinear(px.g);
    const b = srgbByteToLinear(px.b);

    const x0 = (px.x - pivotX) * PIXEL_SIZE * scaleX;
    const x1 = (px.x + 1 - pivotX) * PIXEL_SIZE * scaleX;
    // Face Y runs top (0) to bottom (7), world Y runs up (+4 -> -4)
    const y1 = (pivotY - px.y) * PIXEL_SIZE * scaleY;
    const y0 = (pivotY - (px.y + 1)) * PIXEL_SIZE * scaleY;

    // Front (+Z)
    pushQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], r, g, b, 1.0);
    // Top (+Y)
    pushQuad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], r, g, b, 1.03);
    // Bottom (-Y)
    pushQuad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], r, g, b, 0.82);
    // Right (+X)
    pushQuad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], r, g, b, 0.94);
    // Left (-X)
    pushQuad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], r, g, b, 0.94);
  }

  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds an eyelid slab pivoted at its top edge (y = 0 downward to -height)
 * with skin tone body + subtle darker lash rim along its bottom edge.
 */
function buildEyelidGeometry(
  bounds: PixelRectBounds,
  eyelidHex: string,
  zStartPx: number,
  zEndPx: number,
): THREE.BufferGeometry {
  const [er, eg, eb] = parseHexRgb(eyelidHex);
  const r = srgbByteToLinear(er);
  const g = srgbByteToLinear(eg);
  const b = srgbByteToLinear(eb);

  const w = bounds.width * PIXEL_SIZE;
  const h = bounds.height * PIXEL_SIZE;
  const lashH = Math.min(h * 0.22, 0.22 * PIXEL_SIZE);

  const x0 = -w * 0.5;
  const x1 = w * 0.5;
  const z0 = zStartPx * PIXEL_SIZE;
  const z1 = zEndPx * PIXEL_SIZE;

  const pos: number[] = [];
  const norm: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];

  const addBox = (
    bx0: number,
    bx1: number,
    by0: number,
    by1: number,
    bz0: number,
    bz1: number,
    cr: number,
    cg: number,
    cb: number,
  ) => {
    const q = (
      p0: [number, number, number],
      p1: [number, number, number],
      p2: [number, number, number],
      p3: [number, number, number],
      n: [number, number, number],
      s: number,
    ) => {
      const base = pos.length / 3;
      pos.push(...p0, ...p1, ...p2, ...p3);
      norm.push(...n, ...n, ...n, ...n);
      col.push(
        cr * s, cg * s, cb * s,
        cr * s, cg * s, cb * s,
        cr * s, cg * s, cb * s,
        cr * s, cg * s, cb * s,
      );
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };
    q([bx0, by0, bz1], [bx1, by0, bz1], [bx1, by1, bz1], [bx0, by1, bz1], [0, 0, 1], 1.0);
    q([bx0, by1, bz1], [bx1, by1, bz1], [bx1, by1, bz0], [bx0, by1, bz0], [0, 1, 0], 1.02);
    q([bx0, by0, bz0], [bx1, by0, bz0], [bx1, by0, bz1], [bx0, by0, bz1], [0, -1, 0], 0.8);
    q([bx1, by0, bz1], [bx1, by0, bz0], [bx1, by1, bz0], [bx1, by1, bz1], [1, 0, 0], 0.94);
    q([bx0, by0, bz0], [bx0, by0, bz1], [bx0, by1, bz1], [bx0, by1, bz0], [-1, 0, 0], 0.94);
  };

  // Upper skin lid
  addBox(x0, x1, -(h - lashH), 0, z0, z1, r, g, b);
  // Subtle darker eyelash line along lower edge of closing lid
  addBox(x0, x1, -h, -(h - lashH), z0, z1 + 0.012 * PIXEL_SIZE, r * 0.42, g * 0.36, b * 0.36);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Builds an expressive open mouth 3D cavity box (dark interior + subtle top tooth highlight)
 * centered at local (0, 0) spanning width x height.
 */
function buildOpenMouthGeometry(
  bounds: PixelRectBounds,
  interiorHex: string,
  zStartPx: number,
  zEndPx: number,
): THREE.BufferGeometry {
  const [mr, mg, mb] = parseHexRgb(interiorHex);
  const r = srgbByteToLinear(mr);
  const g = srgbByteToLinear(mg);
  const b = srgbByteToLinear(mb);

  const w = bounds.width * PIXEL_SIZE * 0.94;
  const h = Math.max(bounds.height, 1) * PIXEL_SIZE;
  const toothH = h * 0.24;

  const x0 = -w * 0.5;
  const x1 = w * 0.5;
  const y0 = -h * 0.5;
  const y1 = h * 0.5;
  const z0 = zStartPx * PIXEL_SIZE;
  const z1 = zEndPx * PIXEL_SIZE;

  const pos: number[] = [];
  const norm: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];

  const pushQuad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    n: [number, number, number],
    cr: number,
    cg: number,
    cb: number,
  ) => {
    const base = pos.length / 3;
    pos.push(...p0, ...p1, ...p2, ...p3);
    norm.push(...n, ...n, ...n, ...n);
    col.push(cr, cg, cb, cr, cg, cb, cr, cg, cb, cr, cg, cb);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  // Dark mouth cavity
  pushQuad([x0, y0, z1], [x1, y0, z1], [x1, y1 - toothH, z1], [x0, y1 - toothH, z1], [0, 0, 1], r, g, b);
  // Subtle crisp upper teeth bar
  const tCol = srgbByteToLinear(242);
  pushQuad(
    [x0 * 0.92, y1 - toothH, z1 + 0.008 * PIXEL_SIZE],
    [x1 * 0.92, y1 - toothH, z1 + 0.008 * PIXEL_SIZE],
    [x1 * 0.92, y1, z1 + 0.008 * PIXEL_SIZE],
    [x0 * 0.92, y1, z1 + 0.008 * PIXEL_SIZE],
    [0, 0, 1],
    tCol,
    tCol,
    tCol,
  );
  // Subtle lower lip/tongue depth rim
  pushQuad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], r * 0.8, g * 0.8, b * 0.8);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Live Animated 3D Facial Sub-Rig mounted inside the Head mesh space.
 * Renders Pupils, Eyelids, 3D Extruded Eyebrows, and Animated Mouth layers
 * driven by ARKit/MediaPipe blendshapes + natural auto-blink & idle micro-gaze.
 */
export class FaceRig3D {
  readonly group = new THREE.Group();

  private material: CinematicAvatarMaterial;
  private regions: FaceRigRegions | null = null;

  private rightPupilPivot = new THREE.Group();
  private leftPupilPivot = new THREE.Group();
  private rightPupilMesh: THREE.Mesh;
  private leftPupilMesh: THREE.Mesh;

  private rightEyelidPivot = new THREE.Group();
  private leftEyelidPivot = new THREE.Group();
  private rightEyelidMesh: THREE.Mesh;
  private leftEyelidMesh: THREE.Mesh;

  private rightBrowPivot = new THREE.Group();
  private leftBrowPivot = new THREE.Group();
  private rightBrowMesh: THREE.Mesh;
  private leftBrowMesh: THREE.Mesh;

  private mouthPivot = new THREE.Group();
  private mouthClosedMesh: THREE.Mesh;
  private mouthOpenMesh: THREE.Mesh;

  // Base anchor positions (in local head coordinates)
  private rightPupilBase = new THREE.Vector3();
  private leftPupilBase = new THREE.Vector3();
  private rightBrowBase = new THREE.Vector3();
  private leftBrowBase = new THREE.Vector3();
  private mouthBase = new THREE.Vector3();

  // Target & smoothed blendshapes
  private targetShapes: FaceBlendshapes = createNeutralBlendshapes();
  private currentShapes: FaceBlendshapes = createNeutralBlendshapes();

  // Living auto-blink, adaptive pupil sizing & idle micro-gaze timers
  private autoBlinkEnabled = true;
  private idleEnabled = true;
  private basePupilScale = DEFAULT_PUPIL_SCALE;
  private pupilAutoAdapt = true;
  private currentPupilScale = DEFAULT_PUPIL_SCALE;
  private blinkCooldown = 2.4;
  private blinkPhase = 0; // > 0 while blinking
  private gazeTimer = 1.8;
  private idleGazeTargetX = 0;
  private idleGazeTargetY = 0;

  constructor(sharedVertexColorMaterial: CinematicAvatarMaterial) {
    this.group.name = 'AnimatedFaceRig';
    this.material = sharedVertexColorMaterial;

    const makeMesh = (name: string): THREE.Mesh => {
      const m = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
      m.name = name;
      m.castShadow = false;
      m.receiveShadow = true;
      return m;
    };

    this.rightPupilMesh = makeMesh('face_rightPupil');
    this.leftPupilMesh = makeMesh('face_leftPupil');
    this.rightPupilPivot.add(this.rightPupilMesh);
    this.leftPupilPivot.add(this.leftPupilMesh);

    this.rightEyelidMesh = makeMesh('face_rightEyelid');
    this.leftEyelidMesh = makeMesh('face_leftEyelid');
    this.rightEyelidPivot.add(this.rightEyelidMesh);
    this.leftEyelidPivot.add(this.leftEyelidMesh);

    this.rightBrowMesh = makeMesh('face_rightBrow');
    this.leftBrowMesh = makeMesh('face_leftBrow');
    this.rightBrowMesh.castShadow = true;
    this.leftBrowMesh.castShadow = true;
    this.rightBrowPivot.add(this.rightBrowMesh);
    this.leftBrowPivot.add(this.leftBrowMesh);

    this.mouthClosedMesh = makeMesh('face_mouthClosed');
    this.mouthOpenMesh = makeMesh('face_mouthOpen');
    this.mouthPivot.add(this.mouthClosedMesh);
    this.mouthPivot.add(this.mouthOpenMesh);

    this.group.add(
      this.rightPupilPivot,
      this.leftPupilPivot,
      this.rightEyelidPivot,
      this.leftEyelidPivot,
      this.rightBrowPivot,
      this.leftBrowPivot,
      this.mouthPivot,
    );
  }

  /** Rebuilds all 3D facial sub-meshes whenever the skin or FaceFeatureMap changes. */
  rebuild(sourceRgba: Uint8ClampedArray, faceMap: FaceFeatureMap): void {
    const regions = extractFaceRigRegions(sourceRgba, faceMap);
    this.regions = regions;
    this.basePupilScale = sanitizePupilScale(faceMap.pupilScale);
    this.pupilAutoAdapt = faceMap.pupilAutoAdapt !== false;
    this.currentPupilScale = computeAdaptivePupilScale(
      this.basePupilScale,
      this.pupilAutoAdapt,
      this.currentShapes,
    );

    // 1. Right Pupil (viewer-left)
    if (regions.rightPupilBounds && regions.rightPupilPixels.length > 0) {
      const b = regions.rightPupilBounds;
      this.rightPupilBase.set((-4 + b.centerX) * PIXEL_SIZE, (4 - b.centerY) * PIXEL_SIZE, 0);
      this.rightPupilPivot.position.copy(this.rightPupilBase);
      this.swapGeometry(
        this.rightPupilMesh,
        buildPixelClusterGeometry(regions.rightPupilPixels, b.centerX, b.centerY, 4.01, 4.055),
      );
      this.rightPupilPivot.visible = true;
    } else {
      this.rightPupilPivot.visible = false;
    }

    // 2. Left Pupil (viewer-right)
    if (regions.leftPupilBounds && regions.leftPupilPixels.length > 0) {
      const b = regions.leftPupilBounds;
      this.leftPupilBase.set((-4 + b.centerX) * PIXEL_SIZE, (4 - b.centerY) * PIXEL_SIZE, 0);
      this.leftPupilPivot.position.copy(this.leftPupilBase);
      this.swapGeometry(
        this.leftPupilMesh,
        buildPixelClusterGeometry(regions.leftPupilPixels, b.centerX, b.centerY, 4.01, 4.055),
      );
      this.leftPupilPivot.visible = true;
    } else {
      this.leftPupilPivot.visible = false;
    }

    // 3. Right Eyelid (pivoted at top of rightEyeBounds)
    if (regions.rightEyeBounds) {
      const b = regions.rightEyeBounds;
      this.rightEyelidPivot.position.set(
        (-4 + b.centerX) * PIXEL_SIZE,
        (4 - b.minY) * PIXEL_SIZE,
        0,
      );
      this.swapGeometry(
        this.rightEyelidMesh,
        buildEyelidGeometry(b, faceMap.eyelidColor, 4.012, 4.095),
      );
      this.rightEyelidPivot.visible = true;
    } else {
      this.rightEyelidPivot.visible = false;
    }

    // 4. Left Eyelid (pivoted at top of leftEyeBounds)
    if (regions.leftEyeBounds) {
      const b = regions.leftEyeBounds;
      this.leftEyelidPivot.position.set(
        (-4 + b.centerX) * PIXEL_SIZE,
        (4 - b.minY) * PIXEL_SIZE,
        0,
      );
      this.swapGeometry(
        this.leftEyelidMesh,
        buildEyelidGeometry(b, faceMap.eyelidColor, 4.012, 4.095),
      );
      this.leftEyelidPivot.visible = true;
    } else {
      this.leftEyelidPivot.visible = false;
    }

    // 5. Right 3D Eyebrow (extruded 0.20px proud of face for trailer depth!)
    if (regions.rightBrowBounds && regions.rightBrowPixels.length > 0) {
      const b = regions.rightBrowBounds;
      this.rightBrowBase.set((-4 + b.centerX) * PIXEL_SIZE, (4 - b.centerY) * PIXEL_SIZE, 0);
      this.rightBrowPivot.position.copy(this.rightBrowBase);
      this.swapGeometry(
        this.rightBrowMesh,
        buildPixelClusterGeometry(regions.rightBrowPixels, b.centerX, b.centerY, 4.015, 4.22),
      );
      this.rightBrowPivot.visible = true;
    } else {
      this.rightBrowPivot.visible = false;
    }

    // 6. Left 3D Eyebrow
    if (regions.leftBrowBounds && regions.leftBrowPixels.length > 0) {
      const b = regions.leftBrowBounds;
      this.leftBrowBase.set((-4 + b.centerX) * PIXEL_SIZE, (4 - b.centerY) * PIXEL_SIZE, 0);
      this.leftBrowPivot.position.copy(this.leftBrowBase);
      this.swapGeometry(
        this.leftBrowMesh,
        buildPixelClusterGeometry(regions.leftBrowPixels, b.centerX, b.centerY, 4.015, 4.22),
      );
      this.leftBrowPivot.visible = true;
    } else {
      this.leftBrowPivot.visible = false;
    }

    // 7. Animated Mouth Anchor
    if (regions.mouthBounds && regions.mouthPixels.length > 0) {
      const b = regions.mouthBounds;
      this.mouthBase.set((-4 + b.centerX) * PIXEL_SIZE, (4 - b.centerY) * PIXEL_SIZE, 0);
      this.mouthPivot.position.copy(this.mouthBase);
      this.swapGeometry(
        this.mouthClosedMesh,
        buildPixelClusterGeometry(regions.mouthPixels, b.centerX, b.centerY, 4.01, 4.048),
      );
      this.swapGeometry(
        this.mouthOpenMesh,
        buildOpenMouthGeometry(b, faceMap.mouthInteriorColor, 4.01, 4.06),
      );
      this.mouthPivot.visible = true;
    } else {
      this.mouthPivot.visible = false;
    }

    // Immediately apply current blendshape pose so changes show on the very next frame
    this.applyTransforms();
  }

  setBlendshapes(shapes: FaceBlendshapes): void {
    this.targetShapes = { ...shapes };
  }

  setAutoBlink(enabled: boolean): void {
    this.autoBlinkEnabled = enabled;
  }

  setIdleEnabled(enabled: boolean): void {
    this.idleEnabled = enabled;
  }

  update(dt: number): void {
    if (!this.regions) return;

    // 1. Natural asynchronous auto-blink cycle (layered smoothly when user isn't manually blinking)
    let autoBlink = 0;
    if (this.autoBlinkEnabled) {
      if (this.blinkPhase > 0) {
        this.blinkPhase += dt;
        const dur = 0.16;
        if (this.blinkPhase >= dur) {
          this.blinkPhase = 0;
          this.blinkCooldown = 2.6 + Math.random() * 2.8;
        } else {
          autoBlink = Math.sin((this.blinkPhase / dur) * Math.PI);
        }
      } else {
        this.blinkCooldown -= dt;
        if (this.blinkCooldown <= 0) {
          this.blinkPhase = 0.001;
        }
      }
    }

    // 2. Subtle living idle eye-saccades when manual gaze is centered
    let idleGazeX = 0;
    let idleGazeY = 0;
    const manualGazeActive =
      Math.abs(this.targetShapes.eyeLookX) > 0.02 ||
      Math.abs(this.targetShapes.eyeLookY) > 0.02;

    if (this.idleEnabled && !manualGazeActive) {
      this.gazeTimer -= dt;
      if (this.gazeTimer <= 0) {
        this.gazeTimer = 1.6 + Math.random() * 2.4;
        // Occasional soft side glance, mostly returning near center
        if (Math.random() < 0.45) {
          this.idleGazeTargetX = 0;
          this.idleGazeTargetY = 0;
        } else {
          this.idleGazeTargetX = (Math.random() * 2 - 1) * 0.55;
          this.idleGazeTargetY = (Math.random() * 2 - 1) * 0.25;
        }
      }
      idleGazeX = this.idleGazeTargetX;
      idleGazeY = this.idleGazeTargetY;
    }

    const desiredBlinkL = Math.max(this.targetShapes.eyeBlinkLeft, autoBlink);
    const desiredBlinkR = Math.max(this.targetShapes.eyeBlinkRight, autoBlink);
    const desiredLookX = manualGazeActive ? this.targetShapes.eyeLookX : idleGazeX;
    const desiredLookY = manualGazeActive ? this.targetShapes.eyeLookY : idleGazeY;

    const kFast = 24;
    const kSmooth = 14;
    const c = this.currentShapes;
    const t = this.targetShapes;

    c.eyeBlinkLeft = THREE.MathUtils.damp(c.eyeBlinkLeft, desiredBlinkL, kFast, dt);
    c.eyeBlinkRight = THREE.MathUtils.damp(c.eyeBlinkRight, desiredBlinkR, kFast, dt);
    c.eyeLookX = THREE.MathUtils.damp(c.eyeLookX, desiredLookX, kSmooth, dt);
    c.eyeLookY = THREE.MathUtils.damp(c.eyeLookY, desiredLookY, kSmooth, dt);
    c.browInnerUp = THREE.MathUtils.damp(c.browInnerUp, t.browInnerUp, kSmooth, dt);
    c.browDownLeft = THREE.MathUtils.damp(c.browDownLeft, t.browDownLeft, kSmooth, dt);
    c.browDownRight = THREE.MathUtils.damp(c.browDownRight, t.browDownRight, kSmooth, dt);
    c.browOuterUpLeft = THREE.MathUtils.damp(c.browOuterUpLeft, t.browOuterUpLeft, kSmooth, dt);
    c.browOuterUpRight = THREE.MathUtils.damp(c.browOuterUpRight, t.browOuterUpRight, kSmooth, dt);
    c.jawOpen = THREE.MathUtils.damp(c.jawOpen, t.jawOpen, kFast, dt);
    c.mouthSmile = THREE.MathUtils.damp(c.mouthSmile, t.mouthSmile, kSmooth, dt);

    const targetPupilScale = computeAdaptivePupilScale(
      this.basePupilScale,
      this.pupilAutoAdapt,
      c,
    );
    this.currentPupilScale = THREE.MathUtils.damp(
      this.currentPupilScale,
      targetPupilScale,
      kSmooth,
      dt,
    );

    this.applyTransforms();
  }

  private applyTransforms(): void {
    if (!this.regions) return;
    const c = this.currentShapes;
    const pupilScale = this.currentPupilScale;

    // Pupils scaled & clamped inside sclera bounds
    const rOff = evaluatePupilOffset(
      this.regions.rightEyeBounds,
      this.regions.rightPupilBounds,
      c.eyeLookX,
      c.eyeLookY,
      pupilScale,
    );
    this.rightPupilPivot.position.set(
      this.rightPupilBase.x + rOff.dx * PIXEL_SIZE,
      this.rightPupilBase.y + rOff.dy * PIXEL_SIZE,
      0,
    );
    this.rightPupilPivot.scale.set(pupilScale, pupilScale, 1);

    const lOff = evaluatePupilOffset(
      this.regions.leftEyeBounds,
      this.regions.leftPupilBounds,
      c.eyeLookX,
      c.eyeLookY,
      pupilScale,
    );
    this.leftPupilPivot.position.set(
      this.leftPupilBase.x + lOff.dx * PIXEL_SIZE,
      this.leftPupilBase.y + lOff.dy * PIXEL_SIZE,
      0,
    );
    this.leftPupilPivot.scale.set(pupilScale, pupilScale, 1);

    // Eyelids scale downward smoothly from top sclera edge
    const rBlink = Math.max(0, Math.min(1, c.eyeBlinkRight));
    this.rightEyelidMesh.visible = rBlink > 0.015;
    this.rightEyelidPivot.scale.set(1, Math.max(0.001, rBlink), 1);

    const lBlink = Math.max(0, Math.min(1, c.eyeBlinkLeft));
    this.leftEyelidMesh.visible = lBlink > 0.015;
    this.leftEyelidPivot.scale.set(1, Math.max(0.001, lBlink), 1);

    // 3D Extruded Eyebrows (vertical lift/furrow + expressive Z tilt)
    const rLift = (c.browInnerUp * 0.55 + c.browOuterUpRight * 0.55 - c.browDownRight * 0.52) * 0.55 * PIXEL_SIZE;
    const rTilt = (c.browInnerUp * 0.24 - c.browOuterUpRight * 0.16 - c.browDownRight * 0.26);
    this.rightBrowPivot.position.set(this.rightBrowBase.x, this.rightBrowBase.y + rLift, 0);
    this.rightBrowPivot.rotation.z = rTilt;

    const lLift = (c.browInnerUp * 0.55 + c.browOuterUpLeft * 0.55 - c.browDownLeft * 0.52) * 0.55 * PIXEL_SIZE;
    const lTilt = -(c.browInnerUp * 0.24 - c.browOuterUpLeft * 0.16 - c.browDownLeft * 0.26);
    this.leftBrowPivot.position.set(this.leftBrowBase.x, this.leftBrowBase.y + lLift, 0);
    this.leftBrowPivot.rotation.z = lTilt;

    // Animated Mouth (closed bar vs open 3D cavity with smile widening)
    const open = Math.max(0, Math.min(1, c.jawOpen));
    const smile = Math.max(0, Math.min(1, c.mouthSmile));

    if (open > 0.08) {
      this.mouthClosedMesh.visible = false;
      this.mouthOpenMesh.visible = true;
      const sx = 0.92 + smile * 0.36;
      const sy = 0.28 + open * 1.15;
      this.mouthOpenMesh.scale.set(sx, sy, 1);
      // Slight cheerful upward lift when smiling
      this.mouthPivot.position.set(
        this.mouthBase.x,
        this.mouthBase.y + smile * 0.08 * PIXEL_SIZE - open * 0.12 * PIXEL_SIZE,
        0,
      );
    } else {
      this.mouthClosedMesh.visible = true;
      this.mouthOpenMesh.visible = false;
      this.mouthClosedMesh.scale.set(1 + smile * 0.35, 1 - smile * 0.12, 1);
      this.mouthPivot.position.set(
        this.mouthBase.x,
        this.mouthBase.y + smile * 0.14 * PIXEL_SIZE,
        0,
      );
    }
  }

  private swapGeometry(mesh: THREE.Mesh, next: THREE.BufferGeometry): void {
    const prev = mesh.geometry;
    mesh.geometry = next;
    prev.dispose();
  }

  dispose(): void {
    const meshes = [
      this.rightPupilMesh,
      this.leftPupilMesh,
      this.rightEyelidMesh,
      this.leftEyelidMesh,
      this.rightBrowMesh,
      this.leftBrowMesh,
      this.mouthClosedMesh,
      this.mouthOpenMesh,
    ];
    for (const m of meshes) {
      m.geometry.dispose();
    }
  }
}
