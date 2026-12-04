# 6j0.org website

The landing page for [6j0.org](https://6j0.org): the 6j0.org logo and "six jay zero dot org", large, in the middle of
the page. It follows the visitor's light or dark mode, and has no scripts or animation.

## Layout

| Path | What it is |
|---|---|
| `index.html` | The page, with its styles inline. |
| `fonts/` | Montserrat Alternates Regular, subset to Latin, and its SIL Open Font License. |
| `nginx.conf` | The nginx server block used in the container image. |
| `Dockerfile` | Serves the page with unprivileged nginx on port 8080. |
| `.woodpecker/build.yaml` | CI: builds the image, and publishes it from the default branch and tags. |

## Run it locally

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Then open <http://127.0.0.1:8000/>. Any static file server works in place of Python's. Opening `index.html` directly
also works, though some browsers then fall back to a different font.

## Run it in a container

The image is what runs in production: nginx on port 8080, with no outside requests from the page.

```sh
docker build -t 6j0-website .
docker run --rm -p 127.0.0.1:8080:8080 6j0-website
```

Then open <http://127.0.0.1:8080/>.

The container runs as an unprivileged user and only needs `/tmp` to be writable, so it also works with a read-only root
filesystem:

```sh
docker run --rm -p 127.0.0.1:8080:8080 --read-only --tmpfs /tmp 6j0-website
```

TLS is not handled here; in the cluster it is terminated at the gateway in front of this container.

## Deployment

Woodpecker CI (`.woodpecker/build.yaml`) builds the image on every push and pull request. Pushes to the default branch
publish it to `registry.gitlab.com/6j0-org/website` as `:latest`, `:<short sha>`, and `:dev-<short sha>-<unix time>`,
and tags publish `:<tag>`. Flux in the worclustershire-deploy repo picks up the newest `dev-*` tag.
