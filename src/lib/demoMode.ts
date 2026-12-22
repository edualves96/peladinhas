/** True only in the demo build (`npm run build:demo`, Vite mode "demo"), which runs without a server.
 * MODE is replaced at build time, so the other build's code is left out entirely. */
export const IS_DEMO = import.meta.env.MODE === 'demo'
