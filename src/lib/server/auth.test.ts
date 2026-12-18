import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const storage = vi.hoisted(() => ({
	sessions: { aggregate: vi.fn(), findOneAndUpdate: vi.fn() },
	users: { collectionName: 'users' }
}));
vi.mock('$app/environment', () => ({ dev: false }));
vi.mock('#lib/db/db.js', () => ({
	default: { collection: (name: keyof typeof storage) => storage[name] }
}));
vi.mock('./audit', () => ({ logAuditEvent: vi.fn() }));

import { recordSessionActivity, validateSession } from './auth';

const nextSession = vi.fn();
const dayMs = 24 * 60 * 60 * 1000;
const now = new Date('2026-12-10T12:00:00Z');
const stored = {
	_id: 'session-id',
	user_id: 'user-id',
	created_at: new Date(now.getTime() - 29 * dayMs),
	expires_at: new Date(now.getTime() + 1000),
	user: { _id: 'user-id', username: 'test' }
};
const session = { id: stored._id, createdAt: stored.created_at, expiresAt: stored.expires_at };

describe('session validation', () => {
	beforeEach(() => {
		vi.resetAllMocks();
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(now);
		storage.sessions.aggregate.mockReturnValue({ next: nextSession });
		nextSession.mockResolvedValue(stored);
	});
	afterEach(() => vi.useRealTimers());

	it('loads the session and reviewer in one read during credential validation', async () => {
		expect(await validateSession(stored._id)).toEqual({
			user: { id: 'user-id', username: 'test' },
			session
		});
		expect(storage.sessions.aggregate).toHaveBeenCalledTimes(1);
		expect(storage.sessions.findOneAndUpdate).not.toHaveBeenCalled();
	});

	it.each([
		{ expires_at: now },
		{ created_at: new Date(now.getTime() - 30 * dayMs) },
		{ created_at: undefined }
	])('denies an expired or unverifiable session without renewing it', async (changes) => {
		nextSession.mockResolvedValueOnce({ ...stored, ...changes });
		expect(await validateSession(stored._id)).toEqual({ user: null, session: null });
		expect(storage.sessions.findOneAndUpdate).not.toHaveBeenCalled();
	});

	it('denies a session whose reviewer account is missing', async () => {
		nextSession.mockResolvedValueOnce(null);
		expect(await validateSession(stored._id)).toEqual({ user: null, session: null });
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
