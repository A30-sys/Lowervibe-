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
        versionCode = 11
        versionName = "2.4.4"
    }

    buildFeatures {
        buildConfig = true
    }

    flavorDimensions += "app"
    productFlavors {
        create("listener") {
            dimension = "app"
            applicationId = "app.web.lowervibemusic.app"
            buildConfigField("boolean", "IS_CREATOR_APP", "false")
        }
        create("creator") {
            dimension = "app"
            applicationId = "app.web.lowervibemusic.creator"
            versionNameSuffix = "-creator"
            buildConfigField("boolean", "IS_CREATOR_APP", "true")
        }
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
