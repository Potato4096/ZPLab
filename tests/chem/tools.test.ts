import balanceSource from '../../assets/shapes/chemistry/balance.svg?raw';
import combustionSpoonSource from '../../assets/shapes/chemistry/combustion-spoon.svg?raw';
import ironStandSource from '../../assets/shapes/chemistry/iron-stand.svg?raw';
import matchSource from '../../assets/shapes/chemistry/match.svg?raw';
import phPaperSource from '../../assets/shapes/chemistry/ph-paper.svg?raw';
import testTubeClampSource from '../../assets/shapes/chemistry/test-tube-clamp.svg?raw';
import thermometerSource from '../../assets/shapes/chemistry/thermometer.svg?raw';
import tripodSource from '../../assets/shapes/chemistry/tripod.svg?raw';
import tweezersSource from '../../assets/shapes/chemistry/tweezers.svg?raw';
import wireGauzeSource from '../../assets/shapes/chemistry/wire-gauze.svg?raw';
import { getItemDef, ITEM_DEFS, PALETTE_ORDER } from '../../src/data/items';

/** T73 / T74 新增的常用实验道具：工具、支撑器材与测量工具。 */
const NEW_TOOL_IDS = [
  'test-tube-clamp',
  'tweezers',
  'combustion-spoon',
  'iron-stand',
  'tripod',
  'wire-gauze',
  'thermometer',
  'ph-paper',
  'balance',
  'match',
] as const;

const SOURCES: Record<string, string> = {
  balance: balanceSource,
  'combustion-spoon': combustionSpoonSource,
  'iron-stand': ironStandSource,
  match: matchSource,
  'ph-paper': phPaperSource,
  'test-tube-clamp': testTubeClampSource,
  thermometer: thermometerSource,
  tripod: tripodSource,
  tweezers: tweezersSource,
  'wire-gauze': wireGauzeSource,
};

describe('常用实验道具（T73）', () => {
  it('道具栏顺序包含全部新道具且一一有定义，无重复', () => {
    for (const id of NEW_TOOL_IDS) {
      expect(PALETTE_ORDER).toContain(id);
      const def = getItemDef(id);
      expect(def, id).toBeDefined();
      expect(def?.id, id).toBe(id);
      expect(def?.name.length, id).toBeGreaterThan(0);
      expect(def?.description.length, id).toBeGreaterThan(0);
    }
    expect(PALETTE_ORDER.length).toBe(23);
    expect(new Set(PALETTE_ORDER).size).toBe(PALETTE_ORDER.length);
    // 全部道具都能取到定义
    for (const id of PALETTE_ORDER) expect(ITEM_DEFS[id]).toBeDefined();
  });

  it('新道具按类别归入工具、支撑器材或测量工具', () => {
    expect(ITEM_DEFS['test-tube-clamp']?.category).toBe('tool');
    expect(ITEM_DEFS.tweezers?.category).toBe('tool');
    expect(ITEM_DEFS['combustion-spoon']?.category).toBe('tool');
    expect(ITEM_DEFS['iron-stand']?.category).toBe('support');
    expect(ITEM_DEFS.tripod?.category).toBe('support');
    expect(ITEM_DEFS['wire-gauze']?.category).toBe('support');
    expect(ITEM_DEFS.thermometer?.category).toBe('measure');
    expect(ITEM_DEFS['ph-paper']?.category).toBe('measure');
    expect(ITEM_DEFS.balance?.category).toBe('measure');
    for (const id of NEW_TOOL_IDS) {
      expect(ITEM_DEFS[id]?.categoryLabel.length).toBeGreaterThan(0);
    }
  });

  it('每件道具都有分层 SVG 素材，且素材尺寸与物品定义一致', () => {
    for (const id of NEW_TOOL_IDS) {
      const def = ITEM_DEFS[id];
      expect(def).toBeDefined();
      if (!def) continue;
      const source = SOURCES[def.shape];
      expect(source, `缺少素材：${def.shape}`).toBeTruthy();
      expect(source).toContain('id="base"');
      expect(source).toContain('id="overlay"');
      // 纸质试纸为固定配色，不随亮暗主题换色；其余道具应使用主题配色变量
      if (id !== 'ph-paper') expect(source).toContain('var(--');
      const match = /viewBox="([^"]+)"/.exec(source ?? '');
      expect(match, `${def.shape} 缺少 viewBox`).not.toBeNull();
      const [, , width, height] = (match?.[1] ?? '').trim().split(/\s+/).map(Number);
      expect(width).toBeCloseTo(def.widthCm, 5);
      expect(height).toBeCloseTo(def.heightCm, 5);
    }
  });

  it('测量类道具有规格说明文字', () => {
    expect(ITEM_DEFS.thermometer?.meta).toContain('℃');
    expect(ITEM_DEFS['ph-paper']?.meta).toContain('pH');
    expect(ITEM_DEFS.balance?.meta).toContain('200 g');
  });

  it('火柴与酒精灯同为加热工具，火柴紧随酒精灯入栏', () => {
    expect(ITEM_DEFS.match?.category).toBe('heating');
    expect(PALETTE_ORDER.indexOf('match')).toBe(PALETTE_ORDER.indexOf('alcohol-lamp') + 1);
  });
});
