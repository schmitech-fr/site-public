"""Adds the demo's badge to the console's top bar. Fails if the bar changed shape."""
import sys

path = sys.argv[1]
text = open(path, encoding='utf-8').read()
anchor = '        {alone !== undefined ? <SessionInline /> : null}\n'
if text.count(anchor) != 1:
    sys.exit(f'{path}: the place of the badge was not found')
badge = '''        <button
          id="kt-demo-badge"
          type="button"
          popoverTarget="kt-demo-about"
          className="shrink-0 rounded-full bg-accent px-2.5 py-1 text-xs font-semibold whitespace-nowrap text-fg"
        >
          Demo<span className="max-sm:hidden"> · read-only</span>
        </button>
        <div id="kt-demo-about" popover="auto" className="fixed inset-auto top-11 right-3 rounded-md border border-line bg-panel p-1 shadow-lg text-sm text-fg">
          {[
            ['Demo source', __KT_SOURCE__],
            ['Console source', __KT_CONSOLE__],
            ['AGPL-3.0', './LICENSE.txt'],
            ['Third-party licenses', './THIRD_PARTY_NOTICES.txt'],
          ].map(([label, href]) => (
            <a key={label} href={href} target="_blank" rel="noopener" className="block rounded-sm px-3 py-2 hover:underline">
              {label}
            </a>
          ))}
        </div>
'''
open(path, 'w', encoding='utf-8').write(text.replace(anchor, badge + anchor))
