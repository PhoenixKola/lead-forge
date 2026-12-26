# LeadForge

Find local businesses worth contacting, and work through them until they answer. LeadForge searches Google Maps for a city and a type of business, keeps the ones that match your rules (no website, has a phone number), ranks them, and gives you a desk to call, message and follow up from.

Everything runs on your computer. There is no account, API key or subscription.

![Today: follow-ups and untouched leads by heat](docs/today.png)

| | |
|---|---|
| ![Leads table](docs/leads.png) | ![Outreach session](docs/session.png) |

## Start

You need [Node.js](https://nodejs.org/) 22.18 or newer, and [Docker Desktop](https://www.docker.com/products/docker-desktop/) for searching Google Maps. Everything except Discover works without Docker.

```bash
npm install
npm start
```

Then open <http://localhost:4173>. The first start builds the interface and downloads the scraper image, so it takes longer than later ones.

## What it does

- **Discover** searches a city area by area and shows leads on a map as they are found. Known businesses are refreshed instead of added twice, and lookalikes wait for your decision.
- **Leads** can be viewed as a table, a board or a map, with filters, saved views, bulk actions and CSV export.
- **Heat** scores each lead from 0 to 100 on reviews, rating, missing website and reachability. Open a lead to see where its points come from.
- **Session** shows one lead at a time. Press `W` to write on WhatsApp, `C` to call, and `1` to `6` to log what happened. The next follow-up is planned for you.
- **Today** lists what is due and which untouched leads are hottest.
- **Insights** shows how many leads turn into conversations and clients.

`Ctrl K` (or `⌘ K`) finds any lead or page. Outcomes, board moves and deletions can be undone.

## Your data

Leads are stored in `data/leadforge.db`, a SQLite file. Backups go to `data/backups/`, from Settings or with `npm run backup`. Upgrading from an older version creates a backup before anything changes.

The server only listens on `127.0.0.1` and rejects requests from other sites. Lead data is not uploaded anywhere, but some features contact outside services:

| Service | Used for | What it receives |
|---|---|---|
| Google Maps | Searches, business photos | Your search terms and area |
| [Open-Meteo](https://open-meteo.com/) | City suggestions | The city name you type |
| [OpenFreeMap](https://openfreemap.org/) | Map background | The map area you look at |
| Business websites | Email and Instagram lookup, only when you turn it on | A normal page request |

## Settings

Set these as environment variables.

| Variable | Default | |
|---|---|---|
| `PORT` | `4173` | Port of the app |
| `LEADFORGE_DATA_DIR` | `./data` | Where the database and backups live |
| `SCRAPER_URL` | `http://127.0.0.1:8081` | Address of the scraper |
| `SCRAPER_CONTAINER` | `leadforge-scraper` | Container to restart when a search is stopped |
| `SCRAPER_CONCURRENCY` | `4` | Browser tabs the scraper uses. Lower it if Google starts throttling you |

## Development

```bash
npm run dev      # API on 4173, interface with hot reload on 5173
npm run check    # types, lint and tests
npm run build    # build the interface into web/dist
```

Node runs the TypeScript sources directly, so the server has no build step.

```text
shared/   Types, validation schemas and rules used by both sides
server/   Hono API
  db/         SQLite access and migrations
  leads/      Repository, scoring, identity, website enrichment
  discovery/  Search planning, scraper client, import, duplicate review
  system/     Statistics, templates, saved views, backups
web/      React interface, one folder per page under src/features
tests/    API tests against an in-memory database and a fake scraper
```

A search is a plan of passes: the city centre first, then surrounding areas, repeated for each language. The engine sends one pass at a time to the scraper, imports partial results while it runs, and stops as soon as the target is reached. Progress is saved after every pass, so a search continues after a restart.

## Scraping responsibly

Searching is done by [gosom/google-maps-scraper](https://github.com/gosom/google-maps-scraper) (MIT), which runs as a separate container and is not part of this repository. Automated access may be restricted by Google's terms, and contacting businesses is regulated in many countries, for example by GDPR and ePrivacy rules in the EU. You are responsible for how you use it.
