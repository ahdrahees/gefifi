import { defineConfig, mergeConfig } from 'vite';
import base from './vite.config';

// Local-only QA config: proxy production API and the local ADK agent so the
// Tailscale origin is same-origin for the browser (no CORS, no mixed content).
export default mergeConfig(
	base,
	defineConfig({
		server: {
			host: '0.0.0.0',
			port: 5173,
			strictPort: true,
			allowedHosts: true,
			proxy: {
				'/api': {
					target: 'https://gefifi-backend-591968131600.asia-south1.run.app',
					changeOrigin: true,
					secure: true
				},
				'/apps': {
					target: 'http://127.0.0.1:8001',
					changeOrigin: true
				},
				'/run_sse': {
					target: 'http://127.0.0.1:8001',
					changeOrigin: true
				},
				'/run': {
					target: 'http://127.0.0.1:8001',
					changeOrigin: true
				}
			}
		}
	})
);
