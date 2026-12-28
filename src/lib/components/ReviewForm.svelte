<script lang="ts">
	import DraftUpload from './review-form/DraftUpload.svelte';
	import DraftError from './review-form/DraftError.svelte';
	import { createDraftSubmission } from '#lib/client/draft-submission.svelte.js';
	import { validateImageFile, clampImageFocus } from '#lib/utils/review-image.js';
	import BeerBrandFields from './review-form/BeerBrandFields.svelte';
	import VenueNameField from './review-form/VenueNameField.svelte';
	import type { PlaceSuggestion, VenueSelection } from '#lib/types/place-suggestion.js';
	import BeerPriceFields from './review-form/BeerPriceFields.svelte';
	import AuthorSelection from './review-form/AuthorSelection.svelte';
	import AttributeSelection from './review-form/AttributeSelection.svelte';
	import { normalizeBarAttributes } from '#lib/bar-attributes.js';
	import type { BarAttributeKey } from '#lib/types/bar-attributes.js';
	import ImagePicker from './review-form/ImagePicker.svelte';
	import RatingFields from './review-form/RatingFields.svelte';
	import { tick } from 'svelte';
	import { OTHER_BEER_BRAND_VALUE, isListedBeerBrand } from '#lib/beer-brands.js';
	import { descriptionTemplate } from '#lib/constants.js';
	import { REVIEW_RATING_METRICS, createReviewRatingValues } from '#lib/review-metadata.js';
	import { suggestPriceValue } from '#lib/utils/price-value.js';
	import { generateSlug } from '#lib/utils/slug.js';
	import { getReviewAuthorOptions } from '#lib/utils/authors.js';
	import type { NearbyReviewComparison } from '#lib/types/nearby-reviews.js';
	import type {
		SerializedBarReview,
		BarReviewFormData,
		ReviewRatingKey
	} from '#lib/types/bar-review.js';

	interface Props {
		mode: 'create' | 'edit';
		bar?: SerializedBarReview | null;
		fieldError?: string;
		fieldMessage?: string;
		previousFormData?: BarReviewFormData | null;
		availableUsers?: Array<{ username: string; _id: string }>;
		currentUsername?: string;
		nearbyComparison?: NearbyReviewComparison;
	}

	let {
		mode,
		bar = null,
		fieldError: initialError = '',
		fieldMessage: initialMessage = '',
		previousFormData = null,
		availableUsers = [],
		currentUsername = '',
		nearbyComparison
	}: Props = $props();

	const existingCredit = $derived(mode === 'edit' ? bar : null);
	const selectableAuthors = $derived(
		getReviewAuthorOptions(
			currentUsername,
			availableUsers.map((user) => user.username),
			existingCredit
		)
	);

	const initialBarName = $derived(previousFormData?.barName ?? bar?.title ?? '');
	const initialDescription = $derived(previousFormData?.description ?? bar?.description ?? '');
	const initialAddress = $derived(previousFormData?.address ?? bar?.location ?? '');
	const initialSlug = $derived(previousFormData?.slug ?? bar?.slug ?? '');
	const initialBeerBrandSelection = $derived.by(() => {
		if (previousFormData) return previousFormData.beerBrandSelection;
		const beerBrand = bar?.beerBrand?.trim() ?? '';
		if (!beerBrand) return '';
		return isListedBeerBrand(beerBrand) ? beerBrand : OTHER_BEER_BRAND_VALUE;
	});
	const initialCustomBeerBrand = $derived.by(() => {
		if (previousFormData) return previousFormData.customBeerBrand;
		const beerBrand = bar?.beerBrand?.trim() ?? '';
		return beerBrand && !isListedBeerBrand(beerBrand) ? beerBrand : '';
	});
	const initialBeerPriceKr = $derived.by(() => {
		const value = previousFormData?.beerPriceKr ?? bar?.beerPriceKr;
		return typeof value === 'number' && Number.isFinite(value) ? String(value) : '';
	});
	const initialIsHappyHourPrice = $derived(
		previousFormData?.isHappyHourPrice ?? bar?.isHappyHourPrice ?? false
	);
	const initialBeerVolumeCl = $derived.by(() => {
		const value = previousFormData ? previousFormData.beerVolumeCl : bar?.beerVolumeCl;
		return typeof value === 'number' && Number.isFinite(value) ? String(value) : '';
	});
	const initialRating = $derived(previousFormData?.rating ?? bar?.rating ?? 0);
	const initialAttributes = $derived(
		normalizeBarAttributes(previousFormData?.attributes ?? bar?.attributes)
	);
	const initialImageFocusX = $derived(previousFormData?.imageFocusX ?? bar?.imageFocusX ?? 50);
	const initialImageFocusY = $derived(previousFormData?.imageFocusY ?? bar?.imageFocusY ?? 50);

	const initialAuthors = $derived(
		previousFormData?.authors ?? getReviewAuthorOptions(currentUsername, [], existingCredit)
	);

	let barName = $state('');
	let description = $state('');
	let address = $state('');
	let venueSelection = $state<VenueSelection>({});
	let slug = $state('');
	let slugEdited = $state(false);
	let beerBrandSelection = $state('');
	let customBeerBrand = $state('');
	let beerPriceKr = $state<string | number | undefined>('');
	let beerVolumeCl = $state<string | number | undefined>('');
	let isHappyHourPrice = $state(false);
	let authors = $state<string[]>([]);
	let attributes = $state<BarAttributeKey[]>([]);

	const errorFocusTargets: Record<string, string> = {
		'/bar-name': 'bar-name',
		'/address': 'address',
		'/beer-brand': 'beer-brand',
		'/custom-beer-brand': 'custom-beer-brand',
		'/beer-price': 'beer-price',
		'/beer-volume': 'beer-volume',
		'/authors': 'authors-section',
		'/image': 'image-picker-section',
		'/description': 'description',
		'/rating': 'rating',
		'/slug': 'slug'
	};

	const initialRatings = $derived.by<Record<ReviewRatingKey, number>>(
		() =>
			Object.fromEntries(
				REVIEW_RATING_METRICS.map((metric) => [
					metric.key,
					previousFormData?.[metric.key] ?? bar?.[metric.key] ?? 0
				])
			) as Record<ReviewRatingKey, number>
	);

	const priceValueSuggestion = $derived(suggestPriceValue(beerPriceKr, beerVolumeCl));
	let ratings = $state<Record<ReviewRatingKey, number>>(createReviewRatingValues());
	let rating = $state(0);
	const { state: upload, submit } = createDraftSubmission();
	// The picker owns a rejected photo's error until the selection changes.
	const fieldError = $derived(upload.problem?.pointer ?? initialError);
	const fieldMessage = $derived(upload.problem?.message ?? initialMessage);
	let clientImageError = $state('');
	let imageFocusX = $state(50);
	let imageFocusY = $state(50);

	$effect(() => {
		barName = initialBarName;
		description = initialDescription;
		address = initialAddress;
		venueSelection = { placeSelectionId: previousFormData?.placeSelectionId };
		slug = initialSlug;
		slugEdited =
			mode === 'edit' || (initialSlug !== '' && initialSlug !== generateSlug(initialBarName));
		beerBrandSelection = initialBeerBrandSelection;
		customBeerBrand = initialCustomBeerBrand;
		beerPriceKr = initialBeerPriceKr;
		beerVolumeCl = initialBeerVolumeCl;
		isHappyHourPrice = initialIsHappyHourPrice;
		authors = initialAuthors;
		attributes = initialAttributes;
		ratings = initialRatings;
		rating = initialRating;
		imageFocusX = clampImageFocus(initialImageFocusX);
		imageFocusY = clampImageFocus(initialImageFocusY);
	});

	$effect(() => {
		if (mode === 'create' && !slugEdited) slug = generateSlug(barName);
	});

	$effect(() => {
		if (fieldError) void focusErrorField(fieldError);
	});

	function hasError(fieldName: string): boolean {
		if (fieldName === 'image' && (clientImageError || upload.problem?.pointer === '/image')) {
			return Boolean(clientImageError);
		}
		return fieldError === `/${fieldName}` || fieldError === fieldName;
	}

	function getFieldErrorMessage(fieldName: string, fallback: string): string {
		if (fieldName === 'image' && clientImageError) return clientImageError;
		return hasError(fieldName) && fieldMessage ? fieldMessage : fallback;
	}

	async function focusErrorField(pointer: string) {
		const normalizedPointer = pointer.startsWith('/') ? pointer : `/${pointer}`;
		const targetId = errorFocusTargets[normalizedPointer];
		if (!targetId) return;

		await tick();

		const target = document.getElementById(targetId);
		if (!target) return;

		target.scrollIntoView({ behavior: 'smooth', block: 'center' });
		if (target instanceof HTMLElement) {
			target.focus({ preventScroll: true });
		}
	}

	async function handleSubmit(event: SubmitEvent) {
		if (upload.phase !== 'idle') {
			event.preventDefault();
			return;
		}
		const form = event.currentTarget as HTMLFormElement;
		const imageInput = form.elements.namedItem('image') as HTMLInputElement | null;
		const imageError =
			clientImageError || validateImageFile(imageInput?.files?.[0], mode === 'create');

		if (imageError) {
			event.preventDefault();
			clientImageError = imageError;
			const imageSection = document.getElementById('image-picker-section') as HTMLElement | null;
			imageSection?.scrollIntoView({
				behavior: 'smooth',
				block: 'center'
			});
			(
				imageSection?.querySelector<HTMLButtonElement>('[aria-label="Bildutsnitt"]') ?? imageSection
			)?.focus();
			return;
		}
		if (mode === 'edit') return;
		const failure = await submit(event);
		if (failure?.pointer === '/image') clientImageError = failure.message;
	}

	function autoGenerateSlug() {
		slug = generateSlug(barName || '');
	}

	function markSlugEdited() {
		slugEdited = true;
	}

	function selectVenue(suggestion: PlaceSuggestion) {
		address = suggestion.address;
		venueSelection = suggestion;
	}

	function clearVenueSelection() {
		venueSelection = {};
	}
