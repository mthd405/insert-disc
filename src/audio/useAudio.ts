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

  useEffect(() => {
    if (started) audio.init()
  }, [started])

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

      const t = audio.hasAudio ? audio.currentTime : s.elapsed + dt
      if (t >= track.duration) s.next()
      else s.setElapsed(t)
    }, 200)
    return () => clearInterval(id)
  }, [started])
}
