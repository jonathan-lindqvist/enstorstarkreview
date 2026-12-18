import { createHash } from 'node:crypto';
import { ObjectId } from 'mongodb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const storage = vi.hoisted(() => ({
	sessions: {
		insertOne: vi.fn(),
		deleteOne: vi.fn(),
		aggregate: vi.fn(),
		findOneAndUpdate: vi.fn()
	},
	users: { collectionName: 'users' }
}));
vi.mock('$app/environment', () => ({ dev: false }));
vi.mock('#lib/db/db.js', () => ({
	default: { collection: (name: keyof typeof storage) => storage[name] }
}));
vi.mock('./audit', () => ({ logAuditEvent: vi.fn() }));

import {
	setWebSessionCookie,
	createSession,
	invalidateSession,
	recordSessionActivity,
	validateSession
} from './auth';

const nextSession = vi.fn();
const dayMs = 24 * 60 * 60 * 1000;
const now = new Date('2026-12-10T12:00:00Z');
const userId = new ObjectId();
const token = 's1_' + 'A'.repeat(43);
const stored = {
	_id: 'sha256:' + createHash('sha256').update(token).digest('hex'),
	user_id: userId,
	created_at: new Date(now.getTime() - 29 * dayMs),
	expires_at: new Date(now.getTime() + 1000),
	user: { _id: userId, username: 'test' }
};
const session = { id: token, createdAt: stored.created_at, expiresAt: stored.expires_at };

describe('session validation', () => {
	beforeEach(() => {
		vi.resetAllMocks();
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(now);
		storage.sessions.aggregate.mockReturnValue({ next: nextSession });
		nextSession.mockResolvedValue(stored);
	});
	afterEach(() => vi.useRealTimers());

	it('stores and revokes only digests of new credentials', async () => {
		const created = await createSession(stored.user_id);
		expect(/^s1_[A-Za-z0-9_-]{43}$/.test(created.id)).toBe(true);
		const key = 'sha256:' + createHash('sha256').update(created.id).digest('hex');
		expect(storage.sessions.insertOne).toHaveBeenCalledWith({
			_id: key,
			user_id: stored.user_id,
			created_at: now,
			expires_at: new Date(now.getTime() + 14 * dayMs)
		});
		await invalidateSession(created.id);
		expect(storage.sessions.deleteOne).toHaveBeenCalledWith({ _id: key });
	});

	it('rejects Lucia credentials without looking up, renewing or deleting a session', async () => {
		const legacy = 'a'.repeat(40);
		expect(await validateSession(legacy)).toEqual({ user: null, session: null });
		await invalidateSession(legacy);
		expect(storage.sessions.aggregate).not.toHaveBeenCalled();
		expect(storage.sessions.findOneAndUpdate).not.toHaveBeenCalled();
		expect(storage.sessions.deleteOne).not.toHaveBeenCalled();
	});

	it.each(['', 'sha256:' + '0'.repeat(64), 's1_short', 'x'.repeat(4000)])(
		'rejects invalid credentials before database access',
		async (token) => {
			expect(await validateSession(token)).toEqual({ user: null, session: null });
			expect(storage.sessions.aggregate).not.toHaveBeenCalled();
		}
	);

	it('sets secure web credentials and clears them with the same scope', () => {
		const cookies = { set: vi.fn(), delete: vi.fn() } as unknown as import('@sveltejs/kit').Cookies;
		setWebSessionCookie(cookies, session);
		const attrs = { path: '/', secure: true, httpOnly: true, sameSite: 'lax' };
		expect(cookies.set).toHaveBeenCalledWith('auth_session', session.id, {
			...attrs,
			expires: session.expiresAt
		});
		setWebSessionCookie(cookies, null);
		expect(cookies.delete).toHaveBeenCalledWith('auth_session', attrs);
	});

	it('loads the session and reviewer in one read during credential validation', async () => {
		expect(await validateSession(token)).toEqual({
			user: { id: userId.toHexString(), username: 'test' },
			session
		});
		expect(storage.sessions.aggregate).toHaveBeenCalledTimes(1);
		expect(storage.sessions.aggregate.mock.calls[0][0][0]).toEqual({ $match: { _id: stored._id } });
		expect(storage.sessions.findOneAndUpdate).not.toHaveBeenCalled();
	});

	it.each([
		{ expires_at: now },
		{ created_at: new Date(now.getTime() - 30 * dayMs) },
		{ created_at: undefined }
	])('denies an expired or unverifiable session without renewing it', async (changes) => {
		nextSession.mockResolvedValueOnce({ ...stored, ...changes });
		expect(await validateSession(token)).toEqual({ user: null, session: null });
		expect(storage.sessions.findOneAndUpdate).not.toHaveBeenCalled();
	});

	it('denies a session whose reviewer account is missing', async () => {
		nextSession.mockResolvedValueOnce(null);
		expect(await validateSession(token)).toEqual({ user: null, session: null });
		expect(storage.sessions.findOneAndUpdate).not.toHaveBeenCalled();
	});

	it('does not write when activity cannot move the deadline further', async () => {
		const cappedSession = { ...session, expiresAt: new Date(now.getTime() + dayMs) };
		expect(await recordSessionActivity(cappedSession)).toEqual(cappedSession);
		expect(storage.sessions.findOneAndUpdate).not.toHaveBeenCalled();
	});

	it('denies renewal at the expiry deadline', async () => {
		vi.setSystemTime(session.expiresAt);
		expect(await recordSessionActivity(session)).toBeNull();
		expect(storage.sessions.findOneAndUpdate).not.toHaveBeenCalled();
	});

	it('caps the renewal at the absolute deadline', async () => {
		const absoluteExpiry = new Date(now.getTime() + dayMs);
		storage.sessions.findOneAndUpdate.mockResolvedValueOnce({ expires_at: absoluteExpiry });
		expect(await recordSessionActivity(session)).toEqual({ ...session, expiresAt: absoluteExpiry });
		expect(storage.sessions.findOneAndUpdate).toHaveBeenCalledExactlyOnceWith(
			{ _id: stored._id, created_at: stored.created_at, expires_at: { $gt: now } },
			{ $max: { expires_at: absoluteExpiry } },
			expect.objectContaining({ returnDocument: 'after' })
		);
	});

	it('denies renewal when revocation wins the race', async () => {
		storage.sessions.findOneAndUpdate.mockResolvedValueOnce(null);
		expect(await recordSessionActivity(session)).toBeNull();
	});
});
