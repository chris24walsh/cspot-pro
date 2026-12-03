#!/bin/sh
set -eu

# Official Linux installer, with a bundled JVM. Keep the download reproducible.
# Other API architectures can still run CSpot and configure their own binary.
if [ "$(dpkg --print-architecture)" != "amd64" ]; then
    echo "Audiveris automatic installation is available on amd64 only."
    exit 0
fi
apt-get update
# Audiveris probes GTK for display scaling even when running in batch mode.
apt-get install -y --no-install-recommends ca-certificates curl tesseract-ocr-eng libgtk-3-0
curl --fail --location --retry 3 \
    https://github.com/Audiveris/audiveris/releases/download/5.11.0/Audiveris-5.11.0-ubuntu22.04-x86_64.deb \
    --output /tmp/audiveris.deb
echo 'ae714594f40e54b1a4951fc3f914f08ae38fe5d07b7f2283b1a904fdb6e0a318  /tmp/audiveris.deb' | sha256sum --check
# The upstream package registers desktop entries, even in a headless image.
mkdir -p /usr/share/desktop-directories
apt-get install -y --no-install-recommends /tmp/audiveris.deb
tessdata_directory=$(dirname "$(dpkg -L tesseract-ocr-eng | sed -n '/\/eng.traineddata$/p' | head -1)")
ln -s "$tessdata_directory" /opt/audiveris/tessdata
rm -f /tmp/audiveris.deb
rm -rf /var/lib/apt/lists/*
