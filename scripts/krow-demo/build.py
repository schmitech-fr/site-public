#!/usr/bin/env python3
"""Static snapshot of krow's demo mode, for schmitech.fr/krow/.

Usage: build.py <krow-binary> <catalog-dir> <out-dir>

Starts `krow --demo` on a loopback port, crawls every GET page and every htmx
GET fragment, rewrites links to static files, replaces private-looking IPs by
documentation addresses (203.0.113.0/24), and writes a manifest the browser
shim (shim.js) uses to serve fragments. Nothing here ever talks to a real
cluster: krow's demo mode is self-contained.
"""
import hashlib, html, json, os, re, shutil, socket, subprocess, sys, tempfile, time
import urllib.error, urllib.parse, urllib.request
from collections import deque

KROW, CATALOG, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
HERE = os.path.dirname(os.path.abspath(__file__))

# Writes, live streams and per-pod duplicates of the same page are not crawled.
REJECT = re.compile(r'([?&](order|sort|label|from|v|window|before|after|cursor|page)=|/logout|/delete|/cancel|/launch|/run\b|/runs/new|/stream|/events|/live|download|[?&]pod=|/raw\b|\.(zip|tar|gz)$)')
ATTR = re.compile(r'''\b(href|src|action|hx-get)=(["'])(.*?)\2''', re.S)
PRIVATE_IP = re.compile(r'\b(?:10\.\d{1,3}|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}\b')
ASSET = re.compile(r'\.(css|js|svg|ico|png|woff2?|map)$')
MAX_EXECUTIONS = 60  # most recent first, as the crawl meets them
EXEC = re.compile(r'^/executions/([0-9A-Z]{26})')
FORBIDDEN = re.compile(r'(schmitech\.int|homelab|/home/|thomeli|192\.168\.)', re.I)


def free_port():
    s = socket.socket(); s.bind(('127.0.0.1', 0)); p = s.getsockname()[1]; s.close(); return p


def fname(url):
    """Static file for a site-relative URL ('/jobs?x=1'). No query: readable path."""
    u = urllib.parse.urlsplit(url)
    path = u.path.rstrip('/') or '/index'
    if re.search(r'\.(css|js|svg|ico|png|woff2?|map)$', path):
        return path.lstrip('/')
    if u.query:
        return 'q/' + hashlib.sha1(url.encode()).hexdigest()[:14] + '.html'
    return path.lstrip('/') + '.html'


def hxname(url):
    return 'hx/' + hashlib.sha1(url.encode()).hexdigest()[:14] + '.html'


ip_map = {}


def scrub_ip(m):
    ip = m.group(0)
    if ip not in ip_map:
        ip_map[ip] = f'203.0.113.{len(ip_map) % 250 + 1}'
    return ip_map[ip]


