import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Download,
  Eraser,
  FlipHorizontal2,
  Pipette,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  DEFAULT_PUPIL_SCALE,
  PUPIL_SCALE_MAX,
  PUPIL_SCALE_MIN,
  rgbToHex,
} from '../../engine/faceRigMath';
import { getPixelRGBA } from '../../engine/minecraftUVs';
import type { FaceFeatureRole } from '../../engine/types';
import {
  useStudioStore,
  type ExpressionTestId,
} from '../../store/useStudioStore';

type MapperTool = FaceFeatureRole | 'eyedropper';

interface BrushMeta {
  tool: MapperTool;
  label: string;
  shortCode: string;
  borderColor: string;
  bgTint: string;
  swatchColor: string;
}

const BRUSH_TOOLS: BrushMeta[] = [
  {
    tool: 'rightEyeSclera',
    label: 'R. Sclera',
    shortCode: 'RS',
    borderColor: '#38bdf8',
    bgTint: 'rgba(56, 189, 248, 0.28)',
    swatchColor: '#38bdf8',
  },
  {
    tool: 'leftEyeSclera',
    label: 'L. Sclera',
    shortCode: 'LS',
    borderColor: '#60a5fa',
    bgTint: 'rgba(96, 165, 250, 0.28)',
    swatchColor: '#60a5fa',
  },
  {
    tool: 'rightPupil',
    label: 'R. Pupil',
    shortCode: 'RP',
    borderColor: '#fb7185',
    bgTint: 'rgba(251, 113, 133, 0.34)',
    swatchColor: '#fb7185',
  },
  {
    tool: 'leftPupil',
    label: 'L. Pupil',
    shortCode: 'LP',
    borderColor: '#f472b6',
    bgTint: 'rgba(244, 114, 182, 0.34)',
    swatchColor: '#f472b6',
  },
  {
    tool: 'rightBrow',
    label: 'R. Brow',
    shortCode: 'RB',
    borderColor: '#fbbf24',
    bgTint: 'rgba(251, 191, 36, 0.30)',
    swatchColor: '#fbbf24',
  },
  {
    tool: 'leftBrow',
    label: 'L. Brow',
    shortCode: 'LB',
    borderColor: '#facc15',
    bgTint: 'rgba(250, 204, 21, 0.30)',
    swatchColor: '#facc15',
  },
  {
    tool: 'mouth',
    label: 'Mouth',
    shortCode: 'M',
    borderColor: '#34d399',
    bgTint: 'rgba(52, 211, 153, 0.30)',
    swatchColor: '#34d399',
  },
];

const ROLE_META_MAP: Record<FaceFeatureRole, BrushMeta | null> = {
  none: null,
  rightEyeSclera: BRUSH_TOOLS[0],
  leftEyeSclera: BRUSH_TOOLS[1],
  rightPupil: BRUSH_TOOLS[2],
  leftPupil: BRUSH_TOOLS[3],
  rightBrow: BRUSH_TOOLS[4],
  leftBrow: BRUSH_TOOLS[5],
  mouth: BRUSH_TOOLS[6],
};

const EXPRESSION_BUTTONS: { id: ExpressionTestId; label: string }[] = [
  { id: 'neutral', label: 'Neutral' },
  { id: 'wink', label: 'Wink' },
  { id: 'surprised', label: 'Surprised' },
  { id: 'happy', label: 'Happy' },
  { id: 'focused', label: 'Focused' },
];

