#!/usr/bin/env python3
"""Write CloudClutch's latest uploads and channel info to videos.json.

Run by .github/workflows/update-data.yml. Uses the channel's public RSS feed
(no key needed). The profile picture and a fallback subscriber count come from
public pages; any part that fails keeps the previous value, so one bad run
never wipes the site.

usage: update_videos.py <path/to/videos.json>
"""
import datetime as dt
import json
import os
import re
import sys
import urllib.request
import xml.etree.ElementTree as ET

CHANNEL_ID = 'UCRYiIzEE-CB5zGWK7RyY04Q'
HANDLE = 'CloudClutch1'
UA = {'User-Agent': 'Mozilla/5.0 (cloudclutch.net data sync)', 'Accept-Language': 'en-US,en;q=0.8'}
NS = {'a': 'http://www.w3.org/2005/Atom', 'yt': 'http://www.youtube.com/xml/schemas/2015',
      'media': 'http://search.yahoo.com/mrss/'}


def log(*a):
    print(*a, file=sys.stderr)


def get(url):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read()


def from_rss():
    root = ET.fromstring(get('https://www.youtube.com/feeds/videos.xml?channel_id=' + CHANNEL_ID))
    vids = []
    for e in root.findall('a:entry', NS):
        vid = e.findtext('yt:videoId', namespaces=NS)
        if not vid:
            continue
        stats = e.find('media:group/media:community/media:statistics', NS)
        link = e.find('a:link', NS)
        href = link.get('href', '') if link is not None else ''
        vids.append({
            'id': vid,
            'title': e.findtext('a:title', namespaces=NS) or '',
            'published': e.findtext('a:published', namespaces=NS),
            'views': int(stats.get('views')) if stats is not None and stats.get('views', '').isdigit() else None,
            'short': '/shorts/' in href,
        })
    return vids


def avatar():
    html = get('https://www.youtube.com/@' + HANDLE).decode('utf-8', 'replace')
    m = re.search(r'<meta property="og:image" content="(https://yt3\.[^"]+)"', html)
    return m.group(1).replace('=s900-', '=s240-') if m else None


def subscribers():
    d = json.loads(get('https://livecounts.xyz/api/youtube-live-subscriber-count/live/' + CHANNEL_ID))
    return int(d['counts'][0])


def main(path):
    try:
        old = json.load(open(path))
    except Exception:
        old = {}
    out = {'channel': dict(old.get('channel') or {}), 'videos': old.get('videos') or []}
    out['channel']['id'] = CHANNEL_ID
    for name, fn in (('videos', from_rss), ('avatar', avatar), ('subscribers', subscribers)):
        try:
            val = fn()
            if name == 'videos':
                if val:
                    out['videos'] = val
            elif val:
                out['channel'][name] = val
            log('ok', name)
        except Exception as e:  # keep the old value
            log('failed', name, repr(e))
    out['updated'] = dt.datetime.now(dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    with open(path, 'w') as f:
        json.dump(out, f, separators=(',', ':'))


if __name__ == '__main__':
    main(sys.argv[1])
