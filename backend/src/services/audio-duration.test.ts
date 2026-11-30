import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { getAudioDurationMs, webmDurationMs } from './audio-duration';

const webmFixture = readFileSync(new URL('./__fixtures__/mediarecorder.webm', import.meta.url));

function vintSize(value: number): Buffer {
	if (value < 0x7f) return Buffer.from([0x80 | value]);
	return Buffer.from([0x40 | (value >> 8), value & 0xff]);
}

function element(id: number[], payload: Buffer): Buffer {
	return Buffer.concat([Buffer.from(id), vintSize(payload.length), payload]);
}

function unknownElement(id: number[], payload: Buffer): Buffer {
	return Buffer.concat([Buffer.from(id), Buffer.from([0xff]), payload]);
}

function craftedWebmWithShortDuration(): Buffer {
	const ebml = element([0x1a, 0x45, 0xdf, 0xa3], Buffer.alloc(0));
	const scale = element([0x2a, 0xd7, 0xb1], Buffer.from([0x0f, 0x42, 0x40]));
	const duration = Buffer.alloc(4);
	duration.writeFloatBE(1_000, 0);
	const info = element(
		[0x15, 0x49, 0xa9, 0x66],
		Buffer.concat([scale, element([0x44, 0x89], duration)])
	);
	const timecode = element([0xe7], Buffer.from([0x03, 0x0d, 0x40]));
	const cluster = unknownElement([0x1f, 0x43, 0xb6, 0x75], timecode);
	const segment = unknownElement([0x18, 0x53, 0x80, 0x67], Buffer.concat([info, cluster]));
	return Buffer.concat([ebml, segment]);
}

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

	test('does not trust a short declared Duration over long clusters', () => {
		expect(webmDurationMs(craftedWebmWithShortDuration())).toBe(201_000);
	});
});

describe('getAudioDurationMs', () => {
	test('uses the WebM parser for browser recordings', async () => {
		const duration = await getAudioDurationMs(webmFixture, 'audio/webm');
		expect(duration).not.toBeNull();
		expect(duration!).toBeGreaterThan(1_500);
	});

	test('detects WebM even when labelled as another audio type', async () => {
		const duration = await getAudioDurationMs(webmFixture, 'audio/ogg');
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
