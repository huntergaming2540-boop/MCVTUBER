import {
  Camera,
  ChevronRight,
  Gauge,
  PartyPopper,
  RotateCcw,
  Sparkles,
  Square,
  Video,
} from 'lucide-react';
import { LIGHTING_PRESETS } from '../../engine/lightingPresets';
import { FPS_LIMIT_OPTIONS } from '../../engine/performanceMath';
import type { BackgroundMode, ParticleEffectMode } from '../../engine/types';
import { useStudioStore } from '../../store/useStudioStore';
import { TrackingPanel } from './TrackingPanel';

const PARTICLE_OPTIONS: { id: ParticleEffectMode; label: string }[] = [
  { id: 'off', label: 'Off' },
  { id: 'sparks', label: 'Sparks' },
  { id: 'confetti', label: 'Confetti' },
];

const BACKGROUND_OPTIONS: {
  id: BackgroundMode;
  label: string;
  swatchClass: string;
}[] = [
  { id: 'studio', label: 'Studio', swatchClass: 'bg-[#0e1017]' },
  { id: 'transparent', label: 'Transparent', swatchClass: 'checkerboard-bg' },
  { id: 'chroma-green', label: 'Green Key', swatchClass: 'bg-[#00ff00]' },
  { id: 'chroma-blue', label: 'Blue Key', swatchClass: 'bg-[#0047bb]' },
  { id: 'custom', label: 'Custom', swatchClass: 'bg-gradient-to-br from-amber-400 to-sky-500' },
];

