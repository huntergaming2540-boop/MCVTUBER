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

/**
 * Demo 4: Sakura Kitsune (Slim 3px Alex model)
 * Pastel cherry-blossom hair bob with 3D bangs, kitsune side mask hair ornament,
 * crimson-and-ivory shrine haori jacket with gold tassels, and platform geta boots.
 */
function buildSakuraKitsuneSkin(): Uint8ClampedArray {
  const p = new SkinPainter();

  // Inner Head
  p.fillBox(0, 0, 8, 8, 8, '#fde4d8', '#f5cfc0');
  // Hair base (top, back, sides)
  p.noiseRect(8, 0, 8, 8, ['#f472b6', '#ec4899', '#f9a8d4'], 12);
  p.noiseRect(24, 8, 8, 8, ['#ec4899', '#db2777', '#f472b6'], 15);
  p.noiseRect(0, 8, 8, 6, ['#f472b6', '#ec4899'], 11);
  p.noiseRect(16, 8, 8, 6, ['#f472b6', '#ec4899'], 13);
  p.rect(8, 8, 8, 2, '#f472b6'); // hairline
  // Soft anime blush
  p.px(8, 13, '#fda4af');
  p.px(15, 13, '#fda4af');
  // Eyebrows (row 3 -> y=11)
  p.rect(9, 11, 2, 1, '#9d174d');
  p.rect(13, 11, 2, 1, '#9d174d');
  // Big expressive 2px amber-rose anime eyes (rows 4..5 -> y=12..13)
  p.px(9, 12, '#ffffff');
  p.px(10, 12, '#3b0764');
  p.px(9, 13, '#fce7f3');
  p.px(10, 13, '#f59e0b');
  p.px(14, 12, '#ffffff');
  p.px(13, 12, '#3b0764');
  p.px(14, 13, '#fce7f3');
  p.px(13, 13, '#f59e0b');
  // Sweet smile mouth (y=14)
  p.rect(11, 14, 2, 1, '#e11d48');

  // Outer Hat: 3D Sakura Layered Hair + Side Kitsune Hair Ornament
  p.noiseRect(40, 0, 8, 8, ['#f9a8d4', '#f472b6', '#fbcfe8'], 18);
  p.rect(40, 8, 8, 2, '#f9a8d4'); // top bangs
  p.px(40, 10, '#f472b6');
  p.px(41, 10, '#fbcfe8');
  p.px(43, 10, '#f9a8d4');
  p.px(44, 10, '#f472b6');
  p.px(46, 10, '#fbcfe8');
  p.px(47, 10, '#f472b6');
  p.rect(40, 11, 1, 4, '#ec4899'); // side framing hair locks
  p.rect(47, 11, 1, 4, '#ec4899');
  // Back flowing bob hair + crimson ribbon
  p.noiseRect(56, 8, 8, 7, ['#f472b6', '#ec4899', '#f9a8d4'], 21);
  p.rect(58, 12, 4, 2, '#be123c');
  p.rect(59, 12, 2, 1, '#fbbf24');
  // Side kitsune charm + hair layers
  p.noiseRect(32, 8, 8, 6, ['#f472b6', '#ec4899'], 14);
  p.rect(34, 9, 3, 3, '#fff1f2'); // white kitsune mini-mask pin
  p.px(35, 10, '#e11d48');
  p.noiseRect(48, 8, 8, 6, ['#f472b6', '#ec4899'], 16);
  p.rect(51, 9, 2, 2, '#fbbf24'); // gold blossom hairpin

  // Inner Torso: Ivory shrine kimono under-robe
  p.fillBox(16, 16, 8, 12, 4, '#fff7ed', '#ffedd5');
  p.rect(20, 20, 8, 12, '#fff7ed');
  p.rect(22, 20, 4, 1, '#fde4d8'); // neck
  p.rect(22, 22, 4, 2, '#e11d48'); // collar wrap
  p.rect(20, 28, 8, 3, '#9f1239'); // obi waist sash
  p.rect(23, 28, 2, 2, '#fbbf24'); // gold obi knot

  // Outer Jacket: Crimson Haori Coat with Gold Sakura Trim
  p.rect(20, 36, 2, 11, '#be123c');
  p.rect(26, 36, 2, 11, '#be123c');
  p.rect(22, 37, 1, 3, '#fbbf24');
  p.rect(25, 37, 1, 3, '#fbbf24');
  p.rect(20, 46, 3, 1, '#fda4af');
  p.rect(25, 46, 3, 1, '#fda4af');
  p.rect(32, 36, 8, 11, '#be123c');
  p.rect(34, 39, 4, 4, '#fda4af'); // back sakura crest
  p.rect(35, 40, 2, 2, '#fbbf24');
  p.rect(16, 36, 4, 11, '#9f1239');
  p.rect(28, 36, 4, 11, '#9f1239');

  // Slim 3px Arms + Wide Haori Sleeves
  p.fillBox(40, 16, 3, 12, 4, '#fde4d8', '#f5cfc0');
  p.fillBox(40, 16, 3, 8, 4, '#fff7ed', '#ffedd5');
  p.fillBox(32, 48, 3, 12, 4, '#fde4d8', '#f5cfc0');
  p.fillBox(32, 48, 3, 8, 4, '#fff7ed', '#ffedd5');
  p.fillBox(40, 32, 3, 9, 4, '#be123c', '#9f1239');
  p.rect(40, 44, 14, 1, '#fbbf24');
  p.fillBox(48, 48, 3, 9, 4, '#be123c', '#9f1239');
  p.rect(48, 60, 14, 1, '#fbbf24');

  // Legs: Pleated crimson skirt & white thigh socks + crimson ribbon shoes
  p.fillBox(0, 16, 4, 12, 4, '#fff1f2', '#ffe4e6');
  p.rect(0, 20, 16, 4, '#881337');
  p.rect(0, 29, 16, 3, '#4c0519');
  p.fillBox(16, 48, 4, 12, 4, '#fff1f2', '#ffe4e6');
  p.rect(16, 52, 16, 4, '#881337');
  p.rect(16, 61, 16, 3, '#4c0519');
  // Outer Skirt Frill & Shoe Straps
  p.rect(0, 36, 16, 3, '#be123c');
  p.rect(0, 39, 16, 1, '#fbbf24');
  p.rect(0, 44, 16, 2, '#9f1239');
  p.rect(0, 52, 16, 3, '#be123c');
  p.rect(0, 55, 16, 1, '#fbbf24');
  p.rect(0, 60, 16, 2, '#9f1239');

  return p.rgba;
}

