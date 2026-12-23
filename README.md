# cloudclutch.net

Website for CloudClutch, served by GitHub Pages from the `main` branch at https://cloudclutch.net.

- `/` home: live subscriber count, latest videos
- `/discord/` DonutSMP Kingdom with live member and online counts
- `/prices/` DonutSMP auction house prices with history graphs

Live data lives on the `data` branch and is refreshed about every 15 minutes by
`.github/workflows/update-data.yml` (`scripts/update_videos.py`, `scripts/update_prices.py`).

## Price tracker setup

The prices page needs a DonutSMP API key:

1. On DonutSMP, run `/api` in game and copy the key.
2. In this repo: Settings → Secrets and variables → Actions → New repository secret.
   Name: `DONUTSMP_API_KEY`, value: the key.
3. Actions → Update site data → Run workflow (or wait up to 15 minutes).

History builds up from the moment the key is added; DonutSMP's API only gives recent sales, not old price history.
