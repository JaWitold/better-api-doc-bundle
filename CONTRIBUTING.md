# Contributing

Bug reports, ideas and pull requests are welcome. For anything bigger than a fix, open an issue first.

## Setup

You need PHP 8.2+, Composer, git and Node.js 22+ (only to run the JavaScript and browser tests, there is no build step).

```bash
composer install
composer demo    # the Bookshop API on http://127.0.0.1:8000/docs, sign in with demo / demo
composer check   # code style, PHPStan, PHPUnit, JavaScript tests
```

The browser tests click through the demo in Chromium. They start it themselves, or use the one already running on port 8000:

```bash
npm ci && npx playwright install chromium
npm test
```

`vendor/bin/phpunit --exclude-group network` skips the test that downloads oasdiff.

## Where things are

| Path | What |
| --- | --- |
| `templates/page.html.twig` | The page: header, account menu, script setup |
| `templates/assets/*.js` | One Swagger UI plugin or pure function per file, inlined into the page |
| `templates/assets/page.css` | All styles, colours are `--doc-*` variables at the top |
| `templates/nelmio/` | Takes over the template name NelmioApiDocBundle renders |
| `src/Changes/`, `src/Command/` | The `better-api-doc:changes` command |
| `tests/App/` | The Bookshop API: demo and test app |
| `tests/browser/` | Playwright tests of the page |

## Guidelines

- The JavaScript runs in the browser as it is: no dependencies, no build step, React comes from Swagger UI.
- Keep it usable with the keyboard and a screen reader, and check both themes.
- Commit subjects start with `[Feature]`, `[Fix]`, `[Refactor]`, `[Test]`, `[Docs]` or `[Chore]`.
