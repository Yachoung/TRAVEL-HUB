"""keep.py、picbox.py 共用的假相簿"""
def F(u, i): return f'nas/{u}/{"x"*22}/K/Day1/{i}.jpg'
def data(u):
    it = [dict(id=f'p{i}', day='2026-12-05', t=f'2026-12-05T{8+i//60:02d}:{i%60:02d}:00', src='a', kind='photo', file=f'{i}.jpg', fid=F(u, i), w=4, h=3) for i in range(300)]
    return [dict(trip=dict(id='k', name='K', folder='K', start='2026-12-05', end='2026-12-05'), days=[dict(date='2026-12-05', folder='Day1')], items=it, canDownload=True, canShare=True, pending=0, nas='http://nas.test'),
            dict(trips=[dict(folder='K', name='K', start='2026-12-05', end='', photos=300, videos=0, covers=[F(u, f'c{j}') for j in range(3)], place='')], nas='http://nas.test', canShare=True)]
SET = "([M,T])=>{TH._f=TH._f||TH.api;const f=TH._f;TH.api=async(a,x)=>a==='album.manifest'?JSON.parse(JSON.stringify(M)):a==='album.trips'?JSON.parse(JSON.stringify(T)):f(a,x)}"
OK = "s=>{const l=[...document.querySelectorAll(s)].filter(i=>{const r=i.getBoundingClientRect();return r.bottom>0&&r.top<innerHeight});return l.length>2&&l.every(i=>i.complete&&i.naturalWidth)}"
