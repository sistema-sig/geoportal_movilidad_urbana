<template>
  <div class="app">
    <aside class="panel">
      <h1>🚌 Rutas de Minibuses — Oruro</h1>
      <!-- Sesión de usuario -->
      <div class="sesion">
        <template v-if="usuarioNombre">
          <span>👤 {{ usuarioNombre }}</span>
          <button class="link-sesion" @click="cerrarSesionUsuario">Salir</button>
        </template>
        <button v-else class="link-sesion" @click="mostrarAuth = true">Iniciar sesión</button>
      </div>

      <button class="btn-reporte" @click="intentarReportar">📢 Reportar un bloqueo</button>

      <div v-if="modoReporte" class="reporte-box">
        <p class="hint">{{ reporteCoord ? '✅ Ubicación marcada.' : '📍 Haz clic en el mapa donde está el bloqueo.' }}</p>
        <input v-model="reporteMotivo" placeholder="¿Qué pasa? (ej: Marcha)" class="campo-r" />
        <textarea v-model="reporteDesc" placeholder="Detalles (opcional)" class="campo-r" rows="2"></textarea>
        <button class="btn-enviar" @click="enviarReporte" :disabled="!reporteCoord || !reporteMotivo">Enviar</button>
        <button class="btn-cancelar-r" @click="cancelarReporte">Cancelar</button>
      </div>
      <button class="btn-admin" @click="mostrarAdmin = true">⚙️ Administrar</button>
      
      <!-- Estadísticas -->
      <div v-if="stats" class="stats">
        <div class="stat"><b>{{ stats.totalRutas }}</b><span>Rutas</span></div>
        <div class="stat"><b>{{ stats.totalParadas }}</b><span>Paradas</span></div>
        <div class="stat"><b>{{ stats.longitudTotalKm }}</b><span>km de red</span></div>
      </div>

      <div class="buscador">
        <input v-model="termino" @keyup.enter="buscar" placeholder="Buscar línea (ej: 110, Aurora...)" />
        <button @click="buscar">Buscar</button>
      </div>

      <div class="filtro-op">
        <label>Operador:</label>
        <select v-model="operadorSel" @change="filtrarOperador">
          <option value="">Todos</option>
          <option v-for="op in operadores" :key="op" :value="op">{{ op }}</option>
        </select>
      </div>

      <button class="btn-reset" @click="cargarTodo">↻ Mostrar todas</button>

      <div class="filtro-op">
        <label>🏛️ ¿Cómo llego a...?</label>
        <select v-model="lugarSel" @change="irALugar">
          <option value="">Elige un lugar turístico</option>
          <option v-for="l in lugares" :key="l.id" :value="l.id">{{ l.nombre }}</option>
        </select>
      </div>

      <!-- Modo origen-destino -->
      <div class="od-box">
        <h2>📍 ¿Qué línea tomo?</h2>
        <p class="od-hint">{{ mensajeOD }}</p>
        <div class="od-puntos">
          <span :class="{ ok: origen }">🟢 Origen {{ origen ? '✓' : '' }}</span>
          <span :class="{ ok: destino }">🔴 Destino {{ destino ? '✓' : '' }}</span>
        </div>
        <label class="od-radio">
          Radio de búsqueda: {{ radio }} m
          <input type="range" min="100" max="800" step="50" v-model.number="radio" />
        </label>
        <button class="btn-od" @click="reiniciarOD">Reiniciar puntos</button>
      </div>

      <!-- Clasificación de resultados -->
      <div v-if="hayClasificacion" class="clasif">
        <div v-if="clasificacion.directas.length" class="grupo">
          <h3 class="grupo-titulo directa">✅ Directas ({{ clasificacion.directas.length }})</h3>
          <ul class="lista">
            <li v-for="r in clasificacion.directas" :key="'d'+r.id" @click="resaltarUna(r)">
              <span class="badge">{{ r.ref }}</span><span class="nombre">{{ r.name }}</span>
            </li>
          </ul>
        </div>

        <div v-if="clasificacion.cercaOrigen.length" class="grupo">
          <h3 class="grupo-titulo origen">🟢 Cerca del origen ({{ clasificacion.cercaOrigen.length }})</h3>
          <ul class="lista">
            <li v-for="r in clasificacion.cercaOrigen" :key="'o'+r.id" @click="resaltarUna(r)">
              <span class="badge">{{ r.ref }}</span><span class="nombre">{{ r.name }}</span>
            </li>
          </ul>
        </div>

        <div v-if="clasificacion.cercaDestino.length" class="grupo">
          <h3 class="grupo-titulo destino">🔴 Cerca del destino ({{ clasificacion.cercaDestino.length }})</h3>
          <ul class="lista">
            <li v-for="r in clasificacion.cercaDestino" :key="'de'+r.id" @click="resaltarUna(r)">
              <span class="badge">{{ r.ref }}</span><span class="nombre">{{ r.name }}</span>
            </li>
          </ul>
        </div>

        <div v-if="clasificacion.sentidoInverso.length" class="grupo">
          <h3 class="grupo-titulo inverso">↩️ Sentido contrario ({{ clasificacion.sentidoInverso.length }})</h3>
          <ul class="lista">
            <li v-for="r in clasificacion.sentidoInverso" :key="'inv'+r.id" @click="resaltarUna(r)">
              <span class="badge">{{ r.ref }}</span><span class="nombre">{{ r.name }}</span>
            </li>
          </ul>
        </div>
      </div>

      <!-- Lista normal -->
      <div v-else>
        <p class="contador">{{ rutasVisibles.length }} rutas mostradas</p>
        <ul class="lista">
          <li v-for="r in rutasVisibles" :key="r.id" @click="resaltarUna(r)" :class="{ activa: rutaActiva === r.id }">
            <span class="badge">{{ r.ref }}</span>
            <span class="nombre">{{ r.name }}<small v-if="r.longitudKm" class="km">{{ r.longitudKm }} km</small></span>
          </li>
        </ul>
      </div>
    </aside>

    <div id="map"></div>

    <AdminLugares
      v-if="mostrarAdmin"
      :clickCoord="ultimoClick"
      :modoDibujo="modoDibujoBloqueo"
      :puntosDibujados="puntosDibujo.length"
      :recargarBloqueos="señalRecargarBloqueos"
      @cerrar="mostrarAdmin = false"
      @actualizado="recargarLugares"
      @ver-lugar="(l) => { lugarSel = l.id; irALugar() }"
      @iniciar-dibujo="iniciarDibujoBloqueo"
      @cancelar-dibujo="cancelarDibujo"
      @guardar-bloqueo="guardarBloqueo"
      @bloqueo-cambiado="cargarBloqueos"
      @ver-reporte="verReporteEnMapa"
    />
    <UsuarioAuth
      v-if="mostrarAuth"
      @cerrar="mostrarAuth = false"
      @logueado="onUsuarioLogueado"
    />
  </div>
