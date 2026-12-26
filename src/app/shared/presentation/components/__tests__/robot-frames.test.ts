import { blendAt, poseFrameAt } from '../robot-frames';

describe('cuadros del robot', () => {
  it('una pose que va y vuelve empieza y termina en el medio, sin saltos', () => {
    const seen = Array.from({ length: 481 }, (_, i) => poseFrameAt(i / 480, 25, true));
    expect(seen[0]).toBe(12);
    expect(seen[480]).toBe(12);
    expect(Math.min(...seen)).toBe(0);
    expect(Math.max(...seen)).toBe(24);
    seen.slice(1).forEach((f, i) => expect(Math.abs(f - seen[i])).toBeLessThanOrEqual(1));
  });

  it('las demás recorren la hoja en orden y vuelven al primer cuadro', () => {
    expect([0, 0.5, 0.999, 1, 4].map((c) => poseFrameAt(c, 48, false))).toEqual([0, 24, 47, 0, 0]);
  });

  it('mezcla los dos ángulos vecinos y no se sale de la hoja', () => {
    const yaw = { max: 42, step: 3.5, count: 25 };
    expect(blendAt(0, yaw)).toEqual({ from: 12, to: 13, mix: 0 });
    expect(blendAt(1.75, yaw)).toEqual({ from: 12, to: 13, mix: 0.5 });
    expect(blendAt(90, yaw)).toEqual({ from: 24, to: 24, mix: 0 });
    expect(blendAt(-90, yaw)).toEqual({ from: 0, to: 1, mix: 0 });
  });
});
