import { useEffect } from 'react';
import { Eye, PanelLeft, PanelRight } from 'lucide-react';
import { FaceMapperPanel } from './components/mapper/FaceMapperPanel';
import { BottomBar } from './components/studio/BottomBar';
import { EquipmentPanel } from './components/studio/EquipmentPanel';
import { LeftDock } from './components/studio/LeftDock';
import { PoseEditorPanel } from './components/studio/PoseEditorPanel';
import { RightDock } from './components/studio/RightDock';
import { Viewport3D } from './components/studio/Viewport3D';
import { useStudioStore } from './store/useStudioStore';
import { studioTrackingController } from './tracking/faceTracker';

export default function App() {
  const streamMode = useStudioStore((s) => s.streamMode);
  const leftDockOpen = useStudioStore((s) => s.leftDockOpen);
  const rightDockOpen = useStudioStore((s) => s.rightDockOpen);
  const rightDockTab = useStudioStore((s) => s.rightDockTab);
  const faceMapperOpen = useStudioStore((s) => s.faceMapperOpen);
  const poseEditorOpen = useStudioStore((s) => s.poseEditorOpen);
  const equipmentPanelOpen = useStudioStore((s) => s.equipmentPanelOpen);

  const setLeftDockOpen = useStudioStore((s) => s.setLeftDockOpen);
  const setRightDockOpen = useStudioStore((s) => s.setRightDockOpen);
  const setRightDockTab = useStudioStore((s) => s.setRightDockTab);
  const setFaceMapperOpen = useStudioStore((s) => s.setFaceMapperOpen);
  const setPoseEditorOpen = useStudioStore((s) => s.setPoseEditorOpen);
  const setEquipmentPanelOpen = useStudioStore((s) => s.setEquipmentPanelOpen);
  const toggleStreamMode = useStudioStore((s) => s.toggleStreamMode);
  const triggerEmote = useStudioStore((s) => s.triggerEmote);

  // Release webcam / microphone tracks cleanly when leaving the page
  useEffect(() => {
    const cleanup = () => {
      studioTrackingController.stopWebcam();
      studioTrackingController.stopMic();
    };
    window.addEventListener('beforeunload', cleanup);
    return () => {
      window.removeEventListener('beforeunload', cleanup);
    };
  }, []);

  // Global Studio Keyboard Shortcuts (H = Clean Stream Mode, 1-5 = Emotes/Reset, Esc = Close Face Mapper)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        toggleStreamMode();
      } else if (e.key === '1') {
        triggerEmote('wave');
      } else if (e.key === '2') {
        triggerEmote('jump');
      } else if (e.key === '3') {
        triggerEmote('nod');
      } else if (e.key === '4') {
        triggerEmote('cheer');
      } else if (e.key === '5') {
        triggerEmote('none');
      } else if (e.key === 'Escape') {
        setFaceMapperOpen(false);
        setPoseEditorOpen(false);
        setEquipmentPanelOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    toggleStreamMode,
    triggerEmote,
    setFaceMapperOpen,
    setPoseEditorOpen,
    setEquipmentPanelOpen,
  ]);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0d0f14] text-[#edf0f5]">
      {/* Center: Full-bleed Interactive 3D Studio Viewport */}
      <main className="h-full w-full">
        <Viewport3D />
      </main>

      {/* Top Bar (Hidden in Clean Stream Mode) */}
      {!streamMode && (
        <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex h-12 items-center justify-between gap-8 border-b border-white/[0.07] bg-[#0e1017]/92 px-5">
          {/* Zone 1: Single-element Brand Wordmark */}
          <span className="pointer-events-auto text-sm font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0">
            BlockRig Studio
          </span>

          {/* Zone 2: Concise single-line workspace controls */}
          <nav
            aria-label="Workspace panels"
            className="pointer-events-auto hidden md:flex items-center gap-5 text-xs font-medium text-slate-400"
          >
            <button
              type="button"
              onClick={() => {
                if (faceMapperOpen || poseEditorOpen || equipmentPanelOpen) {
                  setFaceMapperOpen(false);
                  setPoseEditorOpen(false);
                  setEquipmentPanelOpen(false);
                  setLeftDockOpen(true);
                } else {
                  setLeftDockOpen(!leftDockOpen);
                }
              }}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-amber-400 ${
                leftDockOpen && !faceMapperOpen && !poseEditorOpen && !equipmentPanelOpen
                  ? 'text-slate-100'
                  : ''
              }`}
            >
              Avatar &amp; Skin
            </button>
            <button
              type="button"
              onClick={() => setFaceMapperOpen(!faceMapperOpen)}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-amber-400 ${
                faceMapperOpen ? 'text-amber-300' : ''
              }`}
            >
              Face Mapper
            </button>
            <button
              type="button"
              onClick={() => setPoseEditorOpen(!poseEditorOpen)}
              data-testid="nav-pose-studio"
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-amber-400 ${
                poseEditorOpen ? 'text-amber-300' : ''
              }`}
            >
              Pose Studio
            </button>
            <button
              type="button"
              onClick={() => setEquipmentPanelOpen(!equipmentPanelOpen)}
              data-testid="nav-equipment"
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-amber-400 ${
                equipmentPanelOpen ? 'text-amber-300' : ''
              }`}
            >
              Gear &amp; Packs
            </button>
            <button
              type="button"
              onClick={() => {
                if (rightDockOpen && rightDockTab === 'tracking') {
                  setRightDockOpen(false);
                } else {
                  setRightDockTab('tracking');
                }
              }}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-amber-400 ${
                rightDockOpen && rightDockTab === 'tracking' ? 'text-amber-300' : ''
              }`}
            >
              Live Tracking
            </button>
            <button
              type="button"
              onClick={() => {
                if (rightDockOpen && rightDockTab === 'lighting') {
                  setRightDockOpen(false);
                } else {
                  setRightDockTab('lighting');
                }
              }}
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-amber-400 ${
                rightDockOpen && rightDockTab === 'lighting' ? 'text-slate-100' : ''
              }`}
            >
              Lighting &amp; OBS
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="pointer-events-auto flex items-center shrink-0">
            <button
              type="button"
              onClick={toggleStreamMode}
              className="rounded-lg border border-white/[0.12] bg-[#1a1e2a] px-3 py-1.5 text-xs font-medium text-slate-100 whitespace-nowrap shrink-0 transition-colors hover:border-amber-400/50 hover:text-amber-200 focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              Hide UI (H)
            </button>
          </div>
        </header>
      )}

      {/* Left & Right Collapsible Docks (Hidden in Stream Mode) */}
      {!streamMode && (
        <>
          <div className="pointer-events-none absolute top-16 left-4 z-20 flex items-start">
            {faceMapperOpen ? (
              <FaceMapperPanel />
            ) : poseEditorOpen ? (
              <PoseEditorPanel />
            ) : equipmentPanelOpen ? (
              <EquipmentPanel />
            ) : leftDockOpen ? (
              <LeftDock />
            ) : (
              <button
                type="button"
                onClick={() => setLeftDockOpen(true)}
                aria-label="Expand Avatar and Skin panel"
                className="pointer-events-auto flex items-center gap-1.5 rounded-lg border border-white/[0.09] bg-[#13161f]/95 px-3 py-2 text-xs font-medium text-slate-200 shadow-lg transition-colors hover:border-amber-400/40 hover:text-white focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                <PanelLeft className="h-4 w-4 text-amber-400" aria-hidden="true" />
                <span className="whitespace-nowrap">Avatar</span>
              </button>
            )}
          </div>

          <div className="pointer-events-none absolute top-16 right-4 z-20 flex items-start">
            {rightDockOpen ? (
              <RightDock />
            ) : (
              <button
                type="button"
                onClick={() => setRightDockOpen(true)}
                aria-label="Expand Lighting and OBS panel"
                className="pointer-events-auto flex items-center gap-1.5 rounded-lg border border-white/[0.09] bg-[#13161f]/95 px-3 py-2 text-xs font-medium text-slate-200 shadow-lg transition-colors hover:border-amber-400/40 hover:text-white focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                <PanelRight className="h-4 w-4 text-amber-400" aria-hidden="true" />
                <span className="whitespace-nowrap">Lighting</span>
              </button>
            )}
          </div>

          {/* Bottom Floating Bar */}
          <div className="pointer-events-none absolute inset-x-0 bottom-4 z-20 flex justify-center px-4">
            <BottomBar />
          </div>
        </>
      )}

      {/* Discreet Stream Mode Exit Button */}
      {streamMode && (
        <button
          type="button"
          onClick={toggleStreamMode}
          aria-label="Exit Clean Stream Mode"
          className="fixed right-4 bottom-4 z-30 flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#13161f]/80 px-3 py-1.5 text-xs font-medium text-slate-300 opacity-35 transition-opacity hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-amber-400"
        >
          <Eye className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
          <span className="whitespace-nowrap">Show Studio UI (H)</span>
        </button>
      )}
    </div>
  );
}
