import { Scene } from '../../src/core/scene';
import {
  INCLINE_MIN_ABOVE_CM,
  buildMechanicsBindings,
  contactFrictionFor,
  trackToWorldCm,
  worldToTrackM,
} from '../../src/mechanics/binding';
import { FRICTION_CART, FRICTION_WOOD } from '../../src/mechanics/presets';
import {
  INCLINE_ANGLE_RAD,
  MECHANICS_DEFS,
  getMechanicsItemDef,
} from '../../src/modules/mechanics/items';

function bind(scene: Scene) {
  return buildMechanicsBindings(scene.listItems(), MECHANICS_DEFS);
}

describe('场景到力学轨道的绑定', () => {
  it('无接触面时按水平地面处理，轨道坐标与位置可互相换算', () => {
    const scene = new Scene();
    scene.addItem({ defId: 'cart', x: 3, y: 10 });
    const [binding] = bind(scene);
    expect(binding).toBeDefined();
    if (!binding) return;
    expect(binding.kind).toBe('ground');
    expect(binding.angleRad).toBe(0);
    expect(binding.ux).toBeCloseTo(1, 12);
    expect(binding.uy).toBeCloseTo(0, 12);
    expect(binding.nx).toBeCloseTo(0, 12);
    expect(binding.ny).toBeCloseTo(-1, 12);
    expect(binding.friction).toEqual(FRICTION_CART);
    expect(binding.targetRotationRad).toBe(0);
    expect(binding.spring).toBeUndefined();

    const s = worldToTrackM(binding, 3, 10);
    expect(s).toBeCloseTo(0.03, 12);
    const world = trackToWorldCm(binding, s);
    expect(world.x).toBeCloseTo(3, 9);
    expect(world.y).toBeCloseTo(10, 9);
    // 轨道 +t 向右：s 增大 1 cm，世界 x 增加 1 cm，y 不变
    const moved = trackToWorldCm(binding, s + 0.01);
    expect(moved.x).toBeCloseTo(4, 9);
    expect(moved.y).toBeCloseTo(10, 9);
  });

  it('斜面上的木块绑定到斜面，倾角、朝向与摩擦取斜面几何与木块接触面', () => {
    const scene = new Scene();
    scene.addItem({ defId: 'incline', x: -15, y: -1 });
    const block = scene.addItem({ defId: 'block', x: -17.27, y: -3.98, rotation: INCLINE_ANGLE_RAD });
    const bindings = bind(scene);
    expect(bindings).toHaveLength(1);
    const binding = bindings[0];
    expect(binding?.itemId).toBe(block.id);
    expect(binding?.kind).toBe('incline');
    expect(binding?.angleRad).toBeCloseTo(INCLINE_ANGLE_RAD, 10);
    expect(binding?.targetRotationRad).toBeCloseTo(INCLINE_ANGLE_RAD, 10);
    expect(binding?.friction).toEqual(FRICTION_WOOD);
    expect(binding?.massKg).toBe(2);
    if (!binding) return;

    // 初始位置在轨道上的投影能还原原坐标
    const s0 = worldToTrackM(binding, block.x, block.y);
    const back = trackToWorldCm(binding, s0);
    expect(back.x).toBeCloseTo(block.x, 9);
    expect(back.y).toBeCloseTo(block.y, 9);

    // 沿轨道向下滑 1 cm：s 减小，世界坐标朝右下方移动
    const downhill = trackToWorldCm(binding, s0 - 0.01);
    expect(downhill.x).toBeCloseTo(block.x + Math.cos(INCLINE_ANGLE_RAD), 8);
    expect(downhill.y).toBeCloseTo(block.y + Math.sin(INCLINE_ANGLE_RAD), 8);
    void INCLINE_MIN_ABOVE_CM;
  });

  it('旋转后的斜面仍按坡面方向绑定并贴合朝向', () => {
    const rotation = 0.2;
    const scene = new Scene();
    scene.addItem({ defId: 'incline', x: 4, y: 6, rotation });
    // 取斜面局部坐标中的坡面点 (3, 3*10/18) 并沿法向抬高木块半高 1.5 cm
    const alpha = INCLINE_ANGLE_RAD;
    const localX = 3 + 1.5 * Math.sin(alpha);
    const localY = (10 / 18) * 3 - 1.5 * Math.cos(alpha);
    const cos = Math.cos(rotation);
    const sin = Math.sin(rotation);
    const block = scene.addItem({
      defId: 'block',
      x: 4 + localX * cos - localY * sin,
      y: 6 + localX * sin + localY * cos,
    });
    const [binding] = bind(scene);
    expect(binding?.kind).toBe('incline');
    expect(binding?.angleRad).toBeCloseTo(alpha + rotation, 10);
    expect(binding?.targetRotationRad).toBeCloseTo(alpha + rotation, 10);
    if (!binding) return;
    const s0 = worldToTrackM(binding, block.x, block.y);
    const back = trackToWorldCm(binding, s0);
    expect(back.x).toBeCloseTo(block.x, 9);
    expect(back.y).toBeCloseTo(block.y, 9);
  });

  it('离开斜面范围或悬在坡面过高处的物体不绑定到斜面', () => {
    const scene = new Scene();
    scene.addItem({ defId: 'incline', x: 0, y: 0 });
    // 坡面局部最高处上方 5 cm，超过木块半高 + 容差（1.5 + 2.5 = 4 cm）
    scene.addItem({ defId: 'block', x: 0, y: -5 });
    // 斜面左侧之外
    scene.addItem({ defId: 'block', x: -12, y: -2 });
    const bindings = bind(scene);
    expect(bindings.every((binding) => binding.kind === 'ground')).toBe(true);
  });

  it('水平弹簧旁同一直线上的物体连接到弹簧，位于弹簧两侧都可连接', () => {
    const scene = new Scene();
    const spring = scene.addItem({ defId: 'spring', x: 0, y: 0 });
    const rightCart = scene.addItem({ defId: 'cart', x: 12, y: 0.5 });
    const leftCart = scene.addItem({ defId: 'cart', x: -10, y: 0 });
    const farCart = scene.addItem({ defId: 'cart', x: 0, y: 12 });
    const bindings = bind(scene);
    const byId = new Map(bindings.map((binding) => [binding.itemId, binding]));

    const right = byId.get(rightCart.id);
    expect(right?.kind).toBe('horizontal-spring');
    expect(right?.angleRad).toBe(0);
    expect(right?.targetRotationRad).toBe(0);
    expect(right?.friction).toEqual(FRICTION_CART);
    expect(right?.spring).toEqual({
      itemId: spring.id,
      anchorM: 0,
      stiffnessNPerM: 50,
      naturalLengthM: 0.08,
      anchorXCm: 0,
      anchorYCm: 0,
    });
    expect(worldToTrackM(right!, 12, 0.5)).toBeCloseTo(0.12, 12);
    const mapped = trackToWorldCm(right!, 0.12);
    expect(mapped.x).toBeCloseTo(12, 9);
    expect(mapped.y).toBeCloseTo(0.5, 9);

    const left = byId.get(leftCart.id);
    expect(left?.kind).toBe('horizontal-spring');
    expect(worldToTrackM(left!, -10, 0)).toBeCloseTo(-0.1, 12);

    // 竖直方向偏移 0.5 cm 超过横向容差 2.4 cm 内的弹簧？此处 x=0 与弹簧同列、在下方 → 竖直悬挂
    expect(byId.get(farCart.id)?.kind).toBe('vertical-spring');
  });

  it('弹簧正下方的物体竖直悬挂，轨道向上为正、法向保持水平偏置', () => {
    const scene = new Scene();
    const spring = scene.addItem({ defId: 'spring', x: 2, y: -3 });
    const weight = scene.addItem({ defId: 'hook-weight', x: 2.5, y: 9 });
    const [binding] = bind(scene);
    expect(binding?.itemId).toBe(weight.id);
    expect(binding?.kind).toBe('vertical-spring');
    expect(binding?.angleRad).toBeCloseTo(Math.PI / 2, 12);
    expect(binding?.ux).toBeCloseTo(0, 12);
    expect(binding?.uy).toBeCloseTo(-1, 12);
    expect(binding?.nx).toBeCloseTo(1, 12);
    expect(binding?.ny).toBeCloseTo(0, 12);
    expect(binding?.friction).toEqual(FRICTION_WOOD);
    expect(binding?.spring?.itemId).toBe(spring.id);
    expect(binding?.targetRotationRad).toBe(0);
    if (!binding) return;
    expect(worldToTrackM(binding, 2.5, 9)).toBeCloseTo(-0.12, 12);
    const mapped = trackToWorldCm(binding, -0.12);
    expect(mapped.x).toBeCloseTo(2.5, 9);
    expect(mapped.y).toBeCloseTo(9, 9);
    // 向上移动 1 cm：x 不变，y 减小 1 cm
    const up = trackToWorldCm(binding, -0.11);
    expect(up.x).toBeCloseTo(2.5, 9);
    expect(up.y).toBeCloseTo(8, 9);
  });

  it('弹簧连接要求物体位于作用范围内并对齐轴线，超出范围回到水平地面', () => {
    const scene = new Scene();
    scene.addItem({ defId: 'spring', x: 0, y: 0 });
    // 正下方 25 cm：在最大作用距离 8 + 18 = 26 cm 内 → 竖直悬挂
    const near = scene.addItem({ defId: 'hook-weight', x: 0, y: 25 });
    // 正下方 27 cm：超出作用距离 → 地面
    const beyond = scene.addItem({ defId: 'hook-weight', x: 0, y: 27 });
    // 斜下方 (3, 5)：主轴为竖直但横向偏差 3 > 2.4 → 地面
    const offAxis = scene.addItem({ defId: 'hook-weight', x: 3, y: 5 });
    // 弹簧上方 (0, -10)：不悬挂 → 地面
    const above = scene.addItem({ defId: 'hook-weight', x: 0, y: -10 });
    const byId = new Map(bind(scene).map((binding) => [binding.itemId, binding]));
    expect(byId.get(near.id)?.kind).toBe('vertical-spring');
    expect(byId.get(beyond.id)?.kind).toBe('ground');
    expect(byId.get(offAxis.id)?.kind).toBe('ground');
    expect(byId.get(above.id)?.kind).toBe('ground');
  });

  it('多个弹簧时选择距离更近的那个', () => {
    const scene = new Scene();
    scene.addItem({ defId: 'spring', x: 0, y: 0 });
    const lower = scene.addItem({ defId: 'spring', x: 0, y: 12 });
    const weight = scene.addItem({ defId: 'hook-weight', x: 0.4, y: 18 });
    const [binding] = bind(scene);
    // 横向偏差相同（0.4 cm），下方弹簧竖直距离 6 cm，比上方弹簧的 18 cm 更近
    expect(binding?.itemId).toBe(weight.id);
    expect(binding?.kind).toBe('vertical-spring');
    expect(binding?.spring?.itemId).toBe(lower.id);
  });

  it('同时靠近斜面与弹簧时优先贴合斜面', () => {
    const scene = new Scene();
    scene.addItem({ defId: 'incline', x: 0, y: 0 });
    scene.addItem({ defId: 'spring', x: 0, y: 13 });
    // 木块位于斜面坡面上且也在弹簧正上方同一列
    const alpha = INCLINE_ANGLE_RAD;
    const block = scene.addItem({ defId: 'block', x: 0.009, y: 0.021 });
    const binding = bind(scene).find((entry) => entry.itemId === block.id);
    expect(binding?.kind).toBe('incline');
    expect(binding?.spring).toBeUndefined();
    void alpha;
  });

  it('只有带质量定义的物品参与力学绑定，接触面摩擦按器材类型取默认值', () => {
    const scene = new Scene();
    scene.addItem({ defId: 'spring', x: -40, y: -40 });
    scene.addItem({ defId: 'ruler', x: 30, y: 30 });
    scene.addItem({ defId: 'incline', x: 40, y: 40 });
    const block = scene.addItem({ defId: 'block', x: 0, y: 0 });
    const cart = scene.addItem({ defId: 'cart', x: 10, y: 0 });
    const bindings = bind(scene);
    expect(bindings).toHaveLength(2);
    expect(bindings.map((binding) => binding.itemId).sort()).toEqual([block.id, cart.id].sort());
    expect(contactFrictionFor(getMechanicsItemDef('cart')!).staticFriction).toBe(FRICTION_CART.staticFriction);
    expect(contactFrictionFor(getMechanicsItemDef('block')!)).toEqual(FRICTION_WOOD);
    expect(contactFrictionFor(getMechanicsItemDef('hook-weight')!)).toEqual(FRICTION_WOOD);
  });
});
