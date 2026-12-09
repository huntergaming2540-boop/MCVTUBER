import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { CAMERA_PRESETS } from './lightingPresets';
import type { FaceBlendshapes } from './faceRigMath';
import { backgroundKeepAlive } from './backgroundKeepAlive';
import {
  computeSafeDeltaSec,
  shouldRunWorkerFallback,
} from './backgroundSchedulerMath';
import {
  DEFAULT_FPS_LIMIT,
  getTargetPixelRatio,
  shouldRenderFrame,
  type FpsLimit,
} from './performanceMath';
import { computeShadowParameters } from './shadowMath';
import type { BodyTrackPose } from '../tracking/bodyTrackingMath';
import type { HeadPose } from '../tracking/trackingMath';
import { MinecraftAvatarRig } from './minecraftRig';
import type { AvatarPoseData, BoneEulerDeg, PoseBoneId } from './poseMath';
import type { EquipmentConfig, LoadedResourcePack } from './resourcePackTypes';
import { StudioParticleSystem } from './studioParticles';
import type {
  AvatarPropsConfig,
  BackgroundMode,
  CameraPresetId,
  EmoteId,
  FaceFeatureMap,
  LightingConfig,
  ModelType,
  OuterLayerVisibility,
  ParsedSkin,
  ParticleEffectMode,
  RigMetrics,
} from './types';

function detectSoftwareWebGL(): boolean {
  const probeCanvas = document.createElement('canvas');
  const gl = probeCanvas.getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param) ?? '');
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

interface ContactShadowUniforms {
  [uniform: string]: THREE.IUniform<number>;
  uOpacity: { value: number };
  uSoftness: { value: number };
  uCoreTightness: { value: number };
}

/**
 * Procedural twin-boot + diffused penumbra contact shadow shader.
 * Renders crisp grounded ambient occlusion under both boots at low softness and
 * smoothly blooms into a velvety softbox studio shadow pool at high softness.
 */
