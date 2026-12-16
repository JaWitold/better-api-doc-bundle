import { test as base, expect } from '@playwright/test';

const test = base.extend({
    page: async ({ page }, use) => {
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await use(page);
        expect(errors, 'uncaught errors on the page').toEqual([]);
    },
});

const open = async (page, suffix = '') => {
    await page.goto(`/docs${suffix}`);
    await page.locator('.opblock-tag').first().waitFor();
};
const operation = (page, tag, id) => page.locator(`#operations-${tag}-${id}`);
const section = (page, tag) => page.locator(`.opblock-tag[data-tag="${tag}"]`);
const status = (page) => page.locator('.api-doc-filters__result [role=status]');
const search = async (page, text) => {
    await page.keyboard.press('Control+k');
    await page.getByRole('combobox', { name: 'Go to' }).fill(text);
};
const signIn = async (page, password) => {
    await page.getByLabel('Username').fill('demo');
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.keyboard.press('Enter');
};
const openBookForm = async (page) => {
    await search(page, 'add a book');
    await page.keyboard.press('Enter');
    const form = operation(page, 'Books', 'post_book_create');
    await form.getByRole('button', { name: 'Try it out' }).click();

    return form;
};
const execute = async (form, body) => {
    await form.locator('textarea').fill(JSON.stringify(body));
    await expect(form.getByText('Matches the schema')).toBeVisible();
    await form.getByRole('button', { name: 'Execute' }).click();
};

test('signs in, shows the session and renews it', async ({ page }) => {
    await open(page);
    await page.locator('.api-doc-session__sign-in').click();
    await signIn(page, 'wrong');
    await expect(page.getByText('Invalid credentials.')).toBeVisible();

    await signIn(page, 'demo');
    await expect(page.locator('.api-doc-session')).toHaveAttribute('data-state', 'active');

    await page.locator('.api-doc-session__toggle').click();
    await expect(page.getByText('renews by itself')).toBeVisible();
    await page.locator('.api-doc-menu__renew').click();
    await expect(page.getByText('Renewed ✓')).toBeVisible();
});

test.describe('search', () => {
    test('lists tags, endpoints and schemas', async ({ page }) => {
        await open(page);
        await search(page, 'order');
        await expect(page.locator('.api-doc-palette__title')).toHaveText(['Tags', 'Endpoints', 'Schemas']);
        await expect(page.getByRole('option').first()).toHaveText(/Orders\s*3 endpoints/);
    });

    test('opens a tag at the top of the page', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 400 });
        await open(page);
        await search(page, 'orders');
        await page.keyboard.press('Enter');
        await expect(page).toHaveURL(/#\/Orders$/);
        await expect(operation(page, 'Orders', 'post_order_create')).toBeVisible();
        await expect.poll(async () => (await section(page, 'Orders').boundingBox()).y).toBeLessThan(160);
    });

    test('opens an endpoint and lists its changes', async ({ page }) => {
        await open(page);
        await page.keyboard.press('/');
        await page.keyboard.type('add a book');
        await page.keyboard.press('Enter');
        const book = operation(page, 'Books', 'post_book_create');
        await expect(book).toHaveClass(/is-open/);
        await expect(book.locator('.api-doc-change-list')).toContainText('tags');
    });

    test('opens an endpoint the filters hide', async ({ page }) => {
        await open(page, '?method=delete');
        await search(page, '/v1/authors');
        await page.keyboard.press('Enter');
        await expect(operation(page, 'Authors', 'get_author_list')).toHaveClass(/is-open/);
        await expect(status(page)).toHaveText('14 endpoints');
    });
});

test('compares the request body with the schema while typing', async ({ page }) => {
    await open(page);
    const form = await openBookForm(page);
    await form.locator('textarea').fill('{"title": "", "authorId": "1", "pages": 3}');
    await expect(form.getByText('4 differences from the schema')).toBeVisible();
    await form.getByRole('button', { name: 'Show', exact: true }).click();
    await expect(form.getByText('must be an integer, is a string')).toBeVisible();
});

