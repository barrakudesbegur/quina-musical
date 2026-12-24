#!/bin/sh
# PROTOTYPE TOOL: a contact sheet of a clip. sheet.sh <mp4> <from s> <step s> <cols>x<rows> <width> <png>
ffmpeg -y -loglevel error -ss "$2" -i "$1" -vf "fps=1/$3:round=near,scale=$5:-1,tile=$4" -frames:v 1 "$6"
