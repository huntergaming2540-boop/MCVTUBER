import JSZip from 'jszip';
import {
  buildStarterPackPixels,
  classifyResourcePackPath,
  formatMinecraftAssetName,
  normalizeSpriteRgba,
} from './itemVoxelExtruder';
import type {
  IndexedArmorSet,
  IndexedTextureAsset,
  LoadedResourcePack,
} from './resourcePackTypes';

/** Converts an RGBA pixel buffer into a crisp PNG data URL for pixelated UI thumbnails. */
function rgbaToDataUrl(rgba: Uint8ClampedArray, width: number, height: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const imgData = new ImageData(new Uint8ClampedArray(rgba), width, height);
  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/png');
}

/** Crops a clean 16x16 preview swatch of an armor sheet (chestplate front or helmet front). */
function buildArmorPreviewDataUrl(
  layer1: Uint8ClampedArray | null,
  l1W: number,
  l1H: number,
  layer2: Uint8ClampedArray | null,
  l2W: number,
  l2H: number,
): string {
  const srcRgba = layer1 ?? layer2;
  const srcW = layer1 ? l1W : l2W;
  const srcH = layer1 ? l1H : l2H;
  if (!srcRgba || srcW <= 0 || srcH <= 0) return '';

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = srcW;
  srcCanvas.height = srcH;
  const sCtx = srcCanvas.getContext('2d')!;
  sCtx.putImageData(new ImageData(new Uint8ClampedArray(srcRgba), srcW, srcH), 0, 0);

  const preview = document.createElement('canvas');
  preview.width = 24;
  preview.height = 24;
  const pCtx = preview.getContext('2d')!;
  pCtx.imageSmoothingEnabled = false;

  const scaleX = srcW / 64;
  const scaleY = srcH / 32;

  if (layer1) {
    // Draw helmet front (8,8,8,8) at top-center and chestplate front (20,20,8,12) below
    pCtx.drawImage(
      srcCanvas,
      8 * scaleX,
      8 * scaleY,
      8 * scaleX,
      8 * scaleY,
      7,
      1,
      10,
      10,
    );
    pCtx.drawImage(
      srcCanvas,
      20 * scaleX,
      20 * scaleY,
      8 * scaleX,
      11 * scaleY,
      5,
      11,
      14,
      12,
    );
  } else {
    // Draw leggings front (4,20,4,12)
    pCtx.drawImage(
      srcCanvas,
      4 * scaleX,
      20 * scaleY,
      4 * scaleX,
      12 * scaleY,
      6,
      2,
      12,
      20,
    );
  }
  return preview.toDataURL('image/png');
}

