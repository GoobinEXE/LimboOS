#!/usr/bin/env bash
# Gera e assina o App Bundle (.aab) do Android para a Google Play Store.
#
#   scripts/release-android.sh              gera release/android/LimboOS-release.aab
#   scripts/release-android.sh --skip-sync  pula lint e native:sync (usa android/ já sincronizado)
#
# Requer android/keystore.properties (fora do git, modelo em android/keystore.properties.example)
# e android/app/google-services.json. Gradle exige JDK 21 (usa o JBR do Android Studio se disponível).
set -euo pipefail
cd "$(dirname "$0")/.."

SKIP_SYNC=false
for arg in "$@"; do
  case "$arg" in
    --skip-sync) SKIP_SYNC=true ;;
    *) echo "Opção desconhecida: $arg" >&2; exit 2 ;;
  esac
done

fail() { echo "✗ $1" >&2; exit 1; }

# Garante PATH com Node/Homebrew quando chamado fora de um shell interativo.
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

# JDK 21: usa Android Studio JBR primeiro, depois /usr/libexec/java_home -v 21.
if [[ -d "/Applications/Android Studio.app/Contents/jbr/Contents/Home" ]]; then
  export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
elif /usr/libexec/java_home -v 21 >/dev/null 2>&1; then
  export JAVA_HOME="$(/usr/libexec/java_home -v 21)"
else
  fail "JDK 21 não encontrado (necessário para o Gradle). Instale o Android Studio ou Temurin 21."
fi
export PATH="$JAVA_HOME/bin:$PATH"

if [[ -z "${ANDROID_HOME:-}" && -d "$HOME/Library/Android/sdk" ]]; then
  export ANDROID_HOME="$HOME/Library/Android/sdk"
fi
[[ -n "${ANDROID_HOME:-}" && -d "$ANDROID_HOME" ]] || fail "ANDROID_HOME não encontrado em ~/Library/Android/sdk."

problems=()
[[ "$(git branch --show-current)" == "main" ]] || problems+=("a branch atual não é a main")
[[ -z "$(git status --porcelain --untracked-files=no --ignore-submodules=dirty)" ]] || problems+=("há mudanças sem commit")
grep -qE '^VITE_RECAPTCHA_SITE_KEY=.+' .env || problems+=("falta VITE_RECAPTCHA_SITE_KEY no .env: sem ela ninguém cria conta no app")
! grep -qE '^VITE_USE_EMULATORS=.?true' .env || problems+=("o .env aponta para os emuladores")
[[ -f android/app/google-services.json ]] || problems+=("falta android/app/google-services.json")
[[ -f android/keystore.properties ]] || fail "Falta android/keystore.properties (sem ele o .aab sairia sem assinatura)."

if ((${#problems[@]})); then
  printf '! %s\n' "${problems[@]}" >&2
fi

if ! $SKIP_SYNC; then
  npm run lint
  npm run native:sync
fi

echo "→ Gradle bundleRelease (JAVA_HOME=$JAVA_HOME)"
(cd android && ./gradlew bundleRelease --no-daemon)

SRC="android/app/build/outputs/bundle/release/app-release.aab"
[[ -f "$SRC" ]] || fail "Bundle não encontrado em $SRC."

OUT="release/android"
DEST="$OUT/LimboOS-release.aab"
rm -rf "$OUT"
mkdir -p "$OUT"
cp "$SRC" "$DEST"

echo "→ Verificando assinatura do .aab"
jarsigner -verify "$DEST" | grep -q "jar verified" || fail "Assinatura do .aab inválida."

SIZE="$(du -h "$DEST" | cut -f1)"
echo "✓ Bundle assinado pronto em $DEST ($SIZE)."
