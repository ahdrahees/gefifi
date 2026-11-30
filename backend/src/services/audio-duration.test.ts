import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { getAudioDurationMs, webmDurationMs } from './audio-duration';

const webmFixture = readFileSync(new URL('./__fixtures__/mediarecorder.webm', import.meta.url));

function silentWav(seconds: number): Buffer {
	const sampleRate = 8_000;
	const channels = 1;
	const bytesPerSample = 2;
	const dataSize = sampleRate * channels * bytesPerSample * seconds;
	const buffer = Buffer.alloc(44 + dataSize);

	buffer.write('RIFF', 0);
	buffer.writeUInt32LE(36 + dataSize, 4);
	buffer.write('WAVE', 8);
	buffer.write('fmt ', 12);
	buffer.writeUInt32LE(16, 16);
	buffer.writeUInt16LE(1, 20);
	buffer.writeUInt16LE(channels, 22);
	buffer.writeUInt32LE(sampleRate, 24);
	buffer.writeUInt32LE(sampleRate * channels * bytesPerSample, 28);
	buffer.writeUInt16LE(channels * bytesPerSample, 32);
	buffer.writeUInt16LE(bytesPerSample * 8, 34);
	buffer.write('data', 36);
	buffer.writeUInt32LE(dataSize, 40);

	return buffer;
}

describe('webmDurationMs', () => {
	test('reads a MediaRecorder WebM with no duration header', () => {
		const duration = webmDurationMs(webmFixture);
		expect(duration).not.toBeNull();
		expect(duration!).toBeGreaterThan(1_500);
		expect(duration!).toBeLessThan(4_000);
	});

	test('rejects non-WebM input', () => {
		expect(webmDurationMs(Buffer.from('not a webm file'))).toBeNull();
		expect(webmDurationMs(Buffer.alloc(0))).toBeNull();
	});
});

describe('getAudioDurationMs', () => {
	test('uses the WebM parser for browser recordings', async () => {
		const duration = await getAudioDurationMs(webmFixture, 'audio/webm');
		expect(duration).not.toBeNull();
		expect(duration!).toBeGreaterThan(1_500);
	});

	test('reads WAV metadata', async () => {
		const duration = await getAudioDurationMs(silentWav(1), 'audio/wav');
		expect(duration).not.toBeNull();
		expect(duration!).toBeGreaterThan(900);
		expect(duration!).toBeLessThan(1_100);
	});

	test('returns null for unreadable audio', async () => {
		expect(await getAudioDurationMs(Buffer.from('not audio'), 'audio/wav')).toBeNull();
	});
});
