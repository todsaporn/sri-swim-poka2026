"""Build site/index.html from startlists (+ results if present)."""
import json, re, collections, os, subprocess, sys, datetime
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MEET = os.environ.get('MEET') or (sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].isdigit() else 'poka2026')
MD = os.path.join(ROOT, 'meets', MEET); os.chdir(MD)
CFG = json.load(open('config.json'))
SRI = tuple(CFG['team_names'])
RULES = CFG.get('rules', {})
PT = RULES.get('points', [15, 7, 5, 3, 2, 1])          # points for places 1..N of an event
PZ = len(PT)                                           # places that score
TZ = RULES.get('trophy_top', 6)                        # individual trophy zone per category
HEAT_MAX = RULES.get('heat_medal_max_age', 11)         # ages up to this get medals per heat, older per event
AGE_TH = lambda a: (re.sub(r'^(\d+) & Under$', r'ไม่เกิน \1 ปี', re.sub(r'^(\d+) & Over$', r'\1 ปีขึ้นไป', re.sub(r'^(\d+)-(\d+)$', r'\1–\2 ปี', a.replace(' Year Olds', '').strip()))))
def is_sri(t): return bool(t) and (t in SRI or 'อรุโณ' in t or 'arunothai' in t.lower())
TH = {'IM':'เดี่ยวผสม','Freestyle':'ฟรีสไตล์','Breaststroke':'กบ','Backstroke':'กรรเชียง','Butterfly':'ผีเสื้อ',
      'Medley Relay 4X25':'ผลัดผสม 4x25','Freestyle Relay 4X25':'ผลัดฟรีสไตล์ 4x25'}
def stroke_th(st):
    k = re.sub(r'\s+', '', st).lower()
    if 'relay' in k: return 'ผลัดผสม 4x25' if 'medley' in k else 'ผลัดฟรีสไตล์ 4x25'
    for en, th in (('butterfly', 'ผีเสื้อ'), ('backstroke', 'กรรเชียง'), ('breaststroke', 'กบ'), ('freestyle', 'ฟรีสไตล์'), ('im', 'เดี่ยวผสม')):
        if k == en: return th
    return TH.get(st, st)
def secs(s):
    if not re.match(r'^(\d+:)?\d+\.\d\d$', s or ''): return None
    p = s.split(':'); return float(p[0])*60+float(p[1]) if len(p) == 2 else float(p[0])
def t24(t):
    h, m, ap = re.match(r'(\d+):(\d+) (AM|PM)', t).groups(); h = int(h) % 12 + (12 if ap == 'PM' else 0); return f'{h:02d}:{m}'
def fixteam(t): return {'ศวมอ':'ศว.ม.อ','ศวมอ . .':'ศว.ม.อ','ทบมหาราช':'ทบ4 มหาราช'}.get(t, t)
norm = lambda s: re.sub(r'[\s.\u200b]', '', s or '')

ALIAS = CFG.get('name_alias', {})
def swimmers(txt):
    if not txt: return []
    out = []
    for part in re.split(r'(?:^|\s*)(?=[1-4]\)\s*)', txt):
        m = re.match(r'([1-4])\)\s*(.+)$', part.strip())
        if not m: continue
        n = re.sub(r'\s*\(?\d{1,2}\)?\s*$', '', m[2]).strip()
        out.append(ALIAS.get(n, n))
    return out
STROKE_ORDER = ['กรรเชียง', 'กบ', 'ผีเสื้อ', 'ฟรีสไตล์']
DQ_TH = [(r'Arm movements not simultaneous', 'แขนไม่เคลื่อนพร้อมกัน'), (r'[Kk]ick.*not simultaneous|[Ll]eg movements not simultaneous', 'ขาไม่เคลื่อนพร้อมกัน'),
         (r'[Oo]ne hand touch|[Nn]on-simultaneous touch|touch.*not simultaneous', 'แตะผนังไม่พร้อมกันสองมือ'), (r'[Ee]arly (take-?off|exchange)', 'ออกตัวก่อนเพื่อนแตะผนัง (เปลี่ยนตัวเร็ว)'),
         (r'[Ff]alse start', 'ออกตัวก่อนสัญญาณ'), (r'[Aa]lternating kick', 'เตะขาสลับ'), (r'[Ff]lutter|[Dd]olphin kick', 'เตะขาผิดท่า'), (r'[Nn]ot on back|[Pp]ast vertical', 'ตัวพลิกคว่ำเกินแนวดิ่ง'),
         (r'[Dd]id not touch|[Nn]o touch', 'ไม่แตะผนัง'), (r'[Ff]ailed to finish|[Dd]id not finish', 'ว่ายไม่จบระยะ'), (r'[Ss]troke [Ii]nfraction', 'ผิดกติกาท่าว่าย')]
