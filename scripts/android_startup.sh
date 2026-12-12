#!/usr/bin/env bash
set -euo pipefail
export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
image='system-images;android-34;google_apis;x86_64'
sdkmanager "platform-tools" "emulator" "$image" >/dev/null
echo no | avdmanager create avd -n yadin -k "$image" --force
emulator -avd yadin -no-window -no-snapshot -no-audio -no-boot-anim -gpu swiftshader_indirect -memory 3072 >/tmp/emulator.log 2>&1 &
trap 'adb emu kill || true' EXIT
timeout 150 adb wait-for-device
timeout 180 bash -c 'until adb shell getprop sys.boot_completed | grep -q 1; do sleep 2; done'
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
