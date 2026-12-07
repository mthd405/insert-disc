import { useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { ALBUMS, useStore } from '../state/store'
import { ENTORNOS } from './Lighting'

/**
 * Precalentar: pasar la escena por TODOS sus estados antes de que la vea nadie.
 *
 * ---------------------------------------------------------------------------
 * LO QUE DIJO LA MEDICIÓN
 *
 * El punto F1 del documento pide medir en vez de adivinar, y la medición
 * (`scene/Medidor.tsx`) dio esto, en milisegundos de CPU adentro del cuadro:
 *
 *     estado            cuadros   medio    peor     programas de shader
 *     cabina                 16     7.2    18.1     77
 *     consola                13    86.3  1016.1     83
 *     inspect                 7   278.9  1889.4    102
 *     inspect-abierta       434     9.2    20.0    102
 *
 * O sea: la escena anda a siete milisegundos por cuadro y no se traba NUNCA… salvo
 * exactamente dos cuadros, el de abrir el apoyabrazos y el de agarrar un disco. Y la
 * última columna cuenta la historia entera: abrir el apoyabrazos compila seis
 * programas nuevos y agarrar un disco compila diecinueve. A unos cien milisegundos
 * por programa, eso es todo el tirón. No hay nada más que optimizar: el resto de la
 * escena ya está dentro del presupuesto.
 *
 * ---------------------------------------------------------------------------
 * POR QUÉ LA VERSIÓN ANTERIOR NO ALCANZABA
 *
 * La anterior ADIVINABA cuáles eran los materiales caros y los compilaba a mano
 * —uno con refracción, un metal, un papel— sobre planos de un milímetro. Acertaba en
 * el más caro, que era la refracción, y por eso mejoró algo; pero quedaban
 * diecinueve programas sin compilar, porque un programa de three no sale del material
 * solo: sale de la combinación de ese material con las luces que hay, con si tiene
 * lightmap, con si la escena tiene niebla, con cuántas luces de área, con el mapa de
 * entorno… Escribir a mano esa combinatoria es imposible de mantener y, como se ve,
 * imposible de acertar.
 *
 * Lo que sí funciona es no adivinar: LLEVAR LA ESCENA A CADA ESTADO y dejar que
 * three compile lo que de verdad hace falta. Dos cuadros por estado —uno para que
 * React monte los objetos, otro para compilarlos— y listo.
 *
 * Durante el precalentado se fuerza visible TODO lo que esté montado, incluso lo que
 * está apagado: `compile()` recorre solo lo visible, así que un objeto montado pero
 * invisible —el disco suelto que llevás a la radio, por ejemplo— no compilaría nada
 * y el tirón volvería a aparecer justo cuando lo sacás de la caja.
 *
 * Esto corre detrás de la portada, que tapa la pantalla entera. El costo es un
 * segundo y pico de carga, que es exactamente lo que el documento autoriza en el
 * bloque I: "puede tardar lo que haga falta".
 */

/*
  Los estados, en orden. Se escriben con `setState` directo y no con las acciones del
  store a propósito: las acciones disparan sonido, y precalentar no tiene que sonar.
*/
/*
  DOS PASOS, NO SIETE. Y la razón es el tiempo de carga.

  Cuando esto eran siete estados encadenados, cada uno con su compilación, la carga
  tardaba casi treinta segundos. No porque compilar sea lento en total, sino porque
  compilar en SIETE TANDAS es mucho peor que en una: `compileAsync` le pide al driver
  que enlace los programas en sus propios hilos y después espera a que todos estén
  listos, así que siete tandas son siete esperas en serie, cada una con el peor
  programa de la tanda marcando el ritmo. En una sola tanda el driver enlaza los
  ciento treinta a la vez.

  Y los estados intermedios no hacían falta para nada: lo que se precalienta son los
  MATERIALES, no las poses. Alcanza con que todo esté montado al mismo tiempo, y el
  store lo permite — nada impide tener la consola abierta, un disco en la mano y la
  guantera abierta a la vez, aunque jugando nunca pase.

  El segundo paso existe por un solo motivo: `openDrawer` guarda UN valor, así que la
  guantera y la visera no pueden estar abiertas a la vez, y cada una tiene su propia
  fila de cajas.
*/
/*
  ES UNA FUNCION Y NO UNA CONSTANTE, Y LA RAZON ES EL ORDEN DE ARRANQUE.

  Adentro hay `ALBUMS[0].id`. `ALBUMS` ahora se reemplaza con los discos de verdad
  cuando llegan (ver data/albums.ts), y el cuerpo de un modulo corre al importarlo,
  o sea ANTES de eso. Escrito como constante, el precalentado se armaba con el id de
  un disco inventado, que despues no existe: se precalentaban los materiales de una
  tapa que nadie iba a ver y faltaba precalentar la de verdad.

  Llamandola cuando hace falta, lee la lista que de verdad va a usar la escena.
*/
/*
  DOC 12, H: las marcas `carga:*` (performance.mark) son para medir la carga desde
  afuera, en el build de produccion: dicen en que se van los segundos. No cuestan nada.
*/
const pasos = (): Record<string, unknown>[] => [
  {
    // el apoyabrazos abierto, con un disco resaltado (el hover tiene su variante)
    consoleOpen: true,
    hoverId: ALBUMS[0].id,
    luzConsola: true,
    // un disco en la mano, con la caja abierta: acá están los programas más caros
    view: 'inspect',
    inspectId: ALBUMS[0].id,
    caseOpen: true,
    // la guantera, con su propia fila
    openDrawer: 'glovebox',
    // el equipo encendido con un disco adentro: el display tiene material propio.
    // `playing` queda en false para no arrancar el audio.
    loadedId: ALBUMS[0].id,
    /*
      El disco en la ranura es OTRO disco, con sus propios materiales: va recortado
      por el frente del equipo, y un plano de recorte cambia la clave con la que
      three busca el programa, asi que no reusa el del disco de la mano. Sin esto,
      poner el primer CD compilaba tres programas y costaba 350 ms.
    */
    enRanura: ALBUMS[0].id,
    power: true,
    playing: false,
    dome: true,
  },
  // la visera, que no puede estar abierta al mismo tiempo que la guantera
  { openDrawer: 'visor', caseFlipped: true },
  /*
    LA FILA ENTERA, SIN NADA EN LA MANO.

    Con `inspectId` puesto, la caja de ESE disco no se dibuja: es la que tenes en la
    mano, asi que su hueco en la fila queda vacio. Y es la unica caja que entonces no
    se precalienta nunca —ni sus diez geometrias ni el material del canto de su
    disco—, que es precisamente lo que costaba 170 ms la primera vez que abrias el
    apoyabrazos. El apoyabrazos sigue abierto de los pasos anteriores; lo que cambia
    aca es que no hay disco en la mano y la fila esta completa.
  */
  { view: 'cabin', inspectId: null, caseOpen: false, discoEnMano: false },
]

/** el estado al que se vuelve cuando termina */
const LIMPIO: Record<string, unknown> = {
  consoleOpen: false,
  hoverId: null,
  luzConsola: false,
  view: 'cabin',
  inspectId: null,
  caseOpen: false,
  caseFlipped: false,
  openDrawer: null,
  loadedId: null,
  enRanura: null,
  power: false,
  playing: false,
  dome: false,
  hover: null,
}

const SALTEAR =
  typeof window !== 'undefined' && new URLSearchParams(location.search).has('auto')

/** candado de pagina: el precalentado corre una sola vez, no una por montaje */
let corriendo = false

/**
 * Cortar el precalentado por las malas.
 *
 * Lo llama el perro guardian de la pantalla de carga cuando decide que ya espero
 * suficiente. Importa que exista y no sea solo "dejar de esperar": mientras compila,
 * el precalentado tiene casi todas las mallas APAGADAS —compila de a diez— asi que si
 * la escena se muestra en ese momento sin avisarle, lo que se ve es negro. Con esto
 * el bucle se entera, enciende todo y se va.
 */
let abortado = false

export function abortarPrecalentado() {
  abortado = true
}

/*
  SE ESTA PRECALENTANDO. Lo leen los objetos que se apagan a si mismos cuadro a cuadro
  (el disco de la ranura, que su `useFrame` esconde mientras esta adentro del equipo):
  el bucle de abajo prende mallas, pero un GRUPO apagado esconde a sus hijos, y lo
  tienen que DIBUJAR, no solo compilar. `compile()` no mira los planos de recorte del
  material —arma la clave del programa con los del estado global, que son cero—, asi
  que el disco recortado por el frente compila de verdad recien la primera vez que se
  dibuja. Era el tiron de 350 ms al poner el primer CD (doc 09, encontrado por la
  prueba del flujo).
*/
let precalentando = false
export const estaPrecalentando = () => precalentando

export function Precalentar({ onListo }: { onListo?: (paso: number, total: number) => void }) {
  /*
    EL AVISO VA EN UNA REF, Y ESTO NO ES UN DETALLE: ES EL BUG QUE DEJABA LA CARGA
    COLGADA PARA SIEMPRE.

    `onListo` llega como una función escrita en el JSX de Scene, así que es una
    función NUEVA en cada render. Si está en las dependencias del efecto, el efecto se
    vuelve a correr cada vez que Scene se redibuja — y el precalentado arranca de
    cero.

    Y Scene se redibuja por culpa del propio precalentado: al llevar la escena al
    estado "disco puesto" cambia `loadedId` y `power`, que son dos cosas a las que
    `useAudio` está suscrito allá arriba en App. App se redibuja, Scene con ella,
    nueva función, efecto de nuevo, precalentado de cero. Un bucle perfecto: el
    progreso subía, volvía a bajar y la carga no terminaba nunca.

    Con la función guardada en una ref, el efecto depende solo del renderer, la escena
    y la cámara, que no cambian. Corre una vez y termina.
  */
  const avisar = useRef(onListo)
  avisar.current = onListo

  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)

  useEffect(() => {
    // la tabla de estados se arma ACA, cuando la lista de discos ya es la definitiva
    const PASOS = pasos()
    /*
      UNA SOLA VEZ POR CARGA, y no una por montaje.

      En desarrollo React monta los efectos dos veces a propósito, para que se note
      cuando un efecto no sabe limpiarse. Acá eso dejaba dos precalentados corriendo
      a la vez, cada uno llevando la escena a un estado distinto: el que terminaba
      segundo pisaba el estado limpio del primero y la escena arrancaba en
      inspección, con un disco en la mano. Lo vi pasar tal cual.

      No alcanza con la bandera `vivo` del cierre, porque el que sobra ya aplicó su
      estado antes de que lo cancelen. Un candado de módulo sí: el precalentado es un
      trabajo de la PÁGINA, no del componente.

      Ojo con el candado: tiene que SOLTARSE si el montaje que lo tomó se va sin
      terminar, que es justamente lo que hace React en desarrollo. Si no, el primer
      montaje lo toma, lo cancelan enseguida, y el segundo —el que de verdad queda—
      se encuentra la puerta cerrada y no precalienta nada. Pasó: el logo de carga se
      quedaba clavado en el 45 %, que es donde termina la descarga y empieza el
      precalentado.
    */
    /*
      `?auto=1` saltea el precalentado entero.

      Es la bandera de captura: lleva directo a la cabina, sin logo y sin esperar. Y
      tiene que saltear TAMBIÉN el precalentado, no solo el logo — si no, la escena
      arranca pasando sola por todos los estados (la consola abierta, un disco en la
      mano, la contratapa) y cualquier captura sale en el medio de eso. Me pasó.

      El precio es que con esta bandera las transiciones tienen el tirón que el
      bloque F vino a sacar. Está bien: es para mirar cuadros fijos, no para probar
      la escena.
    */
    if (SALTEAR) {
      avisar.current?.(PASOS.length, PASOS.length)
      return
    }

    if (corriendo) return
    corriendo = true

    let vivo = true
    let completo = false

    /*
      Esperar cuadros de verdad y no un setTimeout: lo que hace falta es que React
      MONTE los objetos, y React monta cuando le toca, no cuando pasa un tiempo. Tres
      cuadros alcanzan de sobra; con uno solo no alcanzaba, y la medición lo mostró
      —después de precalentar, abrir el apoyabrazos seguía compilando veintidós
      programas, porque `compile()` llegaba a una escena que todavía no tenía montada
      la fila de diecinueve cajas.
    */
    const esperar = (n: number) =>
      new Promise<void>((listo) => {
        let quedan = n
        /*
          Cuadro o temporizador, lo que llegue primero.

          `requestAnimationFrame` es lo correcto —lo que hace falta es que React MONTE
          los objetos, y eso ocurre entre cuadros— pero un navegador suspende los
          cuadros de una pestaña que no se ve. Si alguien abre la escena en una
          pestaña de fondo y se va a hacer otra cosa, el precalentado se quedaría
          esperando un cuadro que no va a llegar y la carga no terminaría nunca.
          Medido acá mismo: en el panel de fondo el precalentado se cortaba a los
          sesenta y nueve programas de ciento treinta y dos, y los tirones volvían.

          React no usa los cuadros para su propio trabajo, así que con el temporizador
          alcanza: el montaje pasa igual.
        */
        const pedir = (f: () => void) => {
          let hecho = false
          const una = () => {
            if (hecho) return
            hecho = true
            f()
          }
          requestAnimationFrame(una)
          setTimeout(una, 60)
        }
        const paso = () => {
          if (!vivo) return listo()
          if (--quedan <= 0) return listo()
          pedir(paso)
        }
        pedir(paso)
      })

    /*
      POR LOTES, Y ESTE ES EL CORAZON DEL ASUNTO.

      Compilar los shaders que esta escena necesita cuesta lo que cuesta: son unos
      ciento treinta programas, cada uno con clearcoat, tres luces de area, lightmap y
      el parche triplanar encima, y entre compilar y enlazar se van entre diez y
      veinte segundos. Eso no se puede evitar — se paga al cargar o se paga en forma
      de tirones la primera vez que tocas cada cosa, y el documento eligio al cargar.

      Lo que SI se puede evitar es pagarlo de una sola vez. `gl.compile()` sobre la
      escena entera es un bloque sincronico de quince segundos: el navegador no pinta,
      el logo no se llena, y lo unico que ve el que esta del otro lado es una pantalla
      congelada. Santi lo vio y lo llamo por su nombre: "se me trabo en la carga". No
      estaba trabado, estaba compilando — pero si no se nota la diferencia, es lo
      mismo.

      Entonces se compila de a lotes. `compile()` recorre solo lo visible, asi que
      alcanza con apagar todo, encender un punado de mallas, compilar ese punado y
      pasar al siguiente, dejando un cuadro libre en el medio para que el navegador
      pinte. El total es el mismo; la diferencia es que el logo se llena de verdad y
      la pagina sigue viva.
    */
    const compilarPorLotes = async (desde: number, hasta: number) => {
      const mallas: THREE.Object3D[] = []
      const apagadas: THREE.Object3D[] = []
      const culling: boolean[] = []
      scene.traverse((o) => {
        if (!(o as THREE.Mesh).isMesh) return
        mallas.push(o)
        culling.push(o.frustumCulled)
        /*
          SIN RECORTE POR CAMPO DE VISION MIENTRAS SE PRECALIENTA, y es la mitad que
          faltaba.

          Compilar el programa no sube nada a la placa: la geometria se sube la
          primera vez que el objeto se DIBUJA, y lo mismo las texturas. Un objeto que
          queda fuera del campo de vision no se dibuja nunca, asi que no se subia:
          la fila de diecinueve cajas del apoyabrazos esta a la altura del codo,
          abajo y atras de donde mira la camara al arrancar, y por eso seguia
          costando 180 ms abrirla por primera vez aunque estuviera montada y
          compilada. Sesenta y dos geometrias y cuatro texturas, todas juntas, en el
          cuadro en que se abre.

          Apagando el recorte durante el precalentado, cada lote se dibuja aunque
          este fuera de cuadro —son diez mallas por vez, no cuesta nada— y sube lo
          suyo. Se devuelve como estaba en el `finally`, igual que la visibilidad.
        */
        o.frustumCulled = false
        // Lo que esta apagado tambien hay que compilarlo: lo mas caro de todo es el
        // disco suelto que se lleva hasta la radio, y vive apagado hasta que lo sacas.
        if (!o.visible) apagadas.push(o)
      })

      const LOTE = 10
      precalentando = true
      try {
        for (let i = 0; i < mallas.length; i += LOTE) {
          if (!vivo || abortado) return
          for (const m of mallas) m.visible = false
          for (let k = i; k < Math.min(i + LOTE, mallas.length); k++) mallas[k].visible = true
          /*
            compileAsync cuando el navegador tiene KHR_parallel_shader_compile.

            La diferencia esta en el ENLAZADO, que es la mitad cara de compilar un
            shader. Sin la extension, `linkProgram` bloquea hasta terminar; con ella,
            el driver enlaza en sus propios hilos y uno pregunta despues si ya esta.
            Como aca ademas se compila de a diez mallas, la espera de cada tanda es
            corta y el hilo principal queda libre para pintar entre una y otra.

            Si la extension no esta, three cae solo en una espera por temporizador y
            el resultado es el mismo que `compile()`, nada mas que sin bloquear de
            golpe. Por eso no hace falta preguntar: se pide siempre el asincronico.
          */
          await gl.compileAsync(scene, camera)
          // un cuadro libre: es lo que le permite al navegador pintar el logo
          await esperar(1)
          /*
            Tope en 99, y no es cosmetico: el 100 es la SENAL de que la escena esta
            lista (`onListo` llama a `start()` cuando paso === total). Los lotes del
            ultimo paso llegaban a 100 solos, asi que el logo se levantaba mientras
            todavia faltaban la compilada final y la limpieza del estado — y esa
            limpieza pisa lo que el que esta mirando haya tocado en el medio.
          */
          avisar.current?.(
            Math.min(99, Math.round((desde + ((i + LOTE) / mallas.length) * (hasta - desde)) * 100)),
            100,
          )
        }
      } finally {
        /*
          Pase lo que pase, la visibilidad vuelve a donde estaba. Va en un `finally`
          y no al final del bucle porque hay tres formas de salir de acá —terminar,
          que desmonten el componente, y que el perro guardian corte— y en dos de
          ellas el bucle no llega al final. Dejar la escena con nueve de cada diez
          mallas apagadas es dejarla negra.
        */
        precalentando = false
        for (const m of mallas) m.visible = true
        for (const m of apagadas) m.visible = false
        for (let i = 0; i < mallas.length; i++) mallas[i].frustumCulled = culling[i]
      }
    }

    const correr = async () => {
      /*
        Esperar a que esten las imagenes de los discos ANTES de compilar.

        Si no, `compile()` recorre una escena donde las tapas todavia no llegaron, no
        encuentra texturas que subir, y cada una se sube en el primer cuadro en que se
        ve. Medido: eso era un cuadro de 115 ms la primera vez que se abre el
        apoyabrazos, contra 6,7 las veces siguientes. Ver `precargarArte`.
      */
      performance.mark('carga:precalentar')
      /*
        DOC 12, H: el arte de los discos ya no se espera aca. Se baja y se sube en
        segundo plano despues de entrar (ver data/arte.ts): el programa de shader de
        una tapa es el mismo con imagen o sin ella, asi que compilar no la necesita.
      */

      /*
        Y ESPERAR A QUE EXISTAN LOS MAPAS DE ENTORNO, que es lo mismo pero con shaders.

        `InspectView` cambia `scene.environment` al set de producto cuando entras a
        mirar un disco, pero solo si ese mapa ya existe: lo arma la sonda, en el
        cuadro 25. Si el precalentado llegaba antes, el paso de "disco en la mano" se
        compilaba con el entorno de la CIUDAD puesto, y las variantes con el del
        estudio no se compilaban nunca. Despues, la primera vez que agarrabas un disco
        de verdad, se compilaban las trece de golpe.

        Medido con la prueba del flujo, primer disco contra segundo:

            primero   1458 ms   +13 programas   +1 textura
            segundo    215 ms     0 programas    0 texturas

        Trece programas en un cuadro son un segundo y medio de pantalla congelada, y
        caen justo cuando la camara arranca a moverse hacia el disco: el peor momento
        posible. El tope de espera es generoso pero existe, porque un precalentado que
        no termina es una pantalla de carga que no se levanta.
      */
      const hayEntornos = async () => {
        const fin = performance.now() + 8000
        while (performance.now() < fin) {
          if (ENTORNOS.estudio && ENTORNOS.ciudad) return true
          await new Promise((r) => setTimeout(r, 50))
          if (!vivo || abortado) return false
        }
        return false
      }
      await hayEntornos()
      performance.mark('carga:entornos')
      if (abortado) return


      /*
        EL CUADRO COMPLETO, QUE ES OTRA COSA QUE COMPILAR.

        `compilarPorLotes` dibuja de a diez mallas, y asi cada material se compila
        y cada geometria se sube. Pero se dibuja en un cuadro que no es el cuadro de
        verdad: hay diez objetos y nada mas. Lo que falta son los programas que
        dependen de COMO queda el material cuando esta todo junto —three tiene una
        variante distinta segun el material sea opaco o no, y eso se resuelve al
        armar el cuadro—, y esos se compilaban igual la primera vez que abrias el
        apoyabrazos: un programa y 180 ms.

        Entonces, despues de compilar, unos cuadros enteros: todo encendido, sin
        recorte por campo de vision, como se va a ver de verdad. Son seis cuadros.
      */
      const asentar = async () => {
        const mallas: THREE.Object3D[] = []
        const culling: boolean[] = []
        scene.traverse((o) => {
          if (!(o as THREE.Mesh).isMesh) return
          mallas.push(o)
          culling.push(o.frustumCulled)
          o.frustumCulled = false
        })
        try {
          await esperar(6)
        } finally {
          for (let i = 0; i < mallas.length; i++) mallas[i].frustumCulled = culling[i]
        }
      }

      for (let i = 0; i < PASOS.length; i++) {
        if (!vivo) return
        useStore.setState(PASOS[i] as never)
        // un aviso apenas se aplica el estado: el perro guardian de la pantalla de
        // carga mira si el progreso AVANZA, y montar el estado ya es avanzar
        avisar.current?.(Math.min(99, Math.round((i / PASOS.length) * 100) + 1), 100)
        /*
          Ocho cuadros y no tres. El primer paso monta diecinueve cajas de CD de
          golpe, y React las monta de a poco: con tres cuadros, `compile()` llegaba a
          una fila a medio armar y las texturas que faltaban se subian despues, la
          primera vez que abrias el apoyabrazos. Medido: 337 ms y 25 texturas en un
          cuadro.
        */
        await esperar(8)
        if (!vivo || abortado) return
        await compilarPorLotes(i / PASOS.length, (i + 1) / PASOS.length)
        if (!vivo || abortado) return
        await asentar()
        performance.mark(`carga:paso${i}`)
        if (!vivo || abortado) return
      }
      /*
        Y UNA COMPILADA ENTERA AL FINAL, sobre la escena ya limpia.

        Compilar de a diez mallas mantiene viva la pagina, pero se deja cosas: medido,
        una compilada de la escena COMPLETA justo despues arma catorce programas mas
        que los lotes no habian armado. Uno de ellos es el canto del disco dentro de
        la caja, y es el que hacia que abrir el apoyabrazos por primera vez costara
        180 ms.

        No se reemplazan los lotes por esto: los lotes son los que le dan aire al
        navegador durante el grueso del trabajo. Esto es el barrido final, con casi
        todo ya compilado, asi que es corto.
      */
      useStore.setState(LIMPIO as never)
      await esperar(2)
      if (!vivo || abortado) return
      await gl.compileAsync(scene, camera)
      if (!vivo || abortado) return
      await asentar()
      completo = true
      performance.mark('carga:fin')
      avisar.current?.(100, 100)
    }

    void correr()
    return () => {
      vivo = false
      if (!completo) corriendo = false
      /*
        Si lo cortan a mitad de camino, la escena queda en el estado del ultimo paso
        —la consola abierta, un disco en la mano, lo que sea—. Dejarla asi seria
        arrancar en cualquier lado. Limpiar en la salida cuesta nada y es lo unico
        que garantiza que la escena empiece donde tiene que empezar.
      */
      useStore.setState(LIMPIO as never)
    }
  }, [gl, scene, camera])

  return null
}
