'use strict';

const { allocateByWeights, percentages } = require('../../src/utils/money');

describe('allocateByWeights', () => {
  test('parts always add up to the total', () => {
    for (const total of [1, 7, 100, 999, 45000, 123457]) {
      for (const w of [[1, 1, 1], [60, 30, 10], [0.6, 0.4], [35, 55, 10], [1]]) {
        const parts = allocateByWeights(total, w);
        expect(parts.reduce((a, b) => a + b, 0)).toBe(total);
        parts.forEach((p) => expect(Number.isInteger(p)).toBe(true));
      }
    }
  });

  test('splits proportionally', () => {
    expect(allocateByWeights(45000, [60, 30, 10])).toEqual([27000, 13500, 4500]);
    expect(allocateByWeights(100, [1, 1, 1])).toEqual([34, 33, 33]); // tie goes to the earlier index
  });

  test('zero weights get nothing', () => {
    expect(allocateByWeights(1000, [0, 100, 0])).toEqual([0, 1000, 0]);
  });

  test('zero total or zero weight sum gives zeros', () => {
    expect(allocateByWeights(0, [1, 2])).toEqual([0, 0]);
    expect(allocateByWeights(100, [0, 0])).toEqual([0, 0]);
  });

  test('rejects non-integer or negative totals', () => {
    expect(() => allocateByWeights(10.5, [1])).toThrow(RangeError);
    expect(() => allocateByWeights(-1, [1])).toThrow(RangeError);
  });
});

describe('percentages', () => {
  test('one decimal, sums to exactly 100', () => {
    const p = percentages([16200, 10800, 8100, 5400, 4500]);
    expect(p).toEqual([36, 24, 18, 12, 10]);
    const q = percentages([1, 1, 1]);
    expect(q.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 10);
    expect(q).toEqual([33.4, 33.3, 33.3]);
  });

  test('all zero amounts give zeros', () => {
    expect(percentages([0, 0])).toEqual([0, 0]);
  });
});
