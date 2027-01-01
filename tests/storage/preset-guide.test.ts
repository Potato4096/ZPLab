import { describe, expect, it } from 'vitest';
import { listCloudSaves, type CloudSave } from '../../src/storage/cloud-saves';
import { moduleGuideSteps, presetGuideFor } from '../../src/storage/preset-guide';

function makePreset(overrides: Partial<CloudSave>): CloudSave {
  return {
    id: 'sample',
    moduleId: 'inorganic',
    title: '示例实验',
    description: '说明',
    textbook: { edition: '人教版', stage: '初中', volume: '九年级下册', chapter: '第十单元 酸和碱', section: '课题2 酸和碱的中和反应' },
    scene: { items: [] },
    ...overrides,
  };
}

describe('预设实验引导步骤', () => {
  it('每个教材同步实验都有 1–5 条非空引导，标题取预设标题', () => {
    for (const moduleId of ['electricity', 'mechanics', 'inorganic']) {
      const presets = listCloudSaves(moduleId);
      expect(presets.length, moduleId).toBeGreaterThan(0);
      for (const preset of presets) {
        const guide = presetGuideFor(preset);
        expect(guide.title, preset.id).toBe(preset.title);
        expect(guide.steps.length, preset.id).toBeGreaterThanOrEqual(1);
        expect(guide.steps.length, preset.id).toBeLessThanOrEqual(5);
        for (const step of guide.steps) {
          expect(step.trim().length, preset.id).toBeGreaterThan(4);
          expect(step, preset.id).not.toMatch(/\s{2,}/);
        }
      }
    }
  });

  it('化学预设使用各自的操作引导：依次提示观察初始溶液、倒入试剂与查看教学面板', () => {
    const neutral = presetGuideFor(listCloudSaves('inorganic').find((preset) => preset.id === 'inorganic-neutralization')!);
    expect(neutral.steps).toHaveLength(3);
    expect(neutral.steps[0]).toContain('40 mL');
    expect(neutral.steps[1]).toContain('松手吸附');
    expect(neutral.steps[2]).toContain('教学面板');

    const copper = presetGuideFor(listCloudSaves('inorganic').find((preset) => preset.id === 'inorganic-copper-hydroxide')!);
    expect(copper.steps[0]).toContain('硫酸铜');
    expect(copper.steps[2]).toContain('沉淀');

    const carbonate = presetGuideFor(listCloudSaves('inorganic').find((preset) => preset.id === 'inorganic-carbonate-acid')!);
    expect(carbonate.steps[2]).toContain('二氧化碳');

    const barium = presetGuideFor(listCloudSaves('inorganic').find((preset) => preset.id === 'inorganic-barium-sulfate')!);
    expect(barium.steps[1]).toContain('氯化钡');

    const transfer = presetGuideFor(listCloudSaves('inorganic').find((preset) => preset.id === 'inorganic-measure-transfer')!);
    expect(transfer.steps).toHaveLength(3);
    expect(transfer.steps[2]).toContain('倒入烧杯');
  });

  it('没有自定义引导时按板块回退：电学、力学使用板块通用步骤', () => {
    const electricity = makePreset({ moduleId: 'electricity', title: '串联电路' });
    const guide = presetGuideFor(electricity);
    expect(guide.title).toBe('串联电路');
    expect(guide.steps).toEqual(moduleGuideSteps('electricity'));
    expect(guide.steps.join('')).toContain('开关');

    const mechanics = makePreset({ moduleId: 'mechanics' });
    expect(presetGuideFor(mechanics).steps).toEqual(moduleGuideSteps('mechanics'));
    expect(moduleGuideSteps('mechanics').join('')).toContain('空格');
  });

  it('自定义引导全为空白时回退到板块引导；未知板块使用默认步骤', () => {
    const blank = makePreset({ moduleId: 'inorganic', guide: ['  ', '\n'] });
    expect(presetGuideFor(blank).steps).toEqual(moduleGuideSteps('inorganic'));

    expect(moduleGuideSteps('unknown')).toHaveLength(1);
    expect(presetGuideFor(makePreset({ moduleId: 'unknown' })).steps).toHaveLength(1);
  });

  it('自定义引导去除首尾空白并忽略空行，保留原有顺序', () => {
    const guide = presetGuideFor(makePreset({ guide: ['  先这样  ', '', '  再那样 '] }));
    expect(guide.steps).toEqual(['先这样', '再那样']);
  });
});
