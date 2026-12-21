"""Copy the mock-up page into the Apps Script project.

Run:  python3 tools/build_appscript.py
Writes appscript/Index.html from index.html. The only change is that the dummy
data file is swapped for <?!= boot ?>, where Code.gs puts the real data, who is
signed in and their shared records. Run it after every change to index.html,
then paste Index.html into the Apps Script editor (or `clasp push`).
"""
import os, sys

root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
src = open(os.path.join(root, 'index.html'), encoding='utf-8').read()
tag = '<script src="data.js"></script>'
if src.count(tag) != 1:
    sys.exit('index.html should load data.js exactly once')
if '<?' in src.replace(tag, ''):
    sys.exit('index.html contains "<?", which Apps Script templates would try to run')
out = src.replace(tag, '<?!= boot ?>')
with open(os.path.join(root, 'appscript', 'Index.html'), 'w', encoding='utf-8') as f:
    f.write(out)
print('wrote appscript/Index.html', len(out) // 1024, 'KB')
