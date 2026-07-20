import { FormEvent, useState } from 'react';
import { Box, Button, Stack, TextField, Typography } from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { ApiError, api } from '../../api/client.js';
import { AutoDismissAlert } from '../../AutoDismissAlert.js';

const bookPaper = '#FFF8F4';
const bookRose = '#A96B78';
const playerText = '#FFF8F4';

function getUnlockErrorMessage(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code === 'RATE_LIMIT_EXCEEDED') return 'Troppi tentativi. Riprova tra qualche minuto.';
    if (error.code === 'INVALID_PIN') return 'Il PIN non è corretto.';
    return 'Non riesco a verificare il PIN in questo momento.';
  }
  return 'Connessione al server non disponibile. Verifica che l’API sia attiva.';
}

export function UnlockPage() {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      await api('/viewer/unlock', { method: 'POST', body: JSON.stringify({ storySlug: 'capitolo-30', pin }) });
      navigate('/story/capitolo-30');
    } catch (err) {
      setError(getUnlockErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box
      data-qa="viewer-unlock-screen"
      sx={{
        position: 'fixed',
        inset: 0,
        minHeight: '100dvh',
        display: 'grid',
        placeItems: 'center',
        p: { xs: 'calc(24px + env(safe-area-inset-top, 0px)) 24px calc(24px + env(safe-area-inset-bottom, 0px))', md: 3 },
        overflow: 'hidden',
        color: playerText,
        background: 'radial-gradient(circle at 50% 12%, #563743, #171315 65%)'
      }}
    >
      <Box sx={{ position: 'absolute', inset: 18, border: '1px solid rgba(255,248,244,.17)', pointerEvents: 'none' }} />
      <Box
        component="form"
        onSubmit={submit}
        data-qa="viewer-unlock"
        sx={{ position: 'relative', width: 'min(100%, 440px)', textAlign: 'center' }}
      >
        <Stack spacing={3.5} alignItems="center">
          <Box>
            <Typography sx={{ color: '#E1B4A2', letterSpacing: '.25em', fontSize: '.75rem', fontWeight: 700 }}>PER TE</Typography>
            <Typography
              component="h1"
              sx={{
                mt: 2,
                fontFamily: 'Cormorant Garamond, serif',
                fontSize: { xs: '4.2rem', md: '5.6rem' },
                lineHeight: .78,
                fontWeight: 600
              }}
            >
              Capitolo 30
            </Typography>
            <Typography sx={{ mt: 2.5, maxWidth: 360, mx: 'auto', color: 'rgba(255,248,244,.78)', fontSize: { xs: '1.02rem', md: '1.15rem' }, lineHeight: 1.65 }}>
              Una storia da guardare, un ricordo da tenere.
            </Typography>
          </Box>

          <Box sx={{ width: 40, height: 1, background: 'rgba(225,180,162,.55)' }} />

          {error && (
            <AutoDismissAlert severity="error" messageKey={error} onDismiss={() => setError('')}>
              {error}
            </AutoDismissAlert>
          )}

          <TextField
            value={pin}
            onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 12))}
            slotProps={{ htmlInput: { inputMode: 'numeric', pattern: '[0-9]*', maxLength: 12, 'aria-label': 'PIN di accesso', 'data-qa': 'unlock-pin' } }}
            autoComplete="one-time-code"
            type="password"
            label="Il tuo PIN"
            fullWidth
            required
            sx={{
              '& .MuiOutlinedInput-root': {
                color: playerText,
                background: 'rgba(255,248,244,.06)',
                '& fieldset': { borderColor: 'rgba(255,248,244,.28)' },
                '&:hover fieldset': { borderColor: 'rgba(255,248,244,.48)' },
                '&.Mui-focused fieldset': { borderColor: bookRose }
              },
              '& .MuiInputLabel-root': { color: 'rgba(255,248,244,.65)' },
              '& .MuiInputLabel-root.Mui-focused': { color: '#E1B4A2' }
            }}
          />

          <Button
            data-qa="unlock-submit"
            type="submit"
            variant="contained"
            size="large"
            fullWidth
            disabled={loading}
            sx={{ py: 1.25, color: bookPaper, background: bookRose, '&:hover': { background: '#8F5665' }, '&.Mui-disabled': { color: 'rgba(255,248,244,.5)', background: 'rgba(169,107,120,.45)' } }}
          >
            {loading ? 'Apro il capitolo…' : 'Inizia il viaggio'}
          </Button>
        </Stack>
      </Box>
    </Box>
  );
}
