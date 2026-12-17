import { apiHandler, readJsonBody, requireUser } from '#lib/server/api/http.js';
import { problem } from '#lib/server/api/problem.js';
import { logAuditEvent } from '#lib/server/audit.js';
import { updateBarAward } from '#lib/server/bar-awards.js';
import { getRequestIp } from '#lib/server/request.js';

export const PUT = apiHandler(async (event) => {
	const user = requireUser(event);
	const ip = getRequestIp(event);
	if (user instanceof Response) {
		await logAuditEvent({
			eventType: 'bar_award_update',
			outcome: 'denied',
			ip,
			reason: 'unauthenticated'
		});
		return user;
	}

	const body = await readJsonBody(event.request, 'BarAwardAssignment');
	if (!body.ok) return body.response;

	const result = await updateBarAward(event.params.category, body.value, {
		username: user.username,
		ip
	});
	return result.status === 204
		? new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } })
		: problem(result.status, result.code, result.message);
});
