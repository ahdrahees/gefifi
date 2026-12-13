import { afterEach, describe, expect, it } from 'bun:test';

process.env.GCS_BUCKET_NAME = 'test-bucket';
process.env.GCS_AUDIO_BUCKET_NAME = 'test-audio-bucket';

const {
	extractMainBucketObjectPath,
	assertFileContentType,
	getLocalAudioUrl,
	getLocalAudioObjectUrl
} = await import('./file-storage');

function file(name: string, mimetype: string, buffer: Buffer): Express.Multer.File {
	return {
		fieldname: 'file',
		originalname: name,
		encoding: '7bit',
		mimetype,
		size: buffer.length,
		buffer,
		destination: '',
		filename: '',
		path: '',
		stream: null as never
	};
}

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const gif = Buffer.from('GIF89a');
const webp = Buffer.from('RIFF0000WEBP');
const pdf = Buffer.from('%PDF-1.7\n');
const docx = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
const dwg = Buffer.from('AC1015');
const webm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x01]);
const wav = Buffer.from('RIFF0000WAVE');
const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
const dxf = Buffer.from('0\nSECTION\n2\nHEADER\n0\nENDSEC\n0\nEOF\n');
const bmp = Buffer.from([0x42, 0x4d, 0x00, 0x00]);
const tiff = Buffer.from([0x49, 0x49, 0x2a, 0x00]);
const heic = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypheic')]);
const avif = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypavif')]);

describe('extractMainBucketObjectPath', () => {
	it('extracts paths from public URLs', () => {
		expect(
			extractMainBucketObjectPath(
				'https://storage.googleapis.com/test-bucket/attachments/contracts/abc/file.pdf'
			)
		).toBe('attachments/contracts/abc/file.pdf');
	});

	it('extracts paths from signed URLs, ignoring query parameters', () => {
		expect(
			extractMainBucketObjectPath(
				'https://storage.googleapis.com/test-bucket/chat-attachments/chat-1/message-1/file.pdf?X-Goog-Signature=abc'
			)
		).toBe('chat-attachments/chat-1/message-1/file.pdf');
	});

	it('accepts known relative paths', () => {
		expect(extractMainBucketObjectPath('attachments/work-requests/abc/file.png')).toBe(
			'attachments/work-requests/abc/file.png'
		);
		expect(extractMainBucketObjectPath('users/user-1/avatar/file.png')).toBe(
			'users/user-1/avatar/file.png'
		);
	});

	it('does not treat ordinary prose as a storage path', () => {
		expect(extractMainBucketObjectPath('users/guide')).toBeNull();
		expect(extractMainBucketObjectPath('attachments/only-two-parts')).toBeNull();
	});

	it('ignores other buckets and hosts', () => {
		expect(
			extractMainBucketObjectPath('https://storage.googleapis.com/other-bucket/file.pdf')
		).toBeNull();
		expect(extractMainBucketObjectPath('https://example.com/test-bucket/file.pdf')).toBeNull();
	});
});

describe('local audio playback', () => {
	const originalNodeEnv = process.env.NODE_ENV;
	const originalEmulatorHost = process.env.STORAGE_EMULATOR_HOST;

	afterEach(() => {
		if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
		else process.env.NODE_ENV = originalNodeEnv;

		if (originalEmulatorHost === undefined) delete process.env.STORAGE_EMULATOR_HOST;
		else process.env.STORAGE_EMULATOR_HOST = originalEmulatorHost;
	});

	it('returns a same-origin dev proxy URL when the storage emulator is configured', () => {
		process.env.NODE_ENV = 'development';
		process.env.STORAGE_EMULATOR_HOST = '127.0.0.1:9199';

		expect(getLocalAudioUrl('chat-1/message-1.webm')).toBe('/api/dev/voice/chat-1/message-1.webm');
		expect(getLocalAudioObjectUrl('chat-1/message-1.webm')).toBe(
			'http://127.0.0.1:9199/v0/b/test-audio-bucket/o/chat-1%2Fmessage-1.webm?alt=media'
		);
	});

	it('refuses traversal, nested paths, and non-audio files', () => {
		process.env.NODE_ENV = 'development';
		process.env.STORAGE_EMULATOR_HOST = '127.0.0.1:9199';

		expect(getLocalAudioUrl('chat-1/../other/message.webm')).toBeNull();
		expect(getLocalAudioUrl('chat-1/message.pdf')).toBeNull();
		expect(getLocalAudioUrl('message.webm')).toBeNull();
	});

	it('never exposes the dev proxy in production', () => {
		process.env.NODE_ENV = 'production';
		process.env.STORAGE_EMULATOR_HOST = '127.0.0.1:9199';

		expect(getLocalAudioUrl('chat-1/message-1.webm')).toBeNull();
		expect(getLocalAudioObjectUrl('chat-1/message-1.webm')).toBeNull();
	});
});

