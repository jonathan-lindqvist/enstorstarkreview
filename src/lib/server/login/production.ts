import { users } from '#lib/db/users.js';
import { createSession, invalidateSession, type Session } from '#lib/server/auth.js';
import { logAuditEvent } from '#lib/server/audit.js';
import { clearLoginRateLimit, consumeLoginRateLimit } from '#lib/server/rate-limit.js';
import { verifyLoginCredentials } from './credentials';
import type { LoginDependencies } from './login';

const credentialDependencies = {
	findUser: (username: string) => users.findOne({ username }),
	hash: Bun.password.hash,
	verify: Bun.password.verify
};

export const loginDependencies: LoginDependencies<Session> = {
	consumeRateLimit: consumeLoginRateLimit,
	clearRateLimit: clearLoginRateLimit,
	verifyCredentials: (username, password) =>
		verifyLoginCredentials(username, password, credentialDependencies),
	createSession: (user) => createSession(user._id),
	invalidateSession,
	audit: logAuditEvent
};
