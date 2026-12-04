import { Interior } from './Interior'
import { City } from './City'
import { DriverCamera } from './DriverCamera'
import { Effects } from './Effects'
import { DashDetails, HojaEnElVidrio } from './DashDetails'
import { Gauges } from './Gauges'
import { Glass } from './Glass'
import { Lighting } from './Lighting'
import { PassingTraffic } from './PassingTraffic'
import { Medidor } from './Medidor'
import { Precalentar } from './Precalentar'
import { useStore } from '../state/store'
import { RainFall } from './RainFall'
import { GloveBox } from '../cd/GloveBox'
import { VisorHolder } from '../cd/VisorHolder'
import { HeadUnit } from '../cd/HeadUnit'
import { Console } from '../cd/Console'
import { InspectView } from '../cd/InspectView'

export function Scene() {
  return (
    <>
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
      <DashDetails />
      <HojaEnElVidrio />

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
      <Effects />
    </>
  )
}