</script>

{#if mode === 'create' && fieldMessage && upload.problem?.pointer !== '/image'}
	<DraftError message={fieldMessage} focus={fieldError === '/'} />
{/if}
<form method="post" enctype="multipart/form-data" class="space-y-6" onsubmit={handleSubmit}>
	<!-- Grundinformation -->
	<div inert={upload.phase !== 'idle'}>
		<h2 class="mb-6 text-xl font-semibold text-slate-900">Grundinformation</h2>

		<div>
			<label for="bar-name" class="field-label mb-2">Barens namn</label>
			<VenueNameField
				inputClass="field {hasError('bar-name') ? 'border-red-500! ring-2 ring-red-100' : ''}"
				invalid={hasError('bar-name')}
				describedBy={hasError('bar-name') ? 'bar-name-error' : undefined}
				bind:value={barName}
				onSelect={selectVenue}
			/>
			{#if hasError('bar-name')}
				<p id="bar-name-error" class="field-error mt-2">
					{getFieldErrorMessage('bar-name', 'Barens namn är obligatoriskt')}
				</p>
			{/if}
		</div>

		<BeerBrandFields
			bind:beerBrandSelection
			bind:customBeerBrand
			{hasError}
			{getFieldErrorMessage}
		/>
		<div class="mt-4">
			<label for="address" class="field-label mb-2">Adress</label>
			<input
				type="text"
				name="address"
				id="address"
				class="field {hasError('address') ? 'border-red-500! ring-2 ring-red-100' : ''}"
				bind:value={address}
				oninput={clearVenueSelection}
				required
			/>
			{#if hasError('address')}
				<p class="field-error mt-2">
					{getFieldErrorMessage('address', 'Adress är obligatorisk')}
				</p>
			{/if}
		</div>

		<BeerPriceFields
			bind:beerPriceKr
			bind:beerVolumeCl
			bind:isHappyHourPrice
			{hasError}
			{getFieldErrorMessage}
		/>
		<AttributeSelection bind:attributes />
		<AuthorSelection {selectableAuthors} bind:authors {hasError} {getFieldErrorMessage} />
		{#key upload.rejectedImages}
			<ImagePicker
				{mode}
				existingImage={bar?.image}
				bind:imageFocusX
				bind:imageFocusY
				bind:clientImageError
				{hasError}
				{getFieldErrorMessage}
			/>
		{/key}
	</div>

	<!-- Beskrivning -->
	<div inert={upload.phase !== 'idle'} class="border-t border-slate-200 pt-6">
		<h2 class="mb-6 text-xl font-semibold text-slate-900">Beskrivning</h2>

		<label for="description" class="field-label mb-2"> Din recension (Markdown) </label>
		<textarea
			name="description"
			id="description"
			rows="6"
			placeholder={descriptionTemplate}
			class="field resize-y {hasError('description') ? 'border-red-500! ring-2 ring-red-100' : ''}"
			bind:value={description}
			required></textarea>
		<p class="field-help mt-2">
			Skriv med <code>**fetstil**</code>, <code>*kursiv*</code>, <code>- punktlista</code> eller
			<code>1. numrerad lista</code>.
		</p>
		{#if hasError('description')}
			<p class="field-error mt-2">
				{getFieldErrorMessage('description', 'Beskrivning är obligatorisk')}
			</p>
		{/if}
	</div>

	<div inert={upload.phase !== 'idle'}>
		<RatingFields
			bind:ratings
			bind:rating
			{priceValueSuggestion}
			{hasError}
			{getFieldErrorMessage}
			{nearbyComparison}
			{address}
			selectedPosition={venueSelection.position}
		/>
	</div>
	<!-- Avancerade inställningar -->
	<div inert={upload.phase !== 'idle'} class="border-t border-slate-200 pt-6">
		<h2 class="mb-6 text-xl font-semibold text-slate-900">Avancerade inställningar</h2>

		<div class="flex flex-col gap-2 sm:flex-row sm:items-end">
			<div class="flex-1">
				<label for="slug" class="field-label mb-2"> URL-slug </label>
				<input
					type="text"
					name="slug"
					id="slug"
					class="field {hasError('slug') ? 'border-red-500! ring-2 ring-red-100' : ''}"
					bind:value={slug}
					oninput={markSlugEdited}
					required
				/>
			</div>
			<button type="button" onclick={() => autoGenerateSlug()} class="btn btn-secondary min-h-12">
				Generera från namnet
			</button>
		</div>
		<p class="field-help mt-2">
			Detta används i URL:en (t.ex. /barens-namn). Svenska tecken (åäö) är tillåtna.
		</p>
		{#if hasError('slug')}
			<p class="field-error mt-2">
				{getFieldErrorMessage('slug', 'Slug är obligatorisk eller finns redan')}
			</p>
		{/if}
	</div>

	{#if mode === 'edit' && bar}
		<input type="hidden" name="id" value={bar._id} />
		<input type="hidden" name="version" value={new Date(bar.updatedAt).getTime()} />
	{/if}
	{#if venueSelection.placeSelectionId}
		<input type="hidden" name="place-selection-id" value={venueSelection.placeSelectionId} />
	{/if}

	<div class="min-h-12">
		{#if mode === 'create'}
			<DraftUpload phase={upload.phase} percent={upload.percent} />
		{/if}
		{#if upload.phase === 'idle'}
			<button type="submit" class="btn btn-primary min-h-12 w-full">
				{mode === 'edit' ? 'Uppdatera recension' : 'Spara utkast'}
			</button>
		{/if}
	</div>
</form>
