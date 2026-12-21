#!/bin/sh
# Run inside an isolated or staging ClamAV container, with a standard
# antivirus test fixture supplied on stdin. Do not pass customer files.
set -eu
clamdscan --ping 3 >/dev/null
clamdscan --version
printf '%s' 'ordinary synthetic test document' | clamdscan --no-summary --stream - >/dev/null
status=0
result=$(clamdscan --no-summary --stream -) || status=$?
if [ "$status" != 1 ] || ! printf '%s' "$result" | grep -qi 'eicar.*FOUND'; then
  echo "Expected detection of the EICAR test file" >&2
  exit 1
fi
echo "Scanner accepted the clean control and detected the antivirus test fixture."
