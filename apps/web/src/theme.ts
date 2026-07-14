import { createTheme } from '@mui/material/styles';

export const theme = createTheme({
  palette: {
    mode: 'dark',
    background: { default: '#171315', paper: '#241C20' },
    primary: { main: '#B77A86', contrastText: '#171315' },
    secondary: { main: '#D3C2B6' },
    text: { primary: '#F5ECEF', secondary: '#CDBFC4' }
  },
  typography: { fontFamily: '"IBM Plex Sans", sans-serif', h1: { fontFamily: '"Cormorant Garamond", serif', fontWeight: 600 }, h2: { fontFamily: '"Cormorant Garamond", serif', fontWeight: 600 } },
  shape: { borderRadius: 16 },
  components: { MuiButton: { styleOverrides: { root: { textTransform: 'none', fontWeight: 700 } } }, MuiPaper: { styleOverrides: { root: { backgroundImage: 'none' } } } }
});
