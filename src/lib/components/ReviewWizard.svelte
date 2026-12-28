<script lang="ts">
	import AlignLeft from '@lucide/svelte/icons/text-align-start';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import Beer from '@lucide/svelte/icons/beer';
	import Check from '@lucide/svelte/icons/check';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import ImageIcon from '@lucide/svelte/icons/image';
	import Lock from '@lucide/svelte/icons/lock';
	import MapPin from '@lucide/svelte/icons/map-pin';
	import Star from '@lucide/svelte/icons/star';
	import Users from '@lucide/svelte/icons/users';
	import X from '@lucide/svelte/icons/x';
	import { onDestroy, onMount, tick } from 'svelte';
	import { beforeNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import DraftUpload from './review-form/DraftUpload.svelte';
	import DraftError from './review-form/DraftError.svelte';
	import { createDraftSubmission } from '#lib/client/draft-submission.svelte.js';
	import WizardAuthorsStep from './review-wizard/WizardAuthorsStep.svelte';
	import WizardBarStep from './review-wizard/WizardBarStep.svelte';
	import WizardBeerStep from './review-wizard/WizardBeerStep.svelte';
	import WizardPhotoStep from './review-wizard/WizardPhotoStep.svelte';
	import WizardRatingStep from './review-wizard/WizardRatingStep.svelte';
	import WizardTextStep from './review-wizard/WizardTextStep.svelte';
	import { normalizeBarAttributes } from '#lib/bar-attributes.js';
	import { OTHER_BEER_BRAND_VALUE, isListedBeerBrand } from '#lib/beer-brands.js';
	import { REVIEW_RATING_METRICS } from '#lib/review-metadata.js';
	import {
		RESELECT_IMAGE_MESSAGE,
		REVIEW_WIZARD_STEPS,
		REVIEW_WIZARD_STEP_TITLES,
		firstWizardProblem,
		overallRatingWord,
		ratingIndexForPointer,
		weightedReviewScore,
		wizardStepForPointer,
		wizardStepProblems,
		type ReviewWizardProblems,
		type ReviewWizardStep,
		type ReviewWizardValues
	} from '#lib/review-wizard.js';
	import { getReviewAuthorOptions } from '#lib/utils/authors.js';
	import { clampImageFocus, validateImageFile } from '#lib/utils/review-image.js';
	import { calculateOverallRating } from '#lib/utils/ratings.js';
	import { generateSlug } from '#lib/utils/slug.js';
	import type { BarAttributeKey } from '#lib/types/bar-attributes.js';
	import type { NearbyReviewComparison } from '#lib/types/nearby-reviews.js';
	import type { VenueSelection } from '#lib/types/place-suggestion.js';
	import type {
		BarReviewFormData,
		ReviewRatingValues,
		SerializedBarReview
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
		fieldError = '',
		fieldMessage = '',
		previousFormData = null,
		availableUsers = [],
		currentUsername = '',
		nearbyComparison
	}: Props = $props();

	// The form starts from the values that the server sent back after a rejected save, then from
	// the review being edited. The page creates a new wizard for each review, so this runs once.
	function initialValues() {
		const previous = previousFormData;
		const brand = bar?.beerBrand?.trim() ?? '';
		const price = previous?.beerPriceKr ?? bar?.beerPriceKr;
		const volume = previous ? previous.beerVolumeCl : bar?.beerVolumeCl;
		const ratings = Object.fromEntries(
			REVIEW_RATING_METRICS.map((metric) => [
				metric.key,
				previous?.[metric.key] ?? bar?.[metric.key] ?? 0
			])
		) as ReviewRatingValues;
		const rating = previous?.rating ?? bar?.rating;
		const barName = previous?.barName ?? bar?.title ?? '';
		const slug = previous?.slug ?? bar?.slug ?? '';
		const suggested = calculateOverallRating(REVIEW_RATING_METRICS.map((m) => ratings[m.key]));
		const pointerStep = fieldError ? wizardStepForPointer(fieldError) : null;
		const problems: ReviewWizardProblems = {};
		if (pointerStep && fieldMessage) {
			problems[fieldError.startsWith('/') ? fieldError : `/${fieldError}`] = fieldMessage;
		}
		// Only a full page load after a native submission loses the selected file.
		const imageLost = mode === 'create' && previous !== null;
		if (imageLost) problems['/image'] ??= RESELECT_IMAGE_MESSAGE;
		return {
			barName,
			address: previous?.address ?? bar?.location ?? '',
			venueSelection: { placeSelectionId: previous?.placeSelectionId },
			slug,
			slugEdited: mode === 'edit' || (slug !== '' && slug !== generateSlug(barName)),
			beerBrandSelection:
				previous?.beerBrandSelection ??
				(brand ? (isListedBeerBrand(brand) ? brand : OTHER_BEER_BRAND_VALUE) : ''),
			customBeerBrand:
				previous?.customBeerBrand ?? (brand && !isListedBeerBrand(brand) ? brand : ''),
			beerPriceKr: typeof price === 'number' && Number.isFinite(price) ? String(price) : '',
			beerVolumeCl: typeof volume === 'number' && Number.isFinite(volume) ? String(volume) : '',
			isHappyHourPrice: previous?.isHappyHourPrice ?? bar?.isHappyHourPrice ?? false,
			attributes: normalizeBarAttributes(previous?.attributes ?? bar?.attributes),
			authors:
				previous?.authors ??
				getReviewAuthorOptions(currentUsername, [], mode === 'edit' ? bar : null),
			ratings,
			overallOverride:
				typeof rating === 'number' && Number.isInteger(rating) && rating !== suggested
					? rating
					: null,
			description: previous?.description ?? bar?.description ?? '',
			imageFocusX: clampImageFocus(previous?.imageFocusX ?? bar?.imageFocusX ?? 50),
			imageFocusY: clampImageFocus(previous?.imageFocusY ?? bar?.imageFocusY ?? 50),
			problems,
			imageLost,
			step: pointerStep ?? 'photo',
			ratingIndex: pointerStep === 'ratings' ? ratingIndexForPointer(fieldError) : 0,
			// A rejected save means the reviewer has seen every step.
			furthest: fieldError || mode === 'edit' ? REVIEW_WIZARD_STEPS.length - 1 : 0,
			// An edit starts on the list of steps, unless the server pointed at a field.
			showsOverview: mode === 'edit' && !(pointerStep && fieldMessage)
		};
	}

	const initial = initialValues();

	let barName = $state(initial.barName);
	let address = $state(initial.address);
	let venueSelection = $state<VenueSelection>(initial.venueSelection);
	let slug = $state(initial.slug);
	let slugEdited = $state(initial.slugEdited);
	let beerBrandSelection = $state(initial.beerBrandSelection);
	let customBeerBrand = $state(initial.customBeerBrand);
	let beerPriceKr = $state<string | number | undefined>(initial.beerPriceKr);
	let beerVolumeCl = $state<string | number | undefined>(initial.beerVolumeCl);
	let isHappyHourPrice = $state(initial.isHappyHourPrice);
	let attributes = $state<BarAttributeKey[]>(initial.attributes);
	let authors = $state<string[]>(initial.authors);
	let ratings = $state<ReviewRatingValues>(initial.ratings);
	let overallOverride = $state<number | null>(initial.overallOverride);
	let description = $state(initial.description);
	let imageFocusX = $state(initial.imageFocusX);
	let imageFocusY = $state(initial.imageFocusY);
	let newImage = $state<{ file: File; url: string } | null>(null);
	let imageError = $state(initial.imageLost ? initial.problems['/image'] : '');

	// Without scripts the form shows every step at once and submits natively.
	let enhanced = $state(false);
	let step = $state<ReviewWizardStep>(initial.step);
	let furthest = $state(initial.furthest);
	let ratingIndex = $state(initial.ratingIndex);
	let showsOverview = $state(initial.showsOverview);
	let forward = $state(true);
	let problems = $state<ReviewWizardProblems>(initial.problems);
	const { state: upload, submit } = createDraftSubmission();
	let isPreviewingText = $state(false);
	let saveButton = $state<HTMLButtonElement | null>(null);

	const selectableAuthors = $derived(
		getReviewAuthorOptions(
			currentUsername,
			availableUsers.map((user) => user.username),
			mode === 'edit' ? bar : null
		)
	);
	const existingImageUrl = $derived.by(() => {
		const image = bar?.image;
		if (!image) return '';
		return /^(https?:|\/)/.test(image) ? image : `/images/${image}`;
	});
	const previewUrl = $derived(newImage?.url ?? existingImageUrl);
	const weightedScore = $derived(weightedReviewScore(ratings));
	const suggestedRating = $derived(
		calculateOverallRating(REVIEW_RATING_METRICS.map((metric) => ratings[metric.key]))
	);
	const overallRating = $derived(overallOverride ?? suggestedRating);
	const brand = $derived(
		(beerBrandSelection === OTHER_BEER_BRAND_VALUE ? customBeerBrand : beerBrandSelection).trim()
	);
	const stepIndex = $derived(REVIEW_WIZARD_STEPS.indexOf(step));
	const metricCount = REVIEW_RATING_METRICS.length;
	const isLastCreateStep = $derived(mode === 'create' && step === 'authors');
	const hasMoreMetrics = $derived(step === 'ratings' && ratingIndex < metricCount - 1);

	const values = (): ReviewWizardValues => ({
		mode,
		hasImage: Boolean(newImage),
		imageError,
		imageLost: initial.imageLost,
		barName,
		address,
		slug,
		beerBrandSelection,
		customBeerBrand,
		beerPriceKr,
		beerVolumeCl,
		description,
		authors
	});

	// A snapshot to tell whether leaving the page would lose work.
	const snapshot = () =>
		JSON.stringify([
			barName,
			address,
			venueSelection.placeSelectionId,
			slug,
			beerBrandSelection,
			customBeerBrand,
			String(beerPriceKr ?? ''),
			String(beerVolumeCl ?? ''),
			isHappyHourPrice,
			attributes,
			authors,
			ratings,
			overallRating,
			description,
			imageFocusX,
			imageFocusY,
			Boolean(newImage)
		]);
	let initialSnapshot = '';

	$effect(() => {
		if (mode === 'create' && !slugEdited) slug = generateSlug(barName);
	});

	onMount(() => {
		initialSnapshot = snapshot();
		enhanced = true;
		if (Object.keys(problems).length) void focusProblem(Object.keys(problems)[0]);
	});

	onDestroy(() => {
		if (newImage) URL.revokeObjectURL(newImage.url);
	});

	// Values that came back from a rejected save are unsaved work even before they change.
	const hasUnsavedWork = () =>
		Boolean(initialSnapshot) && (previousFormData !== null || snapshot() !== initialSnapshot);

	beforeNavigate(({ cancel, type, shallow }) => {
		if (shallow) return;
		if (upload.phase === 'redirecting' || !hasUnsavedWork()) return;
		if (type === 'leave') {
			cancel();
			return;
		}
		if (!confirm('Vill du lämna recensionen? Ändringarna sparas inte.')) cancel();
	});

	function handleFileChange(file: File | undefined) {
		imageError = validateImageFile(file, mode === 'create');
		if (newImage) URL.revokeObjectURL(newImage.url);
		newImage = file && !imageError ? { file, url: URL.createObjectURL(file) } : null;
		if (newImage) {
			imageFocusX = 50;
			imageFocusY = 50;
		}
		problems = { ...withoutStep('photo'), ...wizardStepProblems('photo', values()) };
		if (!imageError) delete problems['/image'];
	}

	function withoutStep(target: ReviewWizardStep): ReviewWizardProblems {
		return Object.fromEntries(
			Object.entries(problems).filter(([pointer]) => wizardStepForPointer(pointer) !== target)
		);
	}

	/** Shows the problems of a step. True when the step is complete. */
	function validate(target: ReviewWizardStep): boolean {
		const stepProblems = wizardStepProblems(target, values());
		if (upload.problem && wizardStepForPointer(upload.problem.pointer) === target) {
			upload.problem = null;
		}
		problems = { ...withoutStep(target), ...stepProblems };
		const [first] = Object.keys(stepProblems);
		if (first) void focusProblem(first);
		return !first;
	}

	const problemTargets: Record<string, string> = {
		'/image': 'image-picker-section',
		'/bar-name': 'bar-name',
		'/address': 'address',
		'/slug': 'slug',
		'/beer-price': 'beer-price',
		'/beer-brand': 'beer-brand',
		'/custom-beer-brand': 'custom-beer-brand',
		'/rating': 'rating',
		'/description': 'description',
		'/authors': 'authors-section'
	};

	async function focusProblem(pointer: string) {
		const normalized = pointer.startsWith('/') ? pointer : `/${pointer}`;
		// The text field is hidden while its preview shows.
		if (normalized === '/description') isPreviewingText = false;
		await tick();
		const slugDetails = document.getElementById('slug')?.closest('details');
		if (normalized === '/slug' && slugDetails) slugDetails.open = true;
		// Rating problems name the aspect, whose fieldset has the aspect's key as its id.
		const target = document.getElementById(problemTargets[normalized] ?? normalized.slice(1));
		target?.focus({ preventScroll: true });
		target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
	}

	async function focusStep() {
		await tick();
		const section = document.getElementById(`wizard-step-${step}`);
		section?.querySelector<HTMLElement>('.wizard-heading')?.focus({ preventScroll: true });
		document.getElementById('review-wizard')?.scrollIntoView({ block: 'start' });
	}

	function goTo(target: ReviewWizardStep) {
		const targetIndex = REVIEW_WIZARD_STEPS.indexOf(target);
		forward = targetIndex >= stepIndex;
		if (target === 'ratings') ratingIndex = forward ? 0 : metricCount - 1;
		step = target;
		furthest = Math.max(furthest, targetIndex);
		void focusStep();
	}

	function open(target: ReviewWizardStep) {
		forward = true;
		ratingIndex = 0;
		step = target;
		showsOverview = false;
		void focusStep();
	}

	async function returnToOverview() {
		showsOverview = true;
		await tick();
		document.getElementById(`wizard-row-${step}`)?.focus();
	}

	function next() {
		if (hasMoreMetrics) {
			forward = true;
			ratingIndex += 1;
			return;
		}
		if (!validate(step)) return;
		if (mode === 'edit') void returnToOverview();
		else {
			const following = REVIEW_WIZARD_STEPS[stepIndex + 1];
			if (following) goTo(following);
		}
	}

	function back() {
		if (step === 'ratings' && ratingIndex > 0) {
			forward = false;
			ratingIndex -= 1;
		} else if (mode === 'edit') void returnToOverview();
		else if (stepIndex > 0) goTo(REVIEW_WIZARD_STEPS[stepIndex - 1]);
	}

	async function handleSubmit(event: SubmitEvent) {
		if (upload.phase !== 'idle') {
			event.preventDefault();
			return;
		}
		if (!enhanced) return;
		// Enter in a text field submits the form; on a step that only moves on.
		if (event.submitter !== saveButton) {
			event.preventDefault();
			next();
			return;
		}
		const problem = firstWizardProblem(values());
		if (problem) {
			event.preventDefault();
			problems = { ...withoutStep(problem.step), ...wizardStepProblems(problem.step, values()) };
			showsOverview = false;
			forward = REVIEW_WIZARD_STEPS.indexOf(problem.step) >= stepIndex;
			step = problem.step;
			void focusProblem(problem.pointer);
			return;
		}
		if (mode === 'edit') {
			upload.phase = 'redirecting';
			return;
		}

		problems = {};
		const failure = await submit(event);
		if (!failure) return;
		const target = wizardStepForPointer(failure.pointer);
		if (!target) return;
		if (target === 'photo') {
			handleFileChange(undefined);
			imageError = failure.message;
		}
		problems = { [failure.pointer]: failure.message };
		if (target === 'ratings') ratingIndex = ratingIndexForPointer(failure.pointer);
		forward = REVIEW_WIZARD_STEPS.indexOf(target) >= stepIndex;
		step = target;
		void focusProblem(failure.pointer);
	}

	// A step has no submit button, so Enter in a one-line field moves to the next step.
	function handleKeydown(event: KeyboardEvent) {
		const target = event.target;
		if (!enhanced || event.defaultPrevented || event.key !== 'Enter' || event.isComposing) return;
		if (
			!(target instanceof HTMLInputElement) ||
			['checkbox', 'radio', 'file'].includes(target.type)
		) {
			return;
		}
		event.preventDefault();
		if (mode === 'edit' && showsOverview) saveButton?.click();
		else if (isLastCreateStep) saveButton?.click();
		else next();
	}

	function isHidden(target: ReviewWizardStep) {
		return enhanced && (showsOverview || step !== target);
	}

	function hasProblems(target: ReviewWizardStep) {
		return Object.keys(problems).some((pointer) => wizardStepForPointer(pointer) === target);
	}

	const stepIcons = {
		photo: ImageIcon,
		bar: MapPin,
		beer: Beer,
		ratings: Star,
		text: AlignLeft,
		authors: Users
	};

	function summary(target: ReviewWizardStep): string {
		switch (target) {
			case 'photo':
				return newImage ? 'Ny bild' : 'Nuvarande bild';
			case 'bar':
				return [barName, address.split(',')[0]].filter((part) => part.trim()).join(' · ');
			case 'beer': {
				const price = String(beerPriceKr ?? '').trim();
				return [brand, price && `${price} kr${isHappyHourPrice ? '*' : ''}`]
					.filter(Boolean)
					.join(' · ');
			}
			case 'ratings':
				return `Viktat ${weightedScore.toLocaleString('sv-SE', { maximumFractionDigits: 2 })} av 5`;
			case 'text': {
				const lines = description.split('\n').filter((line) => line.trim()).length;
				return `${overallRatingWord(overallRating)} · ${lines} ${lines === 1 ? 'rad' : 'rader'}`;
			}
			case 'authors':
				return selectableAuthors.filter((name) => authors.includes(name)).join(', ');
		}
	}

	const nextLabel = $derived.by(() => {
		if (hasMoreMetrics) return `Nästa: ${REVIEW_RATING_METRICS[ratingIndex + 1].label}`;
		if (mode === 'edit') return 'Klar';
		const following = REVIEW_WIZARD_STEPS[stepIndex + 1];
		return following ? `Nästa: ${REVIEW_WIZARD_STEP_TITLES[following]}` : 'Spara utkast';
	});
	const canGoBack = $derived(
		mode === 'edit' ? step === 'ratings' && ratingIndex > 0 : stepIndex > 0
	);
</script>

<!-- Enter in a field moves to the next step; the fields themselves stay native. -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<form
	id="review-wizard"
	method="post"
	enctype="multipart/form-data"
	class="mx-auto max-w-xl scroll-mt-24"
	novalidate={enhanced}
	onsubmit={handleSubmit}
	onkeydown={handleKeydown}
>
	{#if upload.problem && upload.problem.pointer !== '/image'}
		<DraftError message={upload.problem.message} focus={upload.problem.pointer === '/'} />
	{:else if !enhanced && fieldMessage}
		<DraftError message={fieldMessage} focus={false} />
	{/if}
	{#if enhanced}
		<div inert={upload.phase !== 'idle'} class="mb-6 flex min-h-11 items-center gap-3">
			{#if mode === 'edit' && !showsOverview}
				<button
					type="button"
					class="btn btn-secondary size-11 shrink-0 px-0"
					aria-label="Alla steg"
					onclick={returnToOverview}
				>
					<ChevronLeft class="size-5" aria-hidden="true" />
				</button>
			{:else}
				<a
					href={mode === 'edit' && bar
						? resolve('/[slug]', { slug: encodeURIComponent(bar.slug) })
						: resolve('/admin/reviews')}
					class="btn btn-secondary size-11 shrink-0 px-0"
					aria-label="Avbryt"
				>
					<X class="size-5" aria-hidden="true" />
				</a>
			{/if}
			<div class="flex flex-1 justify-center">
				{#if mode === 'edit'}
					<p class="font-semibold text-slate-900">
						{showsOverview ? '' : REVIEW_WIZARD_STEP_TITLES[step]}
					</p>
				{:else}
					<ol class="flex items-center gap-1" aria-label="Steg">
						{#each REVIEW_WIZARD_STEPS as item, position (item)}
							<li>
								<button
									type="button"
									class="flex h-11 cursor-pointer items-center px-0.5 focus-visible:outline-2 focus-visible:outline-sky-500 disabled:cursor-default"
									aria-label="Steg {position +
										1} av {REVIEW_WIZARD_STEPS.length}, {REVIEW_WIZARD_STEP_TITLES[
										item
									]}{hasProblems(item) ? ', har fel' : ''}"
									aria-current={item === step ? 'step' : undefined}
									disabled={position > furthest}
									onclick={() => item !== step && goTo(item)}
								>
									<span
										class="block h-1.5 rounded-full transition-all duration-200 motion-reduce:transition-none {item ===
										step
											? 'w-7'
											: 'w-3'} {hasProblems(item)
											? 'bg-red-600'
											: position <= stepIndex
												? 'bg-amber-600'
												: position <= furthest
													? 'bg-slate-400'
													: 'bg-slate-300'}"
									></span>
								</button>
							</li>
						{/each}
					</ol>
				{/if}
			</div>
			<span class="size-11 shrink-0" aria-hidden="true"></span>
		</div>
	{/if}

	{#if enhanced && showsOverview}
		<ul class="space-y-2" aria-label="Recensionens delar">
			{#each REVIEW_WIZARD_STEPS as item (item)}
				{@const Icon = hasProblems(item) ? CircleAlert : stepIcons[item]}
				<li>
					<button
						type="button"
						id="wizard-row-{item}"
						class="glass-panel flex min-h-16 w-full cursor-pointer items-center gap-3 rounded-2xl px-3 py-2 text-left transition-colors hover:bg-white/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500"
						onclick={() => open(item)}
					>
						{#if item === 'photo' && previewUrl}
							<img src={previewUrl} alt="" class="size-10 shrink-0 rounded-xl object-cover" />
						{:else}
							<span
								class="flex size-10 shrink-0 items-center justify-center rounded-full {hasProblems(
									item
								)
									? 'bg-red-100 text-red-800'
									: 'bg-amber-100 text-amber-900'}"
							>
								<Icon class="size-4" aria-hidden="true" />
							</span>
						{/if}
						<span class="min-w-0 flex-1">
							<span class="block font-semibold text-slate-900">
								{REVIEW_WIZARD_STEP_TITLES[item]}
							</span>
							<span
								class="block truncate text-sm {hasProblems(item)
									? 'text-red-700'
									: 'text-slate-600'}"
							>
								{hasProblems(item) ? 'Behöver rättas' : summary(item) || 'Inte ifyllt'}
							</span>
						</span>
						<ChevronRight class="size-4 shrink-0 text-slate-400" aria-hidden="true" />
					</button>
				</li>
			{/each}
		</ul>
	{/if}

	{#each REVIEW_WIZARD_STEPS as item (item)}
		<section
			id="wizard-step-{item}"
			inert={upload.phase !== 'idle'}
			class={enhanced ? 'wizard-step' : 'glass-panel mb-6 p-6 sm:p-8'}
			class:wizard-step--back={enhanced && !forward}
			hidden={isHidden(item)}
		>
			{#if item === 'photo'}
				{#key upload.rejectedImages}
					<WizardPhotoStep
						{mode}
						{previewUrl}
						hasNewImage={Boolean(newImage)}
						bind:imageFocusX
						bind:imageFocusY
						error={problems['/image']}
						onFileChange={handleFileChange}
					/>
				{/key}
			{:else if item === 'bar'}
				<WizardBarStep
					{mode}
					{previewUrl}
					bind:barName
					bind:address
					bind:venueSelection
					bind:slug
					bind:slugEdited
					bind:attributes
					{problems}
					onGenerateSlug={() => (slug = generateSlug(barName))}
				/>
			{:else if item === 'beer'}
				<WizardBeerStep
					bind:beerPriceKr
					bind:beerVolumeCl
					bind:isHappyHourPrice
					bind:beerBrandSelection
					bind:customBeerBrand
					{problems}
				/>
			{:else if item === 'ratings'}
				<WizardRatingStep
					bind:ratings
					bind:index={ratingIndex}
					{enhanced}
					{problems}
					{nearbyComparison}
					{address}
					selectedPosition={venueSelection.position}
					{beerVolumeCl}
					{beerPriceKr}
				/>
			{:else if item === 'text'}
				<WizardTextStep
					{suggestedRating}
					bind:overallOverride
					bind:description
					bind:isPreviewing={isPreviewingText}
					{problems}
				/>
			{:else}
				<WizardAuthorsStep
					{selectableAuthors}
					bind:authors
					{currentUsername}
					{problems}
					isDraft={mode === 'create' || bar?.publicationStatus === 'draft'}
					preview={{
						title: barName,
						rating: overallRating,
						image: previewUrl,
						imageFocusX,
						imageFocusY,
						location: address,
						beerBrand: brand,
						beerPriceKr: Number(beerPriceKr) || undefined,
						isHappyHourPrice,
						attributes
					}}
				/>
			{/if}
		</section>
	{/each}

	{#if mode === 'edit' && bar}
		<input type="hidden" name="id" value={bar._id} />
	{/if}

	<div class="mt-8" class:hidden={enhanced && mode === 'create' && step === 'photo' && !previewUrl}>
		{#if isLastCreateStep}
			<DraftUpload phase={upload.phase} percent={upload.percent} />
		{/if}
		{#if !enhanced || (mode === 'edit' && showsOverview)}
			<button
				bind:this={saveButton}
				type="submit"
				class="btn btn-primary min-h-14 w-full text-base"
				disabled={upload.phase !== 'idle'}
			>
				<Check class="size-5" aria-hidden="true" />
				{#if upload.phase !== 'idle'}Sparar…{:else if mode === 'edit'}Spara ändringar{:else}Spara
					utkast{/if}
			</button>
		{:else if upload.phase === 'idle'}
			<div class="flex gap-3">
				{#if canGoBack}
					<button
						type="button"
						class="btn btn-secondary size-14 shrink-0 px-0"
						aria-label="Tillbaka"
						onclick={back}
					>
						<ChevronLeft class="size-5" aria-hidden="true" />
					</button>
				{/if}
				{#if isLastCreateStep}
					<button
						bind:this={saveButton}
						type="submit"
						class="btn btn-primary min-h-14 flex-1 text-base"
					>
						<Lock class="size-4" aria-hidden="true" />
						Spara utkast
					</button>
				{:else}
					<button type="button" class="btn btn-primary min-h-14 flex-1 text-base" onclick={next}>
						{nextLabel}
						{#if mode === 'edit' && !hasMoreMetrics}
							<Check class="size-5" aria-hidden="true" />
						{:else}
							<ArrowRight class="size-5" aria-hidden="true" />
						{/if}
					</button>
				{/if}
			</div>
		{/if}
		{#if isLastCreateStep}
			<p class="field-help mt-2 text-center">Utkastet är privat tills det publiceras.</p>
		{/if}
	</div>
</form>

<style>
	.wizard-step:not([hidden]) {
		animation: wizard-step-in 260ms cubic-bezier(0.16, 1, 0.3, 1);
	}

	.wizard-step--back:not([hidden]) {
		animation-name: wizard-step-back;
	}

	@keyframes wizard-step-in {
		from {
			opacity: 0;
			transform: translateX(1.5rem);
		}
	}

	@keyframes wizard-step-back {
		from {
			opacity: 0;
			transform: translateX(-1.5rem);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.wizard-step:not([hidden]),
		.wizard-step--back:not([hidden]) {
			animation-name: wizard-step-fade;
		}

		@keyframes wizard-step-fade {
			from {
				opacity: 0;
			}
		}
	}

	:global(.wizard-heading) {
		font-family: var(--font-serif);
		font-size: 2rem;
		line-height: 1.15;
		font-weight: 600;
		letter-spacing: -0.02em;
		text-wrap: balance;
		color: var(--color-slate-900);
	}

	:global(.wizard-heading:focus) {
		outline: none;
	}
</style>
