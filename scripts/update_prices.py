#!/usr/bin/env python3
"""Collect DonutSMP auction house sales and build price history for /prices.

Run every 15 minutes by .github/workflows/update-data.yml with the
DONUTSMP_API_KEY secret (make one in game with /api). Each run:

  1. reads the newest pages of /v1/auction/transactions until it reaches
     sales it has already seen,
  2. keeps the last 48 hours of raw sales (unit price = price / count),
  3. drops sales more than 10x off the item's 48h median (troll sales), then
     rebuilds hourly and daily buckets: median, 25th and 75th percentile unit price, items sold and number of sales. Older buckets are
     kept as they were, so history grows forever (hourly: 45 days),
  4. writes prices/index.json (one row per item, for the table) and
     prices/items/<slug>.json (full history, for the graphs).

Median and percentiles are used instead of averages so a single troll sale
(1 dirt for 1B) can't wreck an item's price.

usage: update_prices.py <data dir>
"""
import datetime as dt
import hashlib
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request

API = 'https://api.donutsmp.net/v1'
MAX_PAGES = int(os.environ.get('PRICE_MAX_PAGES', '60'))
RAW_HOURS = 48
HOURLY_DAYS = 45
HOUR = 3600 * 1000
DAY = 24 * HOUR


def log(*a):
    print(*a, file=sys.stderr)


def now_ms():
    return int(time.time() * 1000)


