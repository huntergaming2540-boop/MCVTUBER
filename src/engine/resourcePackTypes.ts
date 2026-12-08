/**
 * Types for the Minecraft Resource Pack Loader, 2D-to-3D Item Extruder,
 * Bendable Skinned Armor System, Equipment Sockets, and World Props (Milestone B).
 */

export type ResourceAssetCategory = 'item' | 'block' | 'armor';

export type EquipmentSocketId = 'rightHand' | 'leftHand' | 'back' | 'head';

export type ArmorSlotId = 'helmet' | 'chestplate' | 'leggings' | 'boots';

export interface IndexedTextureAsset {
  id: string;
  /** Human-friendly display name (e.g., "Diamond Sword", "Oak Planks") */
  name: string;
  /** Original path inside the resource pack or filename */
  path: string;
  category: 'item' | 'block';
  width: number;
  height: number;
  /** Raw RGBA pixels for crisp 2D-to-3D voxel extrusion and NearestFilter textures */
  rgba: Uint8ClampedArray;
  /** Crisp data URL thumbnail for the in-app asset browser */
  dataUrl: string;
  /** Whether this asset is naturally emissive (lantern, torch, glowstone, lava, amethyst) */
  emissiveHint?: boolean;
}

export interface IndexedArmorSet {
  id: string;
  /** Display name (e.g., "Diamond", "Netherite", "Golden") */
  name: string;
  /** 64x32 (or higher-res 2:1) layer_1 sheet: Helmet, Chestplate, Boots */
  layer1Rgba: Uint8ClampedArray | null;
  layer1Width: number;
  layer1Height: number;
  layer1DataUrl: string | null;
  /** 64x32 (or higher-res 2:1) layer_2 sheet: Leggings */
  layer2Rgba: Uint8ClampedArray | null;
  layer2Width: number;
  layer2Height: number;
  layer2DataUrl: string | null;
  /** Crisp preview swatch data URL */
  previewDataUrl: string;
}

export interface LoadedResourcePack {
  id: string;
  name: string;
  source: 'starter' | 'zip' | 'custom';
  items: IndexedTextureAsset[];
  blocks: IndexedTextureAsset[];
  armorSets: IndexedArmorSet[];
}

export interface OffsetTransform {
  /** Position offset in Minecraft pixels (-16..+16) */
  posX: number;
  posY: number;
  posZ: number;
  /** Rotation offset in degrees (-180..+180) */
  rotX: number;
  rotY: number;
  rotZ: number;
  /** Uniform scale multiplier (0.25..2.5) */
  scale: number;
}

export interface SocketEquipmentState {
  assetId: string | null;
  enchanted: boolean;
  offset: OffsetTransform;
}

export interface ArmorSlotState {
  armorSetId: string | null;
  enchanted: boolean;
}

export interface WorldPropState {
  assetId: string | null;
  emissive: boolean;
  emissiveColor: string;
  offset: OffsetTransform;
}

export interface EquipmentConfig {
  sockets: Record<EquipmentSocketId, SocketEquipmentState>;
  armor: Record<ArmorSlotId, ArmorSlotState>;
  worldProp: WorldPropState;
}
