/** 电学模块专属物品定义：干电池、开关、小灯泡、定值电阻、电流表、电压表与导线。 */

import type { ItemDef } from '../../data/items';

export const ELECTRICITY_DEFS: Readonly<Record<string, ItemDef>> = {
  battery: {
    id: 'battery',
    name: '干电池',
    category: 'circuit',
    categoryLabel: '电路元件',
    description:
      '一节 1.5 V 干电池，右端为正极、左端为负极。多节电池首尾相接可以串联提高总电压，内阻 0.2 Ω。',
    shape: 'battery',
    widthCm: 8,
    heightCm: 3.2,
    meta: '1.5 V · 内阻 0.2 Ω',
    circuit: { kind: 'battery', voltageV: 1.5, resistanceOhm: 0.2, terminalSpanCm: 6.8 },
  },
  switch: {
    id: 'switch',
    name: '开关',
    category: 'circuit',
    categoryLabel: '电路元件',
    description: '单刀单掷开关，初始处于断开状态；接入电路后切换通断即可控制电流。',
    shape: 'switch',
    widthCm: 8,
    heightCm: 3.4,
    meta: '单刀单掷 · 断开',
    circuit: { kind: 'switch', terminalSpanCm: 6.8, terminalOffsetYCm: 0.2 },
  },
  bulb: {
    id: 'bulb',
    name: '小灯泡',
    category: 'circuit',
    categoryLabel: '电路元件',
    description:
      '额定电压 2.5 V、额定电流 0.3 A 的小灯泡，灯丝电阻约 8.3 Ω；实际功率越接近额定功率越亮。',
    shape: 'bulb',
    widthCm: 5.2,
    heightCm: 7.4,
    meta: '2.5 V · 0.3 A',
    circuit: {
      kind: 'bulb',
      ratedVoltageV: 2.5,
      ratedCurrentA: 0.3,
      resistanceOhm: 2.5 / 0.3,
      terminalSpanCm: 4,
      terminalOffsetYCm: 2.5,
    },
  },
  resistor: {
    id: 'resistor',
    name: '定值电阻',
    category: 'circuit',
    categoryLabel: '电路元件',
    description:
      '10 Ω、2 W 定值电阻，色环为棕、黑、黑、金（±5%），用于限流、分压与探究电流与电压、电阻的关系。',
    shape: 'resistor',
    widthCm: 7.2,
    heightCm: 2.8,
    meta: '10 Ω · 2 W',
    circuit: { kind: 'resistor', resistanceOhm: 10, terminalSpanCm: 6 },
  },
  ammeter: {
    id: 'ammeter',
    name: '电流表',
    category: 'circuit',
    categoryLabel: '电路元件',
    description:
      '量程 0.6 A 的直流电流表，内阻很小，必须串联在被测电路中；电流从“+”接线柱流入、从“−”接线柱流出。',
    shape: 'ammeter',
    widthCm: 6,
    heightCm: 6.4,
    meta: '量程 0.6 A',
    circuit: { kind: 'ammeter', range: 0.6, resistanceOhm: 0.05, terminalSpanCm: 4, terminalOffsetYCm: 2.65 },
  },
  voltmeter: {
    id: 'voltmeter',
    name: '电压表',
    category: 'circuit',
    categoryLabel: '电路元件',
    description:
      '量程 3 V 的直流电压表，内阻很大，与被测用电器并联；电流从“+”接线柱流入、从“−”接线柱流出。',
    shape: 'voltmeter',
    widthCm: 6,
    heightCm: 6.4,
    meta: '量程 3 V',
    circuit: { kind: 'voltmeter', range: 3, resistanceOhm: 10000, terminalSpanCm: 4, terminalOffsetYCm: 2.65 },
  },
  wire: {
    id: 'wire',
    name: '导线',
    category: 'circuit',
    categoryLabel: '电路元件',
    description: '两端带接线夹的理想导线，电阻忽略不计，用于把各元件的接线柱连接成闭合电路。',
    shape: 'wire',
    widthCm: 12,
    heightCm: 1.4,
    meta: '理想导体',
    circuit: { kind: 'wire', resistanceOhm: 0, terminalSpanCm: 10.9 },
  },
};

/** 电学道具栏的展示顺序。 */
export const ELECTRICITY_PALETTE: readonly string[] = [
  'battery',
  'switch',
  'bulb',
  'resistor',
  'ammeter',
  'voltmeter',
  'wire',
];

export function getElectricityItemDef(defId: string): ItemDef | undefined {
  return ELECTRICITY_DEFS[defId];
}
