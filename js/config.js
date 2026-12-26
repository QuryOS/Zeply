/* Configuracion fija. Cliente y servidor usan la misma sala, asi nadie escribe ni ve ningun codigo.
   Si cambias SALA, cambialo igual en todo lo que subas (cliente y servidor van juntos). */
const CONFIG = { SALA: "cuchicheo" };
/* Mudanza de direccion: "old" es donde vivian las cuentas, "nuevo" es el dominio propio.
   moveAt: desde esa fecha la direccion vieja solo ofrece mudarse (lunes 28 dic 2026, 00:00 hora de Ecuador). */
const ZP = Object.assign({ old: "https://quryos.github.io", oldPath: "/Zeply/", nuevo: "https://www.zeply.quryos.dev", moveAt: Date.UTC(2026, 11, 28, 5, 0, 0) }, self.__ZP || {});
const ZP_OLD = location.origin === ZP.old;
