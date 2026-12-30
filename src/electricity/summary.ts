/** 电路状态摘要：根据求解结果给出通路/断路/冲突状态、最大电流与电源输出功率（无 DOM）。 */

import type { CircuitSolution } from './circuit';

export type CircuitStatus = 'idle' | 'off' | 'on' | 'error';

export interface CircuitSummary {
  status: CircuitStatus;
  /** 状态标签：未接电源 / 断路 / 通路 / 电路冲突。 */
  label: string;
  /** 各支路电流绝对值的最大值（A）。 */
  maxCurrentA: number;
  /** 所有电源输出的净功率（W）；充电中的电池计入吸收。 */
  sourcePowerW: number;
  /** 给用户的简短提示或求解错误原因。 */
  hint: string;
}

const BATTERY_CURRENT_EPS = 1e-6;
const POWER_EPS = 1e-9;

export function summarizeCircuit(solution: CircuitSolution): CircuitSummary {
  if (!solution.ok) {
    return {
      status: 'error',
      label: '电路冲突',
      maxCurrentA: 0,
      sourcePowerW: 0,
      hint: solution.error ?? '电路无法求解，请检查电源连接。',
    };
  }

  let hasBattery = false;
  let maxCurrentA = 0;
  let sourcePowerW = 0;
  let batteryCurrentA = 0;
  for (const branch of solution.branches) {
    maxCurrentA = Math.max(maxCurrentA, Math.abs(branch.currentA));
    if (branch.kind === 'battery') {
      hasBattery = true;
      batteryCurrentA = Math.max(batteryCurrentA, Math.abs(branch.currentA));
      sourcePowerW -= branch.powerW;
    }
  }

  if (!hasBattery) {
    return {
      status: 'idle',
      label: '未接电源',
      maxCurrentA,
      sourcePowerW: 0,
      hint: '先放置电源（干电池或电池组），再用导线把各元件连成回路。',
    };
  }
  if (batteryCurrentA <= BATTERY_CURRENT_EPS) {
    return {
      status: 'off',
      label: '断路',
      maxCurrentA,
      sourcePowerW: 0,
      hint: '回路未闭合：检查导线是否接在接线柱上，或闭合开关。',
    };
  }
  return {
    status: 'on',
    label: '通路',
    maxCurrentA,
    sourcePowerW: Math.max(0, Math.abs(sourcePowerW) < POWER_EPS ? 0 : sourcePowerW),
    hint: '电流从电源正极流出，经外电路回到负极。',
  };
}
