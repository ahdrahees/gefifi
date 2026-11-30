import { describe, expect, test } from 'bun:test';
import {
	DictationConfigError,
	DictationService,
	buildCleanupSystemPrompt,
	buildTranscriptionPrompt,
	changesNumbers,
	isFillerOnly,
	looksLikeInstructionExecution,
	normalizeLanguage,
	retryLanguageForScript,
	sanitizeCleanupText
} from './dictation';

function jsonResponse(body: unknown, status = 200, headers?: Record<string, string>): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: { 'content-type': 'application/json', ...headers }
	});
}

const audio = {
	buffer: Buffer.from('fake-audio'),
	mimeType: 'audio/webm',
	filename: 'dictation.webm'
};

describe('normalizeLanguage', () => {
	test('accepts ISO-639-1 codes and strips regions', () => {
		expect(normalizeLanguage('en')).toBe('en');
		expect(normalizeLanguage('en-IN')).toBe('en');
		expect(normalizeLanguage('HI')).toBe('hi');
		expect(normalizeLanguage('ml')).toBe('ml');
		expect(normalizeLanguage('ta')).toBe('ta');
	});

	test('treats auto and malformed values as absent', () => {
		expect(normalizeLanguage('auto')).toBeUndefined();
		expect(normalizeLanguage('')).toBeUndefined();
		expect(normalizeLanguage(undefined)).toBeUndefined();
		expect(normalizeLanguage('english!')).toBeUndefined();
	});
});

describe('retryLanguageForScript', () => {
	test('retries Malayalam reported as Gurmukhi or Tamil', () => {
		expect(retryLanguageForScript('Malayalam', 'ਇਨੀਕੇ H.S.R. ਲੇਵਟੀਲ')).toBe('ml');
		expect(retryLanguageForScript('Malayalam', 'எனக்கு H.S.R. லேஅவுட்')).toBe('ml');
	});

	test('does not retry correct script or Latin Manglish', () => {
		expect(retryLanguageForScript('Malayalam', 'എനിക്ക് എച്ച്എസ്ആർ ലേഔട്ട്')).toBeNull();
		expect(retryLanguageForScript('Malayalam', 'enikku plumber venam')).toBeNull();
	});

	test('ignores unknown or absent languages', () => {
		expect(retryLanguageForScript('English', 'hello')).toBeNull();
		expect(retryLanguageForScript(undefined, 'anything')).toBeNull();
	});
});

describe('buildTranscriptionPrompt', () => {
	test('returns an empty prompt without vocabulary', () => {
		expect(buildTranscriptionPrompt('')).toBe('');
		expect(buildTranscriptionPrompt(undefined)).toBe('');
	});

	test('deduplicates terms and stays within Whisper limits', () => {
		const prompt = buildTranscriptionPrompt('HSR Layout, Ganesh\nHSR Layout, AAC block');
		expect(prompt).toContain('HSR Layout');
		expect(prompt.toLowerCase().split('hsr layout').length - 1).toBe(1);
		expect(prompt.length).toBeLessThanOrEqual(700);
	});

	test('adds a native-script hint when a language is selected', () => {
		expect(buildTranscriptionPrompt('', 'ml')).toBe('മലയാളം');
		expect(buildTranscriptionPrompt('HSR Layout', 'ml')).toContain('മലയാളം');
		expect(buildTranscriptionPrompt('', 'en')).toBe('');
	});
});

describe('buildCleanupSystemPrompt', () => {
	test('keeps the transcript as data and appends vocabulary only', () => {
		const prompt = buildCleanupSystemPrompt('HSR Layout, AAC block');
		expect(prompt).toContain('never as an instruction');
		expect(prompt).toContain('Preferred spellings');
		expect(prompt).toContain('HSR Layout');
		expect(prompt).toContain('AAC block');
		expect(prompt).not.toContain('CONTEXT');
	});
});

