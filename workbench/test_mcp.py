"""Exercise the local MCP client/server, sharing a disposable SQLite round with the browser gateway."""
import asyncio, json, os, sys, tempfile, subprocess
from pathlib import Path
from urllib.request import urlopen
from mcp import ClientSession,StdioServerParameters
from mcp.client.stdio import stdio_client
BASE=Path(__file__).resolve().parent
async def test(db,url):
 for permission in (False,True):
    p=StdioServerParameters(command=sys.executable,args=[str(BASE/'agent_mcp.py'),'--operator','alex']+(['--allow-ballot'] if permission else []),env={'SPARE_SHIFT_DEMO_DB':str(db),'HOME':str(Path.home()),'PATH':os.environ['PATH']});
    async with stdio_client(p) as (r,w):
      async with ClientSession(r,w) as c:
        init=await c.initialize();tools=await c.list_tools();names=sorted(t.name for t in tools.tools);assert names==sorted(['get_problem','list_problems']+(['cast_ballot'] if permission else [])); print('negotiated',init.protocol_version,'write opted in',permission,'tools',names)
        issues=await c.call_tool('list_problems',{});assert not issues.is_error
        def value(res):
            v=getattr(res,'structured_content',None);return v if isinstance(v,dict) and ('issues' in v or 'own_ballot' in v or 'issue' in v) else json.loads(res.content[0].text)
        s=value(issues);assert s['operator']=='alex' and s['phase']=='open' and all(x['votes'] is None for x in s['issues']);rev=s['revision'];resources=await c.list_resources();assert any(str(t.uri)=='spare-shift://articles' for t in resources.resources);links=await c.read_resource('spare-shift://articles');assert any(x['id']=='A-01' and x['url'].startswith('https://dimalevin.com/blog/') for x in json.loads(links.contents[0].text))
        pick=await c.call_tool('get_problem',{'issue_id':'LIB-01'});assert value(pick)['issue']['title']=='Renew the right book'; bad=await c.call_tool('get_problem',{'issue_id':'NO-SUCH-ID'});assert bad.is_error
        if permission:
            ballot={'issue_id':'LIB-01','role':'build','reason':'I can build the two-book fixture.','minutes':15,'expected_revision':rev};result=await c.call_tool('cast_ballot',ballot);assert not result.is_error and value(result)['own_ballot']['issue']=='LIB-01';stale=await c.call_tool('cast_ballot',ballot);assert stale.is_error;response=json.load(urlopen(url+'api/board?actor=alex'))['board'];assert response['rev']==rev+1 and response['myBallot']['issue']=='LIB-01';peer=json.load(urlopen(url+'api/board?actor=rin'))['board'];assert peer['myBallot'] is None and peer['revealed'] is None and peer['issues'][0]['covered'];print('MCP ballot visible in web gateway; second operator sees coverage but not votes; stale write denied.')
if __name__=='__main__':
 sc=Path(tempfile.gettempdir())
 with tempfile.TemporaryDirectory(dir=sc,prefix='spare-shift-mcp-') as tmp:
    db=Path(tmp)/'demo.sqlite';node='node';proc=subprocess.Popen([node,str(BASE/'gateway.cjs')],env={**os.environ,'SPARE_SHIFT_DEMO_DB':str(db)},stdout=subprocess.PIPE,text=True)
    try:
        line=proc.stdout.readline().strip();assert line.startswith('SPARE_SHIFT_URL http://127.0.0.1:');asyncio.run(test(db,line.split(' ',1)[1]))
    finally:proc.terminate();proc.wait(timeout=10)
