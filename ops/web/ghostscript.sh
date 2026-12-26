#!/bin/sh
# Extract the packaged PDF interpreter and its shared library closure from
# the same distribution as the runtime. Keep the system package evidence.
set -eu
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get upgrade -y --no-install-recommends
apt-get install -y --no-install-recommends ghostscript fontconfig fonts-droid-fallback fonts-noto-mono fonts-urw-base35 poppler-data

fc-cache -fs
mkdir -p /runtime/var/lib/dpkg/status.d
record() {
    dpkg-query -s "$1" > "/runtime/var/lib/dpkg/status.d/$1"
    cp -L --parents "/usr/share/doc/$1/copyright" /runtime
}

cp --parents /usr/bin/gs /runtime
ldd /usr/bin/gs > /libraries
if grep -q 'not found' /libraries; then exit 1; fi
awk '$2 == "=>" && $3 ~ /^\// {print $3}' /libraries > /paths
while read -r path; do
    # Debian merged /lib into /usr/lib. Use the installed SONAME for loading.
    lib="$(realpath "$(dirname "$path")")/$(basename "$path")"
    package="$(dpkg-query -S "$(realpath "$lib")" | cut -d: -f1)"
    test -n "$package"
    if [ ! -f "/base-packages/$package" ]; then
        cp -L --parents "$lib" /runtime
        record "$package"
    fi
done < /paths

for package in ghostscript libgs-common libgs10-common fontconfig-config fonts-droid-fallback fonts-noto-mono fonts-urw-base35 poppler-data; do
    record "$package"
done
cp -a --parents /etc/fonts /etc/ghostscript /usr/share/fontconfig /usr/share/fonts \
    /usr/share/ghostscript /usr/share/poppler /var/lib/ghostscript /var/cache/fontconfig /runtime
