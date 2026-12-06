"""Local stdio MCP. Read-only unless the local human explicitly grants one demo ballot capability."""
from pathlib import Path
import argparse,json,os,shutil,subprocess
from mcp.server.mcpserver import MCPServer
from mcp.types import ToolAnnotations
p=argparse.ArgumentParser(description=__doc__);p.add_argument('--operator',choices=['alex','rin','jo'],default='alex');p.add_argument('--allow-ballot',action='store_true');args=p.parse_args();ROOT=Path(__file__).resolve().parent
node=shutil.which('node');assert node,'Install Node 22.13+ for local SQLite support.'
server=MCPServer(name='spare-shift-demo',version='0.1',instructions='Local fictional issues only. The maintainer, votes, role offers and sign-offs here are a demonstration, not production facts. Human identity is fixed for this process. No account access or upstream writes.')
def gateway(method='view',**kwargs):
    env={k:os.environ[k] for k in ('HOME','PATH','SPARE_SHIFT_DEMO_DB','TMPDIR') if k in os.environ}
    q=subprocess.run([node,'--disable-warning=ExperimentalWarning',str(ROOT/'gateway.cjs'),'--cli'],input=json.dumps({'actor':args.operator,'method':method,**kwargs}),text=True,capture_output=True,env=env,timeout=8)
    if q.returncode:raise ValueError(q.stderr.strip().splitlines()[-1][:240] or 'Demo operation failed.')
    return json.loads(q.stdout)
readonly=ToolAnnotations(readOnlyHint=True,openWorldHint=False)
@server.tool(annotations=readonly)
def list_problems()->dict:
    """List the local demo issues and missing roles; ballots are sealed until round close."""
    v=gateway();return {'demo':True,'round':v['round'],'revision':v['rev'],'phase':v['phase'],'operator':args.operator,'issues':[{k:i[k] for k in ('id','title','missing','status','votes')} for i in v['issues']]}
@server.tool(annotations=readonly)
def get_problem(issue_id:str)->dict:
    """Read an issue's beneficiary, test, source, role coverage, linked articles and workroom evidence."""
    v=gateway();issue=next((i for i in v['issues'] if i['id']==issue_id),None)
    if issue is None:raise ValueError('Unknown demo issue ID.')
    return {'demo':True,'revision':v['rev'],'issue':issue,'my_ballot':v['myBallot'] if (v['myBallot'] or {}).get('issue')==issue_id else None,'workroom':v['work'] if (v['work'] or {}).get('issue')==issue_id else None,'articles':[x for x in v['articles'] if issue_id in x['issues']]}
@server.resource('spare-shift://articles',mime_type='application/json')
def articles()->str:
    """Published reading and corresponding local problem IDs; no invented case reports."""
    return json.dumps(gateway()['articles'],ensure_ascii=False)
if args.allow_ballot:
    @server.tool(annotations=ToolAnnotations(readOnlyHint=False,destructiveHint=False,idempotentHint=False,openWorldHint=False))
    def cast_ballot(issue_id:str,role:str,reason:str,minutes:int,expected_revision:int)->dict:
        """Replace this operator's single local ballot. Only invited fictional operator, one open round; no upstream action."""
        v=gateway('ballot',args={'issue':issue_id,'role':role,'reason':reason,'minutes':minutes},rev=expected_revision)
        return {'demo':True,'round':v['round'],'revision':v['rev'],'own_ballot':v['myBallot']}
if __name__=='__main__':server.run(transport='stdio')
