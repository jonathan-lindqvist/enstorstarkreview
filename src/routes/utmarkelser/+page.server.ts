import { error, fail, redirect } from '@sveltejs/kit';
import { isBarAwardKey } from '#lib/bar-awards.js';
import { logAuditEvent } from '#lib/server/audit.js';
import {
	loadBarAwardCandidates,
	parseBarAwardCandidateQuery
} from '#lib/server/bar-award-candidates.js';
import { loadBarAwards, updateBarAward } from '#lib/server/bar-awards.js';
import { readBoundedRequestBody } from '#lib/server/bounded-request-body.js';
import { getRequestIp } from '#lib/server/request.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	const category = locals.user ? url.searchParams.get('redigera') : null;
	const query = isBarAwardKey(category) ? parseBarAwardCandidateQuery(url) : null;
	try {
		const [categories, batch] = await Promise.all([
			loadBarAwards({ includePhotos: true }),
			query ? loadBarAwardCandidates(query) : null
		]);
		return {
			categories,
			picker:
				query && batch && isBarAwardKey(category)
					? { category, search: query.search, cursor: query.cursor, ...batch }
					: null
		};
	} catch {
		throw error(503, 'Kunde inte hämta utmärkelserna. Försök igen.');
	}
};

const fields = ['category', 'version', 'reviewId'];

export const actions: Actions = {
	winner: async (event) => {
		const { locals, request, setHeaders, url } = event;
		const ip = getRequestIp(event);
		const username = locals.user?.username;
		if (!username || request.headers.get('origin') !== url.origin) {
			await logAuditEvent({
				eventType: 'bar_award_update',
				outcome: 'denied',
				ip,
				username,
				reason: username ? 'invalid_origin' : 'unauthenticated'
			});
			return username
				? fail(403, { message: 'Förfrågan kunde inte verifieras.' })
				: fail(401, { message: 'Du behöver logga in.' });
		}
		if (
			request.headers.get('content-type')?.split(';')[0] !== 'application/x-www-form-urlencoded'
		) {
			return fail(415, { message: 'Formuläret kunde inte läsas.' });
		}

		const body = await readBoundedRequestBody(request, 1024);
		if (body === null) {
			setHeaders({ connection: 'close' });
			return fail(413, { message: 'Förfrågan är för stor.' });
		}
		const form = new URLSearchParams(body);
		if (form.size !== fields.length || fields.some((field) => form.getAll(field).length !== 1)) {
			return fail(400, { message: 'Formuläret kunde inte läsas. Ladda om sidan och försök igen.' });
		}
		const category = form.get('category');
		const rawVersion = form.get('version') ?? '';
		const result = await updateBarAward(
			category,
			{
				reviewId: form.get('reviewId') || null,
				version: /^\d{1,16}$/.test(rawVersion) ? Number(rawVersion) : NaN
			},
			{ username, ip }
		);
		if (result.status !== 204) {
			return fail(result.status, {
				category: isBarAwardKey(category) ? category : undefined,
				message:
					result.status === 409
						? 'Utmärkelsen ändrades medan du valde. Kontrollera valet och försök igen.'
						: result.message
			});
		}
		throw redirect(303, `/utmarkelser#${category}`);
	}
};
