"""Expand verified reproduction inputs into a new directory without installing system software."""
from hashlib import sha256
from io import BytesIO
from pathlib import Path
import shutil
import subprocess
import sys
from zipfile import ZipFile

inputs, root = map(lambda a: Path(a).resolve(), sys.argv[1:3])
if root.name != 'storyleaf-release-hosts' or root.exists():
    raise SystemExit('Choose a new directory named storyleaf-release-hosts.')
expected = {
    'ST.zip': '9ff16405d8df12679049f238292cb313e6c59676bc268fb639e1db1e8d74fdc2',
    'tt-src.zip': '0c99990ca625897f889ebb2faa67fe65f8979493727d723831be5889308813ee',
    'tt-default.zip': '0592fe8fefa1e65ca635f6995e5e4594adeb26bf8c9114c30d065b075cba47c2',
    'tt-2.5.0-web.zip': 'b70b1a7f0e7d538c130a23295603b323584619b83fba40083de3cdf1aeb3235e',
    'DesktopFerry.png': '362d88f4291ad43eeadea21fb49156f0bdf59ab9e4fca66d40c998448d5dddf6',
    'TauriTavern.exe': '22031eb1d6dc6a3a517091d0cbcedeb6c4f9a1355cf0be84d2f46abd8fad815d',
}
with ZipFile(inputs) as bundle:
    for name, digest in expected.items():
        if sha256(bundle.read(name)).hexdigest() != digest:
            raise SystemExit('Input digest mismatch: '+name)
    root.mkdir(parents=True)
    for name, dst in [('ST.zip', root), ('tt-default.zip', root/'mobile'), ('tt-2.5.0-web.zip', root/'mobile/src')]:
        with ZipFile(BytesIO(bundle.read(name))) as sub:
            sub.extractall(dst)
    with ZipFile(BytesIO(bundle.read('tt-src.zip'))) as source:
        source.extractall(root/'mobile', [n for n in source.namelist() if n.startswith('tests/helpers/')])
    (root/'SillyTavern-1.18.0').rename(root/'desktop')
    (root/'native').mkdir()
    (root/'native/TauriTavern.exe').write_bytes(bundle.read('TauriTavern.exe'))
    (root/'DesktopFerry.png').write_bytes(bundle.read('DesktopFerry.png'))
shutil.copy2(root/'desktop/default/config.yaml', root/'desktop/config.yaml')
qa = Path(__file__).resolve().parent
subprocess.run([sys.executable,qa/'prepare-desktop.py',root/'desktop',root/'DesktopFerry.png'],check=True)
subprocess.run([sys.executable,qa/'package.py',root,'--install'],check=True)
print(root)
