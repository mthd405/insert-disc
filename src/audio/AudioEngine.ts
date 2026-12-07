/**
 * Audio.
 *
 * Dos cosas pasan acá, y la segunda es la que hace la mitad del realismo de toda la escena.
 *
 * 1. La lluvia es GRABADA desde adentro de un auto (doc 12, G): el techo, el vidrio y la
 *    calle de fondo, cada una en loops de dos minutos con fundido cruzado, y cada auto
 *    que pasa con su propia grabacion, sincronizada con el auto que se ve. Hasta la
 *    ronda 24 era ruido filtrado, y sonaba a eso.
 *
 * 2. La música pasa por un parlante de puerta de auto del 94 antes de llegarte. Sin graves
 *    debajo de 110 Hz, sin agudos arriba de 12 kHz, con el pico áspero en 2.5 kHz que tienen
 *    los parlantes baratos, un poco de saturación y el reverb corto de un habitáculo chico.
 *    Si la música sale limpia de los parlantes, no estás en un auto: estás con auriculares
 *    mirando un render. Esto es lo que más barato convence.
 */

/** ogg donde se pueda (Chrome, Firefox); mp3 donde no */
const EXT =
  typeof Audio !== 'undefined' && new Audio().canPlayType('audio/ogg; codecs="vorbis"')
    ? 'ogg'
    : 'mp3'

/**
 * Las grabaciones de autos pasando, con el segundo en que cae el golpe de agua (lo
 * anota scripts/lluvia_audio.py). La primera es la de los autos grandes.
 */
const PASADAS: [string, number][] = [
  ['paso_a', 5.12],
  ['paso_b', 6.53],
]

function hash(s: string) {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return h
}

interface Voz {
  src: AudioBufferSourceNode
  g: GainNode
  pan: StereoPannerNode
  buf: AudioBuffer
  /** el segundo de la grabacion en que pasa el auto */
  pico: number
  /** la velocidad de reproduccion de partida, y la de ahora */
  base: number
  rate: number
  /** por donde va la grabacion, en segundos de la grabacion, a la hora `t` del contexto */
  pos: number
  t: number
}

/** cuanto dura el loop de cada fondo, y cuanto el fundido cruzado al volver a empezar */
const LOOP = 120
const CRUCE = 6

/**
 * Un fondo de lluvia: una grabacion de 126 s que se repite cada 120 con un fundido
 * cruzado de 6.
 *
 * Son DOS elementos de audio que se turnan, y no un `AudioBuffer` con `loop`: dos
 * minutos en estereo, decodificados, son 46 MB de memoria por capa, y el elemento
 * los va leyendo del archivo. Ademas un mp3 tiene relleno al principio y al final, y
 * un loop exacto sobre eso chasquea; el fundido lo tapa.
 *
 * El cruce lo dispara `timeupdate` (cuatro veces por segundo): con seis segundos de
 * fundido, un cuarto de segundo de imprecision no se oye.
 */
class Fondo {
  private els: HTMLAudioElement[] = []
  private gs: GainNode[] = []
  private activo = 0
  private cruzando = false
  private timer = 0

  constructor(
    private ctx: AudioContext,
    nombre: string,
    salida: AudioNode,
    /** cuando la primera toma empieza a sonar de verdad (ya bajo y ya hubo gesto) */
    alSonar?: () => void,
  ) {
    const url = `/audio/${nombre}.${EXT}`
    // cada visita empieza en otro punto del loop, y cada capa en uno distinto
    const inicio = Math.random() * (LOOP - 20)
    for (let i = 0; i < 2; i++) {
      const el = new Audio(i === 0 ? `${url}#t=${inicio.toFixed(1)}` : url)
      // el segundo recien hace falta a los dos minutos: que no baje el archivo dos veces al entrar
      el.preload = i === 0 ? 'auto' : 'metadata'
      const g = ctx.createGain()
      g.gain.value = i === 0 ? 1 : 0
      ctx.createMediaElementSource(el).connect(g).connect(salida)
      el.addEventListener('timeupdate', () => this.revisar())
      // por si los temporizadores se durmieron (pestaña de fondo): que no quede mudo
      el.addEventListener('ended', () => this.revisar(true))
      if (i === 0 && alSonar) el.addEventListener('playing', alSonar, { once: true })
      this.els.push(el)
      this.gs.push(g)
    }
    this.play()
  }

