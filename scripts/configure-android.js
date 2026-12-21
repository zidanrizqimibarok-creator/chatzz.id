import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const androidDir = path.join(rootDir, 'android');
const appDir = path.join(androidDir, 'app');
const manifestPath = path.join(appDir, 'src/main/AndroidManifest.xml');
const resPath = path.join(appDir, 'src/main/res');
const logoPath = path.join(rootDir, 'public/logo.png');
const stringsXmlPath = path.join(resPath, 'values/strings.xml');
const buildGradlePath = path.join(appDir, 'build.gradle');
const rootBuildGradlePath = path.join(androidDir, 'build.gradle');
const variablesGradlePath = path.join(androidDir, 'variables.gradle');
const keystoreSrcPath = path.join(rootDir, 'scripts/lumo-signing.keystore');
const keystoreDestPath = path.join(appDir, 'lumo-signing.keystore');

console.log('--- Configuring Android for Lyinqi Chat v1.7.0 ---');

// 1. Copy deterministic Lumo signing keystore so every APK update installs cleanly without signature conflict
if (fs.existsSync(keystoreSrcPath) && fs.existsSync(appDir)) {
  fs.copyFileSync(keystoreSrcPath, keystoreDestPath);
  console.log('✓ Deterministic Lumo signing keystore copied to android/app/lumo-signing.keystore.');
}

// 2. Optimize minSdkVersion in variables.gradle (Android 8.0+ / SDK 26 for modern Android 15/16 compatibility)
if (fs.existsSync(variablesGradlePath)) {
  let varsGradle = fs.readFileSync(variablesGradlePath, 'utf8');
  varsGradle = varsGradle.replace(/minSdkVersion\s*=\s*\d+/, 'minSdkVersion = 26');
  fs.writeFileSync(variablesGradlePath, varsGradle, 'utf8');
  console.log('✓ variables.gradle set minSdkVersion = 26 (compatible with modern Android 15/16).');
}

// 2b. Add Google Maven Central mirror in root android/build.gradle to avoid repo.maven.apache.org 429 rate limits
if (fs.existsSync(rootBuildGradlePath)) {
  let rootGradle = fs.readFileSync(rootBuildGradlePath, 'utf8');
  if (!rootGradle.includes('maven-central.storage-download.googleapis.com')) {
    rootGradle = rootGradle.replace(
      /mavenCentral\(\)/g,
      'maven { url "https://maven-central.storage-download.googleapis.com/maven2/" }\n        mavenCentral()'
    );
    fs.writeFileSync(rootBuildGradlePath, rootGradle, 'utf8');
    console.log('✓ android/build.gradle configured with Google Maven Central mirror.');
  }
}

// 3. Android Manifest permissions, hardware acceleration & features
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf8');

  const permissions = [
    'android.permission.INTERNET',
    'android.permission.ACCESS_NETWORK_STATE',
    'android.permission.WAKE_LOCK',
    'android.permission.VIBRATE',
    'android.permission.POST_NOTIFICATIONS',
    'android.permission.RECEIVE_BOOT_COMPLETED',
    'android.permission.USE_FULL_SCREEN_INTENT',
    'android.permission.FOREGROUND_SERVICE',
    'android.permission.CAMERA',
    'android.permission.RECORD_AUDIO',
    'android.permission.MODIFY_AUDIO_SETTINGS',
  ];

  const features = [
    '<uses-feature android:name="android.hardware.camera" android:required="false" />',
    '<uses-feature android:name="android.hardware.camera.autofocus" android:required="false" />',
    '<uses-feature android:name="android.hardware.microphone" android:required="false" />',
  ];

  let addedPerms = '';
  for (const perm of permissions) {
    if (!manifest.includes(perm)) {
      addedPerms += `    <uses-permission android:name="${perm}" />\n`;
    }
  }

  for (const feat of features) {
    if (!manifest.includes(feat)) {
      addedPerms += `    ${feat}\n`;
    }
  }

  if (!manifest.includes('android:usesCleartextTraffic="true"')) {
    manifest = manifest.replace(
      '<application',
      '<application android:usesCleartextTraffic="true" android:hardwareAccelerated="true"'
    );
  } else if (!manifest.includes('android:hardwareAccelerated="true"')) {
    manifest = manifest.replace(
      '<application',
      '<application android:hardwareAccelerated="true"'
    );
  }

  if (addedPerms) {
    manifest = manifest.replace('</manifest>', `${addedPerms}</manifest>`);
  }

  // Register Google OAuth deep-link callback (id.lumo.app://login-callback) on MainActivity
  if (!manifest.includes('android:scheme="id.lumo.app"')) {
    const oauthIntentFilter = `
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="id.lumo.app" android:host="login-callback" />
            </intent-filter>`;
    if (manifest.includes('</activity>')) {
      manifest = manifest.replace('</activity>', `${oauthIntentFilter}\n        </activity>`);
      console.log('✓ Added OAuth deep-link intent-filter (id.lumo.app://login-callback) to AndroidManifest.xml.');
    }
  }

  // Register FCM default notification icon, color & channel when app is closed
  if (!manifest.includes('com.google.firebase.messaging.default_notification_icon') && manifest.includes('</application>')) {
    const fcmMetaData = `
        <meta-data
            android:name="com.google.firebase.messaging.default_notification_icon"
            android:resource="@drawable/ic_stat_lumo" />
        <meta-data
            android:name="com.google.firebase.messaging.default_notification_color"
            android:resource="@color/lumo_notif_color" />
        <meta-data
            android:name="com.google.firebase.messaging.default_notification_channel_id"
            android:value="lumo_messages" />`;
    manifest = manifest.replace('</application>', `${fcmMetaData}\n    </application>`);
    console.log('✓ Added FCM default notification icon, color & channel metadata to AndroidManifest.xml.');
  }

  fs.writeFileSync(manifestPath, manifest, 'utf8');
  console.log('✓ AndroidManifest.xml updated with notifications, OAuth deep-link, background wake, camera, audio & GPU acceleration.');
} else {
  console.log('! AndroidManifest.xml not found yet (will be created by cap add android).');
}

