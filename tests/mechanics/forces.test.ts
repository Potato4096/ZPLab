import {
  DEFAULT_GRAVITY,
  computeForces,
  gravityAlongTrackN,
  gravityNormalN,
  normalForceN,
  springExtensionM,
  springForceN,
} from '../../src/mechanics/forces';
import {
  gravitationalPotentialEnergyJ,
  kineticEnergyJ,
  mechanicalEnergyJ,
  springPotentialEnergyJ,
} from '../../src/mechanics/energy';
import {
  FRICTION_CART,
  FRICTION_WOOD,
  HORIZONTAL_ANGLE_RAD,
  VERTICAL_ANGLE_RAD,
  springAttachment,
  trackSurface,
} from '../../src/mechanics/presets';
import type { BodySpec, BodyState } from '../../src/mechanics/types';

const rest = (positionM: number, velocityMps = 0): BodyState => ({ positionM, velocityMps });
const spec = (overrides: Partial<BodySpec> & Pick<BodySpec, 'massKg' | 'surface'>): BodySpec => ({
  id: 'body',
  ...overrides,
});

const WOOD_SPRING = springAttachment(0, 50, 0.08);

describe('重力分解与支持力', () => {
  it('水平轨道上重力完全由支持力平衡', () => {
    expect(gravityAlongTrackN(2, 0)).toBeCloseTo(0, 12);
    expect(normalForceN(2, 0)).toBeCloseTo(2 * DEFAULT_GRAVITY, 12);
  });

  it('30° 斜面上切向分力为 mg sinθ、法向分力为 mg cosθ', () => {
    const angle = Math.PI / 6;
    expect(gravityAlongTrackN(2, angle)).toBeCloseTo(-2 * DEFAULT_GRAVITY * 0.5, 12);
    expect(normalForceN(2, angle)).toBeCloseTo(
      2 * DEFAULT_GRAVITY * Math.cos(angle),
      12,
    );
    expect(gravityNormalN(2, angle)).toBeCloseTo(2 * DEFAULT_GRAVITY * Math.cos(angle), 12);
  });

  it('竖直轨道上切向分力等于重力，支持力为零', () => {
    expect(gravityAlongTrackN(2, VERTICAL_ANGLE_RAD)).toBeCloseTo(-2 * DEFAULT_GRAVITY, 12);
    expect(normalForceN(2, VERTICAL_ANGLE_RAD)).toBeCloseTo(0, 9);
  });

  it('支持重力加速度可配置', () => {
    expect(normalForceN(3, 0, 10)).toBeCloseTo(30, 12);
    expect(gravityAlongTrackN(3, Math.PI / 2, 10)).toBeCloseTo(-30, 12);
  });
});

describe('库仑摩擦', () => {
  it('驱动力不超过最大静摩擦时保持静止，静摩擦与驱动力等大反向', () => {
    const angle = Math.PI / 6;
    const body = spec({ massKg: 2, surface: trackSurface(angle, FRICTION_WOOD) });
    const forces = computeForces(rest(0), body);
    const normal = 2 * DEFAULT_GRAVITY * Math.cos(angle);
    expect(Math.abs(forces.gravityAlongN)).toBeLessThan(0.6 * normal);
    expect(forces.atRest).toBe(true);
    expect(forces.netForceN).toBeCloseTo(0, 12);
    expect(forces.accelerationMps2).toBeCloseTo(0, 12);
    expect(forces.frictionN).toBeCloseTo(-forces.gravityAlongN, 12);
    expect(forces.frictionN).toBeGreaterThan(0);
  });

  it('驱动力超过最大静摩擦后开始滑动，改用动摩擦', () => {
    const angle = Math.PI / 6;
    const surface = { angleRad: angle, staticFriction: 0.5, kineticFriction: 0.45 };
    const body = spec({ massKg: 2, surface });
    const normal = 2 * DEFAULT_GRAVITY * Math.cos(angle);
    const forces = computeForces(rest(0), body);
    expect(forces.atRest).toBe(false);
    expect(forces.normalForceN).toBeCloseTo(normal, 12);
    expect(forces.frictionN).toBeCloseTo(0.45 * normal, 12);
    const expectedNet = forces.gravityAlongN + 0.45 * normal;
    expect(forces.netForceN).toBeCloseTo(expectedNet, 12);
    expect(forces.accelerationMps2).toBeCloseTo(expectedNet / 2, 12);
    expect(forces.accelerationMps2).toBeLessThan(0);
  });

  it('动摩擦始终与速度方向相反', () => {
    const surface = { angleRad: 0, staticFriction: 0.5, kineticFriction: 0.4 };
    const body = spec({ massKg: 1, surface });
    const right = computeForces(rest(0, 2), body);
    expect(right.atRest).toBe(false);
    expect(right.frictionN).toBeCloseTo(-0.4 * DEFAULT_GRAVITY, 12);
    expect(right.accelerationMps2).toBeCloseTo(-0.4 * DEFAULT_GRAVITY, 12);

    const left = computeForces(rest(0, -2), body);
    expect(left.frictionN).toBeCloseTo(0.4 * DEFAULT_GRAVITY, 12);
    expect(left.accelerationMps2).toBeCloseTo(0.4 * DEFAULT_GRAVITY, 12);
  });

  it('外力小于最大静摩擦时推不动，大于后按动摩擦加速', () => {
    const body = spec({ massKg: 2, surface: trackSurface(0, FRICTION_WOOD), appliedForceN: 10 });
    const held = computeForces(rest(0), body);
    expect(held.atRest).toBe(true);
    expect(held.frictionN).toBeCloseTo(-10, 12);

    body.appliedForceN = 15;
    const sliding = computeForces(rest(0), body);
    expect(sliding.atRest).toBe(false);
    expect(sliding.frictionN).toBeCloseTo(-0.45 * 2 * DEFAULT_GRAVITY, 12);
    expect(sliding.accelerationMps2).toBeCloseTo(
      (15 - 0.45 * 2 * DEFAULT_GRAVITY) / 2,
      12,
    );
  });

  it('光滑面不产生摩擦力', () => {
    const forces = computeForces(rest(0, 3), spec({ massKg: 1, surface: trackSurface(0.4) }));
    expect(forces.frictionN).toBe(0);
    expect(forces.atRest).toBe(false);
  });
});

