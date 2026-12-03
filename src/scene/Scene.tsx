import { CarInterior } from './CarInterior'
import { City } from './City'
import { DriverCamera } from './DriverCamera'
import { Effects } from './Effects'
import { Glass } from './Glass'
import { Lighting } from './Lighting'
import { PassingTraffic } from './PassingTraffic'
import { RainFall } from './RainFall'
import { GloveBox } from '../cd/GloveBox'
import { VisorHolder } from '../cd/VisorHolder'
import { HeadUnit } from '../cd/HeadUnit'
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
      <CarInterior />
      <Glass />

      {/* lo que se toca */}
      <GloveBox />
      <VisorHolder />
      <HeadUnit />
      <InspectView />

      <Effects />
    </>
  )
}
