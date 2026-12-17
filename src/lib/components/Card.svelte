<script lang="ts">
	import ReviewImage from '#lib/components/ReviewImage.svelte';
	import BarAttributePills from '#lib/components/BarAttributePills.svelte';
	import type { BarAttributeKey } from '#lib/types/bar-attributes.js';
	import { UNKNOWN_BEER_BRAND_CARD_LABEL } from '#lib/beer-brands.js';
	import type { ReviewPublicationStatus } from '#lib/types/bar-review.js';
	import { getBeerPriceDisplay } from '#lib/utils/price.js';
	import ReviewDistance from '#lib/components/ReviewDistance.svelte';
	import RatingGlass from '#lib/components/RatingGlass.svelte';
	import type { ReviewImageDimensions } from '#lib/types/review-image.js';

	const CARD_IMAGE_SIZES =
		'(min-width: 1344px) 305px, (min-width: 1280px) calc((100vw - 124px) / 4), (min-width: 1024px) calc((100vw - 104px) / 3), (min-width: 640px) calc((100vw - 68px) / 2), calc(100vw - 32px)';

	interface Props {
		title: string;
		rating: number;
		image?: string;
		imageDimensions?: ReviewImageDimensions;
		imageSizes?: string;
		imageFocusX?: number;
		imageFocusY?: number;
		location: string;
		beerBrand?: string | null;
		beerPriceKr?: number;
		isHappyHourPrice?: boolean;
		attributes?: BarAttributeKey[];
		publicationStatus?: ReviewPublicationStatus;
		showPublicationStatus?: boolean;
		distanceKm?: number | null;
		awardLabels?: string[];
		imageLoading?: 'eager' | 'lazy';
		imagePriority?: 'high' | 'auto';
	}

	let {
		title,
		rating,
		image,
		imageDimensions,
		imageSizes = CARD_IMAGE_SIZES,
		imageFocusX = 50,
		imageFocusY = 50,
		location,
		beerBrand,
		beerPriceKr,
		isHappyHourPrice = false,
		attributes = [],
		publicationStatus,
		showPublicationStatus = false,
		distanceKm,
		awardLabels = [],
		imageLoading = 'lazy',
		imagePriority = 'auto'
	}: Props = $props();

	// The card shows only the street; the full address is on the review page and in the tooltip.
	const street = $derived(location.split(',')[0].trim() || location);
	const beerPriceDisplay = $derived(getBeerPriceDisplay(beerPriceKr, isHappyHourPrice));
	const beerBrandDisplay = $derived(beerBrand?.trim() || UNKNOWN_BEER_BRAND_CARD_LABEL);
</script>

<div class="group relative isolate aspect-square overflow-hidden rounded-2xl bg-slate-900">
	<ReviewImage
		{image}
		{imageDimensions}
		sizes={imageSizes}
		alt={title}
		{imageFocusX}
		{imageFocusY}
		loading={imageLoading}
		fetchpriority={imagePriority}
		class={`absolute inset-0 h-full w-full transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100 ${publicationStatus === 'draft' ? 'grayscale' : ''}`}
	/>
	{#if showPublicationStatus && publicationStatus === 'draft'}
		<span
			data-publication-status="draft"
			class="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-black/40 px-2.5 py-1 text-xs font-medium text-on-photo backdrop-blur-md"
		>
			<span aria-hidden="true" class="size-1.5 rounded-full bg-amber-400"></span>
			Utkast
		</span>
	{:else if publicationStatus === 'published' && awardLabels.length}
		<div
			class="absolute top-3 left-3 flex flex-col items-start gap-1 {distanceKm == null
				? 'right-3'
				: 'right-24'}"
		>
			{#each awardLabels.slice(0, 2) as label (label)}
				<span class="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-950">
					{label}
				</span>
			{/each}
			{#if awardLabels.length > 2}
				<span
					class="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-950"
					title={awardLabels.slice(2).join(', ')}
				>
					<span aria-hidden="true">+{awardLabels.length - 2}</span>
					<span class="sr-only">{awardLabels.slice(2).join(', ')}</span>
				</span>
			{/if}
		</div>
	{/if}
	{#if distanceKm != null}
		<div class="absolute right-3 top-3">
			<ReviewDistance {distanceKm} variant="photo" />
		</div>
	{/if}
	<div class="absolute inset-x-0 bottom-0 isolate flex flex-col gap-2 p-4 text-on-photo">
		<!-- Shade only the information area, leaving the rest of the photo clear in both themes. -->
		<div
			class="pointer-events-none absolute inset-x-0 -top-16 bottom-0 -z-10 bg-gradient-to-t from-black/90 via-black/50 via-80% to-transparent"
			aria-hidden="true"
		></div>
		<BarAttributePills {attributes} variant="photo" maxVisible={2} />
		<div>
			<div class="flex items-end justify-between gap-3">
				<h2
					class="line-clamp-2 min-w-0 break-words text-lg font-semibold leading-tight text-shadow-sm"
					{title}
				>
					{title}
				</h2>
				<RatingGlass {rating} class="size-10" />
			</div>
			<p class="mt-1 truncate text-sm text-on-photo/85" title={location}>{street}</p>
		</div>
		<div class="flex items-baseline justify-between gap-3">
			<p class="min-w-0 truncate text-sm font-semibold leading-tight" title={beerBrandDisplay}>
				{beerBrandDisplay}
			</p>
			{#if beerPriceDisplay}
				<div class="flex shrink-0 items-baseline gap-1.5 whitespace-nowrap">
					<p class="text-sm font-semibold leading-tight tabular-nums">{beerPriceDisplay.text}</p>
					{#if beerPriceDisplay.note}
						<span class="text-xs leading-tight text-on-photo/85">{beerPriceDisplay.note}</span>
					{/if}
				</div>
			{/if}
		</div>
	</div>
</div>
