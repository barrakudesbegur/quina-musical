#!/bin/sh
# PROTOTYPE TOOL: the page's clips from the recordings: today beside the idea where there is a pair, and a poster each.
# page.sh <work dir> <page dir> <number>-<clip>[+today clip] ...
W=$1; P=$2; shift 2
X="-c:v libx264 -preset veryfast -threads 3 -crf 21 -pix_fmt yuv420p -c:a aac -b:a 160k -movflags +faststart"
for a in "$@"; do
  id=${a%%+*}; clip=${id#*-}
  case $a in
    *+*) ffmpeg -y -loglevel error -i "$W/${a#*+}-today.mp4" -i "$W/$clip.mp4" -filter_complex "[0:v]fps=60,pad=iw+24:ih:0:0:0x05070f[a];[a][1:v]hstack=inputs=2,scale='min(1920,iw)':-2[v]" -map '[v]' -map 1:a $X -shortest "$P/$id.mp4" ;;
    *) ffmpeg -y -loglevel error -i "$W/$clip.mp4" -vf "scale='min(1440,iw)':-2" $X "$P/$id.mp4" ;;
  esac
done
