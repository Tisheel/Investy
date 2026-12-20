import { useEffect, useState } from 'react';
import Landing from './pages/Landing';
import Survey from './pages/Survey';
import Roadmap from './pages/Roadmap';
import Lab from './pages/Lab';

/**
 * Tiny hash router: #/ landing, #/survey, #/plan, #/lab (developer view).
 * Hashes without a leading slash (#how, #why) are in-page anchors on the landing page.
 * Old demo links (/?sample=userB) still open the lab.
 */
function currentRoute() {
  const h = window.location.hash;
  if (h.startsWith('#/')) return h.slice(1).split('?')[0];
  if (!h && new URLSearchParams(window.location.search).has('sample')) return '/lab';
  return '/';
}

export default function App() {
  const [route, setRoute] = useState(currentRoute());
  useEffect(() => {
    const onHash = () => setRoute(currentRoute());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    const titles = { '/': 'INVESTY: Wealth planning', '/survey': 'INVESTY: Tell us about you', '/plan': 'INVESTY: Your roadmap', '/lab': 'INVESTY: Engine lab' };
    document.title = titles[route] || titles['/'];
  }, [route]);

  if (route === '/survey') return <Survey />;
  if (route === '/plan') return <Roadmap />;
  if (route === '/lab') return <Lab />;
  return <Landing />;
}
