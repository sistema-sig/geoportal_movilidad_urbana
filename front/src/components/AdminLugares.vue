<template>
  <div class="admin-overlay">
    <div class="admin-box">
      <button class="cerrar" @click="$emit('cerrar')">✕</button>

      <!-- LOGIN -->
      <div v-if="!token">
        <h2> Acceso Administrador</h2>
        <input v-model="usuario" placeholder="Usuario" class="campo" />
        <input v-model="password" type="password" placeholder="Contraseña" class="campo" @keyup.enter="login" />
        <button class="btn" @click="login">Entrar</button>
        <p v-if="error" class="error">{{ error }}</p>
      </div>

      <!-- PANEL (ya logueado) -->
      <div v-else>
        <div class="header-admin">
          <h2> Gestión de Lugares</h2>
          <button class="btn-salir" @click="logout">Salir</button>
        </div>

        <p class="hint">{{ mensaje }}</p>

        <!-- Formulario agregar/editar -->
        <div class="form-lugar">
          <input v-model="form.nombre" placeholder="Nombre del lugar" class="campo" />
          <div class="coords">
            <input v-model.number="form.lat" placeholder="Latitud" class="campo mini" />
            <input v-model.number="form.lng" placeholder="Longitud" class="campo mini" />
          </div>
          <p class="tip">haz clic en el mapa para fijar la ubicación.</p>
          <div class="botones">
            <button class="btn" @click="guardar">{{ form.id ? 'Actualizar' : 'Agregar' }}</button>
            <button v-if="form.id" class="btn-cancel" @click="limpiarForm">Cancelar</button>
          </div>
        </div>

        <!-- Lista de lugares -->
        <ul class="lista-lugares">
          <li v-for="l in lugares" :key="l.id">
            <span @click="$emit('ver-lugar', l)">{{ l.nombre }}</span>
            <div>
              <button class="ico" @click="editar(l)"></button>
              <button class="ico" @click="borrar(l)"></button>
            </div>
          </li>
        </ul>
        <!-- SECCIÓN BLOQUEOS -->
        <div class="seccion-bloqueos">
          <h2>Bloqueos de vías</h2>
          <div v-if="!modoDibujo">
            <input v-model="motivoBloqueo" placeholder="Motivo (ej: Marcha aniversario)" class="campo" />
            <label class="lbl-fecha">Desde:</label>
            <input type="date" v-model="fechaInicio" class="campo" />
            <label class="lbl-fecha">Hasta:</label>
            <input type="date" v-model="fechaFin" class="campo" />
            <button class="btn" @click="iniciarDibujo">Dibujar en el mapa</button>
          </div>
          
          <div v-else class="dibujando">
            <p class="hint">Haz clic en el mapa siguiendo la calle. Puntos: {{ puntosDibujados }}</p>
            <button class="btn" @click="$emit('guardar-bloqueo', { motivo: motivoBloqueo, fecha_inicio: fechaInicio, fecha_fin: fechaFin })">✓ Terminar y guardar</button>
            <button class="btn-cancel" @click="$emit('cancelar-dibujo')">Cancelar</button>
          </div>
        <!-- Lista de bloqueos existentes -->
          <ul class="lista-bloqueos">
            <li v-for="b in bloqueos" :key="b.id">
              <div class="b-info">
                <span class="b-motivo">{{ b.motivo }}</span>
                <small v-if="b.fecha_inicio" class="b-fecha">
                  {{ b.fecha_inicio.slice(0,10) }} → {{ b.fecha_fin ? b.fecha_fin.slice(0,10) : '' }}
                </small>
                <small v-else class="b-fecha">Permanente</small>
              </div>
              <div>
                <button class="ico" @click="editarMotivoBloqueo(b)"></button>
                <button class="ico" @click="borrarBloqueo(b)"></button>
              </div>
            </li>
            <li v-if="bloqueos.length === 0" class="vacio">No hay bloqueos.</li>
          </ul>
        </div>
        <!-- SECCIÓN REPORTES CIUDADANOS -->
        <div class="seccion-reportes">
          <h2>Reportes ciudadanos</h2>
          <ul class="lista-reportes">
            <li v-for="r in reportes" :key="r.id" :class="'rep-' + r.estado">
              <div class="rep-info">
                <span class="rep-motivo">{{ r.motivo }}</span>
                <small class="rep-autor">{{ r.usuario_nombre || 'Anónimo' }}</small>
                <small v-if="r.descripcion" class="rep-desc">{{ r.descripcion }}</small>
                <span class="rep-estado">{{ r.estado }}</span>
              </div>
              <div class="rep-acciones">
                <button v-if="r.estado === 'pendiente'" class="ico ok" @click="cambiarEstadoReporte(r, 'aprobado')" title="Aprobar"></button>
                <button v-if="r.estado === 'pendiente'" class="ico no" @click="cambiarEstadoReporte(r, 'rechazado')" title="Rechazar"></button>
                <button class="ico" @click="$emit('ver-reporte', r)" title="Ver en mapa"></button>
                <button class="ico" @click="borrarReporte(r)" title="Eliminar"></button>
              </div>
            </li>
            <li v-if="reportes.length === 0" class="vacio">No hay reportes.</li>
          </ul>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, watch } from 'vue'
