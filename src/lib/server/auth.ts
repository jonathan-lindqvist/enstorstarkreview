import type { User } from '#lib/db/users.js';
import { issueToken, sessionKey } from './auth/credentials';
import { deleteSession, extendSession, findSession, insertSession } from './auth/repository';
import { logAuditEvent } from './audit';

export { sessionCookieName, setWebSessionCookie } from './auth/cookies';

export interface Session {
	id: string;
	createdAt: Date;
	expiresAt: Date;
}

type SessionValidation = { user: App.AuthUser; session: Session } | { user: null; session: null };

const dayMs = 24 * 60 * 60 * 1000;
const idleLifetime = 14 * dayMs;
const absoluteLifetime = 30 * dayMs;
const invalidSession = { user: null, session: null } as const;

export const createSession = async (userId: User['_id']): Promise<Session> => {
	const id = issueToken();
	const createdAt = new Date();
	const expiresAt = new Date(createdAt.getTime() + idleLifetime);
	await insertSession({
		_id: sessionKey(id)!,
		user_id: userId,
		created_at: createdAt,
		expires_at: expiresAt
	});
	return { id, createdAt, expiresAt };
};

export const invalidateSession = async (id: string): Promise<void> => {
	const key = sessionKey(id);
	if (key) await deleteSession(key);
};

const getAbsoluteExpiry = (createdAt: Date): number => createdAt.getTime() + absoluteLifetime;

/** Read the credential and its reviewer without renewing the idle deadline. */
export const validateSession = async (id: string): Promise<SessionValidation> => {
	const key = sessionKey(id);
	if (!key) return invalidSession;
	const stored = await findSession(key);
	if (!stored || !(stored.created_at instanceof Date) || !(stored.expires_at instanceof Date)) {
		return invalidSession;
	}

	const now = Date.now();
	const createdAt = stored.created_at;
	const expiry = Math.min(stored.expires_at.getTime(), getAbsoluteExpiry(createdAt));
	if (!Number.isFinite(expiry) || createdAt.getTime() > now || expiry <= now) {
		return invalidSession;
	}

	return {
		user: { id: stored.user._id.toHexString(), username: stored.user.username },
		session: { id, createdAt, expiresAt: new Date(expiry) }
	};
};

/** Extend a validated session when the request represents activity. */
export const recordSessionActivity = async (session: Session): Promise<Session | null> => {
	const now = new Date();
	if (session.expiresAt <= now) return null;

	const absoluteExpiry = getAbsoluteExpiry(session.createdAt);
	const renewal = Math.min(now.getTime() + idleLifetime, absoluteExpiry);
	if (renewal <= session.expiresAt.getTime()) return session;

	const key = sessionKey(session.id);
	if (!key) return null;
	const updated = await extendSession(key, session.createdAt, now, new Date(renewal));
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