  play() {
    void this.els[this.activo].play().catch(() => {})
  }

  private revisar(termino = false) {
    const a = this.els[this.activo]
    if (this.cruzando || (!termino && a.currentTime < LOOP)) return
    this.cruzando = true
    const sig = 1 - this.activo
    const b = this.els[sig]
    b.currentTime = 0
    void b.play().catch(() => {})

    // igual potencia: las dos tomas no estan correlacionadas, asi que seno y coseno
    const n = 64
    const sube = new Float32Array(n)
    const baja = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      sube[i] = Math.sin((i / (n - 1)) * Math.PI * 0.5)
      baja[i] = Math.cos((i / (n - 1)) * Math.PI * 0.5)
    }
    const t = this.ctx.currentTime
    const dur = termino ? 0.05 : CRUCE
    for (const [g, curva] of [
      [this.gs[this.activo], baja],
      [this.gs[sig], sube],
    ] as const) {
      g.gain.cancelScheduledValues(t)
      g.gain.setValueCurveAtTime(curva, t, dur)
    }
    this.timer = window.setTimeout(() => {
      a.pause()
      this.activo = sig
      this.cruzando = false
    }, dur * 1000 + 150)
  }

  parar() {
    clearTimeout(this.timer)
    for (const el of this.els) {
      el.pause()
      el.removeAttribute('src')
      el.load()
    }
  }
}

export class AudioEngine {
  ctx: AudioContext | null = null

  private master!: GainNode
  private rainBus!: GainNode
  /** el fundido de entrada de la lluvia: de 0 a 1 una sola vez, cuando empieza a sonar */
  private entrada!: GainNode
  private entro = false
  /** hubo un gesto antes de que existiera el contexto (un clic durante la carga) */
  private quiereDespertar = false
  /** cuánto suena la lluvia, aparte de la música (punto H3 del documento) */
  private rainNivel = 0.75
  /** cuanto la baja la musica: 1 sin musica, 1 - 0,45 v con el equipo sonando */
  private rainDuck = 1
  private musicBus!: GainNode


  private el: HTMLAudioElement | null = null
  private elSource: MediaElementAudioSourceNode | null = null

  private started = false

  /** Hace falta un gesto del usuario antes de poder crear el contexto. */
  init() {
    if (this.started) return
    this.started = true

    const Ctx = window.AudioContext || (window as any).webkitAudioContext
    this.ctx = new Ctx()

    this.master = this.ctx.createGain()
    this.master.gain.value = 0
    this.master.connect(this.ctx.destination)

    this.rainBus = this.ctx.createGain()
    this.rainBus.gain.value = this.rainNivel
    this.entrada = this.ctx.createGain()
    this.entrada.gain.value = 0
    this.rainBus.connect(this.entrada).connect(this.master)

    this.musicBus = this.ctx.createGain()
    this.musicBus.gain.value = 0
    this.musicBus.connect(this.master)

    this.buildRain()

    /*
      El maestro abre enseguida: el fundido de la lluvia lo hace `entrada` (ver
      `entrarLluvia`), y si los dos subieran de a poco se multiplicarian y la lluvia
      tardaria el doble en oirse. Si ya estaba silenciado, no sube.
    */
    this.master.gain.linearRampToValueAtTime(this.silenciado ? 0 : 1, this.ctx.currentTime + 0.05)

    /*
      Si ya hubo un gesto —un clic o una tecla durante la carga—, el navegador deja
      sonar sin esperar otro: la lluvia arranca apenas se entra. Antes ese gesto se
      perdia, porque llegaba cuando el motor todavia no existia, y habia que volver a
      tocar algo adentro del auto para oir la lluvia.
    */
    const activo = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive
    if (this.quiereDespertar || activo) this.despertar()
  }

