/** 单位换算与物理常量。内部计算使用开尔文、摩尔、立方米与帕斯卡。 */

export const KELVIN_OFFSET = 273.15;
export const GAS_CONSTANT = 8.314462618; // J/(mol·K)

export function celsiusToKelvin(celsius: number): number {
  return celsius + KELVIN_OFFSET;
}

export function kelvinToCelsius(kelvin: number): number {
  return kelvin - KELVIN_OFFSET;
}

/** 1 mL = 1 cm³ = 1e-6 m³ */
export function mlToCubicMeters(ml: number): number {
  return ml * 1e-6;
}

export function cubicMetersToMl(m3: number): number {
  return m3 * 1e6;
}

export function cmToMeters(cm: number): number {
  return cm / 100;
}

/** 理想气体压强，返回千帕（kPa）。 */
export function idealGasPressureKPa(moles: number, tempK: number, volumeM3: number): number {
  if (volumeM3 <= 0) return 0;
  return (moles * GAS_CONSTANT * tempK) / volumeM3 / 1000;
}