</template>

<script setup>
import { ref, onMounted, watch, computed } from 'vue'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import AdminLugares from '@/components/AdminLugares.vue'
import UsuarioAuth from '@/components/UsuarioAuth.vue'

const mostrarAuth = ref(false)
const usuarioNombre = ref(localStorage.getItem('user_nombre') || '')
const modoReporte = ref(false)
const reporteCoord = ref(null)
const reporteMotivo = ref('')
const reporteDesc = ref('')
let marcadorReporte = null
const API = 'http://localhost:3001/api'

const mostrarAdmin = ref(false)
const ultimoClick = ref(null)
let map
let capaRutas = null
let capaParadas = null
let capaBloqueos = null
let marcadorOrigen = null
let marcadorDestino = null
let circuloOrigen = null
let circuloDestino = null
let capaParadasCercanas = null
let capaTransbordo = null
let marcadorLugar = null
let circuloLugar = null
let marcadoresBus = []
let animacionesBus = []
let capaDibujo = null
let capaFerias = null
let capaIncidencias = null
let capaOcupaciones = null
let marcadorReporteVisto = null
const señalRecargarBloqueos = ref(0)
const termino = ref('')
const rutasVisibles = ref([])
const rutaActiva = ref(null)
const radio = ref(400)
const stats = ref(null)
const operadores = ref([])
const operadorSel = ref('')
const lugares = ref([])
const lugarSel = ref('')
const origen = ref(null)
const destino = ref(null)
const mensajeOD = ref('Haz clic en el mapa para marcar tu ORIGEN.')
const clasificacion = ref({ directas: [], cercaOrigen: [], cercaDestino: [], sentidoInverso: [] })

// Bloqueos
const modoDibujoBloqueo = ref(false)
const puntosDibujo = ref([])

const colores = ['#e6194B','#3cb44b','#4363d8','#f58231','#911eb4','#46f0f0','#f032e6','#bcf60c','#fabebe','#008080']

const hayClasificacion = computed(() =>
  clasificacion.value.directas.length || clasificacion.value.cercaOrigen.length ||
  clasificacion.value.cercaDestino.length || clasificacion.value.sentidoInverso.length
)