  /*
    LA LLUVIA ENTRA CON UN FUNDIDO (pedido de Santi despues del doc 15: "apenas entro
    no se escucha; estaria bueno un fade in"). Dos segundos desde el silencio, desde
    que la primera grabacion empieza a sonar de verdad (despues del clic en "enjoy the
    rain.", ver Cargando.tsx), en una ganancia aparte: la barra de la lluvia y la
    bajada con la musica siguen escribiendo la suya sin cortar el fundido.
  */
  private entrarLluvia() {
    if (this.entro || !this.ctx) return
    this.entro = true
    this.lluviaDesde = performance.now()
    const t = this.ctx.currentTime
    const g = this.entrada.gain
    g.cancelScheduledValues(t)
    g.setValueAtTime(0, t)
    g.linearRampToValueAtTime(1, t + 2)
  }

  /** cuando empezo a sonar la lluvia (performance.now), o null; lo lee la prueba del flujo */
  lluviaDesde: number | null = null

  /** como esta la lluvia, para la prueba del flujo: el contexto y si ya entro */
  estadoLluvia() {
    return {
      contexto: this.ctx?.state ?? 'sin-contexto',
      sonando: this.entro,
      entrada: this.entrada ? this.entrada.gain.value : 0,
    }
  }

  /** silencio total, y se acuerda de que estaba silenciado */
  private silenciado = false

  /**
   * Silencio.
   *
   * No baja los volúmenes: corta el bus maestro. Es distinto y es importante — con
   * los volúmenes en cero uno pierde dónde los tenía, y al volver del silencio
   * arranca de nuevo en cero. Cortando el maestro, el silencio es una tapa: se saca
   * y todo está como estaba.
   *
   * Y va con rampa, como todo cambio de ganancia: un corte instantáneo chasquea.
   */
  setMute(v: boolean) {
    this.silenciado = v
    if (!this.master || !this.ctx) return
    const t = this.ctx.currentTime
    this.master.gain.cancelScheduledValues(t)
    this.master.gain.setValueAtTime(this.master.gain.value, t)
    this.master.gain.linearRampToValueAtTime(v ? 0 : 1, t + 0.12)
  }

  /**
   * Despertar el contexto de audio con el primer gesto del usuario.
   *
   * Hace falta desde que se fue la portada (bloque I). Antes había un botón que
   * decía "Subir al auto", y ese clic era —además de una pantalla de más— el gesto
   * que los navegadores exigen para dejar sonar algo. Sin él, el contexto se crea
   * igual pero nace suspendido: la escena arranca muda y no hay nada que avise.
   *
   * La solución no es pedir un clic, es aprovechar el primero que haya. Cualquier
   * cosa que haga el usuario —mover un disco, apretar una tecla, tocar la pantalla—
   * sirve, y a esa altura ya está adentro de la escena. Se engancha una sola vez.
   */
  despertar() {
    if (!this.ctx) {
      this.quiereDespertar = true
      return
    }
    // los fondos son elementos de audio: tambien esperan el gesto para sonar
    for (const f of this.fondos) f.play()
    if (this.ctx.state === 'suspended') void this.ctx.resume()
  }

  /**
   * El volumen de la lluvia, aparte del de la música.
   *
   * Va con una rampa y no de golpe: un salto instantáneo en una ganancia produce un
   * chasquido audible, porque la onda da un salto. Ochenta milisegundos alcanzan
   * para que no se oiga y son pocos para que el control se sienta inmediato.
   */
  setRainVolume(v: number) {
    this.rainNivel = Math.min(1, Math.max(0, v))
    this.aplicarLluvia(0.08)
  }

