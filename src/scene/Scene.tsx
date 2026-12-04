import { Interior } from './Interior'
import { City } from './City'
import { DriverCamera } from './DriverCamera'
import { Effects } from './Effects'
import { Gauges } from './Gauges'
import { Glass } from './Glass'
import { Lighting } from './Lighting'
import { PassingTraffic } from './PassingTraffic'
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

      {/*
        Guantera, visera y equipo siguen con las cotas del auto proxy y en el Jaguar
        quedan flotando en el aire. Se reubican en la fase 5; hasta entonces no se
        dibujan, porque una pieza mal puesta ensucia toda comparacion contra la
        referencia.
      */}
      <Console />
      <InspectView />

      <Effects />
    </>
  )
}
