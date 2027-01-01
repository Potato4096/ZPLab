/**
 * 预设实验的引导步骤：优先使用预设自带的 `guide`，没有时按板块给出通用的操作引导。
 * 引导只提示操作顺序，不限制任何操作，可由用户随时跳过。
 */

import type { CloudSave } from './cloud-saves';

export interface PresetGuide {
  /** 引导卡片标题（取预设标题）。 */
  title: string;
  /** 引导步骤，至少 1 条。 */
  steps: readonly string[];
}

const MODULE_GUIDES: Readonly<Record<string, readonly string[]>> = {
  electricity: [
    '认识电路里的电池、开关、灯泡、电表与导线，想一想电流会怎样流过各个元件。',
    '点击开关切换通断，观察灯泡亮度与电表的示数变化。',
    '调节滑动变阻器滑片或换接电阻，再比较灯泡亮度与电表示数。',
    '也可以拖动元件、按住导线改接电路，或点选元件后在左侧查看与修改参数。',
  ],
  mechanics: [
    '拖动器材调整位置，观察左侧属性栏里的读数与受力明细。',
    '按空格（或播放按钮）开始模拟，再按一次暂停。',
    '点重置回到初始状态，改变钩码位置或器材参数再试一次。',
  ],
  inorganic: [
    '从右侧道具栏添加器材，或把预置的试剂瓶拖到容器上松手吸附。',
    '选中盛液容器，向右上方拖动右侧的水滴图标，把液体倒入目标容器。',
    '观察颜色、沉淀、气泡与温度变化，在左侧「教学面板」查看反应方程式与 Q / K。',
  ],
};

const DEFAULT_GUIDE: readonly string[] = ['按实验台上的提示操作器材，观察现象与数据变化。'];

function cleanSteps(steps: readonly string[] | undefined): string[] {
  if (!steps) return [];
  const result: string[] = [];
  for (const step of steps) {
    const text = step.trim();
    if (text.length > 0) result.push(text);
  }
  return result;
}

/** 解析预设实验的引导步骤：自定义步骤优先，为空时回退到板块通用引导。 */
export function presetGuideFor(preset: CloudSave): PresetGuide {
  const custom = cleanSteps(preset.guide);
  const steps = custom.length > 0 ? custom : cleanSteps(MODULE_GUIDES[preset.moduleId]) ?? [];
  return {
    title: preset.title,
    steps: steps.length > 0 ? steps : DEFAULT_GUIDE,
  };
}

/** 板块通用引导步骤（没有预设时也可用于展示帮助）。 */
export function moduleGuideSteps(moduleId: string): readonly string[] {
  return MODULE_GUIDES[moduleId] ?? DEFAULT_GUIDE;
}
