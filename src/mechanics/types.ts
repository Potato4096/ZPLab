/** 力学求解器公共类型。
 *
 * 物体被抽象为沿一条直线轨道运动的质点：轨道方向 +t 与水平面的夹角为 angleRad。
 * 水平轨道时 +t 向右，斜面时 +t 沿坡面向上，竖直轨道（π/2）时 +t 竖直向上。
 */

export interface SurfaceSpec {
  /** 轨道与水平面的夹角（弧度）：0 为水平，π/2 为竖直。 */
  angleRad: number;
  /** 最大静摩擦因数（0 表示光滑）。 */
  staticFriction: number;
  /** 动摩擦因数（0 表示光滑）。 */
  kineticFriction: number;
}

export interface SpringSpec {
  /** 劲度系数 k（N/m）。 */
  stiffnessNPerM: number;
  /** 原长 L0（m）。 */
  naturalLengthM: number;
  /** 弹簧固定端在轨道上的坐标（m）。 */
  anchorM: number;
}

export interface BodySpec {
  id: string;
  /** 质量（kg）。 */
  massKg: number;
  /** 运动轨道与接触面。 */
  surface: SurfaceSpec;
  /** 与物体相连、沿轨道方向作用的弹簧；缺省为无弹簧。 */
  spring?: SpringSpec;
  /** 沿 +t 方向的恒定外力（N），缺省为 0。 */
  appliedForceN?: number;
}

export interface BodyState {
  /** 沿轨道的坐标（m）。 */
  positionM: number;
  /** 沿轨道的速度（m/s），沿 +t 为正。 */
  velocityMps: number;
}

/** 创建物体时的初始状态；positionM / velocityMps 缺省为 0。 */
export interface BodyInit extends BodySpec {
  positionM?: number;
  velocityMps?: number;
}

/** 某一时刻物体沿轨道方向的受力分解。 */
export interface ForceBreakdown {
  /** 重力沿轨道方向的分力（N）。 */
  gravityAlongN: number;
  /** 重力压向轨道的法向分量（N，非负）。 */
  gravityNormalN: number;
  /** 轨道对物体的支持力（N，非负）。 */
  normalForceN: number;
  /** 弹簧力沿轨道方向的分量（N）。 */
  springForceN: number;
  /** 恒定外力（N）。 */
  appliedForceN: number;
  /** 摩擦力沿轨道方向的分量（N）。 */
  frictionN: number;
  /** 沿轨道方向的合力（N）。 */
  netForceN: number;
  /** 沿轨道方向的加速度（m/s²）。 */
  accelerationMps2: number;
  /** 合力为零且由静摩擦保持静止。 */
  atRest: boolean;
}

export interface BodySnapshot extends BodyState {
  id: string;
  massKg: number;
  forces: ForceBreakdown;
}
