#!/usr/bin/env python3
"""CI guard: the committed krow demo must hold no private-looking data."""
import os, re, sys
ROOT = sys.argv[1] if len(sys.argv) > 1 else 'public/krow'
RX = re.compile(r'\b(?:10\.\d{1,3}|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}\b|schmitech\.int|homelab|/home/|thomeli', re.I)
bad = []
for d, _, fs in os.walk(ROOT):
    for f in fs:
        try:
            t = open(os.path.join(d, f), encoding='utf-8').read()
        except UnicodeDecodeError:
            continue
        m = RX.search(t)
        if m:
            bad.append(f'{os.path.join(d, f)}: {m.group(0)}')
print('\n'.join(bad) or f'{ROOT}: clean')
sys.exit(1 if bad else 0)
