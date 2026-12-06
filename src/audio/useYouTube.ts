import { useEffect, useRef, useState } from 'react'
import { albumById } from '../data/albums'
import { useStore } from '../state/store'
import { ReproductorYT, type EstadoYT } from './youtube'

/**
 * Ata el reproductor de YouTube a la radio del auto.
 *
 * La radio sigue siendo la que manda —sus botones, su perilla, su ranura— y el
 * reproductor es el que suena. Este modulo es la correa entre los dos, y casi todo lo
 * que hace es traducir en una direccion: el estado del store es la verdad, y el
 * reproductor se acomoda.
 *
 * En una sola cosa manda el reproductor, y es la que pide el documento: EL TIEMPO.
 * "El display de la radio muestra lo que dice el reproductor: numero de tema, titulo
 * y tiempo, leidos del API, no inventados." Asi que el reloj de `elapsed` deja de
 * correr solo y pasa a leerse de `getCurrentTime()`. Es la diferencia entre un
 * display que muestra un numero que sube y uno que muestra donde va el tema.
 *
 * ---------------------------------------------------------------------------
 * LOS TEMAS QUE NO SE DEJAN INSERTAR
 *
 * El dueño de un video puede desactivar la insercion, y no hay forma de saberlo antes
 * de intentarlo. Cuando pasa, la API contesta error 101 o 150 y acá se salta al
 * siguiente, se anota cual fue, y el disco sigue. Un disco al que le falta un tema es
 * mucho mejor que un disco que se cuelga en silencio.
 *
 * Se cuenta cuantos se saltaron SEGUIDOS: si se saltan todos los del disco, pararse
 * ahi en vez de dar vueltas para siempre.
 */

export interface EstadoReproductor {
  estado: EstadoYT
  /** no hay reproductor: sin conexion, o YouTube no contesto */
  caido: boolean
  /** los temas que este disco no pudo insertar, por videoId */
  saltados: string[]
}

/*
  RECIBE EL NODO, NO UNA `ref`, Y ESE DETALLE ERA UN BUG ENTERO.

  Con una ref, el efecto de montaje depende del objeto ref, que es el MISMO siempre.
  Y la tarjeta no dibuja su caja hasta que hay un disco puesto, asi que en el primer
  render `ref.current` es null, el efecto sale sin hacer nada, y despues —cuando la
  caja por fin existe— no se vuelve a ejecutar, porque nada de lo que mira cambio.
  Resultado: el reproductor no se crea nunca y no suena nada, sin un solo error en la
  consola.

  Un `ref` de callback guardado en estado si cambia cuando el nodo aparece, y el
  efecto corre en ese momento. Es la forma idiomatica justamente para esto.
*/
export function useYouTube(contenedor: HTMLDivElement | null): EstadoReproductor {
  const [estado, setEstado] = useState<EstadoYT>('vacio')
  const [caido, setCaido] = useState(false)
  const [saltados, setSaltados] = useState<string[]>([])
  const repro = useRef<ReproductorYT | null>(null)
  /** cuantos temas seguidos se saltaron por no poder insertarse */
  const seguidos = useRef(0)

  // --- montaje
  useEffect(() => {
    const el = contenedor
    if (!el) return
    let vivo = true
    const r = new ReproductorYT()
    r.montar(el, {
      onEstado: (e) => {
        if (vivo) setEstado(e)
      },
      onFin: () => {
        if (!vivo) return
        seguidos.current = 0
        useStore.getState().next()
      },
      onVideoCaido: (videoId) => {
        if (!vivo) return
        setSaltados((s) => (s.includes(videoId) ? s : [...s, videoId]))
        const s = useStore.getState()
        const album = albumById(s.loadedId)
        seguidos.current++
        /*
          Si se cayeron tantos temas seguidos como tiene el disco, el disco entero es
          inservible: pararse. Sin este tope, saltar al siguiente ante cada error da
          una vuelta infinita a toda velocidad, que ademas no se ve —el reproductor no
          muestra nada— y lo unico que se nota es que el ventilador arranca.
        */
        if (album && seguidos.current >= album.tracks.length) {
          useStore.setState({ playing: false })
          /*
            Punto 1.1.6: el aviso va en el DISPLAY. Un disco entero que no se puede
            insertar y un disco que suena en silencio se ven igual desde afuera; la
            unica forma de distinguirlos es que el equipo lo diga.
          */
          s.avisar('DISC ERROR', 7000)
          setEstado('error')
          return
        }
        s.avisar('TRACK UNAVAILABLE')
        s.next()
      },
    }).catch(() => {
      if (vivo) setCaido(true)
    })
    repro.current = r
    return () => {
      vivo = false
      r.destruir()
      repro.current = null
    }
  }, [contenedor])

  // --- que tema tiene que estar puesto
  const loadedId = useStore((s) => s.loadedId)
  const trackIndex = useStore((s) => s.trackIndex)
  const leyendo = useStore((s) => s.leyendo)
  const playing = useStore((s) => s.playing)
  const power = useStore((s) => s.power)
  const volume = useStore((s) => s.volume)
  const mute = useStore((s) => s.mute)

  const album = albumById(loadedId)
  const tema = album?.tracks[trackIndex]
  const videoId = tema?.videoId

  useEffect(() => {
    const r = repro.current
    if (!r) return
    if (!videoId) {
      r.stop()
      return
    }
    /*
      MIENTRAS LEE, EL VIDEO SE CARGA PERO NO SUENA.

      Es el punto 5 del documento y ademas es lo que hace un equipo de verdad: el
      disco entra, el motor lo acelera, el laser busca el indice, y recien despues
      suena. `cueVideoById` hace exactamente eso —prepara el video y lo deja quieto—
      asi que la espera de lectura se aprovecha para cargar y cuando la radio dice
      que termino, el tema arranca sin esperar un segundo mas.
    */
    r.poner(videoId, !leyendo && playing && power)
    seguidos.current = 0
  }, [videoId, leyendo])

  // al cambiar de disco se olvida la lista de temas caidos: es otro disco
  useEffect(() => {
    setSaltados([])
    seguidos.current = 0
  }, [loadedId])

  // --- play / pausa
  useEffect(() => {
    const r = repro.current
    if (!r || !videoId) return
    if (leyendo) return
    if (playing && power) r.play()
    else r.pause()
  }, [playing, power, leyendo, videoId])

  // --- volumen y mudo, que son los de la perilla y la tecla M
  /*
    Dependen tambien del `estado`: antes de que el reproductor este listo estas
    llamadas no hacen nada (ver `llamar` en youtube.ts), asi que se repiten cuando
    pasa a listo y el volumen de la perilla no se pierde.
  */
  useEffect(() => {
    repro.current?.setVolumen(volume)
  }, [volume, estado])

  useEffect(() => {
    repro.current?.setMudo(mute)
  }, [mute, estado])

  /*
    --- EL RELOJ

    Lo lee del reproductor, cinco veces por segundo. No se usa `onStateChange` para
    esto porque la API no avisa el paso del tiempo: avisa cambios de estado. El
    display de la radio necesita el segundero.

    Y no hace falta que corra siempre: con el equipo apagado o sin disco, el display
    no muestra tiempo.
  */
  useEffect(() => {
    if (!playing || !power || !loadedId) return
    const id = window.setInterval(() => {
      const r = repro.current
      if (!r?.hayReproductor) return
      const t = r.tiempo
      if (t > 0) useStore.getState().setElapsed(t)
    }, 200)
    return () => clearInterval(id)
  }, [playing, power, loadedId])

  return { estado, caido, saltados }
}
