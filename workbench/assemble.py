from pathlib import Path
import json,os
base=Path(__file__).resolve().parent;dest=base.parent;template=(base/'shell.html').read_text();engine=(base/'engine.cjs').read_text();view=(base/'view.js').read_text();fixture=(dest/'example/renewals.html').read_text();real=json.loads((dest/'example/replay.json').read_text());js=lambda v:json.dumps(v,ensure_ascii=False).replace('<','\\u003c')
for marker in ('/*ENGINE*/','/*ENTRY*/','/*APP*/'):assert template.count(marker)==1
for fname,role in [('Workbench.html','board'),('Reading Room.html','articles')]:
 out=template.replace('/*ENGINE*/',engine).replace('/*ENTRY*/',role).replace('/*APP*/','const FIXTURE='+js(fixture)+';const REPLAY='+js(real)+';\n'+view);(dest/fname).write_text(out);print(fname,len(out.encode()))

