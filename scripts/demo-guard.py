#!/usr/bin/env python3
"""Guard for the static demos under public/.

  demo-guard.py scrub <dir>      replace private IPv4 addresses by 203.0.113.x (documentation range)
  demo-guard.py check <dir>...   fail if a private IP, an internal name or a home path is left

Demo data is fictional, but a private address or an internal name must never be published,
even by coincidence with the real network.
"""
import os, re, sys

PRIVATE_IP = re.compile(r'\b(?:10\.\d{1,3}|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}\b')
# `homelab` alone is a UI word in My-DevOps; a host or domain built on it is not.
INTERNAL = re.compile(r'kube(?:worker|master)\d|schmitech\.int|homelab[-.]\w|\w[-.]homelab|thomeli|/home/(?!web_user\b)', re.I)
TEXT = ('.html', '.js', '.json', '.css', '.svg', '.txt', '.xml', '.mjs', '.ts', '.tsx')


def files(root):
    for d, _, fs in os.walk(root):
        for f in fs:
            if f.endswith(TEXT):
                yield os.path.join(d, f)


def scrub(root):
    mapping = {}
    def repl(m):
        return mapping.setdefault(m.group(0), f'203.0.113.{len(mapping) % 250 + 1}')
    for p in files(root):
        t = open(p, encoding='utf-8', errors='surrogateescape').read()
        n = PRIVATE_IP.sub(repl, t)
        if n != t:
            open(p, 'w', encoding='utf-8', errors='surrogateescape').write(n)
    print(f'{root}: {len(mapping)} private IPs replaced')


def check(roots):
    bad = []
    for root in roots:
        for p in files(root):
            t = open(p, encoding='utf-8', errors='replace').read()
            for rx in (PRIVATE_IP, INTERNAL):
                m = rx.search(t)
                if m:
                    bad.append(f'{p}: {m.group(0)}')
    print('\n'.join(bad) or 'clean: ' + ' '.join(roots))
    return 1 if bad else 0


if __name__ == '__main__':
    cmd, *args = sys.argv[1:]
    sys.exit(scrub(args[0]) if cmd == 'scrub' else check(args))
