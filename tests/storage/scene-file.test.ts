import { Scene, createContainerState } from '../../src/core/scene';
import { ITEM_DEFS } from '../../src/data/items';
import { ELECTRICITY_DEFS } from '../../src/modules/electricity/items';
import {
  DEFAULT_TEMPLATE_TITLE,
  TEMPLATE_FILE_EXTENSION,
  TEMPLATE_FILE_FORMAT,
  TEMPLATE_FILE_MAX_BYTES,
  TEMPLATE_SCHEMA_VERSION,
  TEMPLATE_TITLE_MAX_LENGTH,
  buildTemplateFileName,
  checkTemplateModule,
  createTemplateFile,
  normalizeTemplateTitle,
  parseTemplateFile,
  serializeTemplateFile,
  type TemplateFile,
} from '../../src/storage/scene-file';
import { restoreScene, serializeScene, type SavedScene } from '../../src/storage/scene-snapshot';

function sampleScene(): SavedScene {
  const scene = new Scene();
  scene.addItem({
    id: 'beaker-1',
    defId: 'beaker',
    x: -10,
    y: 3,
    rotation: 0.2,
    z: 1,
    state: {
      kind: 'container',
      container: createContainerState({
        capacityMl: 500,
        volumeMl: 420,
        tempK: 305.5,
        sealed: true,
        contents: [
          { substanceId: 'water', moles: 5, phase: 'liquid' },
          { substanceId: 'salt', moles: 0.2, phase: 'solid' },
        ],
      }),
    },
  });
  // 直接放入带求解器动态读数的电路状态，验证导出时会被剔除
  scene.addItem({
    id: 'battery-1',
    defId: 'battery',
    x: -4,
    y: -3,
    rotation: 0,
    z: 2,
    state: {
      kind: 'circuit',
      circuit: {
        closed: true,
        params: { voltageV: 4.5, resistanceOhm: 0.6 },
        voltageV: 3.1,
        currentA: 0.42,
        powerW: 1.3,
        brightness: 0.8,
        reading: 0.42,
        overRange: true,
        mechanicalPowerW: 0.2,
        speed: 0.9,
      },
    },
  });
  scene.addItem({
    id: 'wire-1',
    defId: 'wire',
    x: 0,
    y: 0,
    rotation: 0,
    z: 0,
    state: {
      kind: 'circuit',
      circuit: {
        lengthCm: 6,
        left: { itemId: 'battery-1', terminal: 'right' },
        right: { itemId: 'beaker-1', terminal: 'left' },
        waypoints: [
          { x: 1, y: 2 },
          { x: 2, y: -1.5 },
        ],
      },
    },
  });
  return serializeScene(scene, { centerX: 2, centerY: -3, zoom: 12 });
}