export function RightDock() {
  const lighting = useStudioStore((s) => s.lighting);
  const particleEffect = useStudioStore((s) => s.particleEffect);
  const particleIntensity = useStudioStore((s) => s.particleIntensity);
  const backgroundMode = useStudioStore((s) => s.backgroundMode);
  const customBgColor = useStudioStore((s) => s.customBgColor);
  const fpsLimit = useStudioStore((s) => s.fpsLimit);
  const lowRamMode = useStudioStore((s) => s.lowRamMode);
  const backgroundRunEnabled = useStudioStore((s) => s.backgroundRunEnabled);
  const rightDockOpen = useStudioStore((s) => s.rightDockOpen);
  const rightDockTab = useStudioStore((s) => s.rightDockTab);
  const isRecording = useStudioStore((s) => s.isRecording);
  const recordingSeconds = useStudioStore((s) => s.recordingSeconds);
  const captureNotice = useStudioStore((s) => s.captureNotice);

  const applyLightingPreset = useStudioStore((s) => s.applyLightingPreset);
  const updateLightingField = useStudioStore((s) => s.updateLightingField);
  const setParticleEffect = useStudioStore((s) => s.setParticleEffect);
  const setParticleIntensity = useStudioStore((s) => s.setParticleIntensity);
  const triggerParticleBurst = useStudioStore((s) => s.triggerParticleBurst);
  const setBackgroundMode = useStudioStore((s) => s.setBackgroundMode);
  const setCustomBgColor = useStudioStore((s) => s.setCustomBgColor);
  const setFpsLimit = useStudioStore((s) => s.setFpsLimit);
  const setLowRamMode = useStudioStore((s) => s.setLowRamMode);
  const setBackgroundRunEnabled = useStudioStore((s) => s.setBackgroundRunEnabled);
  const setRightDockOpen = useStudioStore((s) => s.setRightDockOpen);
  const setRightDockTab = useStudioStore((s) => s.setRightDockTab);
  const requestSnapshotPng = useStudioStore((s) => s.requestSnapshotPng);
  const requestToggleRecording = useStudioStore((s) => s.requestToggleRecording);

  if (!rightDockOpen) return null;

  return (
    <aside
      aria-label="Tracking, Lighting, and OBS Studio Controls"
      className="pointer-events-auto flex max-h-[calc(100vh-140px)] w-[292px] flex-col rounded-xl border border-white/[0.08] bg-[#13161f]/95 shadow-2xl"
    >
      {/* Tabbed Dock Header */}
      <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] px-3 py-2">
        <div
          role="tablist"
          aria-label="Right studio dock sections"
          className="grid flex-1 grid-cols-2 gap-1 rounded-lg bg-[#0e1017] p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={rightDockTab === 'tracking'}
            onClick={() => setRightDockTab('tracking')}
            className={`rounded-md px-2 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
              rightDockTab === 'tracking'
                ? 'bg-[#232838] text-amber-200'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Live Tracking
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={rightDockTab === 'lighting'}
            onClick={() => setRightDockTab('lighting')}
            className={`rounded-md px-2 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
              rightDockTab === 'lighting'
                ? 'bg-[#232838] text-slate-100'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Lighting &amp; OBS
          </button>
        </div>
        <button
          type="button"
          onClick={() => setRightDockOpen(false)}
          aria-label="Collapse right studio panel"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-white/[0.07] hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-amber-400"
        >
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Tab Panel Body */}
      {rightDockTab === 'tracking' ? (
        <TrackingPanel />
      ) : (
        <div className="studio-scroll flex flex-col gap-4 overflow-y-auto p-3.5">
        {/* Cinematic Lighting Presets */}
        <section>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-medium text-slate-300">Shader Presets</span>
            <button
              type="button"
              onClick={() => applyLightingPreset(lighting.presetId)}
              aria-label="Reset current lighting preset"
              className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              Reset
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {LIGHTING_PRESETS.map((preset) => {
              const active = lighting.presetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  title={preset.description}
                  onClick={() => applyLightingPreset(preset.id)}
                  aria-pressed={active}
                  className={`flex flex-col gap-1.5 rounded-lg border p-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                    active
                      ? 'border-amber-400/55 bg-amber-500/12 text-slate-100'
                      : 'border-white/[0.06] bg-[#181c26] text-slate-300 hover:border-white/[0.15] hover:bg-[#1e2330]'
                  }`}
                >
                  <div className="flex items-center gap-1">
                    <span
                      className="h-2.5 w-2.5 rounded-xs border border-white/20"
                      style={{ backgroundColor: preset.swatch[0] }}
                      aria-hidden="true"
                    />
                    <span
                      className="h-2.5 w-2.5 rounded-xs border border-white/20"
                      style={{ backgroundColor: preset.swatch[1] }}
                      aria-hidden="true"
                    />
                  </div>
                  <span className="whitespace-nowrap text-xs font-semibold leading-tight">
                    {preset.label}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Live Light & Shader Sliders */}
        <section className="flex flex-col gap-3.5">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="key-light-slider" className="text-xs text-slate-300">
                Key Light
              </label>
              <span className="font-mono text-[11px] tabular-nums text-slate-400">
                {lighting.keyIntensity.toFixed(2)}
              </span>
            </div>
            <input
              id="key-light-slider"
              type="range"
              min={0.5}
              max={4.0}
              step={0.05}
              value={lighting.keyIntensity}
              onChange={(e) =>
                updateLightingField('keyIntensity', parseFloat(e.target.value))
              }
              className="studio-slider"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="fill-light-slider" className="text-xs text-slate-300">
                Ambient Fill
              </label>
              <span className="font-mono text-[11px] tabular-nums text-slate-400">
                {lighting.fillIntensity.toFixed(2)}
              </span>
            </div>
            <input
              id="fill-light-slider"
              type="range"
              min={0.2}
              max={2.0}
              step={0.05}
              value={lighting.fillIntensity}
              onChange={(e) =>
                updateLightingField('fillIntensity', parseFloat(e.target.value))
              }
              className="studio-slider"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="rim-light-slider" className="text-xs text-slate-300">
                Fresnel Rim
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  aria-label="Rim light color"
                  value={lighting.rimColor}
                  onChange={(e) => updateLightingField('rimColor', e.target.value)}
                  className="h-4 w-5 cursor-pointer rounded border border-white/20 bg-transparent p-0"
                />
                <span className="font-mono text-[11px] tabular-nums text-slate-400">
                  {Math.round(lighting.fresnelStrength * 100)}%
                </span>
              </div>
            </div>
            <input
              id="rim-light-slider"
              type="range"
              min={0}
              max={1.2}
              step={0.04}
              value={lighting.fresnelStrength}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                updateLightingField('fresnelStrength', v);
                updateLightingField('rimIntensity', 0.6 + v * 2.2);
              }}
              className="studio-slider"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="roughness-slider" className="text-xs text-slate-300">
                Surface Roughness
              </label>
              <span className="font-mono text-[11px] tabular-nums text-slate-400">
                {lighting.roughness.toFixed(2)}
              </span>
            </div>
            <input
              id="roughness-slider"
              type="range"
              min={0.45}
              max={0.96}
              step={0.02}
              value={lighting.roughness}
              onChange={(e) =>
                updateLightingField('roughness', parseFloat(e.target.value))
              }
              className="studio-slider"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="cel-shade-slider" className="text-xs text-slate-300">
                Cel-Shade Ramp
              </label>
              <span className="font-mono text-[11px] tabular-nums text-slate-400">
                {Math.round(lighting.celShading * 100)}%
              </span>
            </div>
            <input
              id="cel-shade-slider"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={lighting.celShading}
              onChange={(e) =>
                updateLightingField('celShading', parseFloat(e.target.value))
              }
              className="studio-slider"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="bloom-slider" className="text-xs text-slate-300">
                Studio Bloom
              </label>
              <span className="font-mono text-[11px] tabular-nums text-slate-400">
                {lighting.bloomStrength.toFixed(2)}
              </span>
            </div>
            <input
              id="bloom-slider"
              type="range"
              min={0}
              max={0.6}
              step={0.02}
              value={lighting.bloomStrength}
              onChange={(e) =>
                updateLightingField('bloomStrength', parseFloat(e.target.value))
              }
              className="studio-slider"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="shadow-softness-slider" className="text-xs text-slate-300">
                Shadow Softness
              </label>
              <span className="font-mono text-[11px] tabular-nums text-slate-400">
                {Math.round(lighting.shadowSoftness * 100)}%
              </span>
            </div>
            <input
              id="shadow-softness-slider"
              data-testid="shadow-softness-slider"
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={lighting.shadowSoftness}
              onChange={(e) =>
                updateLightingField('shadowSoftness', parseFloat(e.target.value))
              }
              className="studio-slider"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="contact-shadow-slider" className="text-xs text-slate-300">
                Contact Shadow
              </label>
              <span className="font-mono text-[11px] tabular-nums text-slate-400">
                {Math.round(lighting.contactShadowIntensity * 100)}%
              </span>
            </div>
            <input
              id="contact-shadow-slider"
              data-testid="contact-shadow-slider"
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={lighting.contactShadowIntensity}
              onChange={(e) =>
                updateLightingField('contactShadowIntensity', parseFloat(e.target.value))
              }
              className="studio-slider"
            />
          </div>
        </section>

        <div className="h-px bg-white/[0.07]" />

        {/* Ambient 3D Particle Effects (Sparks & Confetti) */}
        <section>
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <Sparkles className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              Particle Effects
            </span>
            {particleEffect === 'confetti' && (
              <button
                type="button"
                data-testid="particle-confetti-burst"
                onClick={triggerParticleBurst}
                className="flex items-center gap-1 text-[11px] font-medium text-amber-300 hover:text-amber-200 focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                <PartyPopper className="h-3 w-3" aria-hidden="true" />
                Burst
              </button>
            )}
          </div>

          <div
            role="group"
            aria-label="Ambient particle effects"
            className="grid grid-cols-3 gap-1 rounded-lg bg-[#0e1017] p-1"
          >
            {PARTICLE_OPTIONS.map((opt) => {
              const active = particleEffect === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`particle-mode-${opt.id}`}
                  onClick={() => setParticleEffect(opt.id)}
                  aria-pressed={active}
                  className={`rounded-md px-2 py-1 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                    active
                      ? opt.id === 'off'
                        ? 'bg-[#252b3b] text-slate-100'
                        : 'bg-amber-500/20 text-amber-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {particleEffect !== 'off' && (
            <div className="mt-2.5">
              <div className="mb-1 flex items-center justify-between">
                <label
                  htmlFor="particle-density-slider"
                  className="text-xs text-slate-300"
                >
                  Particle Density
                </label>
                <span className="font-mono text-[11px] tabular-nums text-slate-400">
                  {Math.round(particleIntensity * 100)}%
                </span>
              </div>
              <input
                id="particle-density-slider"
                type="range"
                min={0.25}
                max={1}
                step={0.05}
                value={particleIntensity}
                onChange={(e) => setParticleIntensity(parseFloat(e.target.value))}
                className="studio-slider"
              />
            </div>
          )}
        </section>

        <div className="h-px bg-white/[0.07]" />

        {/* OBS Background & Chroma Key */}
        <section>
          <p className="mb-2 text-xs font-medium text-slate-300">
            OBS Backdrop &amp; Chroma Key
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            {BACKGROUND_OPTIONS.map((opt) => {
              const active = backgroundMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setBackgroundMode(opt.id)}
                  aria-pressed={active}
                  className={`flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                    active
                      ? 'border-amber-400/55 bg-amber-500/12 text-slate-100'
                      : 'border-white/[0.06] bg-[#181c26] text-slate-300 hover:border-white/[0.14]'
                  }`}
                >
                  <span
                    className={`h-3.5 w-3.5 shrink-0 rounded-xs border border-white/25 ${opt.swatchClass}`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{opt.label}</span>
                </button>
              );
            })}
          </div>

          {backgroundMode === 'custom' && (
            <div className="mt-2.5 flex items-center justify-between rounded-lg border border-white/[0.08] bg-[#181c26] px-2.5 py-1.5">
              <label htmlFor="custom-bg-color" className="text-xs text-slate-300">
                Backdrop Color
              </label>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] uppercase text-slate-400">
                  {customBgColor}
                </span>
                <input
                  id="custom-bg-color"
                  type="color"
                  value={customBgColor}
                  onChange={(e) => setCustomBgColor(e.target.value)}
                  className="h-5 w-6 cursor-pointer rounded border border-white/20 bg-transparent p-0"
                />
              </div>
            </div>
          )}
        </section>

        <div className="h-px bg-white/[0.07]" />

        {/* Performance & RAM Limiter */}
        <section>
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
              <Gauge className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              Performance &amp; RAM
            </span>
            <span className="font-mono text-[11px] tabular-nums text-slate-400">
              {fpsLimit === 0 ? 'Uncapped' : `${fpsLimit} fps cap`}
            </span>
          </div>

          <div
            role="group"
            aria-label="Viewport FPS limit"
            className="grid grid-cols-4 gap-1 rounded-lg bg-[#0e1017] p-1"
          >
            {FPS_LIMIT_OPTIONS.map((opt) => {
              const active = fpsLimit === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  data-testid={`fps-limit-${opt.value}`}
                  onClick={() => setFpsLimit(opt.value)}
                  aria-pressed={active}
                  className={`rounded-md px-1.5 py-1 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                    active
                      ? 'bg-amber-500/20 text-amber-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <label
            htmlFor="low-ram-mode-checkbox"
            className="mt-2.5 flex cursor-pointer items-start gap-2.5 rounded-lg border border-white/[0.06] bg-[#181c26] px-2.5 py-2 transition-colors hover:border-white/[0.14]"
          >
            <input
              id="low-ram-mode-checkbox"
              data-testid="low-ram-toggle"
              type="checkbox"
              checked={lowRamMode}
              onChange={(e) => setLowRamMode(e.target.checked)}
              className="mt-0.5 h-3.5 w-3.5 shrink-0 cursor-pointer rounded border-white/25 bg-[#0e1017] accent-amber-400"
            />
            <span className="flex flex-col">
              <span className="text-xs font-medium leading-tight text-slate-200">
                Low-RAM Mode
              </span>
              <span className="mt-0.5 text-[11px] leading-snug text-slate-400">
                1× render scale, no bloom/shadows, 240p cam
              </span>
            </span>
          </label>

          <label
            htmlFor="background-run-checkbox"
            className="mt-2 flex cursor-pointer items-start gap-2.5 rounded-lg border border-white/[0.06] bg-[#181c26] px-2.5 py-2 transition-colors hover:border-white/[0.14]"
          >
            <input
              id="background-run-checkbox"
              data-testid="background-run-toggle"
              type="checkbox"
              checked={backgroundRunEnabled}
              onChange={(e) => setBackgroundRunEnabled(e.target.checked)}
              className="mt-0.5 h-3.5 w-3.5 shrink-0 cursor-pointer rounded border-white/25 bg-[#0e1017] accent-amber-400"
            />
            <span className="flex flex-col">
              <span className="text-xs font-medium leading-tight text-slate-200">
                Run in Background
              </span>
              <span className="mt-0.5 text-[11px] leading-snug text-slate-400">
                Keep avatar &amp; tracking active behind fullscreen apps
              </span>
            </span>
          </label>
        </section>

        <div className="h-px bg-white/[0.07]" />

        {/* Phase 4: OBS Cutout PNG Snapshot & 60fps WebM Recorder */}
        <section>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-medium text-slate-300">
              Capture &amp; Export
            </span>
            {captureNotice && (
              <span className="text-[11px] text-amber-300">{captureNotice}</span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => requestSnapshotPng(true)}
              title="Download transparent-alpha PNG cutout of your avatar for thumbnails & overlays"
              className="flex items-center justify-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#181c26] px-2.5 py-2 text-xs font-medium text-slate-200 whitespace-nowrap transition-colors hover:border-amber-400/45 hover:bg-[#1e2330] focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              <Camera className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              Cutout PNG
            </button>
            <button
              type="button"
              onClick={requestToggleRecording}
              aria-pressed={isRecording}
              className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                isRecording
                  ? 'border-rose-500/55 bg-rose-500/18 text-rose-200 hover:bg-rose-500/26'
                  : 'border-white/[0.1] bg-[#181c26] text-slate-200 hover:border-amber-400/45 hover:bg-[#1e2330]'
              }`}
            >
              {isRecording ? (
                <>
                  <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                  <span className="font-mono tabular-nums">
                    Stop {Math.floor(recordingSeconds / 60)}:
                    {String(recordingSeconds % 60).padStart(2, '0')}
                  </span>
                </>
              ) : (
                <>
                  <Video className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                  Rec WebM
                </>
              )}
            </button>
          </div>
        </section>
        </div>
      )}
    </aside>
  );
}
