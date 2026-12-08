import { useMemo, useRef, useState } from 'react';
import {
  Box,
  FolderArchive,
  ImagePlus,
  RotateCcw,
  Search,
  Shield,
  Sparkles,
  Sword,
  Trash2,
  X,
} from 'lucide-react';
import { ARMOR_SLOT_ORDER } from '../../engine/itemVoxelExtruder';
import type {
  ArmorSlotId,
  EquipmentSocketId,
  OffsetTransform,
} from '../../engine/resourcePackTypes';
import { useStudioStore } from '../../store/useStudioStore';

type EquipmentSubTab = 'items' | 'armor' | 'world';

const SOCKET_OPTIONS: { id: EquipmentSocketId; label: string; fullName: string }[] = [
  { id: 'rightHand', label: 'R. Hand', fullName: 'Right Hand' },
  { id: 'leftHand', label: 'L. Hand', fullName: 'Left Hand' },
  { id: 'back', label: 'Back', fullName: 'Back' },
  { id: 'head', label: 'Head', fullName: 'Head' },
];

const ARMOR_SLOT_LABELS: Record<ArmorSlotId, string> = {
  helmet: 'Helmet',
  chestplate: 'Chestplate',
  leggings: 'Leggings',
  boots: 'Boots',
};

interface OffsetSliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onChange: (val: number) => void;
}

function OffsetSliderRow({
  label,
  value,
  min,
  max,
  step,
  unit = '',
  onChange,
}: OffsetSliderRowProps) {
  return (
    <label className="flex items-center gap-2 text-[11px] text-slate-400">
      <span className="w-11 shrink-0">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="h-1 flex-1 cursor-pointer accent-amber-400"
      />
      <span className="w-10 text-right font-mono text-[10px] text-slate-300 tabular-nums">
        {step < 1 ? value.toFixed(2) : Math.round(value)}
        {unit}
      </span>
    </label>
  );
}

interface OffsetInspectorProps {
  title: string;
  offset: OffsetTransform;
  onUpdate: (partial: Partial<OffsetTransform>) => void;
  onReset: () => void;
}

function OffsetInspector({ title, offset, onUpdate, onReset }: OffsetInspectorProps) {
  return (
    <div className="space-y-1.5 rounded-lg border border-white/[0.07] bg-[#0e1017]/80 p-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          {title}
        </span>
        <button
          type="button"
          onClick={onReset}
          className="flex items-center gap-1 text-[10px] text-slate-400 transition-colors hover:text-amber-300 focus-visible:outline-2 focus-visible:outline-amber-400"
        >
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
          Reset
        </button>
      </div>
      <div className="space-y-1">
        <OffsetSliderRow
          label="Pos X"
          value={offset.posX}
          min={-16}
          max={16}
          step={0.2}
          onChange={(v) => onUpdate({ posX: v })}
        />
        <OffsetSliderRow
          label="Pos Y"
          value={offset.posY}
          min={-16}
          max={16}
          step={0.2}
          onChange={(v) => onUpdate({ posY: v })}
        />
        <OffsetSliderRow
          label="Pos Z"
          value={offset.posZ}
          min={-16}
          max={16}
          step={0.2}
          onChange={(v) => onUpdate({ posZ: v })}
        />
        <OffsetSliderRow
          label="Rot X"
          value={offset.rotX}
          min={-180}
          max={180}
          step={1}
          unit="°"
          onChange={(v) => onUpdate({ rotX: v })}
        />
        <OffsetSliderRow
          label="Rot Y"
          value={offset.rotY}
          min={-180}
          max={180}
          step={1}
          unit="°"
          onChange={(v) => onUpdate({ rotY: v })}
        />
        <OffsetSliderRow
          label="Rot Z"
          value={offset.rotZ}
          min={-180}
          max={180}
          step={1}
          unit="°"
          onChange={(v) => onUpdate({ rotZ: v })}
        />
        <OffsetSliderRow
          label="Scale"
          value={offset.scale}
          min={0.25}
          max={2.2}
          step={0.05}
          unit="×"
          onChange={(v) => onUpdate({ scale: v })}
        />
      </div>
    </div>
  );
}

