/** 板块清单：主页据此渲染入口卡片，构建配置据此收集各板块独立 HTML 页面。只放轻量元信息，不引入模块代码。 */

import type { ModuleManifest } from '../modules/types';

export type { ModuleManifest };

export const MODULES: readonly ModuleManifest[] = [
  {
    id: 'inorganic',
    subject: '化学',
    tone: 'chem',
    title: '无机化学',
    tagline: '溶液 · 反应 · 加热',
    description: '自由取用烧杯、锥形瓶与试管，配制溶液、混合倾倒，观察由热力学与动力学实时计算出的反应。',
    icon: 'beaker',
    status: 'available',
    page: 'inorganic.html',
  },
  {
    id: 'mechanics',
    subject: '物理',
    tone: 'phys',
    title: '力学',
    tagline: '斜面 · 弹簧 · 碰撞',
    description: '在实验台上摆放斜面、弹簧与滑块，观察受力、运动与能量如何按牛顿定律演化。',
    icon: 'mechanics',
    status: 'available',
    page: 'mechanics.html',
  },
  {
    id: 'electricity',
    subject: '物理',
    tone: 'phys',
    title: '电学',
    tagline: '电路 · 电流 · 电压',
    description: '用导线连接电池、开关与灯泡，电路由节点法求解器实时求解，看到真实的电流与电压分布。',
    icon: 'circuit',
    status: 'available',
    page: 'electricity.html',
  },
];

export function findModule(id: string): ModuleManifest | undefined {
  return MODULES.find((module) => module.id === id);
}
