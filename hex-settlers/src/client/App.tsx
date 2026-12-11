import { useEffect, useState } from 'react';
import { Editor } from './Editor';
import { GameRoute } from './GameRoute';
import { Home } from './Home';

const route = () => location.hash.replace(/^#/, '') || '/';

export function App() {
  const [path, setPath] = useState(route);
  useEffect(() => {
    const on = () => setPath(route());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const game = path.match(/^\/game\/([\w-]+)(?:\/seat\/(\d+)\/([\w-]+))?/);
  if (game) {
    const rejoin = game[2] ? { playerID: game[2], credentials: game[3] } : undefined;
    return <GameRoute key={game[1]} matchID={game[1]} rejoin={rejoin} />;
  }
  if (path === '/editor') return <Editor />;
  return <Home />;
}
