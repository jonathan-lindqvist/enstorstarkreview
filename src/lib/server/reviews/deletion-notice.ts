import { dev } from '$app/env';
import type { Cookies } from '@sveltejs/kit';

const name = dev ? 'review_deleted' : '__Host-review_deleted';
const attributes = { path: '/', httpOnly: true, secure: !dev, sameSite: 'strict' } as const;

export const setDeletionNotice = (cookies: Cookies) => {
	cookies.set(name, '1', { ...attributes, maxAge: 60 });
};

export const consumeDeletionNotice = (cookies: Cookies, request: Request): boolean => {
	const value = cookies.get(name);
	if (
		value === undefined ||
		request.method !== 'GET' ||
		request.headers.get('sec-purpose')?.includes('prefetch')
	) {
		return false;
	}
	cookies.delete(name, attributes);
	return value === '1';
};
