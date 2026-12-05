"""Read results from the organiser's public live-results page (entry.cnxswimming.com/live/...) the way a visitor
sees it (headless browser, rendered text only) and merge them into data/results.json in the same row format
parse_results.py produces from result PDFs. PDF results, when they exist, win over live ones.

Per event the "ฮีตและลู่" (heats and lanes) tab lists, for each heat: lane, name, time | DQ | SCR, "TEAM · age",
and "#N" = place within the age group. Rows are mapped back to the startlist by (event, heat, lane), so names and
teams stay in Thai like the rest of the app.
"""
import json, os, re, sys, datetime
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MEET = os.environ.get('MEET') or 'surat2026'
MD = os.path.join(ROOT, 'meets', MEET); os.chdir(MD)
CFG = json.load(open('config.json'))
LIVE = CFG.get('live_url')
if not LIVE:
    print('no live_url for', MEET); sys.exit(0)
RULES = CFG.get('rules', {})
PT = RULES.get('points', [15, 7, 5, 3, 2, 1])
HEAT_MAX = RULES.get('heat_medal_max_age', 11)
BKK = datetime.timezone(datetime.timedelta(hours=7))
TM = re.compile(r'^(?:\d{1,2}:)?\d{1,2}\.\d\d$')

# startlist lookup: (event, heat, lane) -> entry
SL = {}
EVS = {}
import subprocess
for d in CFG['days']:
    js = d['pdf'][:-4] + '.json'
    if not os.path.exists(js):   # startlist JSON is a build artefact (not in git): parse it here
        subprocess.run([sys.executable, os.path.join(ROOT, 'scripts', 'parse_startlist.py'), d['pdf'], js], check=True)
    j = json.load(open(js))
    for k, v in j['events'].items(): EVS[int(k)] = v
    for e in j['entries']: SL[(e['ev'], e['heat'], e['lane'])] = e

CACHE = 'data/live_cache.json'
cache = json.load(open(CACHE)) if os.path.exists(CACHE) else {}   # ev -> {final: bool, rows: [...]}

def secs(t):
    m = re.match(r'^(?:(\d+):)?(\d+\.\d+)$', t or '')
    return int(m[1] or 0) * 60 + float(m[2]) if m else None

def parse_heats(text, ev):
    i = text.find(f'#{ev}')
    if i < 0: return None, None
    text = text[i:]
    L = [l.strip() for l in text.split('\n') if l.strip()]
    rows, heat, hstat, done_heats, nheats = [], None, {}, 0, 0
    k = 0
    while k < len(L):
        m = re.match(r'^ฮีต (\d+) จาก (\d+)$', L[k])
        if m:
            heat, nheats = int(m[1]), int(m[2])
            st = L[k + 1] if k + 1 < len(L) else ''
            hstat[heat] = st
            k += 1; continue
        if heat and re.fullmatch(r'\d{1,2}', L[k]) and k + 3 < len(L) and re.search(r' · \d+$', L[k + 3]):
            lane, name, res = int(L[k]), L[k + 1], L[k + 2]
            team, age = L[k + 3].rsplit(' · ', 1)
            row = dict(ht=heat, ln=lane, en=name, res=res, code=team, age=int(age))
            k += 4
            while k < len(L) and not re.fullmatch(r'\d{1,2}', L[k]) and not L[k].startswith('ฮีต '):
                if re.fullmatch(r'#\d+', L[k]): row['rank'] = int(L[k][1:])
                elif L[k].startswith('รหัส'): row['why'] = L[k]
                k += 1
            rows.append(row)
            continue
        k += 1
    done = [h for h, s in hstat.items() if s == 'มีผลแล้ว']
    return [r for r in rows if r['ht'] in done], (len(done) == nheats and nheats > 0)

