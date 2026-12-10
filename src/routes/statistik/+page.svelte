<script lang="ts">
	import type { PageProps } from './$types';
	import { resolve } from '$app/paths';
	import ArrowDown from '@lucide/svelte/icons/arrow-down';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import ArrowUpDown from '@lucide/svelte/icons/arrow-up-down';
	import BeerValueStatistics from '$lib/components/BeerValueStatistics.svelte';
	import PriceValueGates from '$lib/components/PriceValueGates.svelte';
	import { STATISTICS_REGIONS } from '$lib/statistics-regions';
	import { capitalizeAuthorName } from '$lib/utils/authors';
	import {
		nextBeerBrandSort,
		sortBeerBrands,
		type BeerBrandSort,
		type BeerBrandSortColumn
	} from '$lib/utils/beer-brand-sort';
	import { formatKrPerClNumber } from '$lib/utils/beer-value';
	import { ASSUMED_BEER_VOLUME_CL } from '$lib/utils/price-value';

	let { data }: PageProps = $props();
	let brandSort = $state<BeerBrandSort>({ column: 'averagePriceKr', direction: 'asc' });
	const brandColumns = [
		{ key: 'brand', label: 'Ölmärke' },
		{ key: 'averagePriceKr', label: 'Snittpris' },
		{ key: 'averageKrPerCl', label: 'Snitt kr/cl' }
	] as const;
	const brandValues = $derived(
		new Map(data.statistics.beerBrandValues.map((brand) => [brand.brand, brand]))
	);
	const brandRows = $derived(
		sortBeerBrands(
			data.statistics.beerBrandPrices.map((brand) => ({
				...brand,
				averageKrPerCl: brandValues.get(brand.brand)?.averageKrPerCl ?? null,
				valueReviewCount: brandValues.get(brand.brand)?.reviewCount ?? 0
			})),
			brandSort
		)
	);

	const brandPreviewCount = 5;
	let showAllBrands = $state(false);
	const visibleBrandRows = $derived(
		showAllBrands ? brandRows : brandRows.slice(0, brandPreviewCount)
	);
	const priceExtremes = $derived([
		{ id: 'cheapest-heading', label: 'Billigast', bars: data.statistics.cheapestBars },
		{ id: 'most-expensive-heading', label: 'Dyrast', bars: data.statistics.mostExpensiveBars }
	]);

	function sortByBrandColumn(column: BeerBrandSortColumn) {
		brandSort = nextBeerBrandSort(brandSort, column);
	}

	const decimalFormatter = new Intl.NumberFormat('sv-SE', {
		minimumFractionDigits: 0,
		maximumFractionDigits: 1
	});
	const wholeNumberFormatter = new Intl.NumberFormat('sv-SE');
	const percentageFormatter = new Intl.NumberFormat('sv-SE', { maximumFractionDigits: 0 });
	const brandPriceFormatter = new Intl.NumberFormat('sv-SE', {
		minimumFractionDigits: 1,
		maximumFractionDigits: 1
	});
	const formatDecimal = (value: number | null): string =>
		value === null ? '–' : decimalFormatter.format(value);
	const formatWholeNumber = (value: number): string => wholeNumberFormatter.format(value);
</script>

