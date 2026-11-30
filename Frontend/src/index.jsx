import React from 'react';
import ReactDOM from 'react-dom/client';
import { createTheme, ThemeProvider } from '@mui/material';
import './index.css';
import App from './App';

const theme = createTheme({
  palette: {
    primary: {
      main: '#1967B2',
      dark: '#0E4378',
      light: '#328CDE',
      text: '#fafafa',
      title: '#b9babb',
    },
    secondary: {
      main: '#0284C7',
    }
  },
  typography: {
    "fontFamily": `"Poppins", "Roboto", "Helvetica", "Arial", sans-serif`
  }
});

const root = ReactDOM.createRoot(document.getElementById('root'));

root.render(
  <React.StrictMode>
      <ThemeProvider theme={theme}>
        <App />
      </ThemeProvider>
  </React.StrictMode>
);