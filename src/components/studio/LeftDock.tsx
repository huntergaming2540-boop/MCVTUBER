import { useState, useRef } from 'react';
import {
  AlertCircle,
  BookmarkPlus,
  ChevronLeft,
  Eye,
  Grid2x2,
  Images,
  Layers,
  PersonStanding,
  RotateCcw,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  DEFAULT_PUPIL_SCALE,
  PUPIL_SCALE_MAX,
  PUPIL_SCALE_MIN,
} from '../../engine/faceRigMath';
import {
  PROP_OFFSET_MAX,
  PROP_OFFSET_MIN,
  PROP_ROT_MAX,
  PROP_ROT_MIN,
  PROP_SCALE_MAX,
  PROP_SCALE_MIN,
  createDefaultPropTransform,
  isDefaultPropTransform,
  type PropSlotKey,
} from '../../engine/propAdjustMath';
import type {
  BackPropId,
  FacePropId,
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

const FACE_PROPS: { id: FacePropId; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'classic-glasses', label: 'Classic' },
  { id: 'round-glasses', label: 'Round' },
  { id: 'pixel-shades', label: 'Shades' },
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

const PROP_SLOT_LABELS: { slot: PropSlotKey; label: string }[] = [
  { slot: 'head', label: 'Head' },
  { slot: 'face', label: 'Glasses' },
  { slot: 'back', label: 'Back' },
  { slot: 'hand', label: 'Hand' },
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
  const savedSkinPresets = useStudioStore((s) => s.savedSkinPresets);
  const activeSavedPresetId = useStudioStore((s) => s.activeSavedPresetId);
  const presetNotice = useStudioStore((s) => s.presetNotice);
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
  const faceMap = useStudioStore((s) => s.faceMap);

  const selectPresetSkin = useStudioStore((s) => s.selectPresetSkin);
  const setSkinGalleryOpen = useStudioStore((s) => s.setSkinGalleryOpen);
  const saveCurrentAsPreset = useStudioStore((s) => s.saveCurrentAsPreset);
  const loadSavedSkinPreset = useStudioStore((s) => s.loadSavedSkinPreset);
  const deleteSavedPreset = useStudioStore((s) => s.deleteSavedPreset);
  const clearPresetNotice = useStudioStore((s) => s.clearPresetNotice);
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
  const setPupilScale = useStudioStore((s) => s.setPupilScale);
  const setPupilAutoAdapt = useStudioStore((s) => s.setPupilAutoAdapt);
  const setHeadProp = useStudioStore((s) => s.setHeadProp);
  const setFaceProp = useStudioStore((s) => s.setFaceProp);
  const setBackProp = useStudioStore((s) => s.setBackProp);
  const setHandProp = useStudioStore((s) => s.setHandProp);
  const updatePropTransform = useStudioStore((s) => s.updatePropTransform);
  const resetPropTransform = useStudioStore((s) => s.resetPropTransform);
  const resetProps = useStudioStore((s) => s.resetProps);

  const [adjustSlot, setAdjustSlot] = useState<PropSlotKey>('face');
  const [adjustOpen, setAdjustOpen] = useState(true);

  if (!leftDockOpen) return null;

  const equippedSlots: PropSlotKey[] = [];
  if (props.head !== 'none') equippedSlots.push('head');
  if ((props.face ?? 'none') !== 'none') equippedSlots.push('face');
  if (props.back !== 'none') equippedSlots.push('back');
  if (props.hand !== 'none') equippedSlots.push('hand');

  const activeAdjustSlot: PropSlotKey = equippedSlots.includes(adjustSlot)
    ? adjustSlot
    : equippedSlots[0] ?? 'face';
  const activeSlotTransform =
    props.transforms?.[activeAdjustSlot] ?? createDefaultPropTransform();
  const pupilScale = faceMap.pupilScale ?? DEFAULT_PUPIL_SCALE;
  const pupilAutoAdapt = faceMap.pupilAutoAdapt !== false;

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

          {/* Quick Save Preset + Open Skin Gallery */}
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              data-testid="left-save-preset-btn"
              onClick={() => saveCurrentAsPreset(activeSkin.name, Boolean(activeSavedPresetId))}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/12 px-2 py-1.5 text-[11px] font-semibold text-amber-200 whitespace-nowrap transition-colors hover:bg-amber-500/20 focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              <BookmarkPlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{activeSavedPresetId ? 'Update Preset' : 'Save Preset'}</span>
            </button>
            <button
              type="button"
              data-testid="open-skin-gallery-btn"
              onClick={() => setSkinGalleryOpen(true)}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#1a1f2d] px-2 py-1.5 text-[11px] font-semibold text-slate-200 whitespace-nowrap transition-colors hover:border-amber-400/45 hover:text-amber-200 focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              <Images className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden="true" />
              <span>
                Gallery{savedSkinPresets.length > 0 ? ` (${savedSkinPresets.length})` : ''}
              </span>
            </button>
          </div>

          {presetNotice && (
            <div className="mt-2 flex items-center justify-between gap-2 rounded-md border border-emerald-400/25 bg-emerald-500/10 px-2 py-1 text-[11px] text-emerald-200">
              <span className="truncate">{presetNotice}</span>
              <button
                type="button"
                onClick={clearPresetNotice}
                aria-label="Dismiss preset notice"
                className="shrink-0 text-emerald-300/80 hover:text-emerald-100"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
          )}
        </section>

        {/* Saved User Avatar Presets (Zero re-upload / zero re-mapping) */}
        {savedSkinPresets.length > 0 && (
          <section data-testid="left-saved-presets">
            <div className="mb-1.5 flex items-center justify-between">
              <p className="text-xs font-medium text-slate-300">
                My Saved Presets
              </p>
              <button
                type="button"
                onClick={() => setSkinGalleryOpen(true)}
                className="text-[11px] text-amber-400 hover:text-amber-300"
              >
                Manage
              </button>
            </div>
            <div className="flex flex-col gap-1">
              {savedSkinPresets.slice(0, 4).map((preset) => {
                const selected = activeSavedPresetId === preset.id;
                return (
                  <div
                    key={preset.id}
                    className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 transition-colors ${
                      selected
                        ? 'border-amber-400/55 bg-amber-500/12 text-slate-100'
                        : 'border-white/[0.06] bg-[#181c26] text-slate-300 hover:border-white/[0.14] hover:bg-[#1e2330]'
                    }`}
                  >
                    <button
                      type="button"
                      data-testid={`left-saved-preset-${preset.id}`}
                      onClick={() => void loadSavedSkinPreset(preset.id)}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline-2 focus-visible:outline-amber-400"
                    >
                      <div className="h-7 w-7 shrink-0 overflow-hidden rounded border border-white/[0.12] bg-[#0e1017]">
                        <img
                          src={preset.facePreviewDataUrl}
                          alt={`${preset.name} portrait`}
                          className="pixelated h-full w-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-semibold">{preset.name}</div>
                        <div className="truncate text-[10px] text-slate-400">
                          {preset.modelType === 'slim' ? 'Slim' : 'Classic'} · Saved
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteSavedPreset(preset.id)}
                      aria-label={`Delete ${preset.name}`}
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-slate-500 hover:bg-rose-500/20 hover:text-rose-300"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Curated Built-in Skin Gallery Grid */}
        <section>
          <div className="mb-1.5 flex items-center justify-between">
            <p className="text-xs font-medium text-slate-300">Curated Presets</p>
            <button
              type="button"
              onClick={() => setSkinGalleryOpen(true)}
              className="text-[11px] text-slate-400 hover:text-amber-200"
            >
              View all ({demoSkins.length})
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {demoSkins.map((skin) => {
              const selected = !activeSavedPresetId && activeSkin.id === skin.id;
              return (
                <button
                  key={skin.id}
                  type="button"
                  data-testid={`left-curated-${skin.id}`}
                  onClick={() => selectPresetSkin(skin.id)}
                  className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                    selected
                      ? 'border-amber-400/55 bg-amber-500/12 text-slate-100'
                      : 'border-white/[0.06] bg-[#181c26] text-slate-300 hover:border-white/[0.14] hover:bg-[#1e2330]'
                  }`}
                >
                  <div className="h-7 w-7 shrink-0 overflow-hidden rounded border border-white/[0.12] bg-[#0e1017]">
                    <img
                      src={skin.facePreviewDataUrl}
                      alt={`${skin.name} avatar portrait`}
                      className="pixelated h-full w-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[11px] font-semibold leading-tight">
                      {skin.name}
                    </div>
                    <div className="truncate text-[10px] text-slate-400">
                      {skin.detectedModelType === 'slim' ? 'Slim' : 'Classic'}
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

        {/* Phase 4: Adjustable 3D Voxel Accessories, Glasses & Cape Physics */}
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-300">
              3D Accessories
            </span>
            {equippedSlots.length > 0 && (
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
                    data-testid={`head-prop-${item.id}`}
                    onClick={() => {
                      setHeadProp(item.id);
                      if (item.id !== 'none') setAdjustSlot('head');
                    }}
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
            <span className="mb-1 block text-[11px] text-slate-400">Glasses</span>
            <div className="grid grid-cols-4 gap-1" role="group" aria-label="Glasses accessory">
              {FACE_PROPS.map((item) => {
                const active = (props.face ?? 'none') === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`face-prop-${item.id}`}
                    onClick={() => {
                      setFaceProp(item.id);
                      if (item.id !== 'none') setAdjustSlot('face');
                    }}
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
                    data-testid={`back-prop-${item.id}`}
                    onClick={() => {
                      setBackProp(item.id);
                      if (item.id !== 'none') setAdjustSlot('back');
                    }}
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
                    data-testid={`hand-prop-${item.id}`}
                    onClick={() => {
                      setHandProp(item.id);
                      if (item.id !== 'none') setAdjustSlot('hand');
                    }}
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

          {/* Per-Slot Adjustable Transform Controls (shown when any accessory is equipped) */}
          {equippedSlots.length > 0 && (
            <div
              data-testid="accessory-adjust-panel"
              className="mt-1 rounded-lg border border-white/[0.08] bg-[#10131c] p-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setAdjustOpen((v) => !v)}
                  aria-expanded={adjustOpen}
                  className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-200 hover:text-amber-200"
                >
                  <SlidersHorizontal className="h-3 w-3 text-amber-400" aria-hidden="true" />
                  <span>Adjust Fit</span>
                </button>
                {!isDefaultPropTransform(activeSlotTransform) && (
                  <button
                    type="button"
                    data-testid="reset-accessory-transform"
                    onClick={() => resetPropTransform(activeAdjustSlot)}
                    className="flex items-center gap-1 text-[10px] text-slate-400 hover:text-amber-200"
                  >
                    <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
                    Reset
                  </button>
                )}
              </div>

              {adjustOpen && (
                <div className="mt-2 flex flex-col gap-2">
                  {equippedSlots.length > 1 && (
                    <div
                      role="group"
                      aria-label="Select accessory slot to adjust"
                      className="grid gap-1 rounded-md bg-[#0b0d14] p-0.5"
                      style={{
                        gridTemplateColumns: `repeat(${equippedSlots.length}, minmax(0, 1fr))`,
                      }}
                    >
                      {PROP_SLOT_LABELS.filter((item) =>
                        equippedSlots.includes(item.slot),
                      ).map((item) => {
                        const selected = activeAdjustSlot === item.slot;
                        return (
                          <button
                            key={item.slot}
                            type="button"
                            data-testid={`adjust-slot-${item.slot}`}
                            onClick={() => setAdjustSlot(item.slot)}
                            aria-pressed={selected}
                            className={`rounded px-1.5 py-1 text-[10px] font-semibold whitespace-nowrap transition-colors ${
                              selected
                                ? 'bg-amber-500/20 text-amber-200'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {item.label}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Scale */}
                  <div>
                    <div className="mb-0.5 flex items-center justify-between text-[10px]">
                      <label htmlFor="prop-adj-scale" className="text-slate-400">
                        Scale
                      </label>
                      <span className="font-mono tabular-nums text-slate-300">
                        {Math.round(activeSlotTransform.scale * 100)}%
                      </span>
                    </div>
                    <input
                      id="prop-adj-scale"
                      data-testid="prop-adj-scale"
                      type="range"
                      min={PROP_SCALE_MIN}
                      max={PROP_SCALE_MAX}
                      step={0.02}
                      value={activeSlotTransform.scale}
                      onChange={(e) =>
                        updatePropTransform(activeAdjustSlot, {
                          scale: parseFloat(e.target.value),
                        })
                      }
                      className="studio-slider"
                    />
                  </div>

                  {/* X / Y / Z Offsets */}
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { key: 'x', label: 'X', aria: 'Position X' },
                        { key: 'y', label: 'Y', aria: 'Position Y' },
                        { key: 'z', label: 'Z', aria: 'Position Z' },
                      ] as const
                    ).map(({ key, label, aria }) => (
                      <div key={key}>
                        <div className="mb-0.5 flex items-center justify-between text-[10px]">
                          <label htmlFor={`prop-adj-${key}`} className="text-slate-400">
                            {label}
                          </label>
                          <span className="font-mono tabular-nums text-slate-300">
                            {activeSlotTransform[key] >= 0 ? '+' : ''}
                            {activeSlotTransform[key].toFixed(1)}
                          </span>
                        </div>
                        <input
                          id={`prop-adj-${key}`}
                          data-testid={`prop-adj-${key}`}
                          aria-label={aria}
                          type="range"
                          min={PROP_OFFSET_MIN}
                          max={PROP_OFFSET_MAX}
                          step={0.1}
                          value={activeSlotTransform[key]}
                          onChange={(e) =>
                            updatePropTransform(activeAdjustSlot, {
                              [key]: parseFloat(e.target.value),
                            })
                          }
                          className="studio-slider"
                        />
                      </div>
                    ))}
                  </div>

                  {/* Tilt / Turn / Roll */}
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { key: 'rotX', label: 'Tilt' },
                        { key: 'rotY', label: 'Turn' },
                        { key: 'rotZ', label: 'Roll' },
                      ] as const
                    ).map(({ key, label }) => (
                      <div key={key}>
                        <div className="mb-0.5 flex items-center justify-between text-[10px]">
                          <label htmlFor={`prop-adj-${key}`} className="text-slate-400">
                            {label}
                          </label>
                          <span className="font-mono tabular-nums text-slate-300">
                            {activeSlotTransform[key]}°
                          </span>
                        </div>
                        <input
                          id={`prop-adj-${key}`}
                          data-testid={`prop-adj-${key}`}
                          type="range"
                          min={PROP_ROT_MIN}
                          max={PROP_ROT_MAX}
                          step={1}
                          value={activeSlotTransform[key]}
                          onChange={(e) =>
                            updatePropTransform(activeAdjustSlot, {
                              [key]: parseFloat(e.target.value),
                            })
                          }
                          className="studio-slider"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        <div className="h-px bg-white/[0.07]" />

        {/* Pupil Size & Adaptive Dilation */}
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <label
              htmlFor="left-pupil-size-slider"
              className="flex items-center gap-1.5 text-xs font-medium text-slate-300"
            >
              <Eye className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              Pupil Size
            </label>
            <span className="font-mono text-[11px] tabular-nums text-slate-300">
              {Math.round(pupilScale * 100)}%
            </span>
          </div>
          <input
            id="left-pupil-size-slider"
            data-testid="pupil-size-slider"
            type="range"
            min={PUPIL_SCALE_MIN}
            max={PUPIL_SCALE_MAX}
            step={0.02}
            value={pupilScale}
            onChange={(e) => setPupilScale(parseFloat(e.target.value))}
            className="studio-slider"
          />
          <div className="flex items-center justify-between">
            <label
              htmlFor="left-pupil-auto-adapt"
              className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-300"
            >
              <input
                id="left-pupil-auto-adapt"
                data-testid="pupil-auto-adapt-toggle"
                type="checkbox"
                checked={pupilAutoAdapt}
                onChange={(e) => setPupilAutoAdapt(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-amber-400"
              />
              <span>Auto-adapt with expressions</span>
            </label>
            {Math.abs(pupilScale - DEFAULT_PUPIL_SCALE) > 0.01 && (
              <button
                type="button"
                onClick={() => setPupilScale(DEFAULT_PUPIL_SCALE)}
                className="text-[11px] text-slate-400 hover:text-amber-200"
              >
                Reset
              </button>
            )}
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
