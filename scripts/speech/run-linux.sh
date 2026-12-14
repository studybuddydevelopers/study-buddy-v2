#!/bin/sh
set -eu

export OMP_NUM_THREADS=4
export MKL_NUM_THREADS=4
export PYTHONDONTWRITEBYTECODE=1
exec /opt/study-buddy-speech/bin/python "$@"