def dq_th(why, sw, ev):
    if not why: return ''
    if re.search(r'[\u0e00-\u0e7f]', why): return re.sub(r'^รหัส \S+ ', '', why)   # live results already give the reason in Thai
    th = next((t for p, t in DQ_TH if re.search(p, why)), '')
    m = re.search(r'swimmer #(\d)', why); who = ''
    if m and sw:
        i = int(m[1]) - 1
        if 0 <= i < len(sw):
            leg = STROKE_ORDER[i] if 'ผสม' in ev['stroke'] else 'ฟรีสไตล์'
            who = f"คนที่ {i + 1} {sw[i]} ({leg})"
    rules = re.findall(r'(\d+\.\d+)\s', why)
    return ' · '.join(x for x in [who, th, f"กติกาข้อ {rules[-1]}" if rules else ''] if x)
events, races, heats, total, teams = {}, [], {}, 0, set()
ALL_ENTS = []
day_date = lambda n: CFG['days_meta'][str(n)]['date']
for day in CFG['days']:
    js = day['pdf'].replace('.pdf', '.json')
    if not os.path.exists(js) or os.path.getmtime(js) < os.path.getmtime(day['pdf']):
        subprocess.run([sys.executable, os.path.join(ROOT, 'scripts/parse_startlist.py'), day['pdf'], js], check=True)
    D = json.load(open(js)); E = {int(k): v for k, v in D['events'].items()}
    ents = [e for e in D['entries'] if e.get('team') or e.get('name')]
    ALL_ENTS.extend(dict(e, day=day['n']) for e in ents if e.get('name'))
    total += len(ents); teams |= {e['team'] for e in ents if e.get('name')}
    byev = collections.defaultdict(list); byheat = collections.defaultdict(list)
    for e in ents: byev[e['ev']].append(e); byheat[(e['ev'], e['heat'])].append(e)
    for no, ev in E.items():
        seeded = [secs(x['seed']) for x in byev[no] if secs(x['seed'])]
        events[no] = dict(no=no, day=day['n'], g='M' if ev['gender'] == 'Boys' else 'F',
            age=AGE_TH(ev['age']), dist=ev['dist'],
            stroke=stroke_th(ev['stroke']), relay='Relay' in ev['stroke'], n=len(byev[no]),
            heats=max([x['heats'] for x in byev[no]] or [0]), seeded=len(seeded),
            rec=ev.get('rec') or (ev.get('recs') or {}).get(re.sub(r' Year Olds$', '', ev['age'])),
            last=day_date(day['n']) + 'T' + max([t24(x['time']) for x in byev[no]] or ['23:59']))
    for e in ents:
        if e.get('team') not in SRI: continue
        s = secs(e['seed'])
        rank = 1 + sum(1 for x in byev[e['ev']] if secs(x['seed']) and secs(x['seed']) < s) if s else None
        r = dict(ev=e['ev'], day=day['n'], heat=e['heat'], lane=e['lane'], t=t24(e['time']), seed=e['seed'], rank=rank)
        if 'relay' in e: r['relay'] = e['relay']
        else: r['name'] = e['name']; r['age'] = int(e['age'])
        races.append(r)
        k = f"{e['ev']}-{e['heat']}"
        heats[k] = [dict(l=x['lane'], n=x.get('name') or (x['team'] + ' ' + x['relay']), tm=fixteam(x['team']) if x.get('name') else '',
                         a=x.get('age', ''), s=x['seed'], me=x['team'] in SRI) for x in sorted(byheat[(e['ev'], e['heat'])], key=lambda x: x['lane'])]

