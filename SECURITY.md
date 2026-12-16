# Security

Please report vulnerabilities privately through
[GitHub security advisories](https://github.com/JaWitold/better-api-doc-bundle/security/advisories/new), not in a public issue.
Fixes are released for the latest minor version.

Good to know when you deploy the page:

- `sign_in.test_login` is printed into the HTML. Set it only where nobody but your team can open the page.
- The bearer token is kept in `sessionStorage` (this is what NelmioApiDocBundle does) until the tab is closed.
- The request history is kept in `localStorage`. It holds the parameters and bodies of the last 15 requests sent with
  "Try it out", including any password in them, but never the responses or the bearer token. "Clear history" removes it.
