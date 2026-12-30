import ammeterSource from '../../src/assets/shapes/ammeter.svg?raw';
import batterySource from '../../src/assets/shapes/battery.svg?raw';
import bulbSource from '../../src/assets/shapes/bulb.svg?raw';
import resistorSource from '../../src/assets/shapes/resistor.svg?raw';
import switchClosedSource from '../../src/assets/shapes/switch-closed.svg?raw';
import switchSource from '../../src/assets/shapes/switch.svg?raw';
import voltmeterSource from '../../src/assets/shapes/voltmeter.svg?raw';
import wireSource from '../../src/assets/shapes/wire.svg?raw';
import type { Item } from '../../src/core/scene';
import { ITEM_DEFS } from '../../src/data/items';
import { MODULES } from '../../src/data/modules';
import { describeCircuitSpec, getTerminals, terminalWorldPosition } from '../../src/electricity/spec';
import { ELECTRICITY_DEFS, ELECTRICITY_PALETTE } from '../../src/modules/electricity/items';

const SOURCES: Record<string, string> = {
  ammeter: ammeterSource,
  battery: batterySource,
  bulb: bulbSource,
  resistor: resistorSource,
  switch: switchSource,
  'switch-closed': switchClosedSource,
  voltmeter: voltmeterSource,
  wire: wireSource,
};

function viewBoxSize(source: string): [number, number] {
  const match = /viewBox="([^"]+)"/.exec(source);
  expect(match, '缺少 viewBox').not.toBeNull();
  const parts = (match?.[1] ?? '').trim().split(/\s+/).map(Number);
  return [parts[2] ?? Number.NaN, parts[3] ?? Number.NaN];
}

function circuitItem(defId: string, x: number, y: number, rotation = 0): Item {
  return { id: 'item', defId, x, y, rotation, z: 0, state: { kind: 'circuit', circuit: {} } };
}