<section>
	<div class="pointer-events-none fixed inset-0 -z-10 overflow-hidden dark:opacity-30">
		<div class="absolute -left-24 top-0 h-72 w-72 rounded-full bg-white/80 blur-3xl"></div>
		<div class="absolute right-0 top-20 h-80 w-80 rounded-full bg-sky-100/70 blur-3xl"></div>
		<div class="absolute bottom-0 left-1/3 h-72 w-72 rounded-full bg-amber-100/70 blur-3xl"></div>
	</div>

	<div class="page-shell">
		<div class="max-w-3xl">
			<h1 class="text-balance text-3xl font-semibold text-slate-900 sm:text-5xl">
				Statistik för nästa barrunda.
			</h1>
			<p class="mt-4 text-pretty text-base leading-relaxed text-slate-600">
				Allt bygger på publicerade recensioner. Snittpriser och prisjämförelser bygger på ordinarie
				priser.
			</p>
		</div>

		<nav
			aria-label="Statistikområde"
			class="mt-6 grid w-fit max-w-full grid-cols-3 gap-1 rounded-full border border-slate-300 bg-white/70 p-1"
		>
			{#each STATISTICS_REGIONS as { value, label } (value)}
				{@const active = data.region === value}
				<a
					href={resolve(value === 'goteborg' ? '/statistik' : `/statistik?region=${value}`)}
					aria-current={active ? 'page' : undefined}
					data-sveltekit-noscroll
					data-sveltekit-keepfocus
					class={[
						'chip justify-center px-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500 sm:px-4',
						active ? 'chip-on' : 'border-transparent text-slate-700 hover:bg-slate-100'
					]}
				>
					{label}
				</a>
			{/each}
		</nav>
		<p class="mt-2 text-sm leading-relaxed text-slate-600">
			{#if data.region === 'varlden'}
				Även barer utan kartposition ingår.
			{:else if data.region === 'goteborg'}
				Göteborg omfattar Storgöteborg. Bara barer med sparad kartposition ingår.
			{:else}
				Bara barer med sparad kartposition ingår.
			{/if}
		</p>

		{#if data.statistics.totalReviews === 0}
			<div class="glass-panel mt-8 p-6 text-center sm:p-8">
				<h2 class="text-2xl font-semibold text-slate-900">Ingen statistik än</h2>
				<p class="mt-3 text-slate-600">
					{#if data.region === 'varlden'}
						Statistiken vaknar till liv när den första recensionen har publicerats.
					{:else}
						Inga publicerade recensioner med kartposition i området än.
					{/if}
				</p>
				<a href={resolve('/')} class="btn btn-secondary mt-6">Till recensionerna</a>
			</div>
		{:else}
			{@const hasPriceLists =
				data.statistics.cheapestBars.length > 0 && data.statistics.mostExpensiveBars.length > 0}
			<div class="mt-8 grid gap-6">
				<div class="grid gap-6">
					<section class="glass-panel p-6 sm:p-8" aria-labelledby="overview-heading">
						<h2 id="overview-heading" class="text-2xl font-semibold text-slate-900">Överblick</h2>
						<dl class="mt-4 divide-y divide-slate-200/80">
							<div class="flex items-baseline justify-between gap-6 py-2">
								<dt>
									<span class="font-semibold text-slate-800">Recenserade barer</span>
									<span class="mt-0.5 block text-sm text-slate-600">
										Publicerade ställen att välja mellan.
									</span>
								</dt>
								<dd class="text-2xl font-semibold tabular-nums text-slate-900">
									{formatWholeNumber(data.statistics.totalReviews)}
								</dd>
							</div>
							<div class="flex items-baseline justify-between gap-6 py-2">
								<dt>
									<span class="font-semibold text-slate-800">Snittpris</span>
									<span class="mt-0.5 block text-sm text-slate-600">
										Baserat på {formatWholeNumber(data.statistics.priceReviewCount)} prisuppgifter.
									</span>
								</dt>
								<dd class="whitespace-nowrap text-2xl font-semibold tabular-nums text-slate-900">
									{#if data.statistics.averageBeerPrice === null}
										–
									{:else}
										{formatDecimal(data.statistics.averageBeerPrice)} kr
									{/if}
								</dd>
							</div>
							<div class="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 py-2">
								<dt class="min-w-0 flex-1 basis-48">
									<span class="font-semibold text-slate-800">Totalt spenderat</span>
									<span class="mt-0.5 block text-sm text-slate-600">
										En öl per recensent och bar, inklusive happy hour.
									</span>
								</dt>
								<dd
									data-testid="total-reviewer-spend"
									class="max-w-full break-words text-2xl font-semibold tabular-nums text-slate-900"
								>
									{formatWholeNumber(data.statistics.totalReviewerSpendKr)} kr
								</dd>
								{#if data.statistics.reviewerSpending.length}
									<dd class="w-full">
										<details class="max-w-sm">
											<summary
												class="w-fit cursor-pointer rounded-sm py-1 text-sm font-medium text-slate-700 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500"
											>
												Per recensent
											</summary>
											<ul class="mt-1 divide-y divide-slate-200/80 text-sm">
												{#each data.statistics.reviewerSpending as { username, totalSpentKr } (username)}
													<li class="flex justify-between gap-4 py-1.5">
														<span class="min-w-0 break-words text-slate-700"
															>{capitalizeAuthorName(username)}</span
														>
														<span class="whitespace-nowrap font-medium tabular-nums text-slate-900">
															{formatWholeNumber(totalSpentKr)} kr
														</span>
													</li>
												{/each}
											</ul>
										</details>
									</dd>
								{/if}
							</div>
							<div class="flex items-baseline justify-between gap-6 py-2">
								<dt>
									<span class="font-semibold text-slate-800">Stämplar</span>
									<span class="mt-0.5 block text-sm text-slate-600"> i snitt per bar </span>
								</dt>
								<dd class="whitespace-nowrap text-2xl font-semibold tabular-nums text-slate-900">
									{formatDecimal(data.statistics.averageRating)}
								</dd>
							</div>
							<div class="flex items-baseline justify-between gap-6 py-2">
								<dt>
									<span class="font-semibold text-slate-800">Happy hour-fynd</span>
									<span class="mt-0.5 block text-sm text-slate-600">
										{#if data.statistics.happyHourPercentage === null}
											Inga prisuppgifter än.
										{:else}
											{percentageFormatter.format(data.statistics.happyHourPercentage)} % av prisuppgifterna.
										{/if}
									</span>
								</dt>
								<dd class="text-2xl font-semibold tabular-nums text-slate-900">
									{formatWholeNumber(data.statistics.happyHourReviewCount)}
								</dd>
							</div>
						</dl>
					</section>

					{#if hasPriceLists}
						<section class="glass-panel px-6 py-4 sm:px-8" aria-labelledby="prices-heading">
							<h2 id="prices-heading" class="sr-only">Billigast och dyrast</h2>
							<div class="grid gap-x-8 gap-y-2 sm:grid-cols-2">
								{#each priceExtremes as extreme (extreme.id)}
									<section
										aria-labelledby={extreme.id}
										class="flex min-w-0 flex-wrap items-baseline gap-x-3"
									>
										<h3 id={extreme.id} class="font-semibold text-slate-900">
											{extreme.label},
											<span class="tabular-nums">{extreme.bars[0].beerPriceKr} kr</span>
										</h3>
										<ul class="flex min-w-0 flex-wrap gap-x-3">
											{#each extreme.bars as bar (bar.slug)}
												<li>
													<a
														href={resolve('/[slug]', { slug: encodeURIComponent(bar.slug) })}
														class="font-medium text-slate-800 underline decoration-slate-300 underline-offset-4 transition-colors hover:text-slate-900 hover:decoration-amber-600"
													>
														{bar.title}{bar.isHappyHourPrice ? ' *' : ''}
													</a>
												</li>
											{/each}
										</ul>
									</section>
								{/each}
							</div>
							<p class="mt-2 text-sm text-slate-600">
								Happy hour-priser ingår inte i prisstatistiken.
							</p>
						</section>
					{/if}
				</div>
				<BeerValueStatistics statistics={data.statistics} />
				<section class="glass-panel min-w-0 p-6 sm:p-8" aria-labelledby="brand-prices-heading">
					<h2 id="brand-prices-heading" class="text-2xl font-semibold text-slate-900">
						Snittpris per ölmärke
					</h2>
					<p class="field-help mt-2">
						Ordinarie priser från publicerade recensioner. För kr/cl krävs även angiven volym.
					</p>
					{#if data.statistics.beerBrandPrices.length}
						<table class="mt-4 w-full table-fixed text-left text-sm">
							<caption class="sr-only"
								>Genomsnittligt pris och genomsnittlig kr/cl med antal volymuppgifter per ölmärke</caption
							>
							<colgroup>
								<col />
								<col class="w-1/3 sm:w-1/4" />
								<col class="w-1/3 sm:w-1/4" />
							</colgroup>
							<thead class="border-b border-slate-200 text-slate-600">
								<tr>
									{#each brandColumns as column (column.key)}
										{@const active = brandSort.column === column.key}
										{@const SortIcon = active
											? brandSort.direction === 'asc'
												? ArrowUp
												: ArrowDown
											: ArrowUpDown}
										{@const nextDirection = nextBeerBrandSort(brandSort, column.key).direction}
										<th
											scope="col"
											aria-sort={active
												? brandSort.direction === 'asc'
													? 'ascending'
													: 'descending'
												: undefined}
											class={[
												'align-bottom',
												column.key === 'brand' ? 'pr-2 sm:pr-4' : 'pl-2 text-right sm:pl-4'
											]}
										>
											<button
												type="button"
												onclick={() => sortByBrandColumn(column.key)}
												aria-label={`Sortera efter ${column.label}, ${nextDirection === 'asc' ? 'stigande' : 'fallande'}`}
												class={[
													'flex min-h-11 w-full cursor-pointer flex-col gap-1 rounded-sm py-3 transition-colors hover:text-amber-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500 active:text-amber-900 sm:flex-row sm:items-center sm:gap-2',
													column.key === 'brand'
														? 'items-start text-left sm:justify-start'
														: 'items-end text-right sm:justify-end',
													active && 'text-amber-800'
												]}
											>
												<span class="max-w-full">
													{#if column.key === 'brand'}Öl<wbr />märke
													{:else if column.key === 'averagePriceKr'}Snitt<wbr />pris
													{:else}{column.label}{/if}
												</span>
												<SortIcon size={14} aria-hidden="true" class="shrink-0" />
											</button>
										</th>
									{/each}
								</tr>
							</thead>
							<tbody class="divide-y divide-slate-200/80">
								{#each visibleBrandRows as brand (brand.brand)}
									<tr
										><th
											scope="row"
											class="truncate py-2 pr-2 font-medium text-slate-900 sm:pr-4"
											title={brand.brand}>{brand.brand}</th
										>
										<td class="py-2 pl-2 text-right tabular-nums text-slate-900 sm:pl-4"
											>{brandPriceFormatter.format(brand.averagePriceKr)} kr</td
										>
										<td
											class="whitespace-nowrap py-2 pl-2 text-right tabular-nums text-slate-900 sm:pl-4"
										>
											{#if brand.averageKrPerCl !== null}
												{formatKrPerClNumber(brand.averageKrPerCl)}
												<span
													class="ml-1 text-xs text-slate-600"
													title={`${formatWholeNumber(brand.valueReviewCount)} med volym`}
													>({formatWholeNumber(brand.valueReviewCount)})<span class="sr-only">
														med volym</span
													></span
												>
											{:else}–{/if}
										</td></tr
									>
								{/each}
							</tbody>
						</table>
						{#if brandRows.length > brandPreviewCount}
							<button
								type="button"
								class="btn btn-secondary mt-4"
								aria-expanded={showAllBrands}
								onclick={() => (showAllBrands = !showAllBrands)}
							>
								{showAllBrands ? 'Visa färre' : `Visa alla ${brandRows.length} ölmärken`}
							</button>
						{/if}
					{:else}<p class="mt-4 text-slate-600">Inga priser med angivet ölmärke än.</p>{/if}
				</section>
				<section class="glass-panel min-w-0 p-6 sm:p-8" aria-labelledby="price-gates-heading">
					<h2 id="price-gates-heading" class="text-2xl font-semibold text-slate-900">
						Prisvärdhet mot statistiken
					</h2>
					<p class="mt-2 text-base leading-relaxed text-slate-600">
						Punkterna visar kr/cl och betyg för prisvärdhet. Siffran i en punkt visar hur många
						barer som delar pris, volym och betyg. Rutorna visar väntat betyg och strecken visar
						avvikelsen. Saknar en bar volym antas {ASSUMED_BEER_VOLUME_CL} cl. Happy hour-priser räknas
						inte med.
					</p>
					{#if data.statistics.priceComparison.length}
						{#key data.region}
							<PriceValueGates points={data.statistics.priceComparison} />
						{/key}
					{:else}<p class="mt-4 text-slate-600">Inga prisuppgifter att visa än.</p>{/if}
				</section>
			</div>
		{/if}
	</div>
</section>
