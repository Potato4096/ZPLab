import { describeCircuitSpec } from '../../src/electricity/spec';
import {
  CIRCUIT_PARAM_KEYS,
  MIN_OPERATING_RESISTANCE_OHM,
  adjustableResistanceFraction,
  adjustableResistanceRange,
  applyCircuitParams,
  effectiveResistanceOhm,
  sameCircuitParams,
  sanitizeCircuitParams,
  withResistance,
} from '../../src/electricity/params';
import type { CircuitSpec } from '../../src/electricity/types';
import { ELECTRICITY_DEFS } from '../../src/modules/electricity/items';

function specOf(id: string): CircuitSpec {
  const spec = ELECTRICITY_DEFS[id]?.circuit;
  if (!spec) throw new Error(`缺少元件定义：${id}`);
  return spec;
}

describe('电路元件自定义参数解析', () => {
  it('未提供自定义参数时返回与基础规格等价的副本，不修改原对象', () => {
    const base = specOf('battery');
    const applied = applyCircuitParams(base, undefined);
    expect(applied).toEqual(base);
    expect(applied).not.toBe(base);
    const empty = applyCircuitParams(base, {});
    expect(empty).toEqual(base);
  });

  it('电池电动势与内阻可被覆盖，非法值回退默认', () => {
    const base = specOf('battery');
    expect(applyCircuitParams(base, { voltageV: 4.5, resistanceOhm: 0.6 })).toMatchObject({
      voltageV: 4.5,
      resistanceOhm: 0.6,
    });
    // 内阻允许为 0（理想电源），负值或非有限值忽略
    expect(applyCircuitParams(base, { resistanceOhm: 0 }).resistanceOhm).toBe(0);
    expect(applyCircuitParams(base, { resistanceOhm: -0.1 }).resistanceOhm).toBe(0.2);
    expect(applyCircuitParams(base, { voltageV: 0 }).voltageV).toBe(1.5);
    expect(applyCircuitParams(base, { voltageV: Number.NaN }).voltageV).toBe(1.5);
    expect(applyCircuitParams(base, { voltageV: Number.POSITIVE_INFINITY }).voltageV).toBe(1.5);
  });

  it('小灯泡按额定电压与额定功率推出额定电流与灯丝电阻', () => {
    const base = specOf('bulb');
    const preset = applyCircuitParams(base, { ratedVoltageV: 3.8, ratedPowerW: 1.14 });
    expect(preset.ratedVoltageV).toBe(3.8);
    expect(preset.ratedCurrentA).toBeCloseTo(0.3, 9);
    expect(preset.resistanceOhm).toBeCloseTo((3.8 * 3.8) / 1.14, 9);

    const sixVolt = applyCircuitParams(base, { ratedVoltageV: 6, ratedPowerW: 3 });
    expect(sixVolt.ratedCurrentA).toBeCloseTo(0.5, 9);
    expect(sixVolt.resistanceOhm).toBeCloseTo(12, 9);

    // 只改额定电压时保留默认额定功率 0.75 W
    const partial = applyCircuitParams(base, { ratedVoltageV: 3 });
    expect(partial.ratedCurrentA).toBeCloseTo(0.25, 9);
    expect(partial.resistanceOhm).toBeCloseTo(12, 9);

    // 只改额定功率时保留默认额定电压 2.5 V
    const powerOnly = applyCircuitParams(base, { ratedPowerW: 1 });
    expect(powerOnly.ratedCurrentA).toBeCloseTo(0.4, 9);
    expect(powerOnly.resistanceOhm).toBeCloseTo(6.25, 9);

    // 非法值不会破坏默认规格
    const invalid = applyCircuitParams(base, { ratedVoltageV: -1, ratedPowerW: 0 });
    expect(invalid.ratedVoltageV).toBe(2.5);
    expect(invalid.ratedCurrentA).toBe(0.3);
    expect(invalid.resistanceOhm).toBeCloseTo(2.5 / 0.3, 9);
  });

  it('定值电阻、电表量程可覆盖；导线与非对应类型忽略参数', () => {
    expect(applyCircuitParams(specOf('resistor'), { resistanceOhm: 20 }).resistanceOhm).toBe(20);
    expect(applyCircuitParams(specOf('resistor'), { resistanceOhm: 0 }).resistanceOhm).toBe(10);
    expect(applyCircuitParams(specOf('ammeter'), { range: 3 }).range).toBe(3);
    expect(applyCircuitParams(specOf('voltmeter'), { range: 15 }).range).toBe(15);
    expect(applyCircuitParams(specOf('ammeter'), { range: -1 }).range).toBe(0.6);
    expect(applyCircuitParams(specOf('wire'), { resistanceOhm: 5 }).resistanceOhm).toBe(0);
    expect(applyCircuitParams(specOf('led'), { voltageV: 6 }).voltageV).toBeUndefined();
  });

  it('可调电阻的阻值被钳制在量程内，滑片比例与阻值一致', () => {
    const rheostat = specOf('rheostat');
    expect(adjustableResistanceRange(rheostat)).toEqual({ min: 0, max: 20 });
    expect(adjustableResistanceRange(specOf('resistance-box'))).toEqual({ min: 0, max: 9999 });
    expect(adjustableResistanceRange(specOf('resistor'))).toBeNull();

    expect(applyCircuitParams(rheostat, { resistanceOhm: 12.5 }).resistanceOhm).toBe(12.5);
    expect(applyCircuitParams(rheostat, { resistanceOhm: 50 }).resistanceOhm).toBe(20);
    expect(applyCircuitParams(rheostat, { resistanceOhm: -3 }).resistanceOhm).toBe(0);
    expect(applyCircuitParams(rheostat).resistanceOhm).toBe(10);
    expect(applyCircuitParams(specOf('resistance-box'), { resistanceOhm: 12000 }).resistanceOhm).toBe(9999);
    expect(applyCircuitParams(specOf('resistance-box'), { resistanceOhm: 2705 }).resistanceOhm).toBe(2705);

    expect(adjustableResistanceFraction(rheostat)).toBeCloseTo(0.5, 9);
    expect(adjustableResistanceFraction(rheostat, { resistanceOhm: 0 })).toBe(0);
    expect(adjustableResistanceFraction(rheostat, { resistanceOhm: 20 })).toBe(1);
    expect(adjustableResistanceFraction(specOf('resistor'))).toBe(0);

    expect(withResistance(rheostat, undefined, 15)).toEqual({ resistanceOhm: 15 });
    expect(withResistance(rheostat, { resistanceOhm: 5 }, 99).resistanceOhm).toBe(20);
    expect(withResistance(rheostat, { resistanceOhm: 5 }, -2).resistanceOhm).toBe(0);
    expect(withResistance(specOf('resistance-box'), { resistanceOhm: 100 }, 1234)).toEqual({ resistanceOhm: 1234 });
    expect(MIN_OPERATING_RESISTANCE_OHM).toBeGreaterThan(0);
    expect(MIN_OPERATING_RESISTANCE_OHM).toBeLessThan(0.1);
  });

  it('effectiveResistanceOhm 返回生效阻值', () => {
    expect(effectiveResistanceOhm(specOf('resistor'))).toBe(10);
    expect(effectiveResistanceOhm(specOf('resistor'), { resistanceOhm: 15 })).toBe(15);
    expect(effectiveResistanceOhm(specOf('rheostat'), { resistanceOhm: 7 })).toBe(7);
    expect(effectiveResistanceOhm(specOf('rheostat'))).toBe(10);
  });

  it('sanitizeCircuitParams 按元件类型过滤与钳制未知来源的参数', () => {
    expect(CIRCUIT_PARAM_KEYS).toContain('voltageV');
    expect(sanitizeCircuitParams(specOf('battery'), null)).toBeUndefined();
    expect(sanitizeCircuitParams(specOf('battery'), [])).toBeUndefined();
    expect(sanitizeCircuitParams(specOf('battery'), 'x')).toBeUndefined();
    expect(sanitizeCircuitParams(specOf('battery'), {})).toBeUndefined();
    expect(sanitizeCircuitParams(specOf('battery'), { voltageV: 3, resistanceOhm: 0 })).toEqual({
      voltageV: 3,
      resistanceOhm: 0,
    });
    expect(sanitizeCircuitParams(specOf('battery'), { voltageV: -1, resistanceOhm: -1, range: 3 })).toBeUndefined();
    expect(sanitizeCircuitParams(specOf('battery'), { voltageV: Number.NaN, resistanceOhm: Number.POSITIVE_INFINITY })).toBeUndefined();
    expect(sanitizeCircuitParams(specOf('bulb'), { ratedVoltageV: 6, ratedPowerW: 3 })).toEqual({
      ratedVoltageV: 6,
      ratedPowerW: 3,
    });
    expect(sanitizeCircuitParams(specOf('bulb'), { ratedVoltageV: 0, ratedPowerW: -2 })).toBeUndefined();
    expect(sanitizeCircuitParams(specOf('resistor'), { resistanceOhm: 0 })).toBeUndefined();
    expect(sanitizeCircuitParams(specOf('resistor'), { resistanceOhm: 0.00001 })).toBeUndefined();
    expect(sanitizeCircuitParams(specOf('resistor'), { resistanceOhm: 1000 })).toEqual({ resistanceOhm: 1000 });
    expect(sanitizeCircuitParams(specOf('ammeter'), { range: 3 })).toEqual({ range: 3 });
    expect(sanitizeCircuitParams(specOf('voltmeter'), { range: 0 })).toBeUndefined();
    expect(sanitizeCircuitParams(specOf('rheostat'), { resistanceOhm: 30 })).toEqual({ resistanceOhm: 20 });
    expect(sanitizeCircuitParams(specOf('rheostat'), { resistanceOhm: -5 })).toEqual({ resistanceOhm: 0 });
    expect(sanitizeCircuitParams(specOf('resistance-box'), { resistanceOhm: 99999 })).toEqual({ resistanceOhm: 9999 });
    expect(sanitizeCircuitParams(specOf('led'), { ratedVoltageV: 2 })).toBeUndefined();
    expect(sanitizeCircuitParams(specOf('wire'), { resistanceOhm: 2 })).toBeUndefined();
  });

  it('sameCircuitParams 比较字段集合与数值精度', () => {
    expect(sameCircuitParams(undefined, undefined)).toBe(true);
    expect(sameCircuitParams(undefined, {})).toBe(true);
    expect(sameCircuitParams({ voltageV: 3 }, { voltageV: 3 })).toBe(true);
    expect(sameCircuitParams({ voltageV: 3, resistanceOhm: 0.4 }, { voltageV: 3 })).toBe(false);
    expect(sameCircuitParams({ voltageV: 3 }, { voltageV: 3.0000000001 })).toBe(true);
    expect(sameCircuitParams({ voltageV: 3 }, { voltageV: 3.01 })).toBe(false);
    expect(sameCircuitParams({ resistanceOhm: 10 }, { voltageV: 3 })).toBe(false);
  });

  it('规格描述随自定义参数变化', () => {
    const rows = (id: string, params?: Parameters<typeof describeCircuitSpec>[1]): string[] => {
      const def = ELECTRICITY_DEFS[id];
      return def ? describeCircuitSpec(def, params).map((row) => `${row.label}:${row.value}`) : [];
    };
    expect(rows('bulb', { ratedVoltageV: 3.8, ratedPowerW: 1.14 })).toEqual([
      '额定电压:3.8 V',
      '额定功率:1.14 W',
      '额定电流:0.3 A',
      '灯丝电阻:12.67 Ω',
    ]);
    expect(rows('bulb', { ratedVoltageV: 6, ratedPowerW: 3 })).toEqual([
      '额定电压:6 V',
      '额定功率:3 W',
      '额定电流:0.5 A',
      '灯丝电阻:12 Ω',
    ]);
    expect(rows('battery', { voltageV: 4.5, resistanceOhm: 0.6 })).toEqual(['电动势:4.5 V', '内阻:0.6 Ω']);
    expect(rows('resistor', { resistanceOhm: 20 })).toEqual(['阻值:20 Ω']);
    expect(rows('ammeter', { range: 3 })).toEqual(['量程:3 A', '内阻:0.05 Ω']);
    expect(rows('voltmeter', { range: 15 })).toEqual(['量程:15 V', '内阻:10 kΩ']);
    expect(rows('rheostat', { resistanceOhm: 15 })).toEqual(['阻值范围:0–20 Ω', '允许电流:2 A']);
  });
});
