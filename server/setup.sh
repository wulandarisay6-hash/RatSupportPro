#!/data/data/com.termux/files/usr/bin/bash

set -e

echo "RatSupport Pro configuration"

read -r -p "Admin username [admin]: " ADMIN_USER
ADMIN_USER="${ADMIN_USER:-admin}"

read -r -s -p "Admin password (minimum 12 characters): " ADMIN_PASS
echo

if [ "${#ADMIN_PASS}" -lt 12 ]; then
  echo "Password must be at least 12 characters."
  exit 1
fi

SECRET=$(openssl rand -hex 48)

cat > .env <<ENV
PORT=8080
HOST=::
JWT_SECRET=$SECRET
ADMIN_USERNAME=$ADMIN_USER
ADMIN_PASSWORD=$ADMIN_PASS
ENV

chmod 600 .env

echo "Configuration saved."