const fechaInicio = ref('')
const fechaFin = ref('')
const bloqueos = ref([]) 
const editandoBloqueoId = ref(null)
const API = 'http://localhost:3001/api'
const motivoBloqueo = ref('')
const token = ref(localStorage.getItem('admin_token') || '')
const usuario = ref('')
const password = ref('')
const error = ref('')
const mensaje = ref('Agrega un lugar nuevo o edita uno existente.')
const lugares = ref([])
const form = ref({ id: null, nombre: '', lat: null, lng: null })
const reportes = ref([])
const props = defineProps({
  clickCoord: Object,
  modoDibujo: Boolean,
  puntosDibujados: Number,
  recargarBloqueos: Number, 
})
const emit = defineEmits([
  'cerrar', 'ver-lugar', 'actualizado',
  'iniciar-dibujo', 'cancelar-dibujo', 'guardar-bloqueo',
  'bloqueo-cambiado', 'ver-reporte',
])
async function login() {
  error.value = ''
  try {
    const res = await fetch(`${API}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario: usuario.value, password: password.value }),
    })
    const data = await res.json()
    if (data.ok) {
      token.value = data.token
      localStorage.setItem('admin_token', data.token)
      cargarLugares()
      cargarBloqueos()
      cargarReportes()  
    } else {
      error.value = data.error || 'Error al iniciar sesión'
    }
  } catch (e) {
    error.value = 'No se pudo conectar al servidor'
  }
}

function logout() {
  token.value = ''
  localStorage.removeItem('admin_token')
}
function iniciarDibujo() {
  if (!motivoBloqueo.value.trim()) {
    mensaje.value = 'Escribe el motivo del bloqueo primero.'
    return
  }
  emit('iniciar-dibujo')
}
async function cargarLugares() {
  const res = await fetch(`${API}/lugares`)
  lugares.value = (await res.json()).lugares
}
async function cargarBloqueos() {
  if (!token.value) return  
  try {
    const res = await fetch(`${API}/bloqueos/todos`, {
      headers: { Authorization: `Bearer ${token.value}` },
    })
    const data = await res.json()
    bloqueos.value = data.bloqueos || []  
  } catch (e) {
    bloqueos.value = []
  }
}

async function borrarBloqueo(b) {
  if (!confirm(`¿Borrar el bloqueo "${b.motivo}"?`)) return
  const res = await fetch(`${API}/bloqueos/${b.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token.value}` },
  })
  const data = await res.json()
  if (data.ok) {
    cargarBloqueos()
    emit('bloqueo-cambiado') // avisa al mapa para recargar
    mensaje.value = 'Bloqueo borrado.'
  }
}

async function editarMotivoBloqueo(b) {
  const nuevoMotivo = prompt('Nuevo motivo del bloqueo:', b.motivo)
  if (!nuevoMotivo) return
  const res = await fetch(`${API}/bloqueos/${b.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token.value}` },
    body: JSON.stringify({ motivo: nuevoMotivo }),
  })
  const data = await res.json()
  if (data.ok) {
    cargarBloqueos()
    emit('bloqueo-cambiado')
    mensaje.value = 'Motivo actualizado.'
  }
}
async function borrarReporte(r) {
  if (!confirm(`¿Borrar el reporte "${r.motivo}"?`)) return
  const res = await fetch(`${API}/reportes/${r.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token.value}` },
  })
  const data = await res.json()
  if (data.ok) {
    cargarReportes()
    mensaje.value = 'Reporte eliminado.'
  }
}
async function guardar() {
  if (!form.value.nombre || form.value.lat == null || form.value.lng == null) {
    mensaje.value = 'Completa nombre, latitud y longitud.'
    return
  }
  const url = form.value.id ? `${API}/lugares/${form.value.id}` : `${API}/lugares`
  const metodo = form.value.id ? 'PUT' : 'POST'
  const res = await fetch(url, {
    method: metodo,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token.value}`,
    },
    body: JSON.stringify({
      nombre: form.value.nombre,
      lat: form.value.lat,
      lng: form.value.lng,
    }),
  })
  const data = await res.json()
  if (data.ok) {
    mensaje.value = form.value.id ? 'Lugar actualizado.' : 'Lugar agregado.'
    limpiarForm()
    cargarLugares()
    emit('actualizado')
  } else {
    mensaje.value = '' + (data.error || 'Error al guardar')
  }
}

