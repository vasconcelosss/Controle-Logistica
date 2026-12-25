FROM node:22-slim AS montagem
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production PASTA_DADOS=/dados
COPY --from=montagem /app/node_modules ./node_modules
COPY --from=montagem /app/dist ./dist
COPY package.json ./
COPY server ./server
COPY shared ./shared
COPY db ./db
RUN mkdir /dados && chown node /dados
USER node
VOLUME /dados
EXPOSE 3000
CMD ["node", "server/index.js"]
