import { SKIN_SIZE, setPixelRGBA } from './minecraftUVs';
import type { ModelType } from './types';

export interface DemoSkinBlueprint {
  id: string;
  name: string;
  subtitle: string;
  modelType: ModelType;
  rgba: Uint8ClampedArray;
}

class SkinPainter {
  readonly rgba: Uint8ClampedArray;

  constructor() {
    this.rgba = new Uint8ClampedArray(SKIN_SIZE * SKIN_SIZE * 4);
  }

  private parseHex(hex: string): [number, number, number] {
    const clean = hex.replace('#', '');
    const n = parseInt(clean, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  px(x: number, y: number, hex: string, alpha = 255): void {
    const [r, g, b] = this.parseHex(hex);
    setPixelRGBA(this.rgba, x, y, r, g, b, alpha);
  }

  rect(x: number, y: number, w: number, h: number, hex: string, alpha = 255): void {
    const [r, g, b] = this.parseHex(hex);
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        setPixelRGBA(this.rgba, x + dx, y + dy, r, g, b, alpha);
      }
    }
  }

  /** Fills all 6 faces of a Minecraft box UV block at (u0, v0) with dimensions (w, h, d). */
  fillBox(
    u0: number,
    v0: number,
    w: number,
    h: number,
    d: number,
    hex: string,
    shadeHex?: string,
  ): void {
    const side = shadeHex ?? hex;
    // Top & Bottom
    this.rect(u0 + d, v0, w, d, hex);
    this.rect(u0 + d + w, v0, w, d, side);
    // Right, Front, Left, Back
    this.rect(u0, v0 + d, d, h, side);
    this.rect(u0 + d, v0 + d, w, h, hex);
    this.rect(u0 + d + w, v0 + d, d, h, side);
    this.rect(u0 + d + w + d, v0 + d, w, h, side);
  }

  /** Subtle pixel-art dithering / shade variation inside a rectangle. */
  noiseRect(
    x: number,
    y: number,
    w: number,
    h: number,
    palette: string[],
    seed = 7,
  ): void {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const hash = Math.abs((dx * 37 + dy * 73 + seed * 19) % palette.length);
        this.px(x + dx, y + dy, palette[hash]);
      }
    }
  }
}

/**
 * Demo 1: Voxel Runner (Slim 3px Alex model)
 * Stylized VTuber streamer hoodie with 3D headphones, layered hair bangs, amber jacket trim,
 * sculpted sleeve cuffs, and 3D sneaker collars.
 */
