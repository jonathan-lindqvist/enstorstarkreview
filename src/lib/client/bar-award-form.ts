import { goto } from '$app/navigation';
import { resolve } from '$app/paths';
import type { ActionResult } from '@sveltejs/kit';
import { barAwardPickerHref, isBarAwardKey } from '#lib/bar-awards.js';

export async function finishBarAwardSave(
	action: URL,
	result: ActionResult,
	update: () => Promise<void>
) {
	if (result.type === 'failure' && result.status === 409) {
		const current = new URL(window.location.href);
		const category = action.searchParams.get('redigera');
		const openCategory = current.searchParams.get('redigera');
		if (current.pathname !== action.pathname || (category !== null && openCategory !== category)) {
			return;
		}

		const retryPath = isBarAwardKey(openCategory)
			? barAwardPickerHref(
					openCategory,
					current.searchParams.get('search') ?? '',
					current.searchParams.get('cursor')
				)
			: (`/utmarkelser#${action.hash.slice(1)}` as const);
		await goto(resolve(retryPath), { replaceState: true, invalidateAll: true });
	}
	await update();
}
