import { Scene } from '../../src/core/scene';
import { DEFAULT_GRAVITY } from '../../src/mechanics/forces';
import { trackToWorldCm } from '../../src/mechanics/binding';
import { MechanicsSimulation } from '../../src/mechanics/simulation';
import { INCLINE_ANGLE_RAD, MECHANICS_DEFS } from '../../src/modules/mechanics/items';

function advance(sim: MechanicsSimulation, seconds: number, dt = 1 / 60): void {
  const steps = Math.round(seconds / dt);
  for (let i = 0; i < steps; i += 1) sim.update(dt);
}

/** 在斜面坡面上方一个半高位置放置物体（局部 x 为距斜面中心沿宽度的偏移）。 */
function placeOnSlope(
  scene: Scene,
  inclineX: number,
  inclineY: number,
  localX: number,
  bodyDefId: string,
  inclineRotation = 0,
) {
  const def = MECHANICS_DEFS[bodyDefId];
  if (!def) throw new Error(`缺少物品定义：${bodyDefId}`);
  const alpha = INCLINE_ANGLE_RAD;
  const lx = localX + (def.heightCm / 2) * Math.sin(alpha);
  const ly = (10 / 18) * localX - (def.heightCm / 2) * Math.cos(alpha);
  const cos = Math.cos(inclineRotation);
  const sin = Math.sin(inclineRotation);
  return scene.addItem({
    defId: bodyDefId,
    x: inclineX + lx * cos - ly * sin,
    y: inclineY + lx * sin + ly * cos,
  });
}

