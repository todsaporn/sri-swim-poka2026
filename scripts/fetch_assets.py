"""Download per-meet art listed in config "assets" ({filename: url}) into meets/<slug>/assets/ (only if missing)."""
import json, os, urllib.request
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
for m in json.load(open(os.path.join(ROOT, 'meets', 'meets.json')))['list']:
    md = os.path.join(ROOT, 'meets', m['slug'])
    assets = json.load(open(os.path.join(md, 'config.json'))).get('assets', {})
    for name, url in assets.items():
        dst = os.path.join(md, 'assets', name)
        if os.path.exists(dst): continue
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (sri-swim results bot)'})
            data = urllib.request.urlopen(req, timeout=30).read()
            open(dst, 'wb').write(data); print('asset', m['slug'], name, len(data))
        except Exception as e:
            print('asset failed', m['slug'], name, e)
