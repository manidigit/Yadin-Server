#!/usr/bin/env bash
set -euo pipefail
adb shell input keyevent 82
pkg=com.manidigit.yadin
launch() {
  adb shell am force-stop "$pkg"
  adb logcat -c
  adb shell am start -W -n "$pkg/.MainActivity" || return 1
  sleep 25
  adb logcat -b crash -d | head -80 || true
  adb shell pidof "$pkg" || return 1
  adb shell dumpsys activity activities | grep -E 'mResumedActivity|topResumedActivity|ResumedActivity' | grep -F "$pkg/" || return 1
}
if [[ -f baseline/app-debug.apk ]]; then
  adb install baseline/app-debug.apk
  launch || echo 'Baseline failed to start'
fi
adb install -r candidate/app-debug.apk
launch
launch
