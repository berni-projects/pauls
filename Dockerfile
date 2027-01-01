FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000

# Primero las dependencias, para que Docker las guarde en caché.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

COPY server ./server
COPY shared ./shared
COPY public ./public

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s CMD wget -qO /dev/null "http://127.0.0.1:${PORT}/health" || exit 1
USER node
CMD ["node", "server/index.js"]