describe('电学模块物品', () => {
  it('道具栏顺序与物品定义一一对应，全部归为电路元件', () => {
    expect(new Set(ELECTRICITY_PALETTE).size).toBe(ELECTRICITY_PALETTE.length);
    expect([...ELECTRICITY_PALETTE].sort()).toEqual(Object.keys(ELECTRICITY_DEFS).sort());
    for (const id of ELECTRICITY_PALETTE) {
      const def = ELECTRICITY_DEFS[id];
      expect(def).toBeDefined();
      expect(def?.id).toBe(id);
      expect(def?.name.length).toBeGreaterThan(0);
      expect(def?.meta).toBeTruthy();
      expect(def?.category).toBe('circuit');
      expect(def?.categoryLabel).toBe('电路元件');
      expect(def?.circuit?.kind).toBe(id);
    }
  });

  it('每个元件都有分层 SVG 素材，且素材尺寸与物品定义一致', () => {
    for (const id of ELECTRICITY_PALETTE) {
      const def = ELECTRICITY_DEFS[id];
      expect(def).toBeDefined();
      if (!def) continue;
      const source = SOURCES[def.shape];
      expect(source, `缺少素材：${def.shape}`).toBeTruthy();
      expect(source).toContain('id="base"');
      expect(source).toContain('id="overlay"');
      expect(source).toContain('var(--');
      const [width, height] = viewBoxSize(source ?? '');
      expect(width).toBeCloseTo(def.widthCm, 5);
      expect(height).toBeCloseTo(def.heightCm, 5);
    }
  });

  it('开关闭合素材与断开素材尺寸一致且同样分层', () => {
    expect(switchClosedSource).toContain('id="base"');
    expect(switchClosedSource).toContain('id="overlay"');
    expect(switchClosedSource).toContain('var(--');
    const open = viewBoxSize(switchSource);
    const closed = viewBoxSize(switchClosedSource);
    expect(closed).toEqual(open);
    expect(open).toEqual([ELECTRICITY_DEFS.switch?.widthCm, ELECTRICITY_DEFS.switch?.heightCm]);
  });

  it('结构化电学参数与规格文字一致', () => {
    const battery = ELECTRICITY_DEFS.battery;
    expect(battery?.circuit?.voltageV).toBe(1.5);
    expect(battery?.circuit?.resistanceOhm).toBe(0.2);
    expect(battery?.meta).toContain('1.5 V');

    const bulb = ELECTRICITY_DEFS.bulb;
    expect(bulb?.circuit?.ratedVoltageV).toBe(2.5);
    expect(bulb?.circuit?.ratedCurrentA).toBe(0.3);
    expect(bulb?.circuit?.resistanceOhm).toBeCloseTo(2.5 / 0.3, 6);
    expect(bulb?.meta).toContain('2.5 V');
    expect(bulb?.meta).toContain('0.3 A');

    const resistor = ELECTRICITY_DEFS.resistor;
    expect(resistor?.circuit?.resistanceOhm).toBe(10);
    expect(resistor?.meta).toContain('10 Ω');

    const ammeter = ELECTRICITY_DEFS.ammeter;
    expect(ammeter?.circuit?.range).toBe(0.6);
    expect(ammeter?.circuit?.resistanceOhm).toBeCloseTo(0.05, 6);
    expect(ammeter?.meta).toContain('0.6 A');

    const voltmeter = ELECTRICITY_DEFS.voltmeter;
    expect(voltmeter?.circuit?.range).toBe(3);
    expect(voltmeter?.circuit?.resistanceOhm ?? 0).toBeGreaterThanOrEqual(1000);
    expect(voltmeter?.meta).toContain('3 V');

    const wire = ELECTRICITY_DEFS.wire;
    expect(wire?.circuit?.resistanceOhm).toBe(0);
    expect(wire?.meta).toContain('理想导体');

    // 电表内阻远小于/大于用电器电阻，符合理想化的测量仪表
    expect(ammeter?.circuit?.resistanceOhm ?? 1).toBeLessThan(resistor?.circuit?.resistanceOhm ?? 0);
    expect(voltmeter?.circuit?.resistanceOhm ?? 0).toBeGreaterThan(resistor?.circuit?.resistanceOhm ?? 0);
  });

  it('每种电路元件都有左右两个接线柱，且位于物品包围盒内', () => {
    for (const id of ELECTRICITY_PALETTE) {
      const def = ELECTRICITY_DEFS[id];
      if (!def) continue;
      const terminals = getTerminals(def);
      expect(terminals).toHaveLength(2);
      expect(terminals.map((terminal) => terminal.id)).toEqual(['left', 'right']);
      const [left, right] = terminals;
      expect(left?.x ?? 0).toBeLessThan(0);
      expect(right?.x ?? 0).toBeGreaterThan(0);
      expect(left?.y).toBeCloseTo(right?.y ?? 0, 8);
      for (const terminal of terminals) {
        expect(Math.abs(terminal.x)).toBeLessThan(def.widthCm / 2);
        expect(Math.abs(terminal.y)).toBeLessThan(def.heightCm / 2);
      }
      const expectedSpan = def.circuit?.terminalSpanCm ?? def.widthCm - 1.2;
      expect((right?.x ?? 0) - (left?.x ?? 0)).toBeCloseTo(expectedSpan, 8);
      expect(left?.y ?? 0).toBeCloseTo(def.circuit?.terminalOffsetYCm ?? 0, 8);
    }
  });

  it('电池与电表接线柱标注极性：左负右正，其余无标注', () => {
    for (const id of ['battery', 'ammeter', 'voltmeter']) {
      const def = ELECTRICITY_DEFS[id];
      if (!def) continue;
      const [left, right] = getTerminals(def);
      expect(left?.label).toBe('−');
      expect(right?.label).toBe('+');
    }
    for (const id of ['switch', 'bulb', 'resistor', 'wire']) {
      const def = ELECTRICITY_DEFS[id];
      if (!def) continue;
      expect(getTerminals(def).map((terminal) => terminal.label)).toEqual(['', '']);
    }
    const glassRod = ITEM_DEFS['glass-rod'];
    expect(glassRod).toBeDefined();
    if (glassRod) expect(getTerminals(glassRod)).toEqual([]);
  });

  it('接线柱世界坐标随物品位置与旋转变化', () => {
    const bulb = ELECTRICITY_DEFS.bulb;
    expect(bulb).toBeDefined();
    if (!bulb) return;
    const [left, right] = getTerminals(bulb);
    expect(left && right).toBeTruthy();
    if (!left || !right) return;

    const upright = circuitItem('bulb', 10, 20);
    const leftWorld = terminalWorldPosition(upright, left);
    const rightWorld = terminalWorldPosition(upright, right);
    expect(leftWorld.x).toBeCloseTo(8, 8);
    expect(leftWorld.y).toBeCloseTo(22.5, 8);
    expect(rightWorld.x).toBeCloseTo(12, 8);
    expect(rightWorld.y).toBeCloseTo(22.5, 8);

    // 顺时针旋转 90° 后，右侧接线柱转到物品正下方
    const rotated = circuitItem('bulb', 10, 20, Math.PI / 2);
    const rotatedRight = terminalWorldPosition(rotated, right);
    expect(rotatedRight.x).toBeCloseTo(7.5, 8);
    expect(rotatedRight.y).toBeCloseTo(22, 8);
  });

  it('电路规格描述包含主要参数，非电路元件返回空列表', () => {
    const rows = (id: string): string[] => {
      const def = ELECTRICITY_DEFS[id];
      return def ? describeCircuitSpec(def).map((row) => `${row.label}:${row.value}`) : [];
    };
    expect(rows('battery')).toEqual(['电动势:1.5 V', '内阻:0.2 Ω']);
    expect(rows('switch')).toEqual(['触点:单刀单掷']);
    expect(rows('bulb')).toEqual(['额定电压:2.5 V', '额定电流:0.3 A', '灯丝电阻:8.33 Ω']);
    expect(rows('resistor')).toEqual(['阻值:10 Ω']);
    expect(rows('ammeter')).toEqual(['量程:0.6 A', '内阻:0.05 Ω']);
    expect(rows('voltmeter')).toEqual(['量程:3 V', '内阻:10 kΩ']);
    expect(rows('wire')).toEqual(['电阻:≈ 0 Ω']);
    const glassRod = ITEM_DEFS['glass-rod'];
    expect(glassRod).toBeDefined();
    if (glassRod) expect(describeCircuitSpec(glassRod)).toEqual([]);
  });

  it('主页模块清单中电学板块已开放并指向独立页面', () => {
    const electricity = MODULES.find((module) => module.id === 'electricity');
    expect(electricity).toBeDefined();
    expect(electricity?.status).toBe('available');
    expect(electricity?.page).toBe('electricity.html');
    expect(electricity?.icon).toBe('circuit');
  });
});
