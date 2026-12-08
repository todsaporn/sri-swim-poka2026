"""Merge live results (data/live_cache.json) into data/results.json, correcting them with the official result PDFs.

- A PDF in the CNX layout (parse_results.py 'rows', with heat/lane/medal columns) is complete: it wins as it is.
- A PDF in the HY-TEK layout (parse_results.py 'hy') has the official time, DQ/NS, place and points but no heat/lane.
  The live row (heat, lane, Thai team, PB, splits) is kept and its result fields are replaced by the PDF's; then the
  place in heat and the per-heat medal are worked out again. The live feed misses DQs, so without this a disqualified
  swimmer keeps a medal and everyone behind them in the heat gets the wrong colour.
Runs after fetch_live.py in the workflow, also when that fails.

The PDF correction is on only when config rules.pdf_correct is true. Otherwise the live rows are kept as they are and
only the medals listed in config 'medal_fix' ([{ev, name, lvl}]) are changed.
"""
import json, os, re, sys, datetime
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MEET = os.environ.get('MEET') or (sys.argv[1] if len(sys.argv) > 1 else 'surat2026')
MD = os.path.join(ROOT, 'meets', MEET); os.chdir(MD)
CFG = json.load(open('config.json'))
RULES = CFG.get('rules', {})
PT = RULES.get('points', [15, 7, 5, 3, 2, 1])
HEAT_MAX = RULES.get('heat_medal_max_age', 11)
TM = re.compile(r'^(?:\d{1,2}:)?\d{1,2}\.\d\d$')
RJ, CACHE = 'data/results.json', 'data/live_cache.json'
res = json.load(open(RJ)) if os.path.exists(RJ) else {}
cache = json.load(open(CACHE)) if os.path.exists(CACHE) else {}

EVS, SL = {}, {}   # startlist: event info, and (ev, normalised name) -> entry
for d in CFG.get('days', []):
    js = d['pdf'][:-4] + '.json'
    if not os.path.exists(js) and os.path.exists(d['pdf']):
        import subprocess
        subprocess.run([sys.executable, os.path.join(ROOT, 'scripts', 'parse_startlist.py'), d['pdf'], js], check=True)
    if not os.path.exists(js): continue
    j = json.load(open(js))
    for k, v in j['events'].items(): EVS[int(k)] = v
    for e in j['entries']:
        if e.get('name'): SL[(e['ev'], re.sub(r'\s+', '', e['name']))] = e

def secs(t):
    m = re.match(r'^(?:(\d+):)?(\d+\.\d+)$', t or '')
    return int(m[1] or 0) * 60 + float(m[2]) if m else None
nth = lambda s: re.sub(r'[\s​]', '', s or '')
nen = lambda s: re.sub(r'[^a-z]', '', (s or '').lower())

def heat_medals(ev, rows):
    """place in heat from finish times (exhibition swims and DQ/NS excluded), then the per-heat medal by the meet rules"""
    e = EVS.get(int(ev), {})
    age_n = int((re.search(r'\d+', e.get('age', '')) or ['0'])[0])
    by = {}
    for r in rows:
        r.pop('hpl', None); r.pop('lvl', None)
        if r.get('ht') and not r.get('exh') and secs(r.get('fin')) is not None: by.setdefault(r['ht'], []).append(r)
    for rs in by.values():
        for r in rs:   # ties share the place (and the medal): 1 + swimmers strictly faster in the heat
            r['hpl'] = 1 + sum(1 for o in rs if secs(o['fin']) < secs(r['fin']))
            if age_n and age_n <= HEAT_MAX and r['hpl'] <= 3 and 'ขึ้นไป' not in e.get('age', ''):
                r['lvl'] = ['ทอง', 'เงิน', 'ทองแดง'][r['hpl'] - 1]

def apply_pdf(ev, live_rows, hy):
    """live rows with the official result laid over them; returns (rows, number of rows changed)"""
    byth = {nth(h['name']): h for h in hy}; byen = {nen(h['name']): h for h in hy if nen(h['name'])}
    out, n, used = [], 0, set()
    for r0 in live_rows:
        r = dict(r0)
        h = byth.get(nth(r.get('name'))) or byen.get(nen(r.get('en'))) or byen.get(nen(r.get('name')))
        if h:
            used.add(id(h))
            before = (r.get('fin'), r.get('pl'), r.get('pts'))
            for k in ('pl', 'pts', 'pod', 'reason', 'exh', 'rec'): r.pop(k, None)
            r['fin'] = h['fin']
            if h.get('pl') and not h.get('exh'):
                r['pl'] = h['pl']; r['pts'] = h.get('pts', 0)
                if h['pl'] <= 3: r['pod'] = 'GSB'[h['pl'] - 1]
            if h.get('exh'): r['exh'] = True
            if h.get('reason'): r['reason'] = h['reason']
            if h.get('rec') == '#': r['rec'] = 'NR'
            if before != (r.get('fin'), r.get('pl'), r.get('pts')): n += 1
        out.append(r)
    for h in hy:   # in the PDF but not in the live feed: take heat/lane from the startlist
        if id(h) in used: continue
        e = SL.get((int(ev), nth(h['name'])))
        r = dict(name=h['name'], age=h['age'], team=e['team'] if e else h['team'], fin=h['fin'])
        if e: r.update(ht=e['heat'], ln=e['lane'])
        if h.get('pl') and not h.get('exh'):
            r['pl'] = h['pl']; r['pts'] = h.get('pts', 0)
            if h['pl'] <= 3: r['pod'] = 'GSB'[h['pl'] - 1]
        if h.get('reason'): r['reason'] = h['reason']
        out.append(r); n += 1
    heat_medals(ev, out)
    return out, n

PDF_ON = RULES.get('pdf_correct', False)
MFIX = CFG.get('medal_fix', [])
def fix_medals(ev, rows):
    n = 0
    for f in MFIX:
        if int(f['ev']) != int(ev): continue
        for r in rows:
            if nth(f['name']) in nth(r.get('name')):
                if f.get('lvl'): r['lvl'] = f['lvl']
                else: r.pop('lvl', None)
                n += 1
    return n

fixed = {}
for k in sorted(set(cache) | {k for k, v in res.items() if v.get('hy')}, key=int):
    cur = res.get(k, {})
    if cur.get('rows') and not cur.get('live'): continue        # a complete (CNX-layout) PDF wins as it is
    live = cache.get(k)
    rows = live['rows'] if live else []
    hy = cur.get('hy') if PDF_ON else None
    if hy:
        rows, n = apply_pdf(k, rows, hy)
        if n: fixed[k] = n
    else: rows = [dict(r) for r in rows]
    if fix_medals(k, rows): fixed[k] = fixed.get(k, 0) + 1
    res[k] = dict(ev=int(k), rec=cur.get('rec'), printed=cur.get('printed') or (live or {}).get('at'), unparsed=cur.get('unparsed', []),
                  rows=rows, live=bool(live), final=bool(cur.get('hy')) or bool((live or {}).get('final')), **({'pdf': True} if hy else {}))
    if cur.get('hy'): res[k]['hy'] = cur['hy']
json.dump(res, open(RJ, 'w'), ensure_ascii=False, indent=0)
print('merged:', len(res), 'events; corrected:', fixed)
