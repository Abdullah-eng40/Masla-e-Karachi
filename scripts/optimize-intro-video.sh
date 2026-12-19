#!/usr/bin/env bash
# Makes the two intro videos web-ready (masla 4).
#
#   Desktop: H.264 (libx264, High), yuv420p 8-bit, max 1920 px wide, CRF 20, faststart, audio removed.
#   Mobile : H.264 (libx264, High), yuv420p 8-bit, max 720 px wide,  CRF 24, faststart, audio removed.
#
# The videos are always played muted, so the audio track is dropped (smaller file, nothing lost).
# "-movflags +faststart" moves the index (moov) to the front, so a phone can start playing before the file is downloaded.
#
# Usage (needs ffmpeg + ffprobe):   bash scripts/optimize-intro-video.sh
# The original files are copied once to video-originals-backup/<name>.mp4.bak (outside public/, so they are never served)
# before they are replaced. An existing backup is never overwritten, so running the script twice is safe.
set -euo pipefail

cd "$(dirname "$0")/.."

VIDEO_DIR="public/video"
BACKUP_DIR="video-originals-backup"
DESKTOP="$VIDEO_DIR/masle-karachi-intro-desktop.mp4"
MOBILE="$VIDEO_DIR/masle-karachi-intro-mobile.mp4"

command -v ffmpeg >/dev/null 2>&1 || { echo "ffmpeg not found. Install it first (https://ffmpeg.org/download.html)." >&2; exit 1; }
command -v ffprobe >/dev/null 2>&1 || { echo "ffprobe not found (it comes with ffmpeg)." >&2; exit 1; }

encode() {
  local input="$1" max_width="$2" crf="$3" level="$4" maxrate="$5" bufsize="$6"
  [ -f "$input" ] || { echo "Missing file: $input" >&2; exit 1; }

  mkdir -p "$BACKUP_DIR"
  local backup="$BACKUP_DIR/$(basename "$input").bak"
  [ -f "$backup" ] || cp "$input" "$backup"

  local tmp
  tmp="$(mktemp --suffix=.mp4)"
  # Always encode from the untouched original (the backup), so repeated runs never lose quality twice.
  ffmpeg -v error -y -i "$backup" \
    -vf "scale='min(${max_width},iw)':-2" \
    -c:v libx264 -profile:v high -level "$level" -pix_fmt yuv420p \
    -preset slow -crf "$crf" -maxrate "$maxrate" -bufsize "$bufsize" -r 25 \
    -an -movflags +faststart "$tmp"
  mv "$tmp" "$input"
  chmod 644 "$input"

  local size
  size="$(wc -c < "$input")"
  echo "OK  $input  $((size / 1024)) KB  ($(ffprobe -v error -select_streams v:0 -show_entries stream=codec_name,profile,pix_fmt,width,height -of csv=p=0 "$input"))"
}

encode "$DESKTOP" 1920 20 4.0 2600k 5200k
encode "$MOBILE"   720 24 3.1 1200k 2400k

echo "Done. Originals are in $BACKUP_DIR/ (do not commit them if the repo should stay small)."
