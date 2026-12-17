import { apiHandler } from '#lib/server/api/http.js';
import { reviewImageResponse } from '#lib/server/api/images.js';
import { reviewImageReadDependencies } from '#lib/server/reviews/image-read-dependencies.js';

export const GET = apiHandler((event) =>
	reviewImageResponse(
		event.params.filename,
		Boolean(event.locals.user),
		event.url.searchParams.getAll('preview'),
		reviewImageReadDependencies
	)
);
