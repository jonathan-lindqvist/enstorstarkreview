<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import ArrowUpRight from '@lucide/svelte/icons/arrow-up-right';
	import { barAwardPickerHref } from '$lib/bar-awards';
	import BarAwardPicker from '$lib/components/BarAwardPicker.svelte';
	import type { BarAward } from '$lib/types/bar-awards';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const winners = $derived(data.categories.filter(({ winner }) => winner !== null));
	const openCategories = $derived(data.categories.filter(({ winner }) => winner === null));
	const failedCategory = $derived(form && 'category' in form ? form.category : undefined);
</script>

{#snippet categoryList(categories: BarAward[])}
	<ul class="divide-y divide-slate-200 border-y border-slate-200">
		{#each categories as award (award.key)}
			<li id={award.key} class="scroll-mt-20 py-3.5">
				<div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
					<div class="min-w-0">
						<h3 class="font-semibold text-slate-900">{award.label}</h3>
						{#if award.winner}
							<a
								class="mt-1 inline-flex items-baseline gap-1.5 rounded-sm font-semibold text-amber-900 underline decoration-amber-500/60 underline-offset-4 hover:decoration-current focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-600"
								href={resolve('/[slug]', { slug: encodeURIComponent(award.winner.slug) })}
							>
								<span class="min-w-0 wrap-break-word">{award.winner.title}</span>
								<ArrowUpRight size={14} class="shrink-0 self-center" aria-hidden="true" />
							</a>
						{/if}
					</div>
					{#if data.user}
						<div class="flex flex-wrap items-center gap-2">
							{#if data.picker?.category === award.key}
								<a class="btn btn-secondary" href={resolve(`/barfavoriter#${award.key}`)}>Stäng</a>
							{:else}
								<a
									class="btn btn-secondary"
									href={resolve(barAwardPickerHref(award.key))}
									data-sveltekit-preload-data="off"
									>{award.winner ? 'Byt vinnare' : 'Välj vinnare'}</a
								>
							{/if}
							{#if award.winner}
								<form method="post" action="?/winner" use:enhance>
									<input type="hidden" name="category" value={award.key} />
									<input type="hidden" name="version" value={award.version} />
									<input type="hidden" name="reviewId" value="" />
									<button class="btn btn-secondary" type="submit">Ta bort vinnare</button>
								</form>
							{/if}
						</div>
					{/if}
				</div>
				{#if failedCategory === award.key && form?.message}
					<p class="mt-2 text-sm text-red-700" role="alert">{form.message}</p>
				{/if}
				{#if data.picker?.category === award.key}
					{#key data.picker}
						<BarAwardPicker
							category={award.key}
							version={award.version}
							winnerId={award.winner?.id}
							initial={data.picker}
						/>
					{/key}
				{/if}
			</li>
		{/each}
	</ul>
{/snippet}

<div class="page-shell">
	<div class="max-w-3xl">
		<h1 class="text-2xl font-semibold text-balance text-slate-900 sm:text-3xl">Barfavoriter</h1>
		<p class="mt-2 text-slate-600">
			Våra favoritbarer för olika tillfällen, valda av recensenterna.
		</p>
		{#if form?.message && !failedCategory}
			<p class="mt-4 text-sm text-red-700" role="alert">{form.message}</p>
		{/if}

		{#if winners.length}
			<section class="mt-7" aria-labelledby="award-winners">
				<h2 id="award-winners" class="mb-3 text-xl font-semibold text-slate-900">Vinnare</h2>
				{@render categoryList(winners)}
			</section>
		{/if}
		{#if openCategories.length}
			<section class="mt-7" aria-labelledby="open-awards">
				<h2 id="open-awards" class="mb-3 text-xl font-semibold text-slate-900">
					Kategorier utan vinnare
				</h2>
				{@render categoryList(openCategories)}
			</section>
		{/if}
	</div>
</div>
