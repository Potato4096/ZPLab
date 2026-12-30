import { applyCircuitParams } from '../../src/electricity/params';
import { ELECTRICITY_DEFS } from '../../src/modules/electricity/items';
import {
  applyPresetToParams,
  formatParamValue,
  getCircuitParamModel,
  isPresetActive,
  readCircuitParamField,
  withParamFieldValue,
  type CircuitParamModel,
} from '../../src/modules/electricity/presets';

function defOf(id: string) {
  const def = ELECTRICITY_DEFS[id];
  if (!def) throw new Error(`缺少元件定义：${id}`);
  return def;
}

describe('电学元件参数编辑模型', () => {
  it('可为电池、灯泡、电阻与电表配置预设和字段；其余元件返回 null', () => {
    for (const id of ['battery', 'battery-pack', 'bulb', 'resistor', 'ammeter', 'voltmeter']) {
      const model = getCircuitParamModel(defOf(id));
      expect(model, id).not.toBeNull();
      expect(model?.fields.length ?? 0).toBeGreaterThan(0);
      expect(model?.presets.length ?? 0).toBeGreaterThan(0);
    }
    for (const id of ['led', 'motor', 'rheostat', 'resistance-box', 'switch', 'wire']) {
      expect(getCircuitParamModel(defOf(id)), id).toBeNull();
    }
  });

  it('字段都带有合法的范围、步长与标签', () => {
    for (const id of ['battery', 'battery-pack', 'bulb', 'resistor', 'ammeter', 'voltmeter']) {
      const model = getCircuitParamModel(defOf(id));
      if (!model) continue;
      for (const field of model.fields) {
        expect(field.label.length).toBeGreaterThan(0);
        expect(field.unit.length).toBeGreaterThan(0);
        expect(field.min).toBeGreaterThanOrEqual(0);
        expect(field.max).toBeGreaterThan(field.min);
        expect(field.step).toBeGreaterThan(0);
        expect(field.decimals).toBeGreaterThanOrEqual(0);
      }
      for (const preset of model.presets) {
        expect(preset.label.length).toBeGreaterThan(0);
        for (const [key, value] of Object.entries(preset.values)) {
          const field = model.fields.find((entry) => entry.key === key);
          expect(field, `${id}:${key}`).toBeDefined();
          if (field && value !== undefined) {
            expect(value).toBeGreaterThanOrEqual(field.min);
            expect(value).toBeLessThanOrEqual(field.max);
          }
        }
      }
    }
  });

  it('预设与默认规格匹配：初始状态点亮第一个预设', () => {
    const bulb = defOf('bulb');
    const bulbModel = getCircuitParamModel(bulb);
    expect(bulbModel).not.toBeNull();
    if (!bulbModel) return;
    const spec = applyCircuitParams(defOf('bulb').circuit!);
    expect(isPresetActive(spec, bulbModel.presets[0]!)).toBe(true);
    expect(isPresetActive(spec, bulbModel.presets[1]!)).toBe(false);
    expect(bulbModel.presets.map((preset) => preset.label)).toEqual(['2.5 V · 0.75 W', '3.8 V · 1.14 W', '6 V · 3 W']);

    const batteryModel = getCircuitParamModel(defOf('battery'));
    const batterySpec = applyCircuitParams(defOf('battery').circuit!);
    expect(batteryModel && batteryModel.presets[0] && isPresetActive(batterySpec, batteryModel.presets[0])).toBe(true);
    expect(batteryModel && batteryModel.presets[1] && isPresetActive(batterySpec, batteryModel.presets[1])).toBe(false);

    const resistorModel = getCircuitParamModel(defOf('resistor'));
    const resistorSpec = applyCircuitParams(defOf('resistor').circuit!);
    expect(resistorModel?.presets.map((preset) => preset.label)).toEqual(['5 Ω', '10 Ω', '15 Ω', '20 Ω']);
    expect(resistorModel && resistorModel.presets[1] && isPresetActive(resistorSpec, resistorModel.presets[1])).toBe(true);
    expect(resistorModel && resistorModel.presets[0] && isPresetActive(resistorSpec, resistorModel.presets[0])).toBe(false);
  });

  it('readCircuitParamField 读取生效规格中的字段值', () => {
    const bulb = defOf('bulb');
    const bulbSpec = applyCircuitParams(bulb.circuit!, { ratedVoltageV: 6, ratedPowerW: 3 });
    expect(readCircuitParamField(bulbSpec, 'ratedVoltageV')).toBe(6);
    expect(readCircuitParamField(bulbSpec, 'ratedPowerW')).toBeCloseTo(3, 9);
    expect(readCircuitParamField(bulbSpec, 'voltageV')).toBeUndefined();
    const batterySpec = applyCircuitParams(defOf('battery').circuit!, { voltageV: 4.5, resistanceOhm: 0.6 });
    expect(readCircuitParamField(batterySpec, 'voltageV')).toBe(4.5);
    expect(readCircuitParamField(batterySpec, 'resistanceOhm')).toBe(0.6);
    expect(readCircuitParamField(applyCircuitParams(defOf('ammeter').circuit!, { range: 3 }), 'range')).toBe(3);
  });

  it('applyPresetToParams 只覆盖预设给出的字段，其余字段保留', () => {
    const bulb = defOf('bulb');
    const bulbModel = getCircuitParamModel(bulb);
    if (!bulbModel) return;
    const sixVolt = applyPresetToParams(bulb, bulbModel, bulbModel.presets[2]!, undefined);
    expect(sixVolt).toEqual({ ratedVoltageV: 6, ratedPowerW: 3 });
    const spec = applyCircuitParams(bulb.circuit!, sixVolt);
    expect(isPresetActive(spec, bulbModel.presets[2]!)).toBe(true);
    expect(isPresetActive(spec, bulbModel.presets[0]!)).toBe(false);

    // 只给出部分字段的预设不会抹掉当前参数中的其他字段
    const battery = defOf('battery');
    const batteryModel = getCircuitParamModel(battery);
    if (!batteryModel) return;
    const partial: CircuitParamModel = {
      fields: batteryModel.fields,
      presets: [{ label: '仅改电动势', values: { voltageV: 3 } }],
    };
    expect(applyPresetToParams(battery, partial, partial.presets[0]!, { resistanceOhm: 0.7 })).toEqual({
      voltageV: 3,
      resistanceOhm: 0.7,
    });
    // 预设未覆盖的字段且当前无自定义参数时，不强行写入该字段
    expect(applyPresetToParams(bulb, bulbModel, { label: '仅电压', values: { ratedVoltageV: 3 } }, undefined)).toEqual({
      ratedVoltageV: 3,
    });
  });

  it('withParamFieldValue 合并并规范化字段修改', () => {
    const bulb = defOf('bulb');
    const bulbModel = getCircuitParamModel(bulb);
    if (!bulbModel) return;
    const current = { ratedVoltageV: 6, ratedPowerW: 3 };
    const spec = applyCircuitParams(bulb.circuit!, current);
    expect(withParamFieldValue(bulb, bulbModel, current, spec, 'ratedVoltageV', 3.8)).toEqual({
      ratedVoltageV: 3.8,
      ratedPowerW: 3,
    });
    // 外部传入非法值会被校验剔除，不会生成损坏的参数对象
    expect(withParamFieldValue(bulb, bulbModel, current, spec, 'ratedPowerW', -1)).toEqual({ ratedVoltageV: 6 });

    const battery = defOf('battery');
    const batteryModel = getCircuitParamModel(battery);
    if (!batteryModel) return;
    const batterySpec = applyCircuitParams(battery.circuit!);
    expect(withParamFieldValue(battery, batteryModel, undefined, batterySpec, 'voltageV', 3)).toEqual({
      voltageV: 3,
      resistanceOhm: 0.2,
    });
  });

  it('formatParamValue 按小数位格式化并去掉多余的尾零', () => {
    expect(formatParamValue(1.5, 1)).toBe('1.5');
    expect(formatParamValue(3, 1)).toBe('3');
    expect(formatParamValue(0.75, 2)).toBe('0.75');
    expect(formatParamValue(1.14, 2)).toBe('1.14');
    expect(formatParamValue(0.6, 2)).toBe('0.6');
    expect(formatParamValue(0.2, 2)).toBe('0.2');
    expect(formatParamValue(12.666, 1)).toBe('12.7');
  });
});