def iso(ms):
    return dt.datetime.fromtimestamp(ms / 1000, dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


# ---------- API ----------

def api_get(path, key, tries=3):
    req = urllib.request.Request(API + path, headers={
        'Authorization': 'Bearer ' + key,
        'Accept': 'application/json',
        'User-Agent': 'cloudclutch.net price tracker',
    })
    for attempt in range(tries):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            if e.code == 401:
                raise SystemExit('DonutSMP API said 401: the API key is wrong or expired (make a new one with /api).')
            if e.code == 429:
                time.sleep(15 * (attempt + 1))
                continue
            if e.code >= 500:
                # the API answers 500 for a page that doesn't exist
                return None
            raise
        except (urllib.error.URLError, TimeoutError):
            time.sleep(3 * (attempt + 1))
    return None


# ---------- items ----------

COLOR = re.compile(r'(?:§|&)[0-9a-fk-orx]', re.I)


def clean(s):
    return COLOR.sub('', s or '').strip()


def pretty(item_id):
    return ' '.join(w.capitalize() for w in item_id.split(':')[-1].split('_'))


def item_key(item):
    """Group sales so prices compare like with like.

    Spawners are told apart by their name (Skeleton Spawner, ...). Enchanted
    gear and filled shulkers are kept apart from plain ones, since they sell
    for far more."""
    iid = (item.get('id') or 'unknown').lower()
    if ':' not in iid:
        iid = 'minecraft:' + iid
    base = iid.split(':', 1)[1]
    name = pretty(iid)
    if base == 'spawner':
        dn = clean(item.get('display_name'))
        if dn:
            name = dn if 'spawner' in dn.lower() else dn + ' Spawner'
            base = 'spawner_' + re.sub(r'[^a-z0-9]+', '_', name.lower()).strip('_').replace('_spawner', '')
    ench = ((item.get('enchants') or {}).get('enchantments') or {}).get('levels') or {}
    if ench and base not in ('enchanted_book',):
        base += '__enchanted'
        name += ' (enchanted)'
    if item.get('contents'):
        base += '__filled'
        name += ' (with items)'
    return base, name, iid


def slug(key):
    s = re.sub(r'[^a-z0-9_]+', '_', key.lower()).strip('_')[:60]
    return s or hashlib.sha1(key.encode()).hexdigest()[:12]


# ---------- stats ----------

def pct(sorted_vals, p):
    if not sorted_vals:
        return None
    k = (len(sorted_vals) - 1) * p
    lo, hi = int(k), min(int(k) + 1, len(sorted_vals) - 1)
    return sorted_vals[lo] + (sorted_vals[hi] - sorted_vals[lo]) * (k - lo)


def bucket_stats(sales):
    """sales: list of (unit_price, count). Weighted by count so 64 sold at once counts more."""
    units = sorted(u for u, c in sales for _ in range(min(c, 64)))
    return [round(pct(units, .5), 4), round(pct(units, .25), 4), round(pct(units, .75), 4),
            sum(c for _, c in sales), len(sales)]


def rebucket(raw, size, start):
    out = {}
    for t, u, c in raw:
        if t < start:
            continue
        b = t - t % size
        out.setdefault(b, []).append((u, c))
    return {b: bucket_stats(v) for b, v in out.items()}


def drop_outliers(raw):
    """Remove sales more than 10x above or below the item's median price."""
    if len(raw) < 3:
        return raw
    ref = pct(sorted(u for _, u, _ in raw), .5)
    return [r for r in raw if ref / 10 <= r[1] <= ref * 10]


def median_since(raw, since):
    vals = [(u, c) for t, u, c in raw if t >= since]
    return bucket_stats(vals) if vals else None


# ---------- main ----------

def load(path, default):
    try:
        with open(path) as f:
            return json.load(f)
    except Exception:
        return default


def save(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + '.tmp'
    with open(tmp, 'w') as f:
        json.dump(obj, f, separators=(',', ':'))
    os.replace(tmp, path)


def fetch_new(key, seen, last_ms):
    """Read transaction pages newest-first until a page brings nothing new."""
    new, pages = [], 0
    for page in range(1, MAX_PAGES + 1):
        d = api_get('/auction/transactions/%d' % page, key)
        rows = (d or {}).get('result') or []
        pages = page
        if not rows:
            break
        fresh = 0
        for r in rows:
            t = int(r.get('unixMillisDateSold') or 0)
            item = r.get('item') or {}
            price = float(r.get('price') or 0)
            count = max(int(item.get('count') or 1), 1)
            if t <= 0 or price <= 0:
                continue
            sid = '%d|%s|%s|%s|%d' % (t, (r.get('seller') or {}).get('uuid', ''), item.get('id', ''), price, count)
            if sid in seen:
                continue
            seen.add(sid)
            fresh += 1
            new.append((t, sid, item, price, count))
        if fresh == 0 or min(int(r.get('unixMillisDateSold') or 0) for r in rows) < last_ms - HOUR:
            break
        time.sleep(0.3)  # 250 requests/min limit
    log('read %d page(s), %d new sale(s)' % (pages, len(new)))
    return new


def main(data_dir):
    key = os.environ.get('DONUTSMP_API_KEY', '').strip()
    pdir = os.path.join(data_dir, 'prices')
    idx_path = os.path.join(pdir, 'index.json')
    state_path = os.path.join(pdir, 'state.json')
    index = load(idx_path, {'items': [], 'recent': []})

    if not key:
        index['status'] = 'no_key'
        index.setdefault('items', [])
        save(idx_path, index)
        log('DONUTSMP_API_KEY is not set; nothing collected.')
        return

    state = load(state_path, {'last_ms': 0, 'seen': [], 'raw': {}, 'names': {}})
    seen = set(state.get('seen') or [])
    raw = state.get('raw') or {}          # key -> [[t, unit, count], ...] (last 48h)
    names = state.get('names') or {}      # key -> [display name, minecraft id]
    t_now = now_ms()

    new = fetch_new(key, seen, int(state.get('last_ms') or 0))
    recent = index.get('recent') or []
    for t, sid, item, price, count in sorted(new, key=lambda x: x[0]):
        k, name, iid = item_key(item)
        names[k] = [name, iid]
        raw.setdefault(k, []).append([t, round(price / count, 4), count])
        recent.append({'k': k, 'n': name, 'p': price, 'c': count, 't': t})
    recent = sorted(recent, key=lambda r: r['t'], reverse=True)[:60]

    cutoff = t_now - RAW_HOURS * HOUR
    for k in list(raw):
        raw[k] = [r for r in raw[k] if r[0] >= cutoff]
        if not raw[k]:
            del raw[k]
    if new:
        state['last_ms'] = max(t for t, *_ in new)
    # remember sale ids only as far back as the raw window
    state['seen'] = [s for s in seen if int(s.split('|', 1)[0]) >= cutoff]
    state['raw'], state['names'] = raw, names

    # rebuild per-item history files
    rows = []
    touched = set(raw) | {r['key'] for r in index.get('items', [])}
    for k in touched:
        name, iid = names.get(k, [None, None])
        path = os.path.join(pdir, 'items', slug(k) + '.json')
        hist = load(path, {'key': k, 'name': name, 'id': iid, 'hourly': [], 'daily': []})
        name = name or hist.get('name') or k
        iid = iid or hist.get('id')
        r = drop_outliers(raw.get(k, []))
        if r:
            hourly = {b[0]: b[1:] for b in hist.get('hourly', [])}
            hourly.update(rebucket(r, HOUR, cutoff - cutoff % HOUR + HOUR))
            daily = {b[0]: b[1:] for b in hist.get('daily', [])}
            daily.update(rebucket(r, DAY, cutoff - cutoff % DAY + DAY))
            keep_h = t_now - HOURLY_DAYS * DAY
            hist['hourly'] = [[b] + v for b, v in sorted(hourly.items()) if b >= keep_h]
            hist['daily'] = [[b] + v for b, v in sorted(daily.items())]
            hist.update({'key': k, 'name': name, 'id': iid, 'updated': iso(t_now)})
            save(path, hist)

        day = median_since(r, t_now - DAY)
        prev = [(u, c) for t, u, c in r if t_now - 2 * DAY <= t < t_now - DAY]
        prev = bucket_stats(prev) if prev else None
        daily_list = hist.get('daily', [])
        week_ago = next((b for b in reversed(daily_list) if b[0] <= t_now - 7 * DAY), None)
        price = day[0] if day else (daily_list[-1][1] if daily_list else None)
        if price is None:
            continue
        rows.append({
            'key': k, 'slug': slug(k), 'name': name, 'id': iid,
            'price': price,
            'ch24': round((price / prev[0] - 1) * 100, 2) if prev and prev[0] else None,
            'ch7': round((price / week_ago[1] - 1) * 100, 2) if week_ago and week_ago[1] else None,
            'qty24': day[3] if day else 0,
            'sales24': day[4] if day else 0,
            'spark': [round(b[1], 4) for b in daily_list[-14:]],
            'last': max((t for t, *_ in r), default=None) or (daily_list[-1][0] if daily_list else None),
        })

    rows.sort(key=lambda x: (x['sales24'], x['qty24']), reverse=True)
    index = {'status': 'ok', 'updated': iso(t_now), 'since': index.get('since') or iso(t_now),
             'items': rows, 'recent': recent, 'new_sales': len(new)}
    save(idx_path, index)
    save(state_path, state)
    log('%d item(s) tracked' % len(rows))


if __name__ == '__main__':
    main(sys.argv[1])
