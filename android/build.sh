#!/usr/bin/env bash
# Requires Android build-tools 35.0.0, platform android-35, Java 17+, Eclipse ECJ.
# Signing secrets remain outside the repository; provide APK_KEYSTORE and APK_KEYPASS.
set -euo pipefail
project_dir="$(cd "$(dirname "$0")" && pwd)"
package_dir="${APK_BUILD_DIR:?Set APK_BUILD_DIR}"
build_tools="${ANDROID_BUILD_TOOLS:?Set ANDROID_BUILD_TOOLS}"
platform_jar="${ANDROID_PLATFORM_JAR:?Set ANDROID_PLATFORM_JAR}"
compiler_jar="${ECJ_JAR:?Set ECJ_JAR}"
mkdir -p "$package_dir/assets" "$package_dir/classes" "$package_dir/dex" "$package_dir/compiled"
python3 "$project_dir/prepare_assets.py" "$package_dir/assets"
"$build_tools/aapt2" compile --dir "$project_dir/res" -o "$package_dir/resources.zip"
"$build_tools/aapt2" link -o "$package_dir/resources.apk" -I "$platform_jar" --manifest "$project_dir/AndroidManifest.xml" "$package_dir/resources.zip" -A "$package_dir/assets" --auto-add-overlay
java -jar "$compiler_jar" -source 1.8 -target 1.8 -bootclasspath "$platform_jar:$build_tools/core-lambda-stubs.jar" -d "$package_dir/classes" "$project_dir/src/cn/metrotools/trainquery/MainActivity.java"
mapfile -t class_files < <(find "$package_dir/classes" -name '*.class')
"$build_tools/d8" --release --min-api 26 --lib "$platform_jar" --output "$package_dir/dex" "${class_files[@]}"
python3 - "$package_dir" <<'PY'
from pathlib import Path
import sys, zipfile
p=Path(sys.argv[1])
with zipfile.ZipFile(p/'resources.apk') as original, zipfile.ZipFile(p/'unsigned.apk','w') as output:
    for info in original.infolist():
        output.writestr(info,original.read(info.filename))
    output.write(p/'dex/classes.dex','classes.dex',compress_type=zipfile.ZIP_DEFLATED)
PY
"$build_tools/zipalign" -f -P 16 4 "$package_dir/unsigned.apk" "$package_dir/aligned.apk"
"$build_tools/apksigner" sign --ks "${APK_KEYSTORE:?Set APK_KEYSTORE}" --ks-key-alias metro-local --ks-pass env:APK_KEYPASS --key-pass env:APK_KEYPASS --out "${APK_OUTPUT:?Set APK_OUTPUT}" "$package_dir/aligned.apk"
"$build_tools/apksigner" verify --verbose "$APK_OUTPUT"
"$build_tools/zipalign" -c -P 16 4 "$APK_OUTPUT"
