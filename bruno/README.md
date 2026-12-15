# Bruno collection

HTTP requests for the app. Open this folder in Bruno, or run it from the
command line against a running server:

```bash
pnpm dev            # in another terminal
pnpm test:api       # runs the collection with the "local" environment
```

To run it against the live site, use the "production" environment
(`https://avalononline.app`):

```bash
pnpm test:api:prod
```

There are two requests: `health`, and `www-redirect`, which checks that
`www.avalononline.app` sends a 301 to the apex. Only the production environment
sets `wwwUrl`, so a local run skips `www-redirect`. Rooms and the game use a WebSocket and
one server function, not a public HTTP API, so they are tested with Vitest and
Playwright instead.