function dibujarRutas(geojson) {
  if (capaRutas) map.removeLayer(capaRutas)
  let i = 0
  capaRutas = L.geoJSON(geojson, {
    style: () => ({ color: colores[i++ % colores.length], weight: 3, opacity: 0.8 }),
    onEachFeature: (f, layer) => {
      const p = f.properties
      layer.bindPopup(`<b>Línea ${p.ref}</b><br>${p.name}<br><small>${p.operador || ''}</small>` +
        (p.longitudKm ? `<br><small>📏 ${p.longitudKm} km</small>` : ''))
    },
  }).addTo(map)
  rutasVisibles.value = geojson.features.map((f) => f.properties)
}

async function cargarTodo() {
  termino.value = ''
  operadorSel.value = ''
  rutaActiva.value = null
  clasificacion.value = { directas: [], cercaOrigen: [], cercaDestino: [], sentidoInverso: [] }
  const res = await fetch(`${API}/rutas`)
  dibujarRutas(await res.json())
}

async function filtrarOperador() {
  rutaActiva.value = null
  const url = operadorSel.value ? `${API}/rutas?operador=${encodeURIComponent(operadorSel.value)}` : `${API}/rutas`
  dibujarRutas(await (await fetch(url)).json())
}

async function buscar() {
  if (!termino.value.trim()) return cargarTodo()
  const geojson = await (await fetch(`${API}/rutas/buscar?q=${encodeURIComponent(termino.value)}`)).json()
  dibujarRutas(geojson)
  if (geojson.features.length) map.fitBounds(L.geoJSON(geojson).getBounds(), { padding: [40, 40] })
}

async function recargarLugares() {
  lugares.value = (await (await fetch(`${API}/lugares`)).json()).lugares
}
function verReporteEnMapa(r) {
  if (marcadorReporteVisto) map.removeLayer(marcadorReporteVisto)
  marcadorReporteVisto = L.marker([r.lat, r.lng])
    .addTo(map)
    .bindPopup(`📢 <b>Reporte:</b> ${r.motivo}<br><small>${r.descripcion || ''}</small><br><small>👤 ${r.usuario_nombre || 'Anónimo'}</small>`)
    .openPopup()
  map.setView([r.lat, r.lng], 16)
}
function resaltarUna(r) {
  rutaActiva.value = r.id
  fetch(`${API}/rutas/buscar?q=${encodeURIComponent(r.ref)}`).then((res) => res.json()).then((geojson) => {
    const sola = { type: 'FeatureCollection', features: geojson.features.filter((f) => f.properties.id === r.id) }
    if (capaRutas) map.removeLayer(capaRutas)
    capaRutas = L.geoJSON(sola, {
      style: { color: '#e6194B', weight: 5 },
      onEachFeature: (f, layer) => layer.bindPopup(`<b>Línea ${f.properties.ref}</b><br>${f.properties.name}`),
    }).addTo(map)
    map.fitBounds(capaRutas.getBounds(), { padding: [40, 40] })
    const geom = sola.features[0]?.geometry
    if (geom) {
      const coords = geom.type === 'MultiLineString' ? geom.coordinates.flat() : geom.coordinates
      detenerBuses()
      animarBus(coords)
    }
  })
}

function detenerBuses() {
  animacionesBus.forEach((a) => clearInterval(a))
  marcadoresBus.forEach((m) => map.removeLayer(m))
  animacionesBus = []
  marcadoresBus = []
}

function animarBus(coordenadas, color = '#e6194B') {
  if (!coordenadas || coordenadas.length < 2) return
  const iconoBus = L.divIcon({
    html: `<div style="font-size:22px; filter: drop-shadow(0 0 3px ${color});">🚌</div>`,
    className: 'bus-icon', iconSize: [22, 22], iconAnchor: [11, 11],
  })
  let i = 0
  const marcador = L.marker([coordenadas[0][1], coordenadas[0][0]], { icon: iconoBus }).addTo(map)
  marcadoresBus.push(marcador)
  const anim = setInterval(() => {
    i++
    if (i >= coordenadas.length) i = 0
    marcador.setLatLng([coordenadas[i][1], coordenadas[i][0]])
  }, 80)
  animacionesBus.push(anim)
}

async function cargarParadas() {
  const geojson = await (await fetch(`${API}/paradas`)).json()
  capaParadas = L.geoJSON(geojson, {
    pointToLayer: (f, latlng) => L.circleMarker(latlng, { radius: 4, color: '#222', fillColor: '#ffcc00', fillOpacity: 0.9, weight: 1 }),
    onEachFeature: (f, layer) => layer.bindPopup(`🚏 ${f.properties.name || 'Parada'}`),
  })
}

