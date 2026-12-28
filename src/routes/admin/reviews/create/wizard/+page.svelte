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

	<ReviewWizard
		mode="create"
		fieldError={form?.pointer}
		fieldMessage={form?.message}
		availableUsers={data.availableUsers}
		currentUsername={data.username}
		previousFormData={actionDataToReviewFormData(form)}
		nearbyComparison={data.nearbyComparison}
	/>
</div>
