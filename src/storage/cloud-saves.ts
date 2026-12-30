/**
 * 云存档目录：按课程准备的预设实验以只读云存档的形式提供。
 * 后续接入课程预设时，在 CLOUD_SAVES 中登记（或从远端拉取后填入同样结构），
 * 读取只需把场景应用到实验台；用户查看后可将其转存为本地存档。
 */

import type { SavedScene } from './scene-snapshot';

export interface CloudSave {
  id: string;
  moduleId: string;
  title: string;
  description: string;
  /** 预设实验的场景快照（与本地存档同一格式，含 schemaVersion 校验）。 */
  scene: SavedScene;
}

/** 当前可用的云存档列表；课程预设尚未加入时为空。 */
export const CLOUD_SAVES: readonly CloudSave[] = [];

/** 读取某板块可用的云存档（只读）。 */
export function listCloudSaves(moduleId: string): CloudSave[] {
  return CLOUD_SAVES.filter((save) => save.moduleId === moduleId);
}