describe('力学实验台模拟', () => {
  it('按摆放自动绑定：斜面木块、地面小车与钩码，刻度尺等工具不参与', () => {
    const scene = new Scene();
    scene.addItem({ defId: 'incline', x: -15, y: -1 });
    const block = scene.addItem({ defId: 'block', x: -17.27, y: -3.98, rotation: INCLINE_ANGLE_RAD });
    const cart = scene.addItem({ defId: 'cart', x: 3, y: 10 });
    const weight = scene.addItem({ defId: 'hook-weight', x: 12, y: 7 });
    scene.addItem({ defId: 'spring', x: -9, y: -12 });
    const ruler = scene.addItem({ defId: 'ruler', x: 2, y: -10 });
    const sim = new MechanicsSimulation(scene, MECHANICS_DEFS);

    expect(sim.hasBodies).toBe(true);
    expect(new Set(sim.bodyIds)).toEqual(new Set([block.id, cart.id, weight.id]));
    expect(sim.getBinding(block.id)?.kind).toBe('incline');
    expect(sim.getBinding(cart.id)?.kind).toBe('ground');
    expect(sim.getBinding(weight.id)?.kind).toBe('ground');
    expect(sim.getBinding(ruler.id)).toBeUndefined();
    expect(sim.getReadout(ruler.id)).toBeNull();
  });

  it('静摩擦足够的斜面木块保持静止，播放时时间前进但位置不变', () => {
    const scene = new Scene();
    scene.addItem({ defId: 'incline', x: -15, y: -1 });
    const block = scene.addItem({ defId: 'block', x: -17.27, y: -3.98, rotation: INCLINE_ANGLE_RAD });
    const sim = new MechanicsSimulation(scene, MECHANICS_DEFS);

    const initial = sim.getReadout(block.id);
    expect(initial).not.toBeNull();
    if (!initial) return;
    expect(initial.kind).toBe('incline');
    expect(initial.forces.atRest).toBe(true);
    expect(initial.forces.netForceN).toBe(0);
    const weight = 2 * DEFAULT_GRAVITY;
    expect(initial.forces.gravityAlongN).toBeCloseTo(-weight * Math.sin(INCLINE_ANGLE_RAD), 9);
    expect(initial.forces.frictionN).toBeCloseTo(weight * Math.sin(INCLINE_ANGLE_RAD), 9);
    expect(initial.forces.normalForceN).toBeCloseTo(weight * Math.cos(INCLINE_ANGLE_RAD), 9);
    expect(initial.velocityMps).toBe(0);
    expect(initial.displacementM).toBe(0);

    // 受力与速度向量
    const vectors = sim.getVectors(block.id);
    expect(vectors).not.toBeNull();
    if (vectors) {
      expect(vectors.gravity.y).toBeCloseTo(weight, 9);
      expect(vectors.gravity.x).toBe(0);
      const normal = weight * Math.cos(INCLINE_ANGLE_RAD);
      expect(vectors.normal.x).toBeCloseTo(normal * Math.sin(INCLINE_ANGLE_RAD), 9);
      expect(vectors.normal.y).toBeCloseTo(-normal * Math.cos(INCLINE_ANGLE_RAD), 9);
      expect(vectors.net.x).toBeCloseTo(0, 9);
      expect(vectors.net.y).toBeCloseTo(0, 9);
      expect(vectors.velocity.x).toBeCloseTo(0, 12);
      expect(vectors.velocity.y).toBeCloseTo(0, 12);
    }

    sim.play();
    expect(sim.playing).toBe(true);
    advance(sim, 1);
    expect(sim.timeS).toBeCloseTo(1, 6);
    const after = sim.getReadout(block.id);
    expect(after?.forces.atRest).toBe(true);
    expect(after?.displacementM).toBe(0);
    expect(block.x).toBeCloseTo(-17.27, 9);
    expect(block.y).toBeCloseTo(-3.98, 9);

    sim.pause();
    expect(sim.playing).toBe(false);
    sim.reset();
    expect(sim.timeS).toBe(0);
    expect(sim.playing).toBe(false);
  });

  it('小车在斜面上按 g(sinθ − μk cosθ) 加速下滑，并同步写回场景位置', () => {
    const scene = new Scene();
    scene.addItem({ defId: 'incline', x: 0, y: 0 });
    const cart = placeOnSlope(scene, 0, 0, -3, 'cart');
    const startX = cart.x;
    const startY = cart.y;
    const sim = new MechanicsSimulation(scene, MECHANICS_DEFS);
    expect(sim.getBinding(cart.id)?.kind).toBe('incline');

    const acceleration = DEFAULT_GRAVITY * (Math.sin(INCLINE_ANGLE_RAD) - 0.05 * Math.cos(INCLINE_ANGLE_RAD));
    sim.play();
    advance(sim, 0.2);
    const t = sim.timeS;
    const readout = sim.getReadout(cart.id);
    expect(readout).not.toBeNull();
    if (!readout) return;
    expect(readout.displacementM).toBeCloseTo(-0.5 * acceleration * t * t, 5);
    expect(readout.velocityMps).toBeCloseTo(-acceleration * t, 4);
    expect(readout.accelerationMps2).toBeCloseTo(-acceleration, 4);

    const binding = sim.getBinding(cart.id);
    expect(binding).toBeDefined();
    if (binding) {
      const expected = trackToWorldCm(binding, readout.positionM);
      expect(cart.x).toBeCloseTo(expected.x, 6);
      expect(cart.y).toBeCloseTo(expected.y, 6);
    }
    // 沿坡面下滑：向右、向下移动
    expect(cart.x).toBeGreaterThan(startX);
    expect(cart.y).toBeGreaterThan(startY);

    sim.reset();
    expect(cart.x).toBeCloseTo(startX, 7);
    expect(cart.y).toBeCloseTo(startY, 7);
    expect(cart.rotation).toBeCloseTo(INCLINE_ANGLE_RAD, 10);
    expect(sim.timeS).toBe(0);
    expect(sim.playing).toBe(false);
  });

  it('水平外力超过最大静摩擦后按牛顿第二定律加速，未超过时被静摩擦锁住', () => {
    const scene = new Scene();
    const block = scene.addItem({ defId: 'block', x: 0, y: 0 });
    const sim = new MechanicsSimulation(scene, MECHANICS_DEFS);

    // 静摩擦上限 0.6 × 2 × 9.8 = 11.76 N，10 N 推不动
    sim.setAppliedForce(block.id, 10);
    sim.play();
    advance(sim, 0.5);
    const held = sim.getReadout(block.id);
    expect(held?.forces.atRest).toBe(true);
    expect(held?.displacementM).toBe(0);
    expect(held?.forces.frictionN).toBeCloseTo(-10, 9);
    expect(held?.forces.netForceN).toBeCloseTo(0, 9);
    expect(held?.forces.appliedForceN).toBe(10);
    sim.reset();

    // 15 N：合力 15 − 0.45 × 2 × 9.8 = 6.18 N，加速度 3.09 m/s²
    const acceleration = (15 - 0.45 * 2 * DEFAULT_GRAVITY) / 2;
    sim.setAppliedForce(block.id, 15);
    sim.play();
    advance(sim, 0.5);
    const t = sim.timeS;
    const moving = sim.getReadout(block.id);
    expect(moving?.velocityMps).toBeCloseTo(acceleration * t, 4);
    expect(moving?.displacementM).toBeCloseTo(0.5 * acceleration * t * t, 5);
    expect(moving?.forces.frictionN).toBeCloseTo(-0.45 * 2 * DEFAULT_GRAVITY, 9);
    expect(block.x).toBeCloseTo(100 * (moving?.positionM ?? Number.NaN), 6);
    expect(block.y).toBeCloseTo(0, 9);
  });

  it('水平弹簧振子做简谐运动，摩擦置零时机械能守恒', () => {
    const scene = new Scene();
    const spring = scene.addItem({ defId: 'spring', x: 0, y: 0 });
    const cart = scene.addItem({ defId: 'cart', x: 12, y: 0 });
    const sim = new MechanicsSimulation(scene, MECHANICS_DEFS);

    const binding = sim.getBinding(cart.id);
    expect(binding?.kind).toBe('horizontal-spring');
    expect(binding?.spring?.itemId).toBe(spring.id);
    const initial = sim.getReadout(cart.id);
    expect(initial?.springExtensionM).toBeCloseTo(0.04, 9);

    const vectors = sim.getVectors(cart.id);
    expect(vectors?.spring.x).toBeCloseTo(-2, 9);
    expect(vectors?.spring.y).toBeCloseTo(0, 9);
    expect(vectors?.gravity.y).toBeCloseTo(DEFAULT_GRAVITY, 9);
    expect(vectors?.normal.y).toBeCloseTo(-DEFAULT_GRAVITY, 9);
    // 默认小车与台面的动摩擦 0.05：摩擦力 μk·m g = 0.49 N 反向，合力 −2 + 0.49 = −1.51 N
    expect(vectors?.net.x).toBeCloseTo(-1.51, 9);

    sim.setFriction(cart.id, { staticFriction: 0, kineticFriction: 0 });
    expect(sim.getVectors(cart.id)?.net.x).toBeCloseTo(-2, 9);
    sim.play();
    advance(sim, 0.1);
    const omega = Math.sqrt(50);
    const t = sim.timeS;
    const readout = sim.getReadout(cart.id);
    expect(readout?.positionM).toBeCloseTo(0.08 + 0.04 * Math.cos(omega * t), 3);
    expect(readout?.velocityMps).toBeCloseTo(-0.04 * omega * Math.sin(omega * t), 3);
    expect(cart.x).toBeCloseTo((readout?.positionM ?? Number.NaN) * 100, 6);
    expect(cart.y).toBeCloseTo(0, 9);

    // 回到初始位置后释放
    sim.reset();
    expect(cart.x).toBeCloseTo(12, 7);
    expect(cart.y).toBeCloseTo(0, 9);
    const resetReadout = sim.getReadout(cart.id);
    expect(resetReadout?.positionM).toBeCloseTo(0.12, 9);
    expect(resetReadout?.velocityMps).toBe(0);
    expect(resetReadout?.positionM).toBeCloseTo(0.08 + resetReadout!.springExtensionM!, 9);
    expect(readout?.springExtensionM).not.toBeNull();
  });

  it('竖直悬挂的钩码在平衡位置伸长 mg/k，从原长释放后向下加速', () => {
    const scene = new Scene();
    scene.addItem({ defId: 'spring', x: 0, y: 0 });
    const weight = scene.addItem({ defId: 'hook-weight', x: 0.5, y: 17.8 });
    const sim = new MechanicsSimulation(scene, MECHANICS_DEFS);
    const binding = sim.getBinding(weight.id);
    expect(binding?.kind).toBe('vertical-spring');
    expect(binding?.angleRad).toBeCloseTo(Math.PI / 2, 12);

    const readout = sim.getReadout(weight.id);
    expect(readout?.springExtensionM).toBeCloseTo(0.098, 6);
    expect(readout?.forces.springForceN).toBeCloseTo(4.9, 5);
    expect(Math.abs(readout?.forces.netForceN ?? 1)).toBeLessThan(1e-6);
    expect(readout?.forces.normalForceN ?? 1).toBeLessThan(1e-6);

    sim.play();
    advance(sim, 1);
    const held = sim.getReadout(weight.id);
    expect(Math.abs(held?.velocityMps ?? 1)).toBeLessThan(1e-6);
    expect(weight.y).toBeCloseTo(17.8, 6);
    expect(weight.x).toBeCloseTo(0.5, 9);

    // 从原长 8 cm 处静止释放：重力大于弹力，向下加速，速度沿 −t 为负
    const scene2 = new Scene();
    scene2.addItem({ defId: 'spring', x: 0, y: 0 });
    const weight2 = scene2.addItem({ defId: 'hook-weight', x: 0, y: 8 });
    const sim2 = new MechanicsSimulation(scene2, MECHANICS_DEFS);
    sim2.play();
    advance(sim2, 0.15);
    const falling = sim2.getReadout(weight2.id);
    expect(falling?.velocityMps ?? 0).toBeLessThan(0);
    expect(weight2.y).toBeGreaterThan(9);
    expect(falling?.springExtensionM ?? -1).toBeGreaterThan(0);
  });

  it('初速度在重置后保留：光滑水平面上匀速运动，重置回到起点', () => {
    const scene = new Scene();
    const cart = scene.addItem({ defId: 'cart', x: 0, y: 0 });
    const sim = new MechanicsSimulation(scene, MECHANICS_DEFS);
    sim.setFriction(cart.id, { staticFriction: 0, kineticFriction: 0 });
    sim.setInitialVelocity(cart.id, 2);
    expect(sim.getOverrides(cart.id)?.initialVelocityMps).toBe(2);

    sim.play();
    advance(sim, 0.5);
    const moving = sim.getReadout(cart.id);
    expect(moving?.velocityMps).toBeCloseTo(2, 9);
    expect(moving?.displacementM).toBeCloseTo(1, 6);
    expect(cart.x).toBeCloseTo(100, 6);

    sim.reset();
    expect(sim.timeS).toBe(0);
    expect(sim.playing).toBe(false);
    expect(cart.x).toBeCloseTo(0, 9);
    const afterReset = sim.getReadout(cart.id);
    expect(afterReset?.velocityMps).toBeCloseTo(2, 9);
    expect(afterReset?.displacementM).toBe(0);

    sim.play();
    advance(sim, 0.25);
    expect(sim.getReadout(cart.id)?.displacementM).toBeCloseTo(0.5, 6);
    expect(cart.x).toBeCloseTo(50, 6);
  });

  it('移动或增删相关器材时暂停并回到 t = 0 重新绑定，移动无关工具不打断模拟', () => {
    const scene = new Scene();
    const cart = scene.addItem({ defId: 'cart', x: 0, y: 0 });
    const ruler = scene.addItem({ defId: 'ruler', x: 50, y: 50 });
    const sim = new MechanicsSimulation(scene, MECHANICS_DEFS);

    sim.play();
    advance(sim, 0.1);
    const before = sim.timeS;
    expect(before).toBeGreaterThan(0.05);

    // 刻度尺与力学绑定无关
    scene.moveItem(ruler.id, 55, 55);
    sim.update(1 / 60);
    expect(sim.playing).toBe(true);
    expect(sim.timeS).toBeGreaterThan(before);

    // 拖动小车本身：暂停、计时归零并按新位置重新绑定
    scene.moveItem(cart.id, 10, 5);
    sim.update(1 / 60);
    expect(sim.playing).toBe(false);
    expect(sim.timeS).toBe(0);
    const moved = sim.getReadout(cart.id);
    expect(moved?.positionM).toBeCloseTo(0.1, 9);
    expect(moved?.displacementM).toBe(0);

    // 在小车附近加入斜面后，小车自动改绑到斜面并贴合坡面朝向
    scene.addItem({ defId: 'incline', x: 10, y: 8 });
    sim.update(1 / 60);
    expect(sim.getBinding(cart.id)?.kind).toBe('incline');
    expect(cart.rotation).toBeCloseTo(INCLINE_ANGLE_RAD, 10);

    // 移除斜面：回到水平地面并摆正
    const incline = scene.listItems().find((item) => item.defId === 'incline');
    expect(incline).toBeDefined();
    if (incline) scene.removeItem(incline.id);
    sim.update(1 / 60);
    expect(sim.getBinding(cart.id)?.kind).toBe('ground');
    expect(cart.rotation).toBe(0);
  });

  it('拖放到弹簧旁自动建立弹簧连接', () => {
    const scene = new Scene();
    const spring = scene.addItem({ defId: 'spring', x: 0, y: 0 });
    const cart = scene.addItem({ defId: 'cart', x: 5, y: 5 });
    const sim = new MechanicsSimulation(scene, MECHANICS_DEFS);
    expect(sim.getBinding(cart.id)?.kind).toBe('ground');

    scene.moveItem(cart.id, 10, 0);
    sim.update(1 / 60);
    const binding = sim.getBinding(cart.id);
    expect(binding?.kind).toBe('horizontal-spring');
    expect(binding?.spring?.itemId).toBe(spring.id);
    expect(sim.getBinding(cart.id)?.targetRotationRad).toBe(0);
  });

  it('参数覆盖在重建绑定后保留并立即生效', () => {
    const scene = new Scene();
    const block = scene.addItem({ defId: 'block', x: 0, y: 0 });
    const sim = new MechanicsSimulation(scene, MECHANICS_DEFS);
    sim.setAppliedForce(block.id, 5);
    sim.setFriction(block.id, { staticFriction: 0.1, kineticFriction: 0.08 });
    sim.setInitialVelocity(block.id, 0.5);

    scene.moveItem(block.id, 20, 0);
    sim.update(1 / 60);
    expect(sim.getOverrides(block.id)).toEqual({
      appliedForceN: 5,
      initialVelocityMps: 0.5,
      staticFriction: 0.1,
      kineticFriction: 0.08,
    });
    const readout = sim.getReadout(block.id);
    expect(readout?.appliedForceN).toBe(5);
    expect(readout?.staticFriction).toBe(0.1);
    expect(readout?.kineticFriction).toBe(0.08);
    expect(readout?.velocityMps).toBe(0.5);
    expect(readout?.forces.frictionN).toBeCloseTo(-0.08 * 2 * DEFAULT_GRAVITY, 9);
    expect(readout?.forces.netForceN).toBeCloseTo(5 - 0.08 * 2 * DEFAULT_GRAVITY, 9);
    expect(block.x).toBeCloseTo(20, 9);
  });

  it('非法参数与非力学物品抛出 RangeError；没有力学物体时也能安全推进', () => {
    const scene = new Scene();
    const cart = scene.addItem({ defId: 'cart', x: 0, y: 0 });
    const ruler = scene.addItem({ defId: 'ruler', x: 50, y: 50 });
    const sim = new MechanicsSimulation(scene, MECHANICS_DEFS);
    expect(() => sim.setAppliedForce(cart.id, Number.NaN)).toThrow(RangeError);
    expect(() => sim.setInitialVelocity(cart.id, Number.POSITIVE_INFINITY)).toThrow(RangeError);
    expect(() => sim.setFriction(cart.id, { staticFriction: -0.1 })).toThrow(RangeError);
    expect(() => sim.setFriction(cart.id, { kineticFriction: 2.5 })).toThrow(RangeError);
    expect(() => sim.setAppliedForce('missing', 1)).toThrow(RangeError);
    expect(() => sim.setAppliedForce(ruler.id, 1)).toThrow(RangeError);
    sim.destroy();

    const emptyScene = new Scene();
    emptyScene.addItem({ defId: 'ruler', x: 0, y: 0 });
    const emptySim = new MechanicsSimulation(emptyScene, MECHANICS_DEFS);
    expect(emptySim.hasBodies).toBe(false);
    expect(emptySim.bodyIds).toEqual([]);
    emptySim.toggle();
    expect(emptySim.playing).toBe(true);
    emptySim.update(0.05);
    expect(emptySim.timeS).toBeCloseTo(0.05, 9);
    emptySim.toggle();
    expect(emptySim.playing).toBe(false);
    const frozen = emptySim.timeS;
    emptySim.update(0.05);
    expect(emptySim.timeS).toBe(frozen);
  });
});