def main():
    port = free_port()
    base = f'http://127.0.0.1:{port}'
    data = tempfile.mkdtemp(prefix='krow-demo-')
    proc = subprocess.Popen([KROW, '--demo', '--addr', f'127.0.0.1:{port}', '--catalog-dir', CATALOG],
                            cwd=data, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(60):
            try:
                urllib.request.urlopen(base + '/', timeout=2); break
            except Exception:
                time.sleep(1)
        pages, frags = crawl(base)
    finally:
        proc.terminate(); proc.wait(timeout=10); shutil.rmtree(data, ignore_errors=True)
    write(pages, frags)


def get(base, url, hx=False):
    req = urllib.request.Request(base + url, headers={'HX-Request': 'true'} if hx else {})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return r.headers.get_content_type(), r.read()
    except urllib.error.HTTPError:
        return None, None


def norm(link, cur):
    link = html.unescape(link.strip())
    if not link or link.startswith(('#', 'javascript:', 'mailto:', 'data:')):
        return None
    u = urllib.parse.urlsplit(urllib.parse.urljoin('http://x' + cur, link))
    if u.netloc not in ('x', ''):
        return None
    if ASSET.search(u.path):
        return u.path  # cache-busting ?v= is irrelevant for a static copy
    url = u.path + ('?' + u.query if u.query else '')
    return None if REJECT.search(url) else url


def crawl(base):
    pages, frags = {}, {}
    todo, seen = deque(['/']), {'/'}
    execs = set()
    hx_todo, hx_seen = deque(), set()
    while todo or hx_todo:
        if todo:
            url = todo.popleft(); ctype, body = get(base, url)
            if body is None: continue
            pages[url] = (ctype, body)
        else:
            url = hx_todo.popleft(); ctype, body = get(base, url, hx=True)
            if body is None: continue
            frags[url] = (ctype, body)
        if ctype in ('text/html', 'text/css'):
            text = body.decode('utf-8', 'replace')
            for m in ATTR.finditer(text):
                n = norm(m.group(3), urllib.parse.urlsplit(url).path)
                if not n: continue
                if m.group(1) == 'hx-get':
                    if n not in hx_seen: hx_seen.add(n); hx_todo.append(n)
                elif m.group(1) != 'action' and n not in seen:
                    e = EXEC.match(n)
                    if e and e.group(1) not in execs:
                        if len(execs) >= MAX_EXECUTIONS: continue
                        execs.add(e.group(1))
                    seen.add(n); todo.append(n)
            for m in re.finditer(r'url\(([^)]+)\)', text):
                n = norm(m.group(1).strip('\'"'), urllib.parse.urlsplit(url).path)
                if n and n not in seen: seen.add(n); todo.append(n)
    return pages, frags


def rewrite(text, cur_file, known):
    depth = cur_file.count('/')
    up = '../' * depth

    def repl(m):
        attr, q, link = m.groups()
        if attr == 'hx-get':
            return m.group(0)  # served by shim.js through the manifest
        if attr == 'href' and re.match(r'(?i)\s*https?://', link):
            return f'{attr}={q}#{q}'  # demo data links to fictional repositories
        n = norm(link, '/')
        if n is None:
            return m.group(0) if not link.startswith('/') else f'{attr}={q}#{q}'
        if n in known:
            return f'{attr}={q}{up}{known[n]}{q}'
        return f'{attr}={q}#{q}'
    text = ATTR.sub(repl, text)
    return text


def inject(text, cur_file):
    up = '../' * cur_file.count('/')
    tag = f'<script src="{up}_demo/manifest.js"></script><script src="{up}_demo/shim.js"></script>'
    return text.replace('</head>', tag + '</head>', 1) if '</head>' in text else tag + text


def write(pages, frags):
    if os.path.exists(OUT): shutil.rmtree(OUT)
    os.makedirs(OUT)
    known = {u: fname(u) for u in pages}
    hxmap = {u: hxname(u) for u in frags}
    jobs = [(u, known[u], v, False) for u, v in pages.items()] + [(u, hxmap[u], v, True) for u, v in frags.items()]
    for url, target, (ctype, body), is_frag in jobs:
        path = os.path.join(OUT, target)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        if ctype in ('text/html', 'text/css', 'application/javascript', 'text/javascript', 'image/svg+xml'):
            text = PRIVATE_IP.sub(scrub_ip, body.decode('utf-8', 'replace'))
            if ctype == 'text/html':
                text = rewrite(text, target, known)
                if not is_frag:
                    text = inject(text, target)
            body = text.encode()
        with open(path, 'wb') as f:
            f.write(body)
    os.makedirs(os.path.join(OUT, '_demo'), exist_ok=True)
    # Only files that exist go in the manifest: the shim falls back to a badge otherwise.
    manifest = {'pages': known, 'fragments': hxmap}
    with open(os.path.join(OUT, '_demo', 'manifest.js'), 'w') as f:
        f.write('window.KROW_DEMO=' + json.dumps(manifest, separators=(',', ':')) + ';')
    shutil.copy(os.path.join(HERE, 'shim.js'), os.path.join(OUT, '_demo', 'shim.js'))
    check()
    print(f'{len(pages)} pages, {len(frags)} fragments, {len(ip_map)} IPs replaced')


def check():
    bad = []
    for root, _, files in os.walk(OUT):
        for fn in files:
            p = os.path.join(root, fn)
            try:
                t = open(p, encoding='utf-8').read()
            except UnicodeDecodeError:
                continue
            for rx in (PRIVATE_IP, FORBIDDEN):
                m = rx.search(t)
                if m: bad.append(f'{os.path.relpath(p, OUT)}: {m.group(0)}')
    if bad:
        print('\n'.join(bad[:20]), file=sys.stderr); sys.exit('private-looking data in the snapshot')


if __name__ == '__main__':
    main()