  /*
    La ganancia de la lluvia es DOS cosas multiplicadas: el nivel que elegiste con la
    barra y lo que la baja la musica (un auto chico: cuando sube el equipo, la lluvia
    se oye menos). Antes cada una escribia la ganancia entera por su cuenta, y la de
    la musica la ponia en 1 o en 1 - 0,45 v sin mirar la barra: cada vez que cambiaba
    el volumen o arrancaba un tema, la lluvia volvia a sonar fuerte y la barra parecia
    no hacer nada. Ahora las dos escriben su factor y esta funcion arma el producto.
  */
  private aplicarLluvia(tiempo: number) {
    // el bus no existe hasta que haya un gesto del usuario que abra el contexto
    if (!this.rainBus || !this.ctx) return
    const t = this.ctx.currentTime
    const g = this.rainBus.gain
    g.cancelScheduledValues(t)
    g.setValueAtTime(g.value, t)
    g.linearRampToValueAtTime(this.rainNivel * this.rainDuck, t + tiempo)
  }

  /* ------------------------------------------------------------------ lluvia */

  /** ruido blanco, para los sonidos de interaccion */
  private noiseBuffer(seconds: number) {
    const ctx = this.ctx!
    const len = Math.floor(ctx.sampleRate * seconds)
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
    return buf
  }

  /*
    DOC 12, G: LA LLUVIA ES GRABADA.

    La sintetizada sonaba a lo que era, ruido filtrado. Ahora son tres grabaciones
    (ver CREDITS.md y scripts/lluvia_audio.py), cada una con su volumen, todas al
    mismo bus: la barra de la lluvia y la bajada con la musica las mueven juntas.

    Los niveles salen de medir: las tres juntas, a la salida del bus, dan lo mismo
    que daba la sintetizada (-35 dB con la barra en 30 %).
  */
  private buildRain() {
    const ctx = this.ctx!
    for (const [nombre, nivel] of [
      ['techo', 0.45],   // el golpeteo grave y cercano: la base
      ['vidrio', 0.35],  // las gotas sobre el parabrisas y la ventanilla
      ['calle', 0.4],    // la lluvia lejana y los neumaticos, del otro lado del vidrio
    ] as const) {
      const g = ctx.createGain()
      g.gain.value = nivel
      g.connect(this.rainBus)
      this.fondos.push(new Fondo(ctx, nombre, g, () => this.entrarLluvia()))
    }
    for (const [nombre] of PASADAS) void this.cargarPasada(nombre)
  }

  private fondos: Fondo[] = []
  private pasadas = new Map<string, AudioBuffer>()

  private async cargarPasada(nombre: string) {
    try {
      const r = await fetch(`/audio/${nombre}.${EXT}`)
      const buf = await this.ctx!.decodeAudioData(await r.arrayBuffer())
      this.pasadas.set(nombre, buf)
    } catch {
      /* sin esa pasada: los autos pasan callados */
    }
  }

  /*
    LOS AUTOS QUE PASAN, SINCRONIZADOS CON EL AUTO QUE SE VE.

    La grabacion de una pasada tiene su forma: se oye venir, el golpe de agua cuando
    pasa al lado y se va. Lo que importa es que el golpe caiga cuando el auto PASA,
    asi que no se dispara a una distancia fija: cada cuadro, para cada auto cerca, se
    calcula cuanto le falta para el punto mas cercano (con su posicion y su velocidad
    de ese momento, asi un auto que frena en el semaforo no suena) y la grabacion
    arranca cuando eso coincide con lo que tarda ella en llegar a su pico.

    El lado lo pone un paneo que sigue al auto cuadro a cuadro, en coordenadas de la
    camara: si giras la cabeza, el auto suena de donde lo ves.
  */
  private voces = new Map<string, Voz>()

