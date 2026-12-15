import java.io.File

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "app.web.lowervibemusic.app"
    compileSdk = 34

    defaultConfig {
        applicationId = "app.web.lowervibemusic.app"
        minSdk = 24
        targetSdk = 34
        versionCode = 2
        versionName = "2.0.0"

        resValue("string", "lowervibe_start_url", "https://lowervibemusic.web.app/?pwa=main")
    }

    signingConfigs {
        create("release") {
            val keystorePath = System.getenv("ANDROID_KEYSTORE_PATH")
                ?: project.findProperty("LOWERVIBE_KEYSTORE_FILE")?.toString()
            if (!keystorePath.isNullOrBlank() && File(keystorePath).exists()) {
                storeFile = File(keystorePath)
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
                    ?: project.findProperty("LOWERVIBE_KEYSTORE_PASSWORD")?.toString()
                    ?: ""
                keyAlias = System.getenv("ANDROID_KEY_ALIAS")
                    ?: project.findProperty("LOWERVIBE_KEY_ALIAS")?.toString()
                    ?: "lowervibe"
                keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
                    ?: project.findProperty("LOWERVIBE_KEY_PASSWORD")?.toString()
                    ?: ""
            }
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
            val releaseConfig = signingConfigs.getByName("release")
            val wantsReleaseTask = gradle.startParameter.taskNames.any {
                it.contains("release", ignoreCase = true)
            }
            if (wantsReleaseTask && releaseConfig.storeFile == null) {
                throw GradleException(
                    "Release APK requires a valid signing keystore (ANDROID_KEYSTORE_PATH or LOWERVIBE_KEYSTORE_FILE) so Play Protect recognizes the publisher signature."
                )
            }
            if (releaseConfig.storeFile != null) {
                signingConfig = releaseConfig
            }
        }
        debug {
            applicationIdSuffix = ".debug"
            versionNameSuffix = "-debug"
        }
    }

    packaging {
        resources {
            excludes += listOf(
                "/META-INF/{AL2.0,LGPL2.1}",
                "META-INF/*.kotlin_module",
                "META-INF/LICENSE*"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.2")
    implementation("androidx.webkit:webkit:1.11.0")
    implementation("androidx.media:media:1.7.0")
}