async function cargarBloqueos() {
  const geojson = await (await fetch(`${API}/bloqueos`)).json()
  if (capaBloqueos) map.removeLayer(capaBloqueos)
  capaBloqueos = L.geoJSON(geojson, {
    pane: 'panelBloqueos',
    style: { color: '#ff0000', weight: 6, opacity: 0.7, dashArray: '10, 8' },
    onEachFeature: (f, layer) => {
      const motivo = f.properties.motivo || 'Vía cortada'
      const fi = f.properties.fecha_inicio
      const ff = f.properties.fecha_fin
      const rango = fi && ff ? ` (${fi.slice(0, 10)} a ${ff.slice(0, 10)})` : ''
      layer.bindPopup(`⚠️ <b>BLOQUEO</b><br>${motivo}${rango}`)
      layer.bindTooltip(`🚧 ${motivo}`, {
        permanent: true,
        direction: 'center',
        className: 'tooltip-bloqueo',
      })
    },
  }).addTo(map)
}
async function cargarIncidentes() {
  const geojson = await (await fetch(`${API}/incidentes`)).json()

  const estilos = {
    feria: '#9b59b6',
    incidencia: '#e67e22',
    ocupacion: '#c0392b',
  }
  const iconos = { feria: '🛒', incidencia: '⚠️', ocupacion: '🎭' }

  // Separa los features por categoría
  const porCat = { feria: [], incidencia: [], ocupacion: [] }
  geojson.features.forEach((f) => {
    const cat = f.properties.categoria
    if (porCat[cat]) porCat[cat].push(f)
  })

  // Función que construye una capa para una categoría
  function construirCapa(cat) {
    const color = estilos[cat]
    const ico = iconos[cat]
    return L.geoJSON({ type: 'FeatureCollection', features: porCat[cat] }, {
      style: { color, fillColor: color, weight: 3, fillOpacity: 0.25, dashArray: '4,4' },
      pointToLayer: (f, latlng) => {
        // Para puntos (incidencias): marcador con ícono visible
        const iconoDiv = L.divIcon({
          html: `<div style="font-size:20px; filter: drop-shadow(0 0 3px ${color});">${ico}</div>`,
          className: 'icono-incidente',
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        })
        return L.marker(latlng, { icon: iconoDiv })
      },
      onEachFeature: (f, layer) => {
        const p = f.properties
        const fechas = p.fecha_inicio ? `<br>📅 ${String(p.fecha_inicio).slice(0,10)}${p.fecha_fin ? ' → ' + String(p.fecha_fin).slice(0,10) : ''}` : ''
        const horas = p.hora_inicio ? `<br>🕐 ${p.hora_inicio}${p.hora_fin ? ' - ' + p.hora_fin : ''}` : ''
        const dias = p.dias_func ? `<br>📆 ${p.dias_func}` : ''
        layer.bindPopup(
          `${ico} <b>${p.nombre}</b><br><small>${cat.toUpperCase()} · impacto ${p.impacto || '-'}</small>` +
          `${fechas}${horas}${dias}` +
          (p.descripcion ? `<br><small>${p.descripcion}</small>` : '') +
          (p.fuente ? `<br><small>Fuente: ${p.fuente}</small>` : '')
        )
        layer.bindTooltip(`${p.nombre}`, {
          permanent: true,
          direction: 'top',
          className: `tooltip-inc tooltip-${cat}`,
        })
      },
    })
  }

  capaFerias = construirCapa('feria')
  capaIncidencias = construirCapa('incidencia')
  capaOcupaciones = construirCapa('ocupacion')
}
async function rutasCercanas(lat, lng) {
  const data = await (await fetch(`${API}/rutas/cercanas?lat=${lat}&lng=${lng}&radio=${radio.value}`)).json()
  return data.rutas
}

async function buscarTransbordos() {
  const url = `${API}/transbordos?olat=${origen.value.lat}&olng=${origen.value.lng}&dlat=${destino.value.lat}&dlng=${destino.value.lng}&radio=${radio.value}`
  return (await (await fetch(url)).json()).transbordos
}

async function mostrarParadasCercanas(lat, lng) {
  const data = await (await fetch(`${API}/paradas/cercanas?lat=${lat}&lng=${lng}&radio=${radio.value}`)).json()
  if (capaParadasCercanas) map.removeLayer(capaParadasCercanas)
  capaParadasCercanas = L.layerGroup().addTo(map)
  data.paradas.forEach((p) => {
    L.circleMarker([p.lat, p.lng], { radius: 6, color: '#fff', fillColor: '#ff6600', fillOpacity: 1, weight: 2 })
      .bindPopup(`🚏 <b>${p.name || 'Parada'}</b><br>📏 a ${p.distancia} m`).addTo(capaParadasCercanas)
  })
  return data.paradas.length
}

