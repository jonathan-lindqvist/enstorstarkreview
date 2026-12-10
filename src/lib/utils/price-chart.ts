import type { PriceValueBar } from './price-value';

const RATINGS = [5, 4, 3, 2, 1, 0] as const;
const PLOT_LEFT = 34;
const PLOT_TOP = 12;
const ROW_HEIGHT = 40;
const PLOT_BOTTOM = PLOT_TOP + ROW_HEIGHT * RATINGS.length;
const DEFAULT_MIN_KR_PER_CL = 0.7;
const DEFAULT_MAX_KR_PER_CL = 3;
const LANE_OFFSETS = [0, -11, 11, -5.5, 5.5, -16.5, 16.5, -20, 20];
const SINGLE_DOT_RADIUS = 4.5;
const SAME_LANE_GAP = 13;
const GROUP_DOT_PADDING = 2;

export interface PriceChartGroup {
	key: string;
	bars: readonly PriceValueBar[];
	krPerCl: number;
	valueRating: number;
	gateRating: number;
	distance: number;
	radius: number;
}

interface PriceChartDot {
	group: PriceChartGroup;
	cx: number;
	cy: number;
}

export const groupPriceChartBars = (bars: readonly PriceValueBar[]): PriceChartGroup[] => {
	const byCoordinates = new Map<string, PriceValueBar[]>();
	for (const bar of bars) {
		const key = `${bar.krPerCl}/${bar.valueRating}`;
		const matches = byCoordinates.get(key);
		if (matches) matches.push(bar);
		else byCoordinates.set(key, [bar]);
	}
	return Array.from(byCoordinates, ([key, bars]) => {
		const { krPerCl, valueRating, gateRating, distance } = bars[0];
		return {
			key,
			bars,
			krPerCl,
			valueRating,
			gateRating,
			distance,
			radius:
				bars.length === 1 ? SINGLE_DOT_RADIUS : Math.max(8, String(bars.length).length * 3 + 3)
		};
	}).sort((a, b) => a.krPerCl - b.krPerCl || b.radius - a.radius);
};

const rowCenter = (rating: number) => PLOT_TOP + (RATINGS[0] - rating + 0.5) * ROW_HEIGHT;

const getTicks = (min: number, max: number, plotWidth: number) => {
	const rawStep = (max - min) / (plotWidth < 150 ? 3 : 5);
	const magnitude = 10 ** Math.floor(Math.log10(rawStep));
	const step = ([1, 2, 5].find((factor) => factor * magnitude >= rawStep) ?? 10) * magnitude;
	const start = Math.ceil(min / step);
	const end = Math.floor(max / step);
	return Array.from({ length: end - start + 1 }, (_, index) => (start + index) * step);
};

const placeDots = (
	groups: readonly PriceChartGroup[],
	x: (krPerCl: number) => number,
	maxDotRadius: number
): PriceChartDot[] => {
	const lastByRating: Partial<Record<number, number[]>> = {};
	const placed: PriceChartDot[] = [];
	const neighborDistance = maxDotRadius * 2 + GROUP_DOT_PADDING;
	let firstNearby = 0;
	for (const group of groups) {
		const { krPerCl, valueRating, radius } = group;
		const cx = x(krPerCl);
		const center = rowCenter(valueRating);
		const lastInLane = (lastByRating[valueRating] ??= []);
		while (firstNearby < placed.length && cx - placed[firstNearby].cx >= neighborDistance) {
			firstNearby += 1;
		}
		const neighbors = placed
			.slice(firstNearby)
			.filter((dot) => radius > SINGLE_DOT_RADIUS || dot.group.radius > SINGLE_DOT_RADIUS);
		let chosen = 0;
		let bestClearance = -Infinity;
		for (const [lane, offset] of LANE_OFFSETS.entries()) {
			const cy = center + offset;
			let clearance = cx - (lastInLane[lane] ?? -Infinity) - SAME_LANE_GAP;
			for (const dot of neighbors) {
				const gap =
					Math.hypot(cx - dot.cx, cy - dot.cy) - radius - dot.group.radius - GROUP_DOT_PADDING;
				clearance = Math.min(clearance, gap);
			}
			if (clearance > bestClearance) {
				chosen = lane;
				bestClearance = clearance;
			}
			if (clearance >= 0) break;
		}
		lastInLane[chosen] = cx;
		placed.push({ group, cx, cy: center + LANE_OFFSETS[chosen] });
	}
	return placed;
};

// Groups from groupPriceChartBars arrive in ascending kr/cl order for the placement sweep.
export const layoutPriceChart = (groups: readonly PriceChartGroup[], availableWidth: number) => {
	const min = Math.min(DEFAULT_MIN_KR_PER_CL, groups[0]?.krPerCl ?? DEFAULT_MIN_KR_PER_CL);
	const max = Math.max(DEFAULT_MAX_KR_PER_CL, groups.at(-1)?.krPerCl ?? DEFAULT_MAX_KR_PER_CL);
	const maxDotRadius = groups.reduce((maxRadius, { radius }) => Math.max(maxRadius, radius), 0);
	const marginRight = Math.max(14, maxDotRadius + 7);
	const plotWidth = Math.max(120, availableWidth - PLOT_LEFT - marginRight);
	const plotRight = PLOT_LEFT + plotWidth;
	const x = (krPerCl: number) => PLOT_LEFT + ((krPerCl - min) / (max - min)) * plotWidth;
	return {
		width: plotRight + marginRight,
		height: PLOT_BOTTOM + 42,
		plotLeft: PLOT_LEFT,
		plotRight,
		plotBottom: PLOT_BOTTOM,
		rowHeight: ROW_HEIGHT,
		ratings: RATINGS,
		domain: { min, max },
		ticks: getTicks(min, max, plotWidth),
		x,
		rowCenter,
		dots: placeDots(groups, x, maxDotRadius)
	};
};
