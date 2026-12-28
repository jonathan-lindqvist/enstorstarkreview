<script lang="ts">
	import type { PageProps } from './$types';
	import { resolve } from '$app/paths';
	import Beer from '@lucide/svelte/icons/beer';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ReviewDescription from '#lib/components/ReviewDescription.svelte';
	import BarAttributePills from '#lib/components/BarAttributePills.svelte';
	import RatingGlass from '#lib/components/RatingGlass.svelte';
	import History from '@lucide/svelte/icons/history';
	import MapPin from '@lucide/svelte/icons/map-pin';
	import SquarePen from '@lucide/svelte/icons/square-pen';
	import { REVIEW_RATING_METRICS } from '#lib/review-metadata.js';
	import { formatAuthors } from '#lib/utils/authors.js';
	import { getBeerPriceDisplay } from '#lib/utils/price.js';
	import { beerKrPerCl, formatKrPerCl, isValidBeerVolumeCl } from '#lib/utils/beer-value.js';
	import { onMount, untrack } from 'svelte';
	import { watchUserLocation } from '#lib/client/user-location.js';
	import type { UserLocationState } from '#lib/types/review-location.js';
	import { distanceKm } from '#lib/utils/review-distance.js';
	import ReviewDistance from '#lib/components/ReviewDistance.svelte';
	import ReviewImage from '#lib/components/ReviewImage.svelte';
	import X from '@lucide/svelte/icons/x';

	const DETAIL_IMAGE_SIZES =
		'(min-width: 1344px) 486px, (min-width: 1024px) calc(38vw - 24px), (min-width: 768px) calc(38vw - 18px), (min-width: 640px) calc(100vw - 48px), calc(100vw - 32px)';
	// The enlarged photo is the largest square that fits 16px from the sides and 64px from the top
	// and bottom of the viewport, up to 960px.
	const ENLARGED_IMAGE_SIZES =
		'(min-width: 992px) and (min-height: 1088px) 960px, (min-aspect-ratio: 1/1) calc(100vh - 128px), calc(100vw - 32px)';

	// The edit tool stays quiet: icon-only, no border. Deleting lives on the edit page.
	const ICON_ACTION =
		'inline-flex size-11 cursor-pointer items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500';

	let { data, form }: PageProps = $props();
	let userLocation = $state<UserLocationState>(
		untrack(() => ({ position: null, error: null, disabled: !data.locationEnabled }))
	);
	onMount(() => watchUserLocation((state) => (userLocation = state)));
	const distance = $derived(distanceKm(userLocation.position, data.coordinates));
	const isDraft = $derived(data.bar.publicationStatus === 'draft');
	const beerPriceDisplay = $derived(
		getBeerPriceDisplay(data.bar.beerPriceKr, data.bar.isHappyHourPrice)
	);
	const beerValue = $derived(beerKrPerCl(data.bar.beerVolumeCl, data.bar.beerPriceKr));
	// Brand, volume and price, separated by dots. Unknown facts, including the brand, are left out.
	const beerFacts = $derived(
		[
			{ kind: 'brand', text: data.bar.beerBrand?.trim() ?? '' },
			{
				kind: 'volume',
				text: isValidBeerVolumeCl(data.bar.beerVolumeCl) ? `${data.bar.beerVolumeCl} cl` : ''
			},
			{ kind: 'price', text: beerPriceDisplay?.text ?? '' }
		].filter((fact) => fact.text)
	);
	const googleMapsUrl = $derived(
		`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(data.bar.location)}`
	);

	let imageDialog: HTMLDialogElement;

	function openImage() {
		imageDialog.showModal();
	}

	// Any click on the enlarged photo, its close button or the backdrop closes it.
	function closeImage() {
		imageDialog.close();
	}

	function formatDate(date: Date | string): string {
		const d = typeof date === 'string' ? new Date(date) : date;
		if (Number.isNaN(d.getTime())) return 'Okänt datum';
		return d.toLocaleDateString('sv-SE', { year: 'numeric', month: 'long', day: 'numeric' });
	}
</script>

