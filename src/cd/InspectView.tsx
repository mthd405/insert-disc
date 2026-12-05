import { useFrame, useThree } from '@react-three/fiber'
import { useCallback, useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { RANURA } from './HeadUnit'
import { INSPECT_ANCHOR, INSPECT_TILT } from '../scene/DriverCamera'
import { ENTORNO_FUERZA, ENTORNOS } from '../scene/Lighting'
import { FOCUS_POINT } from '../scene/focus'
import { ALBUMS, useInspectAlbum, useStore } from '../state/store'
import { JewelCase } from './JewelCase'
import { Disco } from './Disco'

/** donde esta la ranura del equipo, para soltar el disco ahi */
// La ranura la exporta HeadUnit: es un punto que depende de donde este el equipo.

/**
 * El CD en la mano.
 *
 * Arrastrando se gira en los dos ejes, con tope en el cabeceo para que nunca quede de
 * canto perfecto y "desaparezca". Si lo soltás, sigue girando un poco y frena: esa inercia
 * es la diferencia entre sentir un objeto y mover un control.
 *
 * Cuando nadie lo toca hay un vaivén mínimo, como el pulso de una mano. No es decoración:
 * es lo que hace que el arcoíris del disco se mueva y se note que es difracción real.
 */

export function InspectView() {
  /*
    LA CAJA SE QUEDA MONTADA SIEMPRE, aunque no haya ningún disco elegido.

    Antes acá había un `if (!album) return null`, y eso costaba de dos maneras.
    La medible: montar la caja del CD con su disco, sus papeles y sus materiales es
    un cuadro de ciento ochenta milisegundos, y se pagaba cada vez que agarrabas un
    disco — justo el momento que el documento marca como el peor tirón.
    La otra, que no se mide pero se ve: al soltar el disco el componente se iba al
    instante, así que la animación de salida que este archivo ya tenía escrita no
    llegaba a correr nunca. El disco no se guardaba: desaparecía.

    Montada y apagada no cuesta nada —el propio useFrame de acá abajo le pone
    `visible = false` cuando termina de desvanecerse— y de paso la salida se ve.
  */
  const elegido = useInspectAlbum()
  const album = elegido ?? ALBUMS[0]
  const view = useStore((s) => s.view)
  const caseOpen = useStore((s) => s.caseOpen)
  const enRanura = useStore((s) => s.enRanura)
  const flipped = useStore((s) => s.caseFlipped)
  const setHover = useStore((s) => s.setHover)

  const gl = useThree((s) => s.gl)
  const camera = useThree((s) => s.camera)
  const toggleCase = useStore((s) => s.toggleCase)
  const stopInspect = useStore((s) => s.stopInspect)
  const load = useStore((s) => s.load)
  const setDiscoEnMano = useStore((s) => s.setDiscoEnMano)

  const group = useRef<THREE.Group>(null)
  const rot = useRef({ yaw: 0, pitch: 0 })
  const vel = useRef({ yaw: 0, pitch: 0 })
  const dragging = useRef(false)
  const last = useRef({ x: 0, y: 0 })
  const appear = useRef(0)
  /*
    El disco en la mano. Vive en un ref y no en el store porque es un gesto, no un
    estado de la aplicacion: dura lo que dura el arrastre y nadie mas necesita
    saberlo. Meterlo en el store haria que toda la escena se vuelva a evaluar en
    cada cuadro del arrastre.
  */
  const disco = useRef<{ llevando: boolean; pos: THREE.Vector3; cerca: boolean }>({
    llevando: false,
    pos: new THREE.Vector3(),
    cerca: false,
  })

  const [llevandoDisco, setLlevandoDisco] = useState(false)
  const discoRef = useRef<THREE.Group>(null)
  const destino = useRef(new THREE.Vector3()).current

  const agarrarDisco = useCallback(() => {
    disco.current.llevando = true
    /*
      En desarrollo queda a mano desde la consola. Es lo que permite probar el punto
      E2 —que el arrastre termine SIEMPRE— sin tener que llegar al disco a fuerza de
      clics: se pone la escena en el estado de "disco en la mano" y se dispara el
      evento que se quiere probar.
    */
    /*
      Sale de la caja hacia vos, no aparece en el mismo lugar. Siete centimetros
      alcanzan: lo que importa es que se vea el gesto de SACARLO, porque si el disco
      aparece exactamente donde estaba no se entiende que ahora es otra cosa.
    */
    /*
      SALE HACIA VOS, y lo bastante como para quedar siempre DELANTE de la caja.

      Antes salia siete centimetros y arrancaba exactamente en el ancla de la caja,
      asi que durante el primer tramo el disco y la caja compartian el mismo plano:
      el disco atravesaba la tapa, que es el punto G6 del documento. Doce centimetros
      lo dejan por delante de todo el estuche —que tiene un centimetro de fondo— con
      margen de sobra para la inclinacion.

      Y arranca YA adelantado, no en el ancla: si arranca en el mismo lugar, el
      primer cuadro se dibuja atravesado.

      Cinco centimetros y no doce: lo de que no atraviese la caja ya lo resuelve el
      orden de dibujo (ver Disco.tsx), asi que aca el desplazamiento solo tiene que
      contar el GESTO de sacarlo. Con doce el disco quedaba a 28 cm de la cara y
      ocupaba la pantalla entera.
    */
    disco.current.pos.copy(INSPECT_ANCHOR)
    disco.current.pos.z += 0.05
    disco.current.cerca = false
    if (discoRef.current) discoRef.current.position.copy(disco.current.pos)
    setLlevandoDisco(true)
    setDiscoEnMano(true)
  }, [setDiscoEnMano])

  const active = view === 'inspect' && !!elegido

  // al agarrar un disco nuevo, arranca derecho
  useEffect(() => {
    if (active) {
      rot.current.yaw = -0.5
      rot.current.pitch = 0.22
      vel.current.yaw = 0
      vel.current.pitch = 0
      appear.current = 0
    }
  }, [album?.id, active])

  /*
    Ganchos de prueba, solo en desarrollo.

    `__agarrarDisco` es el del punto E2. `__rotInspect` es el del F1 y hace falta por
    una razon concreta: el brillo que molesta aparece en UN angulo entre todos los
    posibles, asi que para encontrarlo hay que barrer la rotacion entera. Barrerla a
    fuerza de eventos de puntero no sirve —cada corrida arranca donde quedo la
    anterior, asi que dos medidas del mismo ajuste muestrean angulos distintos y dan
    numeros distintos; pasó, y mando a perseguir un fantasma un buen rato—. Con el
    objeto de rotacion a mano, el barrido es el mismo todas las veces.
  */
  useEffect(() => {
    if (!import.meta.env.DEV || typeof window === 'undefined') return
    const w = window as unknown as Record<string, unknown>
    w.__agarrarDisco = agarrarDisco
    w.__rotInspect = rot.current
    w.__velInspect = vel.current
  }, [agarrarDisco])

  useEffect(() => {
    if (!active) return
    const el = gl.domElement

    const puntero = new THREE.Vector2()
    const rayo = new THREE.Raycaster()
    // el plano donde se mueve el disco mientras lo llevas: el mismo en el que estaba
    const plano = new THREE.Plane()
    const golpe = new THREE.Vector3()
    const ranuraNdc = new THREE.Vector3()

    const enPlano = (e: PointerEvent, destino: THREE.Vector3) => {
      const r = el.getBoundingClientRect()
      puntero.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      rayo.setFromCamera(puntero, camera)
      if (rayo.ray.intersectPlane(plano, golpe)) destino.copy(golpe)
    }

    /*
      La cercania a la ranura se mide EN PANTALLA, no en el espacio.

      Tiene que ser asi: el disco se mueve sobre un plano a 40 cm de los ojos y la
      ranura del equipo esta a 1,30 m, asi que en el espacio nunca se tocan —hay casi
      un metro entre los dos— por mas que en la imagen esten superpuestos. Y lo que
      uno percibe es la imagen: uno lleva el disco HASTA EL EQUIPO mirando la
      pantalla. Comparar las dos proyecciones es medir lo que de verdad esta haciendo.

      El factor 0.75 en Y es porque la pantalla es mas ancha que alta: sin el, la zona
      sensible seria un ovalo achatado en vez de un circulo.
    */
    const cercaDeLaRanura = () => {
      ranuraNdc.copy(RANURA).project(camera)
      return Math.hypot(puntero.x - ranuraNdc.x, (puntero.y - ranuraNdc.y) * 0.75) < 0.17
    }

    /*
      =====================================================================
      EL ARRASTRE TERMINA SIEMPRE. Punto E2 del documento.
      =====================================================================

      El bug: a veces el disco quedaba pegado al mouse, girando como si el clic
      siguiera apretado cuando ya no lo estaba. No era aleatorio; era que el arrastre
      tenia UNA sola forma de terminar —un `pointerup` sobre la ventana— y hay varias
      formas de que ese evento no llegue nunca:

        * se suelta el clic con el puntero FUERA de la ventana,
        * se cambia de pestana o de aplicacion a mitad del gesto,
        * el navegador cancela el puntero por su cuenta (un gesto del sistema, un
          lapiz que se levanta de la tableta),
        * otro elemento se queda con la captura del puntero.

      En todos esos casos el estado quedaba encendido para siempre, y como el estado
      vive en un ref no habia re-render que lo limpiara: solo salir de la vista.

      La solucion tiene dos mitades y hacen falta las dos.

      PRIMERA: `setPointerCapture`. Con la captura puesta, TODOS los eventos de ese
      puntero van a este elemento aunque el mouse se vaya a otra ventana, asi que el
      `pointerup` de afuera si llega. Es exactamente para lo que existe.

      SEGUNDA: una sola funcion de salida, y todos los caminos pasando por ella.
      `pointerup`, `pointercancel`, `lostpointercapture`, que el puntero se vaya del
      documento, que la ventana pierda el foco y que la pestana se esconda. La
      captura resuelve el caso comun; esto resuelve el resto.

      Y hay una distincion que importa: SOLTAR no es lo mismo que CANCELAR. Si se
      suelta el disco sobre la ranura, entra y suena. Si el gesto se cancela —cambiaste
      de pestana— el disco vuelve a su lugar aunque hubiera quedado sobre la ranura,
      porque nadie solto nada. Por eso `terminar` recibe si fue una u otra.
    */
    const idPuntero = { actual: null as number | null }

    const terminar = (e: PointerEvent | null, fueSoltar: boolean) => {
      const id = idPuntero.actual
      // se anula ANTES de liberar la captura: liberarla dispara
      // `lostpointercapture`, que vuelve a entrar aca, y con el id ya en null esa
      // segunda entrada no hace nada
      idPuntero.actual = null
      if (id !== null) {
        try {
          if (el.hasPointerCapture(id)) el.releasePointerCapture(id)
        } catch {
          // el puntero ya no existe; no hay nada que liberar
        }
      }

      if (disco.current.llevando) {
        if (fueSoltar && e) {
          /*
            Se vuelve a medir ACA, con la posicion donde se solto, y no se confia en
            lo que haya quedado del ultimo movimiento. Un gesto rapido —agarrar y
            tirar de un saque— puede terminar sin que haya llegado un solo evento de
            movimiento intermedio, y entonces el disco se soltaba sobre el equipo y no
            pasaba nada.
          */
          enPlano(e, disco.current.pos)
          disco.current.cerca = cercaDeLaRanura()
          /*
            Si quedo cerca de la ranura, entra y suena; si no, vuelve solo a su lugar
            en la caja. Que vuelva solo y no se quede flotando es lo que hace que
            soltar en cualquier lado no sea un error: es simplemente no poner el disco.
          */
          if (disco.current.cerca && album) load(album.id)
        }
        disco.current.llevando = false
        disco.current.cerca = false
        setLlevandoDisco(false)
        setDiscoEnMano(false)
        setHover(null)
      }

      dragging.current = false
      el.style.cursor = ''
    }

    const down = (e: PointerEvent) => {
      /*
        La captura se pide siempre, se este girando la caja o llevando el disco: los
        dos son arrastres y los dos se pueden quedar colgados.

        El `buttons !== 0` no es paranoia: capturar un puntero que NO esta apretado no
        significa nada, y el navegador lo suelta en el acto disparando
        `lostpointercapture`, que aca es una salida. O sea que pedirla en ese caso
        corta el gesto que uno acaba de empezar. Pasa con eventos sinteticos —que es
        como se prueba esto— y tambien con un pointerdown que llega sin boton, que
        existe con lapiz y con algunos gestos de panel tactil.
      */
      if (e.buttons !== 0) {
        try {
          el.setPointerCapture(e.pointerId)
          idPuntero.actual = e.pointerId
        } catch {
          // si el navegador no la da, quedan las otras salidas
        }
      }
      if (disco.current.llevando) return
      dragging.current = true
      last.current = { x: e.clientX, y: e.clientY }
      el.style.cursor = 'grabbing'
    }
    const move = (e: PointerEvent) => {
      if (disco.current.llevando) {
        enPlano(e, disco.current.pos)
        disco.current.cerca = cercaDeLaRanura()
        el.style.cursor = disco.current.cerca ? 'copy' : 'grabbing'
        // el ultimo paso de la secuencia del documento: con el disco en la mano,
        // sobre la radio, "Drop it in"
        setHover(disco.current.cerca ? 'Drop it in' : 'Take it to the stereo')
        return
      }
      if (!dragging.current) return
      const dx = e.clientX - last.current.x
      const dy = e.clientY - last.current.y
      last.current = { x: e.clientX, y: e.clientY }
      vel.current.yaw = dx * 0.009
      vel.current.pitch = dy * 0.009
      rot.current.yaw += vel.current.yaw
      rot.current.pitch += vel.current.pitch
    }
    const up = (e: PointerEvent) => terminar(e, true)
    const cancelar = () => terminar(null, false)
    /*
      Perder la captura se trata con un cuadro de gracia, y la razon es de orden.

      La especificacion dice que al levantar el dedo se despacha primero `pointerup` y
      DESPUES se suelta la captura, asi que el camino normal ya quedo resuelto antes de
      llegar aca. Pero si algun navegador los mandara al reves, cancelar en el acto
      convertiria un gesto bien terminado en uno cancelado, y el disco no entraria a la
      ranura aunque lo hayas soltado justo encima: seria cambiar un bug molesto por uno
      peor.

      Con el `setTimeout` de cero, si el `pointerup` llega en este mismo turno el id ya
      quedo en null y esto no hace nada. Si de verdad se perdio la captura sin que
      nadie soltara nada —que es el caso que estamos arreglando— el id sigue puesto y
      el gesto se corta.
    */
    const perdioCaptura = () => {
      setTimeout(() => {
        if (idPuntero.actual !== null) cancelar()
      }, 0)
    }
    const siSeEscondio = () => {
      if (document.visibilityState === 'hidden') cancelar()
    }
    /* La rueda hacia atras lo guarda. Es el mismo gesto que alejar algo de la cara. */
    const rueda = (e: WheelEvent) => {
      if (e.deltaY > 0) stopInspect()
    }

    el.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    // sobre el elemento, que es quien tiene la captura
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', cancelar)
    el.addEventListener('lostpointercapture', perdioCaptura)
    // y las redes por si la captura no se pudo poner
    window.addEventListener('pointerup', up)
    window.addEventListener('blur', cancelar)
    document.addEventListener('pointerleave', cancelar)
    document.addEventListener('visibilitychange', siSeEscondio)
    el.addEventListener('wheel', rueda, { passive: true })

    // el plano de arrastre pasa por el disco y mira a la camara
    plano.setFromNormalAndCoplanarPoint(
      camera.getWorldDirection(new THREE.Vector3()).negate(),
      INSPECT_ANCHOR,
    )

    return () => {
      el.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', cancelar)
      el.removeEventListener('lostpointercapture', perdioCaptura)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('blur', cancelar)
      document.removeEventListener('pointerleave', cancelar)
      document.removeEventListener('visibilitychange', siSeEscondio)
      el.removeEventListener('wheel', rueda)
      /*
        Al desmontar se corta el gesto, no se lo completa: si la vista se cierra con
        el disco en la mano, el disco vuelve a la caja. Sin esto, salir de la vista a
        mitad de arrastre dejaba `llevando` encendido y al volver a entrar el disco ya
        estaba pegado al mouse sin que nadie lo hubiera agarrado.
      */
      terminar(null, false)
      el.style.cursor = ''
    }
  }, [active, gl, camera, album, load, stopInspect])

  useEffect(() => {
    if (!active) {
      setHover(null)
      return
    }
    /*
      Los textos salen del documento, punto E2, y son la secuencia completa de lo que
      hay que entender. Lo que decia antes era una lista de todo lo posible a la vez
      —girar, abrir, sacar, guardar— y eso no se lee: se saltea. Una sola accion por
      momento, la que corresponde ahora.
    */
    setHover(caseOpen ? 'Double click the disc to play' : 'Double click to open')
  }, [active, caseOpen, setHover])

  useFrame((state, dt) => {
    const g = group.current
    if (!g) return

    const k = 1 - Math.pow(0.004, dt)
    /*
      PUNTO F2: mientras llevas el disco a la radio, la CAJA se va.

      La camara se acerca al equipo —ese es el punto— y la caja se queda donde estaba,
      a siete centimetros del lente. O sea que medio cuadro pasa a ser una tapa de
      acrilico desenfocada, y el display de la radio, que es justo lo que hay que leer,
      queda detras de ella. Con la lente corta de antes molestaba; con la que hace
      falta para que el frente ocupe un tercio, tapa.

      Y ademas es lo que corresponde: sacaste el disco, lo estas llevando, la caja ya
      cumplio. Se va con el mismo fundido con el que entro, asi que no desaparece de un
      corte: se queda atras.
    */
    /*
      Se mira el estado del STORE y no el ref interno, aunque los dos digan lo mismo:
      es la señal que usa la camara para irse a la radio (ver `DriverCamera.tsx`), y si
      la caja se fuera por una señal y la camara por otra, algun dia una de las dos se
      queda sin la otra. Una sola fuente.
    */
    const llevando = useStore.getState().discoEnMano
    const quieroLaCaja = active && !llevando ? 1 : 0
    appear.current += (quieroLaCaja - appear.current) * k * 0.8

    if (!active && disco.current.llevando) {
      disco.current.llevando = false
      setLlevandoDisco(false)
      setDiscoEnMano(false)
    }

    const t = state.clock.elapsedTime
    const sway = dragging.current ? 0 : 1
    const breathYaw = Math.sin(t * 0.55) * 0.045 * sway
    const breathPitch = Math.sin(t * 0.78 + 1.1) * 0.03 * sway
    const flipTarget = flipped ? Math.PI : 0
    const a = appear.current

    /*
      Que la caja no se vea NO corta el resto del cuadro.

      Antes esto era un `return`, y mientras la caja era lo unico que se movia aca eso
      estaba bien. Ahora no: el disco en la mano se actualiza mas abajo, y con el
      `return` puesto quedaba congelado en el aire justo cuando lo estas llevando, que
      es el unico momento en que importa. Lo que se saltea es la transformacion de la
      CAJA y nada mas.
    */
    const cajaEscondida = a < 0.01
    g.visible = !cajaEscondida

    if (!cajaEscondida) {
      if (!dragging.current) {
        // inercia: sigue girando y frena solo
        rot.current.yaw += vel.current.yaw
        rot.current.pitch += vel.current.pitch
        vel.current.yaw *= Math.pow(0.02, dt)
        vel.current.pitch *= Math.pow(0.02, dt)
      }

      // tope en el cabeceo: nunca se pone de canto
      rot.current.pitch = THREE.MathUtils.clamp(rot.current.pitch, -1.0, 1.0)

      g.position.set(
        INSPECT_ANCHOR.x,
        INSPECT_ANCHOR.y - (1 - a) * 0.16,
        INSPECT_ANCHOR.z + (1 - a) * 0.08,
      )
      g.scale.setScalar(0.82 + a * 0.18)

    /*
      Le decimos al desenfoque dónde está la caja, de verdad y cada frame.
      El grupo cuelga de la raíz de la escena, así que su posición local ya es la de
      mundo. Antes el foco apuntaba a una constante y la caja, que entra desde abajo
      con animación, quedaba un par de centímetros fuera del plano enfocado: salía
      blanda ella y nítida la ciudad.
    */
      FOCUS_POINT.copy(g.position)
    }

    /*
      El disco suelto sigue al puntero, pero con retraso. El retraso no es un capricho
      de animacion: un objeto que sigue al cursor exactamente se lee como un icono
      pegado al mouse. Con un poco de atraso se lee como algo que tenes agarrado y que
      tiene peso.
    */
    const dref = discoRef.current
    if (dref && disco.current.llevando) {
      /*
        Cuando esta por entrar, el disco se va hacia la ranura y se achica: deja de
        seguir al puntero y empieza a obedecer al equipo. Es el aviso de que soltar
        ahi va a hacer algo, y es mas claro que cualquier cartel.
      */
      destino.copy(disco.current.pos)
      if (disco.current.cerca) destino.lerp(RANURA, 0.45)
      dref.position.lerp(destino, 1 - Math.pow(0.0008, dt))
      // se inclina hacia la ranura cuando esta por entrar
      const quiere = disco.current.cerca ? 1 : 0
      dref.userData.tilt = (dref.userData.tilt ?? 0) + (quiere - (dref.userData.tilt ?? 0)) * k * 0.4
      dref.rotation.set(INSPECT_TILT - dref.userData.tilt * 0.5, 0, t * 0.6)
      dref.scale.setScalar(1 - dref.userData.tilt * 0.35)
    }

    const flipNow = g.userData.flip ?? 0
    const nextFlip = flipNow + (flipTarget - flipNow) * k * 0.7
    g.userData.flip = nextFlip

    g.rotation.set(
      INSPECT_TILT + rot.current.pitch + breathPitch,
      rot.current.yaw + nextFlip + breathYaw,
      Math.sin(t * 0.41) * 0.02 * sway,
    )
  })

  useEntorno(active)

  return (
    <>
      <InspectLight on={active} />
      {/*
        El fondo. Un plano grande detras de todo: un clic ahi guarda el disco. Es la
        version espacial de "hacer clic afuera", y solo existe mientras mirás algo,
        asi que no se cruza con nada.

        PERO NO MIENTRAS LLEVAS EL DISCO, y acá estaba el bug de "se traga todo".

        Con el disco en la mano, el gesto para ponerlo es soltarlo sobre la ranura: un
        `pointerdown` en algún lado y un `pointerup` sobre el equipo. Mientras este
        plano escuchaba el `pointerdown`, ese primer medio gesto cerraba la vista — y
        al cerrarse, la limpieza del efecto cancela el arrastre y el disco vuelve a su
        caja. O sea que apretar el botón para poner el disco era exactamente la forma
        de NO ponerlo, y desde afuera se ve como que el equipo se traga el disco y no
        pasa nada.

        Lo encontró la prueba del flujo: soltaba el disco a 0,049 de la ranura —bien
        adentro del radio de 0,17 que la escena acepta— y `loadedId` quedaba vacío.
        Con el número en la mano, el "no entra" dejó de ser una impresión.

        Mientras llevas el disco, soltar lejos de la ranura ya hace lo correcto por
        otro camino: `terminar` lo devuelve a su caja. Esto no es un caso menos; es el
        mismo caso resuelto donde corresponde.
      */}
      {active && !llevandoDisco && (
        <mesh
          position={[INSPECT_ANCHOR.x, INSPECT_ANCHOR.y, INSPECT_ANCHOR.z - 0.6]}
          onPointerDown={() => stopInspect()}
        >
          <planeGeometry args={[4, 3]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}
      {/*
        El clic se FRENA en la caja.

        En react-three-fiber un clic no le llega solo al objeto de adelante: recorre
        todo lo que el rayo atraviesa, de mas cerca a mas lejos. Sin frenarlo, un
        doble clic sobre la caja le llegaba tambien al plano de fondo que esta detras,
        y el plano de fondo guarda el disco: abrir la caja la guardaba.
      */}
      <group
        ref={group}
        // blanco de la prueba del flujo. Ver prueba/flujo.ts
        userData={{ prueba: 'caja' }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <JewelCase
          album={album}
          open={caseOpen ? 1 : 0}
          quality="high"
          /*
            Punto 1.1.2: "se nota que esta vacia". La caja del disco que esta en el
            equipo se abre vacia —la bandeja pelada, el hub a la vista— hasta que lo
            vuelvas a sacar de la ranura. Con eso no hace falta ningun aviso: la caja
            vacia en la mano DICE donde quedo el disco.
          */
          showDisc={!llevandoDisco && album.id !== enRanura}
          /*
            Un solo gesto, dos significados segun el estado: cerrada, el doble clic
            la abre; abierta, saca el disco.

            Por que no dos blancos distintos: el disco esta DETRAS del acrilico de la
            tapa, asi que un clic sobre el disco pega primero en el plastico. Se
            podria filtrar por que objeto toco el rayo, pero el resultado seria que
            dos milimetros de diferencia hacen cosas distintas, y eso en la mano se
            siente a loteria. Asi, con la caja abierta cualquier doble clic sobre
            ella saca el disco, que ademas es lo unico que uno quiere hacer en ese
            momento.
          */
          /*
            G5: con la caja abierta, el doble clic sobre el DISCO lo saca y sobre
            cualquier otra parte la CIERRA. Lo que lo hace posible es que el evento
            trae la lista entera de lo que atraveso el rayo, no solo lo primero: el
            acrilico de la tapa esta delante del disco, asi que si uno mirara nada
            mas que el primer impacto, un clic sobre el disco cerraria la caja. Es
            exactamente lo que pasaba, y por eso en la ronda anterior se habia
            resuelto haciendo que los dos gestos hicieran lo mismo.
          */
          onCaseDoubleClick={caseOpen ? toggleCase : toggleCase}
          onDiscDoubleClick={caseOpen ? agarrarDisco : toggleCase}
          /*
            El cartel del cursor cambia segun QUE PARTE de la caja estas tocando, que
            es lo que pide la secuencia del documento: cerrada dice como abrirla,
            abierta dice que el disco se saca con doble clic y que la tapa la cierra.
            Sin esto el cartel era uno solo para toda la caja y habia que adivinar
            cual de las dos cosas estabas por hacer.
          */
          onHoverCase={(dentro) =>
            setHover(dentro ? (caseOpen ? 'Double click to close' : 'Double click to open') : null)
          }
          onHoverDisc={(dentro) =>
            setHover(dentro ? (caseOpen ? 'Double click to play' : 'Double click to open') : null)
          }
        />
      </group>
      {/* el disco suelto, mientras lo llevas al equipo */}
      <Disco album={album} ref={discoRef} visible={llevandoDisco} />
    </>
  )
}

/**
 * Cambiar de entorno es cambiar un puntero.
 *
 * Los dos mapas —la ciudad y el set de producto— se arman al cargar la escena
 * (ver scene/Lighting.tsx). Acá solo se elige cuál está puesto. Antes el de
 * inspección se CONSTRUIA al entrar, y construir un mapa de entorno significa
 * renderizar seis caras y filtrarlas para cada nivel de rugosidad: eso caía justo
 * en el cuadro en que la cámara arrancaba a moverse y era la mitad del tirón.
 */
function useEntorno(active: boolean) {
  const scene = useThree((s) => s.scene)
  useEffect(() => {
    const quiero = active ? ENTORNOS.estudio : ENTORNOS.ciudad
    if (quiero) {
      scene.environment = quiero
      scene.environmentIntensity = active ? ENTORNO_FUERZA.estudio : ENTORNO_FUERZA.ciudad
    }
  }, [active, scene])
}


/**
 * Luz para mirar el disco.
 *
 * El grueso lo hace el plafón del techo, que se prende solo al agarrar un disco: es la
 * luz que usarías de verdad. Acá quedan solamente dos apoyos muy bajos y con excusa
 * física: el naranja del farol de la esquina entrando por la ventanilla, y un punto
 * chiquito que es el que hace brillar el plástico al girarlo. Sin un specular duro una
 * caja de CD parece de cartón, pero si se suben, el disco deja de verse "a la luz de la
 * lamparita" y pasa a verse de estudio, que es justo lo que no queremos.
 */
function InspectLight({ on }: { on: boolean }) {
  const key = useRef<THREE.PointLight>(null)
  const fill = useRef<THREE.PointLight>(null)
  const spec = useRef<THREE.PointLight>(null)

  useFrame((_, dt) => {
    const k = 1 - Math.pow(0.02, dt)
    const t = on ? 1 : 0
    /*
      Las tres bajan.

      En cierto angulo el reflejo explotaba y la caja entera se ponia blanca (ver
      capturas/B0-bug-cd-encandila.png). El problema no era una sola fuente sino la
      suma: tres luces puntuales a menos de medio metro de un acrilico con rugosidad
      0.07 dan un lobulo especular estrechisimo y brutal, y basta que el angulo
      coincida para que sature. La de brillo, que era la peor, baja a un tercio.

      El criterio del informe es claro y es el correcto: el CD nunca puede ser lo mas
      brillante del cuadro. La luz que lo dibuja tiene que CORTAR sobre la caja, no
      taparla.
    */
    if (key.current) key.current.intensity += (t * 0.12 - key.current.intensity) * k
    if (fill.current) fill.current.intensity += (t * 0.05 - fill.current.intensity) * k
    if (spec.current) spec.current.intensity += (t * 0.055 - spec.current.intensity) * k
  })

  return (
    <group>
      <pointLight
        ref={key}
        position={[-0.63, 0.92, 0.80]}
        color="#ffb877"
        intensity={0}
        distance={0.9}
        decay={2}
      />
      <pointLight
        ref={fill}
        position={[-0.14, 0.66, 0.44]}
        color="#7fa6d8"
        intensity={0}
        distance={0.9}
        decay={2}
      />
      <pointLight
        ref={spec}
        position={[-0.30, 0.95, 0.95]}
        color="#ffffff"
        intensity={0}
        distance={0.55}
        decay={2}
      />
    </group>
  )
}
