import { project, rubberband } from '../gesture';

describe('gestos', () => {
  it('un lanzamiento llega más lejos cuanto más rápido, y conserva el sentido', () => {
    expect(project(0)).toBe(0);
    expect(project(800)).toBeCloseTo(399.2);
    expect(project(-800)).toBeCloseTo(-399.2);
  });

  it('el borde cede cada vez menos y no pasa de su límite', () => {
    expect(rubberband(0, 100)).toBe(0);
    const [a, b, c] = [50, 100, 150].map((d) => rubberband(d, 100));
    expect(b - a).toBeGreaterThan(c - b);
    expect(rubberband(100_000, 100)).toBeLessThan(100);
    expect(rubberband(-50, 100)).toBeCloseTo(-a);
  });
});
