# Local MCP

With Python 3.11+ and Node 24+ on PATH, create a venv, install `pip install -r requirements.txt`, then configure a stdio client to launch that environment’s Python with `workbench/agent_mcp.py --operator alex` (use an absolute script path if the client starts elsewhere). No API key. Start `npm start` under the same OS user to view the same ledger. `SPARE_SHIFT_DEMO_DB` selects a disposable database.

By default: `list_problems`, `get_problem`, and resource `spare-shift://articles`. Add `--allow-ballot` explicitly to allow `cast_ballot` for the one fictional operator, including the expected revision. No agent registration, execution, merge, or maintainer acceptance tool. Test with `python workbench/test_mcp.py` in the same venv. The demo CLI’s local identity flag is not an authorization design for multiple users.