  /**
   * Para cada auto cerca, cada cuadro. `x`, `z` es donde esta respecto de la camara,
   * en coordenadas de la camara (x a la derecha, z hacia atras); `vx`, `vz` su
   * velocidad en las mismas coordenadas. `grande` es colectivo o camioneta.
   */
  autoCerca(clave: string, x: number, z: number, vx: number, vz: number, grande = false) {
    const c = this.ctx
    if (!c || c.state !== 'running') return
    const ahora = c.currentTime
    const d = Math.hypot(x, z)
    const v2 = vx * vx + vz * vz
    const acercandose = x * vx + z * vz < 0
    // parado no suena; y a mas de 40 m/s es el salto de punta a punta del anillo, no un auto
    const anda = v2 >= 1 && v2 <= 1600
    const tCerca = anda ? -(x * vx + z * vz) / v2 : Infinity

    const voz = this.voces.get(clave)
    if (voz) {
      voz.pos += (ahora - voz.t) * voz.rate
      voz.t = ahora
      if (voz.pos < voz.buf.duration) {
        voz.pan.pan.setTargetAtTime(Math.max(-0.9, Math.min(0.9, x / Math.max(d, 1.5))), ahora, 0.05)
        /*
          LA GRABACION SIGUE AL AUTO. El momento del paso se calcula al arrancar con
          la velocidad de ese instante, y un auto que sale del semaforo acelerando, o
          que frena detras de otro, llegaba hasta seis segundos antes o despues que
          su golpe de agua. Asi que cada cuadro se vuelve a calcular y la grabacion
          se apura o se frena un poco para llegar a su pico a la vez que el auto. Es
          un cambio de tono de unos semitonos, que en un auto que pasa se lee como lo
          que es: un auto mas rapido o mas lento.
        */
        const resta = voz.pico - voz.pos
        if (resta > 0.25) {
          /*
            Si el auto frena antes de pasar (el semaforo de la avenida) o se aleja
            tanto del horario que ni apurando ni frenando la grabacion llega, la
            grabacion se apaga de a poco y se vuelve a arrancar, en el punto justo,
            cuando el auto este de nuevo en camino.
          */
          const quiere = acercandose && anda ? resta / tCerca : 0
          if (quiere < voz.base * 0.6 || quiere > voz.base * 1.6) {
            this.soltar(clave, voz, 0.6)
          } else {
            voz.rate += (Math.max(voz.base * 0.78, Math.min(voz.base * 1.3, quiere)) - voz.rate) * 0.08
            voz.src.playbackRate.setValueAtTime(voz.rate, ahora)
            return
          }
        } else return
      } else {
        // termino: se puede volver a disparar cuando el auto ya se alejo
        if (acercandose) return
        this.voces.delete(clave)
      }
    }
    if (!anda || tCerca <= 0) return
    const dCerca = Math.hypot(x + vx * tCerca, z + vz * tCerca)
    if (dCerca > 40) return

    const [nombre, pico] = PASADAS[grande ? 0 : Math.abs(hash(clave)) % PASADAS.length]
    const buf = this.pasadas.get(nombre)
    if (!buf) return
    const base = grande ? 0.86 : 1
    const adelanto = pico / base
    if (tCerca > adelanto) return

    const src = c.createBufferSource()
    src.buffer = buf
    src.playbackRate.value = base
    const g = c.createGain()
    /*
      Mas empinado que la distancia sola: un auto a 25 m, del otro lado de los vidrios
      cerrados y de la lluvia, casi no llega. Los de la avenida pasan cada pocos
      segundos y con la ley de la distancia sola tapaban la calle de fondo.
    */
    g.gain.value = 0.6 * Math.pow(3 / (3 + dCerca), 1.5)
    const pan = c.createStereoPanner()
    pan.pan.value = Math.max(-0.9, Math.min(0.9, x / Math.max(d, 1.5)))
    src.connect(g).connect(pan).connect(this.rainBus)
    // si el auto ya esta mas cerca de lo que la grabacion necesita, arranca adelantada
    const desde = (adelanto - tCerca) * base
    if (desde > 0.5) {
      // empezar en el medio de la grabacion chasquearia: entra en medio segundo
      const nivel = g.gain.value
      g.gain.setValueAtTime(0, ahora)
      g.gain.linearRampToValueAtTime(nivel, ahora + 0.5)
    }
    src.start(ahora, desde)
    this.voces.set(clave, { src, g, pan, buf, pico, base, rate: base, pos: desde, t: ahora })
  }

  private soltar(clave: string, voz: Voz, tiempo: number) {
    const t = this.ctx!.currentTime
    voz.g.gain.cancelScheduledValues(t)
    voz.g.gain.setTargetAtTime(0, t, tiempo / 4)
    voz.src.stop(t + tiempo)
    this.voces.delete(clave)
  }

  /* ------------------------------------------------------------------ música */

