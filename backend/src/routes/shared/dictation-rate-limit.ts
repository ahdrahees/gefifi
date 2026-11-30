// backend/src/routes/shared/dictation-rate-limit.ts
//
// Small in-process sliding-window limiter. It protects a single Cloud Run
// instance; a distributed limiter is still needed if the service scales out.

import { NextFunction, Response } from 'express';
import { AuthenticatedRequest } from '../../auth';

export interface DictationRateLimitOptions {
	windowMs?: number;
	perUser?: number;
	global?: number;
}

export interface DictationRateLimitResult {
	allowed: boolean;
	retryAfterSeconds: number;
}

const DEFAULT_WINDOW_MS = 60_000;
const DEFAULT_PER_USER = 20;
const DEFAULT_GLOBAL = 120;

const userHits = new Map<string, number[]>();
let globalHits: number[] = [];

function prune(hits: number[], now: number, windowMs: number): void {
	while (hits.length > 0 && hits[0] <= now - windowMs) hits.shift();
}

function retryAfter(hits: number[], now: number, windowMs: number): number {
	if (hits.length === 0) return Math.ceil(windowMs / 1000);
	return Math.max(1, Math.ceil((hits[0] + windowMs - now) / 1000));
}

export function checkDictationRateLimit(
	userId: string,
	now = Date.now(),
	options: DictationRateLimitOptions = {}
): DictationRateLimitResult {
	const windowMs = options.windowMs ?? DEFAULT_WINDOW_MS;
	const perUser = options.perUser ?? DEFAULT_PER_USER;
	const globalLimit = options.global ?? DEFAULT_GLOBAL;

	prune(globalHits, now, windowMs);
	if (globalHits.length >= globalLimit) {
		return { allowed: false, retryAfterSeconds: retryAfter(globalHits, now, windowMs) };
	}

	const hits = userHits.get(userId) ?? [];
	prune(hits, now, windowMs);
	if (hits.length >= perUser) {
		userHits.set(userId, hits);
		return { allowed: false, retryAfterSeconds: retryAfter(hits, now, windowMs) };
	}

	hits.push(now);
	userHits.set(userId, hits);
	globalHits.push(now);

	// Keep the map bounded for long-running instances.
	if (userHits.size > 1_000) {
		for (const [key, entries] of userHits) {
			prune(entries, now, windowMs);
			if (entries.length === 0) userHits.delete(key);
		}
	}

	return { allowed: true, retryAfterSeconds: 0 };
}

export function dictationRateLimit(
	req: AuthenticatedRequest,
	res: Response,
	next: NextFunction
): void {
	const userId = req.user?.id;
	if (!userId) {
		next();
		return;
	}

	const result = checkDictationRateLimit(userId);
	if (!result.allowed) {
		res.setHeader('Retry-After', String(result.retryAfterSeconds));
		res.status(429).json({
			message: 'Too many dictation requests. Try again shortly.'
		});
		return;
	}

	next();
}

// Test helper.
export function resetDictationRateLimit(): void {
	userHits.clear();
	globalHits = [];
}
