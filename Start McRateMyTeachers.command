#!/bin/zsh
cd -- "${0:A:h}" || exit 1
if ! command -v node >/dev/null 2>&1; then
  print 'Node.js 18 or newer is required. Install Node.js, then open this launcher again.'
  read -r '?Press Enter to close.'
  exit 1
fi
node server.mjs --open
read -r '?Press Enter to close.'
