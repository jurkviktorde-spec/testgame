plugins {
    alias(libs.plugins.deutschland.android.library)
    alias(libs.plugins.deutschland.android.compose)
}

android {
    namespace = "de.deutschland.core.map"
}

dependencies {
    api(project(":core:geography"))
    implementation(project(":core:common"))
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.maplibre.android)
}

tasks.withType<Test>().configureEach {
    System.getProperty("stylePreviewDir")?.let { systemProperty("stylePreviewDir", it) }
}
