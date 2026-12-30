/** 电学元件类型与规格（纯类型，供物品定义、场景状态与求解器共享）。 */

import type { Vec2 } from '../core/math';

export type CircuitElementKind =
  | 'battery'
  | 'switch'
  | 'bulb'
  | 'resistor'
  | 'ammeter'
  | 'voltmeter'
  | 'wire';

export interface CircuitSpec {
  kind: CircuitElementKind;
  /** 电源电动势（V）。 */
  voltageV?: number;
  /** 电源内阻、用电器电阻或电表内阻（Ω）；理想导线为 0。 */
  resistanceOhm?: number;
  /** 用电器额定电压（V）。 */
  ratedVoltageV?: number;
  /** 用电器额定电流（A）。 */
  ratedCurrentA?: number;
  /** 电表量程（电流表为 A，电压表为 V）。 */
  range?: number;
  /** 两端接线柱中心的水平间距（cm），缺省取 widthCm - 1.2。 */
  terminalSpanCm?: number;
  /** 接线柱中心相对物品中心的纵向偏移（cm，向下为正），缺省 0。 */
  terminalOffsetYCm?: number;
}

export type TerminalId = 'left' | 'right';

/** 指向某个元件接线柱的引用（导线端点、接线手势与高亮目标共用）。 */
export interface TerminalRef {
  itemId: string;
  terminal: TerminalId;
}

/** 拖拽接线时的预览导线数据（世界坐标，cm）。 */
export interface WireDraft {
  from: TerminalRef;
  /** 起拖后指针经过的轨迹采样点（世界坐标 cm，按先后顺序，不含起点）。 */
  trail: Vec2[];
  pointer: Vec2;
  target: TerminalRef | null;
}

export interface Terminal {
  id: TerminalId;
  /** 接线柱相对物品中心的局部坐标（cm）。 */
  x: number;
  y: number;
  /** 接线柱标注：电源与电表标极性“+”“−”，其余为空串。 */
  label: string;
}
