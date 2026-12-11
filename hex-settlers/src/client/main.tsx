import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createTheme, MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import '@mantine/core/styles.css';
import '@mantine/notifications/styles.css';
import './styles.css';
import { App } from './App';

const theme = createTheme({
  primaryColor: 'teal',
  fontFamily: '"Nunito", system-ui, sans-serif',
  headings: { fontFamily: '"Fredoka", "Nunito", system-ui, sans-serif' },
  defaultRadius: 'md',
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MantineProvider theme={theme}>
      <Notifications position="top-center" limit={4} />
      <App />
    </MantineProvider>
  </StrictMode>,
);
