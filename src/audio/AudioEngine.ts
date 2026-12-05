/**
 * Audio.
 *
 * Dos cosas pasan acá, y la segunda es la que hace la mitad del realismo de toda la escena.
 *
 * 1. La lluvia está SINTETIZADA, no es un sample. Tres capas de ruido filtrado más gotas
 *    sueltas disparadas al azar. Así no hay loop que se note (un loop de lluvia de 10
 *    segundos se escucha repetir a los 30) y no hay que bajar ningún archivo.
 *
 * 2. La música pasa por un parlante de puerta de auto del 94 antes de llegarte. Sin graves
 *    debajo de 110 Hz, sin agudos arriba de 12 kHz, con el pico áspero en 2.5 kHz que tienen
 *    los parlantes baratos, un poco de saturación y el reverb corto de un habitáculo chico.
 *    Si la música sale limpia de los parlantes, no estás en un auto: estás con auriculares
 *    mirando un render. Esto es lo que más barato convence.
 */

export class AudioEngine {
  ctx: AudioContext | null = null

  private master!: GainNode
  private rainBus!: GainNode
  /** cuánto suena la lluvia, aparte de la música (punto H3 del documento) */
  private rainNivel = 0.75
  /** cuanto la baja la musica: 1 sin musica, 1 - 0,45 v con el equipo sonando */
  private rainDuck = 1
  private musicBus!: GainNode

  private rainNodes: AudioBufferSourceNode[] = []
  private dropTimer: number | null = null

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
    this.rainBus.connect(this.master)

    this.musicBus = this.ctx.createGain()
    this.musicBus.gain.value = 0
    this.musicBus.connect(this.master)

    this.buildRain()

    // entra de a poco, no de golpe
    // si ya estaba silenciado antes de que exista el contexto, no sube
    this.master.gain.linearRampToValueAtTime(this.silenciado ? 0 : 1, this.ctx.currentTime + 2.2)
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
    if (!this.ctx || this.ctx.state !== 'suspended') return
    void this.ctx.resume()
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

