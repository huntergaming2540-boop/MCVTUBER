import { useRef } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  Grid2x2,
  Layers,
  PersonStanding,
  Upload,
  X,
} from 'lucide-react';
import type {
  BackPropId,
  HandPropId,
  HeadPropId,
  OuterLayerPartKey,
} from '../../engine/types';
import { useStudioStore } from '../../store/useStudioStore';

const HEAD_PROPS: { id: HeadPropId; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'crown', label: 'Crown' },
  { id: 'halo', label: 'Halo' },
  { id: 'cat-ears', label: 'Cat Ears' },
];

const BACK_PROPS: { id: BackPropId; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'cape', label: 'Cape' },
  { id: 'wings', label: 'Wings' },
];

const HAND_PROPS: { id: HandPropId; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'diamond-sword', label: 'Sword' },
  { id: 'studio-mic', label: 'Mic' },
];

const OUTER_LAYER_LABELS: { key: OuterLayerPartKey; label: string }[] = [
  { key: 'hat', label: 'Hat' },
  { key: 'jacket', label: 'Jacket' },
  { key: 'leftSleeve', label: 'L. Sleeve' },
  { key: 'rightSleeve', label: 'R. Sleeve' },
  { key: 'leftPants', label: 'L. Pants' },
  { key: 'rightPants', label: 'R. Pants' },
];

