"""Build a reproducible, extension-only ZIP and optionally install it in the QA hosts."""
import argparse
import json
from pathlib import Path
from shutil import copyfile
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

lab = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('output', type=Path, help='Directory for the extension ZIP')
parser.add_argument('--install', action='store_true', help='Install into all three isolated QA hosts')
parser.add_argument('--deliver', action='store_true', help='Create desktop, Android and source ZIPs')
args = parser.parse_args()
root = args.output.resolve()
destinations = [root/'desktop/public/scripts/extensions/third-party', root/'mobile/src/scripts/extensions/third-party',
                root/'native/data/default-user/extensions']
if args.install and (root.name != 'storyleaf-release-hosts' or not (root/'desktop/public/script.js').is_file()
                     or not (root/'mobile/src/script.js').is_file() or not (root/'native/TauriTavern.exe').is_file()):
    parser.error('--install requires the three isolated storyleaf-release-hosts copies')
root.mkdir(parents=True, exist_ok=True)
files = [lab / name for name in ('index.js', 'style.css', 'manifest.json', 'THIRD_PARTY.md')]
files += sorted((lab / 'src').glob('*.js')) + sorted((lab / 'src').glob('*.html')) + sorted((lab / 'licenses').glob('*.txt'))
manifest = json.loads((lab / 'manifest.json').read_text(encoding='utf-8'))
package = json.loads((lab / 'package.json').read_text(encoding='utf-8'))
if manifest['version'] != package['version']:
    raise SystemExit('Manifest and package versions differ')
stem = 'Storyleaf-' + manifest['version']
archive = root / (stem + ('-desktop.zip' if args.deliver else '.zip'))

def write_zip(destination, members):
    with ZipFile(destination, 'w', ZIP_DEFLATED) as out:
        for file in members:
            info = ZipInfo('Storyleaf/' + file.relative_to(lab).as_posix(), (2026,11,29,0,0,0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            out.writestr(info, file.read_bytes(), compress_type=ZIP_DEFLATED)
    with ZipFile(destination) as out:
        assert out.testzip() is None and len(out.namelist()) == len(set(out.namelist()))

write_zip(archive, files)
if args.deliver:
    copyfile(archive, root/(stem+'-android.zip'))
    docs = ('README.md','README.en.md','INSTALL.md','INSTALL.en.md','QA.md','CHANGELOG.md','RELEASES.md','RESEARCH.md','package.json','.gitignore','.gitattributes')
    media = [file for file in sorted((lab/'docs').rglob('*')) if file.is_file()]
    qa = [file for file in sorted((lab/'qa').iterdir()) if file.suffix in ('.js','.mjs','.cjs','.py','.ps1')]
    write_zip(root/(stem+'-source.zip'), [*files, *(lab/name for name in docs), *media, *qa])
with ZipFile(archive) as package:
    assert package.testzip() is None
    for dest in destinations if args.install else ():
        package.extractall(dest)
        expected = {f.relative_to(lab).as_posix() for f in files}
        actual = {f.relative_to(dest/'Storyleaf').as_posix() for f in (dest/'Storyleaf').rglob('*') if f.is_file()}
        assert actual == expected
        assert all((dest/'Storyleaf'/f.relative_to(lab)).read_bytes()==f.read_bytes() for f in files)
print(archive)