# ---- results
RES = json.load(open('data/results.json')) if os.path.exists('data/results.json') else {}
evres = {}
for k, v in RES.items():
    ev = v.get('ev') or int(k)
    rows = v['rows']
    fin = [r for r in rows if r.get('pl')]
    our = [dict(sw=swimmers(r.get('swimmers', '')), pl=r.get('pl'), n=r.get('name') or (r['team'] + ' ' + r.get('rel', '')), tm=fixteam(r.get('team', '')),
                f=r.get('fin'), pts=int(r['pts']) if r.get('pts') else 0, why=r.get('reason', ''), pod=r.get('pod', ''), lv=r.get('lvl', ''), nr=r.get('rec') == 'NR', hpl=r.get('hpl'), ht=r.get('ht'), pb=r.get('pb'), sp=r.get('sp'), agn=r.get('agn'))
           for r in rows if is_sri(r.get('team')) or is_sri(r.get('name'))]
    top = [dict(pl=r['pl'], n=r.get('name') or (r['team'] + ' ' + r.get('rel', '')), tm=fixteam(r.get('team', '')), f=r.get('fin'),
                me=is_sri(r.get('team')), nr=r.get('rec') == 'NR') for r in sorted(fin, key=lambda r: r['pl'])[:3]]
    nr = [r for r in fin if r.get('rec') == 'NR']
    if ev in events:
        if v.get('rec'): events[ev]['rec'] = dict(v['rec'])
        if nr:
            b = min(nr, key=lambda r: secs(r['fin']) or 1e9)
            events[ev]['rec'] = dict(t=b['fin'], n=b.get('name', ''), tm=fixteam(b.get('team', '')), d=CFG['days_meta'][str(events[ev]['day'])]['date'],
                                     new=True, me=is_sri(b.get('team')), old=(v.get('rec') or {}).get('t'))
    srt = sorted(fin, key=lambda r: r['pl'])
    evres[ev] = dict(nfin=len(fin), our=our, top=top, c6=next((r['fin'] for r in srt if r['pl'] >= PZ), None) if len(srt) >= PZ else None)
# rule 16: ages 7-11 get medals per heat (last column), ages 12-14 per event place 1-3 (G/S/B column)
def medal_of(h, ev):
    age = int(re.search(r'\d+', ev['age'])[0]) if re.search(r'\d+', ev['age']) else 0
    if ev['relay']: return (h['hpl'] - 1) if h.get('hpl') and h['hpl'] <= 3 else None   # relays: medal by heat place
    if age > HEAT_MAX: return {'G': 0, 'S': 1, 'B': 2}.get(h.get('pod'))
    return {'ทอง': 0, 'เงิน': 1, 'ทองแดง': 2}.get(h['lv'])
nres = 0
qa_unmatched = []
for r in races:
    er = evres.get(r['ev'])
    if not er: continue
    key = norm(r.get('name') or 'Sriarunothai SC ' + r['relay'])
    hit = next((o for o in er['our'] if norm(o['n']) == key), None)
    if not hit and r.get('relay'):
        hit = next((o for o in er['our'] if o['n'].strip().endswith(' ' + r['relay']) or o['n'].strip().endswith(r['relay'])), None)
    if hit and r.get('relay') and hit.get('pl'):
        # relay results have no heat-place column -> derive from finish times of teams in the same heat
        rows_ = RES.get(str(r['ev']), {}).get('rows', [])
        def tfin(nm):
            k = re.sub(r'[^a-z]', '', nm.lower())
            for x in rows_:
                kk = re.sub(r'[^a-z]', '', (x.get('team', '') + x.get('rel', '')).lower())
                base = k[:-1]
                if kk and kk[-1:] == k[-1:] and kk[:-1].startswith(base[:min(10, len(base))]): return secs(x.get('fin'))
        mine_t = secs(hit['f']); others = [tfin(x['n']) for x in heats.get(f"{r['ev']}-{r['heat']}", []) if not x['me']]
        if mine_t: hit = dict(hit, hpl=1 + sum(1 for t in others if t and t < mine_t))
    if hit:
        nres += 1
        r['res'] = dict(pl=hit['pl'], f=hit['f'], pts=hit['pts'], why=hit['why'], nfin=er['nfin'], lv=medal_of(hit, events[r['ev']]), nr=hit['nr'], sw=hit.get('sw', []), whyth=dq_th(hit['why'], hit.get('sw', []), events[r['ev']]), hpl=hit.get('hpl'), ht=hit.get('ht'))
        if hit.get('pb'): r['res']['pb'] = 1
        if hit.get('sp'): r['res']['sp'] = hit['sp']
        if hit.get('agn') and hit.get('pl'): r['res']['nfin'] = hit['agn']   # live: place is within the age group
        s0, s1 = secs(r['seed']), secs(hit['f'])
        if s0 and s1: r['res']['d'] = round(s1 - s0, 2)
    else:
        r['res'] = dict(pending=True) if False else None
        if r['res'] is None: del r['res']
        if er['our'] and r['ev'] in evres: pass