function buildVoxelRunnerSkin(): Uint8ClampedArray {
  const p = new SkinPainter();

  // --- INNER HEAD (0, 0, 8x8x8) ---
  p.fillBox(0, 0, 8, 8, 8, '#f1c6a7', '#e5b391');
  // Hair base on inner head (top, back, sides)
  p.noiseRect(8, 0, 8, 8, ['#282c3d', '#2f354a', '#232636'], 3); // top
  p.noiseRect(24, 8, 8, 8, ['#232636', '#282c3d', '#1d202e'], 5); // back
  p.noiseRect(0, 8, 8, 5, ['#282c3d', '#232636', '#2f354a'], 2); // right side
  p.noiseRect(16, 8, 8, 5, ['#282c3d', '#232636', '#2f354a'], 4); // left side
  p.rect(0, 13, 3, 2, '#232636');
  p.rect(21, 13, 3, 2, '#232636');
  // Face front (8..15, 8..15)
  p.rect(8, 8, 8, 2, '#282c3d'); // hairline
  p.px(8, 10, '#282c3d');
  p.px(15, 10, '#282c3d');
  // Subtle blush & shading
  p.px(8, 13, '#e8a28f');
  p.px(15, 13, '#e8a28f');
  p.px(11, 13, '#e3b292');
  p.px(12, 13, '#e3b292');
  // Eyebrows (row 3 -> y=11)
  p.rect(9, 11, 2, 1, '#3b2b27');
  p.rect(13, 11, 2, 1, '#3b2b27');
  // Crisp anime-inspired 2x1 eyes (row 4..5 -> y=12..13)
  p.px(9, 12, '#f8fafc'); // right eye sclera
  p.px(10, 12, '#1f2937'); // right pupil upper
  p.px(9, 13, '#e2e8f0');
  p.px(10, 13, '#38bdf8'); // cyan iris highlight
  p.px(14, 12, '#f8fafc'); // left eye sclera
  p.px(13, 12, '#1f2937'); // left pupil upper
  p.px(14, 13, '#e2e8f0');
  p.px(13, 13, '#38bdf8'); // cyan iris highlight
  // Subtle mouth (y=14)
  p.rect(11, 14, 2, 1, '#c97b68');

  // --- OUTER HAT (32, 0, 8x8x8): 3D Hair Bangs + Studio Headphones ---
  // Top hair crown + headphone band
  p.noiseRect(40, 0, 8, 8, ['#323952', '#2b3146', '#3a425e'], 9);
  p.rect(40, 3, 8, 2, '#161923'); // headphone headband top
  p.rect(41, 3, 6, 1, '#f59e0b'); // amber accent strip
  // Front 3D layered bangs (40..47, 8..15)
  p.rect(40, 8, 8, 2, '#323952');
  p.px(40, 10, '#2b3146');
  p.px(41, 10, '#3a425e');
  p.px(43, 10, '#323952');
  p.px(44, 10, '#3a425e');
  p.px(46, 10, '#2b3146');
  p.px(47, 10, '#323952');
  p.px(40, 11, '#262b3d');
  p.px(47, 11, '#262b3d');
  p.px(40, 12, '#232738');
  p.px(47, 12, '#232738');
  // Back 3D hair tuft (56..63, 8..15)
  p.noiseRect(56, 8, 8, 6, ['#2b3146', '#323952', '#232738'], 11);
  p.rect(57, 14, 6, 1, '#232738');
  // Right side (32..39, 8..15): 3D hair + studio headphone earcup
  p.noiseRect(32, 8, 8, 4, ['#2b3146', '#323952'], 6);
  p.rect(35, 8, 2, 3, '#161923'); // headphone stem
  p.rect(34, 11, 4, 4, '#181c26'); // headphone earcup housing
  p.rect(35, 12, 2, 2, '#f59e0b'); // glowing amber earcup ring
  // Left side (48..55, 8..15): 3D hair + studio headphone earcup
  p.noiseRect(48, 8, 8, 4, ['#2b3146', '#323952'], 8);
  p.rect(51, 8, 2, 3, '#161923');
  p.rect(50, 11, 4, 4, '#181c26');
  p.rect(51, 12, 2, 2, '#f59e0b');

  // --- INNER TORSO (16, 16, 8x12x4) ---
  p.fillBox(16, 16, 8, 12, 4, '#e2e8f0', '#cbd5e1');
  // Graphic tee front (20..27, 20..31)
  p.rect(20, 20, 8, 12, '#f1f5f9');
  p.rect(22, 20, 4, 1, '#f1c6a7'); // neck skin
  p.rect(22, 23, 4, 4, '#1e293b'); // chest emblem
  p.rect(23, 24, 2, 2, '#38bdf8');

  // --- OUTER JACKET (16, 32, 8x12x4): Open Streetwear Hoodie + Collar ---
  // Front lapels (20..27, 36..47) — leave center open so inner shirt shows depth!
  p.rect(20, 36, 2, 11, '#1e2433');
  p.rect(26, 36, 2, 11, '#1e2433');
  p.rect(22, 36, 1, 2, '#f59e0b'); // left collar zipper trim
  p.rect(25, 36, 1, 2, '#f59e0b'); // right collar zipper trim
  p.rect(21, 38, 1, 8, '#334155');
  p.rect(26, 38, 1, 8, '#334155');
  p.rect(20, 46, 3, 1, '#f59e0b'); // waist rib hem
  p.rect(25, 46, 3, 1, '#f59e0b');
  // Back hoodie & hood fold (32..39, 36..47)
  p.rect(32, 36, 8, 11, '#1e2433');
  p.rect(33, 36, 6, 3, '#293246'); // folded hood on back
  p.rect(34, 41, 4, 1, '#f59e0b'); // techwear back stripe
  p.rect(32, 46, 8, 1, '#f59e0b');
  // Jacket sides & shoulders
  p.rect(16, 36, 4, 11, '#1a1f2c');
  p.rect(28, 36, 4, 11, '#1a1f2c');
  p.rect(20, 32, 8, 4, '#252d40'); // top shoulders
  p.rect(22, 32, 4, 3, '#000000', 0); // open neck hole!

  // --- SLIM ARMS (3px wide!) ---
  // Right Arm Inner (40, 16, 3x12x4)
  p.fillBox(40, 16, 3, 12, 4, '#f1c6a7', '#e5b391');
  p.fillBox(40, 16, 3, 6, 4, '#1e2433', '#181d29'); // upper sleeve base
  // Left Arm Inner (32, 48, 3x12x4)
  p.fillBox(32, 48, 3, 12, 4, '#f1c6a7', '#e5b391');
  p.fillBox(32, 48, 3, 6, 4, '#1e2433', '#181d29');

  // Right Sleeve Outer (40, 32, 3x12x4): Puffy jacket sleeve + wrist cuff + fingerless glove
  p.fillBox(40, 32, 3, 7, 4, '#252d40', '#1e2433');
  p.rect(40, 42, 14, 1, '#f59e0b'); // amber sleeve cuff band across all 4 vertical faces
  // Wristband / fingerless glove
  p.rect(40, 45, 14, 2, '#181c26');
  // Left Sleeve Outer (48, 48, 3x12x4)
  p.fillBox(48, 48, 3, 7, 4, '#252d40', '#1e2433');
  p.rect(48, 58, 14, 1, '#f59e0b');
  p.rect(48, 61, 14, 2, '#181c26');

  // --- LEGS (4x12x4) ---
  // Right Leg Inner (0, 16)
  p.fillBox(0, 16, 4, 12, 4, '#1e293b', '#172030');
  p.rect(0, 29, 16, 3, '#e2e8f0'); // sneaker base
  // Left Leg Inner (16, 48)
  p.fillBox(16, 48, 4, 12, 4, '#1e293b', '#172030');
  p.rect(16, 61, 16, 3, '#e2e8f0');

  // Right Pants Outer (0, 32): Cargo pocket + sneaker collar
  p.rect(0, 36, 16, 2, '#334155'); // belt / waistband
  p.rect(0, 40, 4, 3, '#273449'); // side cargo pocket
  p.rect(0, 44, 16, 2, '#f59e0b'); // high-top sneaker cuff
  p.rect(0, 46, 16, 2, '#0f172a'); // sneaker sole rim
  // Left Pants Outer (0, 48)
  p.rect(0, 52, 16, 2, '#334155');
  p.rect(8, 56, 4, 3, '#273449'); // side cargo pocket
  p.rect(0, 60, 16, 2, '#f59e0b');
  p.rect(0, 62, 16, 2, '#0f172a');

  return p.rgba;
}

