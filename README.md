# 6j0.org website

The landing page for [6j0.org](https://6j0.org): the 6j0.org logo in front of a wall of slowly drifting 3D mirrors that catch
pieces of the logo as they tilt into line with it.

## Layout

| Path | What it is |
|---|---|
| `index.html` | The page: logo, text, chat prompt, styles, and the small text and glitch effects. |
| `chat.yaml` | What the chat prompt understands and answers. `build-chat.mjs` checks it and writes `dist/chat.json`. |
| `mirrors.js` | The 3D mirror wall (three.js). esbuild bundles it, with the parts of three.js it uses, into `dist/mirrors.min.js`. |
| `fonts/` | Montserrat Alternates Regular, subset to Latin, and its SIL Open Font License. |
| `nginx.conf` | The nginx server block used in the container image. |
| `Dockerfile` | Builds the bundle in a Node stage, then serves everything with unprivileged nginx on port 8080. |
| `.woodpecker/build.yaml` | CI: builds the image, and publishes it from the default branch and tags. |

`dist/` and `node_modules/` are build output and are not committed.

## Run it locally

You need Node.js and npm.

```sh
npm ci           # install three.js, esbuild, and yaml
npm run build    # write dist/chat.json from chat.yaml, and bundle mirrors.js into dist/mirrors.min.js
python3 -m http.server 8000 --bind 127.0.0.1
```

Then open <http://127.0.0.1:8000/>.

Serve the folder over HTTP rather than opening `index.html` directly: browsers refuse to load module scripts from
`file://` URLs, so the mirror wall would not appear. Any static file server works in place of Python's.

After changing `mirrors.js` or `chat.yaml`, run `npm run build` again and reload. Changes to `index.html` only need a reload.

## Edit the chat

The chat's topics and answers are in `chat.yaml`; the notes at the top of that file explain how questions are matched.
After editing, run `npm run build`: it checks the file and stops with the line and the problem if something is wrong
(bad indentation, a missing answer, or punctuation in a pattern), so a broken file never reaches the site.
CI runs the same check when it builds the image.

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

## Accessibility

Visitors whose system asks for reduced motion get a single still frame of the mirror wall and no text effects. Browsers
without WebGL fall back to a CSS background.
