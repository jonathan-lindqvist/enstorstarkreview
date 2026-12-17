import { apiHandler, jsonResponse, requireUser } from '#lib/server/api/http.js';
import { internalErrorProblem, problem } from '#lib/server/api/problem.js';
import { reviewETag, toApiReview } from '#lib/server/api/reviews.js';
import { logAuditEvent } from '#lib/server/audit.js';
import { findActiveReviewById } from '#lib/server/reviews/queries.js';
import { getRequestIp } from '#lib/server/request.js';
import { publishReviewDependencies } from '#lib/server/reviews/production.js';
import { publishReview } from '#lib/server/reviews/publish.js';
import { parseRouteSlug } from '#lib/server/reviews/route-slug.js';

export const POST = apiHandler(async (event) => {
	const ip = getRequestIp(event);
	const slug = parseRouteSlug(event.params.slug ?? '');
	const user = requireUser(event);
	if (user instanceof Response) {
		await logAuditEvent({
			eventType: 'review_publish',
			outcome: 'denied',
			ip,
			targetSlug: slug ?? undefined,
			reason: 'unauthenticated_api_publish'
		});
		return user;
	}

	const result = await publishReview(
		slug,
		{ username: user.username, ip },
		publishReviewDependencies
	);
	if (!result.ok) {
		return result.code === 'storage_failed'
			? internalErrorProblem()
			: problem(result.status, result.code, result.message);
	}

	const review = await findActiveReviewById(result.reviewId);
	if (!review) return internalErrorProblem();

	return jsonResponse(toApiReview(review), { headers: { etag: reviewETag(review) } });
});
