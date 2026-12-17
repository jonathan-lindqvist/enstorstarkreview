<script lang="ts">
	import { resolve } from '$app/paths';
	import type { PriceComparisonPoint } from '#lib/types/price-comparison.js';
	import { formatKrPerCl, formatKrPerClNumber } from '#lib/utils/beer-value.js';
	import {
		groupPriceChartBars,
		layoutPriceChart,
		type PriceChartGroup
	} from '#lib/utils/price-chart.js';
	import {
		ASSUMED_BEER_VOLUME_CL,
		comparePriceValues,
		type PriceValueBar
	} from '#lib/utils/price-value.js';

	interface Props {
		points: PriceComparisonPoint[];
	}

	let { points }: Props = $props();

	const dotHitRadius = 9;

	let width = $state(600);
	let previewKey = $state<string | null>(null);
	let selectedKey = $state<string | null>(null);
	let tabStopKey = $state<string | null>(null);

	const comparison = $derived(comparePriceValues(points));
	const groups = $derived(groupPriceChartBars(comparison.bars));
	const layout = $derived(layoutPriceChart(groups, width));
	const dots = $derived(layout.dots);
	const exact = $derived(comparison.bars.filter(({ distance }) => distance === 0).length);
	const near = $derived(comparison.bars.filter(({ distance }) => distance === 1).length);
	const far = $derived(comparison.bars.filter(({ distance }) => distance >= 2).length);

	const gateRange = (from: number, below: number | null) => {
		if (below === null) return `från ${formatKrPerClNumber(from)}`;
		return from === 0
			? `under ${formatKrPerClNumber(below)}`
			: `${formatKrPerClNumber(from)}–${formatKrPerClNumber(below)}`;
	};
	const distanceClass = (distance: number, grouped: boolean) => {
		if (grouped) {
			return distance === 0 ? 'fill-slate-600' : distance === 1 ? 'fill-amber-800' : 'fill-red-700';
		}
		return distance === 0 ? 'fill-slate-500' : distance === 1 ? 'fill-amber-600' : 'fill-red-600';
	};
	const distanceStroke = (distance: number) =>
		distance === 1 ? 'stroke-amber-600' : 'stroke-red-600';
	const describeValue = ({
		krPerCl,
		valueRating,
		gateRating
	}: Pick<PriceValueBar, 'krPerCl' | 'valueRating' | 'gateRating'>) =>
		`${formatKrPerCl(krPerCl)}, betyg ${valueRating.toLocaleString('sv-SE')}, väntat betyg ${gateRating}`;
	const describeServing = (bar: PriceValueBar) =>
		`${bar.point.beerPriceKr} kr för ${bar.point.beerVolumeCl ?? ASSUMED_BEER_VOLUME_CL} cl` +
		`${bar.assumedVolume ? ' (antaget)' : ''}, ${describeValue(bar)}`;
	const describe = (group: PriceChartGroup) =>
		group.bars.length > 1
			? `${group.bars.length} barer, ${describeValue(group)}`
			: `${group.bars[0].point.title}: ${describeServing(group.bars[0])}`;

	const selectedDot = $derived(dots.find(({ group }) => group.key === selectedKey));
	const selectedBars = $derived.by(() => {
		const selected = selectedDot;
		if (!selected) return [];
		if (selected.group.bars.length > 1) return selected.group.bars;
		// Keep nearby reviews reachable when singleton dots share a tap target.
		return dots
			.filter(({ cx, cy }) => Math.hypot(cx - selected.cx, cy - selected.cy) <= dotHitRadius + 3)
			.flatMap(({ group }) => group.bars);
	});
	const detailDot = $derived(selectedDot ?? dots.find(({ group }) => group.key === previewKey));
	const tabbableKey = $derived(
		dots.some(({ group }) => group.key === tabStopKey) ? tabStopKey : dots[0]?.group.key
	);

	function focusDot(key: string) {
		previewKey = key;
		tabStopKey = key;
	}

	function clearPreview(key: string) {
		if (previewKey === key) previewKey = null;
	}

	function selectDot(key: string) {
		selectedKey = selectedKey === key && selectedBars.length > 1 ? null : key;
		tabStopKey = key;
	}

	function handleDotKeydown(event: KeyboardEvent & { currentTarget: SVGGElement }, key: string) {
		if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			selectDot(key);
		}
		if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
			event.preventDefault();
			const { previousElementSibling, nextElementSibling } = event.currentTarget;
			const sibling = event.key === 'ArrowLeft' ? previousElementSibling : nextElementSibling;
			(sibling as SVGGElement | null)?.focus();
		}
	}
