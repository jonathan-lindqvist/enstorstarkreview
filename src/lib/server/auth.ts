import { dev } from '$app/environment';
import { MongodbAdapter } from '@lucia-auth/adapter-mongodb';
import type { Cookies } from '@sveltejs/kit';
import { Lucia, TimeSpan } from 'lucia';
import db from '#lib/db/db.js';
import { users } from '#lib/db/users.js';
import type { User } from '#lib/types/user.js';
import { logAuditEvent } from './audit';

interface SessionAttributes {
	created_at?: Date;
}

interface SessionDocument extends SessionAttributes {
	_id: string;
	expires_at: Date;
	user_id: string;
}

export interface Session {
	id: string;
	createdAt: Date;
	expiresAt: Date;
}

type SessionWithUser = SessionDocument & { user: Pick<User, '_id' | 'username'> };
type SessionValidation = { user: App.AuthUser; session: Session } | { user: null; session: null };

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

export const createSession = async (userId: string): Promise<Session> => {
	const createdAt = new Date();
	const { id, expiresAt } = await lucia.createSession(userId, { created_at: createdAt });
	return { id, createdAt, expiresAt };
};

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

const getAbsoluteExpiry = (createdAt: Date): number =>
	createdAt.getTime() + absoluteLifetime.milliseconds();

/** Read the credential and its reviewer without renewing the idle deadline. */
export const validateSession = async (id: string): Promise<SessionValidation> => {
	const stored = await sessions
		.aggregate<SessionWithUser>([
			{ $match: { _id: id } },
			{
				$lookup: {
					from: users.collectionName,
					localField: 'user_id',
					foreignField: '_id',
					pipeline: [{ $project: { username: 1 } }],
					as: 'user'
				}
			},
			{ $unwind: '$user' }
		])
		.next();
	if (!(stored?.created_at instanceof Date) || !(stored.expires_at instanceof Date)) {
		return invalidSession;
	}

	const now = Date.now();
	const createdAt = stored.created_at;
	const expiry = Math.min(stored.expires_at.getTime(), getAbsoluteExpiry(createdAt));
	if (!Number.isFinite(expiry) || createdAt.getTime() > now || expiry <= now) {
		return invalidSession;
	}

	return {
		user: { id: stored.user._id, username: stored.user.username },
		session: { id, createdAt, expiresAt: new Date(expiry) }
	};
};

/** Extend a validated session when the request represents activity. */
export const recordSessionActivity = async (session: Session): Promise<Session | null> => {
	const now = new Date();
	if (session.expiresAt <= now) return null;

	const absoluteExpiry = getAbsoluteExpiry(session.createdAt);
	const renewal = Math.min(now.getTime() + idleLifetime.milliseconds(), absoluteExpiry);
	if (renewal <= session.expiresAt.getTime()) return session;

	// A logout or expiry can win the race. Never recreate the row or move its deadline backward.
	const updated = await sessions.findOneAndUpdate(
		{ _id: session.id, created_at: session.createdAt, expires_at: { $gt: now } },
		{ $max: { expires_at: new Date(renewal) } },
		{ projection: { expires_at: 1 }, returnDocument: 'after' }
	);
	if (!updated) return null;

	return {
		...session,
		expiresAt: new Date(Math.min(updated.expires_at.getTime(), absoluteExpiry))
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
