# PowerShell helper to build M11-PROYECT.apk locally
# Run from the project root (app/) after installing Android SDK and Node

Set-Location -Path "$PSScriptRoot" 
Write-Output "1) Install npm deps for packaging"
npm install --prefix packaging

Write-Output "2) Initialize Capacitor (only first time)"
npx --prefix packaging cap init M11-PROYECT com.example.m11 --web-dir=".."

Write-Output "3) Add Android platform"
npx --prefix packaging cap add android

Write-Output "4) Copy web assets"
npx --prefix packaging cap copy android

Write-Output "5) Open Android project in Android Studio"
npx --prefix packaging cap open android

Write-Output "Then, in Android Studio: Build > Build Bundle(s) / APK(s) > Build APK(s)."
Write-Output "The generated APK will be under android/app/build/outputs/apk/"