const express = require('express');
const cors = require('cors');
const mysql = require('mysql2/promise');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { SECRETO, verificarToken } = require('./auth');
const app = express();
app.use(cors());
app.use(express.json());

// Conexión a MariaDB de XAMPP
const pool = mysql.createPool({
  host: 'localhost',
  user: 'root',       
  password: '',        
  database: 'oruro_sig',
  port: 3306,
});


app.get('/api/rutas', async (req, res) => {
  try {
    const { operador } = req.query;
    let sql = 'SELECT id, ref, name, origen, operador, geojson FROM rutas';
    const params = [];
    if (operador) {
      sql += ' WHERE operador = ?';
      params.push(operador);
    }
    const [rows] = await pool.query(sql, params);
    const features = rows.map((r) => {
      const geom = JSON.parse(r.geojson);
      return {
        type: 'Feature',
        properties: {
          id: r.id,
          ref: r.ref,
          name: r.name,
          origen: r.origen,
          operador: r.operador,
          longitudKm: +(longitudGeom(geom) / 1000).toFixed(1),
        },
        geometry: geom,
      };
    });
    res.json({ type: 'FeatureCollection', features });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});


app.get('/api/paradas', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT id, name, lat, lng FROM paradas');
    const features = rows.map((p) => ({
      type: 'Feature',
      properties: { id: p.id, name: p.name },
      geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
    }));
    res.json({ type: 'FeatureCollection', features });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});


