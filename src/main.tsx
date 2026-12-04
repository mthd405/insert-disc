import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { cargarAlbumsReales } from './data/albums'
import './styles.css'

/**
 * Los discos de verdad se leen ANTES del primer render.
 *
 * Por que antes y no adentro de un efecto: la fila del apoyabrazos, los lomos, el
 * display de la radio y los creditos leen la lista de discos como un dato que ya
 * esta. Cargandola despues habria un instante —uno o dos cuadros, pero tambien todo
 * el precalentado, que son segundos— en que la escena se arma con los discos
 * inventados y despues los cambia. Eso no es un parpadeo: es precalentar los
 * materiales equivocados, que es justo el tiron que venimos sacando.
 *
 * Y la espera no se nota, porque pasa detras del logo de carga: es un archivo de
 * texto de unos cuarenta kilobytes contra un modelo de varios megas.
 *
 * Si falla, `cargarAlbumsReales` devuelve false sin tirar y la escena abre con los
 * discos inventados. Que el proyecto no abra porque no pudo leer un JSON opcional
 * seria peor que mostrar discos de mentira.
 */
cargarAlbumsReales().finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
})
