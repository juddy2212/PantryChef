# Pantry Chef

Snap your fridge. Get real recipes.

Take or upload photos of your fridge and pantry. Pantry Chef finds your ingredients, shows where it saw each one, and writes several checked recipes you can cook step by step with timers.

## What's in this repo

| File | What it does |
| --- | --- |
| `index.html` | The whole app (screens, styles, logic) |
| `api/claude.js` | Server function that calls Claude with your API key |
| `config.json` | Settings: which Claude models to use, limits, allowed sites |
| `manifest.webmanifest`, `sw.js`, `*.png` icons | Lets people install it like an app and open it offline |
| `vercel.json` | Hosting settings for Vercel |

## Upload from your phone

1. On github.com, create a new repo, then tap **Add file → Upload files** and select every file.
2. Open `claude.js` in the repo, tap the pencil to edit, and change its name to `api/claude.js`. Commit. (Typing the slash moves it into an `api` folder, which it must be in.)

## Put it online (about 10 minutes)

GitHub Pages can't keep an API key secret, so host it on **Vercel** (free tier is fine). It deploys straight from your GitHub repo.

1. Upload the files to a new GitHub repo (see above).
2. Get an API key at [console.anthropic.com](https://console.anthropic.com) and add a spending limit there.
3. On [vercel.com](https://vercel.com), choose **Add New → Project** and import the repo. Leave the build settings as they are.
4. Before you deploy, add an **Environment Variable**: `ANTHROPIC_API_KEY` = your Claude key.
5. Deploy. Open the link on your phone and choose **Add to Home Screen**.

After that, every push to GitHub updates the site automatically.

## Before you share it widely

- **You pay for the AI.** Each scan and batch of recipes calls Claude on your key. Set a monthly limit in the Anthropic console.
- **Lock the API to your site.** Put your site's address in `config.json` → `server.allowedOrigins`, e.g. `["https://pantry-chef.vercel.app"]`.
- The built-in rate limit (`rateLimitPerMinute`) is per server instance. For a big launch, add sign-in or a shared limiter such as Upstash.
- Saved recipes, the shopping list and settings are kept in each person's browser.

## Settings (`config.json`)

- `server.models`: which Claude model each tier uses. `default` handles most work. `complex` is used for the final photo check.
- `server.maxTokens`, `maxImages`, `maxImageBytes`, `maxPromptChars`: request limits.
- `client.apiEndpoint`: where the app sends AI requests (leave as is on Vercel).

The server logs the full path of the config file it uses on every run. If the file is missing, it creates one with defaults when it can.

## Run it on your computer

```
npm i -g vercel
cp .env.example .env.local   # then paste your key into .env.local
vercel dev
```

Open http://localhost:3000.
