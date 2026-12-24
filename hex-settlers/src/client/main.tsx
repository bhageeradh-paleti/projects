import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createTheme, MantineProvider, type CSSVariablesResolver, type MantineColorsTuple } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import '@mantine/core/styles.css';
import '@mantine/notifications/styles.css';
import './styles.css';
import { App } from './App';
import { ArtDefs } from './svg';

// Mantine takes text, borders and surfaces from `dark` and buttons from the primary colour.
// Point both at the scheme in styles.css, so dialogs and inputs follow it too.
const dusk: MantineColorsTuple = [
  'var(--ink)', 'var(--ink)', 'var(--muted)', 'var(--muted)', 'var(--line)',
  'var(--hover)', 'var(--raised)', 'var(--panel)', 'var(--bg)', 'var(--bg)',
];
const lamp: MantineColorsTuple = ['#fff6e0', '#ffecc2', '#ffe09b', '#fcd271', '#f9c451', '#f6b73c', '#f6b73c', '#e2a127', '#b98015', '#8d5f0a'];

const theme = createTheme({
  colors: { dark: dusk, lamp },
  primaryColor: 'lamp',
  primaryShade: 6,
  autoContrast: true,
  black: '#271a02',
  fontFamily: 'Bricolage, system-ui, sans-serif',
  headings: { fontFamily: 'Bricolage, system-ui, sans-serif', fontWeight: '750' },
  defaultRadius: 'md',
  respectReducedMotion: true,
});

// secondary buttons: raised surface, lamp-yellow text
const variables: CSSVariablesResolver = () => ({
  variables: {},
  light: {},
  dark: { '--mantine-color-lamp-light': 'var(--raised)', '--mantine-color-lamp-light-hover': 'var(--hover)', '--mantine-color-lamp-light-color': 'var(--accent)' },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MantineProvider theme={theme} cssVariablesResolver={variables} forceColorScheme="dark">
      <ArtDefs />
      <Notifications position="top-center" limit={4} />
      <App />
    </MantineProvider>
  </StrictMode>,
);
