"""Verify stock hosts, installed release bytes and fixed-replay results."""
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import sys
from zipfile import ZipFile

root, inputs = (Path(arg).resolve() for arg in sys.argv[1:3])
source = Path(__file__).resolve().parents[1]
def read(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))

def digest(data):
    return sha256(data).hexdigest()

def check_stock(raw, directory, prefix, code_dirs):
    stock = set()
    with ZipFile(BytesIO(raw)) as archive:
        for member in archive.infolist():
            if member.is_dir():
                continue
            name = member.filename.removeprefix(prefix)
            assert (directory/name).read_bytes() == archive.read(member), name
            stock.add(name)
    for folder in code_dirs:
        for item in (directory/folder).rglob('*'):
            if item.is_file():
                name = item.relative_to(directory).as_posix()
                assert name in stock or '/third-party/Storyleaf/' in '/'+name, name
    return {'inputSHA256': digest(raw), 'stockFilesVerified': len(stock)}

def check_run(path):
    run = read(path)
    assert not run.get('failure') and not run['errors'] and not run['externalBlocked'], path.name
    for request in run['requests']:
        if run['mode'] == 'mobile':
            continue
        wire = request['wire']
        assert (wire['method'], wire['path'], wire['peer']) == ('POST', '/v1/chat/completions', '127.0.0.1')
        assert request['frontendPayload']['messages'] == request['payload']['messages'] == json.loads(wire['body'])['messages']
        status = 503 if request['stage'] == '1.0/正文失败' and request['kind'] == '正文' else 200
        assert wire['responseStatus'] == status
        if status == 200:
            assert json.loads(wire['responseBody'])['choices'][0]['message']['content'] == request['output']
    return {'checks': run['checks'], 'requests': len(run['requests']),
            **({'layout': run['layout']} if 'layout' in run else {})}

with ZipFile(inputs) as bundle:
    hosts = {
        'desktop': check_stock(bundle.read('ST.zip'), root/'desktop', 'SillyTavern-1.18.0/', ['public','src']),
        'mobile': check_stock(bundle.read('tt-2.5.0-web.zip'), root/'mobile/src', '', ['.']),
    }
    native = (root/'native/TauriTavern.exe').read_bytes()
    assert native == bundle.read('TauriTavern.exe')
    hosts['native'] = {'executableSHA256': digest(native), **read(root/'native-install.json')}

version = read(source/'manifest.json')['version']
package = root/f'Storyleaf-{version}.zip'
with ZipFile(package) as archive:
    expected = {'index.js','manifest.json','style.css','THIRD_PARTY.md'}
    expected.update(p.relative_to(source).as_posix() for p in (source/'src').iterdir() if p.suffix in ('.js','.html'))
    expected.update(p.relative_to(source).as_posix() for p in (source/'licenses').glob('*.txt'))
    assert archive.testzip() is None
    assert len(archive.namelist()) == len(expected) and set(archive.namelist()) == {'Storyleaf/'+f for f in expected}
    for name in sorted(expected):
        data = archive.read('Storyleaf/'+name)
        assert (source/name).read_bytes() == data
        for folder in ['desktop/public/scripts/extensions/third-party','mobile/src/scripts/extensions/third-party','native/data/default-user/extensions']:
            assert (root/folder/'Storyleaf'/name).read_bytes() == data, (folder,name)

runs = {}
for mode in ['desktop','mobile','native']:
    for suffix in ['result','release','development','unknown-hash','changed-focus','journal','director','pov','interior','author-private','settings']:
        key = mode+'-'+suffix
        runs[key] = check_run(root/(key+'.json'))
for key in ['mobile-layout','mobile-cost','mobile-body-style','desktop-decision','desktop-mood','desktop-pov-live','desktop-life','mobile-life','native-life','desktop-circle','desktop-inquiry']:
    runs[key] = check_run(root/(key+'.json'))
report = {'version': version,'packageSHA256': digest(package.read_bytes()),'packageFiles': len(expected),
          'hosts': hosts,'runs': runs}
(root/f'audit-{version}.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
print(f'{version}: {len(expected)} release files and {len(runs)} host runs verified')
