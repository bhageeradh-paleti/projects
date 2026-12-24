import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Origins, Server } from 'boardgame.io/server';
import serve from 'koa-static';
import { HexSettlers } from '../src/game/game';

// Same-origin in production; Vite's dev server (localhost:5173) talks to us cross-origin.
const origins = [Origins.LOCALHOST_IN_DEVELOPMENT, process.env.RENDER_EXTERNAL_URL, process.env.PUBLIC_URL]
  .filter((o): o is string | RegExp => !!o);

// shortcut: matches live in memory and are lost on restart or when the free host sleeps;
// pass a Postgres storage adapter as `db` here if games need to survive that.
const server = Server({ games: [HexSettlers], origins });

const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
server.app.use(serve(dist));

const port = Number(process.env.PORT ?? 8000);
server.run(port, () => console.log(`Hex Settlers server on http://localhost:${port}`));
