<div align="center">

# Better API Doc Bundle

**Keep [NelmioApiDocBundle](https://github.com/nelmio/NelmioApiDocBundle). Get a docs page your team enjoys using.**

[![CI](https://github.com/JaWitold/better-api-doc-bundle/actions/workflows/ci.yml/badge.svg)](https://github.com/JaWitold/better-api-doc-bundle/actions/workflows/ci.yml)
[![Latest version](https://img.shields.io/packagist/v/jawitold/better-api-doc-bundle)](https://packagist.org/packages/jawitold/better-api-doc-bundle)
[![PHP](https://img.shields.io/packagist/dependency-v/jawitold/better-api-doc-bundle/php)](composer.json)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/overview-dark.png">
  <img src="docs/images/overview-light.png" alt="Docs page of a bookshop API with favorites, filters and New, Updated and Deprecated markers" width="860">
</picture>

</div>

NelmioApiDocBundle is great at turning your Symfony controllers into an OpenAPI document. This bundle takes over from there: it
replaces the Swagger UI page with one made for daily work. Your attributes, configuration and routes stay exactly as they are.

```bash
composer require jawitold/better-api-doc-bundle
```

Open your docs page. That's it.

## What you get

| | |
| --- | --- |
| 🔎 **Go to anything** | `Ctrl K` or `/` finds endpoints, tags and schemas by path, summary or name |
| 🔐 **Real sign-in** | Email and password instead of pasting tokens. Shows when the session ends and renews it |
| ✅ **Body check while you type** | Differences from the schema, by field, before you press Execute. You can still send anything |
| 🕘 **Request history** | Last 15 requests: compare with the previous one, reopen with the same values |
| 🆕 **Change markers** | New, Updated and Deprecated badges with the exact changes, computed from your git history |
| 🧩 **Copy as TypeScript** | Any request, response or schema as ready-to-paste types |
| ⭐ **Favorites and filters** | Pin endpoints, filter by method or deprecation, share the filtered view as a URL |
| 🌗 **Dark mode, phone, keyboard** | Follows the system theme, works on small screens and without a mouse |

No build step, no `assets:install`, no JavaScript dependencies of its own.

<details>
<summary><b>Before and after</b></summary>

| NelmioApiDocBundle | With this bundle |
| --- | --- |
| ![Default Swagger UI page](docs/images/before.png) | ![The same API with this bundle](docs/images/overview-light.png) |

</details>

### Find it

![Search for "book" listing tags, endpoints and schemas](docs/images/search.png)

### Get the request right

![Request body with four differences from the schema listed under the editor](docs/images/body-check.png)

### See what changed between two requests

![Request history comparing two requests field by field](docs/images/history.png)

### Stay signed in

![Account menu with the session end, renew, theme and sign-out](docs/images/session.png)

## Installation

Requires PHP 8.2+, Symfony 6.4, 7.4 or 8, and NelmioApiDocBundle 5 with a
[Swagger UI route](https://symfony.com/bundles/NelmioApiDocBundle/current/index.html).

```bash
composer require jawitold/better-api-doc-bundle
```

Without Symfony Flex, register the bundle yourself:

```php
// config/bundles.php
return [
    // ...
    JaWitold\BetterApiDocBundle\JaWitoldBetterApiDocBundle::class => ['all' => true],
];
```

If your app has its own `templates/bundles/NelmioApiDocBundle/SwaggerUi/index.html.twig`, it is no longer used. Move what you still
need as described in [Customizing the page](#customizing-the-page).

## Sign-in

The account menu appears when your OpenAPI document has an HTTP bearer scheme. Out of the box it takes a pasted token. Give it
your login URL and it becomes a sign-in form. The defaults fit
[LexikJWTAuthenticationBundle](https://github.com/lexik/LexikJWTAuthenticationBundle):

```yaml
# config/packages/better_api_doc.yaml
better_api_doc:
  sign_in:
    path: /api/login_check

nelmio_api_doc:
  documentation:
    components:
      securitySchemes:
        Bearer: { type: http, scheme: bearer, bearerFormat: JWT }
    security:
      - Bearer: []
```

The form sends `POST {"username": "…", "password": "…"}` as JSON and reads `token` from the response. Every name can be changed, see
below. With `renew_path`, the page swaps the token five minutes before it expires: it sends a `POST` with the current token in the
`Authorization` header and expects the same kind of response. Refresh-token flows are not supported.

APIs with other schemes, such as API keys or OAuth 2, keep Swagger UI's own Authorize dialog.

## Change markers

```bash
composer require --dev symfony/process
bin/console better-api-doc:changes
```

The command exists only when `symfony/process` is installed. Production doesn't need it: the docs page only reads the generated file.

The command compares today's API with the one from 7 days ago and writes a small JSON file. The docs page then marks every new, updated and
deprecated endpoint and lists what changed in it. There is nothing to maintain by hand: the old document is generated by the old
commit itself, in a temporary copy of your project, and compared with [oasdiff](https://github.com/oasdiff/oasdiff).

| Option | |
| --- | --- |
| `--since="1 month ago"` | Another period, anything `git` understands |
| `--base=v1.4.0` | Since a commit, tag or branch |
| `--base-spec=old.json` | Since a saved OpenAPI JSON file, without git |
| `--area=internal` | Another NelmioApiDocBundle area |
| `--output=changes.json` | Another file than the configured one |
| `--changelog=changelog.json` | Also keep the full oasdiff changelog, for example for a pull request comment |

It needs `git`, `tar` and Composer. oasdiff is taken from `PATH`, or a pinned, checksum-verified release is downloaded to
`var/better-api-doc` on Linux and macOS. Markers disappear a week after the file was written (later for longer periods), so run the
command on every deployment and ship the file with your app:

<details>
<summary>GitHub Actions</summary>

```yaml
- uses: actions/checkout@v7
  with:
    fetch-depth: 0 # the command needs the history
- uses: shivammathur/setup-php@v2
- uses: ramsey/composer-install@4.0.0
- run: bin/console better-api-doc:changes
  continue-on-error: true # missing markers should not stop a deployment
# then build your image or package with var/better-api-doc/changes.json in it
```

</details>

<details>
<summary>GitLab CI</summary>

```yaml
api_doc_changes:
  variables:
    GIT_DEPTH: 0 # the command needs the history
  script:
    - composer install
    - bin/console better-api-doc:changes
  allow_failure: true # missing markers should not stop a deployment
  artifacts:
    paths: [var/better-api-doc/changes.json]
```

</details>

If your image build leaves out `var/`, point `changes.file` somewhere else.

## Configuration

Everything is optional. These are the defaults:

```yaml
better_api_doc:
  sign_in:
    path: null                # URL of the login endpoint; null: only pasted tokens
    renew_path: null          # URL that swaps a valid token for a new one; null: no renewal
    username_field: username  # "email" also makes it an email input
    password_field: password
    token_field: token
    test_login:               # signs in by itself, see the warning
      username: null
      password: null
  changes:
    file: '%kernel.project_dir%/var/better-api-doc/changes.json'
    oasdiff: null             # path of the binary; null: PATH, then download
```

> [!WARNING]
> `test_login` is printed into the HTML. Use it only on a local or private environment, for example under `when@dev`.

The bundle also sets defaults for a large API in Nelmio's `html_config.swagger_ui_config`: collapsed tags, filter and deep links.
Your own values win, but keep `layout: BaseLayout` and `filter: true`, the page builds on both.

### Customizing the page

Override the template like any other bundle template and replace only the blocks you need:

```twig
{# templates/bundles/JaWitoldBetterApiDocBundle/page.html.twig #}
{% extends '@!JaWitoldBetterApiDoc/page.html.twig' %}

{% block stylesheets %}
    {{ parent() }}
    <style>
        :root { --doc-accent: #7c3aed; }
        html.dark-mode { --doc-accent: #a78bfa; }
    </style>
{% endblock %}
```

All colours are variables, listed at the top of [`page.css`](templates/assets/page.css).

## Questions

<details>
<summary>Does it change my OpenAPI document?</summary>

No. It only replaces the HTML page. `/api/doc.json`, `nelmio:apidoc:dump` and everything generated from them stay the same.

</details>

<details>
<summary>What about Redoc, Scalar and Stoplight?</summary>

Their pages are left alone. This bundle only replaces the Swagger UI one.

</details>

<details>
<summary>Does it work offline or behind a strict proxy?</summary>

Its own scripts and styles are inlined. Swagger UI itself comes from a CDN, which you can change with Nelmio's
`html_config.assets_mode: offline`.

</details>

<details>
<summary>What is stored in the browser?</summary>

Theme, favorites and the last 15 requests (without responses) in `localStorage`, the token in `sessionStorage`. Nothing is sent
anywhere but to your API.

</details>

## Try the demo

```bash
git clone https://github.com/JaWitold/better-api-doc-bundle && cd better-api-doc-bundle
composer install && composer demo
```

Then open <http://127.0.0.1:8000/docs> and sign in with `demo` / `demo`. See [CONTRIBUTING.md](CONTRIBUTING.md) to change something.

## Credits

Built on [NelmioApiDocBundle](https://github.com/nelmio/NelmioApiDocBundle),
[Swagger UI](https://github.com/swagger-api/swagger-ui) and [oasdiff](https://github.com/oasdiff/oasdiff). This is an independent
add-on, not affiliated with or endorsed by their authors.

[MIT](LICENSE) © Witold Karaś
