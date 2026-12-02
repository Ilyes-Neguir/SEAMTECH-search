# The upstream Redis tag is immutable here; refresh Alpine security packages
# during our image build so Trivy evaluates the exact production runtime layer.
FROM redis:7-alpine@sha256:7f7d30b7fdd09467bac58198a1f166dd69789d348d4fe859cccb20e0cf287fbe
USER root
RUN apk upgrade --no-cache
USER redis
