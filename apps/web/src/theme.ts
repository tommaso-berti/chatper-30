import { createTheme } from '@mui/material/styles';

export const theme = createTheme({
  palette: {
    mode: 'light',
    background: { default: '#F7F1EE', paper: '#FFF8F4' },
    primary: { main: '#A96B78', contrastText: '#FFF8F4' },
    secondary: { main: '#C7A992' },
    text: { primary: '#2B1F24', secondary: '#6E5A62' }
  },
  typography: { fontFamily: '"IBM Plex Sans", sans-serif', h1: { fontFamily: '"Cormorant Garamond", serif', fontWeight: 600 }, h2: { fontFamily: '"Cormorant Garamond", serif', fontWeight: 600 } },
  shape: { borderRadius: 16 },
  components: { MuiButton: { styleOverrides: { root: { textTransform: 'none', fontWeight: 700 } } }, MuiPaper: { styleOverrides: { root: { backgroundImage: 'none' } } } }
});
