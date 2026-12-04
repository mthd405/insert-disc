import { useProgress } from '@react-three/drei'
import { useEffect, useRef, useState } from 'react'
import { abortarPrecalentado } from '../scene/Precalentar'
import { useStore } from '../state/store'

/**
 * La carga: el sol de mthd_405 llenándose de abajo hacia arriba.
 *
 * Esto reemplaza a la portada con el botón "Subir al auto" (punto I1). Vale la pena
 * decir por qué la portada sobraba, porque no era fea: era una PUERTA. Tenía un
 * título, un párrafo y un botón, o sea tres cosas que leer antes de llegar a lo único
 * que importa, que es estar sentado en el auto. Lo que va en su lugar no es una
 * pantalla más linda: es la ausencia de pantalla.
 *
 * EL LOGO NO GIRA. Es la marca, no un spinner — un spinner es un objeto cualquiera
 * que da vueltas para decir "esperá", y poner la marca a hacer eso la convierte en un
 * objeto cualquiera. Lo que hace es llenarse: el contorno está desde el primer
 * cuadro, completo, y el relleno sube desde abajo con lo que de verdad va cargando.
 * El sol está entero todo el tiempo; lo que cambia es cuánto se encendió.
 *
 * SIN TEXTO. Ni "cargando", ni un porcentaje. Un cartel de carga le pide al que
 * espera que lea algo mientras espera, que es al revés de lo que uno quiere.
 *
 * ---------------------------------------------------------------------------
 * CÓMO SE DIBUJA
 *
 * El archivo es un solo `path`, negro sobre transparente. Para tener contorno y
 * relleno por separado sin partirlo en dos archivos se usa como MÁSCARA CSS dos
 * veces: una capa tenue que ocupa la silueta entera y otra encendida que solo ocupa
 * lo que ya cargó. Las dos recortadas por la misma máscara, así que el borde es
 * exactamente el del logo.
 *
 * El contorno propiamente dicho sale de una tercera capa con la misma máscara y un
 * `drop-shadow` finito: dibuja el canto sin tener que convertir el relleno del path
 * a trazo, que para un sol de treinta y dos puntas no es trivial.
 */
export function Cargando() {
  const started = useStore((s) => s.started)
  const progresoPaso = useStore((s) => s.progreso)
  /*
    Dos fuentes de progreso, porque la carga tiene dos mitades muy distintas:

      1. BAJAR archivos — el modelo del auto y los cinco sets de texturas. Eso lo sabe
         el gestor de carga de three, que es lo que `useProgress` expone.
      2. PRECALENTAR — llevar la escena a cada estado para que compile sus shaders.
         Eso no baja nada, así que el gestor no lo ve, y es lo que MÁS tarda.

    Si solo se mirara lo primero, la barra llegaría al final y después se quedaría
    quieta varios segundos, que es la peor forma de mostrar progreso. Lo primero
    ocupa el 45 % y lo segundo el 55 %.
  */
  const { progress } = useProgress()
  const objetivo = started ? 1 : Math.max(progress / 100, 0) * 0.45 + progresoPaso * 0.55

  /*
    El relleno sube SUAVE y nunca baja.

    Las dos cosas importan. Nunca baja porque las dos fuentes de progreso avanzan a
    saltos y pueden pisarse; un relleno que retrocede se lee como un error. Y sube
    suave porque un salto de veinte por ciento se ve como un parpadeo, no como
    progreso: lo que da la sensación de que algo avanza es el movimiento, no el valor.
  */
  const [nivel, setNivel] = useState(0)
  const nivelRef = useRef(0)
  useEffect(() => {
    let raf = 0
    const paso = () => {
      const n = nivelRef.current
      const d = Math.max(0, objetivo - n)
      nivelRef.current = n + d * 0.08
      setNivel(nivelRef.current)
      raf = requestAnimationFrame(paso)
    }
    raf = requestAnimationFrame(paso)
    return () => cancelAnimationFrame(raf)
  }, [objetivo])

  /*
    LA RED DE SEGURIDAD: la carga nunca se queda colgada.

    Ya hubo un bug que la dejó así —el precalentado se reiniciaba solo en bucle, ver
    `Precalentar.tsx`— y aunque ese está arreglado, la lección es otra: una pantalla
    de carga que depende de que TODO salga bien es una pantalla que algún día se va a
    quedar puesta, y del otro lado hay alguien mirando un logo a medio llenar sin
    saber si esperar o recargar.

    Veinte segundos desde que el componente existe. Si para entonces no terminó, se
    entra igual. Lo que se pierde es que alguna transición tenga un tirón la primera
    vez; lo que se gana es que la escena SIEMPRE abra.
  */
  const start = useStore((s) => s.start)
  useEffect(() => {
    if (started) return
    /*
      El perro guardián mira si el progreso SE DETUVO, no cuánto tardó en total.

      Un tope de tiempo fijo es lo primero que uno escribe y está mal: la carga tarda
      lo que tarde la máquina —compilar ciento treinta shaders en una vieja puede ser
      el doble que en una nueva— así que cualquier número que uno elija va a cortar
      una carga sana en algún lado. Lo que de verdad distingue "lento" de "colgado" es
      si avanza.

      Doce segundos sin moverse un pelo y se entra igual, cortando el precalentado
      por las malas para que no deje la escena a medio apagar. Lo que se pierde es que
      alguna transición tenga un tirón la primera vez; lo que se gana es que la escena
      SIEMPRE abra. Ya hubo un bug que la dejó colgada para siempre y del otro lado
      hay alguien mirando un logo a medio llenar sin saber si esperar o recargar.
    */
    const t = setTimeout(() => {
      abortarPrecalentado()
      start()
    }, 12000)
    return () => clearTimeout(t)
  }, [started, start, objetivo])

  const [montado, setMontado] = useState(true)
  /*
    El desmontaje va DESPUÉS del fundido, no junto con él: si el nodo se va en el
    mismo momento en que empieza a desaparecer no hay fundido, hay un corte.
  */
  useEffect(() => {
    if (!started) return
    const t = setTimeout(() => setMontado(false), 1000)
    return () => clearTimeout(t)
  }, [started])

  if (!montado) return null

  return (
    <div className="cargando" data-listo={started}>
      <div className="cargando-logo">
        <div className="cargando-borde" />
        <div className="cargando-hueco" />
        <div className="cargando-lleno" style={{ height: `${Math.min(100, nivel * 100)}%` }} />
      </div>
    </div>
  )
}