export function LeftDock() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const demoSkins = useStudioStore((s) => s.demoSkins);
  const activeSkin = useStudioStore((s) => s.activeSkin);
  const modelType = useStudioStore((s) => s.modelType);
  const modelTypeOverridden = useStudioStore((s) => s.modelTypeOverridden);
  const extrusionDepth = useStudioStore((s) => s.extrusionDepth);
  const outerLayers = useStudioStore((s) => s.outerLayers);
  const rigMetrics = useStudioStore((s) => s.rigMetrics);
  const uploadError = useStudioStore((s) => s.uploadError);
  const isUploading = useStudioStore((s) => s.isUploading);
  const leftDockOpen = useStudioStore((s) => s.leftDockOpen);
  const props = useStudioStore((s) => s.props);

  const selectPresetSkin = useStudioStore((s) => s.selectPresetSkin);
  const uploadSkinFile = useStudioStore((s) => s.uploadSkinFile);
  const clearUploadError = useStudioStore((s) => s.clearUploadError);
  const setModelType = useStudioStore((s) => s.setModelType);
  const resetModelTypeAuto = useStudioStore((s) => s.resetModelTypeAuto);
  const setExtrusionDepth = useStudioStore((s) => s.setExtrusionDepth);
  const toggleOuterLayer = useStudioStore((s) => s.toggleOuterLayer);
  const setAllOuterLayers = useStudioStore((s) => s.setAllOuterLayers);
  const setLeftDockOpen = useStudioStore((s) => s.setLeftDockOpen);
  const setFaceMapperOpen = useStudioStore((s) => s.setFaceMapperOpen);
  const setPoseEditorOpen = useStudioStore((s) => s.setPoseEditorOpen);
  const setHeadProp = useStudioStore((s) => s.setHeadProp);
  const setBackProp = useStudioStore((s) => s.setBackProp);
  const setHandProp = useStudioStore((s) => s.setHandProp);
  const resetProps = useStudioStore((s) => s.resetProps);

  if (!leftDockOpen) return null;

  const allVisible = Object.values(outerLayers).every(Boolean);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void uploadSkinFile(file);
    }
    e.target.value = '';
  };

  return (
    <aside
      aria-label="Avatar and Skin Controls"
      className="pointer-events-auto flex max-h-[calc(100vh-140px)] w-[276px] flex-col rounded-xl border border-white/[0.08] bg-[#13161f]/95 shadow-2xl"
    >
      {/* Dock Header */}
      <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-3">
        <h2 className="text-sm font-semibold text-slate-100">Avatar &amp; Skin</h2>
        <button
          type="button"
          onClick={() => setLeftDockOpen(false)}
          aria-label="Collapse Avatar and Skin panel"
          className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-white/[0.07] hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-amber-400"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="studio-scroll flex flex-col gap-3.5 overflow-y-auto p-3.5">
        {/* Skin Upload Zone */}
        <section>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,.png"
            onChange={handleFileChange}
            className="sr-only"
            id="skin-file-input"
            aria-label="Upload Minecraft PNG skin"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            className="group flex w-full flex-col items-center justify-center rounded-lg border border-dashed border-white/[0.16] bg-[#191d28] px-3 py-2.5 text-center transition-colors hover:border-amber-400/60 hover:bg-[#1e2330] focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <Upload
              className="mb-1 h-4 w-4 text-amber-400 transition-transform group-hover:-translate-y-0.5"
              aria-hidden="true"
            />
            <span className="text-xs font-semibold text-slate-100 whitespace-nowrap">
              {isUploading ? 'Parsing PNG…' : 'Drop or Upload PNG Skin'}
            </span>
            <span className="mt-0.5 text-[11px] text-slate-400">
              64×64 Classic / Slim · 64×32 Legacy
            </span>
          </button>

          {uploadError && (
            <div
              role="alert"
              className="mt-2 flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-950/50 p-2.5 text-xs text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" aria-hidden="true" />
              <span className="flex-1 leading-snug">{uploadError}</span>
              <button
                type="button"
                onClick={clearUploadError}
                aria-label="Dismiss upload error"
                className="text-rose-300 hover:text-white"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Active Skin Quiet Metadata */}
          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
            <span className="truncate font-medium text-slate-200">{activeSkin.name}</span>
            <span className="shrink-0 font-mono tabular-nums">
              {activeSkin.format === '64x32-legacy' ? '64×32→64' : '64×64'}
            </span>
          </div>
        </section>

        {/* Built-in Showcase Presets */}
        <section>
          <p className="mb-1.5 text-xs font-medium text-slate-300">Showcase Skins</p>
          <div className="flex flex-col gap-1.5">
            {demoSkins.map((skin) => {
              const selected = activeSkin.id === skin.id;
              return (
                <button
                  key={skin.id}
                  type="button"
                  onClick={() => selectPresetSkin(skin.id)}
                  className={`flex items-center gap-2.5 rounded-lg border px-2.5 py-1.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                    selected
                      ? 'border-amber-400/50 bg-amber-500/10 text-slate-100'
                      : 'border-white/[0.06] bg-[#181c26] text-slate-300 hover:border-white/[0.14] hover:bg-[#1e2330]'
                  }`}
                >
                  <div className="h-8 w-8 shrink-0 overflow-hidden rounded border border-white/[0.12] bg-[#0e1017]">
                    <img
                      src={skin.facePreviewDataUrl}
                      alt={`${skin.name} avatar portrait`}
                      className="pixelated h-full w-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold">{skin.name}</div>
                    <div className="truncate text-[11px] text-slate-400">
                      {skin.detectedModelType === 'slim' ? 'Slim 3px' : 'Classic 4px'} ·{' '}
                      <span className="font-mono tabular-nums">
                        {skin.outerLayerPixelCount}
                      </span>{' '}
                      px
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <div className="h-px bg-white/[0.07]" />

        {/* Model Type (Classic 4px vs Slim 3px) */}
        <section>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-medium text-slate-300">Arm Model</span>
            {modelTypeOverridden ? (
              <button
                type="button"
                onClick={resetModelTypeAuto}
                className="text-[11px] text-amber-400 hover:text-amber-300 focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                Use Auto ({activeSkin.detectedModelType === 'slim' ? 'Slim' : 'Classic'})
              </button>
            ) : (
              <span className="text-[11px] text-slate-400">
                Auto: {activeSkin.detectedModelType === 'slim' ? 'Slim' : 'Classic'}
              </span>
            )}
          </div>
          <div
            role="group"
            aria-label="Arm model type"
            className="grid grid-cols-2 gap-1 rounded-lg bg-[#0e1017] p-1"
          >
            <button
              type="button"
              onClick={() => setModelType('classic')}
              aria-pressed={modelType === 'classic'}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                modelType === 'classic'
                  ? 'bg-[#252b3b] text-slate-100 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Classic (4px)
            </button>
            <button
              type="button"
              onClick={() => setModelType('slim')}
              aria-pressed={modelType === 'slim'}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                modelType === 'slim'
                  ? 'bg-[#252b3b] text-slate-100 shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Slim (3px)
            </button>
          </div>
        </section>

        {/* 3D Voxel Extrusion Depth */}
        <section>
          <div className="mb-2 flex items-center justify-between">
            <label htmlFor="extrusion-depth-slider" className="text-xs font-medium text-slate-300">
              3D Voxel Depth
            </label>
            <span className="font-mono text-xs tabular-nums text-amber-400">
              {extrusionDepth.toFixed(2)} px
            </span>
          </div>
          <input
            id="extrusion-depth-slider"
            type="range"
            min={0.4}
            max={1.0}
            step={0.05}
            value={extrusionDepth}
            onChange={(e) => setExtrusionDepth(parseFloat(e.target.value))}
            className="studio-slider"
          />
          <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400 font-mono tabular-nums">
            <span>{rigMetrics.outerVoxelCount} voxels</span>
            <span>{rigMetrics.outerTriangleCount.toLocaleString()} tris</span>
          </div>
        </section>

        {/* Outer Layer Visibility */}
        <section>
          <div className="mb-2 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <Layers className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              3D Outer Layers
            </span>
            <button
              type="button"
              onClick={() => setAllOuterLayers(!allVisible)}
              className="text-[11px] text-slate-400 hover:text-slate-200"
            >
              {allVisible ? 'Hide all' : 'Show all'}
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {OUTER_LAYER_LABELS.map(({ key, label }) => {
              const active = outerLayers[key];
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => toggleOuterLayer(key)}
                  aria-pressed={active}
                  className={`rounded-md border px-2.5 py-1.5 text-left text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                    active
                      ? 'border-white/[0.12] bg-[#1e2330] text-slate-100'
                      : 'border-white/[0.05] bg-[#11141c] text-slate-500 hover:text-slate-300'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </section>

        <div className="h-px bg-white/[0.07]" />

        {/* Phase 4: 3D Voxel Accessories & Cape Physics */}
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-300">
              3D Accessories
            </span>
            {(props.head !== 'none' || props.back !== 'none' || props.hand !== 'none') && (
              <button
                type="button"
                onClick={resetProps}
                className="text-[11px] text-slate-400 hover:text-slate-200"
              >
                Clear
              </button>
            )}
          </div>

          <div>
            <span className="mb-1 block text-[11px] text-slate-400">Head</span>
            <div className="grid grid-cols-4 gap-1" role="group" aria-label="Head accessory">
              {HEAD_PROPS.map((item) => {
                const active = props.head === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setHeadProp(item.id)}
                    aria-pressed={active}
                    className={`rounded-md border px-1 py-1 text-[11px] font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                      active
                        ? 'border-amber-400/55 bg-amber-500/14 text-amber-200'
                        : 'border-white/[0.06] bg-[#181c26] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="mb-1 block text-[11px] text-slate-400">Back</span>
            <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Back accessory">
              {BACK_PROPS.map((item) => {
                const active = props.back === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setBackProp(item.id)}
                    aria-pressed={active}
                    className={`rounded-md border px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                      active
                        ? 'border-amber-400/55 bg-amber-500/14 text-amber-200'
                        : 'border-white/[0.06] bg-[#181c26] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="mb-1 block text-[11px] text-slate-400">Hand</span>
            <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Hand prop">
              {HAND_PROPS.map((item) => {
                const active = props.hand === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setHandProp(item.id)}
                    aria-pressed={active}
                    className={`rounded-md border px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                      active
                        ? 'border-amber-400/55 bg-amber-500/14 text-amber-200'
                        : 'border-white/[0.06] bg-[#181c26] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        <div className="h-px bg-white/[0.07]" />

        {/* Interactive Rigging Studios */}
        <section className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setFaceMapperOpen(true)}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/14 px-2 py-2 text-xs font-semibold text-amber-200 whitespace-nowrap transition-colors hover:bg-amber-500/22 focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <Grid2x2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Face Map</span>
          </button>
          <button
            type="button"
            onClick={() => setPoseEditorOpen(true)}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-white/[0.14] bg-[#1e2330] px-2 py-2 text-xs font-semibold text-slate-100 whitespace-nowrap transition-colors hover:border-amber-400/45 hover:text-amber-200 focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <PersonStanding className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden="true" />
            <span>Pose Studio</span>
          </button>
        </section>
      </div>
    </aside>
  );
}
