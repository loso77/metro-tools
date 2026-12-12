"""Freeze the published V2.8.39 train query into the offline APK assets."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys

REPO = Path(__file__).resolve().parents[1]
REVISION = "4e8ea8b602a757e58c72e7daae5191da8909fa9a"
destination = Path(sys.argv[1])
destination.mkdir(parents=True, exist_ok=True)
original = subprocess.check_output(["git", "show", REVISION + ":train-query/index.html"], cwd=REPO).decode()
assert "V2.8.39" in original
page = original.replace('<link rel="manifest" href="manifest.json">', '')
start = page.index("if ('serviceWorker' in navigator) {")
end = page.index('// 按钮按压效果', start)
page = page[:start] + page[end:]
page = page.replace('<b>V2.8.39</b>', '<b>V2.8.39 · 离线版</b>')
page = page.replace('content:"全屏";', 'content:"本地";')
page = page.replace("if (isIOS && !isStandalone)", "if (false && isIOS && !isStandalone)")
(destination / 'index.html').write_text(page)
(destination / 'build-info.json').write_text(json.dumps({
    'version': '2.8.39', 'source_commit': REVISION,
    'source_sha256': hashlib.sha256(original.encode()).hexdigest(),
    'bundled_html_sha256': hashlib.sha256(page.encode()).hexdigest(),
    'network_permission': False, 'data': 'bundled weekday and weekend diagrams',
}, ensure_ascii=False, indent=2))
print('Prepared offline V2.8.39 assets')