describe('模板文件导出与导入', () => {
  it('createTemplateFile 生成带 format 与 schemaVersion 的文件头，标题规范化并深拷贝场景', () => {
    const scene = sampleScene();
    const template = createTemplateFile('electricity', '  欧姆   定律  ', scene, Date.UTC(2026, 11, 31, 4, 0, 0));
    expect(template.format).toBe(TEMPLATE_FILE_FORMAT);
    expect(template.schemaVersion).toBe(TEMPLATE_SCHEMA_VERSION);
    expect(template.moduleId).toBe('electricity');
    expect(template.title).toBe('欧姆 定律');
    expect(template.exportedAt).toBe('2026-12-31T04:00:00.000Z');
    expect(template.scene).toEqual(scene);
    expect(template.scene).not.toBe(scene);
    // 修改原快照不会影响模板文件
    const originalBeaker = scene.items.find((item) => item.id === 'beaker-1');
    const savedBeaker = template.scene.items.find((item) => item.id === 'beaker-1');
    expect(originalBeaker?.x).toBe(-10);
    if (originalBeaker) originalBeaker.x = 999;
    expect(savedBeaker?.x).toBe(-10);
  });

  it('serializeTemplateFile 与 parseTemplateFile 往返保留容器内容物、电路参数与导线连接', () => {
    const scene = sampleScene();
    const template = createTemplateFile('electricity', '欧姆定律验证', scene, 0);
    const text = serializeTemplateFile(template);
    const parsed = parseTemplateFile(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.template.moduleId).toBe('electricity');
    expect(parsed.template.title).toBe('欧姆定律验证');
    expect(parsed.template.exportedAt).toBe('1970-01-01T00:00:00.000Z');
    expect(parsed.template.scene).toEqual(template.scene);

    const beaker = parsed.template.scene.items.find((item) => item.id === 'beaker-1');
    const battery = parsed.template.scene.items.find((item) => item.id === 'battery-1');
    const wire = parsed.template.scene.items.find((item) => item.id === 'wire-1');
    expect(beaker?.state.kind).toBe('container');
    if (beaker?.state.kind === 'container') {
      const original = scene.items.find((item) => item.id === 'beaker-1');
      expect(beaker.state.container.volumeMl).toBe(420);
      expect(beaker.state.container.tempK).toBe(305.5);
      expect(beaker.state.container.sealed).toBe(true);
      expect(beaker.state.container.contents).toEqual(original?.state.kind === 'container' ? original.state.container.contents : []);
    }
    expect(battery?.state.kind).toBe('circuit');
    if (battery?.state.kind === 'circuit') {
      expect(battery.state.circuit.closed).toBe(true);
      expect(battery.state.circuit.params).toEqual({ voltageV: 4.5, resistanceOhm: 0.6 });
    }
    expect(wire?.state.kind).toBe('circuit');
    if (wire?.state.kind === 'circuit') {
      expect(wire.state.circuit.left).toEqual({ itemId: 'battery-1', terminal: 'right' });
      expect(wire.state.circuit.right).toEqual({ itemId: 'beaker-1', terminal: 'left' });
      expect(wire.state.circuit.waypoints).toEqual([
        { x: 1, y: 2 },
        { x: 2, y: -1.5 },
      ]);
    }
  });

  it('导出的文件不包含求解器写回的动态读数', () => {
    const text = serializeTemplateFile(createTemplateFile('electricity', '读数', sampleScene(), 0));
    for (const runtimeKey of ['voltageV', 'currentA', 'powerW', 'brightness', 'reading', 'overRange', 'mechanicalPowerW', 'speed']) {
      // params 里的 voltageV 属于用户参数，只检查动态读数不落盘
      if (runtimeKey === 'voltageV') continue;
      expect(text).not.toContain(`"${runtimeKey}"`);
    }
    expect(text).not.toContain('"reading"');
  });

  it('模板标题规范化：去空白、折叠空格、截断到上限，空标题回退默认值', () => {
    expect(normalizeTemplateTitle('   a   b  ')).toBe('a b');
    expect(normalizeTemplateTitle('   ')).toBe(DEFAULT_TEMPLATE_TITLE);
    expect(normalizeTemplateTitle('长'.repeat(TEMPLATE_TITLE_MAX_LENGTH + 10))).toHaveLength(TEMPLATE_TITLE_MAX_LENGTH);
    expect(normalizeTemplateTitle('', '导入的模板')).toBe('导入的模板');
  });

  it('parseTemplateFile 容忍缺失标题与导出时间，标题回退默认值', () => {
    const template = createTemplateFile('mechanics', '斜面实验', sampleScene(), 0);
    const raw = JSON.parse(serializeTemplateFile(template)) as Record<string, unknown>;
    delete raw.title;
    delete raw.exportedAt;
    const parsed = parseTemplateFile(JSON.stringify(raw));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.template.title).toBe(DEFAULT_TEMPLATE_TITLE);
    expect(parsed.template.exportedAt).toBe('');
  });

  it('parseTemplateFile 丢弃损坏的单条物品，只要仍有有效物品即可导入', () => {
    const template = createTemplateFile('electricity', '部分损坏', sampleScene(), 0);
    const raw = JSON.parse(serializeTemplateFile(template)) as { scene: { items: unknown[] } };
    raw.scene.items.push({ id: 'broken', defId: 'battery', x: 'oops', y: 0, state: { kind: 'circuit' } });
    const parsed = parseTemplateFile(JSON.stringify(raw));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.template.scene.items).toHaveLength(3);
  });

  it('parseTemplateFile 对空内容、非法 JSON、格式不符、缺版本或未来版本给出明确错误', () => {
    const base = JSON.parse(serializeTemplateFile(createTemplateFile('electricity', 't', sampleScene(), 0))) as Record<string, unknown>;
    const expectError = (input: string, fragment: string): void => {
      const result = parseTemplateFile(input);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toContain(fragment);
    };

    expectError('   ', '空的');
    expectError('{not json', 'JSON');
    expectError('[]', '格式不正确');
    expectError(JSON.stringify({ ...base, format: 'other' }), '不是 ZPLab 模板文件');
    expectError(JSON.stringify({ ...base, schemaVersion: undefined }), '版本号');
    expectError(JSON.stringify({ ...base, schemaVersion: 0 }), '版本号');
    expectError(JSON.stringify({ ...base, schemaVersion: 1.5 }), '版本号');
    expectError(JSON.stringify({ ...base, schemaVersion: 2 }), 'v2');
    expectError(JSON.stringify({ ...base, moduleId: '' }), '板块');
    expectError(JSON.stringify({ ...base, scene: null }), '损坏');
    expectError(JSON.stringify({ ...base, scene: { items: 'nope' } }), '损坏');
    expectError(JSON.stringify({ ...base, scene: { items: [] } }), '没有可导入的物品');
    expectError(JSON.stringify({ ...base, scene: { items: [{ id: '', defId: '' }] } }), '没有可导入的物品');
  });

  it('超过大小上限的模板文件在解析前被拒绝', () => {
    const oversized = `{${' '.repeat(TEMPLATE_FILE_MAX_BYTES)}}`;
    const result = parseTemplateFile(oversized);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('过大');
  });

  it('checkTemplateModule 允许同板块导入，跨板块时提示对应板块名称', () => {
    const template: TemplateFile = createTemplateFile('electricity', '电路', sampleScene(), 0);
    expect(checkTemplateModule(template, 'electricity')).toBeNull();
    const mismatch = checkTemplateModule(template, 'inorganic');
    expect(mismatch).toContain('电学');
    expect(mismatch).toContain('无机化学');
    const unknown = checkTemplateModule({ ...template, moduleId: 'optics' }, 'mechanics');
    expect(unknown).toContain('optics');
    expect(unknown).toContain('力学');
  });

  it('buildTemplateFileName 生成可读文件名并替换非法字符', () => {
    expect(buildTemplateFileName('electricity', '欧姆定律验证')).toBe(`ZPLab-电学-欧姆定律验证${TEMPLATE_FILE_EXTENSION}`);
    expect(TEMPLATE_FILE_EXTENSION).toBe('.zplab.json');
    expect(buildTemplateFileName('inorganic', 'a/b:c*?"<>|d')).toBe(`ZPLab-无机化学-a-b-c-d${TEMPLATE_FILE_EXTENSION}`);
    expect(buildTemplateFileName('mechanics', '   ')).toBe(`ZPLab-力学-${DEFAULT_TEMPLATE_TITLE}${TEMPLATE_FILE_EXTENSION}`);
    expect(buildTemplateFileName('mechanics', '...')).toBe(`ZPLab-力学-${DEFAULT_TEMPLATE_TITLE}${TEMPLATE_FILE_EXTENSION}`);
    expect(buildTemplateFileName('optics', '小孔成像')).toBe(`ZPLab-optics-小孔成像${TEMPLATE_FILE_EXTENSION}`);
  });

  it('电学模板导入后可按物品定义还原为实验台场景', () => {
    const parsed = parseTemplateFile(serializeTemplateFile(createTemplateFile('electricity', '还原', sampleScene(), 0)));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const defs = { ...ITEM_DEFS, ...ELECTRICITY_DEFS };
    const target = new Scene();
    const result = restoreScene(target, parsed.template.scene, defs);
    expect(result).toEqual({ added: 3, skipped: 0 });
    const battery = target.listItems().find((item) => item.id === 'battery-1');
    expect(battery?.state.kind === 'circuit' ? battery.state.circuit.params : null).toEqual({
      voltageV: 4.5,
      resistanceOhm: 0.6,
    });
  });
});
