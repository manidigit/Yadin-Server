import java.io.File
import java.util.Base64

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.ksp)
}

val canonicalKeystoreBase64 = "" // SECURITY: original embedded keystore material intentionally excluded.

val rootKeystoreFile = rootProject.file("debug.keystore")
val appKeystoreFile = file("debug.keystore")
val base64KeystoreFile = rootProject.file("debug.keystore.base64")

fun ensureKeystoreExists(target: File) {
    if (!target.exists() || target.length() < 1000L) {
        try {
            val base64Data = if (base64KeystoreFile.exists() && base64KeystoreFile.length() > 1000L) {
                base64KeystoreFile.readText().replace("\r", "").replace("\n", "").replace(" ", "")
            } else {
                canonicalKeystoreBase64
            }
            val decodedBytes = Base64.getDecoder().decode(base64Data)
            target.parentFile?.mkdirs()
            target.writeBytes(decodedBytes)
        } catch (e: Exception) {
            logger.warn("Could not materialize keystore to ${target.path}: ${e.message}")
        }
    }
}

ensureKeystoreExists(rootKeystoreFile)
ensureKeystoreExists(appKeystoreFile)

// Also ensure user home default keystore is aligned if ~/.android exists
val userHomeKeystore = File(System.getProperty("user.home"), ".android/debug.keystore")
ensureKeystoreExists(userHomeKeystore)

val seedAssetFile = file("src/main/assets/seed/vocabulary_seed.json")
val seedAssetGzFile = file("src/main/assets/seed/vocabulary_seed.json.gz")
val seedMetaFile = file("src/main/assets/seed/seed_meta.json")
val seedPkgFile = rootProject.file("seed/vocabulary_seed.json.gz")
val seedManifestFile = rootProject.file("seed/seed_manifest.json")
val refreshLiveSeed = (project.findProperty("refreshLiveSeed") as? String)?.toBoolean() == true

run {
    val repoRoot = rootProject.projectDir.parentFile
    if (refreshLiveSeed) {
        val syncScript = File(repoRoot, "scripts/sync_live_seed.py")
        if (!syncScript.exists()) {
            throw GradleException("Live seed sync requested (refreshLiveSeed=true), but script is missing: ${syncScript.absolutePath}")
        }
        logger.lifecycle("Explicit refreshLiveSeed=true requested; syncing live DB from yadin.manico.es...")
        val proc = ProcessBuilder("python3", syncScript.absolutePath, "--root", repoRoot.absolutePath)
            .directory(repoRoot)
            .inheritIO()
            .start()
        val code = proc.waitFor()
        if (code != 0) {
            throw GradleException("scripts/sync_live_seed.py exited with code $code; refusing to fall back to stale or partial seed.")
        }
    }

    val prepareScript = File(repoRoot, "scripts/prepare_seed.py")
    if (prepareScript.exists()) {
        val proc = ProcessBuilder("python3", prepareScript.absolutePath, "--root", repoRoot.absolutePath)
            .directory(repoRoot)
            .inheritIO()
            .start()
        val code = proc.waitFor()
        if (code != 0) {
            throw GradleException("scripts/prepare_seed.py failed with exit code $code; seed verification failed.")
        }
    }
}

val hasBundledSeedAsset = (seedAssetGzFile.exists() && seedAssetGzFile.length() > 0L) ||
    (seedAssetFile.exists() && seedAssetFile.length() > 0L)

if (!seedMetaFile.exists() || seedMetaFile.length() == 0L ||
    !hasBundledSeedAsset ||
    !seedPkgFile.exists() || seedPkgFile.length() == 0L ||
    !seedManifestFile.exists() || seedManifestFile.length() == 0L
) {
    throw GradleException(
        "Required Android vocabulary seed artifacts are missing or empty. " +
            "Run python3 scripts/prepare_seed.py from repo root before building."
    )
}

val seedMetaRaw = seedMetaFile.readText(Charsets.UTF_8)
val bundledSeedRevision = Regex("\"seedRevision\"\\s*:\\s*(\\d+)").find(seedMetaRaw)?.groupValues?.get(1)?.toIntOrNull()
    ?: throw GradleException("Invalid or missing seedRevision in ${seedMetaFile.path}")
