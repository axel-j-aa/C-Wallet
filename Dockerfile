# ----------- BUILDER -----------
FROM node:20-alpine AS builder
WORKDIR /app

# Copiar paquetes
COPY package*.json ./

# Instalar dependencias
RUN npm ci

# Copiar configuraciones de compilación
COPY tsconfig*.json nest-cli.json ./

# Copiar el código fuente
COPY src ./src

# Compilar
RUN npm run build


# ----------- RUNNER -----------
FROM node:20-alpine
WORKDIR /app

ENV NODE_ENV=production

# Copiar package.json y lock
COPY package*.json ./

# Instalar solo dependencias necesarias
RUN npm ci --omit=dev

# Copiar build
COPY --from=builder /app/dist ./dist

# NO USES EXPOSE (Render lo ignora)
# EXPOSE 3000 <-- eliminar

# Ejecutar app
CMD ["node", "dist/main.js"]