async function irALugar() {
  if (!lugarSel.value) return
  const lugar = lugares.value.find((l) => l.id === lugarSel.value)
  if (!lugar) return
  reiniciarParcial()
  marcadorLugar = L.marker([lugar.lat, lugar.lng]).addTo(map).bindPopup(`🏛️ <b>${lugar.nombre}</b>`).openPopup()
  circuloLugar = L.circle([lugar.lat, lugar.lng], { radius: radio.value, color: '#9b59b6', fillColor: '#9b59b6', fillOpacity: 0.12, weight: 1 }).addTo(map)
  map.setView([lugar.lat, lugar.lng], 15)
  const cercanas = await rutasCercanas(lugar.lat, lugar.lng)
  if (cercanas.length === 0) {
    mensajeOD.value = `❌ Ninguna línea pasa cerca de ${lugar.nombre}. Aumenta el radio.`
    clasificacion.value = { directas: [], cercaOrigen: [], cercaDestino: [], sentidoInverso: [] }
    if (capaRutas) map.removeLayer(capaRutas)
  } else {
    mensajeOD.value = `✅ ${cercanas.length} línea(s) pasan cerca de ${lugar.nombre}.`
    clasificacion.value = { directas: cercanas, cercaOrigen: [], cercaDestino: [], sentidoInverso: [] }
    const todo = await (await fetch(`${API}/rutas`)).json()
    dibujarRutas({ type: 'FeatureCollection', features: todo.features.filter((f) => cercanas.some((c) => c.id === f.properties.id)) })
  }
}

async function recalcularOD() {
  if (!origen.value || !destino.value) return
  const url = `${API}/rutas/directas?olat=${origen.value.lat}&olng=${origen.value.lng}&dlat=${destino.value.lat}&dlng=${destino.value.lng}&radio=${radio.value}`
  const data = await (await fetch(url)).json()
  clasificacion.value = { directas: data.directas, cercaOrigen: data.soloOrigen, cercaDestino: data.soloDestino, sentidoInverso: data.sentidoInverso }

  if (data.directas.length === 0) {
    mensajeOD.value = 'Sin línea directa. Buscando transbordos...'
    const transbordos = await buscarTransbordos()
    if (transbordos.length === 0) {
      mensajeOD.value = '❌ No se encontró ruta ni con transbordo. Aumenta el radio.'
      if (capaRutas) map.removeLayer(capaRutas)
    } else {
      const t = transbordos[0]
      mensajeOD.value = `🔄 Toma la Línea ${t.lineaA.ref}, baja en el punto marcado, y cambia a la Línea ${t.lineaB.ref}.`
      if (capaTransbordo) map.removeLayer(capaTransbordo)
      capaTransbordo = L.marker([t.puntoCambio.lat, t.puntoCambio.lng]).addTo(map)
        .bindPopup(`🔄 <b>Punto de transbordo</b><br>Cambia de Línea ${t.lineaA.ref} a Línea ${t.lineaB.ref}`).openPopup()
      const todo = await (await fetch(`${API}/rutas`)).json()
      const filtrado = { type: 'FeatureCollection', features: todo.features.filter((f) => f.properties.id === t.lineaA.id || f.properties.id === t.lineaB.id) }
      dibujarRutas(filtrado)
      detenerBuses()
      const featA = filtrado.features.find((f) => f.properties.id === t.lineaA.id)
      const featB = filtrado.features.find((f) => f.properties.id === t.lineaB.id)
      if (featA) animarBus(featA.geometry.type === 'MultiLineString' ? featA.geometry.coordinates.flat() : featA.geometry.coordinates, '#3cb44b')
      if (featB) animarBus(featB.geometry.type === 'MultiLineString' ? featB.geometry.coordinates.flat() : featB.geometry.coordinates, '#4363d8')
    }
  } else {
    mensajeOD.value = `✅ ${data.directas.length} línea(s) directa(s) en el sentido correcto.`
    if (capaTransbordo) { map.removeLayer(capaTransbordo); capaTransbordo = null }
    const todo = await (await fetch(`${API}/rutas`)).json()
    dibujarRutas({ type: 'FeatureCollection', features: todo.features.filter((f) => data.directas.some((c) => c.id === f.properties.id)) })
  }
}
function onUsuarioLogueado(nombre) {
  usuarioNombre.value = nombre
  mostrarAuth.value = false
}

function cerrarSesionUsuario() {
  localStorage.removeItem('user_token')
  localStorage.removeItem('user_nombre')
  usuarioNombre.value = ''
}