function createContactShadowMaterial(
  initialOpacity: number,
  initialSoftness: number,
  initialCoreTightness: number,
): { material: THREE.ShaderMaterial; uniforms: ContactShadowUniforms } {
  const uniforms: ContactShadowUniforms = {
    uOpacity: { value: initialOpacity },
    uSoftness: { value: initialSoftness },
    uCoreTightness: { value: initialCoreTightness },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform float uSoftness;
      uniform float uCoreTightness;
      varying vec2 vUv;

      float bootOcclusion(vec2 p, vec2 center, vec2 radii, float feather) {
        vec2 d = (p - center) / radii;
        float dist = length(d);
        return 1.0 - smoothstep(max(0.05, 0.72 - feather * 0.55), 1.0 + feather * 0.65, dist);
      }

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float radial = length(p);
        if (radial >= 1.0) discard;

        // Grounded twin-boot contact occlusion cores under left & right Minecraft legs
        float feather = mix(0.18, 1.0, uSoftness);
        vec2 bootRadii = mix(vec2(0.19, 0.23), vec2(0.32, 0.34), uSoftness);
        float leftBoot = bootOcclusion(p, vec2(-0.18, 0.0), bootRadii, feather);
        float rightBoot = bootOcclusion(p, vec2(0.18, 0.0), bootRadii, feather);
        float dualCore = max(leftBoot, rightBoot);

        // Directional softbox penumbra offset slightly away from the warm key light
        vec2 dirOffset = p - vec2(-0.14, 0.16);
        float penumbraDist = length(dirOffset * vec2(0.95, 1.08));
        float penumbraInner = mix(0.28, 0.04, uSoftness);
        float penumbraOuter = mix(0.68, 0.98, uSoftness);
        float penumbra = 1.0 - smoothstep(penumbraInner, penumbraOuter, penumbraDist);

        // Blend sharp inner occlusion core with diffused ambient pool
        float coreWeight = mix(0.42, 0.85, uCoreTightness);
        float shadowShape = clamp(dualCore * coreWeight + penumbra * mix(0.36, 0.62, uSoftness), 0.0, 1.0);
        // Smooth circular boundary guard so disc edge never clips
        float edgeMask = 1.0 - smoothstep(0.74, 1.0, radial);
        float alpha = shadowShape * edgeMask * uOpacity;

        gl_FragColor = vec4(0.02, 0.03, 0.06, alpha);
      }
    `,
  });

  return { material, uniforms };
}

/** Creates a subtle studio stage floor grid texture with smooth radial alpha falloff. */
function createStudioFloorTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const step = 32;
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i + 0.5, 0);
    ctx.lineTo(i + 0.5, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i + 0.5);
    ctx.lineTo(size, i + 0.5);
    ctx.stroke();
  }

  // Emphasized center cross axes
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.25)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(size / 2, 0);
  ctx.lineTo(size / 2, size);
  ctx.moveTo(0, size / 2);
  ctx.lineTo(size, size / 2);
  ctx.stroke();

  // Radial vignette mask so grid dissolves cleanly into studio horizon
  ctx.globalCompositeOperation = 'destination-in';
  const mask = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.08,
    size / 2,
    size / 2,
    size * 0.49,
  );
  mask.addColorStop(0, 'rgba(255, 255, 255, 1)');
  mask.addColorStop(0.65, 'rgba(255, 255, 255, 0.55)');
  mask.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = mask;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export interface StudioSceneCallbacks {
  onMetrics?: (metrics: RigMetrics) => void;
  onContextLost?: (lost: boolean) => void;
  onBoneSelect?: (boneId: PoseBoneId | null) => void;
  onBonePoseChange?: (boneId: PoseBoneId, eulerDeg: BoneEulerDeg) => void;
}

const STUDIO_BG_HEX = 0x10131c;

/** Creates a soft radial-lit studio cyclorama gradient texture for figure-ground separation. */
function createStudioBackdropTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.44,
    size * 0.04,
    size * 0.5,
    size * 0.5,
    size * 0.52,
  );
  grad.addColorStop(0, '#232a3d');
  grad.addColorStop(0.55, '#151925');
  grad.addColorStop(1, '#0e1017');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Complete Three.js Cinematic Studio Viewport Engine.
 * - Uses RoomEnvironment + 3-point warm/cool/rim studio lighting rig
 * - Supports PCFSoftShadowMap with tight frustum on GPU
 * - Supports GPU EffectComposer (SSAOPass + UnrealBloomPass + OutputPass)
 * - Software-WebGL guarded (isSoftwareGl + afterDraw loop pacing) for smooth headless/VDI performance
 */
export class StudioSceneController {
  readonly isSoftwareGl: boolean;
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private transformControls: TransformControls;
  private transformGizmoHelper: THREE.Object3D;
  private rig: MinecraftAvatarRig;
  private particles: StudioParticleSystem;

  // Lights
  private keyLight: THREE.DirectionalLight;
  private fillLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private kickerLight: THREE.DirectionalLight;

  // Studio environment & stage props
  private envRenderTarget: THREE.WebGLRenderTarget;
  private studioStageGroup = new THREE.Group();
  private studioBackdropTexture: THREE.CanvasTexture;
  private floorMesh: THREE.Mesh;
  private shadowCatcher: THREE.Mesh;
  private shadowCatcherMaterial: THREE.ShadowMaterial;
  private contactShadow: THREE.Mesh;
  private contactShadowUniforms: ContactShadowUniforms;
  private floorTexture: THREE.CanvasTexture;

  // Post-processing (GPU only, lazily allocated and disposed in Low-RAM / Stream Mode)
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private bloomStrength = 0;

  // State, Performance & Loop
  private backgroundMode: BackgroundMode = 'studio';
  private customBgColor = '#171c28';
  private streamMode = false;
  private fpsLimit: FpsLimit = DEFAULT_FPS_LIMIT;
  private lowRamMode = false;
  private backgroundRunEnabled = true;
  private poseEditorOpen = false;
  private showGizmos = true;
  private selectedBoneId: PoseBoneId | null = null;
  private isDraggingGizmo = false;
  private pointerDownPos = { x: 0, y: 0 };
  private pointerDownActive = false;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private started = false;
  private disposed = false;
  private frameId = 0;
  private lastTime = performance.now();
  private lastRenderMs = 0;
  private lastRafMs = 0;
  private bgFrameCount = 0;
  private unsubscribeBgTick: (() => void) | null = null;
  private lastWidth = 0;
  private lastHeight = 0;

  // Camera transition targets (pre-allocated, zero GC)
  private camTransitionActive = false;
  private desiredCamPos = new THREE.Vector3();
  private desiredCamTarget = new THREE.Vector3();
  private readonly _tmpColor = new THREE.Color();

  private callbacks: StudioSceneCallbacks;
  private resizeObserver: ResizeObserver;
  private onContextLostBound: (e: Event) => void;
  private onContextRestoredBound: () => void;
  private onPointerDownBound: (e: PointerEvent) => void;
  private onPointerUpBound: (e: PointerEvent) => void;

  constructor(
    container: HTMLElement,
    initialLighting: LightingConfig,
    initialCameraPreset: CameraPresetId,
    callbacks: StudioSceneCallbacks = {},
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);
    this.lastWidth = width;
    this.lastHeight = height;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.bloomStrength = initialLighting.bloomStrength;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = initialLighting.exposure;
    this.renderer.setPixelRatio(
      getTargetPixelRatio(window.devicePixelRatio, this.lowRamMode, this.isSoftwareGl),
    );
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.dataset.testid = 'studio-webgl-canvas';
    container.appendChild(this.renderer.domElement);

    // WebGL Context Loss safety
    this.onContextLostBound = (e: Event) => {
      e.preventDefault();
      this.callbacks.onContextLost?.(true);
    };
    this.onContextRestoredBound = () => {
      this.callbacks.onContextLost?.(false);
    };
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLostBound);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestoredBound);

    // Scene & Studio Environment IBL
    this.scene = new THREE.Scene();
    this.studioBackdropTexture = createStudioBackdropTexture();
    this.scene.background = this.studioBackdropTexture;
    this.scene.fog = new THREE.FogExp2(STUDIO_BG_HEX, 0.042);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRenderTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRenderTarget.texture;
    pmrem.dispose();

    // Camera
    const preset = CAMERA_PRESETS[initialCameraPreset];
    this.camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
    this.camera.position.set(...preset.position);
    this.desiredCamPos.set(...preset.position);
    this.desiredCamTarget.set(...preset.target);

    // OrbitControls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(...preset.target);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 1.0;
    this.controls.maxDistance = 7.5;
    this.controls.maxPolarAngle = Math.PI * 0.56;
    this.controls.update();

    this.controls.addEventListener('start', () => {
      // Cancel scripted preset transition immediately when user grabs the camera
      this.camTransitionActive = false;
    });

    // --- 3-Point Trailer Studio Lighting Rig ---
    // 1. Warm Key Directional Light (single shadow caster with tight frustum)
    this.keyLight = new THREE.DirectionalLight(
      initialLighting.keyColor,
      initialLighting.keyIntensity,
    );
    this.keyLight.position.set(2.8, 4.2, 3.4);
    this.keyLight.castShadow = !this.isSoftwareGl && !this.lowRamMode;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 0.5;
    this.keyLight.shadow.camera.far = 14;
    const d = 2.0;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d + 0.6;
    this.keyLight.shadow.camera.bottom = -d + 0.6;
    this.keyLight.shadow.bias = -0.00045;
    this.keyLight.shadow.normalBias = 0.016;
    this.keyLight.shadow.radius = 3.2;
    this.scene.add(this.keyLight);

    // 2. Cool Hemisphere Fill Light
    this.fillLight = new THREE.HemisphereLight(
      initialLighting.fillSkyColor,
      initialLighting.fillGroundColor,
      initialLighting.fillIntensity,
    );
    this.fillLight.position.set(0, 6, 0);
    this.scene.add(this.fillLight);

    // 3. Crisp Back-Left Rim Light
    this.rimLight = new THREE.DirectionalLight(
      initialLighting.rimColor,
      initialLighting.rimIntensity,
    );
    this.rimLight.position.set(-3.2, 2.8, -3.4);
    this.scene.add(this.rimLight);

    // 4. Subtle Back-Right Counter-Kicker Light (sculpts right side of 3D hair & headphones)
    this.kickerLight = new THREE.DirectionalLight(
      initialLighting.fillSkyColor,
      initialLighting.rimIntensity * 0.35,
    );
    this.kickerLight.position.set(3.2, 1.8, -2.6);
    this.scene.add(this.kickerLight);

    // --- Grounded Studio Stage (Floor Grid + Shadow Catcher + Contact Shadow) ---
    this.floorTexture = createStudioFloorTexture();
    this.floorTexture.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    const floorGeo = new THREE.PlaneGeometry(8.5, 8.5);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshBasicMaterial({
      map: this.floorTexture,
      transparent: true,
      depthWrite: false,
    });
    this.floorMesh = new THREE.Mesh(floorGeo, floorMat);
    this.floorMesh.position.y = 0.0;
    this.studioStageGroup.add(this.floorMesh);

    // Subtle soft shadow catcher plane on top of studio floor
    const initialShadow = computeShadowParameters(
      initialLighting.shadowSoftness,
      initialLighting.contactShadowIntensity,
    );
    const catcherGeo = new THREE.CircleGeometry(3.4, 48);
    catcherGeo.rotateX(-Math.PI / 2);
    this.shadowCatcherMaterial = new THREE.ShadowMaterial({
      opacity: initialShadow.catcherOpacity,
      depthWrite: false,
    });
    this.shadowCatcher = new THREE.Mesh(catcherGeo, this.shadowCatcherMaterial);
    this.shadowCatcher.position.y = 0.004;
    this.shadowCatcher.receiveShadow = true;
    this.studioStageGroup.add(this.shadowCatcher);

    // Grounded procedural contact shadow disc directly beneath avatar boots (offset >= 0.015)
    const contactGeo = new THREE.PlaneGeometry(1.75, 1.75);
    contactGeo.rotateX(-Math.PI / 2);
    const contactShader = createContactShadowMaterial(
      initialShadow.contactOpacity,
      initialShadow.softness,
      initialShadow.contactCoreTightness,
    );
    this.contactShadowUniforms = contactShader.uniforms;
    this.contactShadow = new THREE.Mesh(contactGeo, contactShader.material);
    this.contactShadow.position.y = 0.016;
    this.contactShadow.scale.setScalar(initialShadow.contactScale);
    this.contactShadow.visible = initialShadow.contactOpacity > 0.002;
    this.studioStageGroup.add(this.contactShadow);

    this.applyShadowConfig(initialLighting);
    this.scene.add(this.studioStageGroup);

    // --- Avatar Rig ---
    this.rig = new MinecraftAvatarRig(initialLighting);
    this.scene.add(this.rig.root);

    // --- Cinematic Ambient Sparks & Confetti Particle System ---
    this.particles = new StudioParticleSystem(initialLighting.presetId);
    this.scene.add(this.particles.group);

    // --- Interactive TransformControls FK Rotation Gizmo (Three.js r169+ getHelper() API) ---
    this.transformControls = new TransformControls(this.camera, this.renderer.domElement);
    this.transformControls.setMode('rotate');
    this.transformControls.setSpace('local');
    this.transformControls.setSize(0.62);
    this.transformGizmoHelper = this.transformControls.getHelper();
    this.transformGizmoHelper.visible = false;
    this.scene.add(this.transformGizmoHelper);

    this.transformControls.addEventListener('dragging-changed', (event) => {
      const dragging = Boolean(event.value);
      this.isDraggingGizmo = dragging;
      this.controls.enabled = !dragging;
      this.rig.setDraggingBone(dragging ? this.selectedBoneId : null);
    });

    this.transformControls.addEventListener('objectChange', () => {
      if (!this.isDraggingGizmo || !this.selectedBoneId) return;
      const euler = this.rig.syncDraggedBoneRotation(this.selectedBoneId);
      this.callbacks.onBonePoseChange?.(this.selectedBoneId, euler);
    });

    // Direct 3D viewport limb & joint raycast picking
    this.onPointerDownBound = (e: PointerEvent) => {
      if (e.button !== 0) return;
      this.pointerDownPos.x = e.clientX;
      this.pointerDownPos.y = e.clientY;
      this.pointerDownActive = true;
    };
    this.onPointerUpBound = (e: PointerEvent) => {
      if (!this.pointerDownActive || e.button !== 0) return;
      this.pointerDownActive = false;
      if (this.isDraggingGizmo) return;
      if (this.streamMode || !this.showGizmos || !this.poseEditorOpen) return;

      const dx = e.clientX - this.pointerDownPos.x;
      const dy = e.clientY - this.pointerDownPos.y;
      if (dx * dx + dy * dy > 25) return; // Ignore orbit drags (> 5px)

      const rect = this.renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      this.rig.refreshSkinnedRaycastBounds();
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      const targets = this.rig.getPickableObjects(true);
      const hits = this.raycaster.intersectObjects(targets, false);

      if (hits.length > 0) {
        const boneId = this.rig.resolvePickedBone(hits[0]);
        if (boneId) {
          this.callbacks.onBoneSelect?.(boneId);
        }
      } else if (this.selectedBoneId !== null) {
        this.callbacks.onBoneSelect?.(null);
      }
    };
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDownBound);
    this.renderer.domElement.addEventListener('pointerup', this.onPointerUpBound);

    // --- GPU Post-Processing (lazily allocated only when bloom is needed & not Low-RAM/Transparent) ---
    this.syncComposerLifecycle();

    // Responsive ResizeObserver
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
  }

  private disposeComposer(): void {
    if (this.bloomPass) {
      this.bloomPass.dispose();
      this.bloomPass = null;
    }
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
    }
  }

  /**
   * Allocates lightweight Bloom post-processing only when actually visible,
   * and frees all GPU render targets immediately in Low-RAM or Transparent/Stream Mode.
   */
  private syncComposerLifecycle(): void {
    const isTransparent = this.streamMode || this.backgroundMode === 'transparent';
    const wantsComposer =
      !this.isSoftwareGl &&
      !this.lowRamMode &&
      !isTransparent &&
      this.bloomStrength > 0.01;

    if (!wantsComposer) {
      this.disposeComposer();
      return;
    }

    if (!this.composer) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.setPixelRatio(
        getTargetPixelRatio(window.devicePixelRatio, this.lowRamMode, this.isSoftwareGl),
      );
      this.composer.setSize(this.lastWidth, this.lastHeight);

      const renderPass = new RenderPass(this.scene, this.camera);
      this.composer.addPass(renderPass);

      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(this.lastWidth, this.lastHeight),
        this.bloomStrength,
        0.35,
        0.92,
      );
      this.composer.addPass(this.bloomPass);

      const outputPass = new OutputPass();
      this.composer.addPass(outputPass);
    } else if (this.bloomPass) {
      this.bloomPass.strength = this.bloomStrength;
    }
  }

  setPerformanceConfig(
    fpsLimit: FpsLimit,
    lowRamMode: boolean,
    backgroundRunEnabled: boolean = this.backgroundRunEnabled,
  ): void {
    this.fpsLimit = fpsLimit;
    const lowRamChanged = this.lowRamMode !== lowRamMode;
    this.lowRamMode = lowRamMode;
    this.backgroundRunEnabled = backgroundRunEnabled;

    backgroundKeepAlive.setConfig(
      this.backgroundRunEnabled,
      this.fpsLimit,
      this.lowRamMode,
    );

    if (lowRamChanged) {
      const targetDpr = getTargetPixelRatio(
        window.devicePixelRatio,
        this.lowRamMode,
        this.isSoftwareGl,
      );
      this.renderer.setPixelRatio(targetDpr);
      this.renderer.setSize(this.lastWidth, this.lastHeight);

      const allowShadows = !this.isSoftwareGl && !this.lowRamMode && !this.streamMode;
      this.keyLight.castShadow = allowShadows;
      this.renderer.shadowMap.enabled = allowShadows;

      this.syncComposerLifecycle();
      if (this.composer) {
        this.composer.setPixelRatio(targetDpr);
        this.composer.setSize(this.lastWidth, this.lastHeight);
      }
      if (this.started && !this.disposed) {
        this.renderCurrentFrame();
      }
    }
  }

  /** Starts the render loop once the initial skin and scene state are configured. */
  start(): void {
    if (this.started || this.disposed) return;
    this.started = true;
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
    this.lastTime = performance.now();
    this.lastRafMs = this.lastTime;
    backgroundKeepAlive.setConfig(
      this.backgroundRunEnabled,
      this.fpsLimit,
      this.lowRamMode,
    );
    this.unsubscribeBgTick = backgroundKeepAlive.subscribeTick(this.handleWorkerTick);
    this.tick();
  }

  setSkin(
    skin: ParsedSkin,
    modelType: ModelType,
    extrusionDepth: number,
    faceMap?: FaceFeatureMap,
  ): void {
    const metrics = this.rig.setSkin(skin, modelType, extrusionDepth, faceMap);
    this.callbacks.onMetrics?.(metrics);
  }

  setFaceMap(faceMap: FaceFeatureMap): void {
    this.rig.setFaceMap(faceMap);
    if (this.started && !this.disposed) {
      this.renderCurrentFrame();
    }
  }

  setFaceBlendshapes(shapes: FaceBlendshapes): void {
    this.rig.setFaceBlendshapes(shapes);
  }

  setAutoBlink(enabled: boolean): void {
    this.rig.setAutoBlink(enabled);
  }

  setTrackingPose(
    pose: HeadPose | null,
    bodyFollowStrength?: number,
    bodyPose?: BodyTrackPose | null,
  ): void {
    this.rig.setTrackingPose(pose, bodyFollowStrength, bodyPose);
  }

  setProps(props: AvatarPropsConfig): void {
    this.rig.setProps(props);
    if (this.started && !this.disposed) {
      this.renderCurrentFrame();
    }
  }

  setEquipment(pack: LoadedResourcePack, config: EquipmentConfig): void {
    this.rig.setEquipment(pack, config);
  }

  setPoseConfig(
    pose: AvatarPoseData,
    poseLockEnabled: boolean,
    idleSwayAmount: number,
  ): void {
    this.rig.setPoseConfig(pose, poseLockEnabled, idleSwayAmount);
  }

  setGizmoState(
    poseEditorOpen: boolean,
    showGizmos: boolean,
    selectedBoneId: PoseBoneId | null,
  ): void {
    this.poseEditorOpen = poseEditorOpen;
    this.showGizmos = showGizmos;
    this.selectedBoneId = selectedBoneId;
    this.syncGizmoVisibility();
  }

  private syncGizmoVisibility(): void {
    const canShow = !this.streamMode && this.showGizmos;
    const showMarkers = canShow && this.poseEditorOpen;
    this.rig.setJointMarkersState(showMarkers, this.selectedBoneId);

    if (canShow && this.selectedBoneId) {
      const bone = this.rig.getBoneObject(this.selectedBoneId);
      if (this.transformControls.object !== bone) {
        this.transformControls.attach(bone);
      }
      this.transformControls.enabled = true;
      this.transformGizmoHelper.visible = true;
    } else {
      if (this.transformControls.object) {
        this.transformControls.detach();
      }
      this.transformControls.enabled = false;
      this.transformGizmoHelper.visible = false;
    }
  }

  getCanvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  /**
   * Captures a sharp PNG data URL directly from the WebGL viewport.
   * Always hides 3D bone gizmos & joint markers during capture for clean output.
   */
  captureSnapshotPng(forceTransparent = false): string {
    const prevGizmoVis = this.transformGizmoHelper.visible;
    const prevMarkersVis = this.rig.jointMarkersGroup.visible;
    this.transformGizmoHelper.visible = false;
    this.rig.setJointMarkersState(false, this.selectedBoneId);

    let dataUrl: string;
    if (forceTransparent) {
      const prevBg = this.scene.background;
      const prevFog = this.scene.fog;
      const prevStageVisible = this.studioStageGroup.visible;

      this.studioStageGroup.visible = false;
      this.scene.background = null;
      this.scene.fog = null;
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.render(this.scene, this.camera);
      dataUrl = this.renderer.domElement.toDataURL('image/png');

      // Restore exact previous viewport backdrop immediately
      this.studioStageGroup.visible = prevStageVisible;
      this.scene.background = prevBg;
      this.scene.fog = prevFog;
      this.setBackground(this.backgroundMode, this.customBgColor, this.streamMode);
    } else {
      this.renderCurrentFrame();
      dataUrl = this.renderer.domElement.toDataURL('image/png');
    }

    this.transformGizmoHelper.visible = prevGizmoVis;
    this.rig.setJointMarkersState(prevMarkersVis, this.selectedBoneId);
    this.renderCurrentFrame();
    return dataUrl;
  }

  setExtrusionDepth(depth: number): void {
    const metrics = this.rig.rebuildOuterLayers(depth);
    this.callbacks.onMetrics?.(metrics);
  }

  setOuterLayerVisibility(visibility: OuterLayerVisibility): void {
    this.rig.setOuterLayerVisibility(visibility);
  }

  private applyShadowConfig(config: LightingConfig): void {
    const params = computeShadowParameters(
      config.shadowSoftness,
      config.contactShadowIntensity,
    );
    this.keyLight.shadow.radius = params.shadowRadius;
    this.keyLight.shadow.normalBias = params.shadowNormalBias;
    this.shadowCatcherMaterial.opacity = params.catcherOpacity;

    this.contactShadowUniforms.uOpacity.value = params.contactOpacity;
    this.contactShadowUniforms.uSoftness.value = params.softness;
    this.contactShadowUniforms.uCoreTightness.value = params.contactCoreTightness;
    this.contactShadow.scale.setScalar(params.contactScale);
    this.contactShadow.visible = params.contactOpacity > 0.002;
  }

  setLighting(config: LightingConfig): void {
    this.keyLight.color.set(config.keyColor);
    this.keyLight.intensity = config.keyIntensity;
    this.fillLight.color.set(config.fillSkyColor);
    this.fillLight.groundColor.set(config.fillGroundColor);
    this.fillLight.intensity = config.fillIntensity;
    this.rimLight.color.set(config.rimColor);
    this.rimLight.intensity = config.rimIntensity;
    this.kickerLight.color.set(
      config.presetId === 'cyber-neon' ? '#f472b6' : config.fillSkyColor,
    );
    this.kickerLight.intensity =
      config.presetId === 'cyber-neon'
        ? config.rimIntensity * 0.72
        : config.rimIntensity * 0.35;

    this.bloomStrength = config.bloomStrength;
    this.renderer.toneMappingExposure = config.exposure;
    this.applyShadowConfig(config);
    this.syncComposerLifecycle();
    this.rig.updateLighting(config);
    this.particles.setLightingPreset(config.presetId);
    if (this.started && !this.disposed) {
      this.renderCurrentFrame();
    }
  }

  setParticleEffect(mode: ParticleEffectMode, intensity: number): void {
    this.particles.setEffect(mode, intensity);
    if (this.started && !this.disposed) {
      this.renderCurrentFrame();
    }
  }

  triggerParticleBurst(): void {
    this.particles.triggerBurst();
    if (this.started && !this.disposed) {
      this.renderCurrentFrame();
    }
  }

  setBackground(mode: BackgroundMode, customColor: string, streamMode: boolean): void {
    this.backgroundMode = mode;
    this.customBgColor = customColor;
    this.streamMode = streamMode;

    const isTransparent = streamMode || mode === 'transparent';
    const showStage = mode === 'studio' && !streamMode;
    this.studioStageGroup.visible = showStage;
    const allowShadows = !this.isSoftwareGl && !this.lowRamMode && !streamMode;
    this.keyLight.castShadow = allowShadows;
    this.renderer.shadowMap.enabled = allowShadows;
    this.syncGizmoVisibility();
    this.syncComposerLifecycle();

    if (isTransparent) {
      this.scene.background = null;
      this.scene.fog = null;
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.domElement.style.background = 'transparent';
    } else if (mode === 'chroma-green') {
      this._tmpColor.set('#00ff00');
      this.scene.background = this._tmpColor.clone();
      this.scene.fog = null;
      this.renderer.setClearColor(0x00ff00, 1);
      this.renderer.domElement.style.background = '';
    } else if (mode === 'chroma-blue') {
      this._tmpColor.set('#0047bb');
      this.scene.background = this._tmpColor.clone();
      this.scene.fog = null;
      this.renderer.setClearColor(0x0047bb, 1);
      this.renderer.domElement.style.background = '';
    } else if (mode === 'custom') {
      this._tmpColor.set(customColor);
      this.scene.background = this._tmpColor.clone();
      this.scene.fog = null;
      this.renderer.setClearColor(this._tmpColor, 1);
      this.renderer.domElement.style.background = '';
    } else {
      this.scene.background = this.studioBackdropTexture;
      this.scene.fog = new THREE.FogExp2(STUDIO_BG_HEX, 0.042);
      this.renderer.setClearColor(STUDIO_BG_HEX, 1);
      this.renderer.domElement.style.background = '';
    }

    if (this.started && !this.disposed) {
      this.renderCurrentFrame();
    }
  }

  setCameraPreset(presetId: CameraPresetId): void {
    const preset = CAMERA_PRESETS[presetId];
    this.desiredCamPos.set(...preset.position);
    this.desiredCamTarget.set(...preset.target);
    this.camTransitionActive = true;
  }

  setIdleEnabled(enabled: boolean): void {
    this.rig.setIdleEnabled(enabled);
  }

  triggerEmote(emote: EmoteId): void {
    this.rig.triggerEmote(emote);
  }

  private renderCurrentFrame(): void {
    const isTransparent = this.streamMode || this.backgroundMode === 'transparent';
    const useComposer =
      !this.isSoftwareGl &&
      this.composer !== null &&
      !isTransparent;

    if (useComposer && this.composer) {
      this.composer.render();
    } else {
      if (isTransparent) {
        this.renderer.setClearColor(0x000000, 0);
      }
      this.renderer.render(this.scene, this.camera);
    }
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    if (width === this.lastWidth && height === this.lastHeight) return;
    this.lastWidth = width;
    this.lastHeight = height;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    if (this.composer) {
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(width, height);
    }
    if (this.started) {
      this.renderCurrentFrame();
    }
  }

  /**
   * Software-WebGL GPU command fence pacing (`afterDraw`) so SwiftShader/llvmpipe
   * never starves the browser main thread or freezes screenshots/UI interactions.
   */
  private afterDraw(cb: () => void): void {
    if (this.disposed) return;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private stepAndRender(now: number): void {
    const dt = computeSafeDeltaSec(now, this.lastTime, 0.1);
    this.lastTime = now;
    this.lastRenderMs = now;

    // Smooth exponentially damped camera framing transition
    if (this.camTransitionActive) {
      const k = 8.5;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.desiredCamPos.x, k, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.desiredCamPos.y, k, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.desiredCamPos.z, k, dt);

      this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, this.desiredCamTarget.x, k, dt);
      this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, this.desiredCamTarget.y, k, dt);
      this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, this.desiredCamTarget.z, k, dt);

      if (
        this.camera.position.distanceToSquared(this.desiredCamPos) < 0.0002 &&
        this.controls.target.distanceToSquared(this.desiredCamTarget) < 0.0002
      ) {
        this.camera.position.copy(this.desiredCamPos);
        this.controls.target.copy(this.desiredCamTarget);
        this.camTransitionActive = false;
      }
    }

    this.controls.update();
    this.rig.update(dt);
    this.particles.update(dt);
    this.renderCurrentFrame();
  }

  /**
   * Off-thread Web Worker tick fallback: seamlessly drives 3D animation & WebGL rendering
   * when another app (e.g. a fullscreen game, OBS, or TikTok Studio) occludes the browser
   * window and Chromium suspends `requestAnimationFrame`.
   */
  private handleWorkerTick = (now: number): void => {
    if (!this.started || this.disposed || !this.backgroundRunEnabled) return;
    const isHidden = typeof document !== 'undefined' && document.hidden;
    // On software WebGL in foreground, keep clean afterDraw pacing; step via worker when occluded/hidden
    if (this.isSoftwareGl && !isHidden) return;
    if (!shouldRunWorkerFallback(isHidden, now - this.lastRafMs, this.backgroundRunEnabled)) {
      return;
    }

    const minElapsedOk = this.isSoftwareGl
      ? now - this.lastRenderMs >= 75
      : this.lastRenderMs === 0 || shouldRenderFrame(now - this.lastRenderMs, this.fpsLimit);
    if (!minElapsedOk) return;

    this.stepAndRender(now);
    this.bgFrameCount += 1;
    this.renderer.domElement.dataset.bgFrames = String(this.bgFrameCount);
  };

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    this.lastRafMs = now;

    // Respect user FPS limiter on GPU so high-refresh monitors don't overwork CPU/GPU
    if (!this.isSoftwareGl && this.lastRenderMs > 0 && !shouldRenderFrame(now - this.lastRenderMs, this.fpsLimit)) {
      this.frameId = requestAnimationFrame(this.tick);
      return;
    }

    this.stepAndRender(now);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  dispose(): void {
    this.disposed = true;
    if (this.unsubscribeBgTick) {
      this.unsubscribeBgTick();
      this.unsubscribeBgTick = null;
    }
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    this.transformControls.detach();
    this.transformControls.dispose();
    this.controls.dispose();
    this.rig.dispose();
    this.particles.dispose();

    this.floorMesh.geometry.dispose();
    (this.floorMesh.material as THREE.Material).dispose();
    this.shadowCatcher.geometry.dispose();
    (this.shadowCatcher.material as THREE.Material).dispose();
    this.contactShadow.geometry.dispose();
    (this.contactShadow.material as THREE.Material).dispose();
    this.studioBackdropTexture.dispose();
    this.floorTexture.dispose();
    this.envRenderTarget.dispose();

    this.disposeComposer();

    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDownBound);
    this.renderer.domElement.removeEventListener('pointerup', this.onPointerUpBound);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLostBound);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestoredBound);
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
