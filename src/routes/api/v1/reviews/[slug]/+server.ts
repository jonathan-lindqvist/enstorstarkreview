import { normalizeBarAttributes } from '#lib/bar-attributes.js';
import {
	apiHandler,
	cachedJsonResponse,
	ifMatchMatches,
	jsonResponse,
	readJsonBody,
	requireUser
} from '#lib/server/api/http.js';
import { internalErrorProblem, notFoundProblem, problem } from '#lib/server/api/problem.js';
import { reviewProblemResponse, toReviewFormData } from '#lib/server/api/review-input.js';
import { reviewETag, toApiReview } from '#lib/server/api/reviews.js';
import { logAuditEvent } from '#lib/server/audit.js';
import { getRequestIp } from '#lib/server/request.js';
import { findActiveReviewById, findVisibleReviewBySlug } from '#lib/server/reviews/queries.js';
import { deleteReview } from '#lib/server/reviews/delete.js';
import { editReview } from '#lib/server/reviews/edit.js';
import {
	deleteReviewDependencies,
	editReviewDependencies
} from '#lib/server/reviews/production.js';
import { parseRouteSlug } from '#lib/server/reviews/route-slug.js';

const STALE_MESSAGE = 'Recensionen ändrades samtidigt. Ladda om sidan och försök igen.';

export const GET = apiHandler(async (event) => {
	const slug = parseRouteSlug(event.params.slug ?? '');
	if (!slug) return notFoundProblem('Recensionen hittades inte');

	const review = await findVisibleReviewBySlug(slug, Boolean(event.locals.user));
	if (!review) return notFoundProblem('Recensionen hittades inte');

	return cachedJsonResponse(event, toApiReview(review), {
		etag: reviewETag(review)
	});
});

export const PUT = apiHandler(async (event) => {
	const ip = getRequestIp(event);
	const user = requireUser(event);
	if (user instanceof Response) {
		await logAuditEvent({
			eventType: 'review_edit',
			outcome: 'denied',
			ip,
			reason: 'unauthenticated_api_edit'
		});
		return user;
	}

	await logAuditEvent({
		eventType: 'review_edit',
		outcome: 'attempt',
		username: user.username,
		ip
	});

	const slug = parseRouteSlug(event.params.slug ?? '');
	if (!slug) return notFoundProblem('Recensionen hittades inte');

	const ifMatch = event.request.headers.get('if-match');
	if (!ifMatch) {
		return problem(
			428,
			'precondition_required',
			'Ange versionen av recensionen (If-Match) för att ändra den.'
		);
	}

	const body = await readJsonBody(event.request, 'ReviewUpdateRequest');
	if (!body.ok) return body.response;

	const existing = await findVisibleReviewBySlug(slug, true);
	if (!existing) return notFoundProblem('Recensionen hittades inte');
	if (!ifMatchMatches(ifMatch, reviewETag(existing))) {
		return problem(412, 'precondition_failed', STALE_MESSAGE);
	}

	// `existing` matches If-Match, and the edit writes only that version, so the kept
	// attributes cannot overwrite a parallel change.
	const form = toReviewFormData(body.value, {
		id: existing._id.toHexString(),
		currentAttributes: normalizeBarAttributes(existing.attributes),
		currentBeerVolumeCl: existing.beerVolumeCl
	});
	if (!form.ok) return form.response;

	const result = await editReview(
		form.data,
		slug,
		{ username: user.username, ip, expectedUpdatedAt: new Date(existing.updatedAt) },
		editReviewDependencies
	);
	if (!result.ok) return reviewProblemResponse(result.problem);

	const review = await findActiveReviewById(result.reviewId);
	if (!review) return internalErrorProblem();

	return jsonResponse(toApiReview(review), { headers: { etag: reviewETag(review) } });
});

export const DELETE = apiHandler(async (event) => {
	const ip = getRequestIp(event);
	const slug = parseRouteSlug(event.params.slug ?? '');
	const user = requireUser(event);
	if (user instanceof Response) {
		await logAuditEvent({
			eventType: 'review_delete',
			outcome: 'denied',
			ip,
			targetSlug: slug ?? undefined,
			reason: 'unauthenticated_api_delete'
		});
		return user;
	}

	const ifMatch = event.request.headers.get('if-match');
	if (!ifMatch) {
		return problem(
			428,
			'precondition_required',
			'Ange versionen av recensionen (If-Match) för att ta bort den.'
		);
	}
	if (!slug) return notFoundProblem('Recensionen hittades inte');

	const existing = await findVisibleReviewBySlug(slug, true);
	if (!existing) return notFoundProblem('Recensionen hittades inte');
	if (!ifMatchMatches(ifMatch, reviewETag(existing))) {
		return problem(412, 'precondition_failed', STALE_MESSAGE);
	}

	const result = await deleteReview(
		slug,
		{ username: user.username, ip, expectedUpdatedAt: new Date(existing.updatedAt) },
		deleteReviewDependencies
	);
	if (!result.ok) {
		return result.code === 'storage_failed'
			? internalErrorProblem()
			: problem(result.status, result.code, result.message);
	}
	return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
});
