# 6j0.org website: the static page in index.html (plus its font in fonts/, the 3D background bundled from
# mirrors.js, and the chat's answers from chat.yaml), served by unprivileged nginx (uid 101) on port 8080.

# Check chat.yaml and turn it into dist/chat.json, and bundle mirrors.js and the parts of three.js it uses
# into one minified file.
FROM node:22-alpine AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY build-chat.mjs chat.yaml mirrors.js ./
RUN npm run build

# nginx-unprivileged keeps its pid file and temp directories in /tmp, so with a read-only root filesystem
# only /tmp needs to be writable (an emptyDir in Kubernetes).
FROM nginxinc/nginx-unprivileged:1.29-alpine

# Replacing default.conf also makes the image's entrypoint skip its listen-on-IPv6 rewrite, which would
# fail on a read-only root filesystem.
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY index.html /usr/share/nginx/html/
COPY fonts/ /usr/share/nginx/html/fonts/
COPY --from=build /src/dist/ /usr/share/nginx/html/dist/

EXPOSE 8080
