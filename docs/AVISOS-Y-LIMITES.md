# Cuchicheo

Mensajería tipo Telegram que corre en el navegador, sin base de datos. Un teléfono o computadora hace de servidor casero (`servidor.html`) y los demás usan la app (`index.html`). Todo se publica en GitHub Pages.

## Qué incluye

- Chats 1 a 1 y grupos.
- Fotos (se comprimen) y archivos de hasta 500 KB.
- Escribiendo, enviado, entregado y leído.
- Cuenta con nombre y apellido, foto, portada, fecha de nacimiento, ciudad y "sobre mí". Todo se guarda en el teléfono.
- Número de teléfono falso asignado al azar. El buscador encuentra por nombre, apellido o número.
- Cifrado de extremo a extremo: el servidor solo ve datos cifrados.
- Buzón temporal: si el destinatario no está, el servidor guarda el mensaje cifrado y lo borra al entregarlo o al vencer el plazo (6 h, 24 h, 48 h o 7 días, a elección del administrador).
- Si el servidor está apagado, los teléfonos que ya se conocen se escriben directo entre ellos.

## Publicar

1. Sube `index.html`, `servidor.html` y este `README.md` a un repositorio (en la raíz o dentro de una carpeta, pero los dos HTML juntos).
2. Settings > Pages > Deploy from a branch > `main` / `(root)`.
3. Abre `.../servidor.html` en el teléfono o computadora que hará de servidor, pon un código de sala (mejor uno poco obvio, como `cuchicheo2026`) y toca "Abrir servidor". Deja la página abierta.
4. Comparte el enlace o el QR que aparece. Cada persona crea su cuenta; el punto verde indica que encontró tu servidor.

## Avisos con la app cerrada (opcional)
Sube también `sw.js`, `manifest.webmanifest`, `icon-192.png` e `icon-512.png` junto a `index.html` y `servidor.html`.

1. En `servidor.html`, panel "Avisos con la app cerrada", toca "Generar claves". Verás VAPID_PUBLIC y VAPID_PRIVATE.
2. En Cloudflare (cuenta gratis): Workers y Pages, Create, Hello World, pega el contenido de `worker.js` y publica.
3. En Settings, Variables and Secrets de esa función: `VAPID_PUBLIC` (texto), `VAPID_PRIVATE` (secreto) y, si quieres, `TOKEN` (secreto, una clave inventada por ti).
4. Copia la dirección de la función (termina en `.workers.dev`) en el servidor, escribe el mismo token y toca "Conectar".
5. En la app, la gente toca "Activar avisos" en la lista de chats.

La función solo manda un aviso vacío. El mensaje sigue yendo cifrado por el servidor, y el aviso solo sale si la persona no está conectada.

## Cómo funciona

- Conexiones: WebRTC con [PeerJS](https://peerjs.com/) (se carga desde jsDelivr, con respaldo en unpkg). El servidor público de PeerJS solo ayuda al primer contacto.
- Identidad: cada teléfono crea dos pares de claves (ECDH P-256 para cifrar, ECDSA P-256 para firmar) y las guarda en IndexedDB. El identificador es un resumen de la clave de firma.
- Mensajes 1 a 1: clave AES-GCM derivada con ECDH + HKDF. Grupos: clave AES-GCM del grupo, repartida a cada miembro por su canal cifrado. Todo va firmado.
- El servidor verifica quién eres con una firma al conectarte, guarda el directorio (nombre, apellido, número, foto pequeña y claves públicas) y reparte los mensajes cifrados.

## Límites

- El servidor es una página del navegador. Si se cierra o el teléfono la suspende, no hay buzón ni buscador. Una computadora con la pestaña abierta es más estable que un teléfono.
- Algunas redes móviles no permiten conexiones WebRTC directas (no hay servidor TURN). Si alguien no conecta, que pruebe con wifi.
- El servidor ve quién habla con quién, cuándo y de qué tamaño son los mensajes, y los miembros de cada grupo. No ve el contenido. En el primer contacto confías en el directorio del servidor; todavía no hay comparación de códigos de seguridad.
- Las claves viven solo en cada teléfono. Si se borran los datos del sitio, se pierde la cuenta y el historial. No hay varios dispositivos por cuenta.
- Al sacar a alguien de un grupo no se cambia la clave del grupo (en esta versión solo se puede salir o añadir).
- No hay notificaciones con la app cerrada.

- Los avisos con la app cerrada no se probaron con Cloudflare, Google ni Apple reales: solo con simulaciones. Si el servidor (la pestaña del admin) está dormido, tampoco salen avisos.
- La referencia de 25 usuarios por unidad en las torres es solo un dibujo. El límite real depende del aparato del admin y no está medido.
