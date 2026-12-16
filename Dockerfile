FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
COPY client/package*.json client/
COPY server/package*.json server/
RUN npm install --prefix client && npm install --omit=dev --prefix server
COPY shared shared
COPY client client
RUN npm run build --prefix client

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package.json ./
COPY shared shared
COPY server server
COPY --from=build /app/server/node_modules server/node_modules
COPY --from=build /app/client/dist client/dist
EXPOSE 3001
CMD ["node", "server/src/index.js"]
