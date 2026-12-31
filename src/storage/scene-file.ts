/**
 * 模板文件：把当前实验台导出为可分享的 JSON 模板文件，或从模板文件导入到本板块。
 * 文件只在本机读写，不经过任何服务器；结构带 format 与 schemaVersion，便于日后兼容旧模板。
 * 模板内嵌的 scene 复用统一的 SavedScene 格式（校验规则与本地 / 云存档一致）。
 */

import { findModule } from '../data/modules';
import { cloneSavedScene, parseSavedScene, type SavedScene } from './scene-snapshot';

/** 模板文件标记：导入时据此区分 ZPLab 模板文件与任意 JSON。 */
export const TEMPLATE_FILE_FORMAT = 'zplab-template';

/** 模板文件结构版本；字段发生不兼容变化时递增，并在解析时迁移旧版本。 */
export const TEMPLATE_SCHEMA_VERSION = 1;

/** 模板文件扩展名。 */
export const TEMPLATE_FILE_EXTENSION = '.zplab.json';

/** 单个模板文件的大小上限（字节），超出时拒绝导出与导入。 */
export const TEMPLATE_FILE_MAX_BYTES = 512 * 1024;

/** 模板标题最大长度，与本地存档名称保持一致。 */
export const TEMPLATE_TITLE_MAX_LENGTH = 40;

/** 未填写名称时的默认模板标题。 */
export const DEFAULT_TEMPLATE_TITLE = '实验模板';

export interface TemplateFile {
  format: typeof TEMPLATE_FILE_FORMAT;
  schemaVersion: number;
  /** 模板所属板块；导入时要求与当前板块一致，避免物品全部被跳过。 */
  moduleId: string;
  title: string;
  /** 导出时间（ISO 8601）。 */
  exportedAt: string;
  scene: SavedScene;
}

export type TemplateParseResult =
  | { ok: true; template: TemplateFile }
  | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 规范化模板标题：去首尾空白、折叠连续空白并截断到上限；为空时使用兜底标题。 */
export function normalizeTemplateTitle(raw: string, fallback = DEFAULT_TEMPLATE_TITLE): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, TEMPLATE_TITLE_MAX_LENGTH);
  return cleaned.length > 0 ? cleaned : fallback;
}

/** 构造一份模板文件数据；场景会深拷贝并剔除求解器写回的动态读数。 */
export function createTemplateFile(
  moduleId: string,
  title: string,
  scene: SavedScene,
  now: number | Date = Date.now(),
): TemplateFile {
  const exportedAt = now instanceof Date ? now : new Date(now);
  return {
    format: TEMPLATE_FILE_FORMAT,
    schemaVersion: TEMPLATE_SCHEMA_VERSION,
    moduleId,
    title: normalizeTemplateTitle(title),
    exportedAt: exportedAt.toISOString(),
    scene: cloneSavedScene(scene),
  };
}

/** 序列化为便于阅读和版本管理的缩进 JSON 文本。 */
export function serializeTemplateFile(template: TemplateFile): string {
  const normalized: TemplateFile = {
    format: TEMPLATE_FILE_FORMAT,
    schemaVersion: template.schemaVersion,
    moduleId: template.moduleId,
    title: normalizeTemplateTitle(template.title),
    exportedAt: template.exportedAt,
    scene: cloneSavedScene(template.scene),
  };
  return `${JSON.stringify(normalized, null, 2)}\n`;
}

/** 解析并校验模板文件文本；失败时返回中文错误说明，不抛出异常。 */
export function parseTemplateFile(input: string): TemplateParseResult {
  if (typeof input !== 'string' || input.trim().length === 0) {
    return { ok: false, error: '模板文件是空的' };
  }
  if (input.length > TEMPLATE_FILE_MAX_BYTES) {
    return { ok: false, error: `模板文件过大（超过 ${Math.round(TEMPLATE_FILE_MAX_BYTES / 1024)} KB），无法导入` };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(input);
  } catch {
    return { ok: false, error: '不是有效的 JSON 文件，无法读取模板' };
  }
  if (!isRecord(raw)) return { ok: false, error: '模板文件格式不正确' };
  if (raw.format !== TEMPLATE_FILE_FORMAT) {
    return { ok: false, error: '这不是 ZPLab 模板文件（缺少 zplab-template 标记）' };
  }
  const version = raw.schemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return { ok: false, error: '模板文件缺少有效的版本号' };
  }
  if (version > TEMPLATE_SCHEMA_VERSION) {
    return {
      ok: false,
      error: `模板文件版本为 v${version}，当前页面仅支持 v${TEMPLATE_SCHEMA_VERSION}，请更新后再导入`,
    };
  }
  if (typeof raw.moduleId !== 'string' || raw.moduleId.trim().length === 0) {
    return { ok: false, error: '模板文件缺少所属板块信息' };
  }
  const scene = parseSavedScene(raw.scene);
  if (!scene) return { ok: false, error: '模板中的实验数据已损坏，无法导入' };
  if (scene.items.length === 0) return { ok: false, error: '模板中没有可导入的物品' };
  const title = typeof raw.title === 'string' ? normalizeTemplateTitle(raw.title) : DEFAULT_TEMPLATE_TITLE;
  const exportedAt = typeof raw.exportedAt === 'string' ? raw.exportedAt : '';
  return {
    ok: true,
    template: {
      format: TEMPLATE_FILE_FORMAT,
      schemaVersion: version,
      moduleId: raw.moduleId.trim(),
      title,
      exportedAt,
      scene,
    },
  };
}

/** 校验模板是否属于当前板块；属于时返回 null，否则返回可直接展示给用户的提示。 */
export function checkTemplateModule(template: TemplateFile, moduleId: string): string | null {
  if (template.moduleId === moduleId) return null;
  const source = findModule(template.moduleId)?.title ?? template.moduleId;
  const target = findModule(moduleId)?.title ?? moduleId;
  return `该模板属于「${source}」板块，当前是「${target}」板块，请在对应板块中导入`;
}

/** 生成下载文件名：`ZPLab-<板块>-<标题>.zplab.json`，并替换文件系统不允许的字符。 */
export function buildTemplateFileName(moduleId: string, title: string): string {
  const moduleTitle = findModule(moduleId)?.title ?? moduleId;
  const safeTitle =
    normalizeTemplateTitle(title)
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-')
      .replace(/^[.\s-]+|[.\s]+$/g, '') || DEFAULT_TEMPLATE_TITLE;
  return `ZPLab-${moduleTitle}-${safeTitle}${TEMPLATE_FILE_EXTENSION}`;
}
