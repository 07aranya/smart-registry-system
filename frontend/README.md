# LandChain Registry — Frontend Showcase

Static frontend prototype for the Blockchain Land Registry System.

## Includes
- Registry dashboard
- Property directory with search + status filters
- Property record modal
- Verification page
- Ownership transfer/audit timeline
- Mock transfer workflow
- Responsive desktop/mobile layout

## Run locally

Use any static server. For example:

```bash
python -m http.server 5500
```

Then open `http://localhost:5500` in a browser.

## Backend handoff

The UI currently uses mock data in `app.js`. In the Flask phase, the mock arrays and mock actions should be replaced by API calls to MySQL-backed routes. The page structure does not need to be redesigned.
