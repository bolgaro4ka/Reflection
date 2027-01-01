#!/bin/sh
# Browser
apt-get install -y xvfb pulseaudio pulseaudio-utils ffmpeg
npm i playwright && npx playwright install --with-deps chrome