# events to watch: all individual events in categories (gender+age) where we have a swimmer -> needed for
# cumulative-points trophy standings; plus our relay events. Checked once the event's last heat has started.
# combined-age events ("10 ปีขึ้นไป": 200/400 m swum together) are scored inside each swimmer's own age group
COMB = lambda e: 'ขึ้นไป' in e['age']
def own_cat(age):
    a = int(age) if str(age).isdigit() else 0
    return str(a) if a < 16 else '16 ปีขึ้นไป'
cats = {(events[r['ev']]['g'], own_cat(r['age']) if COMB(events[r['ev']]) else events[r['ev']]['age']) for r in races if not r.get('relay')}
# club standings need every individual event, so watch them all (ETag keeps re-checks cheap)
watch = {no: e['last'] for no, e in events.items() if not e['relay']}
for r in races:
    if r.get('relay'): watch[r['ev']] = events[r['ev']]['last']
json.dump({str(k): v for k, v in sorted(watch.items())}, open('data/watch.json', 'w'), indent=0)

# ---- cumulative points standings per category (trophy race)
stand = {}
for (g, age) in sorted(cats):
    in_cat = lambda e, a_=None: e['g'] == g and (e['age'] == age if not COMB(e) else (a_ is None or own_cat(a_) == age))
    evs = [no for no, e in events.items() if not e['relay'] and in_cat(e) and (not COMB(e) or int(re.search(r'\d+', e['age'])[0]) <= int(re.search(r'\d+', age)[0]))]
    tot = {}
    done = 0
    for no in evs:
        rr = RES.get(str(no))
        if not rr: continue
        done += 1
        for x in rr['rows']:
            if not x.get('name'): continue
            if COMB(events[no]) and own_cat(x.get('age')) != age: continue
            k = norm(x['name'])
            t = tot.setdefault(k, dict(n=x['name'], tm=fixteam(x.get('team', '')), p=0, me=is_sri(x.get('team')), ev=0, gsb=[0, 0, 0]))
            t['p'] += int(x.get('pts') or 0); t['ev'] += 1
            if x.get('cum') is not None: t['cum'] = max(t.get('cum', 0), int(x['cum']))  # official cumulative printed on the sheet
            if x.get('pod') in ('G', 'S', 'B'): t['gsb']['GSB'.index(x['pod'])] += 1
    for t in tot.values():
        if t.get('cum') is not None: t['p'] = max(t['p'], t['cum'])   # trust the official 'สะสม' column
    # rules: rank by points, tie -> gold, silver, bronze (event places 1-3)
    key_ = lambda t: (-t['p'], -t['gsb'][0], -t['gsb'][1], -t['gsb'][2])
    rows = sorted([t for t in tot.values() if t['p'] > 0 or t['me']], key=key_)
    rk, prev = 0, None
    for i, t in enumerate(rows):
        if key_(t) != prev: rk, prev = i + 1, key_(t)
        t['rk'] = rk if t['p'] > 0 else None
    key = f"{g}|{age}"
    stand[key] = dict(g=g, age=age, nev=len(evs), done=done,
                      top=[dict(rk=t['rk'], n=t['n'], tm=t['tm'], p=t['p'], me=t['me'], gsb=t['gsb']) for t in rows if t['p'] > 0][:8],
                      our={norm(t['n']): dict(rk=t['rk'], p=t['p']) for t in rows if t['me']})
    # ---- what can still happen: remaining individual events per athlete in this category
    rem = {}; who = {}
    for e in ALL_ENTS:
        ev_ = events.get(e['ev'])
        if not ev_ or ev_['relay'] or not in_cat(ev_, e.get('age')) or str(e['ev']) in RES: continue
        k = norm(e['name']); who[k] = (e['name'], fixteam(e['team']), is_sri(e['team']))
        rem.setdefault(k, []).append(dict(ev=e['ev'], d=e['day'], t=t24(e['time']), lbl=f"{ev_['dist']}ม. {ev_['stroke']}"))
    allp = {norm(t['n']): t for t in rows}
    for k, (n, tm, me) in who.items():
        if k not in allp: allp[k] = dict(n=n, tm=tm, p=0, me=me, gsb=[0, 0, 0])
    left = {k: len(rem.get(k, [])) for k in allp}
    stand[key]['left'] = {norm(t['n']): left.get(norm(t['n']), 0) for t in stand[key]['top']}
    def place_for(need):
        if need <= 0: return 'เสมอ/ดูเหรียญ'
        if need > PT[0]: return f'ได้ที่ 1 อย่างน้อย {-(-need // PT[0])} รายการ'
        pl = max(i + 1 for i, v in enumerate(PT) if v >= need); return 'ได้ที่ 1' if pl == 1 else f'ติดท็อป {pl}'
    risk = {}
    for k, o in stand[key]['our'].items():
        me = allp.get(k)
        if not me: continue
        pA, kA = me['p'], left.get(k, 0)
        kme = key_(me) if me['p'] > 0 else (0, 0, 0, 0)
        above = [t for kk, t in allp.items() if kk != k and t['p'] > 0 and key_(t) < kme]
        threats = []
        for kk, t in allp.items():
            if kk == k or t in above: continue
            mx = t['p'] + PT[0] * left.get(kk, 0)
            if left.get(kk, 0) and (mx > pA or (mx == pA and pA > 0)):
                threats.append(dict(n=t['n'], tm=t['tm'], p=t['p'], left=left[kk], mx=mx, need=place_for(pA - t['p']),
                                    ev=[x['ev'] for x in rem.get(kk, [])]))
        catch = [t for t in above if t['p'] < pA + PT[0] * kA or (t['p'] == pA + PT[0] * kA)]
        worst = len(above) + len(threats) + 1
        best = len(above) - len(catch) + 1
        rk = o['rk'] or 999
        status = 'lock' if worst <= TZ else ('risk' if rk <= TZ else ('chance' if best <= TZ else 'out'))
        mine_ev = rem.get(k, [])
        key_ev = []
        for x in mine_ev:
            vs = [t['n'] for t in threats if x['ev'] in t['ev']]
            key_ev.append(dict(x, vs=vs))
        for t in threats:
            for e_ in rem.get(norm(t['n']), []):
                if e_['ev'] not in [y['ev'] for y in key_ev]: key_ev.append(dict(e_, vs=[t['n']], notme=True))
                elif t['n'] not in next(y for y in key_ev if y['ev'] == e_['ev'])['vs']: next(y for y in key_ev if y['ev'] == e_['ev'])['vs'].append(t['n'])
        key_ev.sort(key=lambda x: (x['d'], x['t']))
        sixth = sorted([t for t in allp.values() if t['p'] > 0], key=key_)[TZ - 1:TZ]
        risk[k] = dict(status=status, worst=worst, best=best, left=kA, mx=pA + PT[0] * kA,
                       threats=sorted(threats, key=lambda t: -t['mx'])[:6], keyev=key_ev[:8],
                       need6=(place_for(sixth[0]['p'] - pA) + (' (คะแนนเท่ากันวัดจำนวนเหรียญ)' if sixth[0]['p'] - pA in PT else '') if sixth and rk > TZ else None), p6=(sixth[0]['p'] if sixth else 0))
    stand[key]['risk'] = risk
