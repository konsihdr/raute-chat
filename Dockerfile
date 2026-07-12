# Baut die Web-App und liefert sie als statisches nginx aus.
# Node wird nur in der Build-Stage gebraucht — auf dem Server reicht Docker.

FROM node:22-alpine AS build
WORKDIR /build
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json vite.config.ts index.html ./
COPY public ./public
COPY src ./src
RUN npm run build

FROM nginx:alpine
COPY deploy/app-nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /build/dist /usr/share/nginx/html
