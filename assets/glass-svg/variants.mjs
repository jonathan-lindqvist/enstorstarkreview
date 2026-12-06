// Every SVG the build writes. `fill` is the liquid height as a share of the glass, 0 to 1.
// 0-3 match the rating image names in static/rating-glass/. Only fill 1 gets the overflowing foam.
export const variants = [
	{ name: '0', fill: 0 },
	{ name: '1', fill: 1 / 3 },
	{ name: '2', fill: 2 / 3 },
	{ name: '3', fill: 1 }
];
