/** 学科模块契约：主页只加载清单，进入板块时再动态加载模块代码。 */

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
