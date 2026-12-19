FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate && npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production UPLOAD_DIR=/app/uploads
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/src ./src
COPY --from=build /app/messages ./messages
COPY --from=build /app/integrations ./integrations
COPY --from=build /app/package.json ./package.json
# The code stays root's and read-only; the app runs as "node" and writes only the uploads (a volume) and Next's cache.
RUN mkdir -p /app/uploads /app/.next/cache && chown node:node /app/uploads /app/.next/cache
USER node
EXPOSE 3000
CMD ["node", "server.js"]