/** Decodes a PNG Blob into raw RGBA pixels via ImageBitmap / Image + offscreen Canvas. */
async function decodePngBlob(
  blob: Blob,
): Promise<{ rgba: Uint8ClampedArray; width: number; height: number }> {
  if (typeof createImageBitmap === 'function') {
    const bmp = await createImageBitmap(blob);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = bmp.width;
      canvas.height = bmp.height;
      const ctx = canvas.getContext('2d')!;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(bmp, 0, 0);
      const data = ctx.getImageData(0, 0, bmp.width, bmp.height).data;
      return { rgba: data, width: bmp.width, height: bmp.height };
    } finally {
      bmp.close();
    }
  }

  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Invalid PNG texture.'));
      el.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    return { rgba: data, width: canvas.width, height: canvas.height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Generates the built-in vanilla-inspired starter pack (6 3D-extrudable items,
 * 4 world/seat blocks, and 3 complete 64x32 armor sets).
 */
export function createStarterResourcePack(): LoadedResourcePack {
  const raw = buildStarterPackPixels();

  const items: IndexedTextureAsset[] = raw.items.map((item) => ({
    id: `starter:item:${item.key}`,
    name: item.name,
    path: `assets/minecraft/textures/item/${item.key}.png`,
    category: 'item',
    width: 16,
    height: 16,
    rgba: item.rgba,
    dataUrl: rgbaToDataUrl(item.rgba, 16, 16),
    emissiveHint: item.emissiveHint,
  }));

  const blocks: IndexedTextureAsset[] = raw.blocks.map((block) => ({
    id: `starter:block:${block.key}`,
    name: block.name,
    path: `assets/minecraft/textures/block/${block.key}.png`,
    category: 'block',
    width: 16,
    height: 16,
    rgba: block.rgba,
    dataUrl: rgbaToDataUrl(block.rgba, 16, 16),
    emissiveHint: block.emissiveHint,
  }));

  const armorSets: IndexedArmorSet[] = raw.armorSets.map((set) => ({
    id: `starter:armor:${set.key}`,
    name: set.name,
    layer1Rgba: set.layer1,
    layer1Width: 64,
    layer1Height: 32,
    layer1DataUrl: rgbaToDataUrl(set.layer1, 64, 32),
    layer2Rgba: set.layer2,
    layer2Width: 64,
    layer2Height: 32,
    layer2DataUrl: rgbaToDataUrl(set.layer2, 64, 32),
    previewDataUrl: buildArmorPreviewDataUrl(set.layer1, 64, 32, set.layer2, 64, 32),
  }));

  return {
    id: 'starter-pack',
    name: 'BlockRig Starter Pack',
    source: 'starter',
    items,
    blocks,
    armorSets,
  };
}

const FEATURED_ITEM_SCORE = (key: string): number => {
  if (key.includes('sword')) return 0;
  if (key.includes('pickaxe') || key.includes('axe') || key.includes('trident')) return 1;
  if (key.includes('totem') || key.includes('bow') || key.includes('shield')) return 2;
  if (key.includes('lantern') || key.includes('torch') || key.includes('potion')) return 3;
  return 4;
};

/**
 * Parses a standard Minecraft Resource Pack `.zip` via JSZip, automatically indexing
 * `item/*.png`, `block/*.png`, and `models/armor/*_layer_1.png` / `*_layer_2.png`
 * (including Minecraft 1.21.2+ `entity/equipment/humanoid/` paths).
 */
export async function parseResourcePackZip(
  file: File,
  onProgress?: (pct: number) => void,
): Promise<LoadedResourcePack> {
  if (!file.name.toLowerCase().endsWith('.zip')) {
    throw new Error('Please upload a standard Minecraft Resource Pack .zip file.');
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(file);
  } catch {
    throw new Error('Unable to unzip archive. Make sure it is a valid .zip resource pack.');
  }

  const packId = `zip-${Date.now()}`;
  const packName = file.name.replace(/\.zip$/i, '');

  const entries: {
    entry: JSZip.JSZipObject;
    classified: NonNullable<ReturnType<typeof classifyResourcePackPath>>;
  }[] = [];

  zip.forEach((relPath, entry) => {
    if (entry.dir) return;
    const classified = classifyResourcePackPath(relPath);
    if (classified) {
      entries.push({ entry, classified });
    }
  });

  if (entries.length === 0) {
    throw new Error(
      'No Minecraft textures found. Expected assets/minecraft/textures/(item|block|models/armor)/*.png.',
    );
  }

  // Cap huge packs safely at 600 textures to keep UI browsing snappy & memory light
  const capped = entries.slice(0, 600);
  const items: IndexedTextureAsset[] = [];
  const blocks: IndexedTextureAsset[] = [];
  const armorMap = new Map<
    string,
    {
      name: string;
      layer1: { rgba: Uint8ClampedArray; w: number; h: number } | null;
      layer2: { rgba: Uint8ClampedArray; w: number; h: number } | null;
    }
  >();

  let processed = 0;
  for (const { entry, classified } of capped) {
    try {
      const blob = await entry.async('blob');
      const decoded = await decodePngBlob(blob);

      if (classified.kind === 'armor') {
        const existing = armorMap.get(classified.key) ?? {
          name: classified.displayName,
          layer1: null,
          layer2: null,
        };
        const slot = { rgba: decoded.rgba, w: decoded.width, h: decoded.height };
        if (classified.armorLayer === 2) {
          existing.layer2 = slot;
        } else {
          existing.layer1 = slot;
        }
        armorMap.set(classified.key, existing);
      } else {
        const norm = normalizeSpriteRgba(decoded.rgba, decoded.width, decoded.height, 64);
        const asset: IndexedTextureAsset = {
          id: `${packId}:${classified.kind}:${classified.key}`,
          name: classified.displayName,
          path: entry.name,
          category: classified.kind,
          width: norm.width,
          height: norm.height,
          rgba: norm.rgba,
          dataUrl: rgbaToDataUrl(norm.rgba, norm.width, norm.height),
          emissiveHint: classified.emissiveHint,
        };
        if (classified.kind === 'item') {
          items.push(asset);
        } else {
          blocks.push(asset);
        }
      }
    } catch {
      // Skip malformed individual PNG entries gracefully without failing the whole pack
    }

    processed++;
    if (onProgress && (processed % 12 === 0 || processed === capped.length)) {
      onProgress(Math.round((processed / capped.length) * 100));
    }
  }

  items.sort((a, b) => {
    const sa = FEATURED_ITEM_SCORE(a.id);
    const sb = FEATURED_ITEM_SCORE(b.id);
    return sa !== sb ? sa - sb : a.name.localeCompare(b.name);
  });
  blocks.sort((a, b) => a.name.localeCompare(b.name));

  const armorSets: IndexedArmorSet[] = Array.from(armorMap.entries())
    .sort((a, b) => a[1].name.localeCompare(b[1].name))
    .map(([key, info]) => ({
      id: `${packId}:armor:${key}`,
      name: info.name,
      layer1Rgba: info.layer1?.rgba ?? null,
      layer1Width: info.layer1?.w ?? 0,
      layer1Height: info.layer1?.h ?? 0,
      layer1DataUrl: info.layer1
        ? rgbaToDataUrl(info.layer1.rgba, info.layer1.w, info.layer1.h)
        : null,
      layer2Rgba: info.layer2?.rgba ?? null,
      layer2Width: info.layer2?.w ?? 0,
      layer2Height: info.layer2?.h ?? 0,
      layer2DataUrl: info.layer2
        ? rgbaToDataUrl(info.layer2.rgba, info.layer2.w, info.layer2.h)
        : null,
      previewDataUrl: buildArmorPreviewDataUrl(
        info.layer1?.rgba ?? null,
        info.layer1?.w ?? 0,
        info.layer1?.h ?? 0,
        info.layer2?.rgba ?? null,
        info.layer2?.w ?? 0,
        info.layer2?.h ?? 0,
      ),
    }));

  if (items.length === 0 && blocks.length === 0 && armorSets.length === 0) {
    throw new Error('Resource pack zip contained no readable PNG textures.');
  }

  return {
    id: packId,
    name: packName,
    source: 'zip',
    items,
    blocks,
    armorSets,
  };
}

/** Imports a standalone PNG file as a custom Item, Block, or Armor layer texture. */
export async function parseStandaloneTexturePng(
  file: File,
  kind: 'item' | 'block' | 'armor1' | 'armor2',
): Promise<
  | { kind: 'item' | 'block'; asset: IndexedTextureAsset }
  | { kind: 'armor'; armorSet: IndexedArmorSet }
> {
  if (!file.name.toLowerCase().endsWith('.png') && file.type !== 'image/png') {
    throw new Error('Please choose a valid .png texture file.');
  }
  const decoded = await decodePngBlob(file);
  const slug = file.name.replace(/\.png$/i, '');
  const displayName = formatMinecraftAssetName(slug) || 'Custom Texture';

  if (kind === 'armor1' || kind === 'armor2') {
    const isL1 = kind === 'armor1';
    const dataUrl = rgbaToDataUrl(decoded.rgba, decoded.width, decoded.height);
    const armorSet: IndexedArmorSet = {
      id: `custom:armor:${Date.now()}`,
      name: displayName,
      layer1Rgba: isL1 ? decoded.rgba : null,
      layer1Width: isL1 ? decoded.width : 0,
      layer1Height: isL1 ? decoded.height : 0,
      layer1DataUrl: isL1 ? dataUrl : null,
      layer2Rgba: !isL1 ? decoded.rgba : null,
      layer2Width: !isL1 ? decoded.width : 0,
      layer2Height: !isL1 ? decoded.height : 0,
      layer2DataUrl: !isL1 ? dataUrl : null,
      previewDataUrl: buildArmorPreviewDataUrl(
        isL1 ? decoded.rgba : null,
        isL1 ? decoded.width : 0,
        isL1 ? decoded.height : 0,
        !isL1 ? decoded.rgba : null,
        !isL1 ? decoded.width : 0,
        !isL1 ? decoded.height : 0,
      ),
    };
    return { kind: 'armor', armorSet };
  }

  const norm = normalizeSpriteRgba(decoded.rgba, decoded.width, decoded.height, 64);
  const asset: IndexedTextureAsset = {
    id: `custom:${kind}:${Date.now()}`,
    name: displayName,
    path: file.name,
    category: kind,
    width: norm.width,
    height: norm.height,
    rgba: norm.rgba,
    dataUrl: rgbaToDataUrl(norm.rgba, norm.width, norm.height),
    emissiveHint: /lantern|torch|glow|lamp|lava|amethyst|crystal/i.test(slug),
  };
  return { kind, asset };
}
