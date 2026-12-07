FROM node:22.22.0-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html postcss.config.js tailwind.config.js tsconfig.json vite.config.ts ./
COPY public ./public
COPY src ./src
ARG VITE_SUPABASE_ANON_KEY
ENV VITE_SUPABASE_URL=same-origin
RUN test -n "$VITE_SUPABASE_ANON_KEY" && npm run build

FROM nginx:1.28.2-alpine
COPY deploy/pi/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