  /** La cadena que convierte "archivo de audio" en "parlante de puerta de un R19". */
  private carSpeakerChain(input: AudioNode) {
    const ctx = this.ctx!

    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 110
    hp.Q.value = 0.7

    const scoop = ctx.createBiquadFilter()
    scoop.type = 'peaking'
    scoop.frequency.value = 480
    scoop.Q.value = 1.1
    scoop.gain.value = -4

    const honk = ctx.createBiquadFilter()
    honk.type = 'peaking'
    honk.frequency.value = 2500
    honk.Q.value = 1.4
    honk.gain.value = 3.5

    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 12000
    lp.Q.value = 0.6

    // saturación suave del amplificador barato
    const shaper = ctx.createWaveShaper()
    const curve = new Float32Array(1024)
    for (let i = 0; i < 1024; i++) {
      const x = (i / 1023) * 2 - 1
      curve[i] = Math.tanh(x * 1.6) / Math.tanh(1.6)
    }
    shaper.curve = curve
    shaper.oversample = '2x'

    // el habitáculo: reverb muy corto, nada de sala de conciertos
    const conv = ctx.createConvolver()
    conv.buffer = this.cabinImpulse()
    const wet = ctx.createGain()
    wet.gain.value = 0.16
    const dry = ctx.createGain()
    dry.gain.value = 0.9

    input.connect(hp).connect(scoop).connect(honk).connect(lp).connect(shaper)
    shaper.connect(dry).connect(this.musicBus)
    shaper.connect(conv).connect(wet).connect(this.musicBus)
  }