/**
 * Demo 5: Neon Hacker (Slim 3px Alex model)
 * Futuristic silver-white hair with 3D cyan cyber-goggles on forehead, dark carbon techwear
 * trenchcoat with glowing cyan/magenta neon seams, and cybernetic boots.
 */
function buildNeonHackerSkin(): Uint8ClampedArray {
  const p = new SkinPainter();

  // Inner Head
  p.fillBox(0, 0, 8, 8, 8, '#edd1be', '#dfbeaa');
  p.noiseRect(8, 0, 8, 8, ['#cbd5e1', '#e2e8f0', '#94a3b8'], 31);
  p.noiseRect(24, 8, 8, 8, ['#94a3b8', '#cbd5e1'], 33);
  p.rect(0, 8, 8, 5, '#cbd5e1');
  p.rect(16, 8, 8, 5, '#cbd5e1');
  p.rect(8, 8, 8, 2, '#cbd5e1');
  // Eyebrows & cyber-cyan eyes
  p.rect(9, 11, 2, 1, '#475569');
  p.rect(13, 11, 2, 1, '#475569');
  p.px(9, 12, '#f8fafc');
  p.px(10, 12, '#06b6d4');
  p.px(9, 13, '#e2e8f0');
  p.px(10, 13, '#22d3ee');
  p.px(14, 12, '#f8fafc');
  p.px(13, 12, '#06b6d4');
  p.px(14, 13, '#e2e8f0');
  p.px(13, 13, '#22d3ee');
  p.rect(11, 14, 2, 1, '#c08470');

  // Outer Hat: Spiky Silver Hair + Forehead Cyber Visor Goggles
  p.noiseRect(40, 0, 8, 8, ['#e2e8f0', '#f1f5f9', '#cbd5e1'], 37);
  // Front cyber goggles resting on forehead (rows 0..2 of hat front -> y=8..10)
  p.rect(40, 8, 8, 3, '#0f172a');
  p.rect(41, 9, 2, 2, '#22d3ee'); // right lens glow
  p.rect(45, 9, 2, 2, '#22d3ee'); // left lens glow
  p.px(43, 9, '#f472b6'); // magenta center bridge LED
  p.px(44, 9, '#f472b6');
  p.px(40, 11, '#cbd5e1');
  p.px(47, 11, '#cbd5e1');
  // Goggle strap wrapping sides & back
  p.rect(32, 9, 8, 2, '#0f172a');
  p.rect(34, 9, 3, 2, '#22d3ee');
  p.rect(48, 9, 8, 2, '#0f172a');
  p.rect(51, 9, 3, 2, '#22d3ee');
  p.noiseRect(56, 8, 8, 6, ['#cbd5e1', '#94a3b8'], 39);
  p.rect(56, 9, 8, 2, '#0f172a');

  // Inner Torso: Carbon stealth bodysuit with cyan core
  p.fillBox(16, 16, 8, 12, 4, '#0f172a', '#020617');
  p.rect(20, 20, 8, 12, '#111827');
  p.rect(22, 20, 4, 1, '#edd1be');
  p.rect(23, 23, 2, 5, '#06b6d4');
  p.px(23, 24, '#f472b6');

  // Outer Jacket: High-Collar Cyber Techwear Coat
  p.rect(20, 36, 2, 12, '#1e293b');
  p.rect(26, 36, 2, 12, '#1e293b');
  p.rect(21, 36, 1, 11, '#22d3ee'); // vertical neon piping
  p.rect(26, 36, 1, 11, '#22d3ee');
  p.rect(20, 36, 8, 2, '#0f172a'); // high collar
  p.rect(22, 36, 4, 1, '#f472b6'); // collar neon stripe
  p.rect(32, 36, 8, 12, '#1e293b');
  p.rect(34, 38, 4, 1, '#22d3ee');
  p.rect(35, 40, 2, 4, '#f472b6');
  p.rect(16, 36, 4, 12, '#0f172a');
  p.rect(28, 36, 4, 12, '#0f172a');

  // Slim 3px Arms + Cybernetic Forearm Bracers
  p.fillBox(40, 16, 3, 12, 4, '#111827', '#0f172a');
  p.rect(40, 29, 14, 3, '#edd1be'); // hands
  p.fillBox(32, 48, 3, 12, 4, '#111827', '#0f172a');
  p.rect(32, 61, 14, 3, '#edd1be');
  p.fillBox(40, 32, 3, 9, 4, '#1e293b', '#0f172a');
  p.rect(40, 43, 14, 2, '#22d3ee'); // glowing wrist bracer
  p.fillBox(48, 48, 3, 9, 4, '#1e293b', '#0f172a');
  p.rect(48, 59, 14, 2, '#f472b6'); // asymmetrical magenta wrist bracer

  // Legs: Techwear Pants + Neon Sole Boots
  p.fillBox(0, 16, 4, 12, 4, '#0f172a', '#020617');
  p.fillBox(16, 48, 4, 12, 4, '#0f172a', '#020617');
  p.rect(0, 39, 16, 2, '#1e293b'); // knee pads
  p.rect(0, 44, 16, 2, '#1e293b');
  p.rect(0, 46, 16, 2, '#22d3ee'); // glowing cyan boot soles
  p.rect(0, 55, 16, 2, '#1e293b');
  p.rect(0, 60, 16, 2, '#1e293b');
  p.rect(0, 62, 16, 2, '#22d3ee');

  return p.rgba;
}

