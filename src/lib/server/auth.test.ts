import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const storage = vi.hoisted(() => ({
	sessions: { findOne: vi.fn(), findOneAndUpdate: vi.fn() },
	users: { findOne: vi.fn() }
}));
vi.mock('$app/environment', () => ({ dev: false }));
vi.mock('$lib/db/db', () => ({
	default: { collection: (name: keyof typeof storage) => storage[name] }
}));
vi.mock('./audit', () => ({ logAuditEvent: vi.fn() }));

import { validateSession } from './auth';

const dayMs = 24 * 60 * 60 * 1000;
const now = new Date('2026-12-10T12:00:00Z');
const stored = {
	_id: 'session-id',
	user_id: 'user-id',
	created_at: new Date(now.getTime() - 29 * dayMs),
	expires_at: new Date(now.getTime() + 1000)
};

describe('session validation', () => {
	beforeEach(() => {
		vi.resetAllMocks();
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(now);
		storage.sessions.findOne.mockResolvedValue(stored);
		storage.users.findOne.mockResolvedValue({ _id: 'user-id', username: 'test' });
	});
	afterEach(() => vi.useRealTimers());

	it.each([
		{ expires_at: now },
		{ created_at: new Date(now.getTime() - 30 * dayMs) },
		{ created_at: undefined }
	])('denies an expired or unverifiable session before looking up its user', async (changes) => {
		storage.sessions.findOne.mockResolvedValueOnce({ ...stored, ...changes });
		expect(await validateSession(stored._id, true)).toEqual({ user: null, session: null });
		expect(storage.users.findOne).not.toHaveBeenCalled();
		expect(storage.sessions.findOneAndUpdate).not.toHaveBeenCalled();
	});

	it('checks a passive request without extending the idle deadline', async () => {
		expect(await validateSession(stored._id, false)).toMatchObject({
			session: { expiresAt: stored.expires_at, fresh: false }
		});
		expect(storage.sessions.findOneAndUpdate).not.toHaveBeenCalled();
	});

	it('does not renew a session whose reviewer account is missing', async () => {
		storage.users.findOne.mockResolvedValueOnce(null);
		expect(await validateSession(stored._id, true)).toEqual({ user: null, session: null });
		expect(storage.sessions.findOneAndUpdate).not.toHaveBeenCalled();
	});

	it('caps the renewal at the absolute deadline and leaves later concurrent renewals intact', async () => {
		const absoluteExpiry = new Date(now.getTime() + dayMs);
		storage.sessions.findOneAndUpdate.mockResolvedValueOnce({ expires_at: absoluteExpiry });
		expect(await validateSession(stored._id, true)).toMatchObject({
			session: { expiresAt: absoluteExpiry, fresh: true }
		});
		expect(storage.sessions.findOneAndUpdate).toHaveBeenCalledExactlyOnceWith(
			{ _id: stored._id, created_at: stored.created_at, expires_at: { $gt: now } },
			{ $max: { expires_at: absoluteExpiry } },
			expect.objectContaining({ returnDocument: 'after' })
		);
	});

	it('denies renewal when revocation wins the race', async () => {
		storage.sessions.findOneAndUpdate.mockResolvedValueOnce(null);
		expect(await validateSession(stored._id, true)).toEqual({ user: null, session: null });
	});
});
