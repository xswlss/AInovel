import type { AndroidSourceFile } from '../../types/reader';

export const BUILD_AND_MANIFEST_FILES: AndroidSourceFile[] = [
  {
    path: 'settings.gradle.kts',
    module: 'gradle',
    language: 'kotlin',
    summary: 'Gradle 项目模块与插件仓库配置',
    content: `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "MoShengReader"
include(":app")
`,
  },
  {
    path: 'build.gradle.kts',
    module: 'gradle',
    language: 'kotlin',
    summary: '根工程 Kotlin / AGP / KSP 插件声明',
    content: `plugins {
    id("com.android.application") version "8.7.3" apply false
    id("org.jetbrains.kotlin.android") version "2.0.21" apply false
    id("org.jetbrains.kotlin.plugin.compose") version "2.0.21" apply false
    id("com.google.devtools.ksp") version "2.0.21-1.0.28" apply false
}
`,
  },
  {
    path: 'app/build.gradle.kts',
    module: 'gradle',
    language: 'kotlin',
    summary: 'App 模块完整依赖：Compose MD3、Room、DataStore、OkHttp、Media3、Jsoup',
    content: `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("com.google.devtools.ksp")
}

android {
    namespace = "com.mosheng.reader"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.mosheng.reader"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        vectorDrawables {
            useSupportLibrary = true
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
        debug {
            applicationIdSuffix = ".debug"
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        compose = true
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

dependencies {
    // Jetpack Compose BOM & Material Design 3
    val composeBom = platform("androidx.compose:compose-bom:2025.01.00")
    implementation(composeBom)
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-graphics")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.activity:activity-compose:1.10.0")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.7")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.7")
    implementation("androidx.navigation:navigation-compose:2.8.5")

    // Coroutines & Flow
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")

    // Room Database (书架、章节索引与断点续读进度)
    val roomVersion = "2.6.1"
    implementation("androidx.room:room-runtime:$roomVersion")
    implementation("androidx.room:room-ktx:$roomVersion")
    ksp("androidx.room:room-compiler:$roomVersion")

    // DataStore Preferences (阅读偏好与听书设置)
    implementation("androidx.datastore:datastore-preferences:1.1.2")

    // SAF 文件夹扫描 DocumentFile
    implementation("androidx.documentfile:documentfile:1.0.1")

    // OkHttp (Edge TTS WebSocket / Azure Speech REST API)
    implementation("com.squareup.okhttp3:okhttp:4.12.0")

    // AndroidX Media3 (ExoPlayer + Foreground MediaSessionService 熄屏听书)
    val media3Version = "1.5.1"
    implementation("androidx.media3:media3-exoplayer:$media3Version")
    implementation("androidx.media3:media3-session:$media3Version")
    implementation("androidx.media3:media3-common:$media3Version")

    // EPUB HTML 文本清洗 & 封面图片加载
    implementation("org.jsoup:jsoup:1.18.3")
    implementation("io.coil-kt:coil-compose:2.7.0")

    // Unit Test
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.9.0")
    debugImplementation("androidx.compose.ui:ui-tooling")
}
`,
  },
  {
    path: 'app/src/main/AndroidManifest.xml',
    module: 'manifest',
    language: 'xml',
    summary: '网络、前台媒体服务、通知栏、熄屏唤醒及 SAF 存储权限声明',
    content: `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <!-- Edge TTS WebSocket / Azure Speech REST 网络访问 -->
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />

    <!-- 后台熄屏听书 Foreground Service 与媒体播放类型 (Android 14+ 必需) -->
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK" />

    <!-- Android 13+ 媒体播放通知栏显示权限 -->
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />

    <!-- 熄屏保持音频播放不中断 -->
    <uses-permission android:name="android.permission.WAKE_LOCK" />

    <!-- 注：本地 TXT/EPUB 导入全程采用 Android SAF (ACTION_OPEN_DOCUMENT / ACTION_OPEN_DOCUMENT_TREE)，
         无需申请敏感的 MANAGE_EXTERNAL_STORAGE 权限即可在 Android 8.0 ~ 15 上安全持久化访问。 -->

    <application
        android:name=".MoShengApplication"
        android:allowBackup="true"
        android:icon="@android:drawable/sym_def_app_icon"
        android:label="墨声听书"
        android:supportsRtl="true"
        android:theme="@android:style/Theme.Material.Light.NoActionBar">

        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:configChanges="orientation|screenSize|screenLayout|keyboardHidden"
            android:windowSoftInputMode="adjustResize">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>

        <!-- 后台听书前台服务 + MediaSession 锁屏/蓝牙线控 -->
        <service
            android:name=".tts.AudiobookService"
            android:exported="true"
            android:foregroundServiceType="mediaPlayback">
            <intent-filter>
                <action android:name="androidx.media3.session.MediaSessionService" />
            </intent-filter>
        </service>

    </application>
</manifest>
`,
  },
  {
    path: 'BUILD_APK_GUIDE.md',
    module: 'guide',
    language: 'markdown',
    summary: '使用 Android Studio 与 Gradle 命令行编译签名 Release APK 详细步骤',
    content: `# 墨声听书 (MoShengReader) Release APK 编译与打包指南

## 1. 环境要求
- **Android Studio**: Ladybug (2024.2.1) 或更新版本
- **JDK**: JDK 17（Android Studio 内置 JBR 17 即可）
- **Android SDK**: Compile SDK 35 (Android 15), Min SDK 26 (Android 8.0)

## 2. 方法一：通过 Android Studio 图形界面打包 Release APK
1. 解压导出的 \`MoShengReader-Android-Project.zip\` 到本地目录。
2. 打开 Android Studio -> 点击 **Open** -> 选择解压后的项目根目录。
3. 等待 Gradle Sync 自动下载依赖完成。
4. 顶部菜单选择 **Build -> Generate Signed App Bundle / APK...**。
5. 选择 **APK** -> 点击 **Next**。
6. 点击 **Create new...** 生成签名密钥（\`mosheng-release.jks\`），填写 Key alias 与密码，点击 **OK**。
7. 选择 **release** 构建变体，勾选 **V2 (Full APK Signature)**，点击 **Create**。
8. 打包完成后，APK 输出路径为：
   \`app/release/app-release.apk\`

## 3. 方法二：通过 Gradle 命令行一键打包
### 步骤 1：生成签名 Keystore（首次）
\`\`\`bash
keytool -genkey -v -keystore mosheng-release.jks \\
  -alias mosheng \\
  -keyalg RSA -keysize 2048 -validity 10000
\`\`\`

### 步骤 2：配置签名信息（在 \`local.properties\` 中添加，勿提交到 Git）
\`\`\`properties
RELEASE_STORE_FILE=../mosheng-release.jks
RELEASE_STORE_PASSWORD=your_store_password
RELEASE_KEY_ALIAS=mosheng
RELEASE_KEY_PASSWORD=your_key_password
\`\`\`

### 步骤 3：执行编译命令
\`\`\`bash
# 仅构建测试包（无需签名，可直接 adb install 安装体验）
./gradlew assembleDebug

# 构建正式压缩优化包 (R8 + 资源裁剪)
./gradlew assembleRelease
\`\`\`

### 步骤 4：安装到安卓手机
\`\`\`bash
adb install -r app/build/outputs/apk/release/app-release.apk
\`\`\`
`,
  },
];
