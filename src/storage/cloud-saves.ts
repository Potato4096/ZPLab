/**
 * 云存档目录：按课程准备的预设实验以只读云存档的形式提供。
 * 课程预设的场景数据在 course-presets.ts 中整理，这里统一登记为 CLOUD_SAVES；
 * 读取只需把场景应用到实验台；用户查看后可将其转存为本地存档。
 */

import { COURSE_PRESETS } from './course-presets';
import type { SavedScene } from './scene-snapshot';

export interface CloudSave {
  id: string;
  moduleId: string;
  title: string;
  description: string;
  /** 预设实验的场景快照（与本地存档同一格式，含 schemaVersion 校验）。 */
  scene: SavedScene;
}

/** 当前可用的云存档列表：电学、力学与无机化学的课程预设实验。 */
export const CLOUD_SAVES: readonly CloudSave[] = COURSE_PRESETS;

/** 读取某板块可用的云存档（只读）。 */
export function listCloudSaves(moduleId: string): CloudSave[] {
  return CLOUD_SAVES.filter((save) => save.moduleId === moduleId);
}
