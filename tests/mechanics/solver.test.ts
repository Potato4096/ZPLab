import { computeForces, DEFAULT_GRAVITY } from '../../src/mechanics/forces';
import { mechanicalEnergyJ } from '../../src/mechanics/energy';
import {
  FRICTION_CART,
  FRICTION_SMOOTH,
  FRICTION_WOOD,
  VERTICAL_ANGLE_RAD,
  springAttachment,
  trackSurface,
} from '../../src/mechanics/presets';
import {
  DEFAULT_MAX_FRAME_S,
  MechanicsWorld,
  advanceBody,
} from '../../src/mechanics/solver';
import type { BodySpec, BodyState } from '../../src/mechanics/types';
import { INCLINE_ANGLE_RAD } from '../../src/modules/mechanics/items';

describe('advanceBody 单步推进', () => {
  it('光滑斜面匀加速：位移与速度为解析解', () => {
    const body: BodySpec = {
      id: 'block',
      massKg: 2,
      surface: trackSurface(Math.PI / 6, FRICTION_SMOOTH),
    };
    const next = advanceBody({ positionM: 0, velocityMps: 0 }, body, 1);
    expect(next.velocityMps).toBeCloseTo(-4.9, 9);
    expect(next.positionM).toBeCloseTo(-2.45, 9);
  });

  it('滑动到静止点后由静摩擦锁住，不再反向运动', () => {
    const body: BodySpec = {
      id: 'box',
      massKg: 1,
      surface: { angleRad: 0, staticFriction: 0.5, kineticFriction: 0.4 },
    };
    const next = advanceBody({ positionM: 0, velocityMps: 3 }, body, 1);
    const stopDistance = 9 / (2 * 0.4 * DEFAULT_GRAVITY);
    expect(next.velocityMps).toBe(0);
    expect(next.positionM).toBeCloseTo(stopDistance, 9);
    // 静止后继续推进仍保持不动
    const later = advanceBody(next, body, 1);
    expect(later.velocityMps).toBe(0);
    expect(later.positionM).toBeCloseTo(stopDistance, 9);
  });

  it('静止物体再推进一个子步仍保持原位', () => {
    const body: BodySpec = {
      id: 'block',
      massKg: 2,
      surface: trackSurface(INCLINE_ANGLE_RAD, FRICTION_WOOD),
    };
    const next = advanceBody({ positionM: 0.5, velocityMps: 0 }, body, 1 / 60);
    expect(next).toEqual({ positionM: 0.5, velocityMps: 0 });
  });

  it('非正时长不改变状态', () => {
    const body: BodySpec = {
      id: 'block',
      massKg: 2,
      surface: trackSurface(Math.PI / 6),
    };
    const state: BodyState = { positionM: 0.2, velocityMps: -1 };
    expect(advanceBody(state, body, 0)).toEqual(state);
    expect(advanceBody(state, body, -1)).toEqual(state);
    expect(advanceBody(state, body, Number.NaN)).toEqual(state);
  });
});

