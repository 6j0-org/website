# 6j0.org website: the static page in index.html (plus its font in fonts/), served by unprivileged nginx (uid 101) on port 8080.
# nginx-unprivileged keeps its pid file and temp directories in /tmp, so with a read-only root filesystem
# only /tmp needs to be writable (an emptyDir in Kubernetes).
FROM nginxinc/nginx-unprivileged:1.29-alpine

# Replacing default.conf also makes the image's entrypoint skip its listen-on-IPv6 rewrite, which would
# fail on a read-only root filesystem.
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY index.html /usr/share/nginx/html/
COPY fonts/ /usr/share/nginx/html/fonts/

EXPOSE 8080
