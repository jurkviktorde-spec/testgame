plugins {
    alias(libs.plugins.deutschland.android.library)
    alias(libs.plugins.deutschland.android.compose)
}

android {
    namespace = "de.deutschland.core.ui"
}

dependencies {
    implementation(project(":core:common"))
}
