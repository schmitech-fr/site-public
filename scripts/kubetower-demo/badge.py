"""Adds the demo's badge to the console's top bar. Fails if the bar changed shape."""
import sys

path = sys.argv[1]
text = open(path, encoding='utf-8').read()
anchor = '        {alone !== undefined ? <SessionInline /> : null}\n'
if text.count(anchor) != 1:
    sys.exit(f'{path}: the place of the badge was not found')
badge = '''        <a
          id="kt-demo-badge"
          href={__KT_SOURCE__}
          target="_blank"
          rel="noopener"
          title="Read-only demo · AGPL-3.0 · source"
          className="shrink-0 rounded-full bg-accent px-2.5 py-1 text-xs font-semibold whitespace-nowrap text-fg"
        >
          Demo<span className="max-sm:hidden"> · read-only</span>
        </a>
'''
open(path, 'w', encoding='utf-8').write(text.replace(anchor, badge + anchor))