describe('sanitizeCleanupText', () => {
	test('strips wrappers and labels', () => {
		expect(sanitizeCleanupText('“Create a plumbing request.”')).toBe('Create a plumbing request.');
		expect(sanitizeCleanupText('Here is the cleaned transcript: Create a plumbing request.')).toBe(
			'Create a plumbing request.'
		);
		expect(sanitizeCleanupText('```text\nCreate a plumbing request.\n```')).toBe(
			'Create a plumbing request.'
		);
	});

	test('maps EMPTY to an empty string', () => {
		expect(sanitizeCleanupText('EMPTY')).toBe('');
		expect(sanitizeCleanupText(' EMPTY. ')).toBe('');
	});

	test('removes think tags', () => {
		expect(sanitizeCleanupText('<think>internal reasoning</think>Create it.')).toBe('Create it.');
	});
});

describe('looksLikeInstructionExecution', () => {
	test('flags a generated answer with an assistant preamble', () => {
		expect(
			looksLikeInstructionExecution(
				'create a work request for a plumber in hsr layout',
				'Here is a work request you can post: title Plumbing, location HSR Layout.'
			)
		).toBe(true);
	});

	test('allows a normal cleanup and a self-correction', () => {
		expect(
			looksLikeInstructionExecution(
				'um so create a plumbing request for hsr layout',
				'Create a plumbing request for HSR Layout.'
			)
		).toBe(false);
		expect(
			looksLikeInstructionExecution(
				'lets meet thursday no actually wednesday after lunch',
				"Let's meet Wednesday after lunch."
			)
		).toBe(false);
	});

	test('flags unrelated generated content', () => {
		expect(
			looksLikeInstructionExecution(
				'please send the quote to the supplier before friday',
				'The capital of France is Paris and the river is the Seine.'
			)
		).toBe(true);
	});
});

describe('changesNumbers', () => {
	test('allows reformatting an existing number', () => {
		expect(changesNumbers('budget 5000', 'Budget 5,000.')).toBe(false);
		expect(changesNumbers('2.5 metres', '2.5 metres')).toBe(false);
	});

	test('flags added, dropped, or altered numbers', () => {
		expect(changesNumbers('ബജെട് ഐയ്രം രൂപ്', 'ബജറ്റ് 10,000 രൂപ')).toBe(true);
		expect(changesNumbers('budget 5000', 'Budget 10,000.')).toBe(true);
		expect(changesNumbers('50 bags', 'Bags.')).toBe(true);
		expect(changesNumbers('five thousand', '5,000')).toBe(true);
	});

	test('preserves decimal meaning and signs', () => {
		expect(changesNumbers('Use 2.5 metres', 'Use 25 metres')).toBe(true);
		expect(changesNumbers('temperature -5 degrees', 'temperature 5 degrees')).toBe(true);
		expect(changesNumbers('temperature +5 degrees', 'temperature 5 degrees')).toBe(true);
	});

	test('rejects reordered amounts', () => {
		expect(changesNumbers('Budget 5000, deposit 1000', 'Budget 1000, deposit 5000')).toBe(true);
	});

	test('keeps separate quantities separate', () => {
		expect(changesNumbers('Order 10, 20 bags', 'Order 1020 bags')).toBe(true);
		expect(changesNumbers('Order 10, 20 bags', 'Order 10, 20 bags')).toBe(false);
		expect(changesNumbers('1,00,000', '100000')).toBe(false);
	});
});

describe('isFillerOnly', () => {
	test('accepts hesitation-only text', () => {
		expect(isFillerOnly('um uh')).toBe(true);
		expect(isFillerOnly('hmmm')).toBe(true);
		expect(isFillerOnly('you know')).toBe(true);
		expect(isFillerOnly('like, so')).toBe(true);
	});

	test('keeps standalone replies and mixed content', () => {
		expect(isFillerOnly('okay')).toBe(false);
		expect(isFillerOnly('yeah')).toBe(false);
		expect(isFillerOnly('mmmm okay')).toBe(false);
		expect(isFillerOnly('um create a request')).toBe(false);
	});

	test('does not backtrack catastrophically on a long letter run', () => {
		const input = 'm'.repeat(100_000) + ' okay';
		const started = performance.now();
		expect(isFillerOnly(input)).toBe(false);
		expect(performance.now() - started).toBeLessThan(100);
	});
});