describe('MechanicsWorld 运动积分', () => {
  it('光滑斜面 1 s 后速度与位移正确', () => {
    const world = new MechanicsWorld([
      {
        id: 'block',
        massKg: 2,
        surface: trackSurface(Math.PI / 6),
        positionM: 0,
      },
    ]);
    for (let i = 0; i < 60; i++) world.step(1 / 60);
    const snapshot = world.getSnapshot('block');
    expect(snapshot?.velocityMps).toBeCloseTo(-4.9, 6);
    expect(snapshot?.positionM).toBeCloseTo(-2.45, 6);
    expect(snapshot?.forces.atRest).toBe(false);
  });

  it('竖直轨道即自由落体', () => {
    const world = new MechanicsWorld([
      { id: 'stone', massKg: 1, surface: trackSurface(VERTICAL_ANGLE_RAD) },
    ]);
    for (let i = 0; i < 30; i++) world.step(1 / 60);
    const snapshot = world.getSnapshot('stone');
    expect(snapshot?.velocityMps).toBeCloseTo(-4.9, 6);
    expect(snapshot?.positionM).toBeCloseTo(-1.225, 6);
  });

  it('木块在倾角约 29° 的斜面上保持静止', () => {
    const world = new MechanicsWorld([
      {
        id: 'block',
        massKg: 2,
        surface: trackSurface(INCLINE_ANGLE_RAD, FRICTION_WOOD),
        positionM: 0,
      },
    ]);
    for (let i = 0; i < 120; i++) world.step(1 / 60);
    const snapshot = world.getSnapshot('block');
    expect(snapshot?.positionM).toBe(0);
    expect(snapshot?.velocityMps).toBe(0);
    expect(snapshot?.forces.atRest).toBe(true);
    expect(snapshot?.forces.frictionN).toBeCloseTo(
      2 * DEFAULT_GRAVITY * Math.sin(INCLINE_ANGLE_RAD),
      9,
    );
  });

  it('摩擦因数较小时木块沿斜面下滑，加速度为 g(sinθ − μk cosθ)', () => {
    const world = new MechanicsWorld([
      {
        id: 'block',
        massKg: 2,
        surface: { angleRad: INCLINE_ANGLE_RAD, staticFriction: 0.5, kineticFriction: 0.45 },
      },
    ]);
    const acceleration =
      -DEFAULT_GRAVITY * (Math.sin(INCLINE_ANGLE_RAD) - 0.45 * Math.cos(INCLINE_ANGLE_RAD));
    for (let i = 0; i < 60; i++) world.step(1 / 60);
    const snapshot = world.getSnapshot('block');
    expect(snapshot?.velocityMps).toBeCloseTo(acceleration, 5);
    expect(snapshot?.positionM).toBeCloseTo(0.5 * acceleration, 5);
  });

  it('粗糙水平面减速至停止并保持静止', () => {
    const world = new MechanicsWorld([
      {
        id: 'box',
        massKg: 1,
        surface: { angleRad: 0, staticFriction: 0.5, kineticFriction: 0.4 },
        positionM: 0,
        velocityMps: 3,
      },
    ]);
    for (let i = 0; i < 120; i++) world.step(1 / 60);
    const stopped = world.getSnapshot('box');
    const stopDistance = 9 / (2 * 0.4 * DEFAULT_GRAVITY);
    expect(stopped?.velocityMps).toBe(0);
    expect(stopped?.positionM ?? 0).toBeCloseTo(stopDistance, 5);
    expect(stopped?.forces.atRest).toBe(true);

    for (let i = 0; i < 60; i++) world.step(1 / 60);
    expect(world.getSnapshot('box')?.positionM ?? 0).toBeCloseTo(stopDistance, 5);
  });

  it('外力推小车：静摩擦足够时不动，超过最大静摩擦后加速', () => {
    const held = new MechanicsWorld([
      {
        id: 'cart',
        massKg: 1,
        surface: trackSurface(0, FRICTION_CART),
        appliedForceN: 0.5,
      },
    ]);
    held.step(1);
    expect(held.getSnapshot('cart')?.positionM).toBe(0);
    expect(held.getSnapshot('cart')?.forces.atRest).toBe(true);

    const pushed = new MechanicsWorld(
      [
        {
          id: 'cart',
          massKg: 1,
          surface: trackSurface(0, FRICTION_CART),
          appliedForceN: 1,
        },
      ],
      { maxFrameS: 0.5 },
    );
    pushed.step(0.5);
    const snapshot = pushed.getSnapshot('cart');
    const acceleration = 1 - FRICTION_CART.kineticFriction * DEFAULT_GRAVITY;
    expect(snapshot?.velocityMps).toBeCloseTo(acceleration * 0.5, 6);
    expect(snapshot?.positionM).toBeCloseTo(0.5 * acceleration * 0.5 * 0.5, 6);
  });

  it('弹簧振子做简谐运动：四分之一周期到平衡位置，周期与能量守恒一致', () => {
    const body: BodySpec = {
      id: 'oscillator',
      massKg: 1,
      surface: trackSurface(),
      spring: springAttachment(0, 50, 0.1),
    };
    const omega = Math.sqrt(50);
    const period = (2 * Math.PI) / omega;
    const energy0 = mechanicalEnergyJ({ positionM: 0.2, velocityMps: 0 }, body);
    expect(energy0).toBeCloseTo(0.25, 12);

    const world = new MechanicsWorld([{ ...body, positionM: 0.2 }], { maxFrameS: 1 });
    let maxDrift = 0;
    const trackDrift = (): void => {
      const state = world.getState('oscillator');
      if (!state) return;
      maxDrift = Math.max(maxDrift, Math.abs(mechanicalEnergyJ(state, body) - energy0));
    };

    world.step(period / 4);
    trackDrift();
    expect(world.getState('oscillator')?.positionM ?? 0).toBeCloseTo(0.1, 3);
    expect(world.getState('oscillator')?.velocityMps ?? 0).toBeCloseTo(-omega * 0.1, 3);

    world.step(period / 4);
    trackDrift();
    expect(world.getState('oscillator')?.positionM ?? 0).toBeCloseTo(0, 3);
    expect(world.getState('oscillator')?.velocityMps ?? 0).toBeCloseTo(0, 3);

    world.step(period / 2);
    trackDrift();
    expect(world.getState('oscillator')?.positionM ?? 0).toBeCloseTo(0.2, 3);
    expect(maxDrift).toBeLessThan(5e-4);
  });

  it('钩码竖直悬挂在弹簧下端：平衡位置伸长 mg/k，释放后围绕平衡位置振动', () => {
    const body: BodySpec = {
      id: 'weight',
      massKg: 0.5,
      surface: trackSurface(VERTICAL_ANGLE_RAD),
      spring: springAttachment(0, 50, 0.08),
    };
    const equilibrium = -(0.08 + (0.5 * DEFAULT_GRAVITY) / 50);
    expect(equilibrium).toBeCloseTo(-0.178, 12);

    const atEquilibrium = computeForces(
      { positionM: equilibrium, velocityMps: 0 },
      body,
    );
    expect(atEquilibrium.atRest).toBe(true);
    expect(atEquilibrium.springForceN).toBeCloseTo(0.5 * DEFAULT_GRAVITY, 9);
    expect(atEquilibrium.gravityAlongN).toBeCloseTo(-0.5 * DEFAULT_GRAVITY, 9);

    const world = new MechanicsWorld([{ ...body, positionM: -0.08 }], { maxFrameS: 1 });
    const energy0 = mechanicalEnergyJ({ positionM: -0.08, velocityMps: 0 }, body);
    let minPosition = 0;
    let maxPosition = -1;
    let maxDrift = 0;
    for (let i = 0; i < 480; i++) {
      world.step(1 / 240);
      const state = world.getState('weight');
      if (!state) continue;
      minPosition = Math.min(minPosition, state.positionM);
      maxPosition = Math.max(maxPosition, state.positionM);
      maxDrift = Math.max(
        maxDrift,
        Math.abs(mechanicalEnergyJ(state, body) - energy0),
      );
    }
    expect(minPosition).toBeLessThan(-0.17);
    expect(maxPosition).toBeGreaterThan(-0.085);
    expect(maxPosition).toBeLessThanOrEqual(-0.079);
    expect(minPosition).toBeGreaterThanOrEqual(-0.277);
    expect(maxDrift).toBeLessThan(5e-4);
  });

  it('step 会截断过大的帧时长，避免掉帧后穿透或发散', () => {
    const world = new MechanicsWorld([
      {
        id: 'cart',
        massKg: 1,
        surface: trackSurface(),
        appliedForceN: 2,
      },
    ]);
    world.step(5);
    const snapshot = world.getSnapshot('cart');
    const acceleration = 2;
    expect(snapshot?.velocityMps).toBeCloseTo(acceleration * DEFAULT_MAX_FRAME_S, 9);
    expect(snapshot?.positionM).toBeCloseTo(
      0.5 * acceleration * DEFAULT_MAX_FRAME_S * DEFAULT_MAX_FRAME_S,
      9,
    );

    world.step(0);
    world.step(-1);
    world.step(Number.NaN);
    expect(world.getSnapshot('cart')?.velocityMps).toBeCloseTo(
      acceleration * DEFAULT_MAX_FRAME_S,
      9,
    );
  });

  it('相同初始条件的两个世界逐帧结果完全一致', () => {
    const makeWorld = (): MechanicsWorld =>
      new MechanicsWorld(
        [
          {
            id: 'cart',
            massKg: 1,
            surface: trackSurface(0.2, FRICTION_CART),
            spring: springAttachment(0, 30, 0.12),
            appliedForceN: 2,
            positionM: 0.16,
            velocityMps: 0.4,
          },
        ],
        { maxFrameS: 1 },
      );
    const a = makeWorld();
    const b = makeWorld();
    for (let i = 0; i < 300; i++) {
      a.step(1 / 60);
      b.step(1 / 60);
    }
    expect(a.getState('cart')).toEqual(b.getState('cart'));
  });
});

