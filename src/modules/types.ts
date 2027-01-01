/** 学科模块契约：每个板块是独立 HTML 页面，页面入口脚本静态引入本模块。 */

import type { CommandStack } from '../core/command';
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
  /** 挂载实验台；允许异步完成（如读取浏览器里的通用存档后再展示）。 */
  create(host: HTMLElement, context: LabModuleContext): LabModuleHandle | Promise<LabModuleHandle>;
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
  /** 该板块独立 HTML 页面在站点根目录下的文件名，如 `electricity.html`。 */
  page: string;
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
  /** 实验台命令栈；扩展内的参数调整等操作通过它入栈，以支持撤销与重做。 */
  commandStack: CommandStack;
}

export interface LabExtension {
  /** 每个固定时间步调用一次（暂停时也调用），dt 为秒。 */
  update(dt: number): void;
  /**
   * 是否存在需要逐帧重绘的动态内容（力学播放中、电学电流光点移动等）。
   * 实验台据此在空闲时跳过重绘；缺省视为不活跃。
   */
  isActive?(): boolean;
  destroy(): void;
}

export type LabExtensionFactory = (context: LabExtensionContext) => LabExtension;