function editar(l) {
  form.value = { id: l.id, nombre: l.nombre, lat: l.lat, lng: l.lng }
  mensaje.value = `Editando: ${l.nombre}. Haz clic en el mapa para mover el punto.`
}

async function borrar(l) {
  if (!confirm(`¿Borrar "${l.nombre}"?`)) return
  const res = await fetch(`${API}/lugares/${l.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token.value}` },
  })
  const data = await res.json()
  if (data.ok) {
    cargarLugares()
    emit('actualizado')
    mensaje.value = 'Lugar borrado.'
  }
}
async function cargarReportes() {
  if (!token.value) return
  try {
    const res = await fetch(`${API}/reportes`, {
      headers: { Authorization: `Bearer ${token.value}` },
    })
    const data = await res.json()
    reportes.value = data.reportes || []
  } catch (e) {
    reportes.value = []
  }
}

async function cambiarEstadoReporte(r, estado) {
  const res = await fetch(`${API}/reportes/${r.id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token.value}` },
    body: JSON.stringify({ estado }),
  })
  const data = await res.json()
  if (data.ok) {
    cargarReportes()
    mensaje.value = estado === 'aprobado' ? 'Reporte aprobado.' : 'Reporte rechazado.'
    if (estado === 'aprobado') emit('ver-reporte', r) // avisa al mapa para mostrarlo
  }
}
function limpiarForm() {
  form.value = { id: null, nombre: '', lat: null, lng: null }
}

// Cuando el usuario hace clic en el mapa, rellena lat/lng del formulario
watch(() => props.clickCoord, (nueva) => {
  if (nueva && token.value) {
    form.value.lat = +nueva.lat.toFixed(6)
    form.value.lng = +nueva.lng.toFixed(6)
    mensaje.value = 'Ubicación fijada desde el mapa.'
  }
})
// ← AGREGAR ESTE NUEVO WATCH JUSTO AQUÍ DEBAJO
watch(() => props.recargarBloqueos, () => {
  if (token.value) cargarBloqueos()   // ← solo si hay token
  // Limpiar campos del formulario tras guardar
  motivoBloqueo.value = ''
  fechaInicio.value = ''
  fechaFin.value = ''
})
onMounted(() => {
    if (token.value) {
    cargarLugares()
    cargarBloqueos()  // ← nuevo
    cargarReportes()   // ← nuevo
  }
})
</script>