  private noiseBuffer(seconds: number, pink = false) {
    const ctx = this.ctx!
    const len = Math.floor(ctx.sampleRate * seconds)
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const d = buf.getChannelData(0)

    if (!pink) {
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
    } else {
      // ruido rosa por el método de Voss: suena mucho más a lluvia que el blanco
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1
        b0 = 0.99886 * b0 + w * 0.0555179
        b1 = 0.99332 * b1 + w * 0.0750759
        b2 = 0.969 * b2 + w * 0.153852
        b3 = 0.8665 * b3 + w * 0.3104856
        b4 = 0.55 * b4 + w * 0.5329522
        b5 = -0.7616 * b5 - w * 0.016898
        d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11
        b6 = w * 0.115926
      }
    }
    return buf
  }

  private layer(buf: AudioBuffer, type: BiquadFilterType, freq: number, q: number, gain: number) {
    const ctx = this.ctx!
    const src = ctx.createBufferSource()
    src.buffer = buf
    src.loop = true

    const f = ctx.createBiquadFilter()
    f.type = type
    f.frequency.value = freq
    f.Q.value = q

    const g = ctx.createGain()
    g.gain.value = gain

    src.connect(f).connect(g).connect(this.rainBus)
    src.start()
    this.rainNodes.push(src)
    return g
  }

  private buildRain() {
    const pink = this.noiseBuffer(6, true)
    const white = this.noiseBuffer(5)

    // el siseo general del agua cayendo
    const hiss = this.layer(white, 'bandpass', 2400, 0.6, 0.11)
    // el cuerpo de la lluvia sobre el vidrio
    this.layer(pink, 'bandpass', 900, 0.8, 0.3)
    // el retumbe grave sobre el techo de chapa
    this.layer(pink, 'lowpass', 260, 0.9, 0.42)

    // rachas: la lluvia no es constante, sube y baja
    const ctx = this.ctx!
    const lfo = ctx.createOscillator()
    lfo.frequency.value = 0.055
    const lfoGain = ctx.createGain()
    lfoGain.gain.value = 0.045
    lfo.connect(lfoGain).connect(hiss.gain)
    lfo.start()

    this.scheduleDrops()
  }

  /** Gotas gordas sueltas sobre la chapa. Es el detalle que delata que no es un loop. */
  private scheduleDrops() {
    const ctx = this.ctx!
    const tick = () => {
      const n = 1 + Math.floor(Math.random() * 3)
      for (let i = 0; i < n; i++) {
        const t = ctx.currentTime + Math.random() * 0.9
        const src = ctx.createBufferSource()
        src.buffer = this.noiseBuffer(0.05)

        const f = ctx.createBiquadFilter()
        f.type = 'bandpass'
        f.frequency.value = 500 + Math.random() * 2600
        f.Q.value = 3 + Math.random() * 7

        const g = ctx.createGain()
        const amp = 0.04 + Math.random() * 0.1
        g.gain.setValueAtTime(0, t)
        g.gain.linearRampToValueAtTime(amp, t + 0.004)
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05 + Math.random() * 0.12)

        src.connect(f).connect(g).connect(this.rainBus)
        src.start(t)
        src.stop(t + 0.3)
      }
      this.dropTimer = window.setTimeout(tick, 350 + Math.random() * 500)
    }
    tick()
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
   * Todo sintetizado, como la lluvia: ni un sample.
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

  /**
   * Un auto que pasa.
   *
   * El efecto Doppler no es un adorno: es la única razón por la que el oído sabe que
   * algo pasó AL LADO y no de frente. Mientras se acerca, las ondas llegan apretadas
   * y el sonido sube; cuando se aleja, se estiran y baja. El salto ocurre justo en el
   * punto más cercano, y es brusco: por eso el barrido de frecuencia está partido en
   * dos tramos con un quiebre en el medio y no es una rampa suave.
   *
   * El sonido en sí son dos capas, que es de lo que está hecho un auto pasando sobre
   * asfalto mojado: el ruido de los neumáticos desplazando agua (ruido de banda ancha,
   * agudo) y el motor (ruido grave, filtrado bajo). En lluvia la primera domina.
   *
   * `lado` va de -1 a 1 y es por dónde pasa. La panoramización recorre el estéreo
   * durante la pasada, que es lo que termina de ubicarlo en el espacio.
   */
  passBy(lado = -1, velocidad = 1, lejania = 1) {
    const c = this.ctx
    if (!c) return
    const t = c.currentTime
    const dur = 1.9 / velocidad
    const cerca = t + dur * 0.45        // el momento del paso

    const g = c.createGain()
    const pan = c.createStereoPanner()
    g.connect(pan).connect(this.master)

    // sube al acercarse y cae al alejarse, con el pico en el punto mas cercano
    const vol = 0.085 / (0.6 + lejania)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(vol, cerca)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)

    // la panoramica cruza: se acerca por un lado y se va por el otro
    pan.pan.setValueAtTime(lado * 0.85, t)
    pan.pan.linearRampToValueAtTime(-lado * 0.85, t + dur)

    // neumaticos sobre agua
    const neu = c.createBufferSource()
    neu.buffer = this.noiseBuffer(dur + 0.3)
    const bp = c.createBiquadFilter()
    bp.type = 'bandpass'
    bp.Q.value = 0.7
    bp.frequency.setValueAtTime(900, t)
    bp.frequency.linearRampToValueAtTime(1500, cerca)      // acercandose: sube
    bp.frequency.linearRampToValueAtTime(620, t + dur)     // alejandose: cae
    neu.connect(bp).connect(g)

    // motor
    const mot = c.createBufferSource()
    mot.buffer = this.noiseBuffer(dur + 0.3)
    const lp = c.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(210, t)
    lp.frequency.linearRampToValueAtTime(330, cerca)
    lp.frequency.linearRampToValueAtTime(150, t + dur)
    const mg = c.createGain()
    mg.gain.value = 0.55
    mot.connect(lp).connect(mg).connect(g)

    neu.start(t)
    mot.start(t)
    neu.stop(t + dur + 0.2)
    mot.stop(t + dur + 0.2)
  }

  dispose() {
    if (this.dropTimer) clearTimeout(this.dropTimer)
    this.rainNodes.forEach((n) => {
      try {
        n.stop()
      } catch {
        /* ya parado */
      }
    })
    this.stopTrack()
    void this.ctx?.close()
  }
}

export const audio = new AudioEngine()