def to_rows(ev, live):
    e = EVS.get(ev, {})
    age_n = int((re.search(r'\d+', e.get('age', '')) or ['0'])[0])
    out = []
    byheat = {}
    for r in live:
        t = secs(r['res']) if TM.match(r['res']) else None
        r['t'] = t
        byheat.setdefault(r['ht'], []).append(r)
    for h, rs in byheat.items():
        ok = sorted([r for r in rs if r['t'] is not None], key=lambda r: r['t'])
        for i, r in enumerate(ok): r['hpl'] = i + 1
    for r in live:
        s = SL.get((ev, r['ht'], r['ln']))
        name = s['name'] if s and s.get('name') else r['en']
        team = s['team'] if s else r['code']
        row = dict(ht=r['ht'], ln=r['ln'], name=name, age=r['age'], team=team, en=r['en'], code=r['code'])
        if r['t'] is not None:
            rk = r.get('rank')
            row.update(fin=r['res'], hpl=r.get('hpl'))
            if rk:
                row['pl'] = rk
                row['pts'] = PT[rk - 1] if rk <= len(PT) else 0
                if rk <= 3: row['pod'] = 'GSB'[rk - 1]
            if age_n and age_n <= HEAT_MAX and r.get('hpl') and r['hpl'] <= 3 and 'ขึ้นไป' not in e.get('age', ''):
                row['lvl'] = ['ทอง', 'เงิน', 'ทองแดง'][r['hpl'] - 1]
        else:
            row['fin'] = {'SCR': 'NS', 'DNS': 'NS'}.get(r['res'], r['res'])
            if r.get('why'): row['reason'] = r['why']
        out.append(row)
    return out

from playwright.sync_api import sync_playwright
ours = {e['ev'] for e in SL.values() if e.get('team') in CFG['team_names']}
first = min(EVS) if EVS else 101
changed = []
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(locale='th-TH')
    pg.goto(f'{LIVE}?event={first}&round=timed', wait_until='domcontentloaded', timeout=45000)
    pg.get_by_text(f'#{first}').first.wait_for(timeout=30000)
    side = pg.locator('main').inner_text()
    status = {int(m[1]): m[2] for m in re.finditer(r'\n(\d{3})\n[^\n]+\n[^\n]*\n(มีผลแล้ว|กำลังแข่ง|ยังไม่แข่ง)', '\n' + side)}
    print('status:', {k: v for k, v in sorted(status.items()) if v != 'ยังไม่แข่ง'})
    todo = [ev for ev, st in sorted(status.items())
            if ev in EVS and 'relay' not in EVS[ev].get('stroke', '').lower() and
            ((st == 'มีผลแล้ว' and not cache.get(str(ev), {}).get('final')) or (st == 'กำลังแข่ง' and ev in ours))]
    t0 = datetime.datetime.now()
    for ev in todo:
        if (datetime.datetime.now() - t0).seconds > 240: print('time budget reached'); break
        try:
            pg.goto(f'{LIVE}?event={ev}&round=timed', wait_until='domcontentloaded', timeout=30000)
            pg.get_by_text(f'#{ev}').first.wait_for(timeout=20000)
            pg.get_by_text('ฮีตและลู่', exact=True).first.click()
            pg.get_by_text(re.compile(r'^ฮีต 1 จาก')).first.wait_for(timeout=15000)
            live, final = parse_heats(pg.locator('main').inner_text(), ev)
            if live is None: print(ev, 'not parsed'); continue
            cache[str(ev)] = dict(final=final and status.get(ev) == 'มีผลแล้ว', rows=to_rows(ev, live),
                                  at=datetime.datetime.now(BKK).isoformat(timespec='minutes'))
            changed.append(ev); print(ev, 'rows', len(live), 'final' if cache[str(ev)]['final'] else 'partial')
        except Exception as e:
            print(ev, 'error', e.__class__.__name__, str(e)[:120])
    b.close()
json.dump(cache, open(CACHE, 'w'), ensure_ascii=False, indent=0)

# merge into results.json (PDF results win)
RJ = 'data/results.json'
res = json.load(open(RJ)) if os.path.exists(RJ) else {}
for k, v in cache.items():
    if k in res and not res[k].get('live') and res[k].get('rows'): continue   # a parsed PDF wins
    res[k] = dict(ev=int(k), rec=None, printed=v.get('at'), unparsed=[], rows=v['rows'], live=True, final=v.get('final'))
json.dump(res, open(RJ, 'w'), ensure_ascii=False, indent=0)
print('live events cached:', len(cache), 'changed:', changed)
