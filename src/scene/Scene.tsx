import { Interior } from './Interior'
import { City } from './City'
import { DriverCamera } from './DriverCamera'
import { Effects } from './Effects'
import { Gauges } from './Gauges'
import { Glass } from './Glass'
import { Lighting } from './Lighting'
import { PassingTraffic } from './PassingTraffic'
import { Medidor } from './Medidor'
import { Precalentar } from './Precalentar'
import { useStore } from '../state/store'
import { bajarArte, precargarArte, subirUnaDeFondo } from '../data/arte'
import { useFrame } from '@react-three/fiber'
import { RainFall } from './RainFall'
import { GloveBox } from '../cd/GloveBox'
import { VisorHolder } from '../cd/VisorHolder'
import { HeadUnit } from '../cd/HeadUnit'
import { Console } from '../cd/Console'
import { InspectView } from '../cd/InspectView'
import { Prueba } from '../prueba/Prueba'
import { PRUEBA_FLUJO } from '../prueba/flujo'

export function Scene() {
  /*
    El arte de los discos se pide ACA, en el primer render, y no en un efecto.

    Tiene que arrancar al mismo tiempo que el modelo del auto para que la pantalla de
    carga lo cuente: el progreso sale del gestor de carga de three, que empieza a
    contar con el primer pedido. Pedido despues, la barra llegaria al final y la
    escena seguiria bajando imagenes en silencio.

    Es idempotente, asi que el doble montaje de React en desarrollo no lo duplica.

    DOC 12, H: esto ahora solo ARMA las texturas; la descarga arranca cuando la escena
    esta lista (ver SubirArteDeFondo y data/arte.ts).
  */
  precargarArte()

  return (
    <>
      <SubirArteDeFondo />
      <DriverCamera />
      <Lighting />

      {/* afuera */}
      <City />
      <PassingTraffic />
      <RainFall />

      {/* el auto */}
      <Interior />
      <Glass />
      <Gauges />
      {/*
        Los puntitos rojos del tablero (DashDetails, cuatro testigos y uno que titilaba)
        se fueron: Santi los veia flotando sueltos, "estan de mas". La hoja pegada al
        parabrisas ya se habia ido en el doc 12, F.
      */}

      {/*
        La guantera y la visera quedan afuera: el modelo del Jaguar no tiene hueco de
        guantera ni visera, y fabricarlos a ojo sobre geometria maciza se veia peor que
        no tenerlos. La coleccion entera vive ahora en la consola, que es donde de
        verdad la llevabas.
      */}
      <HeadUnit />
      <Console />
      <InspectView />

      {/*
        Cuando el precalentado termina, la escena esta lista: ahi se levanta el logo.
        Es el punto I2 del documento — mientras se ve el logo se carga TODO, incluidos
        los estados del bloque F.
      */}
      <Precalentar
        onListo={(paso, total) => {
          useStore.getState().setProgreso(paso / total)
          if (paso === total) useStore.getState().start()
        }}
      />
      {/* mide cuanto tarda cada cuadro; se lee con __cuadros en la consola */}
      <Medidor />
      {/* la prueba del flujo completo, solo con ?prueba=flujo. Ver prueba/flujo.ts */}
      {PRUEBA_FLUJO && <Prueba />}
      <Effects />
    </>
  )
}

/**
 * El arte de los discos, en segundo plano (doc 12, H). Con la escena lista arranca la
 * descarga, y de ahi en mas sube a la placa una imagen por cuadro, a medida que llegan.
 * Asi la primera vez que abris el apoyabrazos las tapas ya estan arriba, sin el cuadro
 * de cientos de milisegundos de subirlas todas juntas.
 */
function SubirArteDeFondo() {
  useFrame(({ gl }) => {
    if (!useStore.getState().started) return
    bajarArte()
    subirUnaDeFondo(gl)
  })
  return null
}
