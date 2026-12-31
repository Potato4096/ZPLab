/**
 * 云存档目录：按人教版教材章节同步整理的实验以只读云存档的形式提供。
 * 场景数据在 course-presets.ts 中按教材顺序整理，这里统一登记为 CLOUD_SAVES；
 * 读取只需把场景应用到实验台；用户查看后可将其转存为本地存档。
 */

import { COURSE_PRESETS } from './course-presets';
import type { SavedScene } from './scene-snapshot';

/** 教材同步信息：标明实验对应的教材版本、学段、册别与章节，便于按教材进度查找实验。 */
export interface TextbookRef {
  /** 教材版本，如“人教版”。 */
  edition: string;
  /** 学段。 */
  stage: '初中' | '高中';
  /** 册别，如“九年级全一册”“必修第一册”。 */
  volume: string;
  /** 章，如“第十七章 欧姆定律”。 */
  chapter: string;
  /** 节或课题，如“第3节 电阻的测量”。 */
  section: string;
}

export interface CloudSave {
  id: string;
  moduleId: string;
  title: string;
  description: string;
  /** 教材同步信息（对应人教版教材的册别与章节）。 */
  textbook: TextbookRef;
  /** 预设实验的场景快照（与本地存档同一格式，含 schemaVersion 校验）。 */
  scene: SavedScene;
}

/** 当前可用的云存档列表：电学、力学与无机化学的教材同步实验。 */
export const CLOUD_SAVES: readonly CloudSave[] = COURSE_PRESETS;

/** 读取某板块可用的云存档（只读）。 */
export function listCloudSaves(moduleId: string): CloudSave[] {
  return CLOUD_SAVES.filter((save) => save.moduleId === moduleId);
}
