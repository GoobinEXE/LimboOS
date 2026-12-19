#!/usr/bin/env bash
# Trava de publicação: site, Functions e apps só saem da main, limpa e igual à do GitHub,
# com o backend na mesma situação e no commit que o app aponta.
#
#   bash scripts/require-main.sh   sai com erro e lista o que falta
#
# Usado por npm run deploy, npm run deploy:full, scripts/release-ios.sh e
# scripts/release-android.sh.
set -uo pipefail
cd "$(dirname "$0")/.."

problems=()

check_repo() {
  local dir="$1" label="$2"
  local branch
  branch="$(git -C "$dir" branch --show-current)"
  [[ "$branch" == "main" ]] || problems+=("$label: a branch atual é '${branch:-sem branch}', não a main")
  [[ -z "$(git -C "$dir" status --porcelain --untracked-files=no --ignore-submodules=all)" ]] \
    || problems+=("$label: há mudanças sem commit")
  if git -C "$dir" fetch -q origin main 2>/dev/null; then
    local here there
    here="$(git -C "$dir" rev-parse HEAD)"
    there="$(git -C "$dir" rev-parse origin/main)"
    if [[ "$here" != "$there" ]]; then
      if git -C "$dir" merge-base --is-ancestor "$there" "$here"; then
        problems+=("$label: há commits que ainda não foram enviados ao GitHub (git push)")
      else
        problems+=("$label: a main local está atrás da do GitHub (git pull)")
      fi
    fi
  else
    problems+=("$label: não deu para consultar o GitHub (sem rede?)")
  fi
}

check_repo . "app"
check_repo backend "backend"

pinned="$(git ls-tree HEAD backend | awk '{print $3}')"
current="$(git -C backend rev-parse HEAD)"
[[ "$pinned" == "$current" ]] \
  || problems+=("o app aponta para o backend ${pinned:0:7}, mas o backend está em ${current:0:7} (commite o ponteiro)")

if ((${#problems[@]})); then
  printf '✗ %s\n' "${problems[@]}" >&2
  echo "Publicação cancelada: tudo sai da main." >&2
  exit 1
fi
echo "✓ app e backend na main, limpos e iguais ao GitHub"
