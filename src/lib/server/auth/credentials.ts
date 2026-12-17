import { createHash, randomBytes } from 'node:crypto';

// Keep the wire credential and the MongoDB lookup key in disjoint formats.
export const issueToken = (): string => 's1_' + randomBytes(32).toString('base64url');

export const sessionKey = (token: string): string | null => {
	if (!/^s1_[A-Za-z0-9_-]{43}$/.test(token)) return null;
	return 'sha256:' + createHash('sha256').update(token).digest('hex');
};
