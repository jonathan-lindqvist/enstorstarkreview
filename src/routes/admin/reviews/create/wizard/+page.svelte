<script lang="ts">
	import ReviewWizard from '#lib/components/ReviewWizard.svelte';
	import { actionDataToReviewFormData } from '#lib/utils/review-form.js';
	import type { PageData } from './$types';
	import type { ReviewFormActionData } from '#lib/types/bar-review.js';

	let { data, form }: { data: PageData; form: ReviewFormActionData | null } = $props();
</script>

<svelte:head>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="page-shell">
	<h1 class="sr-only">Skapa utkast</h1>

	{#if form?.message}
		<div
			class="mx-auto mb-6 max-w-xl scroll-mt-24 rounded-2xl border border-red-300 bg-red-50 p-4 text-sm text-red-800"
			id="draft-error"
			tabindex="-1"
			role="alert"
		>
			{form.message}
		</div>
	{/if}

	{#key form}
		<ReviewWizard
			mode="create"
			fieldError={form?.pointer}
			fieldMessage={form?.message}
			availableUsers={data.availableUsers}
			currentUsername={data.username}
			previousFormData={actionDataToReviewFormData(form)}
			nearbyComparison={data.nearbyComparison}
		/>
	{/key}
</div>
