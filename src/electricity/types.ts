/** 电学元件类型与规格（纯类型，供物品定义、场景状态与求解器共享）。 */

import type { Vec2 } from '../core/math';

export type CircuitElementKind =
  | 'battery'
  | 'switch'
  | 'bulb'
  | 'led'
  | 'motor'
  | 'resistor'
  | 'rheostat'
  | 'resistance-box'
  | 'ammeter'
  | 'voltmeter'
  | 'wire';

export interface CircuitSpec {
  kind: CircuitElementKind;
  /** 电源电动势（V）。 */
  voltageV?: number;
  /** 电源内阻、用电器电阻或电表内阻（Ω）；理想导线为 0。 */
  resistanceOhm?: number;
  /** 用电器额定电压（V）或电动机额定电压（V）。 */
  ratedVoltageV?: number;
  /** 用电器额定电流（A）或电表/发光二极管参考电流（A）。 */
  ratedCurrentA?: number;
  /** 电表量程（电流表为 A，电压表为 V）。 */
  range?: number;
  /** 两端接线柱中心的水平间距（cm），缺省取 widthCm - 1.2。 */
  terminalSpanCm?: number;
  /** 接线柱中心相对物品中心的纵向偏移（cm，向下为正），缺省 0。 */
  terminalOffsetYCm?: number;
  /** 可调电阻的阻值范围（Ω）；缺省视为固定电阻。 */
  minResistanceOhm?: number;
  maxResistanceOhm?: number;
  /** 电动机线圈电阻（Ω），用于计算机械功率与发热损耗。 */
  coilResistanceOhm?: number;
  /** 发光二极管肖克利模型：反向饱和电流（A）、发射系数与串联电阻（Ω）。 */
  saturationCurrentA?: number;
  emissionCoefficient?: number;
  seriesResistanceOhm?: number;
}

/**
 * 单个物品覆盖默认规格的自定义参数（保存在物品状态里，随存档持久化）。
 * 只保存用户修改过的项，缺省字段回退到物品定义中的规格。
 */
export interface CircuitParams {
  /** 电源电动势（V）。 */
  voltageV?: number;
  /** 电源内阻、定值电阻阻值（Ω）或可调电阻当前接入阻值（Ω）。 */
  resistanceOhm?: number;
  /** 小灯泡额定电压（V）。 */
  ratedVoltageV?: number;
  /** 小灯泡额定功率（W）。 */
  ratedPowerW?: number;
  /** 电表量程（电流表 A，电压表 V）。 */
  range?: number;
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
