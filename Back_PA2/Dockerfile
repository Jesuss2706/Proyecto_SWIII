# Imagen de producción del backend (Express). Render la construye desde esta carpeta.
FROM node:22-alpine

WORKDIR /app
ENV NODE_ENV=production

# Primero solo las dependencias: así Docker reutiliza esta capa si no cambió package*.json
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY src ./src

# Render define PORT (por defecto 10000); en local se usa 3000.
EXPOSE 3000
USER node
CMD ["node", "src/server.js"]