/**
 * Demo 2: Emerald Knight (Classic 4px Steve model)
 * Sculpted 3D helm visor, emerald crest, armored pauldrons, belt & gauntlets.
 */
function buildEmeraldKnightSkin(): Uint8ClampedArray {
  const p = new SkinPainter();

  // Inner Head
  p.fillBox(0, 0, 8, 8, 8, '#eab896', '#dca582');
  p.noiseRect(8, 0, 8, 8, ['#4a3121', '#5a3d2a', '#3d271a'], 4);
  p.noiseRect(24, 8, 8, 8, ['#3d271a', '#4a3121'], 7);
  p.rect(0, 8, 8, 4, '#4a3121');
  p.rect(16, 8, 8, 4, '#4a3121');
  p.rect(8, 8, 8, 2, '#4a3121');
  // Determined eyebrows & emerald eyes
  p.rect(9, 11, 2, 1, '#3d271a');
  p.rect(13, 11, 2, 1, '#3d271a');
  p.px(9, 12, '#f8fafc');
  p.px(10, 12, '#10b981');
  p.px(14, 12, '#f8fafc');
  p.px(13, 12, '#10b981');
  p.rect(11, 14, 2, 1, '#b57458');

  // Outer Hat: 3D Knight Helm + Emerald Crest
  p.noiseRect(40, 0, 8, 8, ['#475569', '#64748b', '#334155'], 2);
  p.rect(43, 0, 2, 8, '#10b981'); // emerald crown plume top
  p.rect(40, 8, 8, 3, '#475569'); // brow guard
  p.rect(43, 8, 2, 2, '#10b981'); // forehead gem
  p.px(40, 11, '#334155');
  p.px(47, 11, '#334155');
  p.px(40, 12, '#334155');
  p.px(47, 12, '#334155');
  // Helmet side cheek plates
  p.rect(32, 8, 8, 6, '#475569');
  p.rect(34, 11, 3, 2, '#f59e0b'); // gold ear rivets
  p.rect(48, 8, 8, 6, '#475569');
  p.rect(51, 11, 3, 2, '#f59e0b');
  // Helmet back plate
  p.rect(56, 8, 8, 7, '#334155');
  p.rect(59, 8, 2, 5, '#10b981');

  // Inner Torso: Chainmail & tunic
  p.fillBox(16, 16, 8, 12, 4, '#334155', '#1e293b');
  p.rect(20, 20, 8, 12, '#1e293b');
  p.rect(22, 22, 4, 6, '#065f46');

  // Outer Jacket: Sculpted Chestplate + Belt + Cape Clasp
  p.rect(20, 36, 8, 6, '#64748b'); // steel cuirass
  p.rect(23, 37, 2, 3, '#10b981'); // emerald chest sigil
  p.rect(20, 42, 8, 2, '#78350f'); // leather belt
  p.rect(23, 42, 2, 2, '#f59e0b'); // gold buckle
  p.rect(21, 44, 2, 3, '#065f46'); // tabard flaps
  p.rect(25, 44, 2, 3, '#065f46');
  // Back cape drape
  p.rect(32, 36, 8, 12, '#065f46');
  p.rect(33, 36, 6, 1, '#f59e0b');
  p.rect(16, 36, 4, 6, '#475569');
  p.rect(28, 36, 4, 6, '#475569');

  // Classic 4px Arms
  p.fillBox(40, 16, 4, 12, 4, '#334155', '#1e293b');
  p.fillBox(32, 48, 4, 12, 4, '#334155', '#1e293b');
  // 3D Shoulder Pauldrons & Gauntlets
  p.fillBox(40, 32, 4, 4, 4, '#64748b', '#475569');
  p.rect(40, 43, 16, 4, '#475569'); // steel gauntlet
  p.rect(40, 43, 16, 1, '#f59e0b'); // gold trim
  p.fillBox(48, 48, 4, 4, 4, '#64748b', '#475569');
  p.rect(48, 59, 16, 4, '#475569');
  p.rect(48, 59, 16, 1, '#f59e0b');

  // Legs
  p.fillBox(0, 16, 4, 12, 4, '#1e293b', '#0f172a');
  p.fillBox(16, 48, 4, 12, 4, '#1e293b', '#0f172a');
  // 3D Armored Greaves & Knee Pads
  p.rect(0, 41, 16, 7, '#475569');
  p.rect(4, 41, 4, 2, '#f59e0b');
  p.rect(0, 57, 16, 7, '#475569');
  p.rect(4, 57, 4, 2, '#f59e0b');

  return p.rgba;
}

