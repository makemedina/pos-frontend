import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import './palomita.css';
import { iniciarTema } from './tema';
import { cargarZonaHorariaGuardada } from './zonaHoraria';
import { iniciarCierreDeCalendario } from './calendarioSeCierra';

iniciarTema();
// Al elegir un dia en cualquier calendario, que se cierre solo.
iniciarCierreDeCalendario();
// Zona de la sucursal guardada en la ultima sesion (sirve sin internet).
cargarZonaHorariaGuardada();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