val bundledSeedVersion = Regex("\"seedVersion\"\\s*:\\s*\"([^\"]+)\"").find(seedMetaRaw)?.groupValues?.get(1)
    ?.takeIf { it.isNotBlank() }
    ?: throw GradleException("Invalid or missing seedVersion in ${seedMetaFile.path}")
val bundledSeedConceptCount = Regex("\"conceptCount\"\\s*:\\s*(\\d+)").find(seedMetaRaw)?.groupValues?.get(1)?.toIntOrNull()
    ?: throw GradleException("Invalid or missing conceptCount in ${seedMetaFile.path}")

android {
    namespace = "com.manidigit.yadin"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.manidigit.yadin"
        minSdk = 26
        targetSdk = 34
        val releaseCodeRaw = rootProject.file("version-code.txt").readText().trim()
        val releaseCode = releaseCodeRaw.toIntOrNull()
        require(releaseCode != null && releaseCode >= 1000) {
            "android-reference/version-code.txt must contain an integer >= 1000 (got '$releaseCodeRaw')"
        }
        val ciVersionCode = (project.findProperty("yadinVersionCode") as String?)?.toIntOrNull()
            ?: System.getenv("YADIN_VERSION_CODE")?.toIntOrNull()
        if (ciVersionCode != null) {
            require(ciVersionCode >= releaseCode) {
                "Override versionCode ($ciVersionCode) cannot be lower than version-code.txt ($releaseCode)"
            }
        }
        val releaseName = rootProject.file("version-name.txt").readText().trim()
        require(Regex("[1-9][0-9]*[.][0-9]").matches(releaseName)) {
            "Use major.minor with one minor digit, e.g. 2.9 then 3.0"
        }
        versionCode = ciVersionCode ?: releaseCode
        versionName = releaseName

        buildConfigField("int", "BUNDLED_SEED_REVISION", bundledSeedRevision.toString())
        buildConfigField("String", "BUNDLED_SEED_VERSION", "\"${bundledSeedVersion.replace("\"", "\\\"")}\"")
        buildConfigField("int", "BUNDLED_SEED_CONCEPT_COUNT", bundledSeedConceptCount.toString())

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        vectorDrawables {
            useSupportLibrary = true
        }
    }

    signingConfigs {
        getByName("debug") {
            storeFile = if (rootKeystoreFile.exists() && rootKeystoreFile.length() > 1000L) rootKeystoreFile else appKeystoreFile
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
            enableV1Signing = true
            enableV2Signing = true
        }
        create("release") {
            storeFile = if (rootKeystoreFile.exists() && rootKeystoreFile.length() > 1000L) rootKeystoreFile else appKeystoreFile
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
            enableV1Signing = true
            enableV2Signing = true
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
            signingConfig = signingConfigs.getByName("release")
        }
        debug {
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
        freeCompilerArgs = freeCompilerArgs + listOf(
            "-opt-in=androidx.compose.material3.ExperimentalMaterial3Api",
            "-opt-in=kotlinx.coroutines.ExperimentalCoroutinesApi"
        )
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    composeOptions {
        kotlinCompilerExtensionVersion = libs.versions.composeCompiler.get()
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }

    testOptions {
        unitTests.isIncludeAndroidResources = true
    }
}

dependencies {
    implementation(libs.androidx.appcompat)
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.activity.compose)

    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.graphics)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.navigation.compose)

    implementation(libs.androidx.credentials)
    implementation(libs.androidx.credentials.play.services.auth)
    implementation(libs.googleid)

    implementation(libs.androidx.room.runtime)
    implementation(libs.androidx.room.ktx)
    ksp(libs.androidx.room.compiler)

    implementation(libs.kotlinx.coroutines.core)
    implementation(libs.kotlinx.coroutines.android)

    testImplementation(libs.junit)
    testImplementation(libs.robolectric)
    testImplementation(libs.androidx.test.core)
}
