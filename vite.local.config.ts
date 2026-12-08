import { defineConfig, mergeConfig } from 'vite';
import base from './vite.config';

// Local-only QA config. By default it points at the local mock stack:
//   backend on [::1]:3000, agent on 127.0.0.1:8002.
// Override LOCAL_API_TARGET / LOCAL_AGENT_TARGET when a different local stack
// (or the deployed QA stack) is intentional.
const apiTarget = process.env.LOCAL_API_TARGET || 'http://[::1]:3000';
const agentTarget = process.env.LOCAL_AGENT_TARGET || 'http://127.0.0.1:8002';

const dropOrigin = (proxy: {
	on: (
		event: 'proxyReq',
		handler: (request: { removeHeader: (name: string) => void }) => void
	) => void;
}) => {
	proxy.on('proxyReq', (request) => {
		// The browser -> Vite leg is same-origin. Forwarding the browser Origin
		// makes the local backend or ADK server run a CORS check it does not need.
		request.removeHeader('origin');
	});
};

export default mergeConfig(
	base,
	defineConfig({
		server: {
			host: '0.0.0.0',
			port: 5173,
			strictPort: true,
			allowedHosts: true,
			// Local QA tooling (Java/Firebase emulators, logs, screenshots) lives
			// under .tmp; some JDK installs contain self-referential symlinks that
			// make Vite's watcher loop forever.
			watch: { ignored: ['**/.tmp/**'] },
			proxy: {
				'/api': {
					target: apiTarget,
					changeOrigin: true,
					configure: dropOrigin
				},
				'/apps': {
					target: agentTarget,
					changeOrigin: true,
					configure: dropOrigin
				},
				'/run_sse': {
					target: agentTarget,
					changeOrigin: true,
					configure: dropOrigin
				},
				'/run': {
					target: agentTarget,
					changeOrigin: true,
					configure: dropOrigin
				}
			}
		}
	})
);
