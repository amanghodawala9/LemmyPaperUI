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

## Architecture

Lemmy Paper has no server of its own. GitHub Pages serves a folder of static files; the browser runs the
Angular app, keeps logins and reading choices on the device, and calls the Lemmy instance named in the address.

### The big picture

```mermaid
flowchart LR
    reader([Reader])

    subgraph site ["Static site on GitHub Pages"]
        shell["index.html with CSP"]
        theme["theme.js paints the paper"]
        bundle["Angular bundle"]
        config["config.json"]
    end

    subgraph app ["Lemmy Paper running in the browser"]
        router["Hash router #/host/..."]
        pages["17 pages, loaded on demand"]
        ui["19 shared UI pieces"]
        core["8 core services"]
    end

    subgraph keep ["Kept in this browser"]
        local[("localStorage")]
        sess[("sessionStorage")]
    end

    lemmy[("Any Lemmy instance, API v3")]

    reader -->|"Opens"| shell
    shell -->|"Runs first"| theme
    shell -->|"Loads"| bundle
    bundle -->|"Reads at start"| config
    bundle -->|"Starts"| router
    router -->|"Opens"| pages
    pages -->|"Built from"| ui
    pages -->|"Use"| core
    ui -->|"Use"| core
    core -->|"Logins, prefs, drafts"| local
    core -->|"Scroll spots"| sess
    core ==>|"HTTPS JSON"| lemmy

    style site fill:#F8F4EA,stroke:#CDC3AE,color:#26221C
    style app fill:#EFE9DB,stroke:#8B8069,color:#26221C
    style keep fill:#E8DCC4,stroke:#8B8069,color:#26221C
    style lemmy fill:#F3DDD6,stroke:#8A2C1C,color:#26221C
    style reader fill:#26221C,stroke:#26221C,color:#F8F4EA
    style core fill:#F8F4EA,stroke:#8A2C1C,color:#26221C
```

### Inside the app

Pages lean on small services in `src/app/core`. Only `Api` talks to Lemmy, and it keeps recently read lists of
posts in step after every change, so going back is instant and never stale.

```mermaid
flowchart LR
    subgraph pagesG ["Pages"]
        feedP["Feed and community"]
        postP["Post and comments"]
        submitP["Submit and edit post"]
        settingsP["Settings"]
        modP["Modlog and reports"]
    end

    subgraph coreG ["Core services"]
        desk["Desk: votes, saves, Undo"]
        bench["Bench: moderation"]
        trail["Trail: Back and scroll"]
        seen["Seen: new comments"]
        prefs["PrefsStore: paper and type"]
        md["Markdown typesetter"]
        api["Api client"]
        session["Session: instance and login"]
    end

    subgraph storeG ["Storage"]
        cache[("Listing cache in memory")]
        local[("localStorage")]
        sess[("sessionStorage")]
    end

    lemmy[("Lemmy API v3")]

    feedP -->|"Lists posts"| api
    feedP -->|"Saves spot"| trail
    postP -->|"Vote, save, reply"| desk
    postP -->|"Lock, pin, remove"| bench
    postP -->|"Marks visit"| seen
    postP -->|"Typesets"| md
    submitP -->|"Publishes"| desk
    submitP -->|"Keeps drafts"| local
    settingsP -->|"Paper, type"| prefs
    settingsP -->|"Account settings"| api
    modP -->|"Reads logs"| api
    bench -->|"Confirms"| desk
    desk -->|"Sends actions"| api
    api -->|"Token per host"| session
    api -->|"Keeps in sync"| cache
    api ==>|"HTTPS"| lemmy
    session -->|"Logins"| local
    prefs -->|"Choices"| local
    seen -->|"Visits"| local
    trail -->|"Spots"| sess

    style pagesG fill:#F8F4EA,stroke:#CDC3AE,color:#26221C
    style coreG fill:#EFE9DB,stroke:#8B8069,color:#26221C
    style storeG fill:#E8DCC4,stroke:#8B8069,color:#26221C
    style lemmy fill:#F3DDD6,stroke:#8A2C1C,color:#26221C
    style api fill:#F8F4EA,stroke:#8A2C1C,color:#26221C
```

### Opening a feed

The first part of every address names the instance, so a shared link always opens the right one.

```mermaid
sequenceDiagram
    participant Reader
    participant Router
    participant Session
    participant FeedPage
    participant Api
    participant Cache
    participant Lemmy

    Reader->>Router: Opens #/lemmy.world/c/books
    Router->>Session: Enter lemmy.world
    Session-->>Router: Instance set, login picked
    Router->>FeedPage: Load page on demand
    FeedPage->>Api: List posts
    Api->>Cache: Recent copy?
    Cache-->>Api: Miss
    Api->>Lemmy: GET /api/v3/post/list
    Lemmy-->>Api: Posts JSON
    Api->>Cache: Keep listing
    Api-->>FeedPage: Posts
    FeedPage-->>Reader: Typeset feed on paper
```

### Build and deploy

One workflow, `.github/workflows/deploy.yml`: every pull request is tested and built, and only `main` is deployed.

```mermaid
flowchart LR
    push[/"Pull request or push to main"/]

    subgraph ci ["GitHub Actions"]
        install["npm ci"]
        test["Vitest tests"]
        build["ng build"]
        isMain{"On main?"}
    end

    subgraph ship ["GitHub Pages"]
        artifact["Upload Pages artifact"]
        deploy["Deploy to Pages"]
        live(["Live site"])
    end

    stop(["Checks only, no deploy"])

    push --> install
    install --> test
    test -->|"Pass"| build
    build --> isMain
    isMain -->|"No"| stop
    isMain -->|"Yes"| artifact
    artifact --> deploy
    deploy --> live

    style ci fill:#EFE9DB,stroke:#8B8069,color:#26221C
    style ship fill:#E8DCC4,stroke:#8B8069,color:#26221C
    style live fill:#F3DDD6,stroke:#8A2C1C,color:#26221C
    style isMain fill:#F8F4EA,stroke:#8A2C1C,color:#26221C
```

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
