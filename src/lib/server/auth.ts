import { dev } from '$app/environment';
import { MongodbAdapter } from '@lucia-auth/adapter-mongodb';
import type { Cookies } from '@sveltejs/kit';
import { Lucia, TimeSpan, type Session } from 'lucia';
import db from '$lib/db/db';
import { users } from '$lib/db/users';
import type { User } from '$lib/types/user';
import { logAuditEvent } from './audit';

interface SessionAttributes {
	created_at?: Date;
}

interface SessionDocument extends SessionAttributes {
	_id: string;
	expires_at: Date;
	user_id: string;
}

const sessions = db.collection<SessionDocument>('sessions');
const idleLifetime = new TimeSpan(14, 'd');
const absoluteLifetime = new TimeSpan(30, 'd');
const invalidSession = { user: null, session: null } as const;

const lucia = new Lucia(new MongodbAdapter(sessions, users), {
	sessionExpiresIn: idleLifetime,
	sessionCookie: {
		attributes: {
			secure: !dev
		}
	}
});

declare module 'lucia' {
	interface Register {
		DatabaseSessionAttributes: SessionAttributes;
		DatabaseUserAttributes: Omit<User, '_id'>;
	}
}

export const sessionCookieName = lucia.sessionCookieName;

export const createSession = (userId: string): Promise<Session> =>
	lucia.createSession(userId, { created_at: new Date() });

export const invalidateSession = (sessionId: string): Promise<void> =>
	lucia.invalidateSession(sessionId);

export const setWebSessionCookie = (cookies: Cookies, session: Session | null): void => {
	const cookie = session ? lucia.createSessionCookie(session.id) : lucia.createBlankSessionCookie();
	cookies.set(cookie.name, cookie.value, {
		...cookie.attributes,
		path: '/',
		...(session ? { maxAge: undefined, expires: session.expiresAt } : {})
	});
};

/** Validate both deadlines before accepting the session or extending its idle window. */
export const validateSession = async (
	id: string,
	renew: boolean
): Promise<{ user: App.AuthUser | null; session: Session | null }> => {
	const stored = await sessions.findOne({ _id: id });
	if (!(stored?.created_at instanceof Date) || !(stored.expires_at instanceof Date)) {
		return invalidSession;
	}

	const now = new Date();
	const createdAt = stored.created_at.getTime();
	const absoluteExpiry = createdAt + absoluteLifetime.milliseconds();
	let expiry = Math.min(stored.expires_at.getTime(), absoluteExpiry);
	if (!Number.isFinite(expiry) || createdAt > now.getTime() || expiry <= now.getTime()) {
		return invalidSession;
	}

	const user = await users.findOne({ _id: stored.user_id }, { projection: { username: 1 } });
	if (!user) return invalidSession;

	const renewal = Math.min(now.getTime() + idleLifetime.milliseconds(), absoluteExpiry);
	const fresh = renew && renewal > expiry;
	if (fresh) {
		// A logout or expiry can win the race. Never recreate the row or move its deadline backward.
		const updated = await sessions.findOneAndUpdate(
			{ _id: id, created_at: stored.created_at, expires_at: { $gt: now } },
			{ $max: { expires_at: new Date(renewal) } },
			{ projection: { expires_at: 1 }, returnDocument: 'after' }
		);
		if (!updated) return invalidSession;
		expiry = Math.min(updated.expires_at.getTime(), absoluteExpiry);
	}

	return {
		user: { id: user._id, username: user.username },
		session: { id, userId: user._id, expiresAt: new Date(expiry), fresh }
	};
};

export const logoutSession = async (
	sessionId: string,
	{ username, ip, channel }: { username: string; ip: string; channel: 'web' | 'api' }
): Promise<void> => {
	const event = { eventType: 'logout', username, ip, details: { channel } };
	try {
		await invalidateSession(sessionId);
	} catch {
		await logAuditEvent({ ...event, outcome: 'failure' });
		throw new Error('Session revocation failed');
	}
	await logAuditEvent({ ...event, outcome: 'success' });
};