<section class="page-shell">
	<div class="flex items-center justify-between gap-3">
		<a href={resolve('/')} class="back-link">
			<ChevronLeft size={18} strokeWidth={1.75} aria-hidden="true" />
			Alla recensioner
		</a>
		{#if data.user}
			<a
				href={resolve('/[slug]/edit', { slug: encodeURIComponent(data.bar.slug) })}
				class={ICON_ACTION}
				aria-label="Redigera recension"
				title="Redigera recension"
			>
				<SquarePen class="size-5" aria-hidden="true" />
			</a>
		{/if}
	</div>

	{#if isDraft}
		<div
			class="mt-6 flex flex-col gap-4 rounded-3xl border border-amber-300 bg-amber-100 p-5 text-amber-950 sm:flex-row sm:items-center sm:justify-between"
			role="status"
		>
			<div>
				<p class="font-semibold">Privat utkast</p>
				<p class="mt-1 text-sm leading-relaxed text-amber-900">
					Endast inloggade användare kan se recensionen. Publicering går inte att ångra.
				</p>
			</div>
			<form method="POST" action="?/publish">
				<button type="submit" class="btn btn-primary w-full sm:w-auto">
					Publicera recension
				</button>
			</form>
		</div>
	{/if}

	{#if form?.message}
		<div
			class="mt-6 rounded-2xl border border-red-300 bg-red-50 p-4 text-sm text-red-800"
			role="alert"
		>
			{form.message}
		</div>
	{/if}

	<article class="mt-6 [overflow-wrap:anywhere]">
		<div
			class="grid md:grid-cols-[minmax(0,1fr)_38%] md:items-start md:gap-8 lg:gap-x-16 lg:gap-y-10"
		>
			<header
				class="flex flex-col gap-3 md:col-span-2 md:flex-row md:items-center md:justify-between md:gap-8 lg:gap-10"
			>
				<h1
					class="page-title md:text-5xl md:font-extrabold md:tracking-tight lg:text-6xl xl:text-[5rem] xl:leading-none"
				>
					{data.bar.title}
				</h1>
				<div
					class="flex flex-col items-start md:max-w-[38%] md:shrink-0 md:items-end md:text-right"
				>
					<a
						href={googleMapsUrl}
						target="_blank"
						rel="external noopener noreferrer"
						class="inline-flex items-start gap-1.5 text-slate-600 underline-offset-4 transition-colors hover:text-slate-900 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500"
					>
						<MapPin size={18} strokeWidth={1.75} class="mt-0.5 shrink-0" aria-hidden="true" />
						<span>{data.bar.location}</span>
					</a>
					<div class="mt-2 empty:hidden"><ReviewDistance distanceKm={distance} /></div>
					{#if userLocation.error}
						<p class="mt-2 text-sm text-slate-500">{userLocation.error}</p>
					{/if}
				</div>
			</header>

			<div class="contents md:col-start-2 md:row-start-2 md:block">
				<div class="order-first mb-6 md:mb-0">
					<button
						type="button"
						draggable="false"
						aria-haspopup="dialog"
						aria-controls="review-image-dialog"
						aria-label={`Förstora bilden av ${data.bar.title}`}
						onclick={openImage}
						class="relative block w-full cursor-zoom-in overflow-hidden rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-500"
					>
						<ReviewImage
							class="w-full"
							image={data.bar.image}
							imageDimensions={data.bar.imageDimensions}
							alt={data.bar.title}
							preview="photo-1280-v2"
							sizes={DETAIL_IMAGE_SIZES}
							loading="eager"
							fetchpriority="high"
							imageFocusX={data.bar.imageFocusX}
							imageFocusY={data.bar.imageFocusY}
						/>
						<RatingGlass
							rating={data.bar.rating}
							class="pointer-events-none absolute right-3 top-3 size-16 sm:size-20"
						/>
					</button>
					<dialog
						id="review-image-dialog"
						aria-label={data.bar.title}
						bind:this={imageDialog}
						onclick={closeImage}
						class="m-auto size-[min(calc(100vw-2rem),calc(100dvh-8rem),60rem)] max-h-none max-w-none cursor-zoom-out overflow-hidden rounded-xl bg-transparent p-0 dialog-transition"
					>
						<ReviewImage
							class="size-full"
							image={data.bar.image}
							imageDimensions={data.bar.imageDimensions}
							alt={data.bar.title}
							preview="photo-1280-v2"
							sizes={ENLARGED_IMAGE_SIZES}
							imageFocusX={data.bar.imageFocusX}
							imageFocusY={data.bar.imageFocusY}
						/>
						<button
							type="button"
							aria-label="Stäng bilden"
							class="absolute right-3 top-3 inline-flex size-11 cursor-pointer items-center justify-center rounded-full bg-black/55 text-on-photo transition-colors hover:bg-black/75 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500"
						>
							<X size={22} aria-hidden="true" />
						</button>
					</dialog>
				</div>
				{#if beerFacts.length}
					<div class="mt-4">
						<p class="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-lg text-slate-900">
							<Beer
								class="hidden size-5 self-center md:mr-1 md:block lg:size-6"
								aria-hidden="true"
							/>
							{#each beerFacts as fact, index (fact.kind)}
								{#if index > 0}
									<span
										class="text-slate-400 {fact.kind === 'price' ? 'md:hidden' : ''}"
										aria-hidden="true">·</span
									>
								{/if}
								<span
									class="font-semibold {fact.kind === 'brand' ? '' : 'tabular-nums'} {fact.kind ===
									'price'
										? 'md:mx-1 md:text-xl md:font-bold md:text-amber-800 lg:text-2xl dark:md:text-slate-900'
										: ''}">{fact.text}</span
								>
							{/each}
							{#if beerValue !== null}
								<span
									class="mt-1 basis-full text-base font-semibold tabular-nums text-slate-700 md:mt-0 md:basis-auto md:text-sm md:font-normal md:text-slate-600"
									data-testid="beer-value"
								>
									{formatKrPerCl(beerValue)}
								</span>
							{/if}
						</p>
						{#if beerPriceDisplay?.note}
							<p class="mt-1 text-sm text-slate-500">{beerPriceDisplay.note}</p>
						{/if}
					</div>
				{/if}
			</div>

			<div class="contents md:col-start-1 md:row-start-2 md:flex md:flex-col">
				<div class="md:order-1">
					<div class="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-slate-600">
						<span
							>Av <span class="text-slate-900"
								>{formatAuthors(data.bar.author, data.bar.coAuthors)}</span
							></span
						>
						<span class="text-slate-400" aria-hidden="true">·</span>
						<span>Skapad {formatDate(data.bar.createdAt)}</span>
					</div>
					<p class="mt-1 text-xs text-slate-500">Uppdaterad {formatDate(data.bar.updatedAt)}</p>
				</div>

				<div class="mt-10 space-y-6 md:mt-0">
					<BarAttributePills attributes={data.bar.attributes} />
					<section class="max-w-prose space-y-3 md:max-w-none">
						<h2 class="text-xl font-semibold text-slate-900 lg:text-2xl">Recension</h2>
						<ReviewDescription description={data.bar.description} editorial />
					</section>
				</div>

				<section class="mt-8 space-y-3 md:order-2">
					<h2 class="text-xl font-semibold text-slate-900 lg:text-2xl">Betygsfördelning</h2>
					<ul class="grid gap-2.5">
						{#each REVIEW_RATING_METRICS as field (field.key)}
							{@const value = data.bar[field.key]}
							<li class="grid grid-cols-[1fr_40%_2.5rem] items-center gap-x-3">
								<p class="font-medium leading-tight text-slate-900">{field.label}</p>
								<p class="col-span-full row-start-2 text-[0.6875rem] leading-4 text-slate-600">
									{field.description}
								</p>
								<div class="grid grid-cols-5 gap-1" aria-hidden="true">
									{#each { length: 5 }, index (index)}
										<span
											class="h-2 rounded-full {index < Math.round(value)
												? 'bg-rating-fill'
												: 'bg-slate-200/80'}"
										></span>
									{/each}
								</div>
								<p class="text-right leading-tight tabular-nums">
									<span class="font-semibold text-slate-900">{value}</span><span
										class="text-xs text-slate-500">/5</span
									>
								</p>
							</li>
						{/each}
					</ul>
				</section>
			</div>
		</div>

		<div class="mt-8">
			<a
				href={resolve('/[slug]/history', { slug: encodeURIComponent(data.bar.slug) })}
				class="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-slate-600"
			>
				<History class="size-4" aria-hidden="true" />
				Visa ändringslogg
			</a>
		</div>
	</article>
</section>
