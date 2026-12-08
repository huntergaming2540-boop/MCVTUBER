import { useRef } from 'react';
import {
  AlertCircle,
  Download,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Lock,
  RotateCcw,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import {
  PELVIS_OFFSET_MAX_PX,
  PELVIS_OFFSET_MIN_PX,
  POSE_BONE_META,
  POSE_PRESET_LIST,
  getBoneBendAngleDeg,
  type PoseBoneId,
} from '../../engine/poseMath';
import { useStudioStore } from '../../store/useStudioStore';

const BONE_GROUPS: { title: string; ids: PoseBoneId[] }[] = [
  {
    title: 'Core & Head',
    ids: ['pelvis', 'lowerTorso', 'upperTorso', 'head'],
  },
  {
    title: 'Arms & Elbows',
    ids: ['rightUpperArm', 'rightForearm', 'leftUpperArm', 'leftForearm'],
  },
  {
    title: 'Legs & Knees',
    ids: ['rightThigh', 'rightShin', 'leftThigh', 'leftShin'],
  },
];

export function PoseEditorPanel() {
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const selectedBoneId = useStudioStore((s) => s.selectedBoneId);
  const poseData = useStudioStore((s) => s.poseData);
  const activePosePreset = useStudioStore((s) => s.activePosePreset);
  const poseLockEnabled = useStudioStore((s) => s.poseLockEnabled);
  const idleSwayAmount = useStudioStore((s) => s.idleSwayAmount);
  const showGizmos = useStudioStore((s) => s.showGizmos);
  const poseMessage = useStudioStore((s) => s.poseMessage);
  const poseError = useStudioStore((s) => s.poseError);

  const setPoseEditorOpen = useStudioStore((s) => s.setPoseEditorOpen);
  const selectBone = useStudioStore((s) => s.selectBone);
  const setBoneAxisAngle = useStudioStore((s) => s.setBoneAxisAngle);
  const setBoneBendAngle = useStudioStore((s) => s.setBoneBendAngle);
  const setPelvisOffsetY = useStudioStore((s) => s.setPelvisOffsetY);
  const applyPosePreset = useStudioStore((s) => s.applyPosePreset);
  const mirrorPose = useStudioStore((s) => s.mirrorPose);
  const resetSelectedBone = useStudioStore((s) => s.resetSelectedBone);
  const resetFullPose = useStudioStore((s) => s.resetFullPose);
  const setPoseLockEnabled = useStudioStore((s) => s.setPoseLockEnabled);
  const setIdleSwayAmount = useStudioStore((s) => s.setIdleSwayAmount);
  const setShowGizmos = useStudioStore((s) => s.setShowGizmos);
  const exportPoseJson = useStudioStore((s) => s.exportPoseJson);
  const importPoseFile = useStudioStore((s) => s.importPoseFile);
  const clearPoseNotice = useStudioStore((s) => s.clearPoseNotice);

  const activeBoneMeta = selectedBoneId ? POSE_BONE_META[selectedBoneId] : null;
  const activeBoneEuler = selectedBoneId ? poseData.bones[selectedBoneId] : null;
  const activeBendDeg =
    selectedBoneId && activeBoneEuler
      ? getBoneBendAngleDeg(selectedBoneId, activeBoneEuler)
      : 0;

  const handleExportPose = () => {
    const json = exportPoseJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = (poseData.name || 'custom-pose')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    a.href = url;
    a.download = `${slug || 'avatar-pose'}.blockrig-pose.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleImportChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void importPoseFile(file);
    }
    e.target.value = '';
  };

  return (
    <aside
      aria-label="Manual Pose Editor"
      data-testid="pose-editor-panel"
      className="pointer-events-auto flex max-h-[calc(100vh-140px)] w-[308px] flex-col rounded-xl border border-white/[0.09] bg-[#13161f]/95 shadow-2xl"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Pose Studio</h2>
          <p className="text-[11px] text-slate-400">
            Click any limb or joint in 3D to rotate
          </p>
        </div>
        <button
          type="button"
          onClick={() => setPoseEditorOpen(false)}
          aria-label="Close Pose Studio"
          className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-white/[0.07] hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-amber-400"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="studio-scroll flex flex-col gap-3.5 overflow-y-auto p-3.5">
        {/* Built-in Pose Presets */}
        <section>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-xs font-medium text-slate-300">Pose Presets</span>
            <span className="text-[11px] text-slate-400">
              {activePosePreset === 'custom' ? 'Custom' : poseData.name}
            </span>
          </div>
          <div
            className="grid grid-cols-2 gap-1.5"
            role="group"
            aria-label="Starter Pose Presets"
          >
            {POSE_PRESET_LIST.map((preset) => {
              const active = activePosePreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => applyPosePreset(preset.id)}
                  aria-pressed={active}
                  data-testid={`pose-preset-${preset.id}`}
                  className={`rounded-md border px-2.5 py-1.5 text-left text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                    active
                      ? 'border-amber-400/55 bg-amber-500/14 text-amber-200'
                      : 'border-white/[0.06] bg-[#181c26] text-slate-300 hover:border-white/[0.14] hover:text-white'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </section>

        <div className="h-px bg-white/[0.07]" />

        {/* VTuber Pose-Lock Hybrid Blending & 3D Gizmos */}
        <section className="flex flex-col gap-2.5 rounded-lg border border-white/[0.07] bg-[#171b25] p-2.5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setPoseLockEnabled(!poseLockEnabled)}
              aria-pressed={poseLockEnabled}
              data-testid="pose-lock-toggle"
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                poseLockEnabled
                  ? 'border-amber-400/55 bg-amber-500/16 text-amber-200'
                  : 'border-white/[0.08] bg-[#11141c] text-slate-300 hover:text-white'
              }`}
            >
              {poseLockEnabled ? (
                <Lock className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              ) : (
                <Unlock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              )}
              <span>{poseLockEnabled ? 'Pose-Lock Active' : 'Pose-Lock Hybrid'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowGizmos(!showGizmos)}
              aria-pressed={showGizmos}
              data-testid="toggle-3d-gizmos"
              title="Show or hide 3D bone handles and rotation gizmo"
              className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                showGizmos
                  ? 'border-white/[0.14] bg-[#222838] text-slate-100'
                  : 'border-white/[0.06] bg-[#11141c] text-slate-400 hover:text-slate-200'
              }`}
            >
              {showGizmos ? (
                <Eye className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              ) : (
                <EyeOff className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              )}
              <span>Gizmos</span>
            </button>
          </div>

          <p className="text-[11px] leading-snug text-slate-400">
            Locks arms, legs, and torso in your stance while live webcam tracking drives
            head rotation, expressions, and breathing.
          </p>

          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <label htmlFor="idle-sway-slider" className="text-slate-300">
                Idle Sway Amount
              </label>
              <span className="font-mono tabular-nums text-amber-400">
                {Math.round(idleSwayAmount * 100)}%
              </span>
            </div>
            <input
              id="idle-sway-slider"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={idleSwayAmount}
              onChange={(e) => setIdleSwayAmount(parseFloat(e.target.value))}
              className="studio-slider"
            />
          </div>
        </section>

        {/* Symmetry & Reset Strip */}
        <section className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={mirrorPose}
            data-testid="pose-mirror-btn"
            className="flex items-center justify-center gap-1 rounded-md border border-white/[0.08] bg-[#181c26] px-2 py-1.5 text-[11px] font-medium text-slate-200 whitespace-nowrap transition-colors hover:border-amber-400/40 hover:text-white focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <FlipHorizontal2 className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
            <span>Mirror L↔R</span>
          </button>
          <button
            type="button"
            onClick={resetSelectedBone}
            disabled={!selectedBoneId}
            className="flex items-center justify-center gap-1 rounded-md border border-white/[0.08] bg-[#181c26] px-2 py-1.5 text-[11px] font-medium text-slate-200 whitespace-nowrap transition-colors hover:border-white/[0.18] hover:text-white disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>Reset Bone</span>
          </button>
          <button
            type="button"
            onClick={resetFullPose}
            data-testid="pose-reset-full-btn"
            className="flex items-center justify-center gap-1 rounded-md border border-white/[0.08] bg-[#181c26] px-2 py-1.5 text-[11px] font-medium text-slate-200 whitespace-nowrap transition-colors hover:border-rose-400/40 hover:text-rose-200 focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>Reset Full</span>
          </button>
        </section>

        <div className="h-px bg-white/[0.07]" />

        {/* Active Bone Joint Sliders (surfaced immediately above bone list when a bone is selected) */}
        {selectedBoneId && activeBoneMeta && activeBoneEuler && (
          <section className="flex flex-col gap-2 rounded-lg border border-amber-400/30 bg-[#171b25] p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-amber-200">
                {activeBoneMeta.label}
              </span>
              <button
                type="button"
                onClick={() => selectBone(null)}
                className="text-[11px] text-slate-400 hover:text-slate-200"
              >
                Deselect
              </button>
            </div>

            {/* Dedicated 0..135° Bend Slider for Elbows & Knees */}
            {activeBoneMeta.bend && (
              <div>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <label htmlFor="bone-bend-slider" className="font-medium text-amber-300">
                    Bend Angle
                  </label>
                  <span className="font-mono tabular-nums text-amber-300">
                    {activeBendDeg.toFixed(0)}°
                  </span>
                </div>
                <input
                  id="bone-bend-slider"
                  type="range"
                  min={0}
                  max={activeBoneMeta.bend.maxDeg}
                  step={1}
                  value={activeBendDeg}
                  onChange={(e) =>
                    setBoneBendAngle(selectedBoneId, parseFloat(e.target.value))
                  }
                  className="studio-slider"
                />
              </div>
            )}

            {/* Fine X / Y / Z Euler Rotation Sliders */}
            {(['x', 'y', 'z'] as const).map((axis) => {
              const [minDeg, maxDeg] = activeBoneMeta.limits[axis];
              const val = activeBoneEuler[axis];
              const axisLabel =
                axis === 'x' ? 'Pitch (X)' : axis === 'y' ? 'Yaw (Y)' : 'Roll (Z)';
              return (
                <div key={axis}>
                  <div className="mb-1 flex items-center justify-between text-[11px]">
                    <label
                      htmlFor={`bone-axis-${axis}`}
                      className="text-slate-300"
                    >
                      {axisLabel}
                    </label>
                    <span className="font-mono tabular-nums text-slate-300">
                      {val.toFixed(0)}°
                    </span>
                  </div>
                  <input
                    id={`bone-axis-${axis}`}
                    type="range"
                    min={minDeg}
                    max={maxDeg}
                    step={1}
                    value={val}
                    onChange={(e) =>
                      setBoneAxisAngle(selectedBoneId, axis, parseFloat(e.target.value))
                    }
                    className="studio-slider"
                  />
                </div>
              );
            })}
          </section>
        )}

        {/* Skeleton Bone Selector */}
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-300">Skeleton Bones</span>
            {!selectedBoneId && (
              <span className="text-[11px] text-slate-400">Pick in 3D or below</span>
            )}
          </div>

          {BONE_GROUPS.map((group) => (
            <div key={group.title}>
              <span className="mb-1 block text-[11px] text-slate-400">
                {group.title}
              </span>
              <div className="grid grid-cols-2 gap-1">
                {group.ids.map((id) => {
                  const meta = POSE_BONE_META[id];
                  const active = selectedBoneId === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => selectBone(active ? null : id)}
                      aria-pressed={active}
                      data-testid={`bone-btn-${id}`}
                      className={`rounded-md border px-2 py-1.5 text-left text-[11px] font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                        active
                          ? 'border-amber-400/60 bg-amber-500/18 text-amber-200'
                          : 'border-white/[0.06] bg-[#181c26] text-slate-300 hover:border-white/[0.14] hover:text-white'
                      }`}
                    >
                      {meta.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </section>

        {/* Pelvis Height Offset (for Sitting / Crouching / Floating) */}
        <section>
          <div className="mb-1 flex items-center justify-between text-xs">
            <label htmlFor="pelvis-height-slider" className="text-slate-300">
              Pelvis Height Offset
            </label>
            <span className="font-mono tabular-nums text-slate-300">
              {poseData.pelvisOffsetY > 0 ? '+' : ''}
              {poseData.pelvisOffsetY.toFixed(1)} px
            </span>
          </div>
          <input
            id="pelvis-height-slider"
            type="range"
            min={PELVIS_OFFSET_MIN_PX}
            max={PELVIS_OFFSET_MAX_PX}
            step={0.2}
            value={poseData.pelvisOffsetY}
            onChange={(e) => setPelvisOffsetY(parseFloat(e.target.value))}
            className="studio-slider"
          />
        </section>

        <div className="h-px bg-white/[0.07]" />

        {/* Save / Load Custom Pose .json */}
        <section className="flex flex-col gap-2">
          <input
            ref={importInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportChange}
            className="sr-only"
            aria-label="Import Custom Pose JSON"
          />
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={handleExportPose}
              className="flex items-center justify-center gap-1.5 rounded-md border border-white/[0.08] bg-[#181c26] px-2.5 py-1.5 text-xs font-medium text-slate-200 whitespace-nowrap transition-colors hover:border-amber-400/40 hover:text-white focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              <Download className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              <span>Save .json</span>
            </button>
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="flex items-center justify-center gap-1.5 rounded-md border border-white/[0.08] bg-[#181c26] px-2.5 py-1.5 text-xs font-medium text-slate-200 whitespace-nowrap transition-colors hover:border-amber-400/40 hover:text-white focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              <Upload className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              <span>Load .json</span>
            </button>
          </div>

          {poseError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-rose-500/35 bg-rose-950/50 p-2 text-xs text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" aria-hidden="true" />
              <span className="flex-1 leading-snug">{poseError}</span>
              <button
                type="button"
                onClick={clearPoseNotice}
                aria-label="Dismiss pose error"
                className="text-rose-300 hover:text-white"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {poseMessage && !poseError && (
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>{poseMessage}</span>
              <button
                type="button"
                onClick={clearPoseNotice}
                className="text-slate-500 hover:text-slate-300"
              >
                Dismiss
              </button>
            </div>
          )}
        </section>
      </div>
    </aside>
  );
}