describe('胡克定律', () => {
  it('形变量伸长为正、压缩为负', () => {
    expect(springExtensionM(0.12, WOOD_SPRING)).toBeCloseTo(0.04, 12);
    expect(springExtensionM(0.08, WOOD_SPRING)).toBeCloseTo(0, 12);
    expect(springExtensionM(0.04, WOOD_SPRING)).toBeCloseTo(-0.04, 12);
    expect(springExtensionM(-0.12, WOOD_SPRING)).toBeCloseTo(0.04, 12);
  });

  it('伸长时拉向固定端、压缩时推离固定端，原长处为零', () => {
    expect(springForceN(0.12, WOOD_SPRING)).toBeCloseTo(-2, 12);
    expect(springForceN(0.08, WOOD_SPRING)).toBeCloseTo(0, 12);
    expect(springForceN(0.04, WOOD_SPRING)).toBeCloseTo(2, 12);
    expect(springForceN(-0.12, WOOD_SPRING)).toBeCloseTo(2, 12);
    expect(springForceN(-0.04, WOOD_SPRING)).toBeCloseTo(-2, 12);
  });

  it('弹簧力计入物体受力分解', () => {
    const body = spec({
      massKg: 1,
      surface: trackSurface(),
      spring: springAttachment(0, 200, 0.1),
    });
    const forces = computeForces(rest(0.15), body);
    expect(forces.springForceN).toBeCloseTo(-10, 12);
    expect(forces.netForceN).toBeCloseTo(-10, 12);
    expect(forces.accelerationMps2).toBeCloseTo(-10, 12);
  });
});

describe('机械能', () => {
  it('动能、重力势能与弹性势能分别计算', () => {
    expect(kineticEnergyJ(2, rest(0, 3))).toBeCloseTo(9, 12);

    const inclineBody = spec({ massKg: 2, surface: trackSurface(Math.PI / 6) });
    expect(gravitationalPotentialEnergyJ(rest(2), inclineBody)).toBeCloseTo(
      2 * DEFAULT_GRAVITY * 2 * 0.5,
      12,
    );

    const springBody = spec({
      massKg: 1,
      surface: trackSurface(),
      spring: springAttachment(0, 50, 0.08),
    });
    expect(springPotentialEnergyJ(rest(0.12), springBody)).toBeCloseTo(0.04, 12);
    expect(springPotentialEnergyJ(rest(0.08), springBody)).toBeCloseTo(0, 12);
  });

  it('竖直轨道上的重力势能即 mgh，参考点取 s = 0', () => {
    const body = spec({ massKg: 0.5, surface: trackSurface(VERTICAL_ANGLE_RAD) });
    expect(gravitationalPotentialEnergyJ(rest(-0.1), body)).toBeCloseTo(-0.49, 12);
  });

  it('机械能为三项之和', () => {
    const body = spec({
      massKg: 1,
      surface: trackSurface(Math.PI / 6),
      spring: springAttachment(0, 50, 0.1),
    });
    const state = rest(0.15, 2);
    const total = mechanicalEnergyJ(state, body);
    expect(total).toBeCloseTo(
      kineticEnergyJ(1, state) +
        gravitationalPotentialEnergyJ(state, body) +
        springPotentialEnergyJ(state, body),
      12,
    );
    expect(total).toBeCloseTo(2 + DEFAULT_GRAVITY * 0.15 * 0.5 + 0.5 * 50 * 0.05 * 0.05, 12);
  });
});

describe('轨道与摩擦预设', () => {
  it('缺省构造光滑水平面', () => {
    expect(trackSurface()).toEqual({
      angleRad: HORIZONTAL_ANGLE_RAD,
      staticFriction: 0,
      kineticFriction: 0,
    });
  });

  it('按摩擦预设复制参数并保留倾角', () => {
    expect(trackSurface(Math.PI / 6, FRICTION_WOOD)).toEqual({
      angleRad: Math.PI / 6,
      staticFriction: 0.6,
      kineticFriction: 0.45,
    });
    expect(FRICTION_CART.staticFriction).toBeGreaterThan(FRICTION_CART.kineticFriction);
    expect(FRICTION_CART.kineticFriction).toBeGreaterThan(0);
  });

  it('弹簧构造记录固定端、劲度与原长', () => {
    expect(springAttachment(0.3, 50, 0.08)).toEqual({
      anchorM: 0.3,
      stiffnessNPerM: 50,
      naturalLengthM: 0.08,
    });
  });
});
