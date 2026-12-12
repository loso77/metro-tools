# 列车查询 Android 纯本地版

- Package: `cn.metrotools.trainquery`
- App version: `2.8.39`, version code `2083901`
- Minimum Android: 8.0 (API 26), target API 35
- Frozen web source: `4e8ea8b602a757e58c72e7daae5191da8909fa9a`
- Bundles the weekday and weekend diagrams. It does not load GitHub Pages.
- Requests no Android permissions, including no `INTERNET` permission.
- A WebView intercepts its reserved HTTPS asset origin and serves packaged files.
- Imported XLS/XLSX documents are chosen through the Android document picker;
  the parsed diagrams remain in the app's WebView localStorage.
- No service worker, online updater, tracking, or JavaScript-to-native bridge.
- Signing keys and passwords must remain outside this repository.

## Build

Use Java 17 or newer, Android build-tools 35.0.0, Android platform 35,
and Eclipse ECJ 3.40.0. `build.sh` accepts these environment variables:

```text
APK_BUILD_DIR          output/intermediate directory
ANDROID_BUILD_TOOLS    directory containing aapt2, d8, zipalign, apksigner
ANDROID_PLATFORM_JAR   Android platform android.jar
ECJ_JAR                Eclipse Java compiler JAR
APK_KEYSTORE           private PKCS12 keystore, alias metro-local
APK_KEYPASS            private signing password
APK_OUTPUT             final APK path
```

Run `bash android/build.sh`. Keep the same keystore and package name for updates,
and increase versionCode when distributing a new APK. Removing app data or
uninstalling removes imported diagrams; keep original spreadsheet files.

## Verification of the initial build

APK signature schemes v2/v3 and ZIP alignment verified. Manifest inspected:
no requested permissions. Bundled HTML hash checked against build metadata;
all 14 query tests passed against HTML extracted from the APK. Android device
installation and rendering have not been verified in this environment.
