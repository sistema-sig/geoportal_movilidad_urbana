<template>
  <div class="user-overlay">
    <div class="user-box">
      <button class="cerrar" @click="$emit('cerrar')">✕</button>

      <h2>{{ modoRegistro ? ' Crear cuenta' : ' Iniciar sesión' }}</h2>

      <input v-if="modoRegistro" v-model="nombre" placeholder="Tu nombre" class="campo" />
      <input v-model="email" type="email" placeholder="Correo electrónico" class="campo" />
      <input v-model="password" type="password" placeholder="Contraseña" class="campo" @keyup.enter="enviar" />

      <button class="btn" @click="enviar">{{ modoRegistro ? 'Registrarme' : 'Entrar' }}</button>
      <p v-if="error" class="error">{{ error }}</p>

      <p class="cambiar">
        {{ modoRegistro ? '¿Ya tienes cuenta?' : '¿No tienes cuenta?' }}
        <a @click="modoRegistro = !modoRegistro; error = ''">
          {{ modoRegistro ? 'Inicia sesión' : 'Regístrate' }}
        </a>
      </p>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'

const API = 'http://localhost:3001/api'
const emit = defineEmits(['cerrar', 'logueado'])

const modoRegistro = ref(false)
const nombre = ref('')
const email = ref('')
const password = ref('')
const error = ref('')

async function enviar() {
  error.value = ''
  const url = modoRegistro.value ? `${API}/usuarios/registro` : `${API}/usuarios/login`
  const body = modoRegistro.value
    ? { nombre: nombre.value, email: email.value, password: password.value }
    : { email: email.value, password: password.value }

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const data = await res.json()
    if (data.ok) {
      localStorage.setItem('user_token', data.token)
      localStorage.setItem('user_nombre', data.nombre)
      emit('logueado', data.nombre)
    } else {
      error.value = data.error || 'Error'
    }
  } catch (e) {
    error.value = 'No se pudo conectar al servidor'
  }
}
</script>

<style scoped>
.user-overlay {
  position: fixed; inset: 0; background: rgba(0,0,0,0.6);
  display: flex; align-items: center; justify-content: center; z-index: 3000;
}
.user-box {
  position: relative; width: 320px; background: #1a1a2e; color: #eee;
  padding: 28px 24px; border-radius: 12px; box-shadow: 0 10px 40px rgba(0,0,0,0.5);
}
.cerrar { position: absolute; top: 10px; right: 12px; background: none; border: none; color: #eee; font-size: 1.2rem; cursor: pointer; }
h2 { font-size: 1.1rem; margin-bottom: 16px; }
.campo { width: 100%; padding: 10px; margin-bottom: 10px; border-radius: 6px; border: none; }
.btn { width: 100%; padding: 10px; border: none; border-radius: 6px; background: #e94560; color: white; font-weight: 600; cursor: pointer; }
.error { color: #ff6b6b; font-size: 0.8rem; margin-top: 8px; }
.cambiar { font-size: 0.78rem; color: #aaa; margin-top: 14px; text-align: center; }
.cambiar a { color: #e94560; cursor: pointer; text-decoration: underline; }
</style>