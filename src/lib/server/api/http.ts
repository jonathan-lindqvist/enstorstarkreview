import { createHash } from 'crypto';
import { readBoundedRequestBody } from '#lib/server/bounded-request-body.js';
import type { RequestEvent, RequestHandler } from '@sveltejs/kit';
import {
	getRequestBodyLimit,
	validateAgainstSchema,
	type ApiRequestSchemaName,
	type ApiSchemas
} from './openapi';
import { internalErrorProblem, problem, unauthorizedProblem, validationProblem } from './problem';

type ApiUser = NonNullable<App.Locals['user']>;

/** Wraps an API handler so unexpected errors become a problem response instead of HTML. */
export const apiHandler =
	(handler: (event: RequestEvent) => Promise<Response>): RequestHandler =>
	async (event) => {
		try {
			return await handler(event);
		} catch (err) {
			console.error(`API ${event.request.method} ${event.url.pathname} failed:`, err);
			return internalErrorProblem();
		}
	};

/** Returns the bearer-authenticated user, or a 401 problem response. */
export const requireUser = (event: RequestEvent): ApiUser | Response =>
	event.locals.user ?? unauthorizedProblem();

export type BodyResult<T> = { ok: true; value: T } | { ok: false; response: Response };

/** Reads a JSON body and validates it against a request schema from the contract. */
export const readJsonBody = async <Name extends ApiRequestSchemaName>(
	request: Request,
	schema: Name
): Promise<BodyResult<ApiSchemas[Name]>> => {
	const contentType = request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
	if (contentType !== 'application/json') {
		return {
			ok: false,
			response: problem(415, 'unsupported_media_type', 'Förfrågan måste skickas som JSON.')
		};
	}

	const text = await readBoundedRequestBody(request, getRequestBodyLimit(schema));
	if (text === null) {
		return {
			ok: false,
			response: problem(413, 'payload_too_large', 'Förfrågan är för stor.', {
				headers: { connection: 'close' }
			})
		};
	}

	let body: unknown;
	try {
		body = JSON.parse(text);
	} catch {
		return { ok: false, response: problem(400, 'bad_request', 'Förfrågan är inte giltig JSON.') };
	}

	const validation = validateAgainstSchema(schema, body);
	return validation.ok
		? { ok: true, value: validation.value }
		: { ok: false, response: validationProblem(validation.errors) };
};

export const jsonResponse = (
	body: unknown,
	init: { status?: number; headers?: Record<string, string> } = {}
): Response =>
	new Response(JSON.stringify(body), {
		status: init.status ?? 200,
		headers: {
			'content-type': 'application/json',
			'cache-control': 'no-store',
			...init.headers
		}
	});

export const contentETag = (serializedBody: string): string =>
	`"${createHash('sha256').update(serializedBody).digest('base64url').slice(0, 32)}"`;

const normalizeETag = (value: string) => value.trim().replace(/^W\//, '');

/** Weak comparison for GET cache validation; wildcards match an existing representation. */
export const ifNoneMatchMatches = (header: string | null, etag: string): boolean => {
	if (!header) return false;
	const target = normalizeETag(etag);
	return header.split(',').some((candidate) => {
		const value = normalizeETag(candidate);
		return value === '*' || value === target;
	});
};

/** Updates require an explicit current strong tag; wildcard updates are deliberately forbidden. */
export const ifMatchMatches = (header: string | null, etag: string): boolean => {
	if (!header || etag.startsWith('W/')) return false;
	const candidates = header.split(',').map((value) => value.trim());
	if (candidates.includes('*')) return false;
	return candidates.some((value) => value === etag);
};

/**
 * JSON with conditional GET support. Authenticated responses default to no-store.
 * Set publicData only when the payload contains exclusively public data.
 */
export const cachedJsonResponse = (
	event: RequestEvent,
	body: unknown,
	options: { etag?: string; publicData?: boolean } = {}
): Response => {
	const serialized = JSON.stringify(body);
	const etag = options.etag ?? contentETag(serialized);
	const privateCacheControl = options.publicData ? 'private, no-cache' : 'private, no-store';
	const headers = {
		etag,
		vary: 'Authorization',
		'cache-control': event.locals.user ? privateCacheControl : 'no-cache'
	};

	if (ifNoneMatchMatches(event.request.headers.get('if-none-match'), etag)) {
		return new Response(null, { status: 304, headers });
	}

	return new Response(serialized, {
		status: 200,
		headers: { 'content-type': 'application/json', ...headers }
	});
};
