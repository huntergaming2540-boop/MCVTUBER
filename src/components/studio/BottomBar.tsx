import { Axis3d, Camera, EyeOff, Pause, Play, Square } from 'lucide-react';
import type { CameraPresetId, EmoteId } from '../../engine/types';
import { useStudioStore } from '../../store/useStudioStore';

const EMOTES: { id: EmoteId; label: string; keyHint: string }[] = [
  { id: 'wave', label: 'Wave', keyHint: '1' },
  { id: 'jump', label: 'Jump', keyHint: '2' },
  { id: 'nod', label: 'Nod', keyHint: '3' },
  { id: 'cheer', label: 'Cheer', keyHint: '4' },
  { id: 'none', label: 'Reset', keyHint: '5' },
];

const CAMERA_BUTTONS: { id: CameraPresetId; label: string }[] = [
  { id: 'bust', label: 'Bust' },
  { id: 'half-body', label: 'Half-Body' },
  { id: 'full-body', label: 'Full-Body' },
];

export function BottomBar() {
  const cameraPreset = useStudioStore((s) => s.cameraPreset);
  const idleEnabled = useStudioStore((s) => s.idleEnabled);
  const activeEmote = useStudioStore((s) => s.activeEmote);
  const isRecording = useStudioStore((s) => s.isRecording);
  const recordingSeconds = useStudioStore((s) => s.recordingSeconds);
  const poseEditorOpen = useStudioStore((s) => s.poseEditorOpen);
  const selectedBoneId = useStudioStore((s) => s.selectedBoneId);
  const showGizmos = useStudioStore((s) => s.showGizmos);

  const setCameraPreset = useStudioStore((s) => s.setCameraPreset);
  const setIdleEnabled = useStudioStore((s) => s.setIdleEnabled);
  const triggerEmote = useStudioStore((s) => s.triggerEmote);
  const toggleStreamMode = useStudioStore((s) => s.toggleStreamMode);
  const requestSnapshotPng = useStudioStore((s) => s.requestSnapshotPng);
  const requestToggleRecording = useStudioStore((s) => s.requestToggleRecording);
  const setShowGizmos = useStudioStore((s) => s.setShowGizmos);

  return (
    <nav
      aria-label="Emotes, Camera Framing, and Stream Controls"
      className="pointer-events-auto flex max-w-[94vw] items-center gap-2 overflow-x-auto rounded-xl border border-white/[0.09] bg-[#13161f]/95 px-3 py-2 shadow-2xl"
    >
      {/* Emote Triggers */}
      <div className="flex items-center gap-1" role="group" aria-label="Quick Emotes">
        {EMOTES.map((emote) => {
          const isActive = emote.id !== 'none' && activeEmote === emote.id;
          return (
            <button
              key={emote.id}
              type="button"
              onClick={() => triggerEmote(emote.id)}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                isActive
                  ? 'bg-amber-500/20 text-amber-200'
                  : 'text-slate-300 hover:bg-white/[0.07] hover:text-white'
              }`}
            >
              <span className="font-mono text-[10px] text-slate-500">
                {emote.keyHint}
              </span>
              <span>{emote.label}</span>
            </button>
          );
        })}
      </div>

      <div className="h-5 w-px shrink-0 bg-white/[0.09]" aria-hidden="true" />

      {/* Camera Framing Presets */}
      <div
        className="flex items-center gap-1 rounded-lg bg-[#0d0f14] p-0.5"
        role="group"
        aria-label="Camera Framing Presets"
      >
        {CAMERA_BUTTONS.map((cam) => {
          const active = cameraPreset === cam.id;
          return (
            <button
              key={cam.id}
              type="button"
              onClick={() => setCameraPreset(cam.id)}
              aria-pressed={active}
              className={`rounded-md px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                active
                  ? 'bg-[#252b3b] text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {cam.label}
            </button>
          );
        })}
      </div>

      <div className="h-5 w-px shrink-0 bg-white/[0.09]" aria-hidden="true" />

      {/* Idle Motion Toggle */}
      <button
        type="button"
        onClick={() => setIdleEnabled(!idleEnabled)}
        aria-pressed={idleEnabled}
        className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
          idleEnabled
            ? 'bg-white/[0.07] text-slate-100'
            : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-200'
        }`}
      >
        {idleEnabled ? (
          <Pause className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
        ) : (
          <Play className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
        )}
        <span>Idle</span>
      </button>

      {/* Quick 3D Gizmos Visibility Toggle (visible while posing) */}
      {(poseEditorOpen || selectedBoneId !== null) && (
        <button
          type="button"
          onClick={() => setShowGizmos(!showGizmos)}
          aria-pressed={showGizmos}
          title="Show or hide 3D rotation gizmos"
          className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
            showGizmos
              ? 'bg-amber-500/16 text-amber-200'
              : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-200'
          }`}
        >
          <Axis3d className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Gizmos</span>
        </button>
      )}

      {/* Quick Transparent PNG Snapshot */}
      <button
        type="button"
        onClick={() => requestSnapshotPng(true)}
        title="Save transparent PNG avatar cutout"
        className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-200 whitespace-nowrap shrink-0 transition-colors hover:bg-white/[0.07] hover:text-white focus-visible:outline-2 focus-visible:outline-amber-400"
      >
        <Camera className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
        <span>Snap</span>
      </button>

      {/* Active Recording Stop Button */}
      {isRecording && (
        <button
          type="button"
          onClick={requestToggleRecording}
          className="flex items-center gap-1.5 rounded-lg border border-rose-500/50 bg-rose-500/20 px-2.5 py-1.5 font-mono text-xs font-semibold tabular-nums text-rose-200 whitespace-nowrap shrink-0 hover:bg-rose-500/30 focus-visible:outline-2 focus-visible:outline-amber-400"
        >
          <Square className="h-3 w-3 fill-current" aria-hidden="true" />
          <span>
            {Math.floor(recordingSeconds / 60)}:
            {String(recordingSeconds % 60).padStart(2, '0')}
          </span>
        </button>
      )}

      {/* Clean Stream Mode Toggle */}
      <button
        type="button"
        onClick={toggleStreamMode}
        className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 whitespace-nowrap shrink-0 transition-colors hover:bg-amber-400 focus-visible:outline-2 focus-visible:outline-amber-200"
      >
        <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Stream Mode</span>
      </button>
    </nav>
  );
}
