import { describe, expect, test } from 'bun:test';
import { acquireKeyLock } from './keyed-lock';

describe('acquireKeyLock', () => {
	test('serializes work with the same key', async () => {
		let active = 0;
		let maxActive = 0;
		const order: number[] = [];

		await Promise.all(
			[1, 2, 3].map(async (value) => {
				const release = await acquireKeyLock('contract:request-1');
				active += 1;
				maxActive = Math.max(maxActive, active);
				try {
					await new Promise((resolve) => setTimeout(resolve, 5));
					order.push(value);
				} finally {
					active -= 1;
					release();
				}
			})
		);

		expect(maxActive).toBe(1);
		expect(order).toEqual([1, 2, 3]);
	});

	test('does not block unrelated keys', async () => {
		let active = 0;
		let maxActive = 0;

		const run = async (key: string) => {
			const release = await acquireKeyLock(key);
			active += 1;
			maxActive = Math.max(maxActive, active);
			try {
				await new Promise((resolve) => setTimeout(resolve, 5));
			} finally {
				active -= 1;
				release();
			}
		};

		await Promise.all([run('contract:request-1'), run('contract:request-2')]);
		expect(maxActive).toBe(2);
	});

	test('releases the queue when a task throws', async () => {
		await expect(
			(async () => {
				const release = await acquireKeyLock('contract:request-1');
				try {
					throw new Error('boom');
				} finally {
					release();
				}
			})()
		).rejects.toThrow('boom');

		const release = await acquireKeyLock('contract:request-1');
		expect(typeof release).toBe('function');
		release();
	});
});