test('compares requests in the history and restores one', async ({ page }) => {
    await open(page);
    const form = await openBookForm(page);
    const entries = page.locator('.api-doc-history__summary');
    const history = page.locator('.api-doc-history-open');

    await execute(form, { title: 'Dune', authorId: 1, priceInCents: 1299 });
    await history.click();
    await expect(entries).toHaveCount(1);
    await page.keyboard.press('Escape');
    await execute(form, { title: 'Emma', authorId: 1, priceInCents: 999 });
    await history.click();
    await expect(entries).toHaveCount(2);

    await entries.first().click();
    await page.getByRole('button', { name: 'Compare with previous' }).click();
    await expect(page.locator('.api-doc-history__comparison')).toContainText('"Dune"');

    await entries.nth(1).click();
    await page.getByRole('button', { name: 'Open with these values' }).click();
    await expect(form.locator('textarea')).toHaveValue(/Dune/);
});

test('copies a schema as TypeScript', async ({ page }) => {
    await open(page);
    const form = await openBookForm(page);
    await form.getByRole('button', { name: /Copy as TypeScript/ }).first().click();
    await expect(form.getByText('Copied ✓').first()).toBeVisible();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain('export interface BookInput {');
    expect(copied).toContain('export type BookFormat = "hardcover" | "paperback" | "ebook";');
});

test('filters endpoints and keeps the filters in the URL', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'New only' }).click();
    await expect(status(page)).toHaveText(/^2 of 14/);
    await expect(page).toHaveURL(/new=1/);

    await page.getByRole('button', { name: 'Clear filters' }).first().click();
    await page.locator('label').filter({ hasText: 'Deprecated' }).click();
    await expect(status(page)).toHaveText(/^1 of 14/);
    await expect(page).toHaveURL(/deprecated=only/);

    await page.reload();
    await expect(status(page)).toHaveText(/^1 of 14/);
});

test.describe('endpoints with several tags or none', () => {
    test('are counted once, but under each tag', async ({ page }) => {
        await open(page, '?method=get');
        await expect(status(page)).toHaveText(/^9 of 14/);
        await expect(section(page, 'Authors').locator('.api-doc-tag-count')).toHaveText('3 endpoints');
        await expect(section(page, 'default').locator('.api-doc-tag-count')).toHaveText('1 endpoint');
    });

    test('appear once in the favorites, also after a reload', async ({ page }) => {
        await open(page);
        await section(page, 'Authors').click();
        await operation(page, 'Authors', 'get_author_books').locator('.api-doc-star').click();
        const favorites = page.locator('.opblock[id^="operations-Favorites-"]');
        await expect(favorites).toHaveCount(1);
        await page.reload();
        await expect(favorites).toHaveCount(1);
    });

    test('open from search without a tag', async ({ page }) => {
        await open(page);
        await search(page, 'v1/status');
        await page.keyboard.press('Enter');
        await expect(operation(page, 'default', 'get_status')).toHaveClass(/is-open/);
        await expect(page).toHaveURL(/#\/default\/get_status$/);
    });

    test('open under the tag of a shared link', async ({ page }) => {
        await open(page, '#/Authors/get_author_books');
        await expect(operation(page, 'Authors', 'get_author_books')).toHaveClass(/is-open/);
        await expect(operation(page, 'Books', 'get_author_books')).toHaveCount(0);
    });
});

test('switches the theme and remembers it', async ({ page }) => {
    await open(page);
    await page.locator('.api-doc-session__toggle').click();
    await page.locator('.api-doc-menu__theme').click();
    await expect(page.locator('html')).toHaveClass(/dark-mode/);
    await page.reload();
    await expect(page.locator('html')).toHaveClass(/dark-mode/);
});

test('fits a phone without sideways scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await open(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