describe('MechanicsWorld 管理接口', () => {
  it('添加、移除与查找物体', () => {
    const world = new MechanicsWorld();
    expect(world.size).toBe(0);
    world.addBody({ id: 'a', massKg: 1, surface: trackSurface() });
    expect(world.size).toBe(1);
    expect(world.ids).toEqual(['a']);
    expect(() => world.addBody({ id: 'a', massKg: 2, surface: trackSurface() })).toThrow(
      /已存在/,
    );
    expect(world.getSnapshot('missing')).toBeUndefined();
    expect(world.getState('missing')).toBeUndefined();
    expect(world.getSpec('missing')).toBeUndefined();
    expect(world.removeBody('missing')).toBe(false);
    expect(world.removeBody('a')).toBe(true);
    expect(world.size).toBe(0);
    expect(world.snapshots()).toEqual([]);
  });

  it('拒绝非法的质量、摩擦因数与初始状态', () => {
    const world = new MechanicsWorld();
    expect(() =>
      world.addBody({ id: 'bad-mass', massKg: 0, surface: trackSurface() }),
    ).toThrow(RangeError);
    expect(() =>
      world.addBody({ id: 'bad-friction', massKg: 1, surface: { angleRad: 0, staticFriction: -0.1, kineticFriction: 0 } }),
    ).toThrow(RangeError);
    expect(() =>
      world.addBody({ id: 'bad-state', massKg: 1, surface: trackSurface(), positionM: Number.NaN }),
    ).toThrow(RangeError);
    expect(world.size).toBe(0);
    expect(() => new MechanicsWorld([], { maxFrameS: 0 })).toThrow(RangeError);
    expect(() => new MechanicsWorld([], { maxSubStepS: -1 })).toThrow(RangeError);
  });

  it('updateSpec 修改摩擦或质量后受力与运动随之改变', () => {
    const world = new MechanicsWorld([
      {
        id: 'block',
        massKg: 2,
        surface: trackSurface(INCLINE_ANGLE_RAD, FRICTION_WOOD),
      },
    ]);
    expect(world.getSnapshot('block')?.forces.atRest).toBe(true);

    world.updateSpec('block', {
      surface: { angleRad: INCLINE_ANGLE_RAD, staticFriction: 0.1, kineticFriction: 0.08 },
    });
    expect(world.getSnapshot('block')?.forces.atRest).toBe(false);
    const acceleration =
      -DEFAULT_GRAVITY * (Math.sin(INCLINE_ANGLE_RAD) - 0.08 * Math.cos(INCLINE_ANGLE_RAD));
    for (let i = 0; i < 30; i++) world.step(1 / 60);
    expect(world.getState('block')?.velocityMps ?? 0).toBeCloseTo(acceleration * 0.5, 5);

    const spec = world.getSpec('block');
    expect(spec?.surface.kineticFriction).toBe(0.08);

    // 换质量后受力加速度按新质量计算
    world.setState('block', { positionM: 0, velocityMps: 0 });
    world.updateSpec('block', {
      massKg: 4,
      surface: { angleRad: 0, staticFriction: 0, kineticFriction: 0 },
      appliedForceN: 8,
    });
    expect(world.getSnapshot('block')?.forces.accelerationMps2).toBeCloseTo(2, 9);

    // 非法修改被拒绝且保持原参数
    expect(() => world.updateSpec('block', { massKg: -1 })).toThrow(RangeError);
    expect(world.getSpec('block')?.massKg).toBe(4);
    expect(() => world.updateSpec('missing', { massKg: 1 })).toThrow(/不存在/);
  });

  it('updateSpec 可以用 null 拆除弹簧', () => {
    const world = new MechanicsWorld([
      {
        id: 'cart',
        massKg: 1,
        surface: trackSurface(),
        spring: springAttachment(0, 50, 0.1),
        positionM: 0.2,
      },
    ]);
    expect(world.getSnapshot('cart')?.forces.springForceN).toBeCloseTo(-5, 9);
    world.updateSpec('cart', { spring: null });
    expect(world.getSnapshot('cart')?.forces.springForceN).toBe(0);
    expect(world.getSpec('cart')?.spring).toBeUndefined();
  });

  it('setState 可重置运动状态用于重新播放', () => {
    const world = new MechanicsWorld([
      {
        id: 'cart',
        massKg: 1,
        surface: trackSurface(),
        appliedForceN: 2,
      },
    ]);
    world.step(0.5);
    expect(world.getState('cart')?.velocityMps ?? 0).toBeGreaterThan(0);
    world.setState('cart', { positionM: 0, velocityMps: 0 });
    expect(world.getState('cart')).toEqual({ positionM: 0, velocityMps: 0 });
    expect(() => world.setState('cart', { positionM: Number.POSITIVE_INFINITY })).toThrow(
      RangeError,
    );
    expect(() => world.setState('missing', { positionM: 0 })).toThrow(/不存在/);
  });

  it('参数副本与快照互不影响内部状态', () => {
    const world = new MechanicsWorld([
      { id: 'a', massKg: 1, surface: trackSurface(), positionM: 0.5 },
    ]);
    const spec = world.getSpec('a');
    if (spec) {
      spec.massKg = 99;
      spec.surface.angleRad = 1;
      spec.surface.staticFriction = 5;
    }
    expect(world.getSpec('a')?.massKg).toBe(1);
    expect(world.getSpec('a')?.surface.angleRad).toBe(0);

    const snapshot = world.getSnapshot('a');
    if (snapshot) snapshot.positionM = 99;
    expect(world.getState('a')?.positionM).toBe(0.5);

    const list = world.snapshots();
    expect(list).toHaveLength(1);
    expect(list[0]?.forces.normalForceN).toBeCloseTo(DEFAULT_GRAVITY, 12);
  });
});