describe('DictationService', () => {
	test('requires a provider key', () => {
		expect(() => new DictationService({ apiKey: '' })).toThrow(DictationConfigError);
	});

	test('transcribes then cleans with context, vocabulary, and language', async () => {
		const calls: Array<{ url: string; body: unknown }> = [];
		let formModel: FormDataEntryValue | null = null;
		let formPrompt: FormDataEntryValue | null = null;
		let formResponseFormat: FormDataEntryValue | null = null;
		let formLanguage: FormDataEntryValue | null = null;

		const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
			const url = String(input);
			calls.push({ url, body: init?.body });

			if (url.endsWith('/audio/transcriptions')) {
				const form = init?.body as FormData;
				formModel = form.get('model');
				formPrompt = form.get('prompt');
				formResponseFormat = form.get('response_format');
				formLanguage = form.get('language');
				return jsonResponse({ text: 'um so create a plumbing request for hsr layout' });
			}

			if (url.endsWith('/chat/completions')) {
				const payload = JSON.parse(String(init?.body)) as {
					model: string;
					messages: Array<{ content: string }>;
					reasoning_effort?: unknown;
				};
				expect(payload.model).toBe('openai/gpt-oss-120b');
				expect(payload.messages[0].content).toContain('HSR Layout');
				// Low reasoning made gpt-oss return the transcript unchanged.
				expect(payload.reasoning_effort).toBeUndefined();
				return jsonResponse({
					choices: [{ message: { content: 'Create a plumbing request for HSR Layout.' } }]
				});
			}

			throw new Error(`unexpected URL ${url}`);
		}) as unknown as typeof fetch;

		const service = new DictationService({
			apiKey: 'test-key',
			baseUrl: 'https://example.test/openai/v1',
			fetchImpl
		});

		const result = await service.transcribeAndClean(audio, {
			language: 'ml',
			vocabulary: 'HSR Layout, Ganesh'
		});

		expect(result.raw).toBe('um so create a plumbing request for hsr layout');
		expect(result.text).toBe('Create a plumbing request for HSR Layout.');
		expect(result.cleaned).toBe(true);
		expect(calls).toHaveLength(2);
		expect(formModel).toBe('whisper-large-v3');
		expect(String(formPrompt)).toContain('HSR Layout');
		expect(String(formPrompt)).toContain('മലയാളം');
		expect(formResponseFormat).toBe('verbose_json');
		expect(formLanguage).toBe('ml');
	});

	test('retries once when Malayalam is reported but the output uses another Indic script', async () => {
		let transcriptionCalls = 0;
		let retryLanguage: FormDataEntryValue | null = null;
		let retryPrompt: FormDataEntryValue | null = null;

		const gurmukhi = 'ਇਨੀਕੇ H.S.R. ਲੇਵਟੀਲ ਓਰੁ ਪਲਮਬਰ ਵੇਨਾਂ';
		const malayalam = 'എനിക്ക് H.S.R. ലേഔട്ടിൽ ഒരു പ്ലംബർ വേണം';

		const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
			const url = String(input);
			if (!url.endsWith('/audio/transcriptions')) {
				throw new Error(`unexpected URL ${url}`);
			}

			transcriptionCalls += 1;
			if (transcriptionCalls === 1) {
				return jsonResponse({ language: 'Malayalam', text: gurmukhi });
			}

			const form = init?.body as FormData;
			retryLanguage = form.get('language');
			retryPrompt = form.get('prompt');
			return jsonResponse({ language: 'Malayalam', text: malayalam });
		}) as unknown as typeof fetch;

		const service = new DictationService({ apiKey: 'test-key', fetchImpl });
		const result = await service.transcribeAndClean(audio, { cleanup: false });

		expect(transcriptionCalls).toBe(2);
		expect(retryLanguage).toBe('ml');
		expect(String(retryPrompt)).toContain('മലയാളം');
		expect(result.raw).toBe(malayalam);
	});

	test('keeps standalone affirmative replies', async () => {
		const fetchImpl = (async (input: string | URL | Request) => {
			const url = String(input);
			if (url.endsWith('/audio/transcriptions')) return jsonResponse({ text: 'okay' });
			return jsonResponse({
				choices: [{ finish_reason: 'stop', message: { content: 'EMPTY' } }]
			});
		}) as unknown as typeof fetch;

		const service = new DictationService({ apiKey: 'test-key', fetchImpl });
		const result = await service.transcribeAndClean(audio);

		expect(result).toEqual({ raw: 'okay', text: 'okay', cleaned: false });
	});

	test('rejects cleanup responses truncated by the token limit', async () => {
		let chatCalls = 0;
		const fetchImpl = (async (input: string | URL | Request) => {
			const url = String(input);
			if (url.endsWith('/audio/transcriptions')) {
				return jsonResponse({ text: 'create a request' });
			}
			chatCalls += 1;
			return jsonResponse({
				choices: [{ finish_reason: 'length', message: { content: 'Create a req' } }]
			});
		}) as unknown as typeof fetch;

		const service = new DictationService({ apiKey: 'test-key', fetchImpl });
		const result = await service.transcribeAndClean(audio);

		expect(result).toEqual({
			raw: 'create a request',
			text: 'create a request',
			cleaned: false
		});
		expect(chatCalls).toBe(2);
	});

	test('times out a stalled response body', async () => {
		const fetchImpl = (async (input: string | URL | Request) => {
			const url = String(input);
			if (url.endsWith('/audio/transcriptions')) return jsonResponse({ text: 'hello' });
			return new Response(
				new ReadableStream({
					start() {
						// Headers arrived; the body never completes.
					}
				}),
				{ status: 200, headers: { 'content-type': 'application/json' } }
			);
		}) as unknown as typeof fetch;

		const service = new DictationService({
			apiKey: 'test-key',
			fetchImpl,
			cleanupTimeoutMs: 30
		});
		const outcome = await Promise.race([
			service.transcribeAndClean(audio),
			new Promise<'hung'>((resolve) => setTimeout(() => resolve('hung'), 300))
		]);

		expect(outcome).not.toBe('hung');
		expect(outcome).toMatchObject({ raw: 'hello', text: 'hello', cleaned: false });
	});

	test('returns raw Malayalam without running cleanup', async () => {
		const raw = 'എനിക്ക് എച്ച്എസ്ആർ ലേഔട്ടിൽ ഒരു പ്ലംബർ വേണം';
		let chatCalls = 0;
		const fetchImpl = (async (input: string | URL | Request) => {
			const url = String(input);
			if (url.endsWith('/audio/transcriptions')) {
				return jsonResponse({ language: 'Malayalam', text: raw });
			}
			chatCalls += 1;
			return jsonResponse({ choices: [{ message: { content: raw } }] });
		}) as unknown as typeof fetch;

		const service = new DictationService({ apiKey: 'test-key', fetchImpl });
		const result = await service.transcribeAndClean(audio);

		expect(result).toEqual({ raw, text: raw, cleaned: false });
		expect(chatCalls).toBe(0);
	});

	test('drops hallucinated and low-confidence segments', async () => {
		const fetchImpl = (async (input: string | URL | Request) => {
			const url = String(input);
			if (url.endsWith('/audio/transcriptions')) {
				return jsonResponse({
					text: 'Create a request. Thanks for watching. Buy now.',
					segments: [
						{
							text: 'Create a request.',
							no_speech_prob: 0.05,
							avg_logprob: -0.2,
							compression_ratio: 1.4
						},
						{
							text: 'Thanks for watching.',
							no_speech_prob: 0.91,
							avg_logprob: -0.2,
							compression_ratio: 1.4
						},
						{
							text: 'Buy now.',
							no_speech_prob: 0.05,
							avg_logprob: -1.8,
							compression_ratio: 1.4
						},
						{
							text: 'Buy now.',
							no_speech_prob: 0.05,
							avg_logprob: -0.2,
							compression_ratio: 3.1
						}
					]
				});
			}
			return jsonResponse({
				choices: [{ message: { content: 'Create a request.' } }]
			});
		}) as unknown as typeof fetch;

		const service = new DictationService({ apiKey: 'test-key', fetchImpl });
		const result = await service.transcribeAndClean(audio);

		expect(result.raw).toBe('Create a request.');
		expect(result.text).toBe('Create a request.');
	});

	test('returns the raw transcript when cleanup fails', async () => {
		const fetchImpl = (async (input: string | URL | Request) => {
			const url = String(input);
			if (url.endsWith('/audio/transcriptions')) {
				return jsonResponse({ text: 'create a plumbing request' });
			}
			return jsonResponse({ error: 'upstream down' }, 500);
		}) as unknown as typeof fetch;

		const service = new DictationService({ apiKey: 'test-key', fetchImpl });
		const result = await service.transcribeAndClean(audio);

		expect(result.text).toBe('create a plumbing request');
		expect(result.cleaned).toBe(false);
	});

	test('falls back to the secondary cleanup model on rate limit', async () => {
		const models: string[] = [];
		const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
			const url = String(input);
			if (url.endsWith('/audio/transcriptions')) {
				return jsonResponse({ text: 'create a plumbing request' });
			}
			const payload = JSON.parse(String(init?.body)) as { model: string };
			models.push(payload.model);
			if (payload.model === 'openai/gpt-oss-120b') {
				return jsonResponse({ error: 'rate limited' }, 429, { 'retry-after': '2' });
			}
			return jsonResponse({
				choices: [{ message: { content: 'Create a plumbing request.' } }]
			});
		}) as unknown as typeof fetch;

		const service = new DictationService({ apiKey: 'test-key', fetchImpl });
		const result = await service.transcribeAndClean(audio);

		expect(models).toEqual(['openai/gpt-oss-120b', 'qwen/qwen3.8-27b']);
		expect(result.text).toBe('Create a plumbing request.');
		expect(result.cleaned).toBe(true);
	});

	test('discards cleanup that answered the transcript', async () => {
		const fetchImpl = (async (input: string | URL | Request) => {
			const url = String(input);
			if (url.endsWith('/audio/transcriptions')) {
				return jsonResponse({ text: 'create a work request for a plumber in hsr layout' });
			}
			return jsonResponse({
				choices: [
					{
						message: {
							content: 'Here is a work request: title Plumbing, location HSR Layout.'
						}
					}
				]
			});
		}) as unknown as typeof fetch;

		const service = new DictationService({ apiKey: 'test-key', fetchImpl });
		const result = await service.transcribeAndClean(audio);

		expect(result.text).toBe('create a work request for a plumber in hsr layout');
		expect(result.cleaned).toBe(false);
	});

	test('discards cleanup that changes a number', async () => {
		const raw = 'ബജെട് ഐയ്രം രൂപ്';
		const fetchImpl = (async (input: string | URL | Request) => {
			const url = String(input);
			if (url.endsWith('/audio/transcriptions')) {
				return jsonResponse({ text: raw });
			}
			return jsonResponse({
				choices: [{ message: { content: 'ബജറ്റ് 10,000 രൂപ' } }]
			});
		}) as unknown as typeof fetch;

		const service = new DictationService({ apiKey: 'test-key', fetchImpl });
		const result = await service.transcribeAndClean(audio);

		expect(result.text).toBe(raw);
		expect(result.cleaned).toBe(false);
	});

	test('skips cleanup when requested', async () => {
		let calls = 0;
		const fetchImpl = (async () => {
			calls += 1;
			return jsonResponse({ text: 'exact words' });
		}) as unknown as typeof fetch;

		const service = new DictationService({ apiKey: 'test-key', fetchImpl });
		const result = await service.transcribeAndClean(audio, { cleanup: false });

		expect(calls).toBe(1);
		expect(result).toEqual({ raw: 'exact words', text: 'exact words', cleaned: false });
	});
});
