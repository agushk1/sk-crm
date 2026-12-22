#!/bin/bash
# Офлайн-інсталятор Office 2019 Pro Plus UA для клієнта 3110: збираємо на сервері з Microsoft CDN (PerpetualVL2019).
# Вадим 22.12: «ні, зроби ти це сам». Сайт і оплату не чіпає; лише файли в /opt/shop-data/dl. Caddyfile лише читаємо.
set -e
df -h / | tail -1
B=/opt/shop-data/dl-build/o2019; OUT=/opt/shop-data/dl/d1286fa7e4ce6525ecc4; mkdir -p $B/Office/Data/16.0.10417.20251 $OUT
SRC="$(cd "$(dirname "$0")" && pwd)/files/office2019"
cp "$SRC"/setup.exe "$SRC"/configuration.xml "$SRC"/start.cmd $B/
CDN=http://officecdn.microsoft.com/pr/f2e724c1-748f-4b47-8fb8-8e0d210e9208
cd $B
for f in Office/Data/v64.cab Office/Data/v64_16.0.10417.20251.cab Office/Data/16.0.10417.20251/s640.cab Office/Data/16.0.10417.20251/s641058.cab Office/Data/16.0.10417.20251/i640.cab Office/Data/16.0.10417.20251/i641058.cab Office/Data/16.0.10417.20251/stream.x64.uk-ua.dat Office/Data/16.0.10417.20251/stream.x64.x-none.dat; do
  curl -sf --retry 3 --limit-rate 40M -o "$f" "$CDN/$f"
done
cat > md5.txt <<'M'
2aa403b0b7d9fcf044553e03d66c6795  Office/Data/16.0.10417.20251/i640.cab
0644ede0f73457acd203bfe021675078  Office/Data/16.0.10417.20251/i641058.cab
3361fdef039ec7c397313b3895d31930  Office/Data/16.0.10417.20251/s640.cab
c1758c5b49b91e69ca910ff6a3fa003b  Office/Data/16.0.10417.20251/s641058.cab
614fd537edbad0006ec489cb13185012  Office/Data/16.0.10417.20251/stream.x64.uk-ua.dat
924a1053684e324c6b9e2b221e89b93e  Office/Data/16.0.10417.20251/stream.x64.x-none.dat
b8131a15d32e76b1167bfa7324b5a978  Office/Data/v64.cab
ad77a35e8dfa3dfb1dcca73e0ced1dd8  Office/Data/v64_16.0.10417.20251.cab
M
md5sum -c md5.txt
rm md5.txt
which zip >/dev/null || apt-get install -y -q zip >/dev/null
nice -n 19 ionice -c3 zip -0 -q -r $OUT/Office_2019_ProPlus_UA_64Bits_offline.zip setup.exe configuration.xml start.cmd Office
chmod -R a+rX /opt/shop-data/dl
ls -la $OUT; md5sum $OUT/Office_2019_ProPlus_UA_64Bits_offline.zip
rm -rf /opt/shop-data/dl-build
df -h / | tail -1
echo "--- Caddyfile"; cat /etc/caddy/Caddyfile
