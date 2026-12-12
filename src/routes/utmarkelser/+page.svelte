<script lang="ts">
	import { enhance } from '$app/forms';
	import { afterNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { SubmitFunction } from '@sveltejs/kit';
	import ArrowRight from '@lucide/svelte/icons/arrow-right';
	import Plus from '@lucide/svelte/icons/plus';
	import { BAR_AWARD_CATEGORIES, barAwardPickerHref, isBarAwardKey } from '$lib/bar-awards';
	import { finishBarAwardSave } from '$lib/client/bar-award-form';
	import BarAwardCardContent from '$lib/components/BarAwardCardContent.svelte';
	import BarAwardPicker from '$lib/components/BarAwardPicker.svelte';
	import type { BarAward } from '$lib/types/bar-awards';
	import type { PageProps } from './$types';

	const cardFocus =
		'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-500';

	let { data, form }: PageProps = $props();
	const assignedCategories = $derived(data.categories.filter(({ winner }) => winner !== null));
	const openCategories = $derived(data.categories.filter(({ winner }) => winner === null));
	const failedCategory = $derived(form && 'category' in form ? form.category : undefined);

	afterNavigate(({ from, type }) => {
		if (type === 'enter') return;
		const previousCategory = from?.url.searchParams.get('redigera');
		const targetId = data.picker
			? `award-picker-search-${data.picker.category}`
			: isBarAwardKey(previousCategory)
				? `award-picker-trigger-${previousCategory}`
				: null;
		if (!targetId) return;
		// SvelteKit restores fragment focus on a timer after navigation.
		setTimeout(() => document.getElementById(targetId)?.focus({ preventScroll: true }));
	});

	function clearAward({ action }: Parameters<SubmitFunction>[0]): ReturnType<SubmitFunction> {
		return ({ result, update }) => finishBarAwardSave(action, result, update);
	}
</script>

{#snippet reviewerActions(award: BarAward)}
	<div class="flex flex-wrap items-center gap-2">
		{#if data.picker?.category === award.key}
			<a class="btn btn-secondary" href={resolve(`/utmarkelser#${award.key}`)}>Stäng</a>
		{:else}
			<a
				id={`award-picker-trigger-${award.key}`}
				class="btn btn-secondary"
				href={resolve(barAwardPickerHref(award.key))}
				data-sveltekit-preload-data="off">Byt bar</a
			>
		{/if}
		{#if award.winner}
			<form
				method="post"
				action={data.picker?.category === award.key
					? resolve(barAwardPickerHref(award.key, data.picker.search, data.picker.cursor, 'winner'))
					: `?/winner#${award.key}`}
				use:enhance={clearAward}
			>
				<input type="hidden" name="category" value={award.key} />
				<input type="hidden" name="version" value={award.version} />
				<input type="hidden" name="reviewId" value="" />
				<button class="btn btn-secondary" type="submit">Ta bort utmärkelsen</button>
			</form>
		{/if}
	</div>
{/snippet}

{#snippet categoryError(award: BarAward)}
	{#if failedCategory === award.key && form?.message}
		<p class="mt-2 text-sm text-red-700" role="alert">{form.message}</p>
	{/if}
{/snippet}

{#snippet categoryHeading(award: BarAward)}
	<h3 class="text-lg leading-tight font-semibold wrap-break-word text-slate-900">{award.label}</h3>
	<p id={`${award.key}-description`} class="mt-1 leading-snug text-slate-600">
		{BAR_AWARD_CATEGORIES.find(({ key }) => key === award.key)?.description}
	</p>
{/snippet}

{#snippet categoryGrid(categories: BarAward[], open = false)}
	<ul
		class={open
			? 'grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-5 lg:grid-cols-4'
			: 'grid gap-x-5 gap-y-7 sm:grid-cols-2 lg:grid-cols-3'}
	>
		{#each categories as award (award.key)}
			{@const picker = data.picker?.category === award.key ? data.picker : null}
			<li
				id={award.key}
				class="flex min-w-0 scroll-mt-20 flex-col"
				class:col-span-full={picker !== null}
			>
				{#if picker}
					<div class="flex max-w-3xl flex-wrap items-start justify-between gap-3">
						<div class="min-w-0 flex-1 basis-52">
							{@render categoryHeading(award)}
						</div>
						{@render reviewerActions(award)}
					</div>
					{@render categoryError(award)}
					{#key picker}
						<BarAwardPicker
							category={award.key}
							version={award.version}
							winnerId={award.winner?.id}
							initial={picker}
						/>
					{/key}
				{:else if award.winner}
					{@render categoryHeading(award)}
					<div class="mt-auto pt-3">
						<a
							href={resolve('/[slug]', { slug: encodeURIComponent(award.winner.slug) })}
							aria-label={award.winner.title}
							aria-describedby={`${award.key}-description`}
							class="group relative isolate block aspect-square overflow-hidden rounded-2xl bg-black/90 {cardFocus}"
						>
							<BarAwardCardContent title={award.winner.title} photo={award.winner.photo}>
								{#snippet action()}
									<ArrowRight size={20} strokeWidth={1.75} class="shrink-0" aria-hidden="true" />
								{/snippet}
							</BarAwardCardContent>
						</a>
						{#if data.user}
							<div class="mt-2">
								{@render reviewerActions(award)}
							</div>
						{/if}
					</div>
					{@render categoryError(award)}
				{:else}
					{@render categoryHeading(award)}
					<div class="mt-auto pt-3">
						<a
							id={`award-picker-trigger-${award.key}`}
							href={resolve(barAwardPickerHref(award.key))}
							aria-label={`Välj bar för ${award.label}`}
							aria-describedby={`${award.key}-description`}
							data-sveltekit-preload-data="off"
							class="grid aspect-[4/3] min-h-24 w-full place-items-center rounded-2xl border-2 border-dashed border-slate-500 text-amber-800 transition-colors duration-150 hover:border-amber-700 hover:bg-amber-50/60 active:bg-amber-100/70 hover:no-underline {cardFocus}"
						>
							<Plus size={30} strokeWidth={1.75} aria-hidden="true" />
						</a>
					</div>
					{@render categoryError(award)}
				{/if}
			</li>
		{/each}
	</ul>
{/snippet}

<div class="page-shell">
	<h1 class="text-2xl font-semibold text-balance text-slate-900 sm:text-3xl">Utmärkelser</h1>
	<p class="mt-2 max-w-3xl text-slate-600">
		Recensenterna lyfter fram barer som sticker ut, från pris till stämning.
	</p>
	{#if form?.message && !failedCategory}
		<p class="mt-4 text-sm text-red-700" role="alert">{form.message}</p>
	{/if}

	{#if assignedCategories.length}
		<section class="mt-7" aria-labelledby="assigned-awards">
			<h2 id="assigned-awards" class="mb-4 text-xl font-semibold text-slate-900">
				Utdelade utmärkelser
			</h2>
			{@render categoryGrid(assignedCategories)}
		</section>
	{/if}
	{#if openCategories.length}
		<section class="mt-8" aria-labelledby="open-awards">
			<h2 id="open-awards" class="mb-4 text-xl font-semibold text-slate-900">Öppna kategorier</h2>
			{#if data.user}
				{@render categoryGrid(openCategories, true)}
			{:else}
				<ul class="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
					{#each openCategories as award (award.key)}
						<li id={award.key} class="scroll-mt-20 border-b border-slate-200 py-3">
							{@render categoryHeading(award)}
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	{/if}
</div>
