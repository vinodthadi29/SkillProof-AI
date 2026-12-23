# Project memory

## Product intent & audience

- Vite + React app with multiple routed pages: landing page, sign-in page, and an authenticated dashboard (possibly more routes).
- Users sign in and interact with a dashboard, suggesting a standard consumer/SaaS product flow.

## Brand personality & voice

- No explicit brand voice inferred yet; standard product UI tone assumed.

## Visual design & UX direction

- Uses Lucide React icons; `lucide-react` icons are preferred for logos.
- No custom UI theme/icon packages; styling relies on Tailwind CSS classes within components.

## Decisions, constraints & rationale

- Router architecture: app previously used router components (`react-router`) without mounting a `BrowserRouter`, causing a blank page from an uncaught error. Fixed by wrapping the app in a `BrowserRouter` at the entry file. Keep routing mounted at the top level of the entry so route components always have Router context.
- Avoid installing additional packages for UI themes or icons unless explicitly required.

## Open questions & assumptions

- Assumes sign-in/dashboard involve authentication; no auth implementation details confirmed yet. If credentials or secure storage are introduced, keep any secrets out of code/memory and reference secure storage instead.
- Exact set of routes and product domain not yet confirmed — inferred from router setup only.