/**
 * Demo 6: Astral Mage (Classic 4px Steve model)
 * Midnight-indigo wizard hat band with golden star sigil, velvet rune mantle,
 * glowing violet sleeves, and enchanted gold-trimmed boots.
 */
function buildAstralMageSkin(): Uint8ClampedArray {
  const p = new SkinPainter();

  // Inner Head
  p.fillBox(0, 0, 8, 8, 8, '#f2c9ac', '#e3b393');
  p.noiseRect(8, 0, 8, 8, ['#312e81', '#3730a3', '#1e1b4b'], 41);
  p.noiseRect(24, 8, 8, 8, ['#1e1b4b', '#312e81'], 43);
  p.rect(0, 8, 8, 5, '#312e81');
  p.rect(16, 8, 8, 5, '#312e81');
  p.rect(8, 8, 8, 2, '#312e81');
  // Eyebrows & glowing violet eyes
  p.rect(9, 11, 2, 1, '#1e1b4b');
  p.rect(13, 11, 2, 1, '#1e1b4b');
  p.px(9, 12, '#f8fafc');
  p.px(10, 12, '#a855f7');
  p.px(9, 13, '#e9d5ff');
  p.px(10, 13, '#c084fc');
  p.px(14, 12, '#f8fafc');
  p.px(13, 12, '#a855f7');
  p.px(14, 13, '#e9d5ff');
  p.px(13, 13, '#c084fc');
  p.rect(11, 14, 2, 1, '#c4816e');

  // Outer Hat: Enchanted Starlight Wizard Hood & Gold Emblem
  p.noiseRect(40, 0, 8, 8, ['#1e1b4b', '#312e81', '#4c1d95'], 47);
  p.px(42, 2, '#fde047'); // golden stars on crown
  p.px(45, 5, '#fde047');
  p.rect(40, 8, 8, 3, '#312e81');
  p.rect(40, 10, 8, 1, '#eab308'); // golden brim band
  p.rect(43, 8, 2, 2, '#fde047'); // front astral star crest
  p.rect(32, 8, 8, 4, '#1e1b4b');
  p.rect(32, 10, 8, 1, '#eab308');
  p.rect(48, 8, 8, 4, '#1e1b4b');
  p.rect(48, 10, 8, 1, '#eab308');
  p.rect(56, 8, 8, 6, '#1e1b4b');
  p.rect(56, 10, 8, 1, '#eab308');

  // Inner Torso: Deep starlight robe
  p.fillBox(16, 16, 8, 12, 4, '#1e1b4b', '#17153b');
  p.rect(20, 20, 8, 12, '#1e1b4b');
  p.rect(23, 21, 2, 10, '#eab308'); // center rune sash
  p.px(23, 24, '#c084fc');
  p.px(24, 27, '#c084fc');

  // Outer Jacket: Velvet Mantle + Star Cloak + Spell Book Belt
  p.rect(20, 36, 8, 3, '#4c1d95'); // shoulder mantle
  p.rect(20, 39, 8, 1, '#eab308'); // gold mantle trim
  p.rect(20, 40, 2, 7, '#312e81');
  p.rect(26, 40, 2, 7, '#312e81');
  p.rect(20, 45, 8, 2, '#581c87'); // arcane sash belt
  p.rect(23, 45, 2, 2, '#fde047'); // gold clasp
  p.rect(32, 36, 8, 12, '#312e81');
  p.px(34, 40, '#fde047');
  p.px(37, 43, '#fde047');
  p.rect(16, 36, 4, 11, '#1e1b4b');
  p.rect(28, 36, 4, 11, '#1e1b4b');

  // Classic 4px Arms: Robe Sleeves with Glowing Rune Cuffs
  p.fillBox(40, 16, 4, 12, 4, '#1e1b4b', '#17153b');
  p.rect(40, 29, 16, 3, '#f2c9ac');
  p.fillBox(32, 48, 4, 12, 4, '#1e1b4b', '#17153b');
  p.rect(32, 61, 16, 3, '#f2c9ac');
  p.fillBox(40, 32, 4, 9, 4, '#4c1d95', '#3b0764');
  p.rect(40, 43, 16, 2, '#eab308');
  p.rect(40, 42, 16, 1, '#c084fc');
  p.fillBox(48, 48, 4, 9, 4, '#4c1d95', '#3b0764');
  p.rect(48, 59, 16, 2, '#eab308');
  p.rect(48, 58, 16, 1, '#c084fc');

  // Legs: Indigo Robe Skirt & Enchanted Boots
  p.fillBox(0, 16, 4, 12, 4, '#1e1b4b', '#17153b');
  p.fillBox(16, 48, 4, 12, 4, '#1e1b4b', '#17153b');
  p.rect(0, 36, 16, 4, '#312e81');
  p.rect(0, 43, 16, 5, '#4c1d95');
  p.rect(0, 43, 16, 1, '#eab308');
  p.rect(0, 52, 16, 4, '#312e81');
  p.rect(0, 59, 16, 5, '#4c1d95');
  p.rect(0, 59, 16, 1, '#eab308');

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
      id: 'sakura-kitsune',
      name: 'Sakura Kitsune',
      subtitle: 'Slim 3px · Shrine Haori & Mask',
      modelType: 'slim',
      rgba: buildSakuraKitsuneSkin(),
    },
    {
      id: 'neon-hacker',
      name: 'Neon Hacker',
      subtitle: 'Slim 3px · Cyber Visor & Techwear',
      modelType: 'slim',
      rgba: buildNeonHackerSkin(),
    },
    {
      id: 'emerald-knight',
      name: 'Emerald Knight',
      subtitle: 'Classic 4px · Visor & Pauldrons',
      modelType: 'classic',
      rgba: buildEmeraldKnightSkin(),
    },
    {
      id: 'astral-mage',
      name: 'Astral Mage',
      subtitle: 'Classic 4px · Starlight Hood & Robes',
      modelType: 'classic',
      rgba: buildAstralMageSkin(),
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
