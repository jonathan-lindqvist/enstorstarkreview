import { describe, expect, it } from 'vitest';
import { formatKrPerClNumber } from './beer-value';
import { groupPriceChartBars, layoutPriceChart } from './price-chart';
import { comparePriceValues } from './price-value';

const point = (
	slug: string,
	beerPriceKr: number,
	beerVolumeCl?: number | null,
	valueRating = 4
) => ({
	title: slug,
	slug,
	beerPriceKr,
	beerVolumeCl,
	valueRating,
	isHappyHourPrice: false
});

describe('groupPriceChartBars', () => {
	it('groups equal coordinates across serving sizes and assumed volumes', () => {
		const { bars } = comparePriceValues([
			point('40 cl', 72, 40),
			point('missing', 72),
			point('50 cl', 90, 50),
			point('unknown', 72, null),
			point('different rating', 72, 40, 4.25)
		]);
		const groups = groupPriceChartBars(bars);
		expect(groups).toHaveLength(2);
		expect(groups[0]).toMatchObject({ krPerCl: 1.8, valueRating: 4, gateRating: 2, distance: 2 });
		expect(groups[0].bars.map(({ point, assumedVolume }) => [point.slug, assumedVolume])).toEqual([
			['40 cl', false],
			['missing', true],
			['50 cl', false],
			['unknown', true]
		]);
		expect(groups[1].bars.map(({ point }) => point.slug)).toEqual(['different rating']);
	});

	it('keeps distinct ratios separate when their labels round to the same value', () => {
		const { bars } = comparePriceValues([point('first', 200, 199), point('second', 199, 198)]);
		expect(bars[0].krPerCl).not.toBe(bars[1].krPerCl);
		expect(formatKrPerClNumber(bars[0].krPerCl)).toBe(formatKrPerClNumber(bars[1].krPerCl));
		expect(groupPriceChartBars(bars).map(({ bars }) => bars.length)).toEqual([1, 1]);
	});
});

describe('layoutPriceChart', () => {
	it.each([272, 1024])('spaces nearby groups at %i px while keeping each x coordinate', (width) => {
		const { bars } = comparePriceValues([
			point('first', 80, 40),
			point('second', 100, 50),
			point('third', 81, 40),
			point('fourth', 162, 80)
		]);
		const layout = layoutPriceChart(groupPriceChartBars(bars), width);
		const [left, right] = layout.dots;
		expect(layout.width).toBe(width);
		expect(left.cx).toBe(layout.x(80 / 40));
		expect(right.cx).toBe(layout.x(81 / 40));
		expect(left.cy).not.toBe(right.cy);
		expect(Math.hypot(right.cx - left.cx, right.cy - left.cy)).toBeGreaterThanOrEqual(
			left.group.radius + right.group.radius
		);
	});

	it('expands both ends of the scale to fit prices outside the default range', () => {
		const { bars } = comparePriceValues([
			point('high', 160, 40),
			point('low', 12, 40),
			point('middle', 100, 40)
		]);
		const layout = layoutPriceChart(groupPriceChartBars(bars), 327);
		const [low, middle, high] = layout.dots;
		expect(layout.domain).toEqual({ min: 0.3, max: 4 });
		expect(low.cx).toBe(layout.plotLeft);
		expect(high.cx).toBe(layout.plotRight);
		expect((middle.cx - low.cx) / (high.cx - low.cx)).toBeCloseTo((2.5 - 0.3) / (4 - 0.3));
		expect(layout.ticks).toEqual([1, 2, 3, 4]);
	});
});