export function EquipmentPanel() {
  const [subTab, setSubTab] = useState<EquipmentSubTab>('items');
  const [activeSocket, setActiveSocket] = useState<EquipmentSocketId>('rightHand');
  const [browseCategory, setBrowseCategory] = useState<'item' | 'block'>('item');
  const [searchQuery, setSearchQuery] = useState('');
  const [isDraggingZip, setIsDraggingZip] = useState(false);

  const zipInputRef = useRef<HTMLInputElement | null>(null);
  const pngInputRef = useRef<HTMLInputElement | null>(null);

  const activeResourcePack = useStudioStore((s) => s.activeResourcePack);
  const equipment = useStudioStore((s) => s.equipment);
  const isLoadingPack = useStudioStore((s) => s.isLoadingPack);
  const packLoadProgress = useStudioStore((s) => s.packLoadProgress);
  const packMessage = useStudioStore((s) => s.packMessage);
  const packError = useStudioStore((s) => s.packError);

  const setEquipmentPanelOpen = useStudioStore((s) => s.setEquipmentPanelOpen);
  const importResourcePackZip = useStudioStore((s) => s.importResourcePackZip);
  const importStandaloneTexture = useStudioStore((s) => s.importStandaloneTexture);
  const resetToStarterPack = useStudioStore((s) => s.resetToStarterPack);
  const equipSocketAsset = useStudioStore((s) => s.equipSocketAsset);
  const setSocketEnchanted = useStudioStore((s) => s.setSocketEnchanted);
  const updateSocketOffset = useStudioStore((s) => s.updateSocketOffset);
  const resetSocketOffset = useStudioStore((s) => s.resetSocketOffset);
  const equipArmorSlot = useStudioStore((s) => s.equipArmorSlot);
  const equipFullArmorSet = useStudioStore((s) => s.equipFullArmorSet);
  const setArmorSlotEnchanted = useStudioStore((s) => s.setArmorSlotEnchanted);
  const setAllArmorEnchanted = useStudioStore((s) => s.setAllArmorEnchanted);
  const equipWorldProp = useStudioStore((s) => s.equipWorldProp);
  const setWorldPropEmissive = useStudioStore((s) => s.setWorldPropEmissive);
  const updateWorldPropOffset = useStudioStore((s) => s.updateWorldPropOffset);
  const resetWorldPropOffset = useStudioStore((s) => s.resetWorldPropOffset);
  const clearAllEquipment = useStudioStore((s) => s.clearAllEquipment);
  const clearPackNotice = useStudioStore((s) => s.clearPackNotice);
  const applyPosePreset = useStudioStore((s) => s.applyPosePreset);

  const activeSocketState = equipment.sockets[activeSocket];
  const activeSocketMeta =
    SOCKET_OPTIONS.find((o) => o.id === activeSocket) ?? SOCKET_OPTIONS[0];

  const filteredSocketAssets = useMemo(() => {
    const list =
      browseCategory === 'item'
        ? activeResourcePack.items
        : activeResourcePack.blocks;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list.slice(0, 80);
    return list.filter((a) => a.name.toLowerCase().includes(q)).slice(0, 80);
  }, [activeResourcePack, browseCategory, searchQuery]);

  const filteredBlocks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return activeResourcePack.blocks.slice(0, 64);
    return activeResourcePack.blocks
      .filter((b) => b.name.toLowerCase().includes(q))
      .slice(0, 64);
  }, [activeResourcePack.blocks, searchQuery]);

  const allArmorEnchanted = ARMOR_SLOT_ORDER.every(
    (slot) => equipment.armor[slot].enchanted,
  );
  const anyArmorEquipped = ARMOR_SLOT_ORDER.some(
    (slot) => equipment.armor[slot].armorSetId !== null,
  );

  const handleZipChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void importResourcePackZip(file);
    }
    e.target.value = '';
  };

  const handlePngChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const kind =
        subTab === 'armor'
          ? 'armor1'
          : subTab === 'world'
            ? 'block'
            : browseCategory;
      void importStandaloneTexture(file, kind, activeSocket);
    }
    e.target.value = '';
  };

  const handlePackDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingZip(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (file.name.toLowerCase().endsWith('.zip')) {
      void importResourcePackZip(file);
    } else if (file.name.toLowerCase().endsWith('.png')) {
      const kind =
        subTab === 'armor'
          ? 'armor1'
          : subTab === 'world'
            ? 'block'
            : browseCategory;
      void importStandaloneTexture(file, kind, activeSocket);
    }
  };

  const handleSnapSittingBlock = () => {
    if (!equipment.worldProp.assetId && activeResourcePack.blocks[0]) {
      equipWorldProp(activeResourcePack.blocks[0].id);
    }
    resetWorldPropOffset();
    applyPosePreset('sitting-block');
  };

  return (
    <aside
      aria-label="Resource Packs and 3D Equipment"
      data-testid="equipment-panel"
      className="pointer-events-auto flex max-h-[calc(100vh-140px)] w-[320px] flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#13161f]/95 shadow-2xl"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/[0.07] px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <Sword className="h-4 w-4 text-amber-400" aria-hidden="true" />
          <h2 className="text-xs font-semibold tracking-wide text-slate-100">
            Gear &amp; Resource Packs
          </h2>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={clearAllEquipment}
            title="Clear all equipped items, armor, and blocks"
            aria-label="Clear all equipped gear"
            className="rounded p-1 text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-rose-300 focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setEquipmentPanelOpen(false)}
            aria-label="Close Gear and Resource Packs"
            className="rounded p-1 text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Resource Pack Importer Strip */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!isDraggingZip) setIsDraggingZip(true);
        }}
        onDragLeave={() => setIsDraggingZip(false)}
        onDrop={handlePackDrop}
        className={`border-b border-white/[0.07] px-3.5 py-2.5 transition-colors ${
          isDraggingZip ? 'bg-amber-500/15' : 'bg-[#0e1017]/60'
        }`}
      >
        <input
          ref={zipInputRef}
          type="file"
          accept=".zip,application/zip"
          onChange={handleZipChange}
          className="hidden"
          aria-label="Upload Minecraft Resource Pack zip"
        />
        <input
          ref={pngInputRef}
          type="file"
          accept="image/png,.png"
          onChange={handlePngChange}
          className="hidden"
          aria-label="Upload standalone PNG texture"
        />

        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate text-[11px] font-semibold text-slate-200">
            {activeResourcePack.name}
          </span>
          {activeResourcePack.source !== 'starter' && (
            <button
              type="button"
              onClick={resetToStarterPack}
              className="shrink-0 text-[10px] text-amber-300 hover:underline focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              Starter Pack
            </button>
          )}
        </div>
        <p className="mt-0.5 text-[10px] text-slate-400 tabular-nums">
          {activeResourcePack.items.length} items · {activeResourcePack.armorSets.length}{' '}
          armor · {activeResourcePack.blocks.length} blocks
        </p>

        <div className="mt-2 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => zipInputRef.current?.click()}
            disabled={isLoadingPack}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/12 px-2 py-1.5 text-[11px] font-medium text-amber-200 transition-colors hover:bg-amber-500/20 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <FolderArchive className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap">Import .zip</span>
          </button>
          <button
            type="button"
            onClick={() => pngInputRef.current?.click()}
            disabled={isLoadingPack}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#1a1e2a] px-2 py-1.5 text-[11px] font-medium text-slate-200 transition-colors hover:border-white/20 hover:text-white disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <ImagePlus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="whitespace-nowrap">Add .png</span>
          </button>
        </div>

        {isLoadingPack && (
          <div className="mt-2 space-y-1">
            <div className="h-1 w-full overflow-hidden rounded bg-white/10">
              <div
                className="h-full bg-amber-400 transition-all"
                style={{ width: `${Math.max(8, packLoadProgress)}%` }}
              />
            </div>
            <p className="text-[10px] text-amber-300 tabular-nums">
              Indexing pack textures… {packLoadProgress}%
            </p>
          </div>
        )}

        {(packError || packMessage) && !isLoadingPack && (
          <div
            className={`mt-2 flex items-start justify-between gap-2 rounded-md border px-2 py-1 text-[10px] ${
              packError
                ? 'border-rose-500/35 bg-rose-500/10 text-rose-200'
                : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
            }`}
          >
            <span className="leading-snug">{packError ?? packMessage}</span>
            <button
              type="button"
              onClick={clearPackNotice}
              aria-label="Dismiss pack notice"
              className="shrink-0 opacity-75 hover:opacity-100"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {/* Sub-tab Navigation */}
      <div
        role="tablist"
        aria-label="Equipment categories"
        className="grid grid-cols-3 border-b border-white/[0.07] bg-[#10131c]"
      >
        {(
          [
            { id: 'items', label: '3D Items', Icon: Sword },
            { id: 'armor', label: 'Armor', Icon: Shield },
            { id: 'world', label: 'World Block', Icon: Box },
          ] as const
        ).map(({ id, label, Icon }) => {
          const active = subTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSubTab(id)}
              className={`flex items-center justify-center gap-1.5 border-b-2 py-2 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                active
                  ? 'border-amber-400 bg-white/[0.03] text-amber-200'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="whitespace-nowrap">{label}</span>
            </button>
          );
        })}
      </div>

      {/* Scrollable Tab Content */}
      <div className="flex-1 space-y-3 overflow-y-auto px-3.5 py-3">
        {/* ================= 3D ITEMS TAB ================= */}
        {subTab === 'items' && (
          <>
            {/* Bone Socket Selector */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Attachment Socket
                </span>
                {activeSocketState.assetId && (
                  <button
                    type="button"
                    onClick={() => equipSocketAsset(activeSocket, null)}
                    className="text-[10px] text-rose-300 hover:underline focus-visible:outline-2 focus-visible:outline-amber-400"
                  >
                    Unequip {activeSocketMeta.label}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-4 gap-1">
                {SOCKET_OPTIONS.map((opt) => {
                  const selected = activeSocket === opt.id;
                  const equipped = equipment.sockets[opt.id].assetId !== null;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setActiveSocket(opt.id)}
                      className={`relative rounded-md border px-1.5 py-1.5 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                        selected
                          ? 'border-amber-400/70 bg-amber-500/15 text-amber-200'
                          : equipped
                            ? 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200 hover:border-emerald-400/60'
                            : 'border-white/[0.08] bg-[#181c27] text-slate-300 hover:border-white/20'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Category toggle + Search */}
            <div className="flex items-center gap-1.5">
              <div className="flex shrink-0 overflow-hidden rounded-md border border-white/[0.08] bg-[#0e1017]">
                <button
                  type="button"
                  onClick={() => setBrowseCategory('item')}
                  className={`px-2 py-1 text-[10px] font-medium transition-colors ${
                    browseCategory === 'item'
                      ? 'bg-amber-500/20 text-amber-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Items
                </button>
                <button
                  type="button"
                  onClick={() => setBrowseCategory('block')}
                  className={`px-2 py-1 text-[10px] font-medium transition-colors ${
                    browseCategory === 'block'
                      ? 'bg-amber-500/20 text-amber-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Blocks
                </button>
              </div>
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute top-1/2 left-2 h-3 w-3 -translate-y-1/2 text-slate-500"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter textures…"
                  aria-label="Filter equipment textures"
                  className="w-full rounded-md border border-white/[0.08] bg-[#0e1017] py-1 pr-2 pl-6 text-[11px] text-slate-200 placeholder:text-slate-500 focus:border-amber-400/60 focus:outline-none"
                />
              </div>
            </div>

            {/* Asset Thumbnail Grid */}
            <div className="grid max-h-[212px] grid-cols-3 gap-1.5 overflow-y-auto pr-0.5">
              <button
                type="button"
                onClick={() => equipSocketAsset(activeSocket, null)}
                aria-label={`None in ${activeSocketMeta.fullName}`}
                className={`flex flex-col items-center justify-center rounded-lg border p-2 text-center transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                  activeSocketState.assetId === null
                    ? 'border-amber-400/70 bg-amber-500/12 text-amber-200'
                    : 'border-white/[0.07] bg-[#171b26] text-slate-400 hover:border-white/20 hover:text-slate-200'
                }`}
              >
                <span className="flex h-8 w-8 items-center justify-center text-xs opacity-60">
                  —
                </span>
                <span className="mt-1 w-full truncate text-[10px] font-medium">
                  None
                </span>
              </button>

              {filteredSocketAssets.map((asset) => {
                const equipped = activeSocketState.assetId === asset.id;
                return (
                  <button
                    key={asset.id}
                    type="button"
                    onClick={() => equipSocketAsset(activeSocket, asset.id)}
                    aria-label={`Equip ${asset.name} in ${activeSocketMeta.fullName}`}
                    className={`flex flex-col items-center justify-center rounded-lg border p-2 text-center transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                      equipped
                        ? 'border-amber-400/80 bg-amber-500/15 text-amber-200'
                        : 'border-white/[0.07] bg-[#171b26] text-slate-300 hover:border-white/20 hover:text-white'
                    }`}
                  >
                    <img
                      src={asset.dataUrl}
                      alt=""
                      className="pixelated h-8 w-8 object-contain"
                    />
                    <span className="mt-1 w-full truncate text-[10px] font-medium">
                      {asset.name}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Equipped Socket Enchantment + Offset Inspector */}
            {activeSocketState.assetId && (
              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    setSocketEnchanted(activeSocket, !activeSocketState.enchanted)
                  }
                  aria-pressed={activeSocketState.enchanted}
                  className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                    activeSocketState.enchanted
                      ? 'border-purple-400/70 bg-purple-500/20 text-purple-200'
                      : 'border-white/[0.08] bg-[#181c27] text-slate-300 hover:border-purple-400/40'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    Enchanted Glint ({activeSocketMeta.label})
                  </span>
                  <span className="text-[10px] uppercase tracking-wider">
                    {activeSocketState.enchanted ? 'On' : 'Off'}
                  </span>
                </button>

                <OffsetInspector
                  title={`${activeSocketMeta.fullName} Offset`}
                  offset={activeSocketState.offset}
                  onUpdate={(p) => updateSocketOffset(activeSocket, p)}
                  onReset={() => resetSocketOffset(activeSocket)}
                />
              </div>
            )}
          </>
        )}

        {/* ================= BENDABLE ARMOR TAB ================= */}
        {subTab === 'armor' && (
          <>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Full Armor Sets
                </span>
                {anyArmorEquipped && (
                  <button
                    type="button"
                    onClick={() => equipFullArmorSet(null)}
                    className="text-[10px] text-rose-300 hover:underline focus-visible:outline-2 focus-visible:outline-amber-400"
                  >
                    Unequip All
                  </button>
                )}
              </div>

              {activeResourcePack.armorSets.length === 0 ? (
                <p className="rounded-lg border border-white/[0.07] bg-[#0e1017]/80 p-3 text-[11px] text-slate-400">
                  No armor textures found in this pack. Upload a Minecraft pack with{' '}
                  <span className="font-mono text-slate-300">models/armor/</span> or click
                  Add .png.
                </p>
              ) : (
                <div className="grid grid-cols-3 gap-1.5">
                  {activeResourcePack.armorSets.map((set) => {
                    const isFullActive = ARMOR_SLOT_ORDER.every(
                      (slot) => equipment.armor[slot].armorSetId === set.id,
                    );
                    return (
                      <button
                        key={set.id}
                        type="button"
                        onClick={() => equipFullArmorSet(set.id)}
                        aria-label={`Equip full ${set.name} armor`}
                        className={`flex flex-col items-center rounded-lg border p-2 text-center transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                          isFullActive
                            ? 'border-amber-400/80 bg-amber-500/15 text-amber-200'
                            : 'border-white/[0.07] bg-[#171b26] text-slate-300 hover:border-white/20 hover:text-white'
                        }`}
                      >
                        {set.previewDataUrl ? (
                          <img
                            src={set.previewDataUrl}
                            alt=""
                            className="pixelated h-9 w-9 object-contain"
                          />
                        ) : (
                          <Shield className="h-8 w-8 text-slate-500" aria-hidden="true" />
                        )}
                        <span className="mt-1 w-full truncate text-[10px] font-medium">
                          {set.name}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Global Armor Enchantment Glint */}
            <button
              type="button"
              onClick={() => setAllArmorEnchanted(!allArmorEnchanted)}
              aria-pressed={allArmorEnchanted}
              className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                allArmorEnchanted
                  ? 'border-purple-400/70 bg-purple-500/20 text-purple-200'
                  : 'border-white/[0.08] bg-[#181c27] text-slate-300 hover:border-purple-400/40'
              }`}
            >
              <span className="flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Enchant All Armor Pieces
              </span>
              <span className="text-[10px] uppercase tracking-wider">
                {allArmorEnchanted ? 'On' : 'Off'}
              </span>
            </button>

            {/* Mix-and-Match Per-Slot Selectors */}
            <div className="space-y-1.5 rounded-lg border border-white/[0.07] bg-[#0e1017]/80 p-2.5">
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Mix &amp; Match Slots (Bendable)
              </span>
              <div className="space-y-2 pt-0.5">
                {ARMOR_SLOT_ORDER.map((slot) => {
                  const slotState = equipment.armor[slot];
                  return (
                    <div key={slot} className="flex items-center gap-1.5">
                      <span className="w-16 shrink-0 text-[11px] text-slate-300">
                        {ARMOR_SLOT_LABELS[slot]}
                      </span>
                      <select
                        aria-label={`${ARMOR_SLOT_LABELS[slot]} armor set`}
                        value={slotState.armorSetId ?? ''}
                        onChange={(e) =>
                          equipArmorSlot(slot, e.target.value || null)
                        }
                        className="min-w-0 flex-1 rounded-md border border-white/[0.09] bg-[#171b26] px-2 py-1 text-[11px] text-slate-200 focus:border-amber-400/60 focus:outline-none"
                      >
                        <option value="">None</option>
                        {activeResourcePack.armorSets.map((set) => (
                          <option key={set.id} value={set.id}>
                            {set.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          setArmorSlotEnchanted(slot, !slotState.enchanted)
                        }
                        aria-label={`Toggle ${ARMOR_SLOT_LABELS[slot]} enchantment glint`}
                        aria-pressed={slotState.enchanted}
                        className={`rounded-md border px-2 py-1 text-[10px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                          slotState.enchanted
                            ? 'border-purple-400/70 bg-purple-500/20 text-purple-200'
                            : 'border-white/[0.08] bg-[#181c27] text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Glint
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}

        {/* ================= WORLD / SEAT BLOCK TAB ================= */}
        {subTab === 'world' && (
          <>
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                World / Seat Block Prop
              </span>
              <button
                type="button"
                onClick={handleSnapSittingBlock}
                className="rounded-md border border-amber-400/40 bg-amber-500/12 px-2 py-1 text-[10px] font-medium text-amber-200 transition-colors hover:bg-amber-500/20 focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                Snap for Sitting Pose
              </button>
            </div>

            <div className="grid max-h-[196px] grid-cols-3 gap-1.5 overflow-y-auto pr-0.5">
              <button
                type="button"
                onClick={() => equipWorldProp(null)}
                aria-label="Remove world block prop"
                className={`flex flex-col items-center justify-center rounded-lg border p-2 text-center transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                  equipment.worldProp.assetId === null
                    ? 'border-amber-400/70 bg-amber-500/12 text-amber-200'
                    : 'border-white/[0.07] bg-[#171b26] text-slate-400 hover:border-white/20 hover:text-slate-200'
                }`}
              >
                <span className="flex h-8 w-8 items-center justify-center text-xs opacity-60">
                  —
                </span>
                <span className="mt-1 w-full truncate text-[10px] font-medium">
                  None
                </span>
              </button>

              {filteredBlocks.map((block) => {
                const active = equipment.worldProp.assetId === block.id;
                return (
                  <button
                    key={block.id}
                    type="button"
                    onClick={() => equipWorldProp(block.id)}
                    aria-label={`Place ${block.name} block prop`}
                    className={`flex flex-col items-center justify-center rounded-lg border p-2 text-center transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                      active
                        ? 'border-amber-400/80 bg-amber-500/15 text-amber-200'
                        : 'border-white/[0.07] bg-[#171b26] text-slate-300 hover:border-white/20 hover:text-white'
                    }`}
                  >
                    <img
                      src={block.dataUrl}
                      alt=""
                      className="pixelated h-8 w-8 object-contain"
                    />
                    <span className="mt-1 w-full truncate text-[10px] font-medium">
                      {block.name}
                    </span>
                  </button>
                );
              })}
            </div>

            {equipment.worldProp.assetId && (
              <div className="space-y-2.5 pt-1">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setWorldPropEmissive(!equipment.worldProp.emissive)
                    }
                    aria-pressed={equipment.worldProp.emissive}
                    className={`flex flex-1 items-center justify-between rounded-lg border px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-amber-400 ${
                      equipment.worldProp.emissive
                        ? 'border-amber-400/70 bg-amber-500/15 text-amber-200'
                        : 'border-white/[0.08] bg-[#181c27] text-slate-300 hover:border-amber-400/40'
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      Emissive Glow
                    </span>
                    <span className="text-[10px] uppercase tracking-wider">
                      {equipment.worldProp.emissive ? 'On' : 'Off'}
                    </span>
                  </button>
                  {equipment.worldProp.emissive && (
                    <input
                      type="color"
                      aria-label="Emissive glow color"
                      value={equipment.worldProp.emissiveColor}
                      onChange={(e) => setWorldPropEmissive(true, e.target.value)}
                      className="h-9 w-9 cursor-pointer rounded-lg border border-white/[0.12] bg-[#0e1017] p-0.5"
                    />
                  )}
                </div>

                <OffsetInspector
                  title="Block Transform"
                  offset={equipment.worldProp.offset}
                  onUpdate={updateWorldPropOffset}
                  onReset={resetWorldPropOffset}
                />
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