// 4. Set App Name to "Lyinqi Chat" in strings.xml
if (fs.existsSync(stringsXmlPath)) {
  let stringsXml = fs.readFileSync(stringsXmlPath, 'utf8');
  stringsXml = stringsXml.replace(
    /<string name="app_name">.*?<\/string>/,
    '<string name="app_name">Lyinqi Chat</string>'
  );
  stringsXml = stringsXml.replace(
    /<string name="title_activity_main">.*?<\/string>/,
    '<string name="title_activity_main">Lyinqi Chat</string>'
  );
  fs.writeFileSync(stringsXmlPath, stringsXml, 'utf8');
  console.log('✓ strings.xml set app_name to "Lyinqi Chat".');
}

// 5. Configure Version 1.6.2 (versionCode 162) + Release SigningConfig in android/app/build.gradle
const googleServicesDestPath = path.join(appDir, 'google-services.json');
const rootGoogleServicesSrc = path.join(rootDir, 'google-services.json');
if (fs.existsSync(rootGoogleServicesSrc) && fs.existsSync(appDir)) {
  fs.copyFileSync(rootGoogleServicesSrc, googleServicesDestPath);
  console.log('✓ Copied root google-services.json to android/app/google-services.json.');
}
const hasGoogleServicesJson = fs.existsSync(googleServicesDestPath);
if (hasGoogleServicesJson && fs.existsSync(rootBuildGradlePath)) {
  let rootGradle = fs.readFileSync(rootBuildGradlePath, 'utf8');
  if (!rootGradle.includes('com.google.gms:google-services')) {
    rootGradle = rootGradle.replace(
      /(dependencies\s*\{)/,
      '$1\n        classpath \'com.google.gms:google-services:4.4.2\''
    );
    fs.writeFileSync(rootBuildGradlePath, rootGradle, 'utf8');
    console.log('✓ Added com.google.gms:google-services classpath to android/build.gradle.');
  }
}

if (fs.existsSync(buildGradlePath)) {
  let gradle = fs.readFileSync(buildGradlePath, 'utf8');
  gradle = gradle.replace(/versionCode\s+\d+/, 'versionCode 170');
  gradle = gradle.replace(/versionName\s+".*?"/, 'versionName "1.7.0"');

  if (!gradle.includes('lumoSigning')) {
    const signingBlock = `    signingConfigs {
        lumoSigning {
            storeFile file('lumo-signing.keystore')
            storePassword 'lumo2026android'
            keyAlias 'lumokey'
            keyPassword 'lumo2026android'
            enableV1Signing = true
            enableV2Signing = true
            enableV3Signing = true
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.lumoSigning
        }
        release {
            signingConfig signingConfigs.lumoSigning
            minifyEnabled false
            shrinkResources false
        }`;
    gradle = gradle.replace(/buildTypes\s*\{/, signingBlock);
  }

  if (hasGoogleServicesJson && !gradle.includes('com.google.gms.google-services')) {
    gradle += `\napply plugin: 'com.google.gms.google-services'\n`;
    console.log('✓ Applied com.google.gms.google-services plugin in android/app/build.gradle.');
  }

  fs.writeFileSync(buildGradlePath, gradle, 'utf8');
  console.log('✓ build.gradle configured to Version 1.7.0 (versionCode 170) with release signing.');
}

// 6. Add monochrome notification vector icon (ic_stat_lumo.xml) & notification color for Android
if (fs.existsSync(resPath)) {
  const valuesDir = path.join(resPath, 'values');
  if (!fs.existsSync(valuesDir)) {
    fs.mkdirSync(valuesDir, { recursive: true });
  }
  const lumoColorsXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="lumo_notif_color">#0284C7</color>
</resources>
`;
  fs.writeFileSync(path.join(valuesDir, 'lumo_colors.xml'), lumoColorsXml, 'utf8');
  console.log('✓ Added Android notification color resource (lumo_notif_color).');

  const drawableDir = path.join(resPath, 'drawable');
  if (!fs.existsSync(drawableDir)) {
    fs.mkdirSync(drawableDir, { recursive: true });
  }
  const notifIconXml = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp"
    android:height="24dp"
    android:viewportWidth="24"
    android:viewportHeight="24">
    <path
        android:fillColor="#FFFFFFFF"
        android:pathData="M20,2H4C2.9,2 2,2.9 2,4v18l4,-4h14c1.1,0 2,-0.9 2,-2V4C22,2.9 21.1,2 20,2zM13.5,13.5l-1.5,3l-1.5,-3l-3,-1.5l3,-1.5l1.5,-3l1.5,3l3,1.5L13.5,13.5z" />
</vector>
`;
  fs.writeFileSync(path.join(drawableDir, 'ic_stat_lumo.xml'), notifIconXml, 'utf8');
  console.log('✓ Added Android notification smallIcon drawable (ic_stat_lumo.xml).');
}

// 7. Replace Launcher Icons with Lumo Logo across all densities
if (fs.existsSync(logoPath) && fs.existsSync(resPath)) {
  const logoBuffer = fs.readFileSync(logoPath);
  const mipmapDirs = [
    'mipmap-mdpi',
    'mipmap-hdpi',
    'mipmap-xhdpi',
    'mipmap-xxhdpi',
    'mipmap-xxxhdpi',
  ];

  for (const dir of mipmapDirs) {
    const targetDir = path.join(resPath, dir);
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }
    for (const iconName of [
      'ic_launcher.png',
      'ic_launcher_round.png',
      'ic_launcher_foreground.png',
      'ic_launcher_background.png',
    ]) {
      fs.writeFileSync(path.join(targetDir, iconName), logoBuffer);
    }
  }

  // Remove default Capacitor adaptive XML so all Android launchers display Lumo logo PNG directly
  const anydpiDir = path.join(resPath, 'mipmap-anydpi-v26');
  if (fs.existsSync(anydpiDir)) {
    fs.rmSync(anydpiDir, { recursive: true, force: true });
    console.log('✓ Removed default Capacitor anydpi-v26 icons so native Lumo logo is always displayed.');
  }

  // Copy to drawable splash screens if present
  const drawableDirs = [
    'drawable',
    'drawable-port-hdpi',
    'drawable-port-mdpi',
    'drawable-port-xhdpi',
    'drawable-port-xxhdpi',
    'drawable-port-xxxhdpi',
    'drawable-land-hdpi',
    'drawable-land-mdpi',
    'drawable-land-xhdpi',
    'drawable-land-xxhdpi',
    'drawable-land-xxxhdpi',
  ];
  for (const dir of drawableDirs) {
    const targetDir = path.join(resPath, dir);
    if (fs.existsSync(targetDir)) {
      for (const name of ['splash.png', 'ic_launcher_foreground.png']) {
        const dest = path.join(targetDir, name);
        if (fs.existsSync(dest)) {
          fs.writeFileSync(dest, logoBuffer);
        }
      }
    }
  }

  console.log('✓ Android app launcher icons & splash replaced with official Lumo logo.');
}

console.log('--- Android Configuration Complete ---');
