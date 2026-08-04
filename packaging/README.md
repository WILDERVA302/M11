M11 Android packaging (Capacitor)

This folder contains helper files and instructions to build an Android APK named `M11-PROYECT.apk` locally using Capacitor + Android Studio / Gradle.

Prerequisites on your machine:
- Node.js and npm
- Java JDK 11+
- Android Studio with Android SDK and Gradle
- Capacitor CLI (installed via npm)

Quick steps (run in the project root `app/`):

Install dependencies:

```bash
npm install --prefix packaging
```

Initialize Capacitor (only once):

```bash
cd packaging
npx cap init M11-PROYECT com.example.m11 --web-dir=".."
# This will create an Android project in packaging/android
```

Add Android platform:

```bash
npx cap add android
```

Copy web assets and open Android project:

```bash
npx cap copy android
npx cap open android
```

In Android Studio: Build > Build Bundle(s) / APK(s) > Build APK(s) to produce `M11-PROYECT.apk`.

Note: Building the APK requires Android SDK and a configured environment. If you want, I can try to scaffold `capacitor.config.json` and `package.json` here so you can run these commands locally.