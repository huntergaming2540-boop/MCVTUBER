import { useEffect, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Pencil,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  countPresetAccessories,
  matchesGalleryFilter,
  type SavedSkinPreset,
  type SkinGalleryFilter,
} from '../../engine/skinPresetLibrary';
import { useStudioStore } from '../../store/useStudioStore';

export function SkinGalleryModal() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const demoSkins = useStudioStore((s) => s.demoSkins);
  const savedSkinPresets = useStudioStore((s) => s.savedSkinPresets);
  const activeSkin = useStudioStore((s) => s.activeSkin);
  const activeSavedPresetId = useStudioStore((s) => s.activeSavedPresetId);
  const presetNotice = useStudioStore((s) => s.presetNotice);
  const isUploading = useStudioStore((s) => s.isUploading);

  const setSkinGalleryOpen = useStudioStore((s) => s.setSkinGalleryOpen);
  const selectPresetSkin = useStudioStore((s) => s.selectPresetSkin);
  const saveCurrentAsPreset = useStudioStore((s) => s.saveCurrentAsPreset);
  const loadSavedSkinPreset = useStudioStore((s) => s.loadSavedSkinPreset);
  const renameSavedPreset = useStudioStore((s) => s.renameSavedPreset);
  const deleteSavedPreset = useStudioStore((s) => s.deleteSavedPreset);
  const clearPresetNotice = useStudioStore((s) => s.clearPresetNotice);
  const uploadSkinFile = useStudioStore((s) => s.uploadSkinFile);

  const [filter, setFilter] = useState<SkinGalleryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [presetNameInput, setPresetNameInput] = useState(activeSkin.name);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  useEffect(() => {
    setPresetNameInput(activeSkin.name);
  }, [activeSkin.id, activeSkin.name]);

  const filteredSaved = savedSkinPresets.filter((item) =>
    matchesGalleryFilter(
      { name: item.name, source: 'saved', modelType: item.modelType },
      filter,
      searchQuery,
    ),
  );

  const filteredCurated = demoSkins.filter((skin) =>
    matchesGalleryFilter(
      { name: skin.name, source: 'curated', modelType: skin.detectedModelType },
      filter,
      searchQuery,
    ),
  );

  const filterTabs: { id: SkinGalleryFilter; label: string }[] = [
    { id: 'all', label: `All (${savedSkinPresets.length + demoSkins.length})` },
    { id: 'saved', label: `My Saved (${savedSkinPresets.length})` },
    { id: 'curated', label: `Curated (${demoSkins.length})` },
    { id: 'slim', label: 'Slim 3px' },
    { id: 'classic', label: 'Classic 4px' },
  ];

  const handleSaveNew = (e: React.FormEvent) => {
    e.preventDefault();
    saveCurrentAsPreset(presetNameInput, false);
  };

  const handleUpdateActive = () => {
    if (!activeSavedPresetId) return;
    saveCurrentAsPreset(presetNameInput, true);
  };

  const beginRename = (preset: SavedSkinPreset) => {
    setRenamingId(preset.id);
    setRenameValue(preset.name);
  };

  const commitRename = (id: string) => {
    if (renameValue.trim()) {
      renameSavedPreset(id, renameValue);
    }
    setRenamingId(null);
  };

  const handleUploadChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void uploadSkinFile(file);
    }
    e.target.value = '';
  };

  const totalVisible = filteredSaved.length + filteredCurated.length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Skin Preset Gallery"
      data-testid="skin-gallery-modal"
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          setSkinGalleryOpen(false);
        }
      }}
    >
      <div className="flex max-h-[84vh] w-full max-w-[740px] flex-col overflow-hidden rounded-xl border border-white/[0.11] bg-[#13161f] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-white/[0.08] px-5 py-4">
          <div>
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-amber-400" aria-hidden="true" />
              <h2 className="text-base font-semibold text-slate-100">
                Skin Preset Gallery
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Load handcrafted 3D skins or save your custom avatar with face map, pupil size, and accessories intact.
            </p>
          </div>
          <button
            type="button"
            data-testid="close-skin-gallery-btn"
            onClick={() => setSkinGalleryOpen(false)}
            aria-label="Close Skin Preset Gallery"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white/[0.08] hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Save Current Avatar + Upload Bar */}
        <div className="border-b border-white/[0.07] bg-[#10131c] px-5 py-3">
          <form
            onSubmit={handleSaveNew}
            className="flex flex-wrap items-center gap-2"
          >
            <div className="flex h-9 w-9 shrink-0 overflow-hidden rounded-md border border-white/[0.12] bg-[#0a0c12]">
              <img
                src={activeSkin.facePreviewDataUrl}
                alt={`${activeSkin.name} portrait`}
                className="pixelated h-full w-full object-cover"
              />
            </div>
            <label htmlFor="gallery-preset-name" className="sr-only">
              Preset name
            </label>
            <input
              id="gallery-preset-name"
              data-testid="preset-name-input"
              type="text"
              maxLength={40}
              value={presetNameInput}
              onChange={(e) => setPresetNameInput(e.target.value)}
              placeholder="Name your avatar preset…"
              className="min-w-[160px] flex-1 rounded-lg border border-white/[0.12] bg-[#171b26] px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
            />
            <button
              type="submit"
              data-testid="save-preset-submit-btn"
              className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 whitespace-nowrap transition-colors hover:bg-amber-400 focus-visible:outline-2 focus-visible:outline-amber-300"
            >
              <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Save New</span>
            </button>
            {activeSavedPresetId && (
              <button
                type="button"
                data-testid="update-active-preset-btn"
                onClick={handleUpdateActive}
                className="flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/12 px-2.5 py-1.5 text-xs font-medium text-amber-200 whitespace-nowrap transition-colors hover:bg-amber-500/20 focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Update Active</span>
              </button>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,.png"
              onChange={handleUploadChange}
              className="sr-only"
              aria-label="Upload PNG skin into gallery"
            />
            <button
              type="button"
              disabled={isUploading}
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#1a1f2d] px-2.5 py-1.5 text-xs font-medium text-slate-200 whitespace-nowrap transition-colors hover:border-amber-400/45 hover:text-amber-200 focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              <Upload className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              <span>{isUploading ? 'Loading…' : 'Upload PNG'}</span>
            </button>
          </form>

          {presetNotice && (
            <div className="mt-2 flex items-center justify-between rounded-md border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-200">
              <span>{presetNotice}</span>
              <button
                type="button"
                onClick={clearPresetNotice}
                aria-label="Dismiss preset notice"
                className="text-emerald-300/80 hover:text-emerald-100"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        {/* Filter Tabs + Search */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/[0.07] px-5 py-2.5">
          <div
            role="tablist"
            aria-label="Filter skin presets"
            className="flex flex-wrap items-center gap-1"
          >
            {filterTabs.map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`gallery-filter-${tab.id}`}
                  onClick={() => setFilter(tab.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                    active
                      ? 'bg-amber-500/18 text-amber-200'
                      : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
          <div className="relative min-w-[170px]">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-500"
              aria-hidden="true"
            />
            <input
              type="search"
              data-testid="gallery-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search skins…"
              aria-label="Search skin presets"
              className="w-full rounded-lg border border-white/[0.09] bg-[#0e1119] py-1.5 pr-2.5 pl-8 text-xs text-slate-200 placeholder:text-slate-500 focus:border-amber-400/55 focus:outline-none"
            />
          </div>
        </div>

        {/* Scrollable Gallery Grid */}
        <div className="studio-scroll flex-1 overflow-y-auto p-5">
          {totalVisible === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-white/[0.1] bg-[#0f121a] px-6 py-10 text-center">
              <p className="text-sm font-medium text-slate-200">
                {filter === 'saved' && savedSkinPresets.length === 0
                  ? 'No saved avatar presets yet'
                  : 'No matching skins found'}
              </p>
              <p className="mt-1 max-w-sm text-xs text-slate-400">
                {filter === 'saved' && savedSkinPresets.length === 0
                  ? 'Save your current avatar above or upload any Minecraft PNG skin to store it permanently inside the app.'
                  : 'Try clearing your search or switching to the All tab.'}
              </p>
              {filter === 'saved' && savedSkinPresets.length === 0 && (
                <button
                  type="button"
                  onClick={() => saveCurrentAsPreset(presetNameInput, false)}
                  className="mt-3 flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                >
                  <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Save Current Avatar</span>
                </button>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-5">
              {/* Saved User Presets Section */}
              {filteredSaved.length > 0 && (
                <section>
                  <div className="mb-2.5 flex items-center justify-between">
                    <h3 className="text-xs font-semibold tracking-wide text-slate-300 uppercase">
                      My Saved Presets
                    </h3>
                    <span className="text-[11px] text-slate-500">
                      Auto-syncs face map, pupils &amp; 3D accessories
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {filteredSaved.map((preset) => {
                      const isActive = activeSavedPresetId === preset.id;
                      const isRenaming = renamingId === preset.id;
                      const accCount = countPresetAccessories(preset.props);
                      return (
                        <div
                          key={preset.id}
                          data-testid={`gallery-saved-${preset.id}`}
                          className={`group relative flex flex-col rounded-xl border p-3 transition-colors ${
                            isActive
                              ? 'border-amber-400/60 bg-amber-500/10'
                              : 'border-white/[0.08] bg-[#181c27] hover:border-white/[0.18] hover:bg-[#1d2230]'
                          }`}
                        >
                          <div className="flex items-start gap-2.5">
                            <button
                              type="button"
                              onClick={() => void loadSavedSkinPreset(preset.id)}
                              className="flex min-w-0 flex-1 items-center gap-2.5 text-left focus-visible:outline-2 focus-visible:outline-amber-400"
                            >
                              <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-white/[0.14] bg-[#0b0e14]">
                                <img
                                  src={preset.facePreviewDataUrl}
                                  alt={`${preset.name} portrait`}
                                  className="pixelated h-full w-full object-cover"
                                />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-xs font-semibold text-slate-100">
                                  {preset.name}
                                </div>
                                <div className="mt-0.5 text-[11px] text-slate-400">
                                  {preset.modelType === 'slim' ? 'Slim 3px' : 'Classic 4px'}
                                  {accCount > 0 ? ` · ${accCount} prop${accCount > 1 ? 's' : ''}` : ''}
                                </div>
                                <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                                  Pupils {Math.round((preset.faceMap.pupilScale ?? 1) * 100)}%
                                </div>
                              </div>
                            </button>
                          </div>

                          {isRenaming ? (
                            <div className="mt-2.5 flex items-center gap-1">
                              <input
                                type="text"
                                value={renameValue}
                                maxLength={40}
                                autoFocus
                                onChange={(e) => setRenameValue(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') commitRename(preset.id);
                                  if (e.key === 'Escape') setRenamingId(null);
                                }}
                                aria-label="Rename preset"
                                className="min-w-0 flex-1 rounded border border-amber-400/50 bg-[#0e1118] px-2 py-1 text-[11px] text-slate-100 focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => commitRename(preset.id)}
                                aria-label="Confirm rename"
                                className="flex h-6 w-6 items-center justify-center rounded bg-amber-500 text-slate-950 hover:bg-amber-400"
                              >
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          ) : (
                            <div className="mt-2.5 flex items-center justify-between border-t border-white/[0.06] pt-2">
                              <button
                                type="button"
                                onClick={() => void loadSavedSkinPreset(preset.id)}
                                className={`text-[11px] font-medium ${
                                  isActive
                                    ? 'text-amber-300'
                                    : 'text-slate-300 hover:text-amber-200'
                                }`}
                              >
                                {isActive ? 'Active Avatar' : 'Load Preset'}
                              </button>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => beginRename(preset)}
                                  aria-label={`Rename ${preset.name}`}
                                  className="flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:bg-white/[0.07] hover:text-slate-100"
                                >
                                  <Pencil className="h-3 w-3" aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  data-testid={`delete-preset-${preset.id}`}
                                  onClick={() => deleteSavedPreset(preset.id)}
                                  aria-label={`Delete ${preset.name}`}
                                  className="flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
                                >
                                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Curated Built-in Skins Section */}
              {filteredCurated.length > 0 && (
                <section>
                  <div className="mb-2.5 flex items-center justify-between">
                    <h3 className="text-xs font-semibold tracking-wide text-slate-300 uppercase">
                      Curated 3D Skins
                    </h3>
                    <span className="text-[11px] text-slate-500">
                      Instant 1-click load · Pre-mapped eyes &amp; outer layers
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {filteredCurated.map((skin) => {
                      const isActive =
                        !activeSavedPresetId && activeSkin.id === skin.id;
                      return (
                        <button
                          key={skin.id}
                          type="button"
                          data-testid={`gallery-curated-${skin.id}`}
                          onClick={() => selectPresetSkin(skin.id)}
                          className={`flex items-center gap-3 rounded-xl border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                            isActive
                              ? 'border-amber-400/60 bg-amber-500/10 text-slate-100'
                              : 'border-white/[0.08] bg-[#181c27] text-slate-200 hover:border-white/[0.18] hover:bg-[#1d2230]'
                          }`}
                        >
                          <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-white/[0.14] bg-[#0b0e14]">
                            <img
                              src={skin.facePreviewDataUrl}
                              alt={`${skin.name} avatar portrait`}
                              className="pixelated h-full w-full object-cover"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-semibold text-slate-100">
                              {skin.name}
                            </div>
                            <div className="mt-0.5 text-[11px] text-slate-400">
                              {skin.detectedModelType === 'slim'
                                ? 'Slim 3px'
                                : 'Classic 4px'}
                            </div>
                            <div className="mt-0.5 font-mono text-[10px] tabular-nums text-slate-500">
                              {skin.outerLayerPixelCount} 3D voxels
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-white/[0.07] bg-[#10131c] px-5 py-2.5 text-[11px] text-slate-400">
          <span>
            Active: <strong className="font-semibold text-slate-200">{activeSkin.name}</strong>
            {activeSavedPresetId ? ' (Auto-synced preset)' : ' (Curated base)'}
          </span>
          <button
            type="button"
            onClick={() => setSkinGalleryOpen(false)}
            className="rounded-lg border border-white/[0.12] bg-[#1a1f2d] px-3 py-1 text-xs font-medium text-slate-200 transition-colors hover:border-amber-400/50 hover:text-white"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