<style scoped>
.admin-overlay {
  position: fixed; top: 0; right: 0; height: 100vh; width: 360px;
  background: #1a1a2e; color: #eee; z-index: 2000;
  box-shadow: -4px 0 20px rgba(0,0,0,0.4); padding: 20px; overflow-y: auto;
}
.cerrar {
  position: absolute; top: 12px; right: 12px; background: none; border: none;
  color: #eee; font-size: 1.2rem; cursor: pointer;
}
h2 { font-size: 1.1rem; margin-bottom: 14px; }
.campo {
  width: 100%; padding: 9px; margin-bottom: 8px; border-radius: 6px; border: none;
}
.coords { display: flex; gap: 8px; }
.mini { width: 50%; }
.btn {
  width: 100%; padding: 9px; border: none; border-radius: 6px;
  background: #e94560; color: white; font-weight: 600; cursor: pointer;
}
.btn-cancel {
  width: 100%; padding: 9px; border: none; border-radius: 6px;
  background: #555; color: white; cursor: pointer; margin-top: 6px;
}
.btn-salir {
  background: #0f3460; color: white; border: none; padding: 5px 10px;
  border-radius: 6px; cursor: pointer; font-size: 0.75rem;
}
.header-admin { display: flex; justify-content: space-between; align-items: center; }
.error { color: #ff6b6b; font-size: 0.8rem; margin-top: 6px; }
.hint { font-size: 0.78rem; color: #ffd; margin: 10px 0; }
.tip { font-size: 0.72rem; color: #aaa; margin: 4px 0 8px; }
.form-lugar { background: #16213e; padding: 12px; border-radius: 8px; margin-bottom: 14px; }
.botones { margin-top: 4px; }
.lista-lugares { list-style: none; }
.lista-lugares li {
  display: flex; justify-content: space-between; align-items: center;
  padding: 8px; border-bottom: 1px solid #2a2a4a; font-size: 0.85rem;
}
.lista-lugares li span { cursor: pointer; flex: 1; }
.lista-lugares li span:hover { color: #e94560; }
.ico { background: none; border: none; cursor: pointer; font-size: 0.95rem; }
.seccion-bloqueos { margin-top: 20px; padding-top: 16px; border-top: 2px solid #2a2a4a; }
.dibujando { background: #3a2a1a; padding: 10px; border-radius: 8px; }
.lista-bloqueos {
  list-style: none;
  margin-top: 12px;
}
.lista-bloqueos li {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding: 10px;
  margin-bottom: 6px;
  background: #16213e;
  border-radius: 8px;
  border-left: 3px solid #ff0000;
  font-size: 0.8rem;
}
.b-info {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1;
  min-width: 0;
}
.b-motivo {
  font-size: 0.82rem;
  font-weight: 600;
  color: #fff;
}
.b-fecha {
  font-size: 0.66rem;
  color: #ffcc66;
  background: #2a2a4a;
  padding: 2px 6px;
  border-radius: 4px;
  align-self: flex-start;
}
.lista-bloqueos li > div:last-child {
  display: flex;
  gap: 4px;
  flex-shrink: 0;
}
.vacio {
  color: #888;
  font-style: italic;
  justify-content: center;
  border-left: none;
  background: transparent;
}
.lbl-fecha { display: block; font-size: 0.72rem; color: #aaa; margin: 4px 0 2px; }
.seccion-reportes { margin-top: 20px; padding-top: 16px; border-top: 2px solid #2a2a4a; }
.lista-reportes { list-style: none; margin-top: 10px; }
.lista-reportes li {
  display: flex; justify-content: space-between; align-items: flex-start; gap: 8px;
  padding: 10px; margin-bottom: 6px; background: #16213e; border-radius: 8px;
  border-left: 3px solid #e67e22;
}
.lista-reportes li.rep-aprobado { border-left-color: #16a34a; opacity: 0.7; }
.lista-reportes li.rep-rechazado { border-left-color: #888; opacity: 0.5; }
.rep-info { display: flex; flex-direction: column; gap: 3px; flex: 1; min-width: 0; }
.rep-motivo { font-size: 0.82rem; font-weight: 600; color: #fff; }
.rep-autor { font-size: 0.68rem; color: #9bd; }
.rep-desc { font-size: 0.7rem; color: #aaa; }
.rep-estado { font-size: 0.62rem; color: #ffcc66; text-transform: uppercase; }
.rep-acciones { display: flex; gap: 4px; flex-shrink: 0; }
.ico.ok, .ico.no { font-size: 1.1rem; }
</style>