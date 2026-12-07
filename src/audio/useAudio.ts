import { useEffect } from 'react'
import { albumById } from '../data/albums'
import { useStore } from '../state/store'
import { audio } from './AudioEngine'

/**
 * Puente entre el store y el motor de audio.
 *
 * El reloj del tema corre aunque todavía no haya archivo de audio: así el display del
 * stereo avanza, los temas pasan solos y toda la mecánica se puede probar y ajustar
 * antes de que lleguen los discos. Cuando haya audio real, manda el audio.
 */
export function useAudio() {
  const started = useStore((s) => s.started)
  const loadedId = useStore((s) => s.loadedId)
  const trackIndex = useStore((s) => s.trackIndex)
  const playing = useStore((s) => s.playing)
  const power = useStore((s) => s.power)
  const volume = useStore((s) => s.volume)
  const rainVolume = useStore((s) => s.rainVolume)
  const mute = useStore((s) => s.mute)

  /*
    El audio nace cuando la persona ENTRA (el clic en "enjoy the rain."), no cuando
    termina la carga: ese clic es el gesto que el navegador pide, y la lluvia no tiene
    que sonar sola. Cargando.tsx llama a `audio.init()` dentro del mismo clic; esto
    es la red por si entra por otro lado (`?auto=1`).
  */
  const adentro = useStore((s) => s.adentro)
  useEffect(() => {
    if (adentro) audio.init()
  }, [adentro])

  /*
    El primer gesto del usuario despierta el audio. Ver `despertar` en AudioEngine:
    desde que se fue la portada no hay un clic garantizado antes de la escena, y un
    contexto de audio creado sin gesto nace suspendido.

    `once` en los tres: alcanza con el primero que llegue, y despues se desenganchan
    solos.
  */
  useEffect(() => {
    const g = () => audio.despertar()
    const opciones = { once: true, passive: true } as const
    window.addEventListener('pointerdown', g, opciones)
    window.addEventListener('keydown', g, opciones)
    window.addEventListener('wheel', g, opciones)
    return () => {
      window.removeEventListener('pointerdown', g)
      window.removeEventListener('keydown', g)
      window.removeEventListener('wheel', g)
    }
  }, [])

  useEffect(() => () => audio.dispose(), [])

  // cambio de disco o de tema
  useEffect(() => {
    if (!started) return
    const album = albumById(loadedId)
    const track = album?.tracks[trackIndex]
    void audio.playTrack(track?.src)
  }, [started, loadedId, trackIndex])

  useEffect(() => {
    audio.setPlaying(playing && power)
  }, [playing, power])

  useEffect(() => {
    audio.setVolume(volume, power && playing && !!loadedId)
  }, [volume, power, playing, loadedId])

  useEffect(() => {
    audio.setMute(mute)
  }, [mute])

  useEffect(() => {
    audio.setRainVolume(rainVolume)
  }, [rainVolume])

  // el reloj del tema
  useEffect(() => {
    if (!started) return
    let last = performance.now()
    const id = window.setInterval(() => {
      const now = performance.now()
      const dt = (now - last) / 1000
      last = now

      const s = useStore.getState()
      if (!s.playing || !s.power || !s.loadedId) return

      const album = albumById(s.loadedId)
      const track = album?.tracks[s.trackIndex]
      if (!track) return

      /*
        CON UN DISCO DE VERDAD, EL RELOJ NO ES ESTE.

        Lo lleva el reproductor de YouTube (ver audio/useYouTube.ts), que sabe donde
        va el tema de verdad, y es lo que pide el documento: el display muestra lo que
        dice el reproductor, no un numero que sube solo. Si los dos escribieran
        `elapsed` se pisarian doscientas veces por segundo, y peor: este de aca
        llamaria a `next()` al llegar a la duracion de la tabla, que puede no ser la
        del video, cortando el tema antes de que termine.

        Este reloj se queda para los discos inventados, que no tienen con que sonar.
      */
      if (album.youtube) return

      const t = audio.hasAudio ? audio.currentTime : s.elapsed + dt
      if (t >= track.duration) s.next()
      else s.setElapsed(t)
    }, 200)
    return () => clearInterval(id)
  }, [started])
}
