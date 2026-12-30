# Lemmy Paper

A quiet, paper-like web client for [Lemmy](https://join-lemmy.org), built with Angular and Tailwind CSS.
It is a folder of static files: the browser talks straight to the Lemmy instance, and there is no server of its own.

## Run it

Needs Node 22.22+, 24.15+ or 26+.

```bash
npm install
npm start        # http://localhost:4200
npm test
npm run build    # writes dist/lemmy-paper-ui/browser
```

## Host it

Every push to `main` is tested, built and deployed to GitHub Pages by `.github/workflows/deploy.yml`:
<https://amanghodawala9.github.io/LemmyPaperUI/>

To host it somewhere else:

Upload everything in `dist/lemmy-paper-ui/browser` to any static host: GitHub Pages, Netlify, S3, nginx, or a
subfolder of an existing site. Addresses use `#/`, and assets use relative paths, so no rewrite rules or base-path
settings are needed.

Edit `config.json` in the uploaded folder to change these without rebuilding:

| Key | Meaning |
| --- | --- |
| `title` | Name on the masthead. Empty uses the instance's own name. |
| `defaultInstance` | Instance opened on a first visit. |
| `lockInstance` | `true` keeps readers on the default instance. |
| `suggestedInstances` | Shortcuts in Settings. Links to these instances' communities also open in the app. |

The instance must allow cross-origin requests, which Lemmy does by default.

## How it is laid out

- `src/styles.css`: the design system. Paper stocks (themes), typefaces, buttons, cards and markdown.
- `src/app/core`: API client, session, preferences, markdown and reader actions.
- `src/app/ui`: shared pieces, such as posts, comments, the composer and icons.
- `src/app/pages`: one file per page, each loaded on demand.

## Good to know

- It uses Lemmy's v3 API (0.19.x).
- Logins are stored in the browser's `localStorage`, one per instance, and each is sent only to its own instance.
- A Content Security Policy in `src/index.html` lets scripts load only from the app's own folder, so an injected script can't run and read those logins. Keep scripts in files (like `public/theme.js`): an inline `<script>` would be blocked. Critical CSS inlining is off for the same reason, since it adds an inline script.
- Unfinished posts are kept as drafts in the browser's `localStorage`, on that device only, until published or discarded.
- Settings has two halves. *Reading* is kept in the browser; the other sections are the account's own Lemmy settings, saved on the instance.
- Moderators can lock, pin, remove, ban, settle reports and edit their communities here. Running an instance (site settings,
  applications, instance bans, purges) is left to the instance's own site, as are the links in its confirmation emails.
- Fonts (Literata, IM Fell English, Source Serif, Bitter, Libre Franklin, Atkinson Hyperlegible, IBM Plex Mono, Courier Prime) are bundled under the SIL Open Font License; nothing loads from a font CDN.

## License

[MIT](LICENSE). The bundled fonts keep their own SIL Open Font License.
