#!/usr/bin/env python3
"""
One-time step (already run, after extract-original.py): small, surgical edits to src/js/site.js.
  1. Removes the browser-only Owner Studio: default admin login, password hash, Google sign-in,
     Ctrl+Alt+O+P shortcut, localStorage edits. (Its edits were only ever visible in the owner's
     own browser, and its password hash was readable by anyone.)
  2. Reads content from window.ANNDLEE_CONTENT (built from content/*.json, which /admin edits) through the
     page's existing mergeState(), so every section renders exactly as before.
Renderers, animations, modals, booking form and the 3D scene are untouched.
"""
import os, re
p = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'src', 'js', 'site.js')
s = open(p, encoding='utf-8').read()
orig = s

def cut(start_marker, end_marker, replacement='', include_end=False):
    global s
    i = s.index(start_marker)
    j = s.index(end_marker, i)
    if include_end: j += len(end_marker)
    s = s[:i] + replacement + s[j:]

# 1. constants: drop login secrets, read phone + review link from the sheet
cut("  var STORE_KEY = 'anndlee_cms_v4';", "  var WA_PHONE = '919500208272';",
    "  var CONTENT = (window.ANNDLEE_CONTENT && typeof window.ANNDLEE_CONTENT === 'object') ? window.ANNDLEE_CONTENT : {};\n"
    "  var SETTINGS = CONTENT.settings || {};\n")
s = s.replace("  var WA_PHONE = '919500208272';",
              "  var WA_PHONE = String(SETTINGS.whatsapp || '919500208272').replace(/\\D/g, '');", 1)

# 2. localStorage + home-made password hashing (no longer used)
cut('  function lsGet(k){', '  /* ---------------- IndexedDB MediaVault')

# 3. Owner Studio shortcut and drawer controls -> keep only the modal lock + Escape key
cut('  /* ---------------- 1. Register CMS Shortcut Early ---------------- */', '  /* ---------------- 2. Cloth Engine Hook ---------------- */',
    "  /* ---------------- 1. Modal lock + Escape key ---------------- */\n"
    "  function syncModalLock(){\n"
    "    var open = !!document.querySelector('#vhd-modal.open, #gal-lb.open, #book-modal.open');\n"
    "    document.body.classList.toggle('modal-open', open);\n"
    "  }\n"
    "  window.addEventListener('keydown', function(ev){\n"
    "    if (ev.key === 'Escape') { closeVideoLightbox(); closePhotoLightbox(); closeBookingModal(); }\n"
    "  });\n\n")

# 4. achievements / levels / branches can come from the sheet too
for var, key in [('ACHIEVEMENT_COUNTERS', 'achievements'), ('JOURNEY_LEVELS', 'levels'), ('BRANCHES_DATA', 'branches')]:
    s = s.replace(f'  var {var} = [', f"  var {var} = (Array.isArray(CONTENT.{key}) && CONTENT.{key}.length) ? CONTENT.{key} : [", 1)

# 5. state comes from the sheet content instead of the owner's localStorage
s = s.replace('  var state = mergeState(lsGet(STORE_KEY));', '  var state = mergeState(sanitizePlainObj(CONTENT));', 1)
cut('  function saveLocalState(){', '  /* ---------------- 4. Global Back-to-Previous-Section Arrow')

# 6. Owner Gmail gate + Owner Studio drawer UI (sections 7 and 8) and its init call
cut('  /* ---------------- 7. Owner Gmail Gate + Google Sign-In Verification ---------------- */', '  renderAll();\n  initGoogleCmsAuth();\n})();',
    '  renderAll();\n})();', include_end=True)

# make sure nothing still points at removed code
for name in ['openCmsDrawer', 'closeCmsDrawer', 'lockCms', 'renderCmsTab', 'initGoogleCmsAuth', 'saveLocalState',
             'resetCmsIdle', 'lsGet', 'lsSet', 'saltedIterHash', 'DEFAULT_PW_HASH', 'getAuthConfig', 'STORE_KEY', 'cmsUnlocked']:
    assert name not in s, f'{name} still referenced'
open(p, 'w', encoding='utf-8').write(s)
print(f'site.js: {len(orig)//1024} KB -> {len(s)//1024} KB')