# ---- data quality checks
raced = {(r['ev'], norm(r.get('name') or 'Sriarunothai SC ' + r.get('relay', ''))) for r in races}
for ev, er in evres.items():
    for o in er['our']:
        k = norm(o['n'])
        if not any(e == ev and (k == n or (o['n'].strip()[-1:] in 'ABCD' and n.startswith('SriarunothaiSC'))) for e, n in raced):
            qa_unmatched.append(dict(ev=ev, n=o['n']))
qa = dict(unparsed=[dict(ev=int(k), l=l) for k, v in RES.items() for l in v.get('unparsed', [])],
          unmatched=[x for x in qa_unmatched if not x['n'].startswith('Sriarunothai')])
# ---- schedule drift: results print time vs. program end of the event (last heat start + 3 min).
# Median of the latest 3 events of each day -> estimated real start of upcoming races.
def _m(iso): return int(iso[11:13]) * 60 + int(iso[14:16])
drift = {}
for d in {e['day'] for e in events.values()}:
    pts = []
    for k, v in RES.items():
        no = int(k); e = events.get(no)
        if not e or e['day'] != d or not v.get('printed') or v['printed'][:10] != e['last'][:10]: continue
        pts.append((no, _m(v['printed']) - (_m(e['last']) + 3), v['printed']))
    pts.sort()
    if pts:
        last3 = sorted(x[1] for x in pts[-3:])
        drift[d] = dict(off=last3[len(last3) // 2], ev=pts[-1][0], at=pts[-1][2][11:])
# ---- club standings (individual events only, per meet rules)
club = {}
for no, e in events.items():
    if e['relay']: continue
    rr = RES.get(str(no))
    if not rr: continue
    for x in rr['rows']:
        t = fixteam(x.get('team', ''))
        if not t: continue
        c = club.setdefault(t, dict(n=t, p=0, me=is_sri(t)))
        c['p'] += int(x.get('pts') or 0)
crow = sorted(club.values(), key=lambda c: -c['p'])
rk, prev = 0, None
for i, c in enumerate(crow):
    if c['p'] != prev: rk, prev = i + 1, c['p']
    c['rk'] = rk
clubs = dict(n=len(crow), done=sum(1 for no, e in events.items() if not e['relay'] and str(no) in RES),
             nev=sum(1 for e in events.values() if not e['relay']), top=crow[:5], our=next((c for c in crow if c['me']), None))
_now = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=7)))
now = _now.strftime('%d/%m %H:%M')
LIVE_ST = json.load(open('data/live_status.json')) if os.path.exists('data/live_status.json') else None
out = dict(live=LIVE_ST, hc={k: [v.get('heats') or 0, v['day']] for k, v in events.items()}, events={k: v for k, v in events.items() if k in {r['ev'] for r in races}}, races=races, heats=heats,
           evres={k: dict(nfin=v['nfin'], top=v['top'], c6=v.get('c6')) for k, v in evres.items() if k in {r['ev'] for r in races}}, stand=stand, clubs=clubs, drift=drift, qa=qa, lastres={d: max([int(k) for k in RES if int(k) in events and events[int(k)]['day'] == d] or [0]) for d in {e['day'] for e in events.values()}},
           rules=dict(tz=TZ, pz=PZ, pts=PT, ct=RULES.get('club_top', 3), hm=HEAT_MAX), days=CFG['days_meta'], cloud=CFG.get('photo_cloud'), info=CFG.get('athlete_info',{}), meet=dict(ts=_now.isoformat(timespec='seconds'), name=CFG['meet_name'], slug=MEET, pool=CFG.get('pool', 25), rules_text=CFG.get('rules_text', []), rules_url=CFG.get('rules_url', ''), poster=CFG.get('poster', {}), cert=CFG.get('cert', {}), meets=json.load(open(os.path.join(ROOT, 'meets', 'meets.json'))), total=total, teams=len(teams), updated=now,
           results_url=CFG['results_url'], pdf_tpl=(CFG.get('pdf_tpls') or ['https://www.cnxswimming.com/wp-content/uploads/2026/11/1_{}.pdf'])[0], resev=sorted(int(k) for k in RES), nres=nres, nevres=len(RES)))
