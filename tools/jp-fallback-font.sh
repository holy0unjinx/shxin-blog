#!/bin/sh
# Noto Serif CJK JP에서 일본어 글자와 번호 기호만 뽑는다.
# style.css의 Noto Serif JP Fallback unicode-range와 범위를 함께 바꿔야 한다.
# 의존 도구: curl, pyftsubset (fonttools와 brotli).
set -eu
cd "$(dirname "$0")/.."

REV=f8d157532fbfaeda587e826d4cd5b21a49186f7c
EXPECTED=d9854c7a8ef170b5a7932558856fd64eb8de0b007cd823fed6f9f514ad2803d3
SRC=$(mktemp)
trap 'rm -f "$SRC"' EXIT
curl -fL --retry 3 \
  "https://raw.githubusercontent.com/notofonts/noto-cjk/$REV/Serif/OTF/Japanese/NotoSerifCJKjp-Regular.otf" \
  -o "$SRC"
printf '%s  %s\n' "$EXPECTED" "$SRC" | sha256sum -c -
# 번호 기호 하나 때문에 수 MB의 한자 글꼴을 내려받지 않도록 세 부분으로 나눈다.
pyftsubset "$SRC" \
  --output-file=fonts/noto-serif-jp-symbols.woff2 \
  --flavor=woff2 --unicodes=U+2150-218F,U+2460-24FF \
  --layout-features='*' --no-hinting
pyftsubset "$SRC" \
  --output-file=fonts/noto-serif-jp-core.woff2 \
  --flavor=woff2 \
  --unicodes=U+2E80-2FFF,U+3000-33FF,U+3400-4DBF,U+4E00-9FFF,U+F900-FAFF,U+1F200-1F2FF \
  --layout-features='*' --no-hinting
pyftsubset "$SRC" \
  --output-file=fonts/noto-serif-jp-rare.woff2 \
  --flavor=woff2 --unicodes=U+20000-2FA1F \
  --layout-features='*' --no-hinting
