import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { users } from '#lib/db/users.js';
import { logAuditEvent } from '#lib/server/audit.js';
import { getRequestIp } from '#lib/server/request.js';
import { failReviewForm, failReviewFormProblem } from '#lib/server/reviews/response.js';
import { createReviewDependencies } from '#lib/server/reviews/production.js';
import { createDraftReview } from '#lib/server/reviews/create.js';
import { loadNearbyReviewComparison } from '#lib/server/reviews/nearby-comparison.js';

export const load: PageServerLoad = async (event) => {
	const { locals } = event;
	if (!locals.user) {
		await logAuditEvent({
			eventType: 'review_create',
			outcome: 'denied',
			ip: getRequestIp(event),
			reason: 'unauthenticated_create_page_access'
		});
		throw redirect(302, '/login');
	}

	const allUsers = await users.find().toArray();
	const serializedUsers = allUsers.map((user) => ({
		_id: user._id.toString(),
		username: user.username
	}));

	return {
		username: locals.user.username,
		availableUsers: serializedUsers,
		nearbyComparison: await loadNearbyReviewComparison()
	};
};

export const actions: Actions = {
	default: async (event) => {
		const { request, locals } = event;
		const ip = getRequestIp(event);
		const username = locals.user?.username ?? null;

		if (!locals.user) {
			await logAuditEvent({
				eventType: 'review_create',
				outcome: 'denied',
				ip,
				reason: 'unauthenticated_create_action'
			});
			return failReviewForm(401, 'Du är inte inloggad');
		}

		const currentUsername = locals.user.username;

		await logAuditEvent({
			eventType: 'review_create',
			outcome: 'attempt',
			username,
			ip
		});

		let data: FormData;
		try {
			data = await request.formData();
		} catch (err) {
			console.error('Review form parse failed:', err);
			await logAuditEvent({
				eventType: 'review_create',
				outcome: 'failure',
				username,
				ip,
				reason: 'form_parse_failed'
			});
			return failReviewForm(
				400,
				'Kunde inte läsa formuläret. Kontrollera uppladdningen och försök igen.'
			);
		}

		const result = await createDraftReview(
			data,
			{ username: currentUsername, ip },
			createReviewDependencies
		);
		if (!result.ok) {
			const { problem, formData } = result;
			// Only image validation failures require choosing a different photo.
			if (problem.code === 'image_busy' || problem.code === 'storage_failed') {
				return failReviewForm(problem.status, problem.message, '/', formData);
			}
			return failReviewFormProblem(problem, formData);
		}
		throw redirect(303, `/${encodeURIComponent(result.slug)}`);
	}
};