  private cabinImpulse() {
    const ctx = this.ctx!
    const len = Math.floor(ctx.sampleRate * 0.14)
    const buf = ctx.createBuffer(2, len, ctx.sampleRate)
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c)
      for (let i = 0; i < len; i++) {
        const decay = Math.pow(1 - i / len, 3.5)
        d[i] = (Math.random() * 2 - 1) * decay * 0.6
      }
      // las dos primeras reflexiones del parabrisas y la puerta de enfrente
      d[Math.floor(ctx.sampleRate * 0.004)] += 0.5
      d[Math.floor(ctx.sampleRate * 0.009)] += 0.33
    }
    return buf
  }

  /** Carga y arranca un archivo. Si no existe todavía, no rompe nada: queda en silencio. */
  async playTrack(url: string | undefined) {
    if (!this.ctx) return false
    this.stopTrack()
    if (!url) return false

    const el = new Audio()
    el.crossOrigin = 'anonymous'
    el.src = url
    el.loop = false
    this.el = el

    try {
      const src = this.ctx.createMediaElementSource(el)
      this.elSource = src
      this.carSpeakerChain(src)
      await el.play()
      return true
    } catch {
      // todavía no hay audio para este disco
      this.el = null
      this.elSource = null
      return false
    }
  }

  stopTrack() {
    if (this.el) {
      this.el.pause()
      this.el.src = ''
      this.el = null
    }
    if (this.elSource) {
      try {
        this.elSource.disconnect()
      } catch {
        /* ya estaba desconectado */
      }
      this.elSource = null
    }
  }

  setPlaying(p: boolean) {
    if (!this.el) return
    if (p) void this.el.play().catch(() => {})
    else this.el.pause()
  }

  /** El volumen del equipo. La lluvia baja un poco cuando sube la música: es un auto chico. */
  setVolume(v: number, musicActive: boolean) {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    this.musicBus.gain.setTargetAtTime(musicActive ? v : 0, t, 0.08)
    this.rainDuck = musicActive ? 1 - v * 0.45 : 1
    this.aplicarLluvia(0.6)
  }

  get currentTime() {
    return this.el?.currentTime ?? 0
  }

  get hasAudio() {
    return !!this.el
  }

  /* ------------------------------------------------------- sonidos de interacción
   *
   * Sintetizados: son golpes cortos y conviene que cada uno salga distinto.
   *
   * Un objeto suena por lo que es. El plástico de una caja de CD es duro, hueco y
   * chico, así que su golpe es corto y agudo con un cuerpo resonante de unos
   * centímetros. El roce al sacarla de la fila es ruido filtrado que barre en
   * frecuencia mientras los cantos se tocan. La tapa del apoyabrazos es pesada y
   * acolchada: golpe sordo, casi todo por debajo de 200 Hz. Si los tres sonaran
   * parecido, los tres se leerían como "un clic de interfaz".
   */

  /** golpecito de plástico duro: levantar una caja de la fila */
  clickPlastic(vol = 1) {
    const c = this.ctx
    if (!c) return
    const t = c.currentTime
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.16 * vol, t + 0.002)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09)
    const bp = c.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = 2400 + Math.random() * 900
    bp.Q.value = 2.2
    const src = c.createBufferSource()
    src.buffer = this.noiseBuffer(0.12)
    src.connect(bp).connect(g).connect(this.master)
    // el cuerpo hueco de la caja: un tono corto que le da tamaño al golpe
    const osc = c.createOscillator()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(880 + Math.random() * 160, t)
    osc.frequency.exponentialRampToValueAtTime(420, t + 0.07)
    const og = c.createGain()
    og.gain.setValueAtTime(0.05 * vol, t)
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.08)
    osc.connect(og).connect(this.master)
    src.start(t)
    osc.start(t)
    osc.stop(t + 0.1)
  }

  /** roce: la caja saliendo de la fila, rozando a las vecinas */
  slide(vol = 1) {
    const c = this.ctx
    if (!c) return
    const t = c.currentTime
    const src = c.createBufferSource()
    src.buffer = this.noiseBuffer(0.4)
    const bp = c.createBiquadFilter()
    bp.type = 'bandpass'
    bp.Q.value = 1.1
    // el barrido en frecuencia es el gesto: empieza grave y se afina al salir
    bp.frequency.setValueAtTime(700, t)
    bp.frequency.exponentialRampToValueAtTime(2600, t + 0.26)
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.055 * vol, t + 0.05)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3)
    src.connect(bp).connect(g).connect(this.master)
    src.start(t)
    src.stop(t + 0.35)
  }

  /** golpe sordo: la tapa del apoyabrazos cerrando */
  thud(vol = 1) {
    const c = this.ctx
    if (!c) return
    const t = c.currentTime
    const osc = c.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(150, t)
    osc.frequency.exponentialRampToValueAtTime(52, t + 0.13)
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.22 * vol, t + 0.006)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22)
    osc.connect(g).connect(this.master)
    // el acolchado: una capa de ruido grave muy corta, el aire que se aplasta
    const src = c.createBufferSource()
    src.buffer = this.noiseBuffer(0.15)
    const lp = c.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 320
    const ng = c.createGain()
    ng.gain.setValueAtTime(0.09 * vol, t)
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.12)
    src.connect(lp).connect(ng).connect(this.master)
    osc.start(t)
    osc.stop(t + 0.25)
    src.start(t)
  }

  dispose() {
    for (const f of this.fondos) f.parar()
    this.fondos = []
    this.voces.clear()
    this.stopTrack()
    void this.ctx?.close()
    this.ctx = null
    /*
      Que se pueda volver a armar: en desarrollo React monta todo dos veces, y con
      `?auto=1` la escena arranca antes del segundo montaje. Sin esto el motor quedaba
      con el contexto cerrado y la escena muda.
    */
    this.started = false
  }
}

export const audio = new AudioEngine()

/**
 * Bajar la lluvia MIENTRAS CARGA, para que este cuando se entra.
 *
 * Las tres grabaciones pesan casi 5 MB y se pedian recien al entrar a la escena: en
 * una visita nueva eran varios segundos de silencio adentro del auto. Ahora se piden
 * desde la pantalla de carga, con prioridad baja para no demorar lo que la escena
 * necesita, y los elementos de audio las leen despues de la cache del navegador.
 */
export function precargarLluvia() {
  for (const nombre of ['techo', 'vidrio', 'calle']) {
    void fetch(`/audio/${nombre}.${EXT}`, { priority: 'low' } as RequestInit).catch(() => {})
  }
}
