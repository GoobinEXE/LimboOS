#!/usr/bin/env bash
# Gera o app do iOS para a App Store e, com --upload, envia ao App Store Connect.
#
#   scripts/release-ios.sh            gera e assina o .ipa em release/ios/
#   scripts/release-ios.sh --upload   gera, assina e envia (aparece no TestFlight)
#
# O envio lê ~/.appstoreconnect/limboos.env, fora do repositório:
#   ASC_KEY_ID=...      id da chave (o .p8 fica em ~/.appstoreconnect/private_keys)
#   ASC_ISSUER_ID=...   Issuer ID, em App Store Connect → Usuários e Acesso → Integrações
set -euo pipefail
cd "$(dirname "$0")/.."

UPLOAD=false
for arg in "$@"; do
  case "$arg" in
    --upload) UPLOAD=true ;;
    *) echo "Opção desconhecida: $arg" >&2; exit 2 ;;
  esac
done

fail() { echo "✗ $1" >&2; exit 1; }

# Fora da main ou com mudança pendente não dá para saber o que foi enviado.
problems=()
[[ "$(git branch --show-current)" == "main" ]] || problems+=("a branch atual não é a main")
[[ -z "$(git status --porcelain --untracked-files=no --ignore-submodules=dirty)" ]] || problems+=("há mudanças sem commit")
grep -qE '^VITE_RECAPTCHA_SITE_KEY=.+' .env || problems+=("falta VITE_RECAPTCHA_SITE_KEY no .env: sem ela ninguém cria conta no app")
[[ -f ios/App/App/GoogleService-Info.plist ]] || problems+=("falta ios/App/App/GoogleService-Info.plist")
! grep -qE '^VITE_USE_EMULATORS=.?true' .env || problems+=("o .env aponta para os emuladores")
if ((${#problems[@]})); then
  printf '! %s\n' "${problems[@]}" >&2
  if $UPLOAD; then fail "Envio cancelado."; fi
fi

AUTH=()
if $UPLOAD; then
  CONFIG="$HOME/.appstoreconnect/limboos.env"
  [[ -f "$CONFIG" ]] || fail "Falta $CONFIG com ASC_KEY_ID e ASC_ISSUER_ID."
  # shellcheck disable=SC1090
  source "$CONFIG"
  KEY="$HOME/.appstoreconnect/private_keys/AuthKey_${ASC_KEY_ID:?}.p8"
  [[ -f "$KEY" ]] || fail "Chave não encontrada: $KEY"
  AUTH=(-authenticationKeyPath "$KEY" -authenticationKeyID "$ASC_KEY_ID" -authenticationKeyIssuerID "${ASC_ISSUER_ID:?}")
fi

# Cada envio exige um número de build maior que o anterior; data e hora UTC sempre cresce.
BUILD="$(date -u +%Y%m%d.%H%M)"
OUT="release/ios"
ARCHIVE="$OUT/LimboOS.xcarchive"
rm -rf "$OUT"
mkdir -p "$OUT"

npm run lint
npm run native:sync

echo "→ Archive, build $BUILD"
xcodebuild archive -quiet \
  -project ios/App/App.xcodeproj -scheme App -configuration Release \
  -destination 'generic/platform=iOS' -archivePath "$ARCHIVE" \
  -allowProvisioningUpdates ${AUTH[@]+"${AUTH[@]}"} CURRENT_PROJECT_VERSION="$BUILD"

cat > "$OUT/ExportOptions.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>$($UPLOAD && echo upload || echo export)</string>
  <key>teamID</key><string>UXJP4APP32</string>
  <key>signingStyle</key><string>automatic</string>
  <key>uploadSymbols</key><true/>
  <key>manageAppVersionAndBuildNumber</key><false/>
</dict></plist>
PLIST

xcodebuild -exportArchive -quiet -archivePath "$ARCHIVE" -exportPath "$OUT" \
  -exportOptionsPlist "$OUT/ExportOptions.plist" -allowProvisioningUpdates ${AUTH[@]+"${AUTH[@]}"}

if $UPLOAD; then
  echo "✓ Build $BUILD enviado. A Apple leva alguns minutos para processar."
else
  echo "✓ Build $BUILD assinado em $OUT/. Nada foi enviado."
fi
