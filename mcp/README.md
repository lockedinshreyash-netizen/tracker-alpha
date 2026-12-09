# Alpha MCP (personal)

Lets ChatGPT read and change **your** syllabus, task board and plan, and read your study hours. It runs as a Vercel function at `https://trackeralpha.in/api/mcp/<MCP_SECRET>`, so there is nothing to start on your Mac.

Tools: `get_syllabus`, `set_chapter_status`, `list_tasks`, `add_task`, `move_task`, `delete_task`, `get_hours`, `get_plan`, `add_plan_block`, `delete_plan_block`.

## How it works
- Source: `mcp/handler.ts`. Vercel runs the bundle `api/mcp/[key].js`.
- **After editing `handler.ts`, run `npm run build` in `mcp/` and commit the bundle.**
- It reads and writes only the `user_profiles` row for `MCP_USER_ID`, using a Supabase secret key kept in Vercel. Every other path and key returns 404.

## Vercel environment variables
| Name | Value |
|---|---|
| `MCP_SECRET` | the value in `mcp/.env` (never share it: the URL is the only lock) |
| `MCP_USER_ID` | your user id (Supabase → Authentication → Users) |
| `MCP_SUPABASE_SECRET_KEY` | a secret key named `alpha_mcp` (Supabase → Project Settings → API Keys) |

To cut ChatGPT off: delete the `alpha_mcp` key in Supabase. To change the URL: change `MCP_SECRET` in Vercel, redeploy, and update the connector.