</script>

<div class="mt-3 w-full overflow-hidden" bind:clientWidth={width}>
	<svg
		width={layout.width}
		height={layout.height}
		role="group"
		aria-label={`Faktiskt betyg mot väntat betyg för ${comparison.bars.length} barer.`}
		class="block"
	>
		{#each layout.ratings as rating (rating)}
			<line
				x1={layout.plotLeft}
				x2={layout.plotRight}
				y1={layout.rowCenter(rating) + layout.rowHeight / 2}
				y2={layout.rowCenter(rating) + layout.rowHeight / 2}
				class="stroke-clay/40"
			/>
			<text
				x={layout.plotLeft - 8}
				y={layout.rowCenter(rating) + 3.5}
				text-anchor="end"
				class="fill-slate-500 text-[11px] font-semibold tabular-nums">{rating}</text
			>
		{/each}
		{#each comparison.gates as gate (gate.rating)}
			{@const left = layout.x(Math.max(layout.domain.min, gate.fromKrPerCl))}
			<rect
				x={left}
				y={layout.rowCenter(gate.rating) - layout.rowHeight / 2}
				width={layout.x(gate.belowKrPerCl ?? layout.domain.max) - left}
				height={layout.rowHeight}
				class="fill-amber-700/15"
			/>
		{/each}
		{#each layout.ticks as tick (tick)}
			<text
				x={layout.x(tick)}
				y={layout.plotBottom + 16}
				text-anchor="middle"
				class="fill-slate-500 text-[11px] font-semibold tabular-nums"
				>{tick.toLocaleString('sv-SE')}</text
			>
		{/each}
		<text
			x={layout.plotRight}
			y={layout.plotBottom + 32}
			text-anchor="end"
			class="fill-slate-500 text-xs font-medium">kr/cl</text
		>
		{#each dots as { group: { key, distance, gateRating }, cx, cy } (key)}
			{#if distance > 0}
				<line
					x1={cx}
					x2={cx}
					y1={cy}
					y2={layout.rowCenter(gateRating)}
					stroke-width="1"
					class="{distanceStroke(distance)} pointer-events-none opacity-60"
				/>
			{/if}
		{/each}
		{#if dots.length}
			<g role="toolbar" aria-label="Barer i diagrammet">
				{#each dots as { group, cx, cy } (group.key)}
					{@const { key, distance, bars, radius } = group}
					<g
						role="button"
						tabindex={tabbableKey === key ? 0 : -1}
						aria-label={describe(group)}
						aria-pressed={selectedKey === key}
						class="group cursor-pointer outline-none"
						onpointerenter={(event) => {
							if (event.pointerType !== 'touch') previewKey = key;
						}}
						onpointerleave={() => clearPreview(key)}
						onfocus={() => focusDot(key)}
						onblur={() => clearPreview(key)}
						onclick={() => selectDot(key)}
						onkeydown={(event) => handleDotKeydown(event, key)}
					>
						<circle {cx} {cy} r={Math.max(dotHitRadius, radius + 2)} class="fill-transparent" />
						<circle {cx} {cy} r={radius} class={distanceClass(distance, bars.length > 1)} />
						{#if bars.length > 1}
							<text
								x={cx}
								y={cy}
								text-anchor="middle"
								dominant-baseline="central"
								aria-hidden="true"
								class="pointer-events-none fill-slate-50 text-[10px] font-semibold tabular-nums"
								>{bars.length}</text
							>
						{/if}
						<circle
							{cx}
							{cy}
							r={radius + 6}
							fill="none"
							stroke-width="1.5"
							stroke-dasharray="2 2"
							class="pointer-events-none invisible stroke-sky-600 group-focus-visible:visible"
						/>
					</g>
				{/each}
			</g>
		{/if}
		{#if detailDot}
			<circle
				cx={detailDot.cx}
				cy={detailDot.cy}
				r={detailDot.group.radius + 3}
				fill="none"
				stroke-width={selectedDot ? 2 : 1}
				class={['pointer-events-none', selectedDot ? 'stroke-sky-600' : 'stroke-slate-500']}
			/>
		{/if}
	</svg>
</div>
<p
	class={[
		'wrap-anywhere text-sm text-slate-600',
		selectedBars.length === 1 ? 'sr-only' : 'mt-1 min-h-6'
	]}
	aria-live="polite"
>
	{#if selectedBars.length > 1 && selectedDot?.group.bars.length === 1}
		{selectedBars.length} barer nära den valda punkten.
	{:else if detailDot}
		{describe(detailDot.group)}
	{:else if dots.length}
		Tryck på en punkt för att se baren.
	{:else}
		Inga barer att visa.
	{/if}
</p>
{#if selectedBars.length}
	<ul
		aria-label="Recensioner i den valda punkten"
		class="mt-2 max-h-96 divide-y divide-slate-200 overflow-y-auto border-y border-slate-200"
	>
		{#each selectedBars as bar (bar.point.slug)}
			<li>
				<a
					href={resolve('/[slug]', { slug: encodeURIComponent(bar.point.slug) })}
					class="block min-h-11 rounded-sm px-2 py-2 text-sm wrap-anywhere hover:bg-amber-700/10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-sky-500"
				>
					<span
						class="block font-medium text-slate-900 underline decoration-slate-300 underline-offset-4"
						>{bar.point.title}</span
					>
					<span class="mt-0.5 block text-slate-600 tabular-nums">{describeServing(bar)}</span>
				</a>
			</li>
		{/each}
	</ul>
{/if}

<ul class="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-slate-600">
	<li class="flex items-center gap-2">
		<span class="size-2.5 rounded-full bg-slate-500" aria-hidden="true"></span>
		Som väntat: {exact}
	</li>
	<li class="flex items-center gap-2">
		<span class="size-2.5 rounded-full bg-amber-600" aria-hidden="true"></span>
		1 steg ifrån: {near}
	</li>
	<li class="flex items-center gap-2">
		<span class="size-2.5 rounded-full bg-red-600" aria-hidden="true"></span>
		Minst 2 steg ifrån: {far}
	</li>
</ul>

<table class="mt-5 w-full table-fixed text-left text-sm wrap-break-word text-slate-600">
	<caption class="sr-only">Intervall för prisvärdhet</caption>
	<thead>
		<tr class="border-b border-slate-200 text-slate-900">
			<th scope="col" class="w-2/5 py-1 pr-2 font-semibold">kr/cl</th>
			<th scope="col" class="px-1 py-1 text-right font-semibold">Väntat betyg</th>
			<th scope="col" class="px-1 py-1 text-right font-semibold">Barer</th>
			<th scope="col" class="py-1 pl-1 text-right font-semibold">Som väntat</th>
		</tr>
	</thead>
	<tbody class="tabular-nums">
		{#each comparison.gates as gate (gate.rating)}
			<tr class="border-b border-slate-200/60">
				<td class="py-1 pr-2">{gateRange(gate.fromKrPerCl, gate.belowKrPerCl)}</td>
				<td class="px-1 py-1 text-right font-semibold text-slate-900">{gate.rating}</td>
				<td class="px-1 py-1 text-right">{gate.count}</td>
				<td class="py-1 pl-1 text-right">{gate.exact}</td>
			</tr>
		{/each}
	</tbody>
</table>
