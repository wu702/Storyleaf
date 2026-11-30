"""Set up only a fresh synthetic data root in an isolated copy of SillyTavern."""
from pathlib import Path
import sys, json, shutil
lab=Path(__file__).resolve().parents[1]
desk=Path(sys.argv[1]).resolve()
fixture=Path(sys.argv[2])
if desk.name!='desktop' or desk.parent.name!='storyleaf-release-hosts' or fixture.name!='DesktopFerry.png':
    raise SystemExit('Expected isolated host and DesktopFerry fixture.')
user=desk/'qa-data/default-user'
(user/'characters').mkdir(exist_ok=True,parents=True)
shutil.copy2(fixture,user/'characters'/fixture.name)
settings=json.loads((desk/'default/content/settings.json').read_text(encoding='utf-8-sig'))
settings.update(firstRun=False,main_api='openai')
settings['power_user']['auto_load_chat']=False
settings['oai_settings'].update(chat_completion_source='custom',custom_url='http://127.0.0.1:19783/v1',custom_model='fictional-only',stream_openai=False)
(user/'settings.json').write_text(json.dumps(settings,ensure_ascii=False),encoding='utf8')