SITE = os.path.join(ROOT, 'site', MEET); os.makedirs(SITE, exist_ok=True)
S = lambda *a: os.path.join(ROOT, 'scripts', *a)
json.dump(out, open(os.path.join(SITE, 'data.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
TITLE = CFG.get('poster', {}).get('title', CFG['meet_name'])
tpl = open(S('template.html')).read().replace('__TITLE__', TITLE)
open(os.path.join(SITE, 'index.html'), 'w').write(tpl.replace('__DATA__', json.dumps(out, ensure_ascii=False, separators=(',', ':'))))
open(os.path.join(SITE, 'team.html'), 'w').write(open(S('team.html')).read().replace('__TITLE__', TITLE).replace('__DATA__', json.dumps(out, ensure_ascii=False, separators=(',', ':'))))
open(os.path.join(SITE, 'summary.html'), 'w').write(open(S('summary.html')).read().replace('__TITLE__', TITLE).replace('__DATA__', json.dumps(out, ensure_ascii=False, separators=(',', ':'))))
import shutil
for f in os.listdir(S('static')): shutil.copy(S('static', f), os.path.join(SITE, f))
_ad = os.path.join(MD, 'assets')                      # per-meet art (banner etc.), fetched by scripts/fetch_assets.py
if os.path.isdir(_ad):
    for f in os.listdir(_ad): shutil.copy(os.path.join(_ad, f), os.path.join(SITE, f))
print(f'built: {len(races)} races, {nres} with results, {len(RES)} result PDFs, updated {now}')