/**
 * Demo 3: Cozy Builder (Classic 4px Steve model)
 * Chunky knit 3D beanie, warm scarf collar, flannel sleeves, and leather boots.
 */
function buildCozyBuilderSkin(): Uint8ClampedArray {
  const p = new SkinPainter();

  // Inner Head
  p.fillBox(0, 0, 8, 8, 8, '#f0c29e', '#e0ae88');
  p.noiseRect(8, 0, 8, 8, ['#5c3a21', '#6e472a'], 2);
  p.noiseRect(24, 8, 8, 8, ['#5c3a21', '#4c2f1a'], 3);
  p.rect(0, 8, 8, 4, '#5c3a21');
  p.rect(16, 8, 8, 4, '#5c3a21');
  p.rect(8, 8, 8, 2, '#5c3a21');
  // Warm expressive eyes & eyebrows
  p.rect(9, 11, 2, 1, '#4c2f1a');
  p.rect(13, 11, 2, 1, '#4c2f1a');
  p.px(9, 12, '#ffffff');
  p.px(10, 12, '#3b2414');
  p.px(14, 12, '#ffffff');
  p.px(13, 12, '#3b2414');
  p.rect(11, 14, 2, 1, '#c87e65');

  // Outer Hat: Chunky 3D Knit Beanie (ribbed cuff + warm terracotta knit)
  p.noiseRect(40, 0, 8, 8, ['#c2410c', '#ea580c', '#9a3412'], 5);
  p.rect(40, 8, 8, 3, '#c2410c');
  p.rect(40, 10, 8, 1, '#fed7aa'); // ribbed knit brim stripe
  p.rect(32, 8, 8, 3, '#c2410c');
  p.rect(32, 10, 8, 1, '#fed7aa');
  p.rect(48, 8, 8, 3, '#c2410c');
  p.rect(48, 10, 8, 1, '#fed7aa');
  p.rect(56, 8, 8, 4, '#9a3412');
  p.rect(56, 11, 8, 1, '#fed7aa');

  // Inner Torso: Cream thermal sweater
  p.fillBox(16, 16, 8, 12, 4, '#e7e5e4', '#d6d3d1');
  p.rect(20, 20, 8, 12, '#f5f5f4');

  // Outer Jacket: Cozy Wool Vest + Knit Scarf + Tool Belt
  p.rect(20, 36, 8, 3, '#b45309'); // chunky scarf wrap
  p.rect(25, 39, 2, 4, '#d97706'); // hanging scarf tail
  p.rect(20, 39, 2, 7, '#292524'); // vest left
  p.rect(26, 39, 2, 7, '#292524'); // vest right
  p.rect(20, 45, 8, 2, '#78350f'); // tool belt
  p.rect(23, 45, 2, 2, '#fbbf24'); // brass clasp
  p.rect(32, 36, 8, 11, '#292524');
  p.rect(32, 36, 8, 3, '#b45309'); // scarf back
  p.rect(16, 36, 4, 10, '#1c1917');
  p.rect(28, 36, 4, 10, '#1c1917');

  // Classic 4px Arms: Flannel plaid sleeves + rolled cuffs
  p.fillBox(40, 16, 4, 12, 4, '#f0c29e', '#e0ae88');
  p.fillBox(40, 16, 4, 8, 4, '#991b1b', '#7f1d1d');
  p.fillBox(32, 48, 4, 12, 4, '#f0c29e', '#e0ae88');
  p.fillBox(32, 48, 4, 8, 4, '#991b1b', '#7f1d1d');
  // Outer Rolled Cuffs
  p.rect(40, 42, 16, 2, '#fef3c7');
  p.rect(48, 58, 16, 2, '#fef3c7');

  // Legs: Denim + Chunky Hiking Boots
  p.fillBox(0, 16, 4, 12, 4, '#1d4ed8', '#1e40af');
  p.fillBox(16, 48, 4, 12, 4, '#1d4ed8', '#1e40af');
  p.rect(0, 43, 16, 5, '#573720'); // leather hiking boot
  p.rect(0, 43, 16, 1, '#d97706'); // boot cuff
  p.rect(0, 59, 16, 5, '#573720');
  p.rect(0, 59, 16, 1, '#d97706');

  return p.rgba;
}

export function getDemoSkinBlueprints(): DemoSkinBlueprint[] {
  return [
    {
      id: 'voxel-runner',
      name: 'Voxel Runner',
      subtitle: 'Slim 3px · Headphones & Hoodie',
      modelType: 'slim',
      rgba: buildVoxelRunnerSkin(),
    },
    {
      id: 'emerald-knight',
      name: 'Emerald Knight',
      subtitle: 'Classic 4px · Visor & Pauldrons',
      modelType: 'classic',
      rgba: buildEmeraldKnightSkin(),
    },
    {
      id: 'cozy-builder',
      name: 'Cozy Builder',
      subtitle: 'Classic 4px · Knit Beanie & Scarf',
      modelType: 'classic',
      rgba: buildCozyBuilderSkin(),
    },
  ];
}
