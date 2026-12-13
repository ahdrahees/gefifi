// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { usesVirtualKeyboard } from './virtualKeyboard';

const originalTouchPoints = navigator.maxTouchPoints;

function stubDevice({
	coarse,
	fine,
	touchPoints
}: {
	coarse: boolean;
	fine: boolean;
	touchPoints: number;
}) {
	vi.stubGlobal('matchMedia', (query: string) => ({
		matches:
			query === '(pointer: coarse)' ? coarse : query === '(any-pointer: fine)' ? fine : false,
		media: query,
		onchange: null,
		addEventListener: () => {},
		removeEventListener: () => {},
		addListener: () => {},
		removeListener: () => {},
		dispatchEvent: () => false
	}));
	Object.defineProperty(navigator, 'maxTouchPoints', {
		configurable: true,
		value: touchPoints
	});
}

afterEach(() => {
	vi.unstubAllGlobals();
	Object.defineProperty(navigator, 'maxTouchPoints', {
		configurable: true,
		value: originalTouchPoints
	});
});

describe('usesVirtualKeyboard', () => {
	it('treats a coarse touch device as a virtual keyboard', () => {
		stubDevice({ coarse: true, fine: false, touchPoints: 5 });
		expect(usesVirtualKeyboard()).toBe(true);
	});

	it('keeps Enter-to-send on a desktop keyboard', () => {
		stubDevice({ coarse: false, fine: true, touchPoints: 0 });
		expect(usesVirtualKeyboard()).toBe(false);
	});

	it('does not switch a touchscreen laptop with a trackpad to mobile sending', () => {
		stubDevice({ coarse: true, fine: true, touchPoints: 10 });
		expect(usesVirtualKeyboard()).toBe(false);
	});

	it('handles a touch device that reports no coarse pointer', () => {
		stubDevice({ coarse: false, fine: false, touchPoints: 5 });
		expect(usesVirtualKeyboard()).toBe(true);
	});
});