describe('file content validation', () => {
	it('accepts real signatures for the declared type', () => {
		expect(() => assertFileContentType(file('photo.png', 'image/png', png))).not.toThrow();
		expect(() => assertFileContentType(file('photo.jpg', 'image/jpeg', jpeg))).not.toThrow();
		expect(() => assertFileContentType(file('photo.gif', 'image/gif', gif))).not.toThrow();
		expect(() => assertFileContentType(file('photo.webp', 'image/webp', webp))).not.toThrow();
		expect(() => assertFileContentType(file('quote.pdf', 'application/pdf', pdf))).not.toThrow();
		expect(() =>
			assertFileContentType(
				file(
					'contract.docx',
					'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
					docx
				)
			)
		).not.toThrow();
		expect(() =>
			assertFileContentType(file('plan.dwg', 'application/octet-stream', dwg))
		).not.toThrow();
		expect(() =>
			assertFileContentType(file('plan.dxf', 'application/octet-stream', dxf))
		).not.toThrow();
		expect(() => assertFileContentType(file('logo.svg', 'image/svg+xml', svg))).not.toThrow();
		expect(() => assertFileContentType(file('voice.webm', 'audio/webm', webm))).not.toThrow();
		expect(() => assertFileContentType(file('voice.wav', 'audio/wav', wav))).not.toThrow();
		expect(() => assertFileContentType(file('photo.bmp', 'image/bmp', bmp))).not.toThrow();
		expect(() => assertFileContentType(file('scan.tiff', 'image/tiff', tiff))).not.toThrow();
		expect(() => assertFileContentType(file('photo.heic', 'image/heic', heic))).not.toThrow();
		expect(() => assertFileContentType(file('photo.avif', 'image/avif', avif))).not.toThrow();
	});

	it('rejects a text file renamed as an image', () => {
		expect(() =>
			assertFileContentType(file('fake.png', 'image/png', Buffer.from('MZ not really a png')))
		).toThrow('File content does not match its type');
	});

	it('accepts MIME parameters such as the MediaRecorder codec suffix', () => {
		expect(() =>
			assertFileContentType(file('voice.webm', 'audio/webm;codecs=opus', webm))
		).not.toThrow();
	});

	it('reports a recognized extension/MIME mismatch instead of unsupported', () => {
		expect(() => assertFileContentType(file('photo.png', 'image/jpeg', png))).toThrow(
			'File extension does not match its MIME type'
		);
	});

	it('rejects SVG uploads with scripts or event handlers', () => {
		expect(() =>
			assertFileContentType(
				file('logo.svg', 'image/svg+xml', Buffer.from('<svg onload="alert(1)"></svg>'))
			)
		).toThrow('SVG uploads cannot contain scripts or event handlers.');
		expect(() =>
			assertFileContentType(
				file('logo.svg', 'image/svg+xml', Buffer.from('<svg><text>one = 1</text></svg>'))
			)
		).not.toThrow();
		expect(() =>
			assertFileContentType(
				file(
					'logo.svg',
					'image/svg+xml',
					Buffer.from('<svg><a xlink:href="jav&#x61;script:alert(1)"></a></svg>')
				)
			)
		).toThrow('SVG uploads cannot contain scripts or event handlers.');
		const longPrologue = `<svg>${'<!--' + ' '.repeat(300 * 1024) + '-->'}<script>alert(1)</script></svg>`;
		expect(() =>
			assertFileContentType(file('logo.svg', 'image/svg+xml', Buffer.from(longPrologue)))
		).toThrow('SVG uploads cannot contain scripts or event handlers.');
		const rootAfterPrologue = `<!--${' '.repeat(3000)}--><svg xmlns="http://www.w3.org/2000/svg"></svg>`;
		expect(() =>
			assertFileContentType(file('logo.svg', 'image/svg+xml', Buffer.from(rootAfterPrologue)))
		).not.toThrow();
		expect(() =>
			assertFileContentType(
				file('logo.svg', 'image/svg+xml', Buffer.from('<svg><text>&#60;script&#62;</text></svg>'))
			)
		).not.toThrow();
		expect(() =>
			assertFileContentType(
				file('logo.svg', 'image/svg+xml', Buffer.from('<svg>' + '<a'.repeat(64000)))
			)
		).toThrow();
		expect(() =>
			assertFileContentType(
				file(
					'logo.svg',
					'image/svg+xml',
					Buffer.from(
						'<svg><svg:script xmlns:svg="http://www.w3.org/2000/svg">alert(1)</svg:script></svg>'
					)
				)
			)
		).toThrow('SVG uploads cannot contain scripts or event handlers.');
		expect(() =>
			assertFileContentType(
				file(
					'logo.svg',
					'image/svg+xml',
					Buffer.from(
						'<svg><a xl:href="javascript:alert(1)" xmlns:xl="http://www.w3.org/1999/xlink"></a></svg>'
					)
				)
			)
		).toThrow('SVG uploads cannot contain scripts or event handlers.');
		expect(() =>
			assertFileContentType(
				file(
					'logo.svg',
					'image/svg+xml',
					Buffer.from('<svg><a href="JavaScript:alert(1)"></a></svg>')
				)
			)
		).toThrow('SVG uploads cannot contain scripts or event handlers.');
	});

	it('classifies AVIF files whose major brand is the generic HEIF brand', () => {
		const avifWithGenericMajor = Buffer.concat([
			Buffer.from([0, 0, 0, 0x20]),
			Buffer.from('ftypmif1'),
			Buffer.from([0, 0, 0, 0]),
			Buffer.from('avif')
		]);
		expect(() =>
			assertFileContentType(file('photo.avif', 'image/avif', avifWithGenericMajor))
		).not.toThrow();
	});

	it('rejects a valid file when the declared type disagrees', () => {
		expect(() => assertFileContentType(file('fake.pdf', 'application/pdf', png))).toThrow(
			'File content does not match its type'
		);
		expect(() => assertFileContentType(file('photo.png', 'image/jpeg', png))).toThrow();
	});

	it('does not mistake SVG text containing SECTION for DXF', () => {
		expect(() =>
			assertFileContentType(
				file('logo.svg', 'image/svg+xml', Buffer.from('<svg><title>SECTION</title></svg>'))
			)
		).not.toThrow();
	});

	it('reads the RIFF fourcc at byte offset despite binary length bytes', () => {
		const webpWithHighBytes = Buffer.from([
			0x52, 0x49, 0x46, 0x46, 0xc2, 0x80, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50
		]);
		expect(() =>
			assertFileContentType(file('photo.webp', 'image/webp', webpWithHighBytes))
		).not.toThrow();
	});

	it('rejects unsupported extensions and empty files', () => {
		expect(() =>
			assertFileContentType(file('script.exe', 'application/x-msdownload', Buffer.from('MZ')))
		).toThrow('Unsupported file type');
		expect(() => assertFileContentType(file('empty.png', 'image/png', Buffer.alloc(0)))).toThrow(
			'The uploaded file is empty.'
		);
	});
});
