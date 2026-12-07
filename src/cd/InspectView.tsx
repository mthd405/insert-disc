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
import { gestoUsado, sentidoZoom, usarGesto } from '../ui/rueda'

/** a que distancia de los ojos se lleva el disco: cerca, pero entero en cuadro */
/*
  40 cm y no 30: con el 35 mm, a 30 cm el CD ocupaba el 58 % del alto del cuadro y el
  recorte no lo dejaba ir a la mano —quedaba en el medio, tapando el display—. A 40 cm
  ocupa el 44 %, descansa abajo a la derecha y la radio, a 60 cm, sigue detras.
*/
const DISTANCIA_MANO = 0.4
/** el radio del CD, para el recorte al cuadro */
const RADIO_DISCO = 0.06
/** la esfera del disco queda adentro del 80 % central del cuadro: 10 % de margen por lado */
const MARGEN_CUADRO = 0.8
/** el disco descansando en la mano: abajo a la derecha */
const DESCANSO = new THREE.Vector2(0.5, -0.36)
/** cuanto tarda la ranura en tomar el disco una vez atrapado */
const ATRAPE_MS = 170
/** cuanto hay que dejarlo en la boca para que la ranura lo atrape sola */
const BOCA_S = 0.35

/** donde empieza el disco de la ranura respecto de la boca: ver DiscoRanura */
const BOCA_AFUERA = new THREE.Vector3(0, 0, 0.065)

