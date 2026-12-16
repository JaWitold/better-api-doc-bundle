import { defineConfig } from '@playwright/test';

export default defineConfig({
    testDir: 'tests/browser',
    fullyParallel: true,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 1 : 0,
    reporter: process.env.CI ? [['list'], ['github']] : 'list',
    use: {
        baseURL: 'http://127.0.0.1:8000',
        colorScheme: 'light',
        permissions: ['clipboard-read', 'clipboard-write'],
        trace: 'retain-on-failure',
        screenshot: 'only-on-failure',
    },
    webServer: {
        command: 'composer demo',
        url: 'http://127.0.0.1:8000/docs',
        env: { PHP_CLI_SERVER_WORKERS: '4' },
        reuseExistingServer: !process.env.CI,
    },
});
