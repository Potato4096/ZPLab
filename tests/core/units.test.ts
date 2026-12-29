import {
  GAS_CONSTANT,
  celsiusToKelvin,
  cmToMeters,
  cubicMetersToMl,
  idealGasPressureKPa,
  kelvinToCelsius,
  mlToCubicMeters,
} from '../../src/core/units';
import { clamp, degToRad, distance, lerp, radToDeg, snap } from '../../src/core/math';

describe('单位换算', () => {
  it('摄氏与开尔文互转', () => {
    expect(celsiusToKelvin(0)).toBeCloseTo(273.15, 6);
    expect(kelvinToCelsius(298.15)).toBeCloseTo(25, 6);
  });

  it('体积与长度换算', () => {
    expect(mlToCubicMeters(1_000_000)).toBeCloseTo(1, 9);
    expect(cubicMetersToMl(1)).toBeCloseTo(1_000_000, 6);
    expect(cmToMeters(100)).toBe(1);
  });

  it('理想气体压强：标准状况下 1 mol 约为 101.3 kPa', () => {
    const volume = 22.414e-3;
    expect(GAS_CONSTANT).toBeCloseTo(8.314, 3);
    expect(idealGasPressureKPa(1, 273.15, volume)).toBeCloseTo(101.32, 1);
    expect(idealGasPressureKPa(1, 273.15, 0)).toBe(0);
  });
});

describe('数学工具', () => {
  it('clamp、lerp、snap 与角度换算', () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-1, 0, 3)).toBe(0);
    expect(lerp(0, 10, 0.25)).toBe(2.5);
    expect(snap(7, 5)).toBe(5);
    expect(snap(7.6, 5)).toBe(10);
    expect(snap(7, 0)).toBe(7);
    expect(degToRad(180)).toBeCloseTo(Math.PI, 9);
    expect(radToDeg(Math.PI / 2)).toBeCloseTo(90, 9);
    expect(distance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);
  });
});