app.get('/api/rutas/buscar', async (req, res) => {
  try {
    const q = `%${req.query.q || ''}%`;
    const [rows] = await pool.query(
      'SELECT id, ref, name, origen, operador, geojson FROM rutas WHERE ref LIKE ? OR name LIKE ?',
      [q, q]
    );
    const features = rows.map((r) => ({
      type: 'Feature',
      properties: { id: r.id, ref: r.ref, name: r.name, origen: r.origen },
      geometry: JSON.parse(r.geojson),
    }));
    res.json({ type: 'FeatureCollection', features });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});



app.get('/api/rutas/cercanas', async (req, res) => {
  try {
    const lat = parseFloat(req.query.lat);
    const lng = parseFloat(req.query.lng);
    const radio = parseFloat(req.query.radio) || 400; // metros

    const [rows] = await pool.query('SELECT id, ref, name, origen, geojson FROM rutas');

    // Distancia aproximada punto a  punto en metros 
    const distMetros = (lat1, lng1, lat2, lng2) => {
      const R = 6371000;
      const toRad = (d) => (d * Math.PI) / 180;
      const dLat = toRad(lat2 - lat1);
      const dLng = toRad(lng2 - lng1);
      const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
      return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    };

  
    const puntosDe = (geom) => {
      if (geom.type === 'LineString') return geom.coordinates;
      if (geom.type === 'MultiLineString') return geom.coordinates.flat();
      return [];
    };

    const cercanas = [];
    for (const r of rows) {
      const geom = JSON.parse(r.geojson);
      const pts = puntosDe(geom);
      
      if (rutaPasaCerca(pts, lat, lng, radio)) {
        cercanas.push({ id: r.id, ref: r.ref, name: r.name, origen: r.origen });
      }
    }

    res.json({ rutas: cercanas });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/stats', async (req, res) => {
  try {
    const [[{ totalRutas }]] = await pool.query('SELECT COUNT(*) AS totalRutas FROM rutas');
    const [[{ totalParadas }]] = await pool.query('SELECT COUNT(*) AS totalParadas FROM paradas');
    const [operadores] = await pool.query(
      'SELECT operador, COUNT(*) AS cantidad FROM rutas WHERE operador IS NOT NULL GROUP BY operador ORDER BY cantidad DESC'
    );

    
    const [rows] = await pool.query('SELECT geojson FROM rutas');
    let longitudTotal = 0;
    for (const r of rows) {
      longitudTotal += longitudGeom(JSON.parse(r.geojson));
    }

    res.json({
      totalRutas,
      totalParadas,
      operadores,
      longitudTotalKm: +(longitudTotal / 1000).toFixed(1),
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});


app.get('/api/operadores', async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT DISTINCT operador FROM rutas WHERE operador IS NOT NULL ORDER BY operador'
    );
    res.json({ operadores: rows.map((r) => r.operador) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});


function distMetros(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function longitudLinea(coords) {
  let total = 0;
  for (let i = 1; i < coords.length; i++) {
    total += distMetros(coords[i - 1][1], coords[i - 1][0], coords[i][1], coords[i][0]);
  }
  return total;
}

function longitudGeom(geom) {
  if (geom.type === 'LineString') return longitudLinea(geom.coordinates);
  if (geom.type === 'MultiLineString')
    return geom.coordinates.reduce((s, linea) => s + longitudLinea(linea), 0);
  return 0;
}

function distPuntoASegmento(plat, plng, alat, alng, blat, blng) {
 
  const mPorGradoLat = 111320;
  const mPorGradoLng = 111320 * Math.cos((plat * Math.PI) / 180);

  const px = plng * mPorGradoLng, py = plat * mPorGradoLat;
  const ax = alng * mPorGradoLng, ay = alat * mPorGradoLat;
  const bx = blng * mPorGradoLng, by = blat * mPorGradoLat;

  const dx = bx - ax, dy = by - ay;
  const lenSq = dx * dx + dy * dy;

  let t = lenSq === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t)); 
  const projX = ax + t * dx, projY = ay + t * dy;
  return Math.hypot(px - projX, py - projY);
}

function rutaPasaCerca(pts, lat, lng, radio) {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    
    const d = distPuntoASegmento(lat, lng, a[1], a[0], b[1], b[0]);
    if (d <= radio) return true;
  }
  return false;
}

app.get('/api/paradas/cercanas', async (req, res) => {
  try {
    const lat = parseFloat(req.query.lat);
    const lng = parseFloat(req.query.lng);
    const radio = parseFloat(req.query.radio) || 400;

    const [rows] = await pool.query('SELECT id, name, lat, lng FROM paradas');

    const cercanas = rows
      .map((p) => ({
        id: p.id,
        name: p.name,
        lat: p.lat,
        lng: p.lng,
        distancia: Math.round(distMetros(lat, lng, p.lat, p.lng)),
      }))
      .filter((p) => p.distancia <= radio)
      .sort((a, b) => a.distancia - b.distancia);

    res.json({ paradas: cercanas });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/transbordos', async (req, res) => {
  try {
    const olat = parseFloat(req.query.olat);
    const olng = parseFloat(req.query.olng);
    const dlat = parseFloat(req.query.dlat);
    const dlng = parseFloat(req.query.dlng);
    const radio = parseFloat(req.query.radio) || 400;
    const radioCruce = 500; 

    const [rows] = await pool.query('SELECT id, ref, name, geojson FROM rutas');
    const rutas = rows.map((r) => ({
      id: r.id, ref: r.ref, name: r.name,
      pts: puntosDe(JSON.parse(r.geojson)),
    }));

    const pasaCerca = (pts, lat, lng) => rutaPasaCerca(pts, lat, lng, radio);
    console.log('Params recibidos:', { olat, olng, dlat, dlng, radio });
    console.log('Primera ruta, primeros puntos:', rutas[0]?.pts?.slice(0, 2));
    const rutasO = rutas.filter((r) => pasaCerca(r.pts, olat, olng));
    const rutasD = rutas.filter((r) => pasaCerca(r.pts, dlat, dlng));
    console.log('=== TRANSBORDOS DEBUG ===');
    console.log('Rutas cerca del ORIGEN:', rutasO.length, rutasO.map(r => r.ref));
    console.log('Rutas cerca del DESTINO:', rutasD.length, rutasD.map(r => r.ref));

    const transbordos = [];
    for (const ro of rutasO) {
      for (const rd of rutasD) {
        if (ro.id === rd.id) continue; 
   
        let cruce = null;
        let mejorDist = Infinity;
        for (const co of ro.pts) {
          for (const cd of rd.pts) {
            const d = distMetros(co[1], co[0], cd[1], cd[0]);
            if (d < mejorDist) {
              mejorDist = d;
             
              cruce = {
                lat: (co[1] + cd[1]) / 2,
                lng: (co[0] + cd[0]) / 2,
              };
            }
          }
        }
       
        if (cruce && mejorDist <= 150) {
          transbordos.push({
            lineaA: { id: ro.id, ref: ro.ref, name: ro.name },
            lineaB: { id: rd.id, ref: rd.ref, name: rd.name },
            puntoCambio: cruce,
          });
        }
      }
    }

    
    res.json({ transbordos: transbordos.slice(0, 5) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});


function puntosDe(geom) {
  if (geom.type === 'LineString') return geom.coordinates;
  if (geom.type === 'MultiLineString') return geom.coordinates.flat();
  return [];
}

app.get('/api/lugares', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT id, nombre, tipo, lat, lng FROM lugares');
    res.json({ lugares: rows });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});
// ===== AUTENTICACIÓN =====


app.post('/api/auth/registro', async (req, res) => {
  try {
    const { usuario, password } = req.body;
    if (!usuario || !password) {
      return res.status(400).json({ error: 'Faltan usuario o password' });
    }
    const hash = await bcrypt.hash(password, 10);
    await pool.query('INSERT INTO admins (usuario, password) VALUES (?, ?)', [usuario, hash]);
    res.json({ ok: true, mensaje: 'Admin creado' });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ error: 'Ese usuario ya existe' });
    }
    res.status(500).json({ error: e.message });
  }
});


app.post('/api/auth/login', async (req, res) => {
  try {
    const { usuario, password } = req.body;
    const [rows] = await pool.query('SELECT * FROM admins WHERE usuario = ?', [usuario]);
    if (rows.length === 0) {
      return res.status(401).json({ error: 'Usuario o contraseña incorrectos' });
    }
    const admin = rows[0];
    const valido = await bcrypt.compare(password, admin.password);
    if (!valido) {
      return res.status(401).json({ error: 'Usuario o contraseña incorrectos' });
    }
    const token = jwt.sign({ id: admin.id, usuario: admin.usuario }, SECRETO, { expiresIn: '8h' });
    res.json({ ok: true, token, usuario: admin.usuario });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});


app.get('/api/auth/verificar', verificarToken, (req, res) => {
  res.json({ ok: true, admin: req.admin });
});
// ===== CRUD DE LUGARES  =====

app.post('/api/lugares', verificarToken, async (req, res) => {
  try {
    const { nombre, lat, lng } = req.body;
    if (!nombre || lat == null || lng == null) {
      return res.status(400).json({ error: 'Faltan datos (nombre, lat, lng)' });
    }
    const [result] = await pool.query(
      'INSERT INTO lugares (nombre, tipo, lat, lng) VALUES (?, ?, ?, ?)',
      [nombre, 'turistico', lat, lng]
    );
    res.json({ ok: true, id: result.insertId });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Editar un lugar (nombre y/o ubicación)
app.put('/api/lugares/:id', verificarToken, async (req, res) => {
  try {
    const { nombre, lat, lng } = req.body;
    await pool.query(
      'UPDATE lugares SET nombre = ?, lat = ?, lng = ? WHERE id = ?',
      [nombre, lat, lng, req.params.id]
    );
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});


app.delete('/api/lugares/:id', verificarToken, async (req, res) => {
  try {
    await pool.query('DELETE FROM lugares WHERE id = ?', [req.params.id]);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/rutas/directas', async (req, res) => {
  try {
    const olat = parseFloat(req.query.olat);
    const olng = parseFloat(req.query.olng);
    const dlat = parseFloat(req.query.dlat);
    const dlng = parseFloat(req.query.dlng);
    const radio = parseFloat(req.query.radio) || 400;

    const [rows] = await pool.query('SELECT id, ref, name, origen, geojson FROM rutas');

    const directas = [];      
    const soloOrigen = [];    
    const soloDestino = [];   
    const sentidoInverso = []; 

    for (const r of rows) {
      const pts = puntosDe(JSON.parse(r.geojson)); 

  
      let idxO = -1, distO = Infinity;
      let idxD = -1, distD = Infinity;

      for (let i = 0; i < pts.length; i++) {
        const lat = pts[i][1], lng = pts[i][0];
        const dO = distMetros(olat, olng, lat, lng);
        const dD = distMetros(dlat, dlng, lat, lng);
        if (dO < distO) { distO = dO; idxO = i; }
        if (dD < distD) { distD = dD; idxD = i; }
      }

      const cercaO = distO <= radio;
      const cercaD = distD <= radio;
      const info = { id: r.id, ref: r.ref, name: r.name, origen: r.origen };

      if (cercaO && cercaD) {
        if (idxO < idxD) {
          directas.push(info);          
        } else {
          sentidoInverso.push(info);    
        }
      } else if (cercaO) {
        soloOrigen.push(info);
      } else if (cercaD) {
        soloDestino.push(info);
      }
    }

    res.json({ directas, soloOrigen, soloDestino, sentidoInverso });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});
// ===== BLOQUEOS =====


app.get('/api/bloqueos', async (req, res) => {
  try {

    const [rows] = await pool.query(`
      SELECT id, motivo, geojson, fecha_inicio, fecha_fin
      FROM bloqueos
      WHERE activo = 1
        AND (
          (fecha_inicio IS NULL AND fecha_fin IS NULL)
          OR (CURDATE() BETWEEN fecha_inicio AND fecha_fin)
        )
    `);
    const features = rows.map((b) => ({
      type: 'Feature',
      properties: { id: b.id, motivo: b.motivo, fecha_inicio: b.fecha_inicio, fecha_fin: b.fecha_fin },
      geometry: JSON.parse(b.geojson),
    }));
    res.json({ type: 'FeatureCollection', features });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});
app.get('/api/bloqueos/todos', verificarToken, async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT id, motivo, fecha_inicio, fecha_fin, activo FROM bloqueos ORDER BY fecha_inicio DESC');
    res.json({ bloqueos: rows });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/bloqueos', verificarToken, async (req, res) => {
  try {
    const { motivo, puntos, fecha_inicio, fecha_fin } = req.body;
    if (!motivo || !puntos || puntos.length < 2) {
      return res.status(400).json({ error: 'Faltan motivo o al menos 2 puntos' });
    }
    const geojson = JSON.stringify({ type: 'LineString', coordinates: puntos });
    const [result] = await pool.query(
      'INSERT INTO bloqueos (motivo, geojson, activo, fecha_inicio, fecha_fin) VALUES (?, ?, 1, ?, ?)',
      [motivo, geojson, fecha_inicio || null, fecha_fin || null]
    );
    res.json({ ok: true, id: result.insertId });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});


app.delete('/api/bloqueos/:id', verificarToken, async (req, res) => {
  try {
    await pool.query('DELETE FROM bloqueos WHERE id = ?', [req.params.id]);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});


app.get('/api/rutas/afectadas', async (req, res) => {
  try {
    const umbral = parseFloat(req.query.umbral) || 25;

    const [bloqs] = await pool.query(`
      SELECT geojson FROM bloqueos
      WHERE activo = 1
        AND ((fecha_inicio IS NULL AND fecha_fin IS NULL)
          OR (CURDATE() BETWEEN fecha_inicio AND fecha_fin))
    `);
    if (bloqs.length === 0) return res.json({ afectadas: [] });

   
    const tramosBloqueo = bloqs.map((b) => puntosDe(JSON.parse(b.geojson)));

    const [rutas] = await pool.query('SELECT id, ref, name, geojson FROM rutas');
    const afectadas = [];

    for (const r of rutas) {
      const pts = puntosDe(JSON.parse(r.geojson));
      let chocada = false;

   
      for (const tramo of tramosBloqueo) {
        for (const p of pts) {
   
          for (let i = 1; i < tramo.length; i++) {
            const a = tramo[i - 1], b = tramo[i];
            const d = distPuntoASegmento(p[1], p[0], a[1], a[0], b[1], b[0]);
            if (d <= umbral) { chocada = true; break; }
          }
          if (chocada) break;
        }
        if (chocada) break;
      }

      if (chocada) afectadas.push({ id: r.id, ref: r.ref, name: r.name });
    }

    res.json({ afectadas });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: e.message });
  }
});

app.put('/api/bloqueos/:id', verificarToken, async (req, res) => {
  try {
    const { motivo, puntos, activo } = req.body;
   
    if (puntos && puntos.length >= 2) {
      const geojson = JSON.stringify({ type: 'LineString', coordinates: puntos });
      await pool.query('UPDATE bloqueos SET motivo = ?, geojson = ? WHERE id = ?', [motivo, geojson, req.params.id]);
    } else {
      await pool.query('UPDATE bloqueos SET motivo = ? WHERE id = ?', [motivo, req.params.id]);
    }
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/incidentes', async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT id, categoria, nombre, tipo, descripcion, impacto, estado,
             fecha_inicio, fecha_fin, hora_inicio, hora_fin, dias_func, fuente, geojson
      FROM incidentes
    `);
    const features = rows.map((r) => ({
      type: 'Feature',
      properties: {
        id: r.id, categoria: r.categoria, nombre: r.nombre, tipo: r.tipo,
        descripcion: r.descripcion, impacto: r.impacto, estado: r.estado,
        fecha_inicio: r.fecha_inicio, fecha_fin: r.fecha_fin,
        hora_inicio: r.hora_inicio, hora_fin: r.hora_fin,
        dias_func: r.dias_func, fuente: r.fuente,
      },
      geometry: JSON.parse(r.geojson),
    }));
    res.json({ type: 'FeatureCollection', features });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});
// AUTENTICACIÓN DE USUAR


app.post('/api/usuarios/registro', async (req, res) => {
  try {
    const { nombre, email, password } = req.body;
    if (!nombre || !email || !password) {
      return res.status(400).json({ error: 'Faltan nombre, email o contraseña' });
    }
    const hash = await bcrypt.hash(password, 10);
    const [r] = await pool.query(
      'INSERT INTO usuarios (nombre, email, password) VALUES (?, ?, ?)',
      [nombre, email, hash]
    );
    const token = jwt.sign({ id: r.insertId, nombre, tipo: 'usuario' }, SECRETO, { expiresIn: '8h' });
    res.json({ ok: true, token, nombre });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') return res.status(400).json({ error: 'Ese email ya está registrado' });
    res.status(500).json({ error: e.message });
  }
});

// Login de usuario
app.post('/api/usuarios/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const [rows] = await pool.query('SELECT * FROM usuarios WHERE email = ?', [email]);
    if (rows.length === 0) return res.status(401).json({ error: 'Email o contraseña incorrectos' });
    const u = rows[0];
    const ok = await bcrypt.compare(password, u.password);
    if (!ok) return res.status(401).json({ error: 'Email o contraseña incorrectos' });
    const token = jwt.sign({ id: u.id, nombre: u.nombre, tipo: 'usuario' }, SECRETO, { expiresIn: '8h' });
    res.json({ ok: true, token, nombre: u.nombre });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});


// Crear reporte 
app.post('/api/reportes', verificarToken, async (req, res) => {
  try {
    const { motivo, descripcion, lat, lng } = req.body;
    if (!motivo || lat == null || lng == null) {
      return res.status(400).json({ error: 'Faltan motivo o ubicación' });
    }
    await pool.query(
      'INSERT INTO reportes (usuario_id, motivo, descripcion, lat, lng) VALUES (?, ?, ?, ?, ?)',
      [req.admin.id, motivo, descripcion || null, lat, lng]
    );
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Admin ve todos los reportes con el nombre del usuario
app.get('/api/reportes', verificarToken, async (req, res) => {
  try {
    const [rows] = await pool.query(`
      SELECT r.*, u.nombre AS usuario_nombre, u.email AS usuario_email
      FROM reportes r LEFT JOIN usuarios u ON r.usuario_id = u.id
      ORDER BY r.creado DESC
    `);
    res.json({ reportes: rows });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Admin aprueba/rechaza
app.put('/api/reportes/:id', verificarToken, async (req, res) => {
  try {
    await pool.query('UPDATE reportes SET estado = ? WHERE id = ?', [req.body.estado, req.params.id]);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});
app.listen(3001, () => console.log('API SIG corriendo en http://localhost:3001'));