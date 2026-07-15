import { FormEvent, useState } from 'react';
import { Box, Button, Paper, Stack, TextField, Typography } from '@mui/material';
import FavoriteRoundedIcon from '@mui/icons-material/FavoriteRounded';
import { useNavigate } from 'react-router-dom';
import { ApiError, api } from '../../api/client.js';
import { AutoDismissAlert } from '../../AutoDismissAlert.js';

function getUnlockErrorMessage(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code === 'RATE_LIMIT_EXCEEDED') return 'Troppi tentativi. Riprova tra qualche minuto.';
    if (error.code === 'INVALID_PIN') return 'Il PIN non è corretto.';
    return 'Non riesco a verificare il PIN in questo momento.';
  }
  return 'Connessione al server non disponibile. Verifica che l’API sia attiva.';
}

export function UnlockPage() {
  const [pin, setPin] = useState(''); const [error, setError] = useState(''); const [loading, setLoading] = useState(false); const navigate = useNavigate();
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      await api('/viewer/unlock', { method: 'POST', body: JSON.stringify({ storySlug: 'capitolo-30', pin }) });
      navigate('/story/capitolo-30');
    } catch (error) {
      setError(getUnlockErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };
  return <Box sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center', p: 3, background: 'radial-gradient(circle at 50% 20%, #3b2530, #171315 60%)' }}><Paper component="form" onSubmit={submit} data-qa="viewer-unlock" sx={{ width: 'min(100%, 440px)', p: { xs: 3, md: 5 }, textAlign: 'center' }}><Stack spacing={3} alignItems="center"><FavoriteRoundedIcon color="primary" sx={{ fontSize: 42 }} /><Box><Typography variant="h1" sx={{ fontSize: '3.75rem', lineHeight: .9 }}>Capitolo 30</Typography><Typography color="text.secondary" sx={{ mt: 2 }}>Una storia da guardare, un ricordo da tenere.</Typography></Box>{error && <AutoDismissAlert severity="error" messageKey={error} onDismiss={() => setError('')}>{error}</AutoDismissAlert>}<TextField value={pin} onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 12))} inputProps={{ inputMode: 'numeric', pattern: '[0-9]*', maxLength: 12, 'aria-label': 'PIN di accesso' }} autoComplete="one-time-code" type="password" label="Il tuo PIN" fullWidth required /><Button data-qa="unlock-submit" type="submit" variant="contained" size="large" fullWidth disabled={loading}>{loading ? 'Apro il capitolo…' : 'Inizia il viaggio'}</Button></Stack></Paper></Box>;
}
