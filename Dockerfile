FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000 DATA_DIR=/data
COPY package.json ./
COPY src ./src
RUN mkdir -p /data
EXPOSE 3000
# A seed roda dentro do boot do servidor (createApp), de forma idempotente.
CMD ["node", "--disable-warning=ExperimentalWarning", "src/server.js"]
