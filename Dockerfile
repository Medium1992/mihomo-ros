FROM --platform=$BUILDPLATFORM alpine:latest AS package
ARG TARGETARCH
ARG TARGETVARIANT
ARG MIHOMO_VERSION=latest
ARG MIHOMO_CUSTOM_CORE=0
ARG MIHOMO_REPO=MetaCubeX/mihomo
ARG MIHOMO_CUSTOM_REPO=Medium1992/mihomo-proxy-ros
ARG AMD64VERSION=v3
# gvisor is a core built with gVisor (needed for tun stack: gvisor/mixed and
# Tailscale). In the mihomo-proxy-ros release such assets live under a separate
# mihomo-gvisor-linux-* prefix. Upstream MetaCubeX has no variant without gVisor:
# its mihomo-linux-* already include gVisor, so the prefix doesn't change there.
ARG MIHOMO_FLAVOR=
# Straight links instead of api.github.com: its limit is 60 requests an hour per
# IP, and the CI runners share theirs.
RUN apk add --no-cache curl gzip

RUN set -eu; \
    if [ "$MIHOMO_CUSTOM_CORE" = "1" ]; then \
      RELEASE_REPO="$MIHOMO_CUSTOM_REPO"; \
    else \
      RELEASE_REPO="$MIHOMO_REPO"; \
    fi; \
    REL="https://github.com/${RELEASE_REPO}/releases"; \
    TAG="$MIHOMO_VERSION"; \
    if [ "$TAG" = "latest" ]; then \
      TAG="$(curl -fsS --retry 5 --retry-all-errors --retry-delay 3 -o /dev/null -w '%{redirect_url}' "$REL/latest" | sed -n 's|.*/releases/tag/||p')"; \
    fi; \
    [ -n "$TAG" ] || { echo "could not resolve release tag"; exit 1; }; \
    echo "Using mihomo release: ${RELEASE_REPO} ${TAG}"; \
    P="mihomo-linux"; \
    if [ "$MIHOMO_CUSTOM_CORE" = "1" ] && [ -n "$MIHOMO_FLAVOR" ]; then P="mihomo-${MIHOMO_FLAVOR}-linux"; fi; \
    case "$TARGETARCH/$TARGETVARIANT" in \
      amd64/*)  asset="${P}-amd64-${AMD64VERSION}-${TAG}.gz" ;; \
      arm64/*)  asset="${P}-arm64-${TAG}.gz" ;; \
      arm/v7)   asset="${P}-armv7-${TAG}.gz" ;; \
      arm/v5)   asset="${P}-armv5-${TAG}.gz" ;; \
      *)        echo "unsupported target arch: ${TARGETARCH}/${TARGETVARIANT}"; exit 1 ;; \
    esac; \
    URL="$REL/download/${TAG}/${asset}"; \
    echo "Downloading: $URL"; \
    mkdir -p /final/usr/local/bin; \
    curl -fsSL --retry 5 --retry-all-errors --retry-delay 3 "$URL" -o /tmp/mihomo.gz; \
    gunzip -c /tmp/mihomo.gz > /final/usr/local/bin/mihomo; \
    rm -f /tmp/mihomo.gz

# MIHOMO_UPX=1 makes the images with the -upx suffix: the core is packed by UPX and
# takes ~12 MiB of the router's storage instead of ~50. In exchange it is unpacked
# into memory on every start: it starts slower, and the kernel can't evict the
# unpacked code any more. The argument is declared here and not at the top, so that
# the layers above come from the cache.
ARG MIHOMO_UPX=0
RUN if [ "$MIHOMO_UPX" = "1" ]; then \
      apk add --no-cache upx && \
      chmod +x /final/usr/local/bin/mihomo && \
      upx --lzma --best -q /final/usr/local/bin/mihomo && \
      upx -t -q /final/usr/local/bin/mihomo; \
    fi

RUN mkdir -p /final/etc/mihomo/scripts \
             /final/etc/mihomo/scripts-post \
             /final/etc/mihomo/proxy-providers \
             /final/etc/mihomo/provider-rules
COPY www/                /final/www/
COPY config/config.yaml  /final/etc/mihomo/config.yaml.default
COPY config/scripts/      /final/etc/mihomo/scripts/
COPY config/scripts-post/ /final/etc/mihomo/scripts-post/
COPY entrypoint.sh       /final/entrypoint.sh
# Only the CGI endpoints get +x; _lib.sh/_guard.sh are shared helpers that are
# sourced from inside, and httpd must not be able to run them as CGI.
RUN chmod +x /final/entrypoint.sh /final/usr/local/bin/mihomo && \
    chmod 0755 /final/www/cgi-bin/* && \
    chmod 0644 /final/www/cgi-bin/_*.sh

# armv7/armv5 only use iptables (no nft there): drop the nft scripts
# and the backend selection/install script (05-fw-modules: not needed on these builds,
# and armv5 has no apk either).
RUN if [ "$TARGETARCH" = "arm" ] && { [ "$TARGETVARIANT" = "v7" ] || [ "$TARGETVARIANT" = "v5" ]; }; then \
      rm -f /final/etc/mihomo/scripts/*nft*.sh* \
            /final/etc/mihomo/scripts-post/*nft*.sh* \
            /final/etc/mihomo/scripts/05-fw-modules.sh; \
    fi


# Base images per platform. Alpine has no armv5, so for it take scratch
# and unpack the ready Buildroot rootfs (busybox httpd + iptables + openssl).
FROM --platform=linux/amd64  alpine:latest AS linux-amd64
FROM --platform=linux/arm64  alpine:latest AS linux-arm64
FROM --platform=linux/arm/v7 alpine:latest AS linux-armv7
FROM --platform=linux/arm/v5 scratch       AS linux-armv5
ADD rootfs.tar /

FROM ${TARGETOS}-${TARGETARCH}${TARGETVARIANT}
ARG TARGETARCH
ARG TARGETVARIANT

COPY --from=package /final /

# armv5 (Buildroot rootfs) already has the needed packages and no apk; skip.
RUN if [ "$TARGETARCH" = "arm64" ] || [ "$TARGETARCH" = "amd64" ]; then \
        apk add --no-cache ca-certificates busybox-extras openssl tzdata iproute2 nftables; \
    elif [ "$TARGETARCH" = "arm" ] && [ "$TARGETVARIANT" = "v7" ]; then \
        apk add --no-cache ca-certificates busybox-extras openssl tzdata iproute2 iptables iptables-legacy; \
    fi && \
    if ( [ "$TARGETARCH" = "arm64" ] || [ "$TARGETARCH" = "amd64" ] || \
         ( [ "$TARGETARCH" = "arm" ] && [ "$TARGETVARIANT" = "v7" ] ) ); then \
    rm -f /usr/sbin/iptables /usr/sbin/iptables-save /usr/sbin/iptables-restore && \
    ln -s /usr/sbin/iptables-legacy /usr/sbin/iptables && \
    ln -s /usr/sbin/iptables-legacy-save /usr/sbin/iptables-save && \
    ln -s /usr/sbin/iptables-legacy-restore /usr/sbin/iptables-restore; \
    fi

ENTRYPOINT ["/entrypoint.sh"]