export function FaceMapperPanel() {
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const activeSkin = useStudioStore((s) => s.activeSkin);
  const faceMap = useStudioStore((s) => s.faceMap);
  const faceBlendshapes = useStudioStore((s) => s.faceBlendshapes);
  const activeExpressionPreset = useStudioStore((s) => s.activeExpressionPreset);
  const autoBlink = useStudioStore((s) => s.autoBlink);
  const lastSavedAt = useStudioStore((s) => s.lastSavedAt);
  const profileMessage = useStudioStore((s) => s.profileMessage);
  const profileError = useStudioStore((s) => s.profileError);

  const paintFaceCell = useStudioStore((s) => s.paintFaceCell);
  const setEyelidColor = useStudioStore((s) => s.setEyelidColor);
  const setMouthInteriorColor = useStudioStore((s) => s.setMouthInteriorColor);
  const setPupilScale = useStudioStore((s) => s.setPupilScale);
  const setPupilAutoAdapt = useStudioStore((s) => s.setPupilAutoAdapt);
  const runSmartAutoMap = useStudioStore((s) => s.runSmartAutoMap);
  const clearFaceMap = useStudioStore((s) => s.clearFaceMap);
  const setFaceBlendshape = useStudioStore((s) => s.setFaceBlendshape);
  const applyExpressionPreset = useStudioStore((s) => s.applyExpressionPreset);
  const setAutoBlink = useStudioStore((s) => s.setAutoBlink);
  const exportProfileJson = useStudioStore((s) => s.exportProfileJson);
  const importProfileFile = useStudioStore((s) => s.importProfileFile);
  const clearProfileNotice = useStudioStore((s) => s.clearProfileNotice);
  const setFaceMapperOpen = useStudioStore((s) => s.setFaceMapperOpen);

  const [activeTool, setActiveTool] = useState<MapperTool>('rightPupil');
  const [showHatOverlay, setShowHatOverlay] = useState(true);
  const [mirrorBrush, setMirrorBrush] = useState(true);
  const [isPointerDown, setIsPointerDown] = useState(false);
  const [hoveredCell, setHoveredCell] = useState<{ x: number; y: number } | null>(null);

  // Release paint drag cleanly even if pointer leaves the grid
  useEffect(() => {
    const handlePointerUp = () => setIsPointerDown(false);
    window.addEventListener('pointerup', handlePointerUp);
    return () => window.removeEventListener('pointerup', handlePointerUp);
  }, []);

  // Precompute the 8x8 base head front + optional Hat front pixels
  const faceCells = useMemo(() => {
    const cells: {
      x: number;
      y: number;
      baseHex: string;
      hatRgba: string | null;
      hasHat: boolean;
    }[] = [];

    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const [r, g, b] = getPixelRGBA(activeSkin.rgba, 8 + x, 8 + y);
        const [hr, hg, hb, ha] = getPixelRGBA(activeSkin.rgba, 40 + x, 8 + y);
        cells.push({
          x,
          y,
          baseHex: rgbToHex(r, g, b),
          hatRgba: ha > 16 ? `rgba(${hr}, ${hg}, ${hb}, ${(ha / 255).toFixed(2)})` : null,
          hasHat: ha > 16,
        });
      }
    }
    return cells;
  }, [activeSkin]);

  const applyToolAt = (x: number, y: number, forceErase = false) => {
    if (forceErase) {
      paintFaceCell(x, y, 'none', mirrorBrush);
      return;
    }
    if (activeTool === 'eyedropper') {
      const [r, g, b] = getPixelRGBA(activeSkin.rgba, 8 + x, 8 + y);
      setEyelidColor(rgbToHex(r, g, b));
      return;
    }
    paintFaceCell(x, y, activeTool, mirrorBrush);
  };

  const handleExportProfile = () => {
    const json = exportProfileJson();
    const safeName = activeSkin.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeName || 'avatar'}.blockrig.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleImportChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void importProfileFile(file);
    }
    e.target.value = '';
  };

  const hoveredInfo = hoveredCell
    ? {
        x: hoveredCell.x,
        y: hoveredCell.y,
        hex: faceCells[hoveredCell.y * 8 + hoveredCell.x].baseHex,
        role: faceMap.grid[hoveredCell.y * 8 + hoveredCell.x],
      }
    : null;

  // Derived coupled brow lift/furrow values for compact live testing sliders
  const browLiftVal = Math.max(
    faceBlendshapes.browInnerUp,
    faceBlendshapes.browOuterUpLeft,
    faceBlendshapes.browOuterUpRight,
  );
  const browFurrowVal = Math.max(
    faceBlendshapes.browDownLeft,
    faceBlendshapes.browDownRight,
  );

  return (
    <aside
      aria-label="Face Rigging Mapper Studio"
      data-testid="face-mapper-panel"
      className="pointer-events-auto flex max-h-[calc(100vh-140px)] w-[372px] flex-col rounded-xl border border-white/[0.09] bg-[#13161f]/95 shadow-2xl"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-2.5">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Face Rigging Mapper</h2>
          <p className="text-[11px] text-slate-400">
            {activeSkin.name} · 8×8 UV (8,8)–(15,15)
          </p>
        </div>
        <button
          type="button"
          onClick={() => setFaceMapperOpen(false)}
          aria-label="Close Face Rigging Mapper"
          className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-white/[0.07] hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-amber-400"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="studio-scroll flex flex-col gap-3.5 overflow-y-auto p-3.5">
        {/* Interactive 8x8 Face Pixel Grid */}
        <section>
          <div className="mb-2 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-slate-300">
                <input
                  type="checkbox"
                  checked={showHatOverlay}
                  onChange={(e) => setShowHatOverlay(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-amber-400"
                />
                Hat Preview
              </label>
              <button
                type="button"
                onClick={() => setMirrorBrush((v) => !v)}
                aria-pressed={mirrorBrush}
                className={`flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                  mirrorBrush
                    ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                    : 'border-white/[0.08] bg-[#181c26] text-slate-400 hover:text-slate-200'
                }`}
              >
                <FlipHorizontal2 className="h-3 w-3" aria-hidden="true" />
                Mirror L↔R
              </button>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={runSmartAutoMap}
                title="Run Smart Auto-Map heuristic"
                className="flex items-center gap-1 rounded-md border border-amber-400/40 bg-amber-500/12 px-2 py-0.5 text-[11px] font-medium text-amber-200 whitespace-nowrap transition-colors hover:bg-amber-500/20 focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                Auto-Map
              </button>
              <button
                type="button"
                onClick={clearFaceMap}
                title="Clear all mapped pixels"
                aria-label="Clear facial mapping"
                className="flex h-6 w-6 items-center justify-center rounded-md border border-white/[0.08] bg-[#181c26] text-slate-400 transition-colors hover:border-rose-400/40 hover:text-rose-300 focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                <Trash2 className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* 8x8 Pixel Canvas Container */}
          <div className="flex flex-col items-center rounded-lg border border-white/[0.08] bg-[#0e1017] p-2.5">
            <div
              role="grid"
              aria-label="8 by 8 Minecraft head front pixel grid"
              className="grid h-[240px] w-[240px] select-none grid-cols-8 grid-rows-8 overflow-hidden rounded border border-white/[0.15]"
              onMouseLeave={() => setHoveredCell(null)}
            >
              {faceCells.map((cell) => {
                const role = faceMap.grid[cell.y * 8 + cell.x];
                const meta = ROLE_META_MAP[role];
                return (
                  <button
                    key={`${cell.x}-${cell.y}`}
                    type="button"
                    data-testid={`face-cell-${cell.x}-${cell.y}`}
                    data-role={role}
                    aria-label={`Pixel ${cell.x},${cell.y}: ${role}`}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      setIsPointerDown(true);
                      applyToolAt(cell.x, cell.y, e.button === 2);
                    }}
                    onPointerEnter={() => {
                      setHoveredCell({ x: cell.x, y: cell.y });
                      if (isPointerDown) {
                        applyToolAt(cell.x, cell.y, false);
                      }
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      applyToolAt(cell.x, cell.y, true);
                    }}
                    className="relative flex h-full w-full items-center justify-center border-[0.5px] border-black/25 p-0 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-amber-400"
                    style={{ backgroundColor: cell.baseHex }}
                  >
                    {/* Optional Hat outer-layer preview */}
                    {showHatOverlay && cell.hatRgba && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0"
                        style={{
                          backgroundColor: cell.hatRgba,
                          opacity: 0.45,
                        }}
                      />
                    )}
                    {/* Semantic role overlay */}
                    {meta && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 flex items-center justify-center font-mono text-[9px] font-bold tracking-tighter text-white"
                        style={{
                          backgroundColor: meta.bgTint,
                          boxShadow: `inset 0 0 0 2px ${meta.borderColor}`,
                          textShadow: '0 1px 2px rgba(0,0,0,0.95)',
                        }}
                      >
                        {meta.shortCode}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Quiet Pixel Readout */}
            <div className="mt-2 flex w-full items-center justify-between text-[11px] text-slate-400">
              {hoveredInfo ? (
                <>
                  <span className="font-mono tabular-nums">
                    UV ({8 + hoveredInfo.x}, {8 + hoveredInfo.y}) · {hoveredInfo.hex}
                  </span>
                  <span className="font-medium text-slate-200">
                    {ROLE_META_MAP[hoveredInfo.role]?.label ?? 'Unmapped'}
                  </span>
                </>
              ) : (
                <>
                  <span>Left-drag to paint · Right-click to erase</span>
                  <span className="text-slate-500">Viewer L = Char R</span>
                </>
              )}
            </div>
          </div>
        </section>

        {/* Mapping Brush Palette */}
        <section>
          <p className="mb-1.5 text-xs font-medium text-slate-300">Feature Brushes</p>
          <div className="grid grid-cols-3 gap-1.5">
            {BRUSH_TOOLS.map((brush) => {
              const active = activeTool === brush.tool;
              return (
                <button
                  key={brush.tool}
                  type="button"
                  onClick={() => setActiveTool(brush.tool)}
                  aria-pressed={active}
                  className={`flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                    active
                      ? 'border-amber-400/60 bg-[#232838] text-slate-100'
                      : 'border-white/[0.06] bg-[#181c26] text-slate-300 hover:border-white/[0.14] hover:text-slate-100'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 shrink-0 rounded-xs"
                    style={{ backgroundColor: brush.swatchColor }}
                  />
                  <span>{brush.label}</span>
                </button>
              );
            })}

            {/* Eyelid Eyedropper Tool */}
            <button
              type="button"
              onClick={() => setActiveTool('eyedropper')}
              aria-pressed={activeTool === 'eyedropper'}
              className={`flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                activeTool === 'eyedropper'
                  ? 'border-amber-400/60 bg-[#232838] text-amber-200'
                  : 'border-white/[0.06] bg-[#181c26] text-slate-300 hover:border-white/[0.14] hover:text-slate-100'
              }`}
            >
              <Pipette className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden="true" />
              <span>Skin Pick</span>
            </button>

            {/* Eraser Tool */}
            <button
              type="button"
              onClick={() => setActiveTool('none')}
              aria-pressed={activeTool === 'none'}
              className={`flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                activeTool === 'none'
                  ? 'border-rose-400/60 bg-rose-500/15 text-rose-200'
                  : 'border-white/[0.06] bg-[#181c26] text-slate-300 hover:border-white/[0.14] hover:text-slate-100'
              }`}
            >
              <Eraser className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
              <span>Eraser</span>
            </button>
          </div>

          {/* Eyelid & Mouth Cavity Color Swatches */}
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            <label className="flex items-center justify-between rounded-md border border-white/[0.07] bg-[#181c26] px-2.5 py-1.5 text-xs text-slate-300">
              <span>Eyelid</span>
              <span className="flex items-center gap-1.5">
                <span className="font-mono text-[10px] text-slate-400 uppercase">
                  {faceMap.eyelidColor}
                </span>
                <input
                  type="color"
                  value={faceMap.eyelidColor}
                  onChange={(e) => setEyelidColor(e.target.value)}
                  aria-label="Eyelid skin color"
                  className="h-5 w-6 cursor-pointer rounded border border-white/15 bg-transparent"
                />
              </span>
            </label>
            <label className="flex items-center justify-between rounded-md border border-white/[0.07] bg-[#181c26] px-2.5 py-1.5 text-xs text-slate-300">
              <span>Mouth</span>
              <span className="flex items-center gap-1.5">
                <span className="font-mono text-[10px] text-slate-400 uppercase">
                  {faceMap.mouthInteriorColor}
                </span>
                <input
                  type="color"
                  value={faceMap.mouthInteriorColor}
                  onChange={(e) => setMouthInteriorColor(e.target.value)}
                  aria-label="Mouth cavity interior color"
                  className="h-5 w-6 cursor-pointer rounded border border-white/15 bg-transparent"
                />
              </span>
            </label>
          </div>

          {/* Pupil Size & Expression-Adaptive Dilation */}
          <div className="mt-2.5 rounded-md border border-white/[0.07] bg-[#181c26] px-2.5 py-2">
            <div className="mb-1 flex items-center justify-between text-[11px]">
              <label htmlFor="mapper-pupil-size" className="font-medium text-slate-300">
                Pupil Size
              </label>
              <div className="flex items-center gap-2">
                <span className="font-mono tabular-nums text-amber-300">
                  {Math.round((faceMap.pupilScale ?? DEFAULT_PUPIL_SCALE) * 100)}%
                </span>
                {Math.abs((faceMap.pupilScale ?? DEFAULT_PUPIL_SCALE) - DEFAULT_PUPIL_SCALE) >
                  0.01 && (
                  <button
                    type="button"
                    onClick={() => setPupilScale(DEFAULT_PUPIL_SCALE)}
                    className="text-[10px] text-slate-400 hover:text-slate-100"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
            <input
              id="mapper-pupil-size"
              data-testid="mapper-pupil-size-slider"
              type="range"
              min={PUPIL_SCALE_MIN}
              max={PUPIL_SCALE_MAX}
              step={0.02}
              value={faceMap.pupilScale ?? DEFAULT_PUPIL_SCALE}
              onChange={(e) => setPupilScale(parseFloat(e.target.value))}
              className="studio-slider"
            />
            <label className="mt-1.5 flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-300">
              <input
                type="checkbox"
                checked={faceMap.pupilAutoAdapt !== false}
                onChange={(e) => setPupilAutoAdapt(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-amber-400"
              />
              <span>Auto-adapt pupil size to expressions &amp; gaze</span>
            </label>
          </div>
        </section>

        <div className="h-px bg-white/[0.07]" />

        {/* Live Expression Test Sandbox */}
        <section>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-medium text-slate-300">
              Live Expression Test
            </span>
            <div className="flex items-center gap-3">
              <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-300">
                <input
                  type="checkbox"
                  checked={autoBlink}
                  onChange={(e) => setAutoBlink(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-amber-400"
                />
                Auto-Blink
              </label>
              <button
                type="button"
                onClick={() => applyExpressionPreset('neutral')}
                title="Reset facial expression to Neutral"
                className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-100"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Reset
              </button>
            </div>
          </div>

          {/* Expression Preset Row */}
          <div
            role="group"
            aria-label="Quick expression presets"
            className="mb-3 grid grid-cols-5 gap-1"
          >
            {EXPRESSION_BUTTONS.map(({ id, label }) => {
              const active = activeExpressionPreset === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => applyExpressionPreset(id)}
                  aria-pressed={active}
                  className={`rounded-md border px-1.5 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                    active
                      ? 'border-amber-400/55 bg-amber-500/15 text-amber-200'
                      : 'border-white/[0.06] bg-[#181c26] text-slate-300 hover:border-white/[0.14] hover:text-slate-100'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {/* Compact 2-Column Blendshape Sliders */}
          <div className="grid grid-cols-2 gap-x-3 gap-y-2.5">
            <div>
              <div className="mb-1 flex justify-between text-[11px]">
                <label htmlFor="bs-blink-r" className="text-slate-400">
                  Blink R
                </label>
                <span className="font-mono tabular-nums text-slate-300">
                  {Math.round(faceBlendshapes.eyeBlinkRight * 100)}%
                </span>
              </div>
              <input
                id="bs-blink-r"
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={faceBlendshapes.eyeBlinkRight}
                onChange={(e) =>
                  setFaceBlendshape('eyeBlinkRight', parseFloat(e.target.value))
                }
                className="studio-slider"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between text-[11px]">
                <label htmlFor="bs-blink-l" className="text-slate-400">
                  Blink L
                </label>
                <span className="font-mono tabular-nums text-slate-300">
                  {Math.round(faceBlendshapes.eyeBlinkLeft * 100)}%
                </span>
              </div>
              <input
                id="bs-blink-l"
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={faceBlendshapes.eyeBlinkLeft}
                onChange={(e) =>
                  setFaceBlendshape('eyeBlinkLeft', parseFloat(e.target.value))
                }
                className="studio-slider"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between text-[11px]">
                <label htmlFor="bs-gaze-x" className="text-slate-400">
                  Gaze X
                </label>
                <span className="font-mono tabular-nums text-slate-300">
                  {faceBlendshapes.eyeLookX.toFixed(2)}
                </span>
              </div>
              <input
                id="bs-gaze-x"
                type="range"
                min={-1}
                max={1}
                step={0.05}
                value={faceBlendshapes.eyeLookX}
                onChange={(e) =>
                  setFaceBlendshape('eyeLookX', parseFloat(e.target.value))
                }
                className="studio-slider"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between text-[11px]">
                <label htmlFor="bs-gaze-y" className="text-slate-400">
                  Gaze Y
                </label>
                <span className="font-mono tabular-nums text-slate-300">
                  {faceBlendshapes.eyeLookY.toFixed(2)}
                </span>
              </div>
              <input
                id="bs-gaze-y"
                type="range"
                min={-1}
                max={1}
                step={0.05}
                value={faceBlendshapes.eyeLookY}
                onChange={(e) =>
                  setFaceBlendshape('eyeLookY', parseFloat(e.target.value))
                }
                className="studio-slider"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between text-[11px]">
                <label htmlFor="bs-brow-lift" className="text-slate-400">
                  Brow Lift
                </label>
                <span className="font-mono tabular-nums text-slate-300">
                  {Math.round(browLiftVal * 100)}%
                </span>
              </div>
              <input
                id="bs-brow-lift"
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={browLiftVal}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  setFaceBlendshape('browInnerUp', v);
                  setFaceBlendshape('browOuterUpLeft', v * 0.9);
                  setFaceBlendshape('browOuterUpRight', v * 0.9);
                }}
                className="studio-slider"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between text-[11px]">
                <label htmlFor="bs-brow-furrow" className="text-slate-400">
                  Brow Furrow
                </label>
                <span className="font-mono tabular-nums text-slate-300">
                  {Math.round(browFurrowVal * 100)}%
                </span>
              </div>
              <input
                id="bs-brow-furrow"
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={browFurrowVal}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  setFaceBlendshape('browDownLeft', v);
                  setFaceBlendshape('browDownRight', v);
                }}
                className="studio-slider"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between text-[11px]">
                <label htmlFor="bs-jaw-open" className="text-slate-400">
                  Jaw Open
                </label>
                <span className="font-mono tabular-nums text-slate-300">
                  {Math.round(faceBlendshapes.jawOpen * 100)}%
                </span>
              </div>
              <input
                id="bs-jaw-open"
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={faceBlendshapes.jawOpen}
                onChange={(e) =>
                  setFaceBlendshape('jawOpen', parseFloat(e.target.value))
                }
                className="studio-slider"
              />
            </div>

            <div>
              <div className="mb-1 flex justify-between text-[11px]">
                <label htmlFor="bs-mouth-smile" className="text-slate-400">
                  Smile
                </label>
                <span className="font-mono tabular-nums text-slate-300">
                  {Math.round(faceBlendshapes.mouthSmile * 100)}%
                </span>
              </div>
              <input
                id="bs-mouth-smile"
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={faceBlendshapes.mouthSmile}
                onChange={(e) =>
                  setFaceBlendshape('mouthSmile', parseFloat(e.target.value))
                }
                className="studio-slider"
              />
            </div>
          </div>
        </section>

        <div className="h-px bg-white/[0.07]" />

        {/* Profile Save / Load (.json + localStorage auto-save) */}
        <section>
          <div className="mb-2 flex items-center justify-between text-[11px]">
            <span className="font-medium text-slate-300">Avatar Profile</span>
            <span className="text-slate-400">
              {profileMessage
                ? profileMessage
                : lastSavedAt
                  ? 'Auto-saved locally'
                  : 'Stored in browser'}
            </span>
          </div>

          {profileError && (
            <div
              role="alert"
              className="mb-2 flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-950/50 p-2 text-xs text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" aria-hidden="true" />
              <span className="flex-1 leading-snug">{profileError}</span>
              <button
                type="button"
                onClick={clearProfileNotice}
                aria-label="Dismiss profile error"
                className="text-rose-300 hover:text-white"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportChange}
            className="sr-only"
            aria-label="Import BlockRig JSON profile"
          />

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleExportProfile}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#181c26] px-3 py-2 text-xs font-medium text-slate-200 whitespace-nowrap transition-colors hover:border-amber-400/45 hover:bg-[#1e2330] focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              <Download className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              Export .json
            </button>
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#181c26] px-3 py-2 text-xs font-medium text-slate-200 whitespace-nowrap transition-colors hover:border-amber-400/45 hover:bg-[#1e2330] focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              <Upload className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              Import .json
            </button>
          </div>
        </section>
      </div>
    </aside>
  );
}
