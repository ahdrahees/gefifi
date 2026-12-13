import { cleanup, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it } from 'vitest';
import Loader from './Loader.svelte';

describe('Loader', () => {
	afterEach(cleanup);

	it('renders the page variant as a polite status with the label and detail', () => {
		render(Loader, {
			variant: 'page',
			label: 'Signing you in…',
			detail: 'Verifying your Google account'
		});

		const status = screen.getByRole('status');
		expect(status).toHaveAttribute('aria-live', 'polite');
		expect(status).toHaveTextContent('Signing you in…');
		expect(status).toHaveTextContent('Verifying your Google account');
		expect(status).toHaveTextContent('Gefifi');
		expect(status.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
	});

	it('renders the section variant with a default label and optional detail', () => {
		render(Loader, { variant: 'section' });

		const status = screen.getByRole('status');
		expect(status).toHaveTextContent('Loading…');
		expect(status.querySelector('.mark--section')).toHaveAttribute('aria-hidden', 'true');
	});

	it('renders the action variant with its default label', () => {
		render(Loader, { variant: 'action' });

		const status = screen.getByRole('status');
		expect(status).toHaveTextContent('Working…');
		expect(status.querySelector('.spinner')).toHaveAttribute('aria-hidden', 'true');
	});

	it('renders determinate progress with ARIA values and a percentage', () => {
		render(Loader, { variant: 'progress', label: 'Uploading photos', value: 64 });

		const bar = screen.getByRole('progressbar', { name: 'Uploading photos' });
		expect(bar).toHaveAttribute('aria-valuemin', '0');
		expect(bar).toHaveAttribute('aria-valuemax', '100');
		expect(bar).toHaveAttribute('aria-valuenow', '64');
		expect(bar).toHaveTextContent('Uploading photos');
		expect(bar).toHaveTextContent('64%');
	});

	it('clamps determinate progress to 0–100', () => {
		const { unmount } = render(Loader, { variant: 'progress', label: 'Over', value: 140 });
		expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
		expect(screen.getByRole('progressbar')).toHaveTextContent('100%');
		unmount();

		render(Loader, { variant: 'progress', label: 'Under', value: -12 });
		expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
		expect(screen.getByRole('progressbar')).toHaveTextContent('0%');
	});

	it('omits the value when progress is indeterminate', () => {
		render(Loader, { variant: 'progress', label: 'Preparing upload' });

		const bar = screen.getByRole('progressbar', { name: 'Preparing upload' });
		expect(bar).not.toHaveAttribute('aria-valuenow');
		expect(bar).not.toHaveTextContent('%');
	});
});
