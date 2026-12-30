/** 学科模块契约：主页只加载清单，进入板块时再动态加载模块代码。 */

import type { Scene } from '../core/scene';
import type { ItemDef } from '../data/items';
import type { SceneRenderer } from '../render/renderer';

export type ModuleIcon = 'beaker' | 'mechanics' | 'circuit';
export type ModuleTone = 'chem' | 'phys';
export type ModuleStatus = 'available' | 'planned';

export interface LabModuleContext {
  onExit(): void;
}

export interface LabModuleHandle {
  destroy(): void;
}

export interface LabModule {
  /** 进入板块前调用，用于提前加载本模块所需素材。 */
  preload?(): Promise<void>;
  create(host: HTMLElement, context: LabModuleContext): LabModuleHandle;
}

export interface ModuleManifest {
  id: string;
  subject: string;
  tone: ModuleTone;
  title: string;
  tagline: string;
  description: string;
  icon: ModuleIcon;
  status: ModuleStatus;
  /** 仅在进入该板块时调用，用于按需加载模块分包。 */
  load?: () => Promise<LabModule>;
}

/** 模块扩展运行环境：提供场景、渲染器与稳定的界面挂载点。 */
export interface LabExtensionContext {
  /** 实验台根元素（.lab）。 */
  root: HTMLElement;
  scene: Scene;
  defs: Readonly<Record<string, ItemDef>>;
  renderer: SceneRenderer;
  /** 顶部工具栏里位于缩放与主题切换之间的扩展容器。 */
  toolbar: HTMLElement;
  /** 左侧属性栏底部的常驻扩展容器，不随选中物品信息重绘。 */
  propsExtra: HTMLElement;
}

export interface LabExtension {
  /** 每个固定时间步调用一次（暂停时也调用），dt 为秒。 */
  update(dt: number): void;
  destroy(): void;
}

export type LabExtensionFactory = (context: LabExtensionContext) => LabExtension;
