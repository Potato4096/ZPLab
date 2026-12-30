import { Camera, MAX_PX_PER_CM, MIN_PX_PER_CM, adaptCameraForViewport, benchFitZoom, fitBenchView } from '../../src/render/camera';
import { INITIAL_VIEW } from '../../src/data/bench';

const viewport = { width: 1200, height: 700 };

describe('Camera', () => {
  it('世界坐标与屏幕坐标互逆', () => {
    const camera = new Camera();
    camera.centerX = 4;
    camera.centerY = -3;
    camera.zoom = 12;
    const screen = camera.worldToScreen(10, 5, viewport);
    expect(screen).toEqual({ x: 600 + 6 * 12, y: 350 + 8 * 12 });
    const world = camera.screenToWorld(screen.x, screen.y, viewport);
    expect(world.x).toBeCloseTo(10, 9);
    expect(world.y).toBeCloseTo(5, 9);
  });

  it('以指针位置为锚点缩放时，锚点下的世界坐标保持不动', () => {
    const camera = new Camera();
    camera.centerX = 2;
    camera.centerY = -1;
    camera.zoom = 8;
    const anchor = { x: 320, y: 210 };
    const before = camera.screenToWorld(anchor.x, anchor.y, viewport);
    camera.zoomAt(1.5, anchor.x, anchor.y, viewport);
    const after = camera.screenToWorld(anchor.x, anchor.y, viewport);
    expect(camera.zoom).toBeCloseTo(12, 9);
    expect(after.x).toBeCloseTo(before.x, 9);
    expect(after.y).toBeCloseTo(before.y, 9);
  });

  it('缩放被限制在允许范围内', () => {
    const camera = new Camera();
    camera.zoomAt(1e6, 600, 350, viewport);
    expect(camera.zoom).toBe(MAX_PX_PER_CM);
    camera.zoomAt(1e-6, 600, 350, viewport);
    expect(camera.zoom).toBe(MIN_PX_PER_CM);
  });

  it('setZoom 以给定屏幕点为中心', () => {
    const camera = new Camera();
    camera.zoom = 10;
    const anchor = { x: 100, y: 100 };
    const before = camera.screenToWorld(anchor.x, anchor.y, viewport);
    camera.setZoom(20, anchor.x, anchor.y, viewport);
    const after = camera.screenToWorld(anchor.x, anchor.y, viewport);
    expect(camera.zoom).toBe(20);
    expect(after.x).toBeCloseTo(before.x, 9);
    expect(after.y).toBeCloseTo(before.y, 9);
  });

  it('panBy 让内容跟随指针移动', () => {
    const camera = new Camera();
    camera.zoom = 10;
    const before = camera.worldToScreen(0, 0, viewport);
    camera.panBy(50, -30);
    const after = camera.worldToScreen(0, 0, viewport);
    expect(after.x).toBeCloseTo(before.x + 50, 9);
    expect(after.y).toBeCloseTo(before.y - 30, 9);
  });

  it('fit 将区域居中并完整显示在视口内', () => {
    const camera = new Camera();
    camera.fit(INITIAL_VIEW, viewport, 40);
    const topLeft = camera.worldToScreen(INITIAL_VIEW.minX, INITIAL_VIEW.minY, viewport);
    const bottomRight = camera.worldToScreen(INITIAL_VIEW.maxX, INITIAL_VIEW.maxY, viewport);
    expect(topLeft.x).toBeGreaterThanOrEqual(39.99);
    expect(topLeft.y).toBeGreaterThanOrEqual(39.99);
    expect(bottomRight.x).toBeLessThanOrEqual(viewport.width - 39.99);
    expect(bottomRight.y).toBeLessThanOrEqual(viewport.height - 39.99);
    const center = camera.worldToScreen(0, 0, viewport);
    expect(center.x).toBeCloseTo(600, 6);
    expect(center.y).toBeCloseTo(350, 6);
  });

  it('fitBenchView 让实验台居中并完整显示', () => {
    const camera = new Camera();
    fitBenchView(camera, viewport);
    const center = camera.worldToScreen(0, 0, viewport);
    expect(center.x).toBeCloseTo(600, 6);
    expect(center.y).toBeCloseTo(350, 6);
    const topLeft = camera.worldToScreen(INITIAL_VIEW.minX, INITIAL_VIEW.minY, viewport);
    const bottomRight = camera.worldToScreen(INITIAL_VIEW.maxX, INITIAL_VIEW.maxY, viewport);
    expect(topLeft.x).toBeGreaterThanOrEqual(36 - 0.01);
    expect(topLeft.y).toBeGreaterThanOrEqual(36 - 0.01);
    expect(bottomRight.x).toBeLessThanOrEqual(viewport.width - 36 + 0.01);
    expect(bottomRight.y).toBeLessThanOrEqual(viewport.height - 36 + 0.01);
  });

  it('adaptCameraForViewport 在横竖屏切换后按新视口比例重新适配，画面中心不变', () => {
    const portrait = { width: 390, height: 716 };
    const landscape = { width: 750, height: 300 };
    const camera = new Camera();
    fitBenchView(camera, portrait);
    const before = camera.zoom;
    expect(adaptCameraForViewport(camera, portrait, landscape)).toBe(true);
    // 默认视野下旋转后应恰好等于新视口下的适配缩放
    expect(camera.zoom).toBeCloseTo(benchFitZoom(landscape), 9);
    // 新视口下实验台初始视野完整可见（留白 36 px）
    for (const corner of [
      [INITIAL_VIEW.minX, INITIAL_VIEW.minY],
      [INITIAL_VIEW.maxX, INITIAL_VIEW.maxY],
    ] as const) {
      const p = camera.worldToScreen(corner[0], corner[1], landscape);
      expect(p.x).toBeGreaterThanOrEqual(36 - 0.01);
      expect(p.x).toBeLessThanOrEqual(landscape.width - 36 + 0.01);
      expect(p.y).toBeGreaterThanOrEqual(36 - 0.01);
      expect(p.y).toBeLessThanOrEqual(landscape.height - 36 + 0.01);
    }
    // 用户平移后的画面中心在旋转后保持不动
    camera.centerX = 6;
    camera.centerY = -4;
    expect(adaptCameraForViewport(camera, landscape, portrait)).toBe(true);
    expect(camera.centerX).toBe(6);
    expect(camera.centerY).toBe(-4);
    // 默认视野下再转回竖屏后恢复到原始缩放
    expect(camera.zoom).toBeCloseTo(before, 9);
  });

  it('adaptCameraForViewport 保留用户相对默认视野的缩放倍数，并忽略非法视口', () => {
    const portrait = { width: 390, height: 716 };
    const landscape = { width: 750, height: 300 };
    const camera = new Camera();
    fitBenchView(camera, portrait);
    const relative = 1.5;
    camera.zoom = benchFitZoom(portrait) * relative;
    expect(adaptCameraForViewport(camera, portrait, landscape)).toBe(true);
    expect(camera.zoom / benchFitZoom(landscape)).toBeCloseTo(relative, 9);
    const zoom = camera.zoom;
    expect(adaptCameraForViewport(camera, landscape, { width: 0, height: 300 })).toBe(false);
    expect(adaptCameraForViewport(camera, { width: Number.NaN, height: 300 }, landscape)).toBe(false);
    expect(camera.zoom).toBe(zoom);
  });
});
