const jwt = require('jsonwebtoken');

const SECRETO = 'oruro_sig_clave_secreta_2026'; 

// Middleware: protege rutas que requieren admin logueado
function verificarToken(req, res, next) {
  const header = req.headers['authorization'];
  if (!header) return res.status(401).json({ error: 'Sin token' });

  const token = header.split(' ')[1]; 
  if (!token) return res.status(401).json({ error: 'Token mal formado' });

  try {
    const payload = jwt.verify(token, SECRETO);
    req.admin = payload; 
    next();
  } catch (e) {
    return res.status(401).json({ error: 'Token inválido o expirado' });
  }
}

module.exports = { SECRETO, verificarToken };