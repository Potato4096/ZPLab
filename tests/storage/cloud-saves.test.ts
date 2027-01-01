import { describe, expect, it } from 'vitest';
import { groupPresetsByVolume, listCloudSaves } from '../../src/storage/cloud-saves';

describe('教材同步实验按册别分组', () => {
  it('电学分为初中九年级全一册 11 个与高中必修第三册 1 个，标题含学段、版本与册别', () => {
    const groups = groupPresetsByVolume(listCloudSaves('electricity'));
    expect(groups.map((group) => group.title)).toEqual(['初中 · 人教版 · 九年级全一册', '高中 · 人教版 · 必修第三册']);
    expect(groups.map((group) => group.presets.length)).toEqual([11, 1]);
    expect(groups[0]?.key).toBe('初中|人教版|九年级全一册');
    expect(groups[1]?.presets[0]?.id).toBe('electricity-emf-internal-resistance');
    // 分组内保持实验原有顺序
    expect(groups[0]?.presets.map((preset) => preset.id)).toEqual(listCloudSaves('electricity').slice(0, 11).map((preset) => preset.id));
  });

  it('力学按三册各分一组，无机化学按九年级上册与下册分为两组', () => {
    const mechanics = groupPresetsByVolume(listCloudSaves('mechanics'));
    expect(mechanics.map((group) => group.title)).toEqual([
      '初中 · 人教版 · 八年级上册',
      '高中 · 人教版 · 必修第一册',
      '高中 · 人教版 · 选择性必修第一册',
    ]);
    expect(mechanics.every((group) => group.presets.length === 1)).toBe(true);

    const inorganic = groupPresetsByVolume(listCloudSaves('inorganic'));
    expect(inorganic.map((group) => group.title)).toEqual([
      '初中 · 人教版 · 九年级上册',
      '初中 · 人教版 · 九年级下册',
    ]);
    expect(inorganic[0]?.presets.map((preset) => preset.id)).toEqual(['inorganic-measure-transfer']);
    expect(inorganic[1]?.presets.map((preset) => preset.id)).toEqual([
      'inorganic-neutralization',
      'inorganic-carbonate-acid',
      'inorganic-copper-hydroxide',
      'inorganic-barium-sulfate',
    ]);
  });

  it('空列表返回空分组，未知板块没有实验', () => {
    expect(groupPresetsByVolume([])).toEqual([]);
    expect(listCloudSaves('unknown')).toEqual([]);
    expect(groupPresetsByVolume(listCloudSaves('unknown'))).toEqual([]);
  });
});
