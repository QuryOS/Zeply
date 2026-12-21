# Cuchicheo

Chat cifrado entre telefonos, con un servidor casero (una pagina abierta del admin).

## Estructura
```
index.html            App de chat (la que usa la gente)
servidor.html         Pagina del admin: servidor, buzon, buscador, torres, avisos
sw.js                 Service worker de los avisos (debe estar en la raiz)
manifest.webmanifest  Datos para instalar la app
css/
  estilos.css         Estilos compartidos
  servidor.css        Torres de servidores
js/
  comun.js            Utilidades, cifrado, almacenamiento, iconos SVG
  cliente-red.js      Conexion, mensajes, grupos, avisos
  cliente-ui.js       Pantallas del chat
  servidor.js         Logica del servidor
  vendor/qrcode.js    Generador de QR (MIT)
icons/                Iconos de la app
worker/worker.js      Funcion de Cloudflare para los avisos (no se publica en GitHub Pages)
docs/                 Guia de avisos y limites
```

## Publicar
Sube todo el contenido de esta carpeta a la raiz de tu repo y publica con tu flujo (YML) de GitHub Pages.
- Pagina del chat: `https://TU_USUARIO.github.io/REPO/`
- Pagina del servidor: `https://TU_USUARIO.github.io/REPO/servidor.html`

Los avisos con la app cerrada son opcionales: ver `docs/AVISOS-Y-LIMITES.md`.
