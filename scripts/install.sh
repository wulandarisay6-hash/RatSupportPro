#!/data/data/com.termux/files/usr/bin/bash

set -e

cd "$HOME/RatSupportPro/server"

echo "Installing RatSupport Pro dependencies..."

pkg install -y nodejs-lts openssl

npm install

if [ ! -f .env ]; then
    ./setup.sh
fi

echo
echo "Installation completed."
echo "Start using: cd ~/RatSupportPro/server && ./start.sh"
