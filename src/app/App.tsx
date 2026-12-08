import { BrowserRouter, Route, Routes } from 'react-router';
import { HomePlaceholder } from './HomePlaceholder';
import { NotFound } from './NotFound';

/** Router basename follows Vite's base path so GitHub Pages deep links work. */
const basename = import.meta.env.BASE_URL.replace(/\/$/, '');

export function App() {
  return (
    <BrowserRouter basename={basename}>
      <Routes>
        <Route path="/" element={<HomePlaceholder />} />
        {/* Remaining routes from Section 3 are added in Prompt 3 (app shell). */}
        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  );
}