const ranuraNdcFrame = new THREE.Vector3()
const tmpMano = {
  r3: new THREE.Vector3(),
  n: new THREE.Vector2(),
  r: new THREE.Vector2(),
  p: new THREE.Vector3(),
  l: new THREE.Vector3(),
  e: new THREE.Euler(),
  q: new THREE.Quaternion(),
  eAcostado: new THREE.Euler(),
  qAcostado: new THREE.Quaternion(),
}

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
  /*
    SIN ELEGIDO, EL ULTIMO, NO EL PRIMERO DE LA LISTA (Santi: "cuando cambio un disco
    por otro aparece el disco de Pink Floyd").

    Al meter el disco en la radio, `load` borra `inspectId` en el mismo instante, pero
    el disco de la mano y la caja se apagan uno o dos cuadros despues (los apaga el
    useFrame de abajo, y la caja se desvanece). Con `?? ALBUMS[0]` esos cuadros
    dibujaban The Dark Side of the Moon, el primero de la lista: un disco de Pink Floyd
    entrando a la ranura en lugar del que llevabas. El que se va tiene que seguir siendo
    el mismo hasta desaparecer.
  */
  const ultimo = useRef(elegido)
  if (elegido) ultimo.current = elegido
  const album = elegido ?? ultimo.current ?? ALBUMS[0]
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
  const disco = useRef<{
    llevando: boolean
    /** el puntero, en coordenadas normalizadas: el disco va ahi */
    ndc: THREE.Vector2
    cerca: boolean
    /** quieto en la mano, abajo a la derecha, hasta que el puntero se vuelva a mover */
    enMano: boolean
    /** donde se solto lejos, en pixeles: moverse de ahi lo vuelve a levantar */
    soltadoEn: { x: number; y: number } | null
    /** cuanto lleva quieto en la boca de la ranura; pasado ATRAPA, entra solo */
    enBoca: number
    /** el momento en que la ranura lo atrapo, o null */
    atrapado: number | null
    /** cuanto se inclina hacia la ranura, de 0 a 1 */
    tilt?: number
    /** donde esta respecto de la CAMARA; null hasta el primer cuadro */
    local: THREE.Vector3 | null
    /** su velocidad en el espacio de la camara: la inercia de la mano (doc 08, D1) */
    vel: THREE.Vector3
  }>({
    llevando: false,
    ndc: new THREE.Vector2(),
    cerca: false,
    enMano: true,
    soltadoEn: null,
    enBoca: 0,
    atrapado: null,
    local: null,
    vel: new THREE.Vector3(),
  })

  const [llevandoDisco, setLlevandoDisco] = useState(false)
  /** el atrape vive en el efecto de los eventos; el cuadro lo llama por aca */
  const atraparRef = useRef<() => void>(() => {})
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
    disco.current.cerca = false
    disco.current.enMano = true
    disco.current.soltadoEn = null
    disco.current.enBoca = 0
    disco.current.atrapado = null
    disco.current.local = null
    disco.current.vel.set(0, 0, 0)
    if (discoRef.current) {
      discoRef.current.position.copy(INSPECT_ANCHOR)
      discoRef.current.position.z += 0.05
    }
    setLlevandoDisco(true)
    setDiscoEnMano(true)
  }, [setDiscoEnMano])

  /** el disco deja de estar en la mano, de cualquier forma: entro, se guardo, se cerro la vista */
  const soltarDelTodo = useCallback(() => {
    if (!disco.current.llevando) return
    disco.current.llevando = false
    disco.current.cerca = false
    disco.current.atrapado = null
    setLlevandoDisco(false)
    setDiscoEnMano(false)
    setHover(null)
  }, [setDiscoEnMano, setHover])

  const active = view === 'inspect' && !!elegido

  // blanco de la prueba del flujo: el disco en la mano. Ver prueba/flujo.ts
  useEffect(() => {
    if (discoRef.current) discoRef.current.userData.prueba = 'disco-mano'
  })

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

    const puntero = disco.current.ndc
    const ranuraNdc = new THREE.Vector3()

    /*
      RONDA 19 (doc 08, B1): EL DISCO VIVE EN COORDENADAS DE LA CAMARA.

      Antes se movia sobre un plano que pasaba por el ancla de la caja, fijado al
      entrar a la vista. Con el disco en la mano la camara se va a la radio —39 cm mas
      adelante— y ese plano quedaba DETRAS de ella: medido, el disco estaba entre 5 y
      56 cm a espaldas de la camara. No se veia. La prueba no lo notaba porque mide la
      cercania a la ranura con el puntero, no con el disco.

      Ahora aca solo se guarda el puntero; el cuadro pone el disco delante de la
      camara, a una distancia fija, y lo recorta al cuadro visible (ver useFrame).
    */
    const leerPuntero = (e: PointerEvent) => {
      const r = el.getBoundingClientRect()
      puntero.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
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

      if (disco.current.llevando && disco.current.atrapado === null) {
        if (fueSoltar && e) {
          /*
            Se vuelve a medir ACA, con la posicion donde se solto, y no se confia en
            lo que haya quedado del ultimo movimiento. Un gesto rapido puede terminar
            sin un solo evento de movimiento intermedio.
          */
          leerPuntero(e)
          disco.current.cerca = cercaDeLaRanura()
        }
        if (fueSoltar && e && disco.current.cerca) {
          atrapar()
        } else {
          /*
            RONDA 19 (doc 08, B4): SOLTARLO LEJOS LO DEVUELVE A LA MANO.

            Antes volvia a la caja y la camara se iba de la radio: soltar sin punteria
            era perder el gesto entero. Ahora el disco vuelve a la mano —abajo a la
            derecha, quieto— y sigue ahi hasta que muevas el mouse. Lo mismo si el
            gesto se corta (soltaste afuera de la ventana, cambiaste de pestaña): no
            se cae ni desaparece, y NUNCA entra si nadie lo solto. Guardarlo es otro
            gesto: la rueda hacia atras o Escape.
          */
          disco.current.enMano = true
          disco.current.cerca = false
          disco.current.enBoca = 0
          disco.current.soltadoEn = e ? { x: e.clientX, y: e.clientY } : null
          setHover('Take it to the stereo')
        }
      }

      dragging.current = false
      el.style.cursor = ''
    }

    /*
      LA RANURA LO ATRAPA (doc 08, B4). Desde ese momento el disco ya no es tuyo: se
      alinea con la boca, se acuesta y entra. El `load` va un poco despues, cuando el
      disco ya esta en la boca, y ahi lo toma la ranura del equipo (DiscoRanura en
      HeadUnit.tsx), que es la que lo desliza adentro tapado por el frente.
    */
    atraparRef.current = () => atrapar()
    const atrapar = () => {
      if (disco.current.atrapado !== null || !album) return
      disco.current.atrapado = performance.now()
      setHover(null)
      const id = album.id
      setTimeout(() => {
        if (disco.current.atrapado !== null) load(id)
      }, ATRAPE_MS)
    }

    /** guardar el disco: vuelve a su caja y se termina la vista */
    const guardar = () => {
      if (disco.current.atrapado !== null) return
      soltarDelTodo()
      stopInspect()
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
        if (disco.current.atrapado !== null) return
        leerPuntero(e)
        // quieto en la mano hasta que el puntero se aleje de donde lo soltaste
        const se = disco.current.soltadoEn
        if (disco.current.enMano && (!se || Math.hypot(e.clientX - se.x, e.clientY - se.y) > 24)) {
          disco.current.enMano = false
          disco.current.soltadoEn = null
        }
        if (disco.current.enMano) return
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
    /*
      La rueda hacia atras lo guarda. Es el mismo gesto que alejar algo de la cara, y
      gasta el gesto entero (ver ui/rueda.ts): el resto de la rafaga no te aleja
      ademas del apoyabrazos.
    */
    const rueda = (e: WheelEvent) => {
      if (sentidoZoom(e) === -1 && !gestoUsado()) {
        usarGesto()
        guardar()
      }
    }
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') guardar()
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
    window.addEventListener('keydown', tecla)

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
      window.removeEventListener('keydown', tecla)
      /*
        Al desmontar se corta el gesto, no se lo completa: si la vista se cierra con
        el disco en la mano, el disco vuelve a la caja. Sin esto, salir de la vista a
        mitad de arrastre dejaba `llevando` encendido y al volver a entrar el disco ya
        estaba pegado al mouse sin que nadie lo hubiera agarrado.
      */
      terminar(null, false)
      soltarDelTodo()
      el.style.cursor = ''
    }
  }, [active, gl, camera, album, load, stopInspect, soltarDelTodo])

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
    setHover(caseOpen ? 'Click to take the disc' : 'Double click to open')
  }, [active, caseOpen, setHover])

  /*
    ===========================================================================
    EL DISCO EN LA MANO, CUADRO A CUADRO (doc 08, B1 y B4)
    ===========================================================================

    Se ubica delante de la camara a DISTANCIA_MANO, en el punto de la pantalla que
    corresponde: el puntero, o el lugar de descanso en la mano. Y despues se lo
    RECORTA AL CUADRO: su esfera envolvente tiene que quedar adentro con un 10 % de
    margen. Si el puntero lo llevaria afuera —o si la ventana es angosta—, se corre
    hacia adentro. Nunca sale de la pantalla.

    Atrapado por la ranura deja de obedecer al puntero: va a la boca, se acuesta y
    se achica a su tamaño real a esa distancia, y ahi lo toma el equipo.
  */
  const moverDiscoEnMano = useCallback(
    (dref: THREE.Group, cam: THREE.PerspectiveCamera, dt: number, t: number) => {
      const d = disco.current
      const v = tmpMano
      const tanY = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)
      const aspecto = cam.aspect

      if (d.atrapado !== null) {
        // a la boca de la ranura, rapido y sin rebote: es el mecanismo el que tira
        const a = 1 - Math.pow(0.00002, dt)
        /*
          Exactamente donde ARRANCA el disco de la ranura (DiscoRanura, con `fuera` en
          1): 6,5 cm afuera de la boca, acostado. Asi el cambio de un disco al otro no
          se ve: este se apaga en el mismo lugar y con la misma pose en que aquel
          aparece.
        */
        v.p.copy(RANURA).add(BOCA_AFUERA)
        dref.position.lerp(v.p, a)
        /*
          Acostado CON LA ESTAMPA PARA ARRIBA, como entra un disco en un equipo de auto
          (Santi: "siempre que entra el disco al auto entra con la grafica hacia
          arriba"). Era +PI/2, que lo acostaba con la estampa para abajo: el disco de la
          mano entraba dado vuelta y el de la ranura (-PI/2, ver DiscoRanura) aparecia
          del derecho, o sea que ademas se daba vuelta en el cambio.
        */
        v.qAcostado.setFromEuler(v.eAcostado.set(-Math.PI / 2, 0, 0))
        dref.quaternion.slerp(v.qAcostado, a)
        dref.scale.setScalar(THREE.MathUtils.lerp(dref.scale.x, 1, a))
        return
      }

      // donde lo quiere el puntero, o la mano
      v.n.copy(d.enMano ? DESCANSO : d.ndc)
      if (d.cerca) {
        ranuraNdcFrame.copy(RANURA).project(cam)
        v.n.lerp(v.r.set(ranuraNdcFrame.x, ranuraNdcFrame.y), 0.45)
      }

      // el tilt hacia la ranura y el achique, como antes
      const quiere = d.cerca ? 1 : 0
      d.tilt = (d.tilt ?? 0) + (quiere - (d.tilt ?? 0)) * (1 - Math.pow(0.004, dt)) * 0.4
      const escala = 1 - d.tilt * 0.35
      dref.scale.setScalar(escala)

      // recorte al cuadro: el radio del disco en coordenadas normalizadas
      const rY = (RADIO_DISCO * escala) / (DISTANCIA_MANO * tanY)
      const rX = rY / aspecto
      const mx = Math.max(0, MARGEN_CUADRO - rX)
      const my = Math.max(0, MARGEN_CUADRO - rY)
      v.n.x = THREE.MathUtils.clamp(v.n.x, -mx, mx)
      v.n.y = THREE.MathUtils.clamp(v.n.y, -my, my)

      /*
        El atraso se hace EN EL ESPACIO DE LA CAMARA, no en el del mundo.

        Antes se interpolaba la posicion de mundo: mientras la camara viajaba a la radio
        el disco se quedaba atras, y "atras" era MAS CERCA del lente. La prueba lo
        midio a 20 cm de la cara, con la esfera ocupando 1,4 veces el alto del cuadro:
        el recorte de x e y lo centraba, pero nadie recortaba la profundidad. Ahora el
        disco vive en la mano —que viaja con la cabeza— y lo unico que atrasa es el
        gesto de la mano: el viaje de la camara no lo arrastra.
      */
      v.p.set(v.n.x * tanY * aspecto * DISTANCIA_MANO, v.n.y * tanY * DISTANCIA_MANO, -DISTANCIA_MANO)
      if (!d.local) d.local = dref.position.clone().applyMatrix4(cam.matrixWorldInverse)
      /*
        UN RESORTE Y NO UN EXPONENCIAL (doc 08, D1: "un poco de inercia al soltar").

        El exponencial llega frenando y nunca se pasa: se lee como un cursor con
        retraso. Un objeto en la mano tiene masa: cuando lo soltas lejos y vuelve, o
        cuando frenas el mouse de golpe, se pasa un pelo y se asienta. Subamortiguado
        con zeta 0.72 —el mismo criterio que la tapa—: el sobrepaso es de un 4 %, se
        nota como peso y no como rebote. El paso se parte en trozos de 1/120 s, que un
        resorte integrado con un cuadro largo se vuelve inestable.
      */
      {
        const RIGIDEZ = 230
        const AMORT = 2 * 0.72 * Math.sqrt(RIGIDEZ)
        let resto = Math.min(dt, 0.1)
        while (resto > 0) {
          const h = Math.min(resto, 1 / 120)
          v.r3.copy(v.p).sub(d.local).multiplyScalar(RIGIDEZ).addScaledVector(d.vel, -AMORT)
          d.vel.addScaledVector(v.r3, h)
          d.local.addScaledVector(d.vel, h)
          resto -= h
        }
      }
      // y el atraso tampoco puede sacarlo del cuadro, ni acercarlo al lente
      const prof = THREE.MathUtils.clamp(-d.local.z, DISTANCIA_MANO * 0.8, DISTANCIA_MANO * 1.6)
      const rYp = (RADIO_DISCO * escala) / (prof * tanY)
      const mxp = Math.max(0, MARGEN_CUADRO - rYp / aspecto)
      const myp = Math.max(0, MARGEN_CUADRO - rYp)
      const lx = THREE.MathUtils.clamp(d.local.x / (prof * tanY * aspecto), -mxp, mxp)
      const ly = THREE.MathUtils.clamp(d.local.y / (prof * tanY), -myp, myp)
      d.local.set(lx * prof * tanY * aspecto, ly * prof * tanY, -prof)
      dref.position.copy(d.local).applyMatrix4(cam.matrixWorld)

      // de frente a la camara, un poco inclinado para que se lea como objeto
      v.e.set(-0.32 - d.tilt * 0.5, 0.22, t * 0.6)
      v.q.setFromEuler(v.e)
      dref.quaternion.copy(cam.quaternion).multiply(v.q)
    },
    [],
  )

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

    const flipNow = g.userData.flip ?? 0
    const nextFlip = flipNow + (flipTarget - flipNow) * k * 0.7
    g.userData.flip = nextFlip

    g.rotation.set(
      INSPECT_TILT + rot.current.pitch + breathPitch,
      rot.current.yaw + nextFlip + breathYaw,
      Math.sin(t * 0.41) * 0.02 * sway,
    )
  })

  /*
    EL DISCO EN LA MANO SE UBICA DESPUES DE LA CAMARA (prioridad 0.5).

    Es lo mismo que paso con el contorno (doc 08, A): este useFrame corria antes que
    el de DriverCamera, asi que el disco se acomodaba con la camara del cuadro
    ANTERIOR. Quieta no se nota; viajando a la radio, la camara avanza unos
    centimetros por cuadro y el recorte al cuadro quedaba corrido justo eso: la
    prueba lo vio pasarse del margen por 0,04. Con prioridad 0.5 corre despues de la
    camara (0) y antes del compositor (1), que es el que dibuja.
  */
  useFrame((state, dt) => {
    const t = state.clock.elapsedTime
    camera.updateMatrixWorld()
    /*
      El disco suelto sigue al puntero, pero con retraso. El retraso no es un capricho
      de animacion: un objeto que sigue al cursor exactamente se lee como un icono
      pegado al mouse. Con un poco de atraso se lee como algo que tenes agarrado y que
      tiene peso.
    */
    const dref = discoRef.current
    if (dref && disco.current.llevando) {
      moverDiscoEnMano(dref, camera as THREE.PerspectiveCamera, dt, t)
      /*
        Desde unos centimetros, la ranura lo atrapa sola: no hace falta soltarlo con
        punteria de pixel. Alcanza con dejarlo un instante en la boca.
      */
      const dd = disco.current
      if (dd.cerca && !dd.enMano && dd.atrapado === null) {
        dd.enBoca += dt
        if (dd.enBoca > BOCA_S) atraparRef.current()
      } else dd.enBoca = 0
    }

  }, 0.5)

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
          onPointerDown={(e) => {
            // el clic que cae sobre la tecla de la luz es de la tecla: no guarda el disco
            if (e.intersections.some((i) => esDelInterruptor(i.object))) return
            stopInspect()
          }}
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
            Doc 09, A2 y A3: el doble clic abre y cierra la caja; con la caja abierta,
            UN clic sobre el disco lo saca.

            El doble clic se ignora con el disco en la mano. Un doble clic sobre el
            disco es dos clics: el primero ya lo saco, y sin esto el `dblclick` que
            llega detras cerraba la caja vacia mientras el disco iba a la radio.
          */
          onCaseDoubleClick={() => {
            if (!disco.current.llevando) toggleCase()
          }}
          onDiscClick={caseOpen ? agarrarDisco : undefined}
          /*
            El cartel del cursor cambia segun QUE PARTE de la caja estas tocando:
            cerrada dice como abrirla; abierta, que el disco se saca con un clic y que
            la tapa la cierra.
          */
          onHoverCase={(dentro) =>
            setHover(dentro ? (caseOpen ? 'Double click to close' : 'Double click to open') : null)
          }
          onHoverDisc={(dentro) =>
            setHover(dentro ? (caseOpen ? 'Click to take the disc' : 'Double click to open') : null)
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

/** si el objeto es (o esta adentro de) la tecla de la luz del apoyabrazos */
function esDelInterruptor(o: THREE.Object3D | null) {
  for (; o; o = o.parent) if (o.userData.interruptor) return true
  return false
}