function intentarReportar() {
  if (!usuarioNombre.value) {
    alert('Debes iniciar sesión para reportar un bloqueo.')
    mostrarAuth.value = true
    return
  }
  modoReporte.value = true
  reporteCoord.value = null
  reporteMotivo.value = ''
  reporteDesc.value = ''
  if (marcadorReporte) { map.removeLayer(marcadorReporte); marcadorReporte = null }
}

function cancelarReporte() {
  modoReporte.value = false
  reporteCoord.value = null
  if (marcadorReporte) { map.removeLayer(marcadorReporte); marcadorReporte = null }
}

async function enviarReporte() {
  if (!reporteCoord.value || !reporteMotivo.value) return
  const token = localStorage.getItem('user_token')
  const res = await fetch(`${API}/reportes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      motivo: reporteMotivo.value,
      descripcion: reporteDesc.value,
      lat: reporteCoord.value.lat,
      lng: reporteCoord.value.lng,
    }),
  })
  const data = await res.json()
  if (data.ok) {
    alert('✅ ¡Gracias! Tu reporte fue enviado y será revisado.')
    cancelarReporte()
  } else {
    alert('❌ ' + (data.error || 'Error al enviar'))
  }
}
// ===== Bloqueos: dibujo =====
function iniciarDibujoBloqueo() {
  modoDibujoBloqueo.value = true
  puntosDibujo.value = []
  // Ocultar las rutas para ver bien las calles
  if (capaRutas) map.removeLayer(capaRutas)
}

function agregarPuntoDibujo(lat, lng) {
  puntosDibujo.value.push([lng, lat])
  if (capaDibujo) map.removeLayer(capaDibujo)
  const latlngs = puntosDibujo.value.map((c) => [c[1], c[0]])
  capaDibujo = L.polyline(latlngs, { color: '#ff9900', weight: 5, dashArray: '6,6' }).addTo(map)
  puntosDibujo.value.forEach((c) =>
    L.circleMarker([c[1], c[0]], { radius: 4, color: '#ff9900', fillColor: '#fff', fillOpacity: 1 }).addTo(capaDibujo))
}

function cancelarDibujo() {
  modoDibujoBloqueo.value = false
  puntosDibujo.value = []
  if (capaDibujo) { map.removeLayer(capaDibujo); capaDibujo = null }
  // Volver a mostrar las rutas
  cargarTodo()
}

async function guardarBloqueo(datos) {
  if (puntosDibujo.value.length < 2) { alert('Marca al menos 2 puntos sobre la calle.'); return }
  const token = localStorage.getItem('admin_token')
  const res = await fetch(`${API}/bloqueos`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      motivo: datos.motivo,
      puntos: puntosDibujo.value,
      fecha_inicio: datos.fecha_inicio || null,
      fecha_fin: datos.fecha_fin || null,
    }),
  })
  const data = await res.json()
  if (data.ok) {
    cancelarDibujo()
    await cargarBloqueos()
    señalRecargarBloqueos.value++
    alert('✅ Bloqueo guardado.')
  } else {
    alert('❌ ' + (data.error || 'Error al guardar'))
  }
}

watch(radio, (nuevoRadio) => {
  if (circuloLugar && lugarSel.value) irALugar()
  if (circuloOrigen) circuloOrigen.setRadius(nuevoRadio)
  if (circuloDestino) circuloDestino.setRadius(nuevoRadio)
  if (origen.value && destino.value) recalcularOD()
})

function reiniciarParcial() {
  if (marcadorLugar) { map.removeLayer(marcadorLugar); marcadorLugar = null }
  if (circuloLugar) { map.removeLayer(circuloLugar); circuloLugar = null }
  detenerBuses()
}

async function onClickMapa(e) {
  ultimoClick.value = { lat: e.latlng.lat, lng: e.latlng.lng }

  if (modoDibujoBloqueo.value) {
    agregarPuntoDibujo(e.latlng.lat, e.latlng.lng)
    return
  }
if (modoReporte.value) {
    console.log('🟠 Modo reporte activo, marcando punto')
    reporteCoord.value = { lat: e.latlng.lat, lng: e.latlng.lng }
    if (marcadorReporte) map.removeLayer(marcadorReporte)
    marcadorReporte = L.marker([e.latlng.lat, e.latlng.lng]).addTo(map).bindPopup('📢 Tu reporte aquí').openPopup()
    return
  }
  const { lat, lng } = e.latlng

  if (!origen.value) {
    origen.value = { lat, lng }
    marcadorOrigen = L.marker([lat, lng]).addTo(map).bindPopup('🟢 ORIGEN').openPopup()
    circuloOrigen = L.circle([lat, lng], { radius: radio.value, color: '#3cb44b', fillColor: '#3cb44b', fillOpacity: 0.1, weight: 1 }).addTo(map)
    const nParadas = await mostrarParadasCercanas(lat, lng)
    mensajeOD.value = `Hay ${nParadas} parada(s) cerca del origen. Ahora marca tu DESTINO.`
  } else if (!destino.value) {
    destino.value = { lat, lng }
    marcadorDestino = L.marker([lat, lng]).addTo(map).bindPopup('🔴 DESTINO').openPopup()
    circuloDestino = L.circle([lat, lng], { radius: radio.value, color: '#e6194B', fillColor: '#e6194B', fillOpacity: 0.1, weight: 1 }).addTo(map)
    mensajeOD.value = 'Buscando líneas que sirven...'
    await recalcularOD()
  } else {
    reiniciarOD()
  }
}

function reiniciarOD() {
  origen.value = null
  destino.value = null
  clasificacion.value = { directas: [], cercaOrigen: [], cercaDestino: [], sentidoInverso: [] }
  if (marcadorOrigen) { map.removeLayer(marcadorOrigen); marcadorOrigen = null }
  if (marcadorDestino) { map.removeLayer(marcadorDestino); marcadorDestino = null }
  if (circuloOrigen) { map.removeLayer(circuloOrigen); circuloOrigen = null }
  if (circuloDestino) { map.removeLayer(circuloDestino); circuloDestino = null }
  if (capaParadasCercanas) { map.removeLayer(capaParadasCercanas); capaParadasCercanas = null }
  if (capaTransbordo) { map.removeLayer(capaTransbordo); capaTransbordo = null }
  if (marcadorLugar) { map.removeLayer(marcadorLugar); marcadorLugar = null }
  if (circuloLugar) { map.removeLayer(circuloLugar); circuloLugar = null }
  lugarSel.value = ''
  detenerBuses()
  mensajeOD.value = 'Haz clic en el mapa para marcar tu ORIGEN.'
  cargarTodo()
}

onMounted(async () => {
  map = L.map('map').setView([-17.97, -67.11], 13)
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap' }).addTo(map)
  map.createPane('panelBloqueos')
  map.getPane('panelBloqueos').style.zIndex = 650

  // ← Registrar el clic PRIMERO, antes de cargar datos
  map.on('click', onClickMapa)

  // Cargas con manejo de error individual para que una falla no detenga el resto
  try { stats.value = await (await fetch(`${API}/stats`)).json() } catch (e) { console.error('stats', e) }
  try { operadores.value = (await (await fetch(`${API}/operadores`)).json()).operadores } catch (e) { console.error('operadores', e) }
  try { lugares.value = (await (await fetch(`${API}/lugares`)).json()).lugares } catch (e) { console.error('lugares', e) }
  try { await cargarTodo() } catch (e) { console.error('rutas', e) }
  try { await cargarParadas() } catch (e) { console.error('paradas', e) }
  try { await cargarBloqueos() } catch (e) { console.error('bloqueos', e) }
  try { await cargarIncidentes() } catch (e) { console.error('incidentes', e) }

  L.control.layers(null, {
    '🚏 Paradas': capaParadas,
    '🛒 Ferias': capaFerias,
    '⚠️ Incidencias': capaIncidencias,
    '🎭 Ocupaciones': capaOcupaciones,
  }, { collapsed: false }).addTo(map)
})
</script>

<style>
* { margin: 0; box-sizing: border-box; }
html, body, #app { height: 100%; }
.app { display: flex; height: 100vh; font-family: system-ui, sans-serif; }
.panel {
  width: 340px; padding: 16px; overflow-y: auto;
  background: #1a1a2e; color: #eee;
}
.panel h1 { font-size: 1.1rem; margin-bottom: 12px; }
.stats { display: flex; gap: 8px; margin-bottom: 12px; }
.stat {
  flex: 1; background: #16213e; border-radius: 8px; padding: 10px 6px; text-align: center;
}
.stat b { display: block; font-size: 1.3rem; color: #e94560; }
.stat span { font-size: 0.68rem; color: #aaa; }
.buscador { display: flex; gap: 6px; margin-bottom: 8px; }
.buscador input { flex: 1; padding: 8px; border-radius: 6px; border: none; }
.buscador button, .btn-reset {
  padding: 8px 12px; border: none; border-radius: 6px;
  background: #e94560; color: white; cursor: pointer; font-weight: 600;
}
.filtro-op { margin-bottom: 8px; font-size: 0.8rem; }
.filtro-op label { display: block; margin-bottom: 4px; color: #aaa; }
.filtro-op select { width: 100%; padding: 7px; border-radius: 6px; border: none; }
.btn-reset { width: 100%; margin-bottom: 10px; background: #0f3460; }
.od-box { background: #16213e; border-radius: 8px; padding: 12px; margin-bottom: 12px; }
.od-box h2 { font-size: 0.95rem; margin-bottom: 8px; }
.od-hint { font-size: 0.78rem; color: #ffd; margin-bottom: 8px; min-height: 32px; }
.od-puntos { display: flex; justify-content: space-between; font-size: 0.78rem; margin-bottom: 10px; }
.od-puntos .ok { color: #3cb44b; font-weight: 700; }
.od-radio { display: block; font-size: 0.75rem; color: #aaa; margin-bottom: 10px; }
.od-radio input { width: 100%; }
.btn-od {
  width: 100%; padding: 7px; border: none; border-radius: 6px;
  background: #e94560; color: white; cursor: pointer; font-weight: 600; font-size: 0.8rem;
}
.contador { font-size: 0.8rem; color: #aaa; margin-bottom: 8px; }
.lista { list-style: none; }
.lista li {
  display: flex; align-items: center; gap: 8px;
  padding: 8px; border-radius: 6px; cursor: pointer; margin-bottom: 4px;
}
.lista li:hover, .lista li.activa { background: #16213e; }
.badge {
  background: #e94560; color: white; font-weight: 700;
  padding: 2px 8px; border-radius: 4px; font-size: 0.75rem; min-width: 38px; text-align: center;
}
.nombre { font-size: 0.8rem; }
.km { display: block; color: #46f0f0; font-size: 0.68rem; margin-top: 2px; }
#map { flex: 1; }
.btn-admin {
  width: 100%; padding: 8px; margin-bottom: 10px; border: none; border-radius: 6px;
  background: #16a34a; color: white; font-weight: 600; cursor: pointer; font-size: 0.8rem;
}
.grupo { margin-bottom: 14px; }
.grupo-titulo {
  font-size: 0.82rem; padding: 6px 8px; border-radius: 6px; margin-bottom: 6px;
}
.grupo-titulo.directa { background: #1e5631; color: #d4ffe0; }
.grupo-titulo.origen { background: #1a3a5c; color: #cfe8ff; }
.grupo-titulo.destino { background: #5c1a1a; color: #ffd4d4; }
.grupo-titulo.inverso { background: #4a3a1a; color: #ffe9c4; }
.seccion-bloqueos { margin-top: 20px; padding-top: 16px; border-top: 2px solid #2a2a4a; }
.dibujando { background: #3a2a1a; padding: 10px; border-radius: 8px; }
.tooltip-bloqueo {
  background: #ff0000;
  color: white;
  font-weight: 700;
  font-size: 0.7rem;
  border: none;
  border-radius: 4px;
  padding: 2px 6px;
  box-shadow: 0 1px 4px rgba(0,0,0,0.4);
}
.tooltip-bloqueo::before { display: none; } /* quita la flechita del tooltip */
.tooltip-inc {
  color: white;
  font-weight: 700;
  font-size: 0.66rem;
  border: none;
  border-radius: 4px;
  padding: 2px 6px;
  box-shadow: 0 1px 4px rgba(0,0,0,0.4);
  white-space: nowrap;
}
.tooltip-inc::before { display: none; }
.tooltip-feria { background: #9b59b6; }
.tooltip-incidencia { background: #e67e22; }
.tooltip-ocupacion { background: #c0392b; }
.icono-incidente {
  background: none;
  border: none;
  text-align: center;
}
.sesion { display: flex; justify-content: space-between; align-items: center; font-size: 0.78rem; margin-bottom: 10px; color: #ccc; }
.link-sesion { background: none; border: 1px solid #555; color: #ccc; padding: 3px 10px; border-radius: 6px; cursor: pointer; font-size: 0.72rem; }
.btn-reporte { width: 100%; padding: 9px; margin-bottom: 10px; border: none; border-radius: 6px; background: #e67e22; color: white; font-weight: 600; cursor: pointer; font-size: 0.82rem; }
.reporte-box { background: #16213e; padding: 12px; border-radius: 8px; margin-bottom: 12px; }
.campo-r { width: 100%; padding: 8px; margin-bottom: 8px; border-radius: 6px; border: none; font-family: inherit; }
.btn-enviar { width: 100%; padding: 8px; border: none; border-radius: 6px; background: #16a34a; color: white; font-weight: 600; cursor: pointer; margin-bottom: 6px; }
.btn-enviar:disabled { background: #555; cursor: not-allowed; }
.btn-cancelar-r { width: 100%; padding: 7px; border: none; border-radius: 6px; background: #555; color: white; cursor: pointer; }
</style>