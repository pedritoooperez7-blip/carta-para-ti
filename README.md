# Para ti

Cinco cartas en sobres: Verónica, Yodanki, los amigos, Allá (Gisela) y Neida.

El texto y las fotos van cifrados. No están en el repositorio. Cada persona abre la suya con una llave que no se publica aquí.

- La web está en `docs/` y la API en `server/`.
- Railway sirve la web y la API desde el mismo dominio.
- En Railway, configura el directorio raíz del servicio como la raíz del repositorio. El `package.json` de la raíz instala las dependencias del servidor y arranca la API.
- Configura las variables de entorno indicadas en `server/.env.example`.
- Los enlaces nuevos usan el dominio de Railway. Los enlaces anteriores de GitHub Pages siguen consultando la API de Railway